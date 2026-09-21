\set ON_ERROR_STOP on
-- Use only an empty disposable DB named oritsubushi_nearby_test.
-- Apply the master DDL and nearby-stations migration first.
do $$
begin
  if current_database() <> 'oritsubushi_nearby_test' then
    raise exception 'This test requires the disposable oritsubushi_nearby_test database.';
  end if;
  if exists (select 1 from public.mst_station) then
    raise exception 'This test requires empty master tables.';
  end if;
end $$;

begin;
insert into public.mst_company_type values (1, 'Test');
insert into public.mst_company (id, revision, company_type, name, is_deleted)
values (1, 0, 1, 'Old company', true), (1, 1, 1, 'Current company', false);

-- More than the old 1,000-row response cap, all farther away.
insert into public.mst_station (id, revision, name, company_id, latitude, longitude)
select g, 0, 'Far ' || g, 1, 40 + g * 0.00001, 140
from generate_series(1, 1200) g;
insert into public.mst_station (id, revision, name, company_id, latitude, longitude)
select 2000 + g, 0, 'Near ' || g, 1, 35.681236 + g * 0.00001, 139.767125
from generate_series(1, 150) g;
insert into public.mst_station (id, revision, name, company_id, latitude, longitude, is_deleted)
values
  (4000, 0, 'No coordinates', 1, null, null, false),
  (4001, 0, 'Deleted station', 1, 35.681236, 139.767125, true),
  (9000, 0, 'No current company', 999, 35.681236, 139.767125, false);

do $$
declare
  actual_count integer;
begin
  select count(*) into actual_count from public.nearby_stations(35.681236, 139.767125);
  if actual_count <> 100 then raise exception 'Expected 100, got %', actual_count; end if;
  if exists (
    select 1 from public.nearby_stations(35.681236, 139.767125)
    where id < 2000 or id in (4000, 4001) or (id >= 2100 and id <> 9000)
  ) then raise exception 'The nearest 100 stations were not selected.'; end if;
  if exists (
    select 1 from (
      select distance_meters, lag(distance_meters) over (order by ordinality) as previous
      from public.nearby_stations(35.681236, 139.767125) with ordinality
    ) ordered where distance_meters < previous
  ) then raise exception 'Results are not sorted by distance.'; end if;
  if not exists (
    select 1 from public.nearby_stations(35.681236, 139.767125)
    where id = 9000 and company_name = '会社不明' and distance_meters = 0
  ) then raise exception 'Missing company fallback or incorrect coordinate order.'; end if;
  if exists (
    select 1 from public.nearby_stations(35.681236, 139.767125)
    where id <> 9000 and company_name <> 'Current company'
  ) then raise exception 'Wrong company revision selected.'; end if;
end $$;

-- Coordinate edits must immediately affect the spatial index.
update public.mst_station set latitude = 35.681236, longitude = 139.767125 where id = 1;
do $$
begin
  if not exists (
    select 1 from public.nearby_stations(35.681236, 139.767125) where id = 1
  ) then raise exception 'Coordinate updates did not affect the result.'; end if;
end $$;

analyze public.mst_station;
do $$
declare
  gis_schema text;
  plan json;
begin
  select n.nspname into gis_schema
  from pg_catalog.pg_extension e join pg_catalog.pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'postgis';
  execute format($query$
    explain (format json, analyze true)
    select s.id from public.mst_station s
    where s.is_deleted = false and s.latitude is not null and s.longitude is not null
    order by
      %1$I.st_setsrid(%1$I.st_makepoint(s.longitude::double precision, s.latitude::double precision),4326)::%1$I.geography
      operator(%1$I.<->)
      %1$I.st_setsrid(%1$I.st_makepoint(139.767125,35.681236),4326)::%1$I.geography
    limit 100
  $query$, gis_schema) into plan;
  if position('mst_station_nearby_geography_idx' in plan::text) = 0
    or position('Order By' in plan::text) = 0 then
    raise exception 'Expected GiST nearest-neighbor index scan, got %', plan;
  end if;
  raise notice 'GiST KNN plan: %', plan;
end $$;

-- Fewer than 100 available rows must all be returned.
update public.mst_station set is_deleted = true where id <> 9000;
do $$
begin
  if (select count(*) from public.nearby_stations(35.681236,139.767125)) <> 1 then
    raise exception 'Expected the single remaining station.';
  end if;
end $$;
update public.mst_station set is_deleted = true where id = 9000;
do $$
begin
  if exists (select 1 from public.nearby_stations(35.681236,139.767125)) then
    raise exception 'Expected no results when every station is deleted.';
  end if;
  if has_function_privilege('anon', 'public.nearby_stations(double precision,double precision)', 'execute')
     or has_function_privilege('authenticated', 'public.nearby_stations(double precision,double precision)', 'execute')
     or not has_function_privilege('service_role', 'public.nearby_stations(double precision,double precision)', 'execute') then
    raise exception 'Incorrect RPC execution privileges.';
  end if;
end $$;
rollback;
\echo 'Nearby SQL checks passed.'
