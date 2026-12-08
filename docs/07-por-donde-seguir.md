# Por dónde seguir

Escrito al cerrar el 8 de diciembre de 2026, para poder retomarlo sin acordarse
de nada. Lo de arriba es lo primero que hay que hacer.

---

## Dónde está cada cosa ahora mismo

**Lo publicado** está en https://rogerta3.github.io/Physiotrack/ y es
exactamente lo que hay en la rama `main`. Dos personas lo están usando como
prueba, con rutina y sesiones de verdad en el Supabase real.

**El arreglo de la pérdida de sesiones NO está publicado.** Está escrito y
guardado en una rama aparte, `arreglo-perdida-sesiones` (commit `c952d88`),
precisamente para que `main` siga siendo igual que lo publicado y no se suba
por accidente algo sin comprobar.

Para verlo:

```powershell
git log --oneline --all --decorate -5
```

**Lo que queda por comprobar de ese arreglo** son dos cosas, y las dos
necesitan un paciente de prueba vivo: un envío bueno de punta a punta, y
provocar un rechazo del servidor sobre una sesión concreta para ver que la
aparta en vez de perderla. El caso del enlace caducado —el peor, porque perdía
el dato del todo— ya se probó contra el Supabase real y pasa.

---

## 1. Publicar el arreglo · lo primero

Es lo único bloqueante: mientras no se suba, la app que están usando esas dos
personas **puede decir «guardado» sin que la sesión haya llegado**.

1. Abre el panel **desde la dirección publicada**, no desde el archivo del
   ordenador: https://rogerta3.github.io/Physiotrack/panel.html
   (Desde `file://` el panel genera enlaces que no le sirven a nadie.)
2. **Pacientes → Nuevo paciente.** Nómbralo `Prueba`. Es desechable: se borra
   al terminar.
3. Entra en su ficha, **Editor de rutina**, y ponle un ejercicio cualquiera de
   la biblioteca. Con uno basta.
4. En su ficha, sección **«Su acceso»**, pulsa **Copiar**. Eso copia su enlace
   completo.
5. Pega ese enlace en la sesión **«Arreglar la pérdida silenciosa de sesiones»**
   de Claude Code, que está esperando justo eso. Con él cierra las dos pruebas
   que faltan, termina los documentos y fusiona la rama a `main`.
6. Cuando esté fusionado y subido, **borra el paciente de prueba**. El panel no
   tiene borrado real, solo «dar de baja», así que se hace por SQL en Supabase
   como se hizo con el anterior.

Si la comprobación encontrara algo, se arregla antes de fusionar. La rama está
ahí para eso.

## 2. Decirle al paciente por qué no ve la gráfica de dolor

Diez minutos. `js/views/progreso.js`, función `evolucionHTML`: con menos de dos
sesiones devuelve cadena vacía y la sección desaparece sin más. El fisio
enciende el interruptor, el paciente mira y no hay nada, así que parece roto.

Basta con poner, en lugar de nada, una línea del tipo «Con una segunda sesión
aparecerá aquí la evolución de tu dolor».

Pasó de verdad el 8 de diciembre: el interruptor estaba bien y el enfado era
por esto.

## 3. Que Progreso lea del servidor y respete la visibilidad

Entre una y dos horas, y **después del punto 1**, porque toca los mismos
archivos y dos manos en el mismo archivo acaban mal.

El detalle está en `06-pendientes.md`, «La pantalla de Progreso no consulta la
visibilidad». En resumen: `Datos.puedeVer()` y `Datos.historial()` están
escritas y no se llaman desde ningún sitio, así que apagar la gráfica de dolor
no la quita del móvil del paciente, y quien cambie de teléfono ve su Progreso
vacío aunque el servidor tenga sus sesiones.

## 4. Antes de un paciente que no sea un conocido

Por este orden, y está todo detallado en `06-pendientes.md`:

- **PIN de 4 dígitos** además del enlace. Hoy quien tiene el enlace entra.
- **Aviso cuando el navegador no guarda nada** (media hora). Todo el arreglo
  del punto 1 descansa en el almacenamiento del navegador, y una ventana de
  incógnito lo borra al cerrarse.
- **RGPD**: consentimiento explícito, contrato con Supabase, confirmar que el
  proyecto está en la UE, política de privacidad.
- **Borrado y exportación** de los datos de un paciente. Hoy no existe ninguno
  de los dos, y los dos son un derecho.

---

## Cosas pequeñas que conviene no volver a buscar

- **El código de un paciente** está en su ficha del panel, sección «Su acceso»,
  con el enlace entero y un botón de copiar. «Nuevo código» invalida el enlace
  anterior al instante, así que no se pulsa por curiosear.
- **El panel hay que abrirlo desde la dirección publicada.** Desde el archivo
  local genera enlaces `file://` que solo funcionan en este ordenador.
- **Este repositorio es público.** No van ahí nombres de pacientes, sus códigos
  ni sus textos. Un EVA junto a un nombre es dato de salud.
- **`git` no está en el PATH de la terminal nueva** de este ordenador. Si da
  «no se reconoce», esto lo arregla para esa ventana:

```powershell
$env:Path += ';C:\Program Files\Git\cmd'
```
