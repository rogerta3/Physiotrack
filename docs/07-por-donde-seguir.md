# Por dónde seguir

Escrito el 8 de diciembre de 2026 y al día el 10, para poder retomarlo sin
acordarse de nada. Lo de arriba es lo primero que hay que hacer.

---

## Dónde está cada cosa ahora mismo

**Lo publicado** está en https://rogerta3.github.io/Physiotrack/ y es
exactamente lo que hay en la rama `main`. Dos personas lo están usando como
prueba, con rutina y sesiones de verdad en el Supabase real.

**El arreglo de la pérdida de sesiones ya está publicado** (10 de diciembre de
2026), comprobado antes con un paciente desechable: envío bueno por la
interfaz, rechazo del servidor provocado a propósito que se aparta sin
perderse, y cola que sube sola al volver la red. El detalle está en
`06-pendientes.md`.

**Cómo se probó, por si hace falta repetirlo.** La versión sin publicar se
sirvió en un servidor local para poder usarla en el navegador contra el
Supabase real (en este ordenador no hay Python ni Node, así que el servidor es
un script de PowerShell con un socket; el entorno de pruebas de `test/` pide
Linux). Para provocar un rechazo de verdad basta mandar una sesión con un EVA
de 42: la base lo rechaza por su propia restricción `sesiones_eva_pre_check`.

**Queda por limpiar:** borrar el paciente desechable `prueba 1` del Supabase.
El panel no tiene borrado real, solo «dar de baja», así que se hace por SQL
como se hizo con el anterior.

---

## 1. Decirle al paciente por qué no ve la gráfica de dolor

Diez minutos. `js/views/progreso.js`, función `evolucionHTML`: con menos de dos
sesiones devuelve cadena vacía y la sección desaparece sin más. El fisio
enciende el interruptor, el paciente mira y no hay nada, así que parece roto.

Basta con poner, en lugar de nada, una línea del tipo «Con una segunda sesión
aparecerá aquí la evolución de tu dolor».

Pasó de verdad el 8 de diciembre: el interruptor estaba bien y el enfado era
por esto.

## 2. Que Progreso lea del servidor y respete la visibilidad

Entre una y dos horas, y toca la pantalla que más mira el paciente, así que
conviene hacerlo con las pruebas delante.

El detalle está en `06-pendientes.md`, «La pantalla de Progreso no consulta la
visibilidad». En resumen: `Datos.puedeVer()` y `Datos.historial()` están
escritas y no se llaman desde ningún sitio, así que apagar la gráfica de dolor
no la quita del móvil del paciente, y quien cambie de teléfono ve su Progreso
vacío aunque el servidor tenga sus sesiones.

## 3. Antes de un paciente que no sea un conocido

Por este orden, y está todo detallado en `06-pendientes.md`:

- **PIN de 4 dígitos** además del enlace. Hoy quien tiene el enlace entra.
- **Aviso cuando el navegador no guarda nada** (media hora). Todo el arreglo de
  la pérdida de sesiones descansa en el almacenamiento del navegador, y una
  ventana de incógnito lo borra al cerrarse.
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
