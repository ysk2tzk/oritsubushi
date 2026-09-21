-- Run this once in the Supabase SQL editor before deploying the RPC caller.
-- It is safe to rerun. Existing PostGIS installations keep their schema.
begin;

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

do $migration$
declare
  gis_schema text;
begin
  select n.nspname into strict gis_schema
  from pg_catalog.pg_extension e
  join pg_catalog.pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'postgis';

  -- An expression index automatically follows latitude/longitude updates.
  execute format($index$
    create index if not exists mst_station_nearby_geography_idx
    on public.mst_station using gist (
      (%1$I.st_setsrid(
        %1$I.st_makepoint(longitude::double precision, latitude::double precision),
        4326
      )::%1$I.geography)
    )
    where is_deleted = false and latitude is not null and longitude is not null
  $index$, gis_schema);

  execute format($function$
    create or replace function public.nearby_stations(
      query_latitude double precision,
      query_longitude double precision
    )
    returns table (
      id bigint,
      revision integer,
      name text,
      company_id bigint,
      is_shinkansen boolean,
      first_achieved_on text,
      prefecture text,
      latitude double precision,
      longitude double precision,
      note text,
      is_deleted boolean,
      company_name text,
      distance_meters double precision
    )
    language sql
    stable
    security invoker
    set search_path = ''
    as $body$
      with nearest as materialized (
        select
          s.*,
          %1$I.st_setsrid(
            %1$I.st_makepoint(s.longitude::double precision, s.latitude::double precision),
            4326
          )::%1$I.geography
          operator(%1$I.<->)
          %1$I.st_setsrid(
            %1$I.st_makepoint(query_longitude, query_latitude), 4326
          )::%1$I.geography as distance_meters
        from public.mst_station s
        where s.is_deleted = false
          and s.latitude is not null
          and s.longitude is not null
          and query_latitude between -90 and 90
          and query_longitude between -180 and 180
        order by
          %1$I.st_setsrid(
            %1$I.st_makepoint(s.longitude::double precision, s.latitude::double precision),
            4326
          )::%1$I.geography
          operator(%1$I.<->)
          %1$I.st_setsrid(
            %1$I.st_makepoint(query_longitude, query_latitude), 4326
          )::%1$I.geography
        limit 100
      )
      select
        n.id, n.revision, n.name::text, n.company_id, n.is_shinkansen,
        n.first_achieved_on::text,
        -- The original DDL predates the optional prefecture column.
        pg_catalog.to_jsonb(n)->>'prefecture',
        n.latitude::double precision, n.longitude::double precision,
        n.note, n.is_deleted,
        coalesce(c.name::text, '会社不明'),
        n.distance_meters
      from nearest n
      left join lateral (
        select company.name
        from public.mst_company company
        where company.id = n.company_id and company.is_deleted = false
        order by company.revision desc
        limit 1
      ) c on true
      order by n.distance_meters, n.id, n.revision
    $body$
  $function$, gis_schema);

  execute format('grant usage on schema %I to service_role', gis_schema);
end;
$migration$;

-- The app uses its server-side service role, as with the existing queries.
revoke all on function public.nearby_stations(double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.nearby_stations(double precision, double precision)
  to service_role;

analyze public.mst_station;
notify pgrst, 'reload schema';
commit;
