# Pendientes

Ordenados por cuándo hacen falta, no por dificultad.

---

## Resuelto

### Pérdida silenciosa de sesiones — arreglado el 8 de diciembre de 2026

Era el bloqueante más grave: la app decía «guardado» cuando había escrito en el
móvil, no cuando la sesión había llegado al fisio. El paciente creía haber
registrado su entreno y el fisio veía «no ha entrenado». Eso no es un dato que
falta, es un dato equivocado, y con él se decide la progresión de carga.

Los tres huecos y lo que se hizo con cada uno:

**1. El envío fallaba en silencio** (`js/storage.js`, `enviarAlFisio`). Un error
que no fuera «sin conexión» se quedaba en un `console.warn`. Peor: si el enlace
del paciente había caducado, `Datos.guardarSesion` lanzaba el error **antes** de
encolar la sesión, así que el dato se perdía del todo.

Ahora la sesión se encola **siempre**, incluso con el enlace caducado, y el
paciente ve un aviso que le dice qué hacer. Cada sesión del espejo local guarda
su estado de envío (`enviada`, `pendiente`, `apartada`), que la capa de datos
mantiene al día.

**2. La cola descartaba a propósito** (`js/data/datos.js`, `sincronizar`). Si el
servidor rechazaba una sesión, se tiraba para que no bloqueara a las demás.

Ahora se distinguen tres clases de fallo. «Sin red» y «enlace caducado» cortan
la subida sin gastar intentos, porque la sesión no tiene la culpa. Un rechazo
del servidor sobre una sesión concreta le anota un intento y sigue con las
demás, para que no atasque la cola; a los cinco intentos la sesión se **aparta**
a `pt.apartadas`, con la sesión entera y el motivo del rechazo. Nada se tira.
El desbordamiento de la cola (antes un `slice` silencioso) también aparta.

**3. La interfaz no decía nada.** Ahora, y solo cuando hay algo que decir:

- Una **banda** arriba de todas las pantallas: «2 sesiones no han llegado a tu
  fisio · Ver». Desaparece sola cuando todo sube.
- Un **sello por sesión** en el historial de Progreso: *Enviada*, *Pendiente* o
  *No enviada*. Las sesiones anteriores a este cambio no llevan sello: no
  consta que estén enviadas, pero tampoco lo contrario, y asustar sin motivo
  tampoco ayuda.
- La **pantalla final del entreno** ya no dice «guardada» a secas: dice
  «Guardada en este dispositivo, enviándose a tu fisio» y cambia en su sitio a
  «Enviada a tu fisioterapeuta» en cuanto el servidor contesta. No se bloquea
  la interfaz esperando, que era la decisión original y sigue en pie.
- Un botón **Reintentar ahora** en Progreso, que devuelve las apartadas a la
  cola y vuelve a intentarlo.

**En el panel**, los textos ya no afirman lo que el panel no sabe: «Lleva días
sin entrenar» pasó a «Sin sesiones desde hace días», «Todavía no ha empezado» a
«No ha llegado ninguna sesión», y «nunca» a «nada recibido». No es cosmético:
el panel solo ve lo que le llega, y afirmar que alguien no ha entrenado cuando
lo único cierto es que no ha llegado nada es el error que origina todo esto.
Una sesión que sube tarde llega con su fecha real (`realizada_en`), así que
estos avisos se corrigen solos en cuanto el dato entra.

*Lo que sigue sin estar cubierto:* los dos puntos de abajo, «Aviso cuando el
navegador no guarda nada» y «El panel no sabe lo que no le ha llegado».

---

### Comprobado y publicado el 10 de diciembre de 2026

Con un paciente desechable («prueba 1») en el Supabase real, sirviendo la
versión arreglada en un servidor local para poder probarla antes de publicarla:

- **Envío bueno de punta a punta, por la interfaz.** Sesión entera desde la
  pantalla de entreno: la pantalla final dice «Guardada en este dispositivo. Se
  está enviando…» y cambia en su sitio a «Enviada a tu fisioterapeuta. Ya la
  puede ver». La sesión aparece en el servidor con su ejercicio completado.
- **Rechazo provocado a propósito.** Se manda una sesión con un EVA de 42, que
  la base rechaza por su propia restricción (`sesiones_eva_pre_check`). La
  sesión **no se pierde**: suma un intento por sincronización y a los cinco se
  aparta entera, con el motivo literal del servidor. El historial la marca «No
  enviada» y hay botón de reintentar, que la devuelve a la cola.
- **Cola y subida posterior.** Con el servidor inalcanzable, una sesión buena se
  encola; al volver la red sube sola y la banda se apaga.

**Un fallo que encontró esa prueba, y que ya está arreglado.** La banda decía
«2 sesiones no han llegado a tu fisio» cuando solo había una. Los avisos de
cambio de estado salían *antes* de reescribir la cola, así que la sesión estaba
un instante en la cola y en las apartadas a la vez y la banda la contaba dos
veces; y como solo se repinta cuando algo cambia, se quedaba con el número
equivocado. Ahora los avisos se juntan y se sueltan cuando el almacenamiento ya
dice la verdad (`soltarAvisos` en `js/data/datos.js`). Lo mismo valía para
reintentar las apartadas y para el desbordamiento de la cola.

Es un número, no un dato clínico, pero el arreglo entero va de que la app no
afirme cosas que no sabe, así que se corrigió antes de publicar.

---

## Bloqueantes para usarlo con pacientes reales

### PIN de acceso del paciente
Hoy quien tenga el enlace entra. Para datos de salud reales hace falta un
segundo factor, aunque sea mínimo: 4 dígitos que se piden la primera vez en cada
dispositivo.

*Dónde:* columna `pin` en `pacientes`, comprobación en `pac_resolver`, pantalla
en `js/views/entrada.js`. Unas 2 h.

### Aviso cuando el navegador no guarda nada

Lo que queda del fallo anterior. Todo el arreglo descansa en `localStorage`: la
cola, las apartadas y el espejo del progreso. En una ventana de incógnito, el
navegador lo borra todo al cerrarla, y con ello se va una sesión que estaba
esperando a subir **sin que nadie se entere**. Es la explicación más probable de
la sesión que no llegó el 8 de diciembre de 2026.

*Qué haría falta:* comprobar al entrar si el almacenamiento sobrevive (probar a
escribir y, donde esté disponible, `navigator.storage.persisted()`), y si no,
avisar en la pantalla de acceso de que conviene abrir el enlace en una ventana
normal. Media hora.

### El panel no sabe lo que no le ha llegado

Ahora el panel ya no dice «no ha entrenado» cuando lo que pasa es que no le ha
llegado nada, pero sigue sin poder distinguir una cosa de otra: no tiene forma
de saber que el móvil de un paciente tiene tres sesiones atascadas.

*Qué haría falta:* que la app del paciente avise de cuántas lleva pendientes
aunque no pueda subirlas enteras —un `ping` barato con el código y un número— y
que la ficha lo muestre. Tiene truco: si no hay red, tampoco se puede avisar.
Cubre el caso real de «el servidor rechaza esa sesión concreta», que es
justamente el que no se arregla solo. Una hora larga.

### La pantalla de Progreso no consulta la visibilidad

Encontrado el 8 de diciembre de 2026 con un paciente real dentro. `Datos.puedeVer()`
está escrita, funciona y **no se llama desde ningún sitio**. La pantalla de
Progreso (`js/views/progreso.js`) dibuja desde el espejo local de
`js/storage.js`, no de `Datos.historial()` —que tampoco se llama desde ningún
sitio—. Comprobado en la app publicada: forzando `puedeVer` a «no» para todo,
la gráfica de dolor se sigue dibujando.

No es un escape de datos de otra persona: lo que se ve es lo que el propio
paciente escribió en ese móvil. Pero rompe dos cosas:

- Apagar la gráfica de dolor no la quita del móvil del paciente. Si se apaga
  por criterio clínico, hoy no sirve de nada.
- Quien cambie de móvil ve su Progreso vacío, aunque el servidor tenga sus
  sesiones.

*Qué haría falta:* que Progreso pida `Datos.historial()` y use el `verGrafica`
que ya devuelve esa función, fundiéndolo con el espejo local por `idLocal` para
no perder lo que todavía no ha subido ni duplicar lo que sí. Y pasar los
bloques por `puedeVer` antes de pintarlos. Entre una y dos horas, y toca la
pantalla que más mira el paciente, así que con las pruebas delante.

### La gráfica de dolor no explica por qué no está

Con una sola sesión, `evolucionHTML` devuelve cadena vacía (`progreso.js:70`,
`if (datos.length < 2) return ''`). El fisio enciende el interruptor, el
paciente mira y no hay nada: parece roto. El corte está bien —una barra sola no
es una evolución—, lo que falta es decirlo: «Con una segunda sesión aparecerá
aquí la evolución de tu dolor». Diez minutos.

### Cumplimiento del RGPD
- Consentimiento explícito del paciente, por escrito y específico.
- Contrato de encargado de tratamiento (DPA) con Supabase.
- Confirmar que el proyecto está alojado en la UE.
- Política de privacidad: qué se guarda, para qué, cuánto y cómo se borra.
- Mecanismo para que un paciente pida sus datos o su borrado.

Ver `03-seguridad.md`. Es papeleo, no código, salvo lo último.

### Borrado y exportación de datos de un paciente
Derecho de supresión y de portabilidad. Hoy existe `darDeBaja` (marca inactivo)
pero no borrado real ni exportación.

---

## Mejoras de producto

### Plantillas de rutina
Guardar una rutina entera y clonarla en otro paciente. Era parte de lo que se
quería y se dejó fuera por tiempo. La biblioteca ya es la base.

*Dónde:* tabla `plantillas`, botón en el editor. Unas 2 h.

### Reordenar ejercicios y fases
Hoy el orden es el de creación. Falta poder arrastrar o subir y bajar.

*Dónde:* columna `orden` ya existe; falta la interfaz.

### Subir fotos y vídeos propios
El campo `media` ya está y acepta rutas y enlaces de YouTube, pero no hay forma
de subir un archivo desde el panel.

*Dónde:* Supabase Storage. Unas 3 h con los permisos bien puestos.

### Mensajería de ida y vuelta
Hoy el fisio escribe notas y el paciente comenta en cada sesión, pero no hay
conversación.

### Notificaciones
Recordatorio al paciente, aviso al fisio cuando salta una bandera roja. Requiere
service worker y permisos del navegador.

---

## Mejoras técnicas

### Prueba contra el Supabase real
Las pruebas corren contra una imitación. Falta repetir el circuito contra el
servicio real, sobre todo la confirmación de correo y la caducidad de tokens.

### Actualización en vivo del panel
Hoy el panel se actualiza al recargar. Supabase ofrece suscripciones en tiempo
real: el panel podría reaccionar sola cuando un paciente guarda una sesión.

### Más reglas de bandera
Las seis actuales son un punto de partida. Con uso real saldrán las que de
verdad importan, y probablemente alguna de las actuales sobre.

*Dónde:* array `REGLAS` en `js/panel/datos.js`.

### Progresión automática (decisión B)
Que el sistema ajuste la carga solo. **Antes de hacerlo hay que mirar el tema
regulatorio**: ver `03-seguridad.md`.

### Paginación en la lista de pacientes
Pensada para cinco. Con treinta hará falta buscador y paginación.

---

## Negocio

### Comprobar que el nombre está libre
Antes de invertir en identidad, logo o dominio, verificar que **PhysioTrack**
está libre como marca y como dominio. Hay productos con nombres cercanos en el
sector. Media hora que evita un disgusto caro.

### Interfaz multi-fisio
El modelo de datos ya lo soporta. Falta la parte visible: invitar compañeros,
compartir biblioteca, permisos por clínica.
