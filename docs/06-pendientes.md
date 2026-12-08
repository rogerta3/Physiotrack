# Pendientes

Ordenados por cuándo hacen falta, no por dificultad.

---

## Bloqueantes para usarlo con pacientes reales

### Pérdida silenciosa de sesiones

Encontrado el 8 de diciembre de 2026 probando el circuito contra el Supabase
real. **Es el más grave de los pendientes**, porque el fallo no se ve: el
paciente cree que ha registrado su entreno y el fisio cree que no ha entrenado.

La app dice «guardado» cuando ha escrito en el móvil, no cuando la sesión ha
llegado al fisio. La decisión de no esperar es deliberada y está bien razonada
—nadie quiere mirar una rueda girando al acabar de entrenar— pero deja tres
huecos sin tapar:

1. `js/storage.js`, en `enviarAlFisio`: si el envío falla con un error que no
   sea «sin conexión», solo se hace `console.warn`. El paciente no ve nada.
2. `js/data/datos.js`, en `sincronizar`: si el servidor rechaza una sesión de la
   cola, **se descarta a propósito** para que no bloquee el resto. Otro
   `console.warn` y el dato desaparece.
3. Nada en la interfaz dice cuántas sesiones están pendientes de subir.
   `Datos.pendientes()` existe y no se usa para avisar al paciente.

*Qué haría falta:* que el paciente vea el estado real («enviado al fisio» vs
«pendiente de enviar»), que nada se descarte sin dejar rastro recuperable, y que
el panel pueda distinguir «no ha entrenado» de «no me ha llegado».

*Por qué es bloqueante:* el fisio decide la progresión de carga con estos datos.
Una sesión que se pierde sin avisar no es un dato que falta, es un dato
**equivocado** — «no entrenó» cuando sí entrenó.

### PIN de acceso del paciente
Hoy quien tenga el enlace entra. Para datos de salud reales hace falta un
segundo factor, aunque sea mínimo: 4 dígitos que se piden la primera vez en cada
dispositivo.

*Dónde:* columna `pin` en `pacientes`, comprobación en `pac_resolver`, pantalla
en `js/views/entrada.js`. Unas 2 h.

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
