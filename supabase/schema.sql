-- Rental Management System: run once in Supabase > SQL Editor.
create extension if not exists pgcrypto;

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text, full_name text,
  role text not null default 'pending' check (role in ('admin','manager','pending')),
  created_at timestamptz not null default now()
);

create or replace function app_role() returns text language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() $$;
create or replace function is_staff() returns boolean language sql stable as $$ select coalesce(app_role() in ('admin','manager'), false) $$;
create or replace function is_admin() returns boolean language sql stable as $$ select coalesce(app_role() = 'admin', false) $$;

-- The first person to sign up is the administrator; later sign-ups wait for approval.
create or replace function on_signup() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(424242);
  insert into profiles(id, email, full_name, role) values (new.id, new.email, new.raw_user_meta_data->>'full_name',
    case when exists (select 1 from profiles) then 'pending' else 'admin' end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function on_signup();

create table settings (
  id int primary key default 1 check (id = 1),
  business_name text default 'My Rentals', currency text not null default 'GBP',
  proration_method text not null default 'calendar' check (proration_method in ('calendar','thirty','annual','none')),
  default_due_day int not null default 1 check (default_due_day between 1 and 31),
  asset_treatment text not null default 'expense' check (asset_treatment in ('expense','capital')),
  uk_checks boolean not null default true, reminder_days int not null default 7,
  reminders jsonb not null default '{}'
);
insert into settings(id) values (1);

create table properties (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0), address text not null, description text, floors int check (floors >= 0),
  added_on date not null default current_date, purchase_price numeric(12,2) check (purchase_price >= 0),
  landlord_name text, notes text,
  created_at timestamptz not null default now(), archived_at timestamptz
);
create table rooms (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties(id),
  name text not null, monthly_rent numeric(12,2) not null check (monthly_rent >= 0),
  type text default 'single', shared boolean not null default false, capacity int not null default 1 check (capacity >= 1),
  maintenance boolean not null default false, description text, notes text,
  created_at timestamptz not null default now(), archived_at timestamptz
);
create table tenants (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) > 0), phone text, email text, address text,
  emergency_contact text, id_details text, notes text,
  created_at timestamptz not null default now(), archived_at timestamptz
);
-- Status (active / leaving / moved out) is worked out from the dates, never stored twice.
create table tenancies (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id), room_id uuid not null references rooms(id),
  start_date date not null, expected_end date, notice_date date, end_date date,
  agreed_rent numeric(12,2) not null check (agreed_rent >= 0),
  due_day int not null default 1 check (due_day between 1 and 31),
  proration_method text check (proration_method in ('calendar','thirty','annual','none')),
  notes text,
  created_at timestamptz not null default now(), archived_at timestamptz,
  check (end_date is null or end_date >= start_date)
);
create table rent_changes (
  id uuid primary key default gen_random_uuid(), tenancy_id uuid not null references tenancies(id),
  effective_from date not null, amount numeric(12,2) not null check (amount >= 0), note text,
  created_at timestamptz not null default now(), archived_at timestamptz
);
create table rent_charges (
  id uuid primary key default gen_random_uuid(), tenancy_id uuid not null references tenancies(id),
  kind text not null default 'rent' check (kind in ('rent','adjustment','fee')),
  period_start date, charge_from date not null, charge_to date not null, days int,
  amount numeric(12,2) not null, due_date date not null, note text,
  created_at timestamptz not null default now(), archived_at timestamptz,
  check (kind <> 'rent' or period_start is not null),
  check (kind <> 'fee' or amount >= 0)
);
create unique index one_rent_charge_per_month on rent_charges(tenancy_id, period_start) where kind = 'rent';
create table payments (
  id uuid primary key default gen_random_uuid(), tenancy_id uuid not null references tenancies(id),
  charge_id uuid references rent_charges(id),
  kind text not null default 'payment' check (kind in ('payment','refund','transfer_in','transfer_out')),
  amount numeric(12,2) not null check (amount > 0), paid_on date not null,
  method text not null default 'bank transfer' check (method in ('cash','bank transfer','card','other')),
  reference text, notes text,
  created_at timestamptz not null default now(), archived_at timestamptz
);
create table deposits (
  id uuid primary key default gen_random_uuid(), tenancy_id uuid not null unique references tenancies(id),
  expected numeric(12,2) not null default 0 check (expected >= 0),
  scheme text, scheme_ref text, protected_on date,
  created_at timestamptz not null default now(), archived_at timestamptz
);
create table deposit_transactions (
  id uuid primary key default gen_random_uuid(), tenancy_id uuid not null references tenancies(id),
  type text not null check (type in ('received','refund','deduction','to_rent','transfer_in','transfer_out')),
  amount numeric(12,2) not null check (amount > 0), txn_date date not null, reason text,
  method text, created_at timestamptz not null default now(), archived_at timestamptz,
  check (type <> 'deduction' or length(trim(coalesce(reason,''))) > 0)
);
create table expense_categories (
  id uuid primary key default gen_random_uuid(), name text not null unique,
  class text not null default 'operating' check (class in ('operating','property','asset','refundable_deposit')),
  created_at timestamptz not null default now(), archived_at timestamptz
);
insert into expense_categories(name, class) values
 ('House deposit paid','refundable_deposit'), ('Property rent paid to landlord','property'), ('Repairs and maintenance','operating'),
 ('Electricity','operating'), ('Water','operating'), ('Gas','operating'), ('Internet','operating'), ('Cleaning','operating'),
 ('Electronics','asset'), ('Furniture','asset'), ('Appliances','asset'), ('Kitchen equipment','asset'),
 ('Building improvements','asset'), ('Other expenses','operating');
create table recurring_expenses (
  id uuid primary key default gen_random_uuid(), title text not null, category_id uuid not null references expense_categories(id),
  property_id uuid references properties(id), amount numeric(12,2) not null check (amount >= 0),
  day_of_month int not null check (day_of_month between 1 and 31), start_date date not null, end_date date, supplier text,
  created_at timestamptz not null default now(), archived_at timestamptz
);
create table expenses (
  id uuid primary key default gen_random_uuid(), title text not null, category_id uuid not null references expense_categories(id),
  property_id uuid references properties(id), room_id uuid references rooms(id),
  amount numeric(12,2) not null check (amount >= 0), expense_date date not null, paid_on date,
  method text, supplier text, description text, notes text,
  asset_treatment text check (asset_treatment in ('expense','capital')),
  returned_amount numeric(12,2) check (returned_amount >= 0), returned_on date, written_off numeric(12,2) check (written_off >= 0),
  recurring_id uuid references recurring_expenses(id), recurring_month date,
  created_at timestamptz not null default now(), archived_at timestamptz,
  unique (recurring_id, recurring_month),
  check (coalesce(returned_amount,0) + coalesce(written_off,0) <= amount),
  check (coalesce(returned_amount,0) + coalesce(written_off,0) = 0 or returned_on is not null)
);
create table other_income (
  id uuid primary key default gen_random_uuid(), property_id uuid references properties(id), title text not null,
  amount numeric(12,2) not null check (amount > 0), received_on date not null,
  created_at timestamptz not null default now(), archived_at timestamptz
);
create table compliance_items (
  id uuid primary key default gen_random_uuid(), property_id uuid not null references properties(id),
  type text not null, reference text, expires_on date not null,
  created_at timestamptz not null default now(), archived_at timestamptz
);
create table documents (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('property','tenant','expense')), entity_id uuid not null,
  name text not null, path text not null,
  created_at timestamptz not null default now(), archived_at timestamptz
);
create table notifications ( -- reminders the user has dismissed
  id uuid primary key default gen_random_uuid(), key text not null unique,
  created_at timestamptz not null default now(), archived_at timestamptz
);
create table audit_log (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  user_id uuid, table_name text not null, record_id text, action text not null, old_row jsonb, new_row jsonb
);

-- Double-booking protection (holds even if two people save at the same moment).
create or replace function check_tenancy() returns trigger language plpgsql as $$
declare lim int; peak int; rng daterange;
begin
  if new.archived_at is not null then return new; end if;
  perform pg_advisory_xact_lock(424243);
  rng := daterange(new.start_date, new.end_date, '[]');
  if exists (select 1 from tenancies t where t.id <> new.id and t.archived_at is null and t.tenant_id = new.tenant_id
             and daterange(t.start_date, t.end_date, '[]') && rng) then
    raise exception 'This tenant already has a tenancy covering these dates.';
  end if;
  select case when shared then capacity else 1 end into lim from rooms where id = new.room_id;
  with same as (select * from tenancies t where t.id <> new.id and t.archived_at is null and t.room_id = new.room_id
                and daterange(t.start_date, t.end_date, '[]') && rng),
  points as (select new.start_date d union select start_date from same where rng @> start_date)
  select coalesce(max((select count(*) from same s where daterange(s.start_date, s.end_date, '[]') @> p.d)), 0) into peak from points p;
  if peak >= lim then raise exception 'This room is already occupied for some of these dates.'; end if;
  return new;
end $$;
create trigger tenancy_overlap before insert or update on tenancies for each row execute function check_tenancy();

-- Only an administrator may archive the main records.
create or replace function admin_only_archive() returns trigger language plpgsql as $$
begin
  if new.archived_at is distinct from old.archived_at and not is_admin() then
    raise exception 'Only an administrator can archive or restore this record.';
  end if;
  return new;
end $$;

create or replace function audit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log(user_id, table_name, record_id, action, old_row, new_row)
  values (auth.uid(), tg_table_name, to_jsonb(new)->>'id', tg_op, case when tg_op = 'UPDATE' then to_jsonb(old) end, to_jsonb(new));
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['properties','rooms','tenants','tenancies','expense_categories'] loop
    execute format('create trigger %I_archive before update on %I for each row execute function admin_only_archive()', t, t);
  end loop;
  foreach t in array array['settings','profiles','properties','rooms','tenancies','rent_changes','rent_charges','payments','deposits','deposit_transactions','expenses','recurring_expenses','other_income'] loop
    execute format('create trigger %I_audit after insert or update on %I for each row execute function audit()', t, t);
  end loop;
  -- No DELETE policy or grant exists anywhere: records are archived, never removed.
  foreach t in array array['profiles','settings','properties','rooms','tenants','tenancies','rent_changes','rent_charges','payments','deposits','deposit_transactions','expense_categories','recurring_expenses','expenses','other_income','compliance_items','documents','notifications','audit_log'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select, insert, update on %I to authenticated', t);
    if t not in ('profiles','settings','expense_categories','audit_log') then
      execute format('create policy staff_read on %I for select to authenticated using (is_staff())', t);
      execute format('create policy staff_add on %I for insert to authenticated with check (is_staff())', t);
      execute format('create policy staff_edit on %I for update to authenticated using (is_staff()) with check (is_staff())', t);
    end if;
  end loop;
end $$;
revoke insert, update on audit_log from authenticated;
revoke insert on profiles, settings from authenticated;
create policy read_own_or_staff on profiles for select to authenticated using (id = auth.uid() or is_staff());
create policy admin_edit on profiles for update to authenticated using (is_admin() and id <> auth.uid()) with check (is_admin());
create policy staff_read on settings for select to authenticated using (is_staff());
create policy admin_edit on settings for update to authenticated using (is_admin()) with check (is_admin());
create policy staff_read on expense_categories for select to authenticated using (is_staff());
create policy admin_add on expense_categories for insert to authenticated with check (is_admin());
create policy admin_edit on expense_categories for update to authenticated using (is_admin()) with check (is_admin());
create policy admin_read on audit_log for select to authenticated using (is_admin());

-- Private file storage for photos, receipts and documents.
insert into storage.buckets (id, name, public, file_size_limit) values ('documents', 'documents', false, 10485760) on conflict do nothing;
create policy staff_files_read on storage.objects for select to authenticated using (bucket_id = 'documents' and public.is_staff());
create policy staff_files_add on storage.objects for insert to authenticated with check (bucket_id = 'documents' and public.is_staff());
