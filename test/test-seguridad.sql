-- ===========================================================================
-- Pruebas de seguridad y de circuito de PhysioTrack
-- Cada bloque falla ruidosamente si algo no se comporta como debe.
-- ===========================================================================

\set ON_ERROR_STOP on
\pset pager off

-- ---------------------------------------------------------------------------
-- Montaje: dos fisios distintos, cada uno con su paciente
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'fisio.a@test'),
  ('22222222-2222-2222-2222-222222222222', 'fisio.b@test');

-- El perfil lo crea el panel al entrar, no un disparador: aquí se simula.
insert into public.fisios (id, nombre) values
  ('11111111-1111-1111-1111-111111111111', 'Fisio A'),
  ('22222222-2222-2222-2222-222222222222', 'Fisio B');

do $$
begin
  if (select count(*) from public.fisios) <> 2 then
    raise exception 'FALLO: no se crearon los perfiles (hay %)',
      (select count(*) from public.fisios);
  end if;
  raise notice 'OK  Perfiles de fisio creados';
end $$;

-- Un fisio solo puede crear SU propio perfil, no el de otro.
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$
begin
  begin
    insert into public.fisios (id, nombre)
    values ('33333333-3333-3333-3333-333333333333', 'Suplantado');
    raise exception 'FUGA GRAVE: un fisio ha creado el perfil de otro usuario';
  exception
    when insufficient_privilege or check_violation then
      raise notice 'OK  Un fisio no puede crear el perfil de otro';
  end;
end $$;
reset role;
reset request.jwt.claim.sub;

-- Pero el suyo sí, que es lo que hace el panel la primera vez.
do $$
declare n int;
begin
  delete from public.fisios where id = '22222222-2222-2222-2222-222222222222';
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',
                     '22222222-2222-2222-2222-222222222222', true);
  insert into public.fisios (id, nombre)
  values ('22222222-2222-2222-2222-222222222222', 'Fisio B');
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'FALLO: el panel no puede crear su propio perfil';
  end if;
  raise notice 'OK  El panel puede crear su propio perfil al entrar';
end $$;

-- Datos de A
insert into public.pacientes (id, fisio_id, nombre, codigo) values
  ('aaaaaaaa-0000-0000-0000-000000000001',
   '11111111-1111-1111-1111-111111111111', 'Paciente de A', 'CODIGOAAAA11');

insert into public.ejercicios (id, fisio_id, nombre) values
  ('eeeeeeee-0000-0000-0000-000000000001',
   '11111111-1111-1111-1111-111111111111', 'Ejercicio de A');

insert into public.programas (id, paciente_id, fisio_id, nombre) values
  ('cccccccc-0000-0000-0000-000000000001',
   'aaaaaaaa-0000-0000-0000-000000000001',
   '11111111-1111-1111-1111-111111111111', 'Programa de A');

insert into public.fases (id, programa_id, nombre, orden) values
  ('ffffffff-0000-0000-0000-000000000001',
   'cccccccc-0000-0000-0000-000000000001', 'Fase de A', 0);

insert into public.fase_ejercicios (id, fase_id, ejercicio_id, orden, series, mantener) values
  ('dddddddd-0000-0000-0000-000000000001',
   'ffffffff-0000-0000-0000-000000000001',
   'eeeeeeee-0000-0000-0000-000000000001', 0, 3, 5);

insert into public.notas (paciente_id, fisio_id, texto) values
  ('aaaaaaaa-0000-0000-0000-000000000001',
   '11111111-1111-1111-1111-111111111111', 'Nota para el paciente de A');

-- Datos de B
insert into public.pacientes (id, fisio_id, nombre, codigo) values
  ('bbbbbbbb-0000-0000-0000-000000000002',
   '22222222-2222-2222-2222-222222222222', 'Paciente de B', 'CODIGOBBBB22');

insert into public.programas (id, paciente_id, fisio_id, nombre) values
  ('cccccccc-0000-0000-0000-000000000002',
   'bbbbbbbb-0000-0000-0000-000000000002',
   '22222222-2222-2222-2222-222222222222', 'Programa de B');


-- ===========================================================================
-- PRUEBA 1 — Un fisio no ve los datos de otro
-- ===========================================================================
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

do $$
declare n int;
begin
  select count(*) into n from public.pacientes;
  if n <> 1 then
    raise exception 'FALLO: el fisio A ve % pacientes, debería ver 1', n;
  end if;

  select count(*) into n from public.pacientes where nombre = 'Paciente de B';
  if n <> 0 then
    raise exception 'FUGA GRAVE: el fisio A ve pacientes del fisio B';
  end if;

  select count(*) into n from public.programas;
  if n <> 1 then
    raise exception 'FUGA: el fisio A ve % programas, debería ver 1', n;
  end if;

  raise notice 'OK  Un fisio solo ve sus propios pacientes y programas';
end $$;


-- ===========================================================================
-- PRUEBA 2 — Un fisio no puede ESCRIBIR en lo del otro
-- ===========================================================================
do $$
declare n int;
begin
  -- El update no debe afectar a ninguna fila (RLS la filtra antes).
  update public.pacientes set nombre = 'SECUESTRADO'
   where id = 'bbbbbbbb-0000-0000-0000-000000000002';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FUGA GRAVE: el fisio A ha modificado un paciente del fisio B';
  end if;

  raise notice 'OK  Un fisio no puede modificar los pacientes de otro';
end $$;

do $$
begin
  -- Crear un paciente a nombre de otro fisio debe ser rechazado.
  begin
    insert into public.pacientes (fisio_id, nombre, codigo)
    values ('22222222-2222-2222-2222-222222222222', 'Infiltrado', 'XXXXXXXXXXXX');
    raise exception 'FUGA GRAVE: el fisio A ha creado un paciente para el fisio B';
  exception
    when insufficient_privilege or check_violation then
      raise notice 'OK  No se puede dar de alta un paciente a nombre de otro fisio';
  end;
end $$;

reset role;
reset request.jwt.claim.sub;


-- ===========================================================================
-- PRUEBA 3 — El rol anónimo (el del paciente) NO llega a las tablas
-- ===========================================================================
set role anon;

do $$
begin
  begin
    perform count(*) from public.pacientes;
    raise exception 'FUGA GRAVE: el rol anónimo puede leer la tabla de pacientes';
  exception
    when insufficient_privilege then
      raise notice 'OK  El rol anónimo no puede leer la tabla de pacientes';
  end;

  begin
    perform count(*) from public.sesiones;
    raise exception 'FUGA GRAVE: el rol anónimo puede leer la tabla de sesiones';
  exception
    when insufficient_privilege then
      raise notice 'OK  El rol anónimo no puede leer la tabla de sesiones';
  end;

  begin
    perform count(*) from public.fisios;
    raise exception 'FUGA GRAVE: el rol anónimo puede leer la tabla de fisios';
  exception
    when insufficient_privilege then
      raise notice 'OK  El rol anónimo no puede leer la tabla de fisios';
  end;
end $$;


-- ===========================================================================
-- PRUEBA 4 — La función interna no está expuesta
-- ===========================================================================
do $$
begin
  begin
    perform public.pac_resolver('CODIGOAAAA11');
    raise exception 'FUGA: pac_resolver es accesible desde el rol anónimo';
  exception
    when insufficient_privilege then
      raise notice 'OK  La función interna pac_resolver no está expuesta';
  end;
end $$;


-- ===========================================================================
-- PRUEBA 5 — El paciente entra con su código y ve lo suyo
-- ===========================================================================
do $$
declare v jsonb;
begin
  v := public.paciente_entrar('CODIGOAAAA11');
  if v->>'nombre' <> 'Paciente de A' then
    raise exception 'FALLO: paciente_entrar devuelve %', v;
  end if;
  if (v->>'notas_sin_leer')::int <> 1 then
    raise exception 'FALLO: debería haber 1 nota sin leer, hay %', v->>'notas_sin_leer';
  end if;
  raise notice 'OK  El paciente entra con su código y recibe sus datos';
end $$;

-- Minúsculas y espacios deben funcionar: el paciente copia el enlace a mano.
do $$
begin
  perform public.paciente_entrar('  codigoaaaa11 ');
  raise notice 'OK  El código funciona en minúsculas y con espacios';
end $$;


-- ===========================================================================
-- PRUEBA 6 — Un código inválido no entra
-- ===========================================================================
do $$
begin
  begin
    perform public.paciente_entrar('CODIGOFALSO1');
    raise exception 'FUGA GRAVE: un código inventado ha sido aceptado';
  exception
    when sqlstate 'P0002' then
      raise notice 'OK  Un código inventado es rechazado';
  end;
end $$;


-- ===========================================================================
-- PRUEBA 7 — El código de un paciente no da acceso a los datos de otro
-- ===========================================================================
do $$
declare v jsonb;
begin
  v := public.paciente_programa('CODIGOAAAA11');
  if v->'meta'->>'nombre' <> 'Programa de A' then
    raise exception 'FALLO: el paciente de A no recibe su programa: %', v;
  end if;
  if v::text like '%Programa de B%' then
    raise exception 'FUGA GRAVE: el paciente de A recibe datos del paciente de B';
  end if;

  v := public.paciente_programa('CODIGOBBBB22');
  if v::text like '%Programa de A%' then
    raise exception 'FUGA GRAVE: el paciente de B recibe datos del paciente de A';
  end if;

  raise notice 'OK  Cada paciente recibe únicamente su propio programa';
end $$;


-- ===========================================================================
-- PRUEBA 8 — Guardar una sesión, y que un reenvío no duplique
-- Nota de método: la llamada se hace como `anon` (es quien la hará de verdad),
-- pero las comprobaciones se hacen como administrador, porque `anon` no puede
-- leer las tablas — que es justo lo que verifica la prueba 3.
-- ===========================================================================
set role anon;
select public.paciente_guardar_sesion('CODIGOAAAA11', jsonb_build_object(
  'faseId',     'ffffffff-0000-0000-0000-000000000001',
  'faseNombre', 'Fase de A',
  'evaPre', 3, 'evaPost', 2, 'rpe', 6, 'sueno', 7, 'fatiga', 4,
  'comentario', 'Prueba automática',
  'duracionSeg', 1800,
  'idLocal', 'local-001',
  'ejercicios', jsonb_build_array(
    jsonb_build_object('id', 'dddddddd-0000-0000-0000-000000000001',
                       'nombre', 'Ejercicio de A',
                       'completado', true, 'molestia', 2, 'seriesHechas', 3)
  )
)) \gset guardado_
reset role;

do $$
declare n int;
begin
  select count(*) into n from public.sesiones
   where paciente_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  if n <> 1 then raise exception 'FALLO: hay % sesiones, debería haber 1', n; end if;

  select count(*) into n from public.sesion_ejercicios;
  if n <> 1 then raise exception 'FALLO: hay % ejercicios de sesión, debería haber 1', n; end if;

  select molestia into n from public.sesion_ejercicios limit 1;
  if n <> 2 then raise exception 'FALLO: la molestia por ejercicio no se guardó (es %)', n; end if;

  select sueno into n from public.sesiones where id_local = 'local-001';
  if n <> 7 then raise exception 'FALLO: el sueño no se guardó (es %)', n; end if;

  raise notice 'OK  La sesión se guarda con molestia por ejercicio, sueño y fatiga';
end $$;

-- Mismo idLocal: es un reenvío por falta de cobertura, no una sesión nueva.
set role anon;
select public.paciente_guardar_sesion('CODIGOAAAA11', jsonb_build_object(
  'faseId', 'ffffffff-0000-0000-0000-000000000001',
  'evaPre', 3, 'evaPost', 1, 'idLocal', 'local-001',
  'ejercicios', '[]'::jsonb
)) \gset reenvio_
reset role;

do $$
declare n int;
begin
  select count(*) into n from public.sesiones
   where paciente_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  if n <> 1 then
    raise exception 'FALLO: un reenvío ha duplicado la sesión (hay %)', n;
  end if;

  select eva_post into n from public.sesiones where id_local = 'local-001';
  if n <> 1 then
    raise exception 'FALLO: el reenvío no actualizó el EVA (es %)', n;
  end if;

  raise notice 'OK  Reenviar una sesión sin cobertura no la duplica, la actualiza';
end $$;


-- ===========================================================================
-- PRUEBA 9 — No se puede guardar una sesión en la fase de otro paciente
-- ===========================================================================
set role anon;
select public.paciente_guardar_sesion('CODIGOBBBB22', jsonb_build_object(
  'faseId',  'ffffffff-0000-0000-0000-000000000001',  -- fase del paciente A
  'idLocal', 'intruso-001',
  'ejercicios', jsonb_build_array(
    jsonb_build_object('id', 'dddddddd-0000-0000-0000-000000000001',
                       'nombre', 'Ejercicio ajeno', 'completado', true)
  )
)) \gset intruso_
reset role;

do $$
declare v_fase uuid; n int;
begin
  select fase_id into v_fase from public.sesiones where id_local = 'intruso-001';
  if v_fase is not null then
    raise exception 'FUGA GRAVE: el paciente B ha escrito en una fase del paciente A';
  end if;

  select count(*) into n from public.sesion_ejercicios se
   join public.sesiones s on s.id = se.sesion_id
   where s.id_local = 'intruso-001';
  if n <> 0 then
    raise exception 'FUGA GRAVE: el paciente B ha registrado un ejercicio ajeno';
  end if;

  raise notice 'OK  No se puede registrar una sesión ni ejercicios de otro paciente';
end $$;


-- ===========================================================================
-- PRUEBA 10 — La visibilidad se respeta en el envío de datos
-- Nota de método: las funciones son SECURITY DEFINER, así que devuelven lo
-- mismo las llame `anon` o el administrador. Que `anon` puede ejecutarlas ya
-- quedó probado arriba; aquí se comprueba QUÉ devuelven.
-- ===========================================================================
do $$
declare v jsonb;
begin
  v := public.paciente_historial('CODIGOAAAA11');
  if (v->'sesiones'->0->>'evaPost') is not null then
    raise exception 'FUGA: el EVA se envía con la gráfica de dolor apagada';
  end if;
  raise notice 'OK  Con la gráfica apagada, el EVA no se envía al paciente';

  update public.pacientes
     set visibilidad = jsonb_set(visibilidad, '{grafica_dolor}', 'true')
   where codigo = 'CODIGOAAAA11';

  v := public.paciente_historial('CODIGOAAAA11');
  if (v->'sesiones'->0->>'evaPost') is null then
    raise exception 'FALLO: con la gráfica encendida el EVA debería viajar';
  end if;
  raise notice 'OK  Con la gráfica encendida, el EVA sí se envía';

  update public.pacientes
     set visibilidad = jsonb_set(visibilidad, '{historial}', 'false')
   where codigo = 'CODIGOAAAA11';

  v := public.paciente_historial('CODIGOAAAA11');
  if (v->>'permitido')::boolean then
    raise exception 'FUGA: el historial se envía estando apagado';
  end if;
  if jsonb_array_length(v->'sesiones') <> 0 then
    raise exception 'FUGA: llegan sesiones con el historial apagado';
  end if;
  raise notice 'OK  Con el historial apagado no se envía ninguna sesión';

  -- Y las notas, que se controlan aparte.
  update public.pacientes
     set visibilidad = jsonb_set(visibilidad, '{notas}', 'false')
   where codigo = 'CODIGOAAAA11';

  if jsonb_array_length(public.paciente_notas('CODIGOAAAA11')) <> 0 then
    raise exception 'FUGA: llegan notas con las notas apagadas';
  end if;
  raise notice 'OK  Con las notas apagadas no se envía ninguna nota';

  update public.pacientes
     set visibilidad = jsonb_set(visibilidad, '{notas}', 'true')
   where codigo = 'CODIGOAAAA11';
end $$;


-- ===========================================================================
-- PRUEBA 11 — Las progresiones se ocultan si el fisio lo decide
-- ===========================================================================
do $$
declare v jsonb;
begin
  update public.ejercicios
     set progresiones = '[{"nivel":"Nivel 2","descripcion":"PROGRESION_VISIBLE"}]'::jsonb
   where id = 'eeeeeeee-0000-0000-0000-000000000001';

  v := public.paciente_programa('CODIGOAAAA11');
  if v::text not like '%PROGRESION_VISIBLE%' then
    raise exception 'FALLO: las progresiones no llegan estando encendidas';
  end if;
  raise notice 'OK  Con las progresiones encendidas, llegan';

  update public.pacientes
     set visibilidad = jsonb_set(visibilidad, '{progresiones}', 'false')
   where codigo = 'CODIGOAAAA11';

  v := public.paciente_programa('CODIGOAAAA11');
  if v::text like '%PROGRESION_VISIBLE%' then
    raise exception 'FUGA: las progresiones llegan estando apagadas';
  end if;
  raise notice 'OK  Con las progresiones apagadas, no llegan';
end $$;


-- ===========================================================================
-- PRUEBA 12 — Las notas privadas del fisio nunca llegan al paciente
-- ===========================================================================
do $$
declare v text;
begin
  update public.pacientes
     set notas_privadas = 'SECRETO: esto no debe salir de la consulta'
   where codigo = 'CODIGOAAAA11';

  update public.pacientes
     set visibilidad = '{"grafica_dolor":true,"historial":true,"adherencia":true,
                         "notas":true,"progresiones":true}'::jsonb
   where codigo = 'CODIGOAAAA11';

  v := public.paciente_entrar('CODIGOAAAA11')::text
    || public.paciente_programa('CODIGOAAAA11')::text
    || public.paciente_historial('CODIGOAAAA11')::text
    || public.paciente_notas('CODIGOAAAA11')::text;

  if v like '%SECRETO%' then
    raise exception 'FUGA GRAVE: las notas privadas del fisio llegan al paciente';
  end if;
  raise notice 'OK  Las notas privadas del fisio nunca salen hacia el paciente';

  -- Tampoco debe viajar el id interno del paciente ni el del fisio.
  if v like '%aaaaaaaa-0000%' or v like '%11111111-1111%' then
    raise exception 'FUGA: viajan identificadores internos al paciente';
  end if;
  raise notice 'OK  No viajan identificadores internos hacia el paciente';
end $$;


-- ===========================================================================
-- PRUEBA 13 — Un paciente no puede marcar como leída la nota de otro
-- ===========================================================================
do $$
declare v_nota uuid; v_leida boolean;
begin
  select id into v_nota from public.notas limit 1;   -- nota del paciente A

  perform public.paciente_marcar_nota('CODIGOBBBB22', v_nota);
  select leida into v_leida from public.notas where id = v_nota;
  if v_leida then
    raise exception 'FUGA: el paciente B ha marcado una nota del paciente A';
  end if;
  raise notice 'OK  Un paciente no puede tocar las notas de otro';

  perform public.paciente_marcar_nota('CODIGOAAAA11', v_nota);
  select leida into v_leida from public.notas where id = v_nota;
  if not v_leida then
    raise exception 'FALLO: el paciente A no puede marcar su propia nota';
  end if;
  raise notice 'OK  Un paciente sí puede marcar sus propias notas';
end $$;


-- ===========================================================================
-- PRUEBA 14 — Un paciente dado de baja deja de entrar
-- ===========================================================================
do $$
begin
  update public.pacientes set activo = false where codigo = 'CODIGOAAAA11';
  begin
    perform public.paciente_entrar('CODIGOAAAA11');
    raise exception 'FUGA: un paciente dado de baja sigue entrando';
  exception
    when sqlstate 'P0002' then
      raise notice 'OK  Un paciente dado de baja deja de tener acceso';
  end;
  update public.pacientes set activo = true where codigo = 'CODIGOAAAA11';
end $$;


-- ===========================================================================
-- PRUEBA 15 — Los códigos generados son distintos entre sí
-- ===========================================================================
do $$
declare n int;
begin
  select count(distinct public.generar_codigo())
    into n
  from generate_series(1, 300);

  if n < 299 then
    raise exception 'FALLO: los códigos se repiten (% distintos de 300)', n;
  end if;
  raise notice 'OK  Los códigos generados no se repiten';
end $$;


\echo ''
\echo '==================================================='
\echo '  Todas las pruebas de seguridad han pasado.'
\echo '==================================================='
