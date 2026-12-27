/* =========================================================================
   DATOS DEL PORTAL · datos/catalogos.js
   -------------------------------------------------------------------------
   Listas que antes estaban repetidas dentro de cada página. Aquí no hay
   datos de personas: solo catálogos públicos.
   Las páginas lo leen como window.CATALOGOS.
   ========================================================================= */
window.CATALOGOS = (() => {

  /**
   * Claves de curso. La última letra indica el nivel:
   * B = básico, I = intermedio, A = avanzado.
   * nombre: el completo, tal como aparece en Moodle. Está vacío porque no
   * viene en ningún archivo del proyecto; se llena cuando se confirme.
   */
  const cursos = [
    { clave: "ADOB",    nivel: "Básico",     nombre: "" },
    { clave: "ADOI",    nivel: "Intermedio", nombre: "" },
    { clave: "CBT",     nivel: "",           nombre: "" },
    { clave: "HTICIPB", nivel: "Básico",     nombre: "" },
    { clave: "HTICIPI", nivel: "Intermedio", nombre: "" },
    { clave: "MBCIWB",  nivel: "Básico",     nombre: "" },
    { clave: "MBCIWI",  nivel: "Intermedio", nombre: "" },
    { clave: "MEB",     nivel: "Básico",     nombre: "" },
    { clave: "MEI",     nivel: "Intermedio", nombre: "" },
    { clave: "MWB",     nivel: "Básico",     nombre: "" },
    { clave: "MWI",     nivel: "Intermedio", nombre: "" },
    { clave: "PMIWEB",  nivel: "Básico",     nombre: "" },
    { clave: "PMIWEI",  nivel: "Intermedio", nombre: "" },
    { clave: "SMECA",   nivel: "Avanzado",   nombre: "" },
    { clave: "SMECI",   nivel: "Intermedio", nombre: "" },
    { clave: "TCNB",    nivel: "Básico",     nombre: "" },
    { clave: "TCNI",    nivel: "Intermedio", nombre: "" }
  ];

  const turnos = [
    { valor: "MATUTINO", texto: "Matutino" },
    { valor: "VESPERTINO", texto: "Vespertino" }
  ];

  /** Sesión1…Sesión10: el valor es el nombre de la columna en la hoja. */
  const sesiones = Array.from({ length: 10 }, (_, i) => ({
    valor: `Sesión${i + 1}`, texto: `Sesión ${i + 1}`
  }));

  /** gpo01…gpo10, solo para Mosaicos (Asistencias los pide a la hoja). */
  const gruposMosaicos = Array.from({ length: 10 }, (_, i) => {
    const grupo = `gpo${String(i + 1).padStart(2, "0")}`;
    return { valor: grupo, texto: grupo };
  });

  /** Tarjetas de la portada. */
  const portada = [
    { title: "Formulario Moodle", body: "Formulario para plataforma Moodle.", url: "pagina1-formulario.html" },
    { title: "Convertidor Imágenes", body: "Redimensiona las Imágenes y descarga en formato jpg", url: "pagina2-convertidor-drive.html" },
    { title: "Documento PDF", body: "Consulta el documento oficial en línea.", url: "pagina3-pdf.html" },
    { title: "Itinerario Escolar", body: "Agenda de actividades y horarios.", url: "pagina4-itinerario.html" },
    { title: "Mapa / Embed", body: "Ubicación e información embebida.", url: "pagina5-iframe.html" }
  ];

  /** Itinerario de Capacitación 2026. */
  const itinerario = [
    { actividad: "Publicación de Convocatoria de Capacitación 2026", inicio: "21-jul", termino: "21-jul" },

    { esEtapa: true, actividad: "1° ETAPA", claseColor: "etapa-azul" },
    { actividad: "Inscripciones Capacitación Promoción", inicio: "03-ago", termino: "16-ago" },
    { actividad: "Inscripciones Capacitación Nuevo Ingreso", inicio: "17-ago", termino: "18-ago" },
    { actividad: "Proceso de asignación Promoción", inicio: "03-ago", termino: "21-ago" },
    { actividad: "Proceso de asignación Nuevo Ingreso", inicio: "17-ago", termino: "21-ago" },
    { actividad: "Conformación de grupos", inicio: "03-ago", termino: "21-ago" },
    { actividad: "Capacitación 1° período", inicio: "24-ago", termino: "04-sep" },
    { actividad: "Capacitación 2° período", inicio: "07-sep", termino: "18-sep" },
    { actividad: "Capacitación 3° período (sujeto a demanda)", inicio: "21-sep", termino: "02-oct" },
    { actividad: "Carga calificaciones", inicio: "14-sep", termino: "11-oct" },
    { actividad: "Recibir entregables", inicio: "24-jul", termino: "22-oct" },

    { esEtapa: true, actividad: "2° ETAPA", claseColor: "etapa-morado" },
    { actividad: "Inscripciones Capacitación", inicio: "14-sep", termino: "25-sep" },
    { actividad: "Proceso de asignación", inicio: "14-sep", termino: "02-oct" },
    { actividad: "Conformación de grupos", inicio: "14-sep", termino: "02-oct" },
    { actividad: "Capacitación 1° Período", inicio: "05-oct", termino: "16-oct" },
    { actividad: "Capacitación 2° Período", inicio: "19-oct", termino: "30-oct" },
    { actividad: "Capacitación 3° período (sujeto a demanda)", inicio: "02-nov", termino: "13-nov" },
    { actividad: "Carga calificaciones", inicio: "26-oct", termino: "23-nov" },
    { actividad: "Recibir entregables", inicio: "14-sep", termino: "03-dic" }
  ];

  /** Texto de un curso en un desplegable: "ADOB · Básico". */
  const textoCurso = c => [c.clave, c.nombre, c.nivel].filter(Boolean).join(" · ");

  /**
   * Agrega opciones a un <select> sin borrar la primera ("Seleccione…").
   * @param {HTMLSelectElement} select
   * @param {Array<{valor:string, texto:string}>} opciones
   */
  function llenarSelect(select, opciones) {
    const lote = document.createDocumentFragment();
    opciones.forEach(o => lote.appendChild(new Option(o.texto, o.valor)));
    select.appendChild(lote);
  }

  const opcionesCurso = () => cursos.map(c => ({ valor: c.clave, texto: textoCurso(c) }));

  return Object.freeze({
    cursos, turnos, sesiones, gruposMosaicos, portada, itinerario,
    opcionesCurso, llenarSelect
  });
})();
