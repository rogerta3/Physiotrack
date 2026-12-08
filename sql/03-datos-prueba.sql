-- ===========================================================================
-- PhysioTrack — Datos de prueba
-- ---------------------------------------------------------------------------
-- Pégalo DESPUÉS de los dos anteriores, y SOLO cuando ya te hayas registrado
-- en la app (necesita que exista tu usuario).
--
-- Crea un paciente de prueba con tres ejercicios, para poder comprobar el
-- circuito completo esta noche sin esperar a tener contenido real.
--
-- Los ejercicios llevan nombre genérico a propósito: son de relleno técnico,
-- no una pauta clínica. Los reales los montarás tú desde la biblioteca.
--
-- Al final te devuelve el enlace del paciente. Cópialo.
-- ===========================================================================

do $$
declare
  v_fisio    uuid;
  v_paciente uuid;
  v_programa uuid;
  v_fase     uuid;
  v_codigo   text;
  v_e1 uuid; v_e2 uuid; v_e3 uuid;
begin
  -- Coge el usuario más antiguo: en una cuenta recién creada, eres tú.
  select id into v_fisio from auth.users order by created_at limit 1;

  if v_fisio is null then
    raise exception
      'No hay ningún usuario. Regístrate primero en la app y vuelve a ejecutar esto.';
  end if;

  insert into public.fisios (id, nombre, centro)
  values (v_fisio, 'Fisioterapeuta', 'PhysioTrack')
  on conflict (id) do nothing;

  -- ---------- Paciente ----------
  v_codigo := public.generar_codigo();

  insert into public.pacientes (fisio_id, nombre, codigo)
  values (v_fisio, 'Paciente de prueba', v_codigo)
  returning id into v_paciente;

  -- ---------- Biblioteca ----------
  insert into public.ejercicios (fisio_id, nombre, categoria, objetivo, posicion_inicial, ejecucion)
  values (v_fisio, 'Ejercicio de prueba 1', 'control',
          'Comprobar el temporizador de isométricos.',
          'Posición de partida de prueba.',
          '["Primer paso de prueba", "Segundo paso de prueba"]'::jsonb)
  returning id into v_e1;

  insert into public.ejercicios (fisio_id, nombre, categoria, objetivo, posicion_inicial, ejecucion)
  values (v_fisio, 'Ejercicio de prueba 2', 'fuerza',
          'Comprobar series y repeticiones sin temporizador.',
          'Posición de partida de prueba.',
          '["Paso único de prueba"]'::jsonb)
  returning id into v_e2;

  insert into public.ejercicios (fisio_id, nombre, categoria, objetivo, posicion_inicial, ejecucion)
  values (v_fisio, 'Ejercicio de prueba 3', 'movilidad',
          'Comprobar el trabajo por lados.',
          'Posición de partida de prueba.',
          '["Paso de prueba A", "Paso de prueba B"]'::jsonb)
  returning id into v_e3;

  -- ---------- Programa y fase ----------
  insert into public.programas
    (paciente_id, fisio_id, nombre, subtitulo, objetivo,
     indicaciones, duracion_semanas, sesiones_por_semana)
  values
    (v_paciente, v_fisio, 'Programa de prueba', 'Verificación técnica',
     'Comprobar que el circuito completo funciona de punta a punta.',
     '["Indicación de prueba A", "Indicación de prueba B"]'::jsonb, 3, 3)
  returning id into v_programa;

  insert into public.fases (programa_id, nombre, subtitulo, objetivo, color, orden)
  values (v_programa, 'Bloque de prueba', 'Sesiones 1-3',
          'Objetivo de prueba del bloque.', 'teal', 0)
  returning id into v_fase;

  -- ---------- Dosificación para este paciente ----------
  insert into public.fase_ejercicios
    (fase_id, ejercicio_id, orden, series, reps, mantener, descanso, lado, rpe_objetivo)
  values
    (v_fase, v_e1, 0, 3, null, 5,  20, 'unilateral', '4-6'),
    (v_fase, v_e2, 1, 2, 10,  null, 30, 'ambos',      '5-7'),
    (v_fase, v_e3, 2, 2, 8,   null, null, 'unilateral', '');

  -- ---------- Una nota ----------
  insert into public.notas (paciente_id, fisio_id, texto)
  values (v_paciente, v_fisio,
          'Nota de prueba: si ves esto en tu app, las notas funcionan.');

  raise notice '';
  raise notice '=====================================================';
  raise notice '  Paciente de prueba creado.';
  raise notice '';
  raise notice '  CÓDIGO: %', v_codigo;
  raise notice '';
  raise notice '  Enlace:  .../index.html#/p/%', v_codigo;
  raise notice '=====================================================';
end $$;


-- Si no ves el aviso de arriba, saca el código con esto:
select nombre, codigo, creado_en
from public.pacientes
order by creado_en desc
limit 5;
