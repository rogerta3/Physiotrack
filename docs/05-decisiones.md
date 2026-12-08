# Registro de decisiones

Para saber dentro de un mes por qué algo está como está, y para no rediscutir lo
ya cerrado. En orden cronológico.

---

## Supabase como base compartida

**Por qué.** La primera versión guardaba todo en `localStorage`: el navegador
del paciente y ningún sitio más. No había nada que el fisio pudiera consultar.
Para que haya ida y vuelta hace falta un sitio común donde los dos escriban.

**Alternativas descartadas.** Intercambio de ficheros (el paciente exporta, el
fisio importa): cero infraestructura, pero no es reactivo. Backend propio: más
control, pero hay que mantener un servidor.

**Consecuencia.** La app del paciente se reutilizó casi entera; solo cambió de
dónde lee y dónde escribe.

---

## El paciente entra por enlace, sin cuenta

**Por qué.** Cero fricción. Un paciente mayor no se atasca, no hay contraseña
que olvidar, el móvil lo recuerda.

**Lo que cuesta.** Quien tenga el enlace, entra. Si lo reenvía, el otro ve sus
datos. Y como no hay `auth.uid()`, las políticas de fila no pueden protegerle,
lo que obligó a montar las seis funciones `SECURITY DEFINER`.

**Condición.** Añadir un PIN de 4 dígitos antes de trabajar con pacientes
reales. Ver `06-pendientes.md`.

---

## Semáforo, no progresión automática

**Por qué.** Dos motivos. El clínico: la decisión de progresar la carga es del
fisioterapeuta. El regulatorio: un software que decide solo puede entrar en el
ámbito del reglamento europeo de productos sanitarios.

**Consecuencia.** El motor de reglas avisa y el fisio decide con un clic. Se
puede añadir progresión automática encima sin rehacer nada, pero habría que
mirar antes el tema regulatorio.

---

## Esquema multi-fisio desde la primera tabla

**Por qué.** El proyecto apunta a producto. Dar por hecho que el fisio es uno
solo habría obligado a una migración dolorosa con pacientes dentro.

**Lo que cuesta.** Nada hoy: un `fisio_id` en cada tabla y políticas escritas en
términos de «el fisio dueño de esta fila».

---

## Visibilidad configurable por paciente

**Por qué.** Es una decisión clínica antes que técnica: a un paciente que mejora
le refuerza ver su gráfica bajando; a uno que catastrofiza, verse el dolor
dibujado puede hacerle daño. Que el fisio lo decida paciente a paciente es lo
correcto.

**Cómo.** Columna JSON en `pacientes` con un interruptor por bloque. **Se aplica
en la base, no en la pantalla**: lo que está apagado no se envía al móvil.

**Por defecto.** Todo encendido salvo la gráfica de dolor. Es la opción
conservadora: se empieza enseñando poco y se abre cuando se conoce al paciente.

---

## Biblioteca de ejercicios separada de la dosificación

**Por qué.** El mismo ejercicio se usa con varios pacientes a dosis distintas.
Separarlo permite reutilizar la descripción y que corregir una precaución la
corrija para todos.

**Alternativa descartada.** Un formulario por ejercicio en cada paciente: más
rápido de programar, pero obliga a reescribir lo mismo una y otra vez.

**Lo que falta.** Guardar rutinas enteras como plantilla. La biblioteca es la
base de eso.

---

## Sin SDK de Supabase, sin módulos ES

**Por qué.** La app tiene que arrancar sin conexión y poder abrirse con doble
clic desde un archivo local. El SDK es un script de un CDN; los módulos ES están
bloqueados por CORS bajo `file://`.

**Lo que cuesta.** Unas setenta líneas de `fetch` y un espacio de nombres global
en vez de `import`. A cambio, cero dependencias.

---

## Sueño y fatiga, plegados

**Por qué.** Dan contexto clínico para leer un mal día, pero cada pregunta de
más al cerrar la sesión baja la adherencia. Van en un desplegable cerrado: quien
quiera lo abre, quien no, guarda y se va.

**Descartado.** La pregunta sobre los deberes de casa, para no alargar más.

---

## Fuera el disparador sobre `auth.users`

**Por qué.** Era la forma habitual de crear el perfil del fisio al registrarse,
pero se ejecuta *dentro* del alta de usuario: un fallo suyo habría roto el
registro entero. Y obliga a tocar un esquema que es de Supabase.

**En su lugar.** El panel crea el perfil al entrar, con una política que solo le
deja crear el suyo.

**Efecto secundario útil.** Al quitarlo salió a la luz que faltaba el permiso de
inserción en `fisios`: sin él, el primer arranque habría fallado.

---

## Permisos acotados a las tablas propias

**Por qué.** `revoke all on all tables in schema public` habría afectado a
cualquier otra tabla del proyecto. Y cambiar los privilegios por defecto del
esquema habría afectado a tablas que ni existen.

**En su lugar.** Se nombran las nueve tablas una a una. Con la seguridad por
fila activa, el rol anónimo ya no puede leer nada de todas formas: esto es el
cinturón además de los tirantes.

---

## Sin los cinco prompts de ChatGPT

**Por qué.** El plan original se estructuraba sobre cinco prompts escritos en
otra herramienta. Definir los pasos directamente, decidiendo sobre ejemplos
concretos, resultó más rápido y más preciso.
