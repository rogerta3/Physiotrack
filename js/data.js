/* ===========================================================================
   data.js — programa de ejemplo del MODO LOCAL
   ---------------------------------------------------------------------------
   OJO: esto ya NO es de donde sale la rutina de un paciente real.

   Desde que PhysioTrack habla con Supabase, la rutina la monta el fisio en el
   panel y llega por la red. Este archivo solo se usa en modo local, cuando no
   hay claves en js/config.js: sirve para maquetar la interfaz sin conexión y
   sin base de datos.

   Si buscas dónde se define la rutina de verdad: sql/01-esquema.sql (tablas
   programas, fases y fase_ejercicios) y el editor del panel.

   Todo lo demás (interfaz, navegación, temporizadores, registro de progreso)
   funciona automáticamente a partir de lo que escribas aquí.

   No se usa un .json externo a propósito: al abrir la app con doble clic
   (protocolo file://) el navegador bloquea fetch() por seguridad. Guardando
   los datos en este .js la app funciona sin servidor, offline y desde
   cualquier carpeta.

   Lee README.md para la guía campo a campo.
   =========================================================================== */

window.PROGRAMA = {

  /* -------------------------------------------------------------------------
     1. METADATOS DEL PROGRAMA
     Se muestran en la pantalla de bienvenida.
     ---------------------------------------------------------------------- */
  meta: {
    nombre:            "[Nombre del programa]",
    subtitulo:         "[Diagnóstico o foco del programa]",
    paciente:          "[Nombre del paciente]",
    profesional:       "[Nombre del fisioterapeuta]",
    centro:            "[Centro o clínica]",
    objetivo:          "[Objetivo principal del programa, en una o dos frases dirigidas al paciente]",
    duracionSemanas:   0,
    sesionesPorSemana: 0,
    fechaInicio:       "",        // "2026-12-08" (ISO) o "" si no aplica
    indicaciones: [
      "[Indicación general 1 — p. ej. cómo respirar durante los ejercicios]",
      "[Indicación general 2 — p. ej. qué hacer si aparece dolor]",
      "[Indicación general 3 — p. ej. frecuencia y descansos]"
    ],
    // Escala de referencia que verá el paciente al registrar su sesión.
    semaforo: {
      verde:    { rango: "0–3",  etiqueta: "Puedo seguir",            nota: "[Qué significa y qué hacer]" },
      amarillo: { rango: "4–5",  etiqueta: "Mantengo, no progreso",   nota: "[Qué significa y qué hacer]" },
      rojo:     { rango: "6–10", etiqueta: "Paro este ejercicio",     nota: "[Qué significa y qué hacer]" }
    }
  },

  /* -------------------------------------------------------------------------
     2. FASES / BLOQUES DEL PROGRAMA
     Cada fase agrupa ejercicios y se entrena como una sesión.
     El campo `ejercicios` contiene los IDs definidos en el apartado 3.
     ---------------------------------------------------------------------- */
  fases: [
    {
      id:         "fase-1",
      nombre:     "[Nombre de la fase 1]",
      subtitulo:  "[p. ej. Semana 1 · Sesiones 1–3]",
      objetivo:   "[Objetivo de esta fase]",
      color:      "teal",                 // teal | sage | amber | slate
      ejercicios: ["ej-001", "ej-002", "ej-003"]
    },
    {
      id:         "fase-2",
      nombre:     "[Nombre de la fase 2]",
      subtitulo:  "[p. ej. Semana 2 · Sesiones 4–6]",
      objetivo:   "[Objetivo de esta fase]",
      color:      "sage",
      ejercicios: []
    },
    {
      id:         "fase-3",
      nombre:     "[Nombre de la fase 3]",
      subtitulo:  "[p. ej. Semana 3 · Sesiones 7–9]",
      objetivo:   "[Objetivo de esta fase]",
      color:      "amber",
      ejercicios: []
    }
  ],

  /* -------------------------------------------------------------------------
     3. CATEGORÍAS
     Sirven para filtrar el listado y para el color/icono de cada tarjeta.
     Puedes renombrarlas, añadir o quitar las que quieras.
     ---------------------------------------------------------------------- */
  categorias: [
    { id: "calentamiento", nombre: "Calentamiento", icono: "sun"      },
    { id: "movilidad",     nombre: "Movilidad",     icono: "wave"     },
    { id: "control",       nombre: "Control motor", icono: "target"   },
    { id: "fuerza",        nombre: "Fuerza",        icono: "dumbbell" },
    { id: "funcional",     nombre: "Funcional",     icono: "person"   },
    { id: "descarga",      nombre: "Descarga",      icono: "leaf"     }
  ],

  /* -------------------------------------------------------------------------
     4. EJERCICIOS
     Plantilla vacía × 3 para que puedas ver la interfaz funcionando.
     Duplica el bloque tantas veces como ejercicios tenga la rutina.

     Campos opcionales: si los dejas en "" o [], la app oculta esa sección
     automáticamente. No hace falta rellenarlo todo.
     ---------------------------------------------------------------------- */
  ejercicios: [

    {
      id:        "ej-001",
      nombre:    "[Nombre del ejercicio 1]",
      categoria: "control",
      objetivo:  "[Qué se busca con este ejercicio, en lenguaje para el paciente]",

      // Imagen o vídeo. Rutas relativas dentro de assets/ o una URL.
      // Si se deja vacío se muestra un marcador visual con el número.
      media: {
        imagen: "",            // "assets/img/ej-001.jpg"
        video:  "",            // "assets/video/ej-001.mp4" o URL de YouTube
        alt:    ""
      },

      posicionInicial: "[Cómo colocarse antes de empezar]",

      // Cada elemento es un paso. Se numeran solos y se usan en modo entreno.
      ejecucion: [
        "[Paso 1]",
        "[Paso 2]",
        "[Paso 3]"
      ],

      // Dosificación. Deja en null lo que no aplique.
      dosificacion: {
        series:    null,        // 3
        reps:      null,        // 8
        mantener:  null,        // 5   → segundos de isométrico (activa el temporizador)
        descanso:  null,        // 30  → segundos entre series
        lado:      "ambos",     // "ambos" | "unilateral" | ""
        tempo:     "",          // "[p. ej. 3 s de bajada]"
        rpeObjetivo: ""         // "[p. ej. 4–6]"
      },

      material:        [],                  // ["[Material necesario]"]
      precauciones:    ["[Precaución o criterio de parada]"],
      erroresComunes:  ["[Error típico a evitar]"],

      // Niveles para progresar o regresar. La app los muestra en la ficha.
      progresiones: [
        { nivel: "[Nivel siguiente]", descripcion: "[En qué consiste]" }
      ],
      regresiones: [
        { nivel: "[Nivel más fácil]", descripcion: "[En qué consiste]" }
      ],

      notaFisio: ""     // Nota privada del fisio; se muestra en un aviso aparte
    },

    {
      id:        "ej-002",
      nombre:    "[Nombre del ejercicio 2]",
      categoria: "movilidad",
      objetivo:  "[Qué se busca con este ejercicio]",
      media:     { imagen: "", video: "", alt: "" },
      posicionInicial: "[Cómo colocarse antes de empezar]",
      ejecucion: ["[Paso 1]", "[Paso 2]"],
      dosificacion: {
        series: null, reps: null, mantener: null, descanso: null,
        lado: "ambos", tempo: "", rpeObjetivo: ""
      },
      material: [], precauciones: [], erroresComunes: [],
      progresiones: [], regresiones: [], notaFisio: ""
    },

    {
      id:        "ej-003",
      nombre:    "[Nombre del ejercicio 3]",
      categoria: "fuerza",
      objetivo:  "[Qué se busca con este ejercicio]",
      media:     { imagen: "", video: "", alt: "" },
      posicionInicial: "[Cómo colocarse antes de empezar]",
      ejecucion: ["[Paso 1]", "[Paso 2]"],
      dosificacion: {
        series: null, reps: null, mantener: null, descanso: null,
        lado: "ambos", tempo: "", rpeObjetivo: ""
      },
      material: [], precauciones: [], erroresComunes: [],
      progresiones: [], regresiones: [], notaFisio: ""
    }

  ]
};
