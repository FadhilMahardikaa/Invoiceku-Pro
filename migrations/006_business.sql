-- InvoiceKu V6.0. Apply on staging first. Supports existing V2 or V3 schema.
-- Existing data stays in the default NULL company. No record deletion/rewrite.
begin;
alter table public.invoiceku_records add column if not exists company_id uuid;
alter table public.invoiceku_records drop constraint if exists invoiceku_records_kind_check;
alter table public.invoiceku_records add constraint invoiceku_records_kind_check
 check (kind in ('invoice','customer','product','settings','expense','workspace','supplier','salesperson','sales_order','purchase_order','delivery','report_schedule','report_snapshot'));
alter table public.invoiceku_records drop constraint if exists invoiceku_workspace_root;
alter table public.invoiceku_records add constraint invoiceku_workspace_root check (kind <> 'workspace' or company_id is null);
create unique index if not exists invoiceku_owner_record on public.invoiceku_records(owner_id,id);
alter table public.invoiceku_records drop constraint if exists invoiceku_company_owner_fk;
alter table public.invoiceku_records add constraint invoiceku_company_owner_fk foreign key(owner_id,company_id)
 references public.invoiceku_records(owner_id,id) on delete restrict;
create index if not exists invoiceku_scope_kind on public.invoiceku_records(owner_id,company_id,kind);
drop index if exists public.invoiceku_unique_number;
drop index if exists public.invoiceku_one_settings;
create unique index invoiceku_unique_number on public.invoiceku_records(owner_id,coalesce(company_id,'00000000-0000-0000-0000-000000000000'::uuid),lower(btrim(data->>'number'))) where kind='invoice';
create unique index invoiceku_one_settings on public.invoiceku_records(owner_id,coalesce(company_id,'00000000-0000-0000-0000-000000000000'::uuid)) where kind='settings';
create unique index if not exists invoiceku_unique_op_number on public.invoiceku_records(owner_id,coalesce(company_id,'00000000-0000-0000-0000-000000000000'::uuid),kind,lower(btrim(data->>'number'))) where kind in ('sales_order','purchase_order','delivery');
create unique index if not exists invoiceku_one_schedule on public.invoiceku_records(owner_id,coalesce(company_id,'00000000-0000-0000-0000-000000000000'::uuid)) where kind='report_schedule';
create unique index if not exists invoiceku_unique_snapshot on public.invoiceku_records(owner_id,coalesce(company_id,'00000000-0000-0000-0000-000000000000'::uuid),(data->>'key')) where kind='report_snapshot';
create unique index if not exists invoiceku_one_invoice_per_delivery on public.invoiceku_records(owner_id,coalesce(company_id,'00000000-0000-0000-0000-000000000000'::uuid),(data->>'sourceDeliveryId')) where kind='invoice' and coalesce(data->>'sourceDeliveryId','')<>'';
alter table public.invoiceku_records enable row level security;
revoke all on public.invoiceku_records from anon;
grant select,insert,update,delete on public.invoiceku_records to authenticated;
-- Existing V2 policies remain; recreate explicitly so the owner boundary is preserved.
drop policy if exists invoiceku_select on public.invoiceku_records;
create policy invoiceku_select on public.invoiceku_records for select to authenticated using ((select auth.uid())=owner_id);
drop policy if exists invoiceku_insert on public.invoiceku_records;
create policy invoiceku_insert on public.invoiceku_records for insert to authenticated with check ((select auth.uid())=owner_id);
drop policy if exists invoiceku_update on public.invoiceku_records;
create policy invoiceku_update on public.invoiceku_records for update to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
drop policy if exists invoiceku_delete on public.invoiceku_records;
create policy invoiceku_delete on public.invoiceku_records for delete to authenticated using ((select auth.uid())=owner_id);

-- Server-side scope and document relationship integrity. Trigger executes with caller's RLS.
create or replace function public.invoiceku_guard_records() returns trigger
language plpgsql set search_path = '' as $$
declare source public.invoiceku_records%rowtype;
line jsonb; orig jsonb; sent numeric; requested numeric;
oid uuid; cid uuid;
begin
 if tg_op='DELETE' then
   if old.kind='workspace' then raise exception 'Workspace cannot be deleted'; end if;
   if old.kind='sales_order' and exists(select 1 from public.invoiceku_records r where r.owner_id=old.owner_id and r.company_id is not distinct from old.company_id and r.kind='delivery' and r.data->>'orderId'=old.id::text) then raise exception 'Order has deliveries'; end if;
   if old.kind='delivery' and exists(select 1 from public.invoiceku_records r where r.owner_id=old.owner_id and r.company_id is not distinct from old.company_id and r.kind='invoice' and r.data->>'sourceDeliveryId'=old.id::text) then raise exception 'Delivery has an invoice'; end if;
   if old.kind='invoice' and jsonb_array_length(coalesce(old.data->'payments','[]'::jsonb))>0 then raise exception 'Cancel payments before deleting invoice'; end if;
   return old;
 end if;
 if tg_op='UPDATE' then
   if new.owner_id<>old.owner_id or new.company_id is distinct from old.company_id or new.kind<>old.kind then raise exception 'Record owner, company and kind cannot be changed'; end if;
   if old.kind='delivery' then raise exception 'Delivery is immutable; remove and recreate if unbilled'; end if;
   if old.kind='sales_order' and exists(select 1 from public.invoiceku_records r where r.owner_id=old.owner_id and r.company_id is not distinct from old.company_id and r.kind='delivery' and r.data->>'orderId'=old.id::text) and (new.data->'items' is distinct from old.data->'items' or new.data->>'status' is distinct from old.data->>'status' or new.data->'party' is distinct from old.data->'party') then raise exception 'Order with deliveries is locked'; end if;
   if old.kind='invoice' and coalesce(old.data->>'sourceDeliveryId','')<>'' and new.data->>'sourceDeliveryId' is distinct from old.data->>'sourceDeliveryId' then raise exception 'Delivery link cannot be changed'; end if;
 end if;
 if new.company_id is not null and not exists(select 1 from public.invoiceku_records r where r.id=new.company_id and r.owner_id=new.owner_id and r.kind='workspace' and r.company_id is null) then raise exception 'Invalid company workspace'; end if;
 if new.kind='delivery' then
   oid=(new.data->>'orderId')::uuid; if oid is null then raise exception 'Delivery requires order'; end if;
   -- Lock order so simultaneous delivery inserts serialize.
   select * into source from public.invoiceku_records r where r.id=oid and r.owner_id=new.owner_id and r.company_id is not distinct from new.company_id and r.kind='sales_order' for update;
   if not found or source.data->>'status'='cancelled' then raise exception 'Order missing or cancelled'; end if;
   if coalesce(jsonb_typeof(new.data->'items'),'null')<>'array' or jsonb_array_length(new.data->'items')=0 then raise exception 'Delivery items required'; end if;
   if (select count(*) from jsonb_array_elements(new.data->'items'))<>(select count(distinct e->>'lineId') from jsonb_array_elements(new.data->'items') e) then raise exception 'Duplicate delivery lines'; end if;
   for line in select * from jsonb_array_elements(new.data->'items') loop
     select e into orig from jsonb_array_elements(source.data->'items') e where e->>'lineId'=line->>'lineId';
     if not found then raise exception 'Unknown order item'; end if;
     requested=(line->>'qty')::numeric;
     select coalesce(sum((e->>'qty')::numeric),0) into sent from public.invoiceku_records r cross join lateral jsonb_array_elements(r.data->'items') e where r.owner_id=new.owner_id and r.company_id is not distinct from new.company_id and r.kind='delivery' and r.data->>'orderId'=oid::text and e->>'lineId'=line->>'lineId';
     if requested is null or requested<=0 or requested+sent>(orig->>'qty')::numeric then raise exception 'Delivery exceeds remaining quantity'; end if;
   end loop;
 end if;
 if new.kind='invoice' and coalesce(new.data->>'sourceDeliveryId','')<>'' then
   cid=(new.data->>'sourceDeliveryId')::uuid;
   select * into source from public.invoiceku_records r where r.id=cid and r.owner_id=new.owner_id and r.company_id is not distinct from new.company_id and r.kind='delivery' for share;
   if not found then raise exception 'Linked delivery missing'; end if;
   if jsonb_array_length(new.data->'items')<>jsonb_array_length(source.data->'items') then raise exception 'Invoice items must match delivery'; end if;
   if exists(select 1 from jsonb_array_elements(new.data->'items') with ordinality as x(i,n) join jsonb_array_elements(source.data->'items') with ordinality as y(i,n) on x.n=y.n where x.i->>'description' is distinct from y.i->>'description' or (x.i->>'qty')::numeric is distinct from (y.i->>'qty')::numeric or (x.i->>'price')::numeric is distinct from (y.i->>'price')::numeric) then raise exception 'Invoice items differ from delivery'; end if;
 end if;
 return new;
end $$;
drop trigger if exists invoiceku_guard on public.invoiceku_records;
create trigger invoiceku_guard before insert or update or delete on public.invoiceku_records for each row execute function public.invoiceku_guard_records();

-- Append-only metadata audit, no private amounts or document contents.
create table if not exists public.invoiceku_audit(
 id uuid primary key default gen_random_uuid(), owner_id uuid not null, company_id uuid,
 record_id uuid not null, kind text not null, action text not null check(action in ('INSERT','UPDATE','DELETE')),
 created_at timestamptz not null default now()
);
create index if not exists invoiceku_audit_scope on public.invoiceku_audit(owner_id,company_id,created_at desc);
alter table public.invoiceku_audit enable row level security;
revoke all on public.invoiceku_audit from public,anon,authenticated;
grant select on public.invoiceku_audit to authenticated;
drop policy if exists invoiceku_audit_select on public.invoiceku_audit;
create policy invoiceku_audit_select on public.invoiceku_audit for select to authenticated using ((select auth.uid())=owner_id);
create or replace function public.invoiceku_write_audit() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
   insert into public.invoiceku_audit(owner_id,company_id,record_id,kind,action) values(old.owner_id,old.company_id,old.id,old.kind,tg_op); return old;
 end if;
 insert into public.invoiceku_audit(owner_id,company_id,record_id,kind,action) values(new.owner_id,new.company_id,new.id,new.kind,tg_op);return new;
end $$;
revoke all on function public.invoiceku_write_audit() from public,anon,authenticated;
drop trigger if exists invoiceku_audit_write on public.invoiceku_records;
create trigger invoiceku_audit_write after insert or update or delete on public.invoiceku_records for each row execute function public.invoiceku_write_audit();
commit;
