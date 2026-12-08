#!/usr/bin/env python3
"""
Circuito completo de PhysioTrack en navegador:

  fisio se registra → crea ejercicios → da de alta un paciente →
  le monta la rutina → el paciente entrena desde su enlace →
  el fisio ve la sesión → cambia la visibilidad → el paciente lo nota

Es la prueba que decide si el proyecto funciona.
"""
import re
import json, subprocess, pathlib, sys
from playwright.sync_api import sync_playwright

BASE   = "http://127.0.0.1:8099"
PROYECTO = pathlib.Path(__file__).resolve().parent.parent
CONFIG = PROYECTO / "js" / "config.js"
OUT    = pathlib.Path(__file__).resolve().parent / "capturas"
OUT.mkdir(parents=True, exist_ok=True)

CORREO = "roger@physiotrack.test"
CLAVE  = "clave-de-prueba-123"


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
    s = r.stdout.strip()
    return s.splitlines()[0].strip() if s else ""


def reiniciar_base():
    """Base recién creada, para que la prueba sea repetible y no arrastre."""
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


def main():
    original = CONFIG.read_text(encoding="utf-8")
    reiniciar_base()
    CONFIG.write_text(
        apuntar_a_pruebas(original), encoding="utf-8")

    try:
        with sync_playwright() as p:
            br = p.chromium.launch()

            # ============ LADO FISIO (portátil) ============
            ctxF = br.new_context(viewport={"width": 1340, "height": 900})
            fis = ctxF.new_page()
            fis.on("pageerror", lambda e: errores.append(f"[panel pageerror] {e}"))
            fis.on("console", lambda m: errores.append(f"[panel console] {m.text}")
                   if m.type == "error" else None)

            def shotF(n, full=False):
                fis.wait_for_timeout(500)
                fis.screenshot(path=str(OUT / f"{n}.png"), full_page=full)
                print(f"  · {n}")

            print("\n1. El fisio crea su cuenta")
            fis.goto(f"{BASE}/panel.html")
            fis.wait_for_timeout(1200)
            shotF("pn-01-acceso")
            assert fis.locator("#form-acceso").count() == 1, "No sale la pantalla de acceso"

            fis.locator('[data-modo="registrar"]').click()
            fis.wait_for_timeout(500)
            fis.fill("#f-nombre", "Roger Torres")
            fis.fill("#f-correo", CORREO)
            fis.fill("#f-clave", CLAVE)
            fis.locator('#form-acceso button[type="submit"]').click()
            fis.wait_for_timeout(2500)

            assert fis.locator(".pacientes, .empty").count() > 0, \
                f"No entró al panel (url {fis.url})"
            print("   dentro del panel  ✓")
            shotF("pn-02-vacio", full=True)

            print("\n2. Crea dos ejercicios en su biblioteca")
            for nombre, cat, pasos in [
                ("Puente glúteo", "fuerza", "Tumbado boca arriba\nEleva la pelvis"),
                ("Movilidad torácica", "movilidad", "En cuadrupedia\nRota el tronco"),
            ]:
                fis.goto(f"{BASE}/panel.html#/biblioteca")
                fis.wait_for_timeout(1200)
                fis.locator('[data-accion="nuevo"]').click()
                fis.wait_for_timeout(600)
                fis.fill("#e-nombre", nombre)
                fis.select_option("#e-cat", cat)
                fis.fill("#e-obj", "Objetivo de " + nombre)
                fis.fill("#e-ejec", pasos)
                fis.fill("#e-prec", "Para si duele más de 6")
                fis.locator("#b-guardar").click()
                fis.wait_for_timeout(1600)

            n = int(sql("select count(*) from public.ejercicios"))
            print(f"   ejercicios en la biblioteca: {n}")
            assert n == 2, f"Se esperaban 2 ejercicios, hay {n}"
            shotF("pn-03-biblioteca", full=True)

            print("\n3. Da de alta a un paciente")
            fis.goto(f"{BASE}/panel.html#/pacientes")
            fis.wait_for_timeout(1300)
            fis.locator('[data-accion="alta"]').first.click()
            fis.wait_for_timeout(600)
            fis.fill("#nuevo-nombre", "Marta G.")
            fis.locator("#btn-crear").click()
            fis.wait_for_timeout(2000)

            assert fis.locator("#btn-copiar").count() == 1, "No sale el enlace del paciente"
            codigo = sql("select codigo from public.pacientes limit 1")
            print(f"   paciente creado · código {codigo}")
            shotF("pn-04-enlace")
            fis.locator('[data-cerrar]').first.click()
            fis.wait_for_timeout(800)

            print("\n4. Le monta la rutina")
            pid = sql("select id from public.pacientes limit 1")
            fis.goto(f"{BASE}/panel.html#/rutina/{pid}")
            fis.wait_for_timeout(2200)
            assert fis.locator(".biblio-item").count() == 2, "La biblioteca no aparece"

            fis.locator(".biblio-item").first.click()
            fis.wait_for_timeout(1200)
            fis.locator(".biblio-item").nth(1).click()
            fis.wait_for_timeout(1200)

            asignados = int(sql("select count(*) from public.fase_ejercicios"))
            print(f"   ejercicios asignados: {asignados}")
            assert asignados == 2, f"Se esperaban 2 asignados, hay {asignados}"

            # Dosificación del primero
            campos = fis.locator('[data-dosis="series"]')
            campos.first.fill("3")
            fis.locator('[data-dosis="mantener"]').first.fill("8")
            fis.locator('[data-dosis="descanso"]').first.fill("4")
            fis.locator("h1").click()        # provoca el guardado al salir del campo
            fis.wait_for_timeout(1800)

            series = sql("select series from public.fase_ejercicios "
                         "where series is not null limit 1")
            mant = sql("select mantener from public.fase_ejercicios "
                       "where mantener is not null limit 1")
            print(f"   dosificación guardada: {series} series · {mant} s")
            assert series == "3" and mant == "8", "La dosificación no se guardó"
            shotF("pn-05-editor", full=True)

            # ============ LADO PACIENTE (móvil) ============
            print("\n5. El paciente abre su enlace y entrena")
            ctxP = br.new_context(viewport={"width": 390, "height": 844},
                                  device_scale_factor=2)
            pac = ctxP.new_page()
            pac.on("pageerror", lambda e: errores.append(f"[app pageerror] {e}"))

            pac.goto(f"{BASE}/index.html#/p/{codigo}")
            pac.wait_for_timeout(2800)
            assert pac.locator(".hero h1").count() == 1, "El paciente no entró"
            print(f"   ve su programa: «{pac.locator('.hero h1').inner_text()}»")
            assert pac.locator(".phase").count() >= 1, "No le llegan las fases"
            pac.screenshot(path=str(OUT / "pn-06-paciente.png"), full_page=True)
            print("  · pn-06-paciente")

            fase = pac.evaluate("() => PROGRAMA.fases[0].id")
            pac.goto(f"{BASE}/index.html#/entreno/{fase}")
            pac.wait_for_timeout(1200)
            pac.locator('[data-scale="evaPre"][data-value="5"]').click()
            pac.locator('[data-accion="empezar"]').first.click()
            pac.wait_for_timeout(900)
            pac.locator('[data-molestia="7"]').first.click()
            pac.wait_for_timeout(400)

            for _ in range(14):
                if pac.locator('[data-accion="guardar"]').count() > 0:
                    break
                b = pac.locator('[data-accion="serie-hecha"], '
                                '[data-accion="siguiente-ejercicio"], '
                                '[data-accion="terminar"]').first
                if b.count() == 0:
                    break
                b.click()
                pac.wait_for_timeout(700)

            assert pac.locator('[data-accion="guardar"]').count() == 1, "No llegó al cierre"
            pac.locator('[data-scale="evaPost"][data-value="8"]').click()
            pac.locator('[data-scale="rpe"][data-value="7"]').click()
            pac.locator("[data-nota]").fill("Me ha molestado bastante el primero")
            pac.wait_for_timeout(300)
            pac.locator('[data-accion="guardar"]').click()
            pac.wait_for_timeout(2800)
            print("   sesión registrada por el paciente  ✓")

            ses = int(sql("select count(*) from public.sesiones"))
            assert ses == 1, f"La sesión no llegó a la base (hay {ses})"

            print("\n6. El fisio ve la sesión y el aviso")
            fis.goto(f"{BASE}/panel.html#/pacientes")
            fis.wait_for_timeout(2200)
            nivel = fis.locator(".pac").first.get_attribute("data-nivel")
            aviso = fis.locator(".pac__aviso").count()
            print(f"   estado del paciente: {nivel} · avisos visibles: {aviso}")
            assert nivel == "rojo", f"Con EVA 8 debería saltar en rojo, está en {nivel}"
            assert aviso >= 1, "No se muestra ningún aviso"
            shotF("pn-07-lista-aviso", full=True)

            fis.goto(f"{BASE}/panel.html#/paciente/{pid}")
            fis.wait_for_timeout(2200)
            assert fis.locator(".ses").count() == 1, "La sesión no sale en la ficha"

            # De un vistazo, con la sesión plegada, debe verse que hay comentario.
            resumen = fis.locator(".ses summary").first.inner_text()
            assert "Comentario" in resumen, f"No se avisa del comentario: {resumen}"
            assert "EVA5→8" in resumen.replace(" ", ""), \
                f"El resumen no muestra el salto de EVA: {resumen}"
            print(f"   resumen plegado: {resumen.strip()[:70]}")

            # Y al desplegar, el comentario y el detalle por ejercicio.
            fis.locator(".ses summary").first.click()
            fis.wait_for_timeout(700)
            detalle = fis.locator(".ses__cuerpo").first.inner_text()
            assert "molestado" in detalle, "El comentario no aparece al desplegar"
            assert "Puente" in detalle or "Movilidad" in detalle, \
                "No sale el detalle por ejercicio"
            print("   al desplegar: comentario y detalle por ejercicio  ✓")
            shotF("pn-08-ficha", full=True)

            print("\n7. El fisio cambia la visibilidad")
            antes = sql("select visibilidad->>'grafica_dolor' from public.pacientes limit 1")
            fis.locator('[data-visib="grafica_dolor"]').click()
            fis.wait_for_timeout(1800)
            despues = sql("select visibilidad->>'grafica_dolor' from public.pacientes limit 1")
            print(f"   gráfica de dolor: {antes} → {despues}")
            assert antes != despues, "El interruptor no guardó el cambio"

            # Y el paciente lo nota sin recargar: basta con que la app
            # refresque sus datos, que es lo que hace al navegar.
            ok = pac.evaluate("async () => await Datos.refrescarPaciente()")
            ve = pac.evaluate("() => Datos.puedeVer('grafica_dolor')")
            print(f"   tras refrescar, el paciente ve la gráfica: {ve}")
            assert str(ve).lower() == despues, \
                f"El cambio no llegó al paciente (ve={ve}, esperado {despues})"
            print("   el cambio de visibilidad llega al paciente  ✓")

            # Y también al recargar del todo.
            pac.reload()
            pac.wait_for_timeout(2500)
            ve2 = pac.evaluate("() => Datos.puedeVer('grafica_dolor')")
            assert str(ve2).lower() == despues, "Tras recargar tampoco llega"
            print("   y se mantiene tras recargar  ✓")

            print("\n8. El fisio le escribe una nota")
            fis.goto(f"{BASE}/panel.html#/paciente/{pid}")
            fis.wait_for_timeout(2000)
            fis.fill("#nota-texto", "Baja el primero a 2 series esta semana")
            fis.locator('[data-accion="nota"]').click()
            fis.wait_for_timeout(2000)
            notas = int(sql("select count(*) from public.notas"))
            print(f"   notas guardadas: {notas}")
            assert notas == 1, "La nota no se guardó"

            ctxF.close(); ctxP.close(); br.close()
    finally:
        CONFIG.write_text(original, encoding="utf-8")
        print("\n(js/config.js restaurado)")

    print("\n" + "=" * 58)
    def ruido(e):
        e = e.lower()
        return "favicon" in e or "manifest" in e or \
               ("400" in e and "failed to load resource" in e)
    reales = [e for e in dict.fromkeys(errores) if not ruido(e)]
    if reales:
        print(f"Errores de consola ({len(reales)}):")
        for e in reales:
            print("  -", e[:220])
        sys.exit(1)
    print("Circuito completo fisio ↔ paciente verificado. Consola limpia.")


try:
    main()
except AssertionError as e:
    print(f"\n  FALLO: {e}")
    sys.exit(1)
