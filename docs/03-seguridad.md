# Seguridad y privacidad

Este es el documento que hay que leer antes de tocar `sql/02-funciones-paciente.sql`
o cualquier política de la base.

## El riesgo principal

Dos pacientes distintos no deben ver nunca los datos del otro, y dos
fisioterapeutas tampoco. En una aplicación así, las fugas se producen en tres
sitios:

1. Políticas de fila mal escritas → un fisio ve pacientes de otro.
2. Permisos de más al rol anónimo → cualquiera con la clave pública lee las tablas.
3. Funciones del paciente que devuelven más de lo que deben.

Las tres están cubiertas con pruebas que **intentan la fuga** y fallan si lo
consiguen (`test/test-seguridad.sql`, 29 comprobaciones).

## Cómo está montado

### El fisioterapeuta

Cuenta de Supabase. Las políticas comparan `auth.uid()` con el `fisio_id` de
cada fila:

```sql
create policy fisio_gestiona_pacientes on public.pacientes
  for all to authenticated
  using (fisio_id = auth.uid()) with check (fisio_id = auth.uid());
```

`using` filtra lo que puede leer y modificar; `with check` impide que cree o
cambie filas a nombre de otro. Hacen falta las dos: solo con `using`, un fisio
podría insertar un paciente con el `fisio_id` de un compañero.

Para las tablas que cuelgan de otra (`fases`, `sesiones`…) la política sube la
cadena con un `exists`.

### El paciente

**Las tablas le están cerradas.** El rol `anon` no tiene permiso sobre ninguna
de las nueve, y aunque lo tuviera, la seguridad por fila deniega por defecto lo
que no tiene política.

Entra por seis funciones `SECURITY DEFINER`:

| Función | Devuelve |
|---|---|
| `paciente_entrar` | Nombre, visibilidad, notas sin leer |
| `paciente_programa` | Su rutina completa |
| `paciente_guardar_sesion` | Guarda y confirma |
| `paciente_historial` | Sus sesiones, si tiene permiso |
| `paciente_notas` | Las notas del fisio, si tiene permiso |
| `paciente_marcar_nota` | Marca una nota suya como leída |

Todas empiezan llamando a `pac_resolver`, que traduce el código a un id de
paciente o corta con error. `pac_resolver` **no está expuesta**: es interna.

### Dos reglas que no se saltan

**`set search_path = public` en todas las funciones.** Sin eso, alguien con
permiso para crear objetos en otro esquema podría colocar una tabla que
suplantara a la nuestra dentro de la función, que se ejecuta con permisos
elevados.

**Nunca devolver de más.** `notas_privadas` (las notas del fisio *sobre* el
paciente) no sale nunca. Los identificadores internos tampoco: el paciente no
los necesita. Hay pruebas que lo comprueban concatenando la salida de las cuatro
funciones de lectura y buscando el texto.

## La visibilidad se aplica en la base

Cuando el fisio apaga la gráfica de dolor, el EVA **no viaja** al móvil:

```sql
'evaPost', case when v_grafica then s.eva_post else null end
```

Ocultarlo con CSS no serviría de nada: bastaría con abrir las herramientas del
navegador. Si el dato no sale del servidor, no hay nada que mirar.

Lo mismo con el historial completo, las notas y las progresiones.

## Qué se decidió no hacer

**Disparador sobre `auth.users`.** Es la forma habitual de crear el perfil del
fisio al registrarse, y está documentada por Supabase. Se descartó por dos
motivos: ese disparador se ejecuta *dentro* del alta de usuario, así que un
fallo suyo rompería el registro entero; y obliga a tocar un esquema que es de
Supabase. El perfil lo crea el panel al entrar, con una política que solo le
deja crear el suyo.

**Revocar sobre todo el esquema `public`.** `revoke all on all tables in schema
public` habría afectado a cualquier otra tabla del proyecto. Se nombran las
nueve una a una.

**Cambiar los privilegios por defecto del esquema.** Habría afectado a tablas
que aún no existen. Innecesario: con la seguridad por fila activa, el rol
anónimo ya no puede leer nada.

## El código de acceso

12 caracteres de un alfabeto de 28 (sin vocales, para que no salgan palabras por
casualidad, y sin caracteres que se confundan al leerlos: 0/O, 1/I/L). Unas
2,3 × 10¹⁷ combinaciones.

Probar a ciegas no es viable y Supabase limita la cadencia de peticiones por su
cuenta. Aun así, **el código es lo único que protege los datos de ese paciente**:
quien tenga el enlace, entra. Por eso:

- Se manda por un canal privado y se pide no reenviarlo (el panel lo advierte).
- El fisio puede regenerarlo, y el anterior deja de funcionar al instante.
- **Antes de trabajar con pacientes reales hay que añadir el PIN de 4 dígitos**
  que se descartó por comodidad. Anotado en `06-pendientes.md`.

## RGPD

Un EVA, un comentario sobre el dolor y un historial de sesiones son **datos de
salud**: categoría especial del artículo 9, con protección reforzada.

Mientras sean datos inventados no aplica nada. En cuanto entre un paciente real
hacen falta cuatro cosas:

- **Consentimiento explícito** del paciente, por escrito y específico para este
  tratamiento.
- **Contrato de encargado de tratamiento (DPA)** con Supabase. Lo ofrecen.
- **Alojamiento en la UE.** Se elige al crear el proyecto y no se puede cambiar
  después.
- **Política de privacidad**: qué se guarda, para qué, cuánto tiempo y cómo se
  borra.

No es para asustarse: es papeleo que se hace una vez. El proyecto está
construido para que ese paso sea rellenar documentos y no reescribir software.

## La frontera del producto sanitario

Si PhysioTrack **muestra datos y avisa**, es una herramienta de apoyo. Si
**decidiera solo la progresión de carga** de un paciente sin que intervenga el
fisioterapeuta, estaría emitiendo una recomendación clínica automatizada, lo que
puede entrar en el ámbito del MDR 2017/745, con marcado CE y todo lo que
arrastra.

Por eso el motor de reglas **avisa** y el fisio **decide**. Si algún día se
añade progresión automática, esto hay que mirarlo antes.

## Volver a verificar

```bash
./test/levantar.sh
su pgtest -c "psql -h /tmp/pgsock -p 5433 -U postgres -d pt_app -f test/test-seguridad.sql"
```

29 comprobaciones. Entre ellas: un fisio intentando leer y modificar pacientes
de otro, el rol anónimo intentando leer las tablas, un paciente usando su código
para pedir datos de otro, un paciente intentando registrar una sesión en la fase
de otro, y las notas privadas buscadas en la salida de todas las funciones.

**Si tocas el esquema o las funciones, vuelve a ejecutarlas.**
