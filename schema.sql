-- Jalankan sekali melalui Supabase SQL Editor. Tidak menghapus data yang sudah ada.
create table if not exists public.invoiceku_records (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 kind text not null check (kind in ('invoice','customer','product','settings','expense')),
 data jsonb not null check (jsonb_typeof(data) = 'object'),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 version integer not null default 1 check(version > 0)
);
create index if not exists invoiceku_owner_kind on public.invoiceku_records(owner_id,kind);
create unique index if not exists invoiceku_unique_number on public.invoiceku_records(owner_id,lower(btrim(data->>'number'))) where kind='invoice';
create unique index if not exists invoiceku_one_settings on public.invoiceku_records(owner_id) where kind='settings';
alter table public.invoiceku_records enable row level security;
revoke all on public.invoiceku_records from anon;
grant select,insert,update,delete on public.invoiceku_records to authenticated;
drop policy if exists invoiceku_select on public.invoiceku_records;
create policy invoiceku_select on public.invoiceku_records for select to authenticated using ((select auth.uid())=owner_id);
drop policy if exists invoiceku_insert on public.invoiceku_records;
create policy invoiceku_insert on public.invoiceku_records for insert to authenticated with check ((select auth.uid())=owner_id);
drop policy if exists invoiceku_update on public.invoiceku_records;
create policy invoiceku_update on public.invoiceku_records for update to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
drop policy if exists invoiceku_delete on public.invoiceku_records;
create policy invoiceku_delete on public.invoiceku_records for delete to authenticated using ((select auth.uid())=owner_id);
