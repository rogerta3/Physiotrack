# Arquitectura

## El cuadro general

```
   PACIENTE                   SUPABASE                    FISIO
  (su móvil)              (base compartida)            (su portátil)
 index.html                  PostgreSQL                 panel.html
      |                          |                          |
      |-- guarda sesión -------->|                          |
      |   (6 funciones)          |--- aparece al instante -->|
      |                          |        (tablas + RLS)     |
      |                          |<--- cambia la rutina -----|
      |<-- lo ve al recargar ----|                          |
```

Una base de datos, dos formas de acceder a ella, dos modelos de seguridad
distintos. Esa asimetría es la decisión central del proyecto.

## Por qué dos modelos de acceso

**El fisioterapeuta** tiene cuenta. Supabase le da un token, y las políticas de
seguridad por fila comparan `auth.uid()` con el `fisio_id` de cada fila. Puede
tocar las tablas directamente porque la base le filtra lo que no es suyo.

**El paciente no tiene cuenta.** Entra con un enlace que lleva un código. Fue
una decisión de producto: cero fricción, nada que recordar, un paciente mayor no
se atasca. Pero tiene una consecuencia técnica grande: **sin `auth.uid()` las
políticas de fila no pueden protegerle**.

La solución es cerrarle las tablas del todo y darle seis funciones
`SECURITY DEFINER` que reciben su código, comprueban a quién pertenece y
devuelven solo lo suyo. Esas funciones son, literalmente, la frontera de
seguridad de la aplicación.

| | Fisio | Paciente |
|---|---|---|
| Identidad | Cuenta de Supabase | Código en el enlace |
| Acceso | Tablas directas | Seis funciones y nada más |
| Protegido por | Políticas de fila (`auth.uid()`) | La lógica de las funciones |
| Si falla | Ve datos de otro fisio | Ve datos de otro paciente |

## Modelo de datos

```
fisios ─┬─ pacientes ─┬─ programas ── fases ── fase_ejercicios ── ejercicios
        │             ├─ sesiones ── sesion_ejercicios
        │             └─ notas
        └─ ejercicios (biblioteca)
```

Dos decisiones que merecen explicación:

**La biblioteca está separada de la dosificación.** `ejercicios` guarda qué es
el ejercicio (nombre, pasos, precauciones, progresiones). `fase_ejercicios`
guarda cuánto hace ese paciente (series, repeticiones, segundos de isométrico,
descanso). Así el mismo bird-dog puede ir a 3×5 con uno y a 2×8 con otro sin
duplicar la descripción, y corregir una precaución la corrige para todos.

**`visibilidad` es una columna JSON en `pacientes`.** Guarda qué bloques ve cada
paciente. Está en la fila del paciente y no en una tabla aparte porque siempre
se consulta junto a él y nunca por separado.

## Capas del código

### App del paciente

```
views/*.js          pantallas
    ↓
storage.js          espejo local + envío al fisio
    ↓
data/datos.js       decide local o remoto, cola sin cobertura
    ↓
data/rpc.js         fetch contra las funciones
```

`datos.js` tiene dos modos. En **remoto** habla con Supabase. En **local**
trabaja contra `localStorage` con el programa de `js/data.js`, lo que permite
maquetar sin claves y sin conexión. El modo se elige solo: si hay claves en
`config.js`, remoto.

### Panel del fisio

```
panel/views/*.js    pantallas
    ↓
panel/datos.js      consultas concretas + reglas de bandera
    ↓
panel/api.js        autenticación y PostgREST
```

## Decisiones técnicas y su porqué

**Sin SDK de Supabase.** Es un script de un CDN. La app tiene que arrancar sin
conexión y poder abrirse desde un archivo local. Setenta líneas de `fetch`
evitan la dependencia entera.

**Scripts clásicos, no módulos ES.** Los módulos están bloqueados por CORS bajo
`file://`. Con scripts normales y un espacio de nombres global (`UI`, `Datos`,
`API`, `Vistas`) la app funciona con doble clic y servida por HTTP igual.

**Enrutado por hash.** Por lo mismo: la History API no funciona bien en
`file://`.

**Los datos del programa en un `.js`, no en un `.json`.** Al abrir con `file://`
el navegador bloquea `fetch()` por seguridad, así que un JSON externo rompería
la app. Con los datos en un `.js` asignado a una variable global, funciona.

**Tipografía del sistema, iconos SVG en línea.** Cero descargas externas.

## Funcionamiento sin cobertura

Importa más de lo que parece: perder una sesión ya registrada por falta de
cobertura en el gimnasio es la forma más rápida de que un paciente abandone la
app.

1. Al entrar, el programa se guarda en caché.
2. Si no hay red, la app abre igual con esa copia y se puede entrenar.
3. La sesión terminada se intenta subir; si falla, va a una cola.
4. La cola se reintenta al recuperar la red y cada 30 segundos.
5. Cada sesión lleva un `idLocal` generado en el móvil, y la base tiene
   `unique (paciente_id, id_local)`: **reenviar no duplica, actualiza**.

## Motor de reglas

Las banderas viven en `js/panel/datos.js`, en un array `REGLAS`. Cada una es un
objeto con `id`, `nivel`, `titulo`, `detalle` y una función `cuando` que recibe
las sesiones ordenadas, el paciente y los días desde la última.

```js
{
  id: 'dolor-al-alza',
  nivel: 'rojo',
  titulo: 'El dolor sube',
  detalle: 'Tres sesiones seguidas acabando con más dolor del que empezó.',
  cuando: function (ses) { ... }
}
```

Para añadir una regla basta con meter otro objeto. No hay que tocar nada más: la
lista de pacientes y la ficha las leen de ahí.

Las seis actuales: dolor al alza, dolor alto en la última, inactivo más de cinco
días, dado de alta sin empezar, ha dejado comentario, esfuerzo muy alto.
