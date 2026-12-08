# Qué es PhysioTrack

## En una frase

Software compartido entre fisioterapeuta y paciente donde el paciente registra
cómo le va la rutina, el fisio lo ve en su panel y adapta la pauta, y la
adaptación le llega al paciente sin que nadie se reenvíe nada.

## El problema que resuelve

Una rutina de ejercicio terapéutico se entrega en consulta y se revisa en la
siguiente visita, dos semanas después. Entre medias el fisioterapeuta no sabe
nada: si el paciente la hace, si le duele, si ha abandonado al tercer día. Y el
paciente no tiene forma de avisar salvo escribir un mensaje que probablemente no
escriba.

PhysioTrack cierra ese hueco. El registro es parte de hacer el ejercicio, no una
tarea aparte, y llega al fisio en el momento.

## Las tres palabras del encargo

**Interactivo** — el paciente no solo lee la rutina: la ejecuta dentro de la app
y va dejando rastro (ejercicios hechos, dolor antes y después, esfuerzo
percibido, molestia por ejercicio, comentarios).

**Reactivo** — ese rastro llega al panel del fisio sin pasos manuales, sin
esperar a la siguiente visita.

**Autorregulado** — aquí había dos lecturas posibles y se eligió a conciencia:

| | Quién decide | Qué hace el sistema | Implicación |
|---|---|---|---|
| **A. Semáforo** ← elegida | El fisio, siempre | Vigila los datos y avisa cuando algo se sale del rango | Herramienta de apoyo |
| B. Progresión automática | El sistema | Sube o baja la carga solo | Recomendación clínica automatizada |

Se eligió **A**, y no solo por tiempo de desarrollo: un software que decide la
progresión de carga de un paciente sin que intervenga el fisioterapeuta está
emitiendo una recomendación clínica automatizada, lo que puede entrar en el
ámbito del reglamento europeo de productos sanitarios (MDR 2017/745). Con el
semáforo, el fisio sigue siendo quien decide — que además es lo correcto
clínicamente.

B se puede añadir encima más adelante sin rehacer nada.

## Para quién

**Hoy**: un fisioterapeuta con hasta cinco pacientes a la vez.

**El esquema ya es multi-fisio**: cada tabla cuelga de un `fisio_id` y las
políticas de seguridad están escritas en términos de «el fisio dueño de esta
fila». No hace falta rehacer nada cuando sean varios, solo abrir la interfaz.

## Criterios de éxito

PhysioTrack funciona cuando, desde dos dispositivos distintos:

1. El fisio crea un paciente y le asigna una rutina.
2. El paciente abre su enlace, hace una sesión y la guarda.
3. El fisio ve esa sesión en su panel **sin pedirle nada**.
4. El fisio cambia algo de su rutina.
5. El paciente ve el cambio.

Ese circuito está verificado de punta a punta en navegador. Todo lo demás es
acabado.

## Qué NO es

- **No es un producto sanitario.** No diagnostica ni decide tratamientos.
- **No sustituye la consulta.** Cubre lo que pasa entre visitas.
- **No es una app de fitness.** La dosificación la pone un fisioterapeuta para
  un paciente concreto, no un algoritmo genérico.
