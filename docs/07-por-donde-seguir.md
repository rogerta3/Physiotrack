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

**El paciente desechable ya está borrado** (10 de diciembre de 2026). El panel
no tiene borrado real, solo «dar de baja», así que se hizo por SQL. Para la
próxima vez, la columna del código se llama `codigo`, no `codigo_acceso`:

```sql
delete from pacientes where codigo = 'EL-CODIGO' and nombre = 'el nombre'
returning nombre, codigo;
```

Lleva el `and nombre` a propósito: si el código no fuera el que crees, no borra
nada en vez de borrar a quien no toca. Y `returning` enseña exactamente qué se
ha ido. Al paciente se le llevan por delante sus sesiones, su programa y sus
notas; la biblioteca de ejercicios es del fisio y no se toca.

**Cuánto tarda en verse un cambio publicado.** Medido el 10 de diciembre de
2026: desde que se sube hasta que la web lo sirve pasaron 45 segundos una vez y
12 minutos otra, según la cola de GitHub. Encima, la red de GitHub guarda copia
de cada archivo hasta 10 minutos (y poner `?v=algo` NO la salta: lo probé), y el
navegador otros 10. En la práctica: espera un par de minutos y pulsa
Ctrl+Shift+R; si sale lo viejo, espera otros cinco.

Para no tener que adivinar, el panel lleva abajo a la derecha de cuándo es la
versión cargada, y avisa con un botón cuando el servidor tiene una más nueva
(`js/panel/version.js`). Si el pie dice una hora anterior a la de la última
publicación, lo que estás mirando es viejo.

---

## 1. Que Progreso lea del servidor

Entre una y dos horas, y toca la pantalla que más mira el paciente, así que
conviene hacerlo con las pruebas delante.

El detalle está en `06-pendientes.md`, «La pantalla de Progreso no consulta la
visibilidad». Lo que queda: esa pantalla dibuja desde el espejo local y nunca
llama a `Datos.historial()`, así que **quien cambie de teléfono ve su Progreso
vacío** aunque el servidor tenga sus sesiones.

La otra mitad ya está hecha (10 de diciembre de 2026): la gráfica de dolor
consulta `puedeVer`, así que el interruptor del fisio ya la quita del móvil del
paciente, y cuando solo hay una sesión la pantalla explica por qué todavía no
hay evolución que enseñar en vez de no decir nada.

## 2. Antes de un paciente que no sea un conocido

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
