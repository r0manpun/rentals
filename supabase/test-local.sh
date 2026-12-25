#!/bin/sh
# Checks schema.sql on a plain local PostgreSQL with stand-ins for Supabase's auth and storage.
# Usage: PGHOST=... PGPORT=... sh supabase/test-local.sh   (creates and uses database "rental_test")
set -e
cd "$(dirname "$0")"
createdb rental_test
psql -d rental_test -q -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create schema auth; create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $f$ select nullif(current_setting('test.uid', true), '')::uuid $f$;
create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit int);
create table storage.objects(id serial, bucket_id text); alter table storage.objects enable row level security;
grant usage on schema public, auth, storage to anon, authenticated;
SQL
psql -d rental_test -q -v ON_ERROR_STOP=1 -f schema.sql
psql -d rental_test -f checks.sql
