# PhysioTrack

Software compartido entre fisioterapeuta y paciente. El paciente registra cómo
le va la rutina desde el móvil, el fisio lo ve en su panel y adapta la pauta, y
el cambio le llega al paciente sin que nadie reenvíe nada.

HTML, CSS y JavaScript puro sobre Supabase. Sin frameworks ni dependencias.

**¿Retomando el proyecto?** `docs/07-por-donde-seguir.md` dice qué toca ahora y
en qué orden.

## Dónde está publicado

| | |
|---|---|
| **Panel del fisio** | https://rogerta3.github.io/Physiotrack/panel.html |
| **App del paciente** | https://rogerta3.github.io/Physiotrack/index.html |

**Usa siempre el panel desde esa dirección, no desde el archivo local.** El
enlace que genera para cada paciente se construye a partir de dónde esté
abierto el panel (`PUI.enlaceDe`, en `js/panel/ui-panel.js`): abierto desde
`file://` produce un enlace `file:///C:/...` que no funciona en ningún otro
dispositivo, y es fácil mandárselo a alguien sin darse cuenta.

| | Archivo | Quién entra | Cómo |
|---|---|---|---|
| **App del paciente** | `index.html` | El paciente | Enlace con código, sin cuenta |
| **Panel del fisio** | `panel.html` | El fisioterapeuta | Correo y contraseña |

---

## Puesta en marcha

### 1. Crear el proyecto en Supabase

En [supabase.com](https://supabase.com) → *New project*. Elige **región de la
Unión Europea** (Frankfurt, por ejemplo): no se puede cambiar después y hace
falta si algún día hay pacientes reales.

### 2. Cargar el esquema

En **SQL Editor** → *New query*, pega y ejecuta **en este orden**:

1. `sql/01-esquema.sql` — tablas y políticas de seguridad
2. `sql/02-funciones-paciente.sql` — las funciones por las que entra el paciente

Opcionalmente, después de crear tu cuenta de fisio:

3. `sql/03-datos-prueba.sql` — un paciente de ejemplo para probar el circuito

### 3. Conectar la app

En **Project Settings → API** copia dos valores y pégalos en `js/config.js`:

```js
window.CONFIG = {
  SUPABASE_URL:      'https://xxxxx.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_...'   // o la clave `anon`, empieza por eyJ
};
```

Las dos son **públicas por diseño**: van dentro del código de cualquier
aplicación que use Supabase. Lo que protege los datos son las políticas de la
base y las funciones del paciente.

> **La clave `service_role` (o `Secret key`) no va nunca en el código.** Se
> salta todos los permisos.

### 4. Crear tu cuenta

Abre `panel.html` → *Crear tu cuenta*. El perfil se crea solo al entrar.

### 5. Empezar

1. **Biblioteca** → crea tus ejercicios (una vez, se reutilizan).
2. **Pacientes** → *Nuevo paciente*. Te da el enlace para mandárselo.
3. **Editar rutina** → añade ejercicios de la biblioteca y ajusta la dosis.
4. El paciente abre su enlace y ya tiene su programa.

---

## Qué hace cada parte

### App del paciente

- Entra por `.../index.html#/p/SUCODIGO`. Sin registro ni contraseña.
- Cinco pantallas: bienvenida, ejercicios, ficha, entreno paso a paso y progreso.
- Modo entreno con temporizador de isométricos, contador de series y descanso
  automático.
- **Funciona sin cobertura**: guarda la sesión y la sube sola al volver la red.
- Registra: ejercicios hechos, series, EVA antes y después, RPE, molestia por
  ejercicio, sueño y fatiga (opcionales) y comentario.

### Panel del fisio

- **Pacientes** — tarjetas con la curva de dolor y el aviso más importante. Los
  que piden atención, primero.
- **Ficha** — evolución del dolor, historial sesión a sesión con el detalle por
  ejercicio, y notas.
- **Biblioteca** — ejercicios reutilizables.
- **Editor de rutina** — biblioteca a un lado, fases del paciente al otro.
- **Visibilidad** — decides con un clic qué ve cada paciente.

El motor de reglas levanta avisos automáticos: dolor al alza tres sesiones
seguidas, dolor alto en la última, días sin entrenar, sin empezar, comentario
escrito, esfuerzo muy alto. Están en `js/panel/datos.js` y se cambian ahí.

---

## Desarrollo

```bash
./test/levantar.sh          # PostgreSQL + esquema + imitación de Supabase
```

Levanta todo en `http://127.0.0.1:8099` sin tocar tu Supabase real.

```bash
python3 -I test/verify-panel.py          # circuito completo fisio ↔ paciente
python3 -I test/verify-physiotrack.py    # app del paciente a fondo

# Seguridad del esquema (29 comprobaciones)
su pgtest -c "psql -h /tmp/pgsock -p 5433 -U postgres -d pt_app -f test/test-seguridad.sql"
```

Sin claves en `js/config.js`, la app arranca en **modo local**: trabaja contra
`localStorage` con el programa de ejemplo de `js/data.js`. Sirve para maquetar
sin conexión.

---

## Documentación

| | |
|---|---|
| `CLAUDE.md` | Convenciones y avisos, para trabajar con Claude Code |
| `docs/01-vision.md` | Qué es y para quién |
| `docs/02-arquitectura.md` | Cómo está montado y por qué |
| `docs/03-seguridad.md` | **Léelo antes de tocar el SQL** |
| `docs/04-estado.md` | Qué está hecho y qué falta |
| `docs/05-decisiones.md` | Por qué cada cosa es como es |
| `docs/06-pendientes.md` | Lo que viene |

---

## Antes de usarlo con pacientes reales

Dos cosas, detalladas en `docs/03-seguridad.md`:

**Añadir el PIN.** Hoy quien tenga el enlace entra. Para datos de salud hace
falta un segundo factor.

**Cumplir el RGPD.** Un EVA y un comentario sobre el dolor son datos de salud,
categoría especial. Hacen falta consentimiento explícito, contrato con Supabase,
alojamiento en la UE y política de privacidad.
