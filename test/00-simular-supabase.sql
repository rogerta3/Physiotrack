-- Simulación mínima del entorno de Supabase, para poder probar en local
-- los scripts que se van a pegar en el panel real.
-- NO forma parte del proyecto: vive solo en la carpeta de verificación.

create schema if not exists auth;

create table if not exists auth.users (
  id                  uuid primary key default gen_random_uuid(),
  email               text,
  raw_user_meta_data  jsonb default '{}'::jsonb,
  created_at          timestamptz default now()
);

-- auth.uid() devuelve el usuario de la petición. En Supabase sale del JWT;
-- aquí lo leemos de una variable de sesión que fijamos en las pruebas.
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

grant usage on schema public to anon, authenticated, service_role;
grant usage on schema auth   to anon, authenticated, service_role;

-- Lo que Supabase concede por su cuenta a estos roles no es algo con lo que
-- se pueda contar, así que la imitación se pone en el peor caso DE CADA LADO.
-- Los dos lados importan y tiran en direcciones opuestas:
--
--   · A `anon` se le dan permisos amplios A PROPÓSITO, para que el `revoke`
--     de 01-esquema.sql tenga algo que quitar. Así las pruebas demuestran que
--     le cierra las tablas de verdad, en vez de pasar porque nunca las tuvo.
--
--   · A `authenticated` NO se le da nada, para que sea el script quien tenga
--     que concedérselo.
--
-- Ese segundo punto costó una tarde. Antes aquí se le daba todo también a
-- `authenticated`, y eso ocultó que 01-esquema.sql no concedía ni un permiso
-- al fisioterapeuta: las pruebas pasaban en verde y el panel fallaba con
-- `permission denied` nada más entrar contra el Supabase real.
--
-- SI VUELVES A DARLE PERMISOS A `authenticated` AQUÍ, ESE FALLO DEJA DE
-- DETECTARSE. Una imitación más permisiva que la realidad no avisa de nada.
grant all on all tables in schema public to anon;
alter default privileges in schema public grant all on tables to anon;
