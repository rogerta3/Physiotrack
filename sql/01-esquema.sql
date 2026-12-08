-- ===========================================================================
-- PhysioTrack — Esquema de base de datos
-- ---------------------------------------------------------------------------
-- Pégalo entero en Supabase → SQL Editor → New query → Run.
-- Es idempotente: se puede volver a ejecutar sin romper nada.
--
-- MODELO DE ACCESO (importante entenderlo antes de tocar nada)
--
--   EL FISIO  tiene cuenta de Supabase (correo + contraseña). Las políticas
--             RLS le dejan ver y editar SOLO sus propias filas, comparando
--             auth.uid() con fisio_id.
--
--   EL PACIENTE  NO tiene cuenta. Entra por un enlace con un código largo y
--             aleatorio. Por eso las tablas le están CERRADAS por completo:
--             accede únicamente a través de las funciones del archivo
--             02-funciones-paciente.sql, que reciben su código, comprueban
--             que existe y devuelven o escriben solo lo suyo.
--
--             Este es el punto donde se producen las fugas de datos en este
--             tipo de aplicaciones. Si alguna vez te ves dando permisos de
--             SELECT al rol `anon` sobre estas tablas, es que algo va mal.
-- ===========================================================================

-- Para generar los códigos de acceso aleatorios.
create extension if not exists pgcrypto;


-- ===========================================================================
-- 1. FISIOS
-- Un perfil por cada usuario autenticado. Multi-fisio desde el principio:
-- hoy eres uno, pero el esquema no hay que rehacerlo cuando seáis varios.
--
-- El perfil lo crea el propio panel la primera vez que entras. Se descartó
-- hacerlo con un disparador sobre auth.users, que es la forma habitual, por
-- dos motivos: ese disparador se ejecuta dentro del alta de usuario, así que
-- un fallo suyo rompería el registro entero, y obliga a tocar un esquema que
-- es de Supabase y no nuestro.
-- ===========================================================================
create table if not exists public.fisios (
  id          uuid primary key references auth.users(id) on delete cascade,
  nombre      text not null default '',
  centro      text not null default '',
  creado_en   timestamptz not null default now()
);

comment on table public.fisios is
  'Perfil del fisioterapeuta. El id es el mismo que el del usuario de auth.';


-- ===========================================================================
-- 2. PACIENTES
-- El código de acceso hace de contraseña: por eso es largo y aleatorio.
-- `visibilidad` guarda qué bloques ve este paciente en su app.
-- ===========================================================================
create table if not exists public.pacientes (
  id            uuid primary key default gen_random_uuid(),
  fisio_id      uuid not null references public.fisios(id) on delete cascade,
  nombre        text not null,
  codigo        text not null unique,
  activo        boolean not null default true,

  -- Qué ve el paciente en su app. Por defecto todo salvo la gráfica de dolor:
  -- empezar enseñando poco y abrir cuando conoces al paciente.
  visibilidad   jsonb not null default
                '{"grafica_dolor": false,
                  "historial":     true,
                  "adherencia":    true,
                  "notas":         true,
                  "progresiones":  true}'::jsonb,

  notas_privadas text not null default '',   -- solo las ve el fisio
  creado_en     timestamptz not null default now()
);

create index if not exists pacientes_fisio_idx  on public.pacientes(fisio_id);
create index if not exists pacientes_codigo_idx on public.pacientes(codigo);

comment on column public.pacientes.codigo is
  'Código de acceso del paciente. Funciona como contraseña: largo y aleatorio.';
comment on column public.pacientes.notas_privadas is
  'Notas del fisio sobre el paciente. NUNCA se envían a la app del paciente.';


-- Genera un código aleatorio de 12 caracteres sin vocales, para que no salgan
-- palabras por casualidad, y sin caracteres que se confundan al leerlos (0/O, 1/I/L).
create or replace function public.generar_codigo()
returns text
language plpgsql
as $$
declare
  alfabeto constant text := '23456789BCDFGHJKMNPQRSTVWXYZ';
  resultado text := '';
  i int;
begin
  for i in 1..12 loop
    resultado := resultado ||
      substr(alfabeto, 1 + floor(random() * length(alfabeto))::int, 1);
  end loop;
  return resultado;
end;
$$;


-- ===========================================================================
-- 3. BIBLIOTECA DE EJERCICIOS
-- Cada fisio tiene la suya. Se crea el ejercicio una vez y se reutiliza.
-- ===========================================================================
create table if not exists public.ejercicios (
  id               uuid primary key default gen_random_uuid(),
  fisio_id         uuid not null references public.fisios(id) on delete cascade,
  nombre           text not null,
  categoria        text not null default 'control',
  objetivo         text not null default '',
  posicion_inicial text not null default '',
  ejecucion        jsonb not null default '[]'::jsonb,  -- array de pasos
  material         jsonb not null default '[]'::jsonb,
  precauciones     jsonb not null default '[]'::jsonb,
  errores_comunes  jsonb not null default '[]'::jsonb,
  progresiones     jsonb not null default '[]'::jsonb,  -- [{nivel, descripcion}]
  regresiones      jsonb not null default '[]'::jsonb,
  media            jsonb not null default '{}'::jsonb,  -- {imagen, video, alt}
  archivado        boolean not null default false,
  creado_en        timestamptz not null default now()
);

create index if not exists ejercicios_fisio_idx on public.ejercicios(fisio_id);

comment on table public.ejercicios is
  'Biblioteca del fisio. La dosificación NO va aquí: es propia de cada paciente.';


-- ===========================================================================
-- 4. PROGRAMAS, FASES Y EJERCICIOS ASIGNADOS
-- Un programa por paciente. Dentro, fases; dentro de cada fase, los ejercicios
-- con la dosificación ajustada PARA ESE PACIENTE.
-- ===========================================================================
create table if not exists public.programas (
  id            uuid primary key default gen_random_uuid(),
  paciente_id   uuid not null references public.pacientes(id) on delete cascade,
  fisio_id      uuid not null references public.fisios(id) on delete cascade,
  nombre        text not null default 'Programa',
  subtitulo     text not null default '',
  objetivo      text not null default '',
  indicaciones  jsonb not null default '[]'::jsonb,
  duracion_semanas   int not null default 0,
  sesiones_por_semana int not null default 0,
  activo        boolean not null default true,
  actualizado_en timestamptz not null default now(),
  creado_en     timestamptz not null default now()
);

create index if not exists programas_paciente_idx on public.programas(paciente_id);


create table if not exists public.fases (
  id          uuid primary key default gen_random_uuid(),
  programa_id uuid not null references public.programas(id) on delete cascade,
  nombre      text not null,
  subtitulo   text not null default '',
  objetivo    text not null default '',
  color       text not null default 'teal',
  orden       int  not null default 0
);

create index if not exists fases_programa_idx on public.fases(programa_id);


create table if not exists public.fase_ejercicios (
  id           uuid primary key default gen_random_uuid(),
  fase_id      uuid not null references public.fases(id) on delete cascade,
  ejercicio_id uuid not null references public.ejercicios(id) on delete restrict,
  orden        int  not null default 0,

  -- Dosificación específica de este paciente en esta fase.
  series       int,
  reps         int,
  mantener     int,          -- segundos de isométrico; activa el temporizador
  descanso     int,          -- segundos entre series
  lado         text not null default 'ambos',
  tempo        text not null default '',
  rpe_objetivo text not null default '',
  nota         text not null default ''   -- nota del fisio para este ejercicio
);

create index if not exists fase_ejercicios_fase_idx on public.fase_ejercicios(fase_id);

comment on table public.fase_ejercicios is
  'El mismo ejercicio de la biblioteca puede ir con dosis distintas en cada paciente.';


-- ===========================================================================
-- 5. SESIONES REGISTRADAS POR EL PACIENTE
-- ===========================================================================
create table if not exists public.sesiones (
  id            uuid primary key default gen_random_uuid(),
  paciente_id   uuid not null references public.pacientes(id) on delete cascade,
  fase_id       uuid references public.fases(id) on delete set null,
  fase_nombre   text not null default '',

  eva_pre       int check (eva_pre  between 0 and 10),
  eva_post      int check (eva_post between 0 and 10),
  rpe           int check (rpe      between 0 and 10),
  sueno         int check (sueno    between 0 and 10),   -- opcional
  fatiga        int check (fatiga   between 0 and 10),   -- opcional
  comentario    text not null default '',
  duracion_seg  int  not null default 0,

  -- Id que genera el móvil del paciente. Evita duplicados cuando una sesión
  -- guardada sin cobertura se reenvía más de una vez al volver la red.
  id_local      text,

  realizada_en  timestamptz not null default now(),
  creada_en     timestamptz not null default now(),

  unique (paciente_id, id_local)
);

create index if not exists sesiones_paciente_idx
  on public.sesiones(paciente_id, realizada_en desc);


create table if not exists public.sesion_ejercicios (
  id           uuid primary key default gen_random_uuid(),
  sesion_id    uuid not null references public.sesiones(id) on delete cascade,
  ejercicio_id uuid references public.ejercicios(id) on delete set null,
  nombre       text not null default '',   -- copia, por si se borra el ejercicio
  completado   boolean not null default false,
  molestia     int check (molestia between 0 and 10),  -- semáforo por ejercicio
  series_hechas int not null default 0
);

create index if not exists sesion_ejercicios_sesion_idx
  on public.sesion_ejercicios(sesion_id);

comment on column public.sesion_ejercicios.molestia is
  'Semáforo del ejercicio: 0-3 verde, 4-5 ámbar, 6-10 rojo. Null = no contestó.';


-- ===========================================================================
-- 6. NOTAS DEL FISIO AL PACIENTE
-- Estas SÍ las ve el paciente (si tiene la visibilidad activada).
-- ===========================================================================
create table if not exists public.notas (
  id          uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.pacientes(id) on delete cascade,
  fisio_id    uuid not null references public.fisios(id) on delete cascade,
  texto       text not null,
  leida       boolean not null default false,
  creada_en   timestamptz not null default now()
);

create index if not exists notas_paciente_idx
  on public.notas(paciente_id, creada_en desc);


-- ===========================================================================
-- 7. SEGURIDAD A NIVEL DE FILA
-- Se activa en todas las tablas y se da acceso SOLO al fisio dueño.
-- El rol `anon` (el del paciente) no recibe ningún permiso aquí: entra por
-- las funciones de 02-funciones-paciente.sql.
-- ===========================================================================
alter table public.fisios            enable row level security;
alter table public.pacientes         enable row level security;
alter table public.ejercicios        enable row level security;
alter table public.programas         enable row level security;
alter table public.fases             enable row level security;
alter table public.fase_ejercicios   enable row level security;
alter table public.sesiones          enable row level security;
alter table public.sesion_ejercicios enable row level security;
alter table public.notas             enable row level security;


-- Cada política va dentro de un bloque que ignora el error si ya existía.
-- Así el script se puede volver a ejecutar sin tener que borrar nada antes:
-- no hay un solo DROP en todo el archivo.

-- --- fisios: cada uno, su propio perfil ---
do $$ begin
  create policy fisio_lee_su_perfil on public.fisios
    for select to authenticated using (id = auth.uid());
exception when duplicate_object then null; end $$;

-- El panel crea el perfil la primera vez que entras, y solo el suyo.
do $$ begin
  create policy fisio_crea_su_perfil on public.fisios
    for insert to authenticated with check (id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy fisio_edita_su_perfil on public.fisios
    for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
exception when duplicate_object then null; end $$;


-- --- Tablas con fisio_id directo: una política para todo ---
do $$ begin
  create policy fisio_gestiona_pacientes on public.pacientes
    for all to authenticated
    using (fisio_id = auth.uid()) with check (fisio_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy fisio_gestiona_ejercicios on public.ejercicios
    for all to authenticated
    using (fisio_id = auth.uid()) with check (fisio_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy fisio_gestiona_programas on public.programas
    for all to authenticated
    using (fisio_id = auth.uid()) with check (fisio_id = auth.uid());
exception when duplicate_object then null; end $$;

do $$ begin
  create policy fisio_gestiona_notas on public.notas
    for all to authenticated
    using (fisio_id = auth.uid()) with check (fisio_id = auth.uid());
exception when duplicate_object then null; end $$;


-- --- Tablas que cuelgan de otra: se comprueba subiendo la cadena ---
do $$ begin
  create policy fisio_gestiona_fases on public.fases
    for all to authenticated
    using (exists (
      select 1 from public.programas p
      where p.id = fases.programa_id and p.fisio_id = auth.uid()))
    with check (exists (
      select 1 from public.programas p
      where p.id = fases.programa_id and p.fisio_id = auth.uid()));
exception when duplicate_object then null; end $$;

do $$ begin
  create policy fisio_gestiona_fase_ejercicios on public.fase_ejercicios
    for all to authenticated
    using (exists (
      select 1 from public.fases f
      join public.programas p on p.id = f.programa_id
      where f.id = fase_ejercicios.fase_id and p.fisio_id = auth.uid()))
    with check (exists (
      select 1 from public.fases f
      join public.programas p on p.id = f.programa_id
      where f.id = fase_ejercicios.fase_id and p.fisio_id = auth.uid()));
exception when duplicate_object then null; end $$;

do $$ begin
  create policy fisio_gestiona_sesiones on public.sesiones
    for all to authenticated
    using (exists (
      select 1 from public.pacientes pa
      where pa.id = sesiones.paciente_id and pa.fisio_id = auth.uid()))
    with check (exists (
      select 1 from public.pacientes pa
      where pa.id = sesiones.paciente_id and pa.fisio_id = auth.uid()));
exception when duplicate_object then null; end $$;

do $$ begin
  create policy fisio_gestiona_sesion_ejercicios on public.sesion_ejercicios
    for all to authenticated
    using (exists (
      select 1 from public.sesiones s
      join public.pacientes pa on pa.id = s.paciente_id
      where s.id = sesion_ejercicios.sesion_id and pa.fisio_id = auth.uid()))
    with check (exists (
      select 1 from public.sesiones s
      join public.pacientes pa on pa.id = s.paciente_id
      where s.id = sesion_ejercicios.sesion_id and pa.fisio_id = auth.uid()));
exception when duplicate_object then null; end $$;


-- ===========================================================================
-- 8. CIERRE AL ROL ANÓNIMO
--
-- Con la seguridad por fila activada y sin ninguna política para `anon`, ese
-- rol ya no puede leer nada: la regla por defecto es denegar. Esto es el
-- cinturón además de los tirantes.
--
-- Se nombran las nueve tablas una a una en vez de usar "todas las del
-- esquema public". Si algún día tienes ahí otra cosa, este script no la
-- toca. Por el mismo motivo tampoco se cambian los privilegios por defecto
-- del esquema, que afectarían a tablas que aún no existen.
-- ===========================================================================
revoke all on table
  public.fisios, public.pacientes, public.ejercicios, public.programas,
  public.fases, public.fase_ejercicios, public.sesiones,
  public.sesion_ejercicios, public.notas
from anon;


-- ===========================================================================
-- 9. PERMISOS DEL FISIOTERAPEUTA
--
-- El rol `authenticated` necesita permiso sobre las tablas para que el panel
-- funcione. Esto NO relaja la seguridad: son dos cerrojos distintos y hacen
-- falta los dos.
--
--   · El permiso de tabla (esta sección) decide si el rol puede tocar la
--     tabla EN GENERAL.
--   · La seguridad por fila (sección 7) decide QUÉ FILAS ve de ella.
--
-- Con las políticas activas, un fisio con estos permisos sigue viendo
-- únicamente las filas cuyo `fisio_id` es el suyo. Sin el permiso de tabla no
-- pasa de la puerta aunque las políticas le dejarían entrar.
--
-- POR QUÉ ESTÁ ESCRITO Y NO SE DA POR SUPUESTO
--
-- Supabase suele conceder estos permisos por su cuenta a las tablas nuevas de
-- `public`, así que es tentador no escribirlos. No hacerlo costó una tarde:
-- la imitación de las pruebas (`test/00-simular-supabase.sql`) los concedía a
-- mano, de modo que todo pasaba en verde, mientras que contra el Supabase
-- real el panel fallaba con `permission denied` nada más entrar.
--
-- Dejarlo escrito hace que el script se baste solo y no dependa de cómo venga
-- configurado el proyecto. Ver docs/04-estado.md.
--
-- Los privilegios son exactamente los que permiten las políticas: en `fisios`
-- no hay delete porque un fisio no borra su propio perfil.
-- ===========================================================================
grant usage on schema public to authenticated;

grant select, insert, update on table public.fisios to authenticated;

grant select, insert, update, delete on table
  public.pacientes, public.ejercicios, public.programas,
  public.fases, public.fase_ejercicios, public.sesiones,
  public.sesion_ejercicios, public.notas
to authenticated;
