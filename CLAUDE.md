# PhysioTrack

Software compartido entre fisioterapeuta y paciente. El paciente registra cómo
le va la rutina desde el móvil, el fisio lo ve en su panel y adapta la pauta, y
el cambio le llega al paciente sin que nadie reenvíe nada.

Dos aplicaciones sobre una misma base de datos:

| | Archivo | Quién entra | Cómo |
|---|---|---|---|
| **App del paciente** | `index.html` | El paciente | Enlace con código, sin cuenta |
| **Panel del fisio** | `panel.html` | El fisioterapeuta | Correo y contraseña |

---

## Arrancar y probar

```bash
./test/levantar.sh          # PostgreSQL + base + imitación de Supabase
python3 -I test/verify-panel.py          # circuito completo fisio ↔ paciente
python3 -I test/verify-physiotrack.py    # app del paciente a fondo
```

`levantar.sh` monta un PostgreSQL local, carga el esquema real del proyecto y
levanta un servidor en `http://127.0.0.1:8099` que imita la API de Supabase y
sirve los archivos. Las pruebas tocan `js/config.js` para apuntarlo ahí y lo
restauran al terminar.

Las pruebas de seguridad del esquema van aparte, en SQL:

```bash
./test/levantar.sh
su pgtest -c "psql -h /tmp/pgsock -p 5433 -U postgres -d pt_app -f test/test-seguridad.sql"
```

**Los procesos en segundo plano no sobreviven entre sesiones.** Hay que
levantar el entorno y usarlo en la misma tanda de comandos.

---

## Reglas del proyecto

### 1. La frontera de seguridad está en `sql/02-funciones-paciente.sql`

El paciente **no tiene cuenta de Supabase**: entra con un código. Como no hay
`auth.uid()` con el que comparar, las políticas de seguridad por fila no pueden
protegerle. Por eso:

- Las tablas están **cerradas** al rol `anon`.
- El paciente solo tiene **seis funciones** `SECURITY DEFINER` que reciben su
  código, comprueban a quién pertenece y devuelven únicamente lo suyo.

Cualquier cambio ahí se hace despacio y con las pruebas delante. Dos reglas que
no se saltan:

- `set search_path = public` en todas las funciones. Sin eso, un objeto en otro
  esquema podría suplantar a una tabla dentro de la función.
- Nunca devolver `notas_privadas`, identificadores internos, ni nada de otro
  paciente.

**Si alguna vez te ves dando `GRANT SELECT` al rol `anon` sobre una tabla, es
que algo va mal.**

### 2. La visibilidad se aplica en la base, no en la pantalla

Cuando el fisio apaga un bloque (la gráfica de dolor, por ejemplo), esos datos
**no se envían** al móvil del paciente. Ocultar con CSS no es ocultar. Ver
`paciente_historial` y `paciente_programa`.

### 3. No tocar el esquema `auth`

Es de Supabase. Hubo un disparador sobre `auth.users` para crear el perfil del
fisio y se quitó: se ejecutaba dentro del alta de usuario, así que un fallo suyo
habría roto el registro entero. Ahora el perfil lo crea el panel al entrar
(`js/panel/views/acceso.js`, función `alEntrar`).

La única relación que queda con `auth` es la clave foránea de `fisios.id`, que
solo lee.

### 4. Sin frameworks, sin módulos ES, sin dependencias

- HTML, CSS y JavaScript puro. Ninguna librería externa, tampoco el SDK de
  Supabase: se habla con la API por `fetch` (`js/data/rpc.js`, `js/panel/api.js`).
- **Scripts clásicos, no módulos ES.** Los módulos están bloqueados por CORS
  bajo `file://`, y la app tiene que poder abrirse con doble clic.
- **Enrutado por hash**, no History API, por lo mismo.
- Tipografía del sistema e iconos SVG en línea: funciona sin conexión.

### 5. Todo el texto que venga de datos se escapa

`UI.esc()` antes de insertar en HTML. El nombre de un paciente con un apóstrofo
no debe romper nada.

### 6. Español en el código

Nombres de variables, funciones, tablas y comentarios en español. Es lo que hay
y conviene que siga siendo consistente.

---

## Estructura

```
physiotrack/
├── index.html              App del paciente
├── panel.html              Panel del fisioterapeuta
├── css/
│   ├── base.css            Tokens de diseño, reset, navegación
│   ├── components.css      Tarjetas, botones, escalas, temporizador
│   ├── screens.css         Pantallas de la app del paciente
│   └── panel.css           Pantallas del panel
├── js/
│   ├── config.js           ← claves de Supabase
│   ├── data/
│   │   ├── rpc.js          Cliente de las funciones del paciente
│   │   └── datos.js        Capa de datos + cola para trabajar sin cobertura
│   ├── storage.js          Espejo local del progreso y envío al fisio
│   ├── ui.js               Helpers compartidos
│   ├── router.js           Enrutado de la app del paciente
│   ├── app.js              Arranque de la app del paciente
│   ├── views/              Pantallas del paciente
│   └── panel/
│       ├── api.js          Autenticación y acceso a tablas del fisio
│       ├── datos.js        Consultas del panel + reglas de bandera
│       ├── ui-panel.js     Piezas de interfaz del panel
│       ├── app.js          Arranque y enrutado del panel
│       └── views/          Pantallas del panel
├── sql/
│   ├── 01-esquema.sql      Tablas y políticas de seguridad
│   ├── 02-funciones-paciente.sql   La frontera de seguridad
│   └── 03-datos-prueba.sql Un paciente de ejemplo
├── test/                   Entorno de pruebas e imitación de Supabase
└── docs/                   Visión, arquitectura, estado y decisiones
```

---

## Dónde tocar según qué

| Para... | Mira en |
|---|---|
| Cambiar las reglas que levantan avisos | `js/panel/datos.js`, array `REGLAS` |
| Añadir un campo a lo que registra el paciente | `sql/01` (columna) → `02` (función guardar) → `js/views/entreno.js` → `js/storage.js` |
| Cambiar colores o espaciado | `css/base.css`, bloque `:root` |
| Añadir un bloque de visibilidad | `BLOQUES` en `js/panel/views/ficha.js` + la función del paciente que lo filtre |
| Tocar cómo entra el paciente | `js/app.js` (arranque) y `js/router.js` (ruta `/p/:codigo`) |

---

## Avisos

**`js/config.js` lleva las claves de Supabase.** La URL y la clave pública
(`sb_publishable_...` o `anon`) son públicas por diseño: van dentro del código
de cualquier aplicación que use Supabase y se pueden leer desde el navegador. Lo
que protege los datos son las políticas de la base y las funciones del paciente.

**La clave `service_role` (o `Secret key`) nunca entra en este repositorio.** Se
salta todos los permisos.

**Hoy el acceso del paciente es solo por enlace, sin PIN.** Fue una decisión
consciente para que no hubiera fricción, con la condición de añadir el PIN antes
de trabajar con pacientes reales. Está anotado en `docs/06-pendientes.md`.

**Datos de salud.** Un EVA y un comentario sobre el dolor son categoría especial
del RGPD. Mientras sean datos inventados no aplica nada; en cuanto entre un
paciente real hacen falta consentimiento explícito, contrato con Supabase,
alojamiento en la UE y política de privacidad. Ver `docs/03-seguridad.md`.
