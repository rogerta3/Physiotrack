#!/usr/bin/env python3
"""
Prueba el circuito completo de PhysioTrack contra la imitación de Supabase:
entrar con el enlace, cargar el programa, entrenar, guardar, y comprobar que
la sesión ha llegado a la base de datos.

Toca js/config.js para apuntar al servidor de pruebas y lo restaura al final.
"""
import re
import json, pathlib, subprocess, sys, time
from playwright.sync_api import sync_playwright

BASE    = "http://127.0.0.1:8099"
PROYECTO = pathlib.Path(__file__).resolve().parent.parent
CONFIG   = PROYECTO / "js" / "config.js"
OUT      = pathlib.Path(__file__).resolve().parent / "capturas"
OUT.mkdir(parents=True, exist_ok=True)


def apuntar_a_pruebas(texto):
    """Redirige config.js al servidor de pruebas, conserve lo que conserve."""
    texto = re.sub(r"SUPABASE_URL:\s*'[^']*'",
                   f"SUPABASE_URL:      '{BASE}'", texto)
    texto = re.sub(r"SUPABASE_ANON_KEY:\s*'[^']*'",
                   "SUPABASE_ANON_KEY: 'clave-de-prueba'", texto)
    return texto


errores = []


def sql(q):
    r = subprocess.run(
        ["su", "pgtest", "-c",
         f"psql -h /tmp/pgsock -p 5433 -U postgres -d pt_app -tAc \"{q}\""],
        capture_output=True, text=True)
    salida = r.stdout.strip()
    # psql añade líneas de estado ("INSERT 0 1") tras el resultado.
    return salida.splitlines()[0].strip() if salida else ""


def codigo_paciente():
    return sql("select codigo from public.pacientes limit 1")


def reiniciar_base():
    """Base recién creada y con el paciente de ejemplo. Prueba repetible."""
    subprocess.run(["su", "pgtest", "-c",
                    "psql -h /tmp/pgsock -p 5433 -U postgres -q "
                    "-c 'drop database if exists pt_app'"], capture_output=True)
    subprocess.run(["su", "pgtest", "-c",
                    "psql -h /tmp/pgsock -p 5433 -U postgres -q "
                    "-c 'create database pt_app'"], capture_output=True)

    for f in [PROYECTO / "test" / "00-simular-supabase.sql",
              PROYECTO / "sql" / "01-esquema.sql",
              PROYECTO / "sql" / "02-funciones-paciente.sql"]:
        r = subprocess.run(["su", "pgtest", "-c",
                            f"psql -h /tmp/pgsock -p 5433 -U postgres -d pt_app "
                            f"-v ON_ERROR_STOP=1 -q -f {f}"],
                           capture_output=True, text=True)
        if r.returncode:
            raise SystemExit(f"No se pudo cargar {f.name}: {r.stderr[:200]}")

    subprocess.run(["su", "pgtest", "-c",
                    "psql -h /tmp/pgsock -p 5433 -U postgres -d pt_app -q -c "
                    "'grant connect on database pt_app to anon, authenticated'"],
                   capture_output=True)

    # El paciente de ejemplo necesita que exista un usuario.
    subprocess.run(["su", "pgtest", "-c",
                    "psql -h /tmp/pgsock -p 5433 -U postgres -d pt_app -q -c "
                    "\"insert into auth.users (email) values ('fisio@test')\""],
                   capture_output=True)
    subprocess.run(["su", "pgtest", "-c",
                    "psql -h /tmp/pgsock -p 5433 -U postgres -d pt_app -q -f "
                    + str(PROYECTO / "sql" / "03-datos-prueba.sql")],
                   capture_output=True, text=True)


def main():
    original = CONFIG.read_text(encoding="utf-8")
    reiniciar_base()
    cod = codigo_paciente()
    print(f"Código del paciente de prueba: {cod}\n")

    # Apunta la app al servidor de pruebas.
    CONFIG.write_text(apuntar_a_pruebas(original), encoding="utf-8")

    try:
        with sync_playwright() as p:
            br = p.chromium.launch()
            ctx = br.new_context(viewport={"width": 390, "height": 844},
                                 device_scale_factor=2)
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errores.append(f"[pageerror] {e}"))
            pg.on("console", lambda m: errores.append(f"[console.{m.type}] {m.text}")
                  if m.type == "error" else None)

            def shot(n, full=False):
                pg.wait_for_timeout(500)
                pg.screenshot(path=str(OUT / f"{n}.png"), full_page=full)
                print(f"  · {n}")

            # ---------- 1. Entrar por el enlace ----------
            print("1. Entrada por enlace del fisio")
            pg.goto(f"{BASE}/index.html#/p/{cod}")
            pg.wait_for_timeout(2500)
            shot("pt-01-inicio", full=True)

            assert pg.locator(".hero h1").count() == 1, "No se cargó el programa"
            titulo = pg.locator(".hero h1").inner_text()
            print(f"   programa cargado: «{titulo}»")
            assert "prueba" in titulo.lower(), f"Título inesperado: {titulo}"

            # El código debe desaparecer de la barra de direcciones.
            assert f"/p/{cod}" not in pg.url, f"El código sigue en la URL: {pg.url}"
            print("   el código se retira de la URL  ✓")

            # ---------- 2. Visibilidad por defecto ----------
            print("\n2. Visibilidad")
            vis = pg.evaluate("() => ({ graf: Datos.puedeVer('grafica_dolor'),"
                              " hist: Datos.puedeVer('historial') })")
            print(f"   gráfica de dolor: {vis['graf']}  ·  historial: {vis['hist']}")
            assert vis["graf"] is False, "La gráfica debería venir apagada por defecto"
            assert vis["hist"] is True, "El historial debería venir encendido"

            # ---------- 3. Los ejercicios llegan ----------
            print("\n3. Ejercicios")
            pg.goto(f"{BASE}/index.html#/ejercicios")
            pg.wait_for_timeout(900)
            n = pg.locator(".card-link").count()
            print(f"   ejercicios recibidos: {n}")
            assert n == 3, f"Se esperaban 3 ejercicios, hay {n}"
            shot("pt-02-ejercicios", full=True)

            # ---------- 4. Entrenar ----------
            print("\n4. Sesión de entrenamiento")
            fase = pg.evaluate("() => PROGRAMA.fases[0].id")
            pg.goto(f"{BASE}/index.html#/entreno/{fase}")
            pg.wait_for_timeout(900)

            pg.locator('[data-scale="evaPre"][data-value="4"]').click()
            pg.locator('[data-accion="empezar"]').first.click()
            pg.wait_for_timeout(700)
            shot("pt-03-entreno", full=True)

            # Marca molestia en el primer ejercicio.
            pg.locator('[data-molestia="4"]').first.click()
            pg.wait_for_timeout(300)
            print("   molestia marcada en el ejercicio 1")

            # Recorre los tres ejercicios. Con 3+2+2 series hacen falta siete
            # pulsaciones; se deja margen y se corta al llegar al cierre.
            for i in range(20):
                if pg.locator('[data-accion="guardar"]').count() > 0:
                    break
                b = pg.locator('[data-accion="serie-hecha"], '
                               '[data-accion="siguiente-ejercicio"], '
                               '[data-accion="terminar"]').first
                if b.count() == 0:
                    print(f"   paso {i}: no hay botón de avance")
                    break
                etiqueta = b.inner_text().strip().replace("\n", " ")
                b.click()
                pg.wait_for_timeout(700)
                print(f"   paso {i+1}: «{etiqueta}»")

            assert pg.locator('[data-accion="guardar"]').count() == 1, \
                "No se llegó a la pantalla de cierre"

            # Contexto opcional plegado.
            det = pg.locator("details.acc")
            assert det.count() >= 1, "Falta el bloque de contexto opcional"
            assert not det.first.evaluate("e => e.open"), \
                "El contexto debería venir plegado"
            print("   el contexto del día viene plegado  ✓")

            det.first.click()
            pg.wait_for_timeout(400)
            pg.locator('[data-scale="sueno"][data-value="7"]').click()
            pg.locator('[data-scale="fatiga"][data-value="3"]').click()
            pg.locator('[data-scale="evaPost"][data-value="2"]').click()
            pg.locator('[data-scale="rpe"][data-value="6"]').click()
            pg.locator("[data-nota]").fill("Prueba de circuito completo")
            pg.wait_for_timeout(300)
            shot("pt-04-cierre", full=True)

            pg.locator('[data-accion="guardar"]').click()
            pg.wait_for_timeout(2500)
            shot("pt-05-fin", full=True)

            # ---------- 5. ¿Llegó a la base? ----------
            print("\n5. Comprobación en la base de datos")
            fila = sql("select eva_pre||'|'||eva_post||'|'||rpe||'|'||sueno||'|'||fatiga"
                       "||'|'||comentario from public.sesiones "
                       "order by creada_en desc limit 1")
            print(f"   sesión guardada: {fila}")
            assert fila, "No llegó ninguna sesión a la base"
            partes = fila.split("|")
            assert partes[0] == "4",  f"EVA previo incorrecto: {partes[0]}"
            assert partes[1] == "2",  f"EVA posterior incorrecto: {partes[1]}"
            assert partes[2] == "6",  f"RPE incorrecto: {partes[2]}"
            assert partes[3] == "7",  f"Sueño incorrecto: {partes[3]}"
            assert partes[4] == "3",  f"Fatiga incorrecta: {partes[4]}"
            print("   EVA, RPE, sueño y fatiga correctos  ✓")

            mol = sql("select count(*) from public.sesion_ejercicios where molestia = 4")
            print(f"   ejercicios con molestia registrada: {mol}")
            assert int(mol) >= 1, "No se guardó la molestia por ejercicio"

            det_ej = sql("select count(*) from public.sesion_ejercicios se "
                         "join public.sesiones s on s.id = se.sesion_id "
                         "where s.comentario = 'Prueba de circuito completo'")
            print(f"   detalle por ejercicio guardado: {det_ej} filas")
            assert int(det_ej) >= 1, "No se guardó el detalle por ejercicio"

            # ---------- 6. El fisio cambia la rutina y llega ----------
            print("\n6. El cambio del fisio llega al paciente")
            sql("update public.programas set nombre = 'Programa modificado por el fisio'")
            pg.evaluate("() => App.refrescar()")
            pg.wait_for_timeout(1500)
            pg.goto(f"{BASE}/index.html#/inicio")
            pg.wait_for_timeout(1200)
            nuevo = pg.locator(".hero h1").inner_text()
            print(f"   el paciente ve ahora: «{nuevo}»")
            assert "modificado" in nuevo.lower(), \
                f"El cambio del fisio no llegó (sigue: {nuevo})"
            shot("pt-06-cambio", full=True)

            # ---------- 7. Sin cobertura ----------
            print("\n7. Comportamiento sin cobertura")
            ctx.set_offline(True)
            pg.goto(f"{BASE}/index.html#/inicio")
            pg.wait_for_timeout(1500)
            # Con la copia guardada, la app debe seguir abriendo.
            cargada = pg.evaluate("() => !!(window.PROGRAMA && PROGRAMA.fases.length)")
            print(f"   la app abre sin conexión: {cargada}")
            ctx.set_offline(False)

            # ---------- 8. Código inválido en arranque en frío ----------
            print("\n8. Código inválido (arranque en frío)")
            pg.evaluate("() => { localStorage.clear(); }")
            pg.goto(f"{BASE}/index.html#/p/CODIGOFALSO9")
            pg.reload()           # cambiar solo el hash no recarga el documento
            pg.wait_for_timeout(2800)
            tiene_error = pg.locator(".note--danger").count() > 0
            tiene_campo = pg.locator("#campo-codigo").count() > 0
            print(f"   pantalla de acceso: {tiene_campo}  ·  con aviso: {tiene_error}")
            assert tiene_campo, "No se muestra la pantalla de acceso"
            assert tiene_error, "No se avisa de que el código no vale"
            shot("pt-07-codigo-malo", full=True)

            # ---------- 9. Enlace nuevo con la app ya abierta ----------
            # El navegador no recarga al cambiar solo el hash, así que la app
            # tiene que atender el cambio de sesión por su cuenta.
            print("\n9. Enlace nuevo estando ya dentro")
            pg.goto(f"{BASE}/index.html#/p/{cod}")
            pg.reload()
            pg.wait_for_timeout(2500)
            assert pg.locator(".hero h1").count() == 1, "No entró con el código bueno"
            print(f"   dentro como: {pg.evaluate('() => Datos.paciente().nombre')}")

            otro = sql("insert into public.pacientes (fisio_id, nombre, codigo) "
                       "select fisio_id, 'Segundo paciente', public.generar_codigo() "
                       "from public.pacientes limit 1 returning codigo")
            print(f"   segundo paciente creado: {otro}")

            # Sin recargar: solo cambia el hash, como al pulsar un enlace.
            pg.evaluate(f"() => {{ location.hash = '#/p/{otro}'; }}")
            pg.wait_for_timeout(2500)
            quien = pg.evaluate("() => Datos.paciente() && Datos.paciente().nombre")
            print(f"   tras el enlace nuevo, la app muestra: {quien}")
            assert quien == "Segundo paciente", \
                f"La app no cambió de paciente (sigue en {quien})"
            print("   cambia de sesión sin recargar  ✓")
            shot("pt-08-cambio-paciente", full=True)

            ctx.close()
            br.close()
    finally:
        CONFIG.write_text(original, encoding="utf-8")
        print("\n(js/config.js restaurado a su estado de entrega)")

    print("\n" + "=" * 55)
    # La prueba 8 provoca un 400 a propósito (código inválido): el navegador
    # lo registra en consola aunque la app lo gestione bien. No es un fallo.
    def ruido(e):
        e = e.lower()
        return ("favicon" in e or "manifest" in e
                or ("400" in e and "failed to load resource" in e))

    reales = [e for e in dict.fromkeys(errores) if not ruido(e)]
    if reales:
        print(f"Errores de consola ({len(reales)}):")
        for e in reales:
            print("  -", e[:200])
        sys.exit(1)
    print("Consola limpia. Circuito completo verificado.")


try:
    main()
except AssertionError as e:
    print(f"\n  FALLO: {e}")
    sys.exit(1)
