-- Existing installations: run on staging first. Does not delete or rewrite records.
-- Existing JSONB invoice, customer and product rows continue to work.
begin;
alter table public.invoiceku_records drop constraint if exists invoiceku_records_kind_check;
alter table public.invoiceku_records add constraint invoiceku_records_kind_check
  check (kind in ('invoice','customer','product','settings','expense'));
commit;
