# Estado del proyecto

Última actualización: 8 de diciembre de 2026.

> **Si vuelves después de unos días, empieza por `07-por-donde-seguir.md`.**
> Dice qué hacer y en qué orden. Este archivo cuenta cómo hemos llegado aquí.

## Resumen

El circuito completo funciona **contra el Supabase real**, verificado el 8 de
diciembre de 2026 de punta a punta: el fisio crea paciente y rutina, el paciente
abre su enlace y guarda una sesión, y el fisio la ve en su panel sin pedir nada.
Son los tres primeros criterios de éxito de `01-vision.md`.

Dos cosas que conviene no perder de vista al leer eso:

- **Ya está publicada** en https://rogerta3.github.io/Physiotrack/ y
  comprobada ahí: la app carga, el JavaScript arranca y habla con Supabase
  desde `https://` (un código inválido devuelve «Ese código no es válido»,
  que solo puede venir del servidor).
- **El panel hay que abrirlo desde esa dirección**, no desde el archivo local:
  el enlace que genera para cada paciente se construye a partir de dónde esté
  abierto. Desde `file://` genera enlaces que no sirven a nadie.
- **La pérdida silenciosa de sesiones está arreglada y publicada** (10 de
  diciembre de 2026), con las dos pruebas que faltaban hechas contra el
  Supabase real: un envío bueno por la interfaz y un rechazo provocado a
  propósito. Ver `06-pendientes.md`.

| Parte | Estado |
|---|---|
| Esquema de base de datos | Hecho y verificado |
| Funciones de acceso del paciente | Hecho y verificado |
| App del paciente conectada | Hecho y verificado |
| Funcionamiento sin cobertura | Hecho y verificado |
| Panel del fisio (5 pantallas) | Hecho y verificado |
| Motor de reglas / banderas | Hecho (6 reglas) y verificado |
| Visibilidad configurable | Hecha en la base; la pantalla no la consulta |
| Esquema cargado en el Supabase real | Hecho y comprobado |
| Funciones del paciente en el Supabase real | Hecho y comprobado |
| **Circuito completo contra el Supabase real** | **Hecho y comprobado** |
| Publicación en GitHub Pages | Hecha y comprobada desde otro dispositivo |
| Visibilidad respetada en la pantalla del paciente | **No** (ver abajo) |
| PIN de acceso del paciente | Pendiente (necesario antes de pacientes reales) |

## Importante sobre lo «verificado»

Todo lo marcado como verificado lo está **contra una imitación de la API de
Supabase** (`test/falso-supabase.py`) que habla el mismo protocolo y ejecuta el
esquema real sobre un PostgreSQL 16 local, respetando los roles `anon` y
`authenticated`.

Eso cubre la lógica, los permisos y la interfaz. **No cubre** lo que solo se ve
contra el servicio real: confirmación de correo al registrarse, caducidad real
de los tokens, límites de cadencia y latencia de red.

## Qué se ha comprobado ya en el Supabase real

El 7 de diciembre de 2026, preguntando a la API con la clave pública (que es
exactamente lo que tendría cualquiera que leyera el código de la app):

- Las **nueve tablas existen y están cerradas** al rol anónimo. Las nueve
  responden `42501 permission denied`. Una tabla inventada responde distinto
  (`PGRST205`), así que la comprobación distingue de verdad entre «no existe» y
  «existe pero está cerrada».
- Las **seis funciones del paciente responden**, y con un código inválido cortan
  con `P0002 Código no válido`, que es el error que la app espera.
- **`pac_resolver` está cerrada**: `42501 permission denied for function`. Es la
  función interna que traduce código → paciente y no debe quedar expuesta.
- Repetido **después** de conceder los permisos al fisio (sección 9 de
  `01-esquema.sql`): las nueve tablas siguen cerradas al público, tanto para
  leer como para escribir. Dar permiso al rol `authenticated` no abrió nada al
  rol `anon`.

### Con dos pacientes de prueba dentro (8 de diciembre de 2026)

Creados desde el panel contra el Supabase real, con rutinas distintas, y
atacados desde fuera con la clave pública:

- **Cada código devuelve su paciente y solo el suyo.** Nombre, rutina y
  visibilidad correctos en ambos.
- **Un paciente no puede escribir en la rutina de otro.** Se intentó guardar una
  sesión del paciente A pasando la fase del paciente B: la sesión se guardó en A
  sin la fase ajena, el historial de B siguió vacío, y el detalle por ejercicio
  quedó en cero porque el ejercicio tampoco era suyo.
- **La visibilidad se aplica en la base.** El paciente A tiene la gráfica de
  dolor apagada: se enviaron `evaPre` y `evaPost` al guardar y el historial los
  devuelve nulos. El dato no sale del servidor.
- **No se escapa nada de más**: ni `notas_privadas`, ni identificadores
  internos, ni el código del otro paciente.
- **No hay inyección SQL** por el código de acceso: `%`, `OR 1=1` y
  `' or ''='` se rechazan. Minúsculas y espacios sí entran, y es intencionado
  (`upper(trim())`), para que el paciente no pelee con el enlace.

### El circuito completo, desde la app del paciente

El paciente abrió su enlace en el navegador, hizo la sesión y la guardó: llegó
al servidor con el detalle por ejercicio incluido (`hechos: 1`). Las seis
funciones, la app del paciente y el panel trabajan sobre el mismo Supabase.

**Un intento anterior no llegó**, y la app dijo «guardado» igualmente. No quedó
determinado si se perdió por hacerse en una ventana de incógnito que se cerró
—el incógnito borra el almacenamiento local al cerrarse, y con él la cola de
pendientes— o por un fallo de envío. Lo que sí quedó claro es que la app no
distingue una cosa de otra de cara al paciente: ver «Pérdida silenciosa de
sesiones» en `06-pendientes.md`.

**Tampoco se probó `paciente_marcar_nota` con una nota ajena**, porque no había
notas creadas. La función filtra por `paciente_id`, pero no está verificado.

### Con una persona de verdad, desde su móvil (8 de diciembre de 2026)

Un conocido que sabe que es una prueba. (Este repositorio es público, así que
aquí no van nombres ni textos de nadie.) Entró por el enlace publicado desde su
propio dispositivo, con una rutina creada **después** de que él ya hubiera
entrado. Preguntando al Supabase real con la clave pública:

- `paciente_programa` le devuelve **el ejercicio nuevo entero** («El reloj
  pélvico»), con objetivo, posición inicial, los cinco pasos de ejecución,
  material, errores comunes, progresiones y el vídeo. La rutina cambió sin que
  nadie reenviara nada: **son los criterios 4 y 5** de `01-vision.md`.
- `paciente_historial` tiene **su sesión**: 1 ejercicio hecho, EVA 4 antes y 3
  después. Llegó desde su móvil al servidor sola.
- `paciente_notas` le devuelve **solo su nota**, sin `notas_privadas` ni rastro
  del otro paciente del mismo fisio.
- Las **nueve tablas siguen cerradas** al rol anónimo, y el código con
  `' or '1'='1`, con `%` o vacío se rechaza. Minúsculas sí entran, que es lo
  previsto (`upper(trim())`).

### Dos cosas que salieron de esa prueba

**1. La gráfica de dolor necesita dos sesiones para dibujarse.** Se encendió el
interruptor y no apareció nada. No era el interruptor: `evolucionHTML` en
`js/views/progreso.js` corta en seco si hay menos de dos sesiones con EVA
(línea 70, `if (datos.length < 2) return ''`). Comprobado en la app publicada:
con una sesión no sale la sección; con dos sale, con sus dos barras. Tiene
sentido —una barra sola no es una evolución— pero **no se le dice al paciente**,
así que parece que algo está roto. Falta una línea explicándolo.

**2. La pantalla de Progreso no consulta la visibilidad.** `Datos.puedeVer()`
existe y funciona, y la base **sí** retiene el EVA cuando el fisio apaga la
gráfica (`paciente_historial` lo pone a `null`). Pero esa pantalla no lee del
servidor: lee el espejo local de `js/storage.js`, donde el paciente tiene sus
propios EVA porque los escribió él. Comprobado en la app publicada: forzando
`Datos.puedeVer()` a devolver «no» para todo, la gráfica se sigue dibujando.
`puedeVer` no tiene ni una llamada en toda la app.

Consecuencias, y ninguna es un escape de datos de otra persona:

- Apagar la gráfica de dolor **no la quita del móvil del paciente**. Si eso se
  apaga por criterio clínico —que alguien no se fije en el número— hoy no surte
  efecto.
- `Datos.historial()` está escrita y **nadie la llama**. Un paciente que cambie
  de móvil entra bien y ve su rutina, pero su Progreso aparece vacío aunque el
  servidor tenga las sesiones.

Anotado en `06-pendientes.md`.

## Qué está hecho

### Base de datos
9 tablas, políticas de seguridad por fila para el fisio, seis funciones
`SECURITY DEFINER` para el paciente. Esquema multi-fisio desde el principio.
Script idempotente, sin un solo `DROP`, que no toca el esquema `auth` ni
modifica permisos fuera de sus propias tablas.

### App del paciente (`index.html`)
Las cinco pantallas originales, ahora conectadas: bienvenida, listado de
ejercicios, ficha individual, modo entreno paso a paso con temporizador de
isométricos, y progreso.

Entra por enlace con código, sin registro. Carga la rutina del servidor, guarda
las sesiones allí, funciona sin cobertura y sincroniza al volver la red.

**Los interruptores de visibilidad los respeta la base, no la pantalla.** La
pantalla de Progreso dibuja desde el espejo local y no pregunta por ellos: ver
«Dos cosas que salieron de esa prueba» más arriba.

Registra: ejercicios hechos y omitidos, series completadas, EVA antes y después,
RPE, molestia por ejercicio, sueño y fatiga (plegados, opcionales) y comentario.

### Panel del fisio (`panel.html`)
Cuenta con correo y contraseña. Cinco pantallas:

1. **Pacientes** — tarjetas con la curva de dolor dibujada, sesiones, última
   entrada y el aviso más importante. Los que piden atención van primero.
2. **Ficha** — avisos, evolución del EVA con tendencia, historial sesión a
   sesión con el detalle por ejercicio, notas.
3. **Biblioteca** — ejercicios reutilizables con pasos, precauciones,
   progresiones y regresiones.
4. **Editor de rutina** — biblioteca a la izquierda, fases del paciente a la
   derecha; la dosificación se guarda sola al escribir.
5. **Visibilidad** — interruptores por bloque dentro de la ficha.

Más el alta de paciente con generación de enlace y botón de WhatsApp.

Abajo a la derecha, un pie discreto dice de cuándo es la versión que tienes
cargada, y avisa con un botón cuando el servidor ya tiene una más nueva
(`js/panel/version.js`). Está porque entre publicar un cambio y verlo en
pantalla pueden pasar más de veinte minutos entre la cola de GitHub, su red y
el navegador, y sin el pie no hay manera de saber qué estás mirando.

## Qué falta

### Antes de dar por cerrada la noche
- [x] Ejecutar `sql/01` y `sql/02` en el Supabase real
- [x] Crear la cuenta de fisio desde el panel y entrar
- [x] Comprobar que el perfil de fisio se creó en la tabla `fisios`
- [x] Crear pacientes y rutinas desde el panel contra el servidor real
- [x] Comprobar en el servidor real que un paciente no ve datos de otro
- [x] Recorrer el circuito desde la app del paciente en un navegador
- [x] El fisio ve la sesión en su panel sin pedir nada
- [x] Cambiar la rutina y comprobar que el paciente ve el cambio (criterios 4 y
      5 de `01-vision.md`, 8 de diciembre de 2026)
- [x] Borrar los datos de prueba (el paciente de pruebas se borró por SQL:
      el panel no tiene borrado real, solo «dar de baja»)
- [x] Publicar la app en GitHub Pages
- [x] Probar el enlace publicado desde el dispositivo de otra persona: entra y
      el sistema le reconoce como su paciente (8 de diciembre de 2026)
- [x] Que ese paciente haga una sesión desde su móvil y llegue al servidor
- [x] **Publicar el arreglo de la pérdida silenciosa de sesiones** (10 de
      diciembre de 2026), después de comprobarlo con un paciente desechable:
      envío bueno por la interfaz, rechazo provocado que se aparta sin
      perderse, y cola que sube sola al volver la red. De camino salió y se
      corrigió un fallo de la propia banda de avisos, que contaba una sesión
      de más

### Antes de usarlo con pacientes reales
- [ ] PIN de 4 dígitos además del enlace
- [ ] Consentimiento explícito, DPA con Supabase, política de privacidad
- [ ] Confirmar que el proyecto está en región de la UE

### Más adelante
Ver `06-pendientes.md`.

## Cómo volver a verificar

```bash
./test/levantar.sh

# Seguridad del esquema (29 comprobaciones)
su pgtest -c "psql -h /tmp/pgsock -p 5433 -U postgres -d pt_app -f test/test-seguridad.sql"

# Circuito completo fisio ↔ paciente
python3 -I test/verify-panel.py

# App del paciente a fondo
python3 -I test/verify-physiotrack.py
```

Las capturas quedan en `test/capturas/`.

## Fallos encontrados por las pruebas

Vale la pena dejarlos anotados, porque los tres habrían aparecido con pacientes
dentro:

**Un enlace nuevo con la app abierta no hacía nada.** El navegador no recarga
cuando solo cambia la parte final de la dirección, así que la app ignoraba el
código nuevo. Si el fisio mandaba un enlace regenerado, el paciente seguía en el
anterior. Arreglado en `js/router.js`.

**La visibilidad se quedaba en caché.** Al apagar la gráfica de dolor de alguien
con la app abierta, seguía viéndola hasta cerrarla del todo. Arreglado: ahora se
refresca al vuelo (`js/data/datos.js`, `refrescarPaciente`).

**Faltaba el permiso para crear el perfil del fisio.** Apareció al quitar el
disparador sobre `auth.users`: el panel no habría podido crear el perfil y el
primer arranque habría fallado. Arreglado con la política `fisio_crea_su_perfil`.

## El fallo que las pruebas NO encontraron

Vale la pena aparte, porque es el único que llegó al Supabase real pasando por
delante de las 29 comprobaciones en verde.

**El esquema no le daba ningún permiso al fisioterapeuta.** `01-esquema.sql`
cerraba las nueve tablas al rol anónimo pero nunca se las abría al rol
`authenticated`. Al entrar al panel, la primera pantalla fallaba con
`permission denied`.

**Por qué no saltó en las pruebas.** La imitación (`test/00-simular-supabase.sql`)
concedía esos permisos a mano justo antes de cargar el esquema, dando por hecho
que Supabase hace lo mismo. Con los permisos ya puestos por otro, que el script
no los pusiera daba igual: todo pasaba.

**Arreglado en dos sitios**, y el segundo importa más que el primero:

- `01-esquema.sql`, sección 9: los permisos, escritos y explicados, para que el
  script se baste solo y no dependa de cómo venga configurado el proyecto.
- `test/00-simular-supabase.sql`: la imitación ya no se los regala al fisio.
  Ahora se pone en el peor caso de cada lado — a `anon` le da permisos a
  propósito, para que el `revoke` tenga algo que quitar; a `authenticated` no
  le da nada, para que tenga que concedérselos el script.

**La lección.** Una imitación más permisiva que la realidad no es una prueba,
es un tranquilizante: pasa en verde mientras la aplicación está rota. Cuando
algo se simule, el simulacro tiene que ser *más* estricto que el original, o al
menos igual. Nunca más generoso.

## El fallo que escondió al anterior

El de arriba costó una tarde entera en vez de diez minutos por culpa de este
otro, que lo tapaba.

**El panel no decía lo suficiente para diagnosticar.** El cartel de error
mostraba `permission denied for table pacientes` y nada más. Con eso no se
distingue si falta un `grant` en el esquema o si el token no vale, que son
problemas distintos y se arreglan en sitios distintos.

Además, `js/panel/api.js` trataba cualquier `401` como sesión caducada: borraba
la sesión y devolvía al fisio al login. Ante un problema de permisos eso
produce un bucle —entrar, fallar, volver al login— cuyo síntoma, «no puedo
entrar», apunta a la cuenta, que es justo donde no está el problema.

**Lo que se vio de verdad al añadir el código al mensaje:** el error llegaba
como `HTTP 403, código 42501`, no como `401`. Es decir, la sesión era válida y
el panel se presentaba correctamente; lo que faltaba era el permiso. La primera
versión de esta nota decía que el error llegaba como `401` y **era inexacta**:
PostgREST usa `401` cuando no reconoce al usuario y `403` cuando lo reconoce
pero no le autoriza.

**Arreglado** en `js/panel/api.js`: el mensaje de error lleva siempre el código
HTTP y el de PostgreSQL, y la decisión de borrar la sesión se toma mirando el
código `42501`, no el estado HTTP.

**Dos lecciones, y la segunda es la cara.**

*Un error debe decir dónde mirar.* Añadir `(HTTP 403, código 42501)` al cartel
convirtió un diagnóstico a ciegas en uno de dos minutos, y se puede leer desde
una captura de pantalla sin abrir la consola del navegador.

*Mirar el inventario no es probar la cerradura.* Se consultó
`information_schema.role_table_grants`, que listaba `authenticated` en las nueve
tablas, y se dio por hecho que los permisos estaban puestos. No lo estaban. La
comprobación buena es `has_table_privilege('authenticated','public.X','SELECT')`,
que es la misma que hace la base al decidir si deja leer. Entre una lista que
describe y una función que decide, hay que preguntarle a la que decide.

```sql
-- Así se comprueba de verdad:
select t as tabla,
       has_table_privilege('authenticated','public.'||t,'SELECT') as puede_leer
from unnest(array['fisios','pacientes','ejercicios','programas','fases',
                  'fase_ejercicios','sesiones','sesion_ejercicios','notas']) as t;
```

**Un cabo suelto honesto:** no quedó determinado por qué los `grant` del primer
intento no llegaron a aplicarse pese a que la lista los mostraba. Una
posibilidad es que el editor SQL de Supabase ejecute solo el texto seleccionado
cuando hay una selección activa. Volver a ejecutarlos y comprobarlos en la misma
consulta lo resolvió.
