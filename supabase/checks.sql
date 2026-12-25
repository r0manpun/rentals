\set QUIET on
\pset footer off
insert into auth.users(id,email) values ('00000000-0000-0000-0000-000000000001','a@x'), ('00000000-0000-0000-0000-000000000002','m@x'), ('00000000-0000-0000-0000-000000000003','p@x');
update profiles set role='manager' where email='m@x';
\echo == roles: expect admin, manager, pending
select email, role from profiles order by email;
set role authenticated;
set test.uid = '00000000-0000-0000-0000-000000000001';
insert into properties(id,name,address) values ('10000000-0000-0000-0000-000000000001','House A','1 Road');
insert into rooms(id,property_id,name,monthly_rent) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Room 1',650);
insert into tenants(id,full_name) values ('30000000-0000-0000-0000-000000000001','One'), ('30000000-0000-0000-0000-000000000002','Two');
insert into tenancies(tenant_id,room_id,start_date,agreed_rent) values ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2026-01-01',650);
\echo == expect ERROR: room already occupied
insert into tenancies(tenant_id,room_id,start_date,agreed_rent) values ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','2026-06-01',650);
\echo == expect ERROR: permission denied (no deletes, even for admin)
delete from properties;
set test.uid = '00000000-0000-0000-0000-000000000002';
\echo == expect ERROR: manager cannot archive
update properties set archived_at = now();
\echo == expect 0 rows changed: manager cannot edit settings
with u as (update settings set currency='USD' returning 1) select count(*) from u;
set test.uid = '00000000-0000-0000-0000-000000000003';
\echo == expect 0: unapproved user sees nothing
select count(*) from tenants;
set test.uid = '00000000-0000-0000-0000-000000000001';
\echo == expect audit rows
select table_name, action, count(*) from audit_log group by 1,2 order by 1,2;
