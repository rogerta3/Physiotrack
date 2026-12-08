-- ===========================================================================
-- PhysioTrack — Acceso del paciente
-- ---------------------------------------------------------------------------
-- Pégalo DESPUÉS de 01-esquema.sql.
--
-- POR QUÉ ESTE ARCHIVO EXISTE
--
-- El paciente no tiene cuenta de Supabase: entra con un enlace que lleva su
-- código. Como no hay auth.uid() con el que comparar, las políticas RLS no
-- pueden protegerle. La solución es dejarle las tablas cerradas y darle solo
-- estas funciones, que:
--
--   1. Se ejecutan con permisos elevados (SECURITY DEFINER), saltándose RLS.
--   2. Reciben el código y comprueban a quién pertenece.
--   3. Devuelven o escriben ÚNICAMENTE lo de ese paciente.
--
-- Son, literalmente, la frontera de seguridad de la aplicación. Cualquier
-- cambio aquí hay que hacerlo despacio. Dos reglas que no se saltan:
--
--   · `set search_path = public` en todas. Sin esto, un objeto malicioso en
--     otro esquema podría suplantar a una tabla dentro de la función.
--   · Nunca devolver `notas_privadas` ni nada de otro paciente.
-- ===========================================================================


-- ---------------------------------------------------------------------------
-- Interna: resuelve un código a su paciente. Si no existe o está dado de baja,
-- corta con error. Todas las demás funciones empiezan llamando a esta.
-- ---------------------------------------------------------------------------
create or replace function public.pac_resolver(p_codigo text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select id into v_id
  from public.pacientes
  where codigo = upper(trim(p_codigo)) and activo = true;

  if v_id is null then
    raise exception 'Código no válido' using errcode = 'P0002';
  end if;

  return v_id;
end;
$$;

-- Interna: no se expone al paciente.
revoke all on function public.pac_resolver(text) from public, anon, authenticated;


-- ---------------------------------------------------------------------------
-- 1. ENTRAR — datos mínimos para arrancar la app.
--    Devuelve el nombre, la visibilidad y si hay notas sin leer.
--    No devuelve el id interno: el paciente no lo necesita para nada.
-- ---------------------------------------------------------------------------
create or replace function public.paciente_entrar(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id  uuid := public.pac_resolver(p_codigo);
  v_res jsonb;
begin
  select jsonb_build_object(
    'nombre',       pa.nombre,
    'visibilidad',  pa.visibilidad,
    'fisio',        coalesce(f.nombre, ''),
    'centro',       coalesce(f.centro, ''),
    'notas_sin_leer', (
      select count(*) from public.notas n
      where n.paciente_id = pa.id and n.leida = false
    )
  )
  into v_res
  from public.pacientes pa
  left join public.fisios f on f.id = pa.fisio_id
  where pa.id = v_id;

  return v_res;
end;
$$;


-- ---------------------------------------------------------------------------
-- 2. PROGRAMA — la rutina completa, en la forma que espera la app.
--    Se respeta la visibilidad: si `progresiones` está apagado, no se envían.
--    Los datos que no debe ver NO SE MANDAN, no se ocultan en pantalla.
-- ---------------------------------------------------------------------------
create or replace function public.paciente_programa(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id        uuid := public.pac_resolver(p_codigo);
  v_ver_prog  boolean;
  v_res       jsonb;
begin
  select coalesce((visibilidad->>'progresiones')::boolean, true)
    into v_ver_prog
  from public.pacientes where id = v_id;

  select jsonb_build_object(
    'meta', jsonb_build_object(
      'nombre',            pr.nombre,
      'subtitulo',         pr.subtitulo,
      'objetivo',          pr.objetivo,
      'indicaciones',      pr.indicaciones,
      'duracionSemanas',   pr.duracion_semanas,
      'sesionesPorSemana', pr.sesiones_por_semana,
      'actualizado',       pr.actualizado_en
    ),
    'fases', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id',        fa.id,
          'nombre',    fa.nombre,
          'subtitulo', fa.subtitulo,
          'objetivo',  fa.objetivo,
          'color',     fa.color,
          'ejercicios', coalesce((
            select jsonb_agg(fe.id order by fe.orden)
            from public.fase_ejercicios fe where fe.fase_id = fa.id
          ), '[]'::jsonb)
        ) order by fa.orden
      )
      from public.fases fa where fa.programa_id = pr.id
    ), '[]'::jsonb),
    'ejercicios', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id',              fe.id,
          'nombre',          ej.nombre,
          'categoria',       ej.categoria,
          'objetivo',        ej.objetivo,
          'posicionInicial', ej.posicion_inicial,
          'ejecucion',       ej.ejecucion,
          'material',        ej.material,
          'precauciones',    ej.precauciones,
          'erroresComunes',  ej.errores_comunes,
          'media',           ej.media,
          'notaFisio',       fe.nota,
          -- Solo si el fisio le deja ver las progresiones.
          'progresiones',    case when v_ver_prog then ej.progresiones else '[]'::jsonb end,
          'regresiones',     case when v_ver_prog then ej.regresiones  else '[]'::jsonb end,
          'dosificacion', jsonb_build_object(
            'series',      fe.series,
            'reps',        fe.reps,
            'mantener',    fe.mantener,
            'descanso',    fe.descanso,
            'lado',        fe.lado,
            'tempo',       fe.tempo,
            'rpeObjetivo', fe.rpe_objetivo
          )
        )
      )
      from public.fase_ejercicios fe
      join public.fases fa     on fa.id = fe.fase_id
      join public.ejercicios ej on ej.id = fe.ejercicio_id
      where fa.programa_id = pr.id
    ), '[]'::jsonb)
  )
  into v_res
  from public.programas pr
  where pr.paciente_id = v_id and pr.activo = true
  order by pr.creado_en desc
  limit 1;

  -- Paciente dado de alta pero sin rutina asignada todavía.
  return coalesce(v_res, jsonb_build_object(
    'meta',  jsonb_build_object('nombre', '', 'sinPrograma', true),
    'fases', '[]'::jsonb, 'ejercicios', '[]'::jsonb
  ));
end;
$$;


-- ---------------------------------------------------------------------------
-- 3. GUARDAR SESIÓN
--    `p_sesion` llega tal cual desde el móvil. Se lee campo a campo: lo que
--    no esté en esta lista se descarta, así que el cliente no puede escribir
--    columnas que no le tocan.
--
--    `id_local` lo genera el móvil. Si una sesión guardada sin cobertura se
--    reenvía dos veces, la segunda no duplica: actualiza la primera.
-- ---------------------------------------------------------------------------
create or replace function public.paciente_guardar_sesion(
  p_codigo text,
  p_sesion jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id      uuid := public.pac_resolver(p_codigo);
  v_sesion  uuid;
  v_fase    uuid;
  v_item    jsonb;
begin
  -- La fase debe pertenecer a un programa de ESTE paciente. Si no, se guarda
  -- la sesión sin fase en vez de aceptar un id ajeno.
  v_fase := nullif(p_sesion->>'faseId', '')::uuid;
  if v_fase is not null then
    perform 1
    from public.fases fa
    join public.programas pr on pr.id = fa.programa_id
    where fa.id = v_fase and pr.paciente_id = v_id;
    if not found then
      v_fase := null;
    end if;
  end if;

  insert into public.sesiones (
    paciente_id, fase_id, fase_nombre,
    eva_pre, eva_post, rpe, sueno, fatiga,
    comentario, duracion_seg, id_local, realizada_en
  ) values (
    v_id,
    v_fase,
    left(coalesce(p_sesion->>'faseNombre', ''), 200),
    nullif(p_sesion->>'evaPre',  '')::int,
    nullif(p_sesion->>'evaPost', '')::int,
    nullif(p_sesion->>'rpe',     '')::int,
    nullif(p_sesion->>'sueno',   '')::int,
    nullif(p_sesion->>'fatiga',  '')::int,
    left(coalesce(p_sesion->>'comentario', ''), 2000),
    coalesce(nullif(p_sesion->>'duracionSeg', '')::int, 0),
    nullif(p_sesion->>'idLocal', ''),
    coalesce(nullif(p_sesion->>'realizadaEn', '')::timestamptz, now())
  )
  on conflict (paciente_id, id_local) do update set
    eva_pre      = excluded.eva_pre,
    eva_post     = excluded.eva_post,
    rpe          = excluded.rpe,
    sueno        = excluded.sueno,
    fatiga       = excluded.fatiga,
    comentario   = excluded.comentario,
    duracion_seg = excluded.duracion_seg
  returning id into v_sesion;

  -- Detalle por ejercicio. Se rehace entero por si es un reenvío.
  delete from public.sesion_ejercicios where sesion_id = v_sesion;

  for v_item in
    select * from jsonb_array_elements(coalesce(p_sesion->'ejercicios', '[]'::jsonb))
  loop
    insert into public.sesion_ejercicios
      (sesion_id, ejercicio_id, nombre, completado, molestia, series_hechas)
    select
      v_sesion,
      ej.id,
      left(coalesce(v_item->>'nombre', ''), 200),
      coalesce((v_item->>'completado')::boolean, false),
      nullif(v_item->>'molestia', '')::int,
      coalesce(nullif(v_item->>'seriesHechas', '')::int, 0)
    from public.fase_ejercicios fe
    join public.fases fa      on fa.id = fe.fase_id
    join public.programas pr  on pr.id = fa.programa_id
    join public.ejercicios ej on ej.id = fe.ejercicio_id
    where fe.id = nullif(v_item->>'id', '')::uuid
      and pr.paciente_id = v_id;
  end loop;

  return jsonb_build_object('ok', true, 'id', v_sesion);
end;
$$;


-- ---------------------------------------------------------------------------
-- 4. HISTORIAL — solo si el fisio le deja verlo.
--    La gráfica de dolor se controla aparte del listado de sesiones.
-- ---------------------------------------------------------------------------
create or replace function public.paciente_historial(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id       uuid := public.pac_resolver(p_codigo);
  v_hist     boolean;
  v_grafica  boolean;
begin
  select coalesce((visibilidad->>'historial')::boolean, true),
         coalesce((visibilidad->>'grafica_dolor')::boolean, false)
    into v_hist, v_grafica
  from public.pacientes where id = v_id;

  if not v_hist then
    return jsonb_build_object('permitido', false, 'sesiones', '[]'::jsonb);
  end if;

  return jsonb_build_object(
    'permitido',   true,
    'verGrafica',  v_grafica,
    'sesiones', coalesce((
      select jsonb_agg(x order by x->>'fecha' desc)
      from (
        select jsonb_build_object(
          'fecha',      s.realizada_en,
          'faseNombre', s.fase_nombre,
          'hechos',     (select count(*) from public.sesion_ejercicios se
                         where se.sesion_id = s.id and se.completado),
          -- El EVA solo viaja si le dejan ver la gráfica.
          'evaPost',    case when v_grafica then s.eva_post else null end,
          'evaPre',     case when v_grafica then s.eva_pre  else null end
        ) as x
        from public.sesiones s
        where s.paciente_id = v_id
        order by s.realizada_en desc
        limit 60
      ) t
    ), '[]'::jsonb)
  );
end;
$$;


-- ---------------------------------------------------------------------------
-- 5. NOTAS del fisio al paciente.
-- ---------------------------------------------------------------------------
create or replace function public.paciente_notas(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id  uuid := public.pac_resolver(p_codigo);
  v_ver boolean;
begin
  select coalesce((visibilidad->>'notas')::boolean, true)
    into v_ver
  from public.pacientes where id = v_id;

  if not v_ver then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object('id', n.id, 'texto', n.texto,
                         'fecha', n.creada_en, 'leida', n.leida)
      order by n.creada_en desc
    )
    from (
      select * from public.notas
      where paciente_id = v_id
      order by creada_en desc limit 20
    ) n
  ), '[]'::jsonb);
end;
$$;


create or replace function public.paciente_marcar_nota(p_codigo text, p_nota uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := public.pac_resolver(p_codigo);
begin
  update public.notas
     set leida = true
   where id = p_nota and paciente_id = v_id;   -- solo las suyas
end;
$$;


-- ===========================================================================
-- PERMISOS
-- Estas seis son las ÚNICAS puertas del paciente. Nada más se le abre.
-- ===========================================================================
grant execute on function public.paciente_entrar(text)                  to anon, authenticated;
grant execute on function public.paciente_programa(text)                to anon, authenticated;
grant execute on function public.paciente_guardar_sesion(text, jsonb)   to anon, authenticated;
grant execute on function public.paciente_historial(text)               to anon, authenticated;
grant execute on function public.paciente_notas(text)                   to anon, authenticated;
grant execute on function public.paciente_marcar_nota(text, uuid)       to anon, authenticated;


-- ===========================================================================
-- NOTA SOBRE ATAQUES POR FUERZA BRUTA
--
-- El código tiene 12 caracteres de un alfabeto de 28: unas 2,3 × 10^17
-- combinaciones. Probar a ciegas no es viable, y Supabase limita la cadencia
-- de peticiones por su cuenta.
--
-- Aun así, cuando haya pacientes reales conviene añadir el PIN de 4 dígitos
-- que descartamos hoy por comodidad. Está anotado en el plan.
-- ===========================================================================
