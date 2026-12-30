/* =========================================================================
   AUDITOR DE LA INE · js/ine/auditor.js                  (window.INE.auditor)
   -------------------------------------------------------------------------
   Toma lo que leyó el lector y lo coteja: estructura de cada dato, que los
   datos concuerden entre sí (frente, reverso y CURP), contra el registro del
   folio, contra cargas anteriores y la calidad de la imagen.

   Devuelve una lista de verificaciones con estado:
     ok     · concuerda
     alerta · conviene revisarlo a ojo
     falla  · no concuerda o es imposible
     nd     · no se pudo leer, no se puede decidir
   Es apoyo para quien revisa: no da un veredicto, la persona decide.
   Funciones puras; se prueban en Node (pruebas/ine/auditor.test.js).
   ========================================================================= */
(function (raiz) {
  "use strict";

  const R = typeof module === "object" && module.exports
    ? require("./reglas.js")
    : raiz.INE.reglas;

  const GRUPOS = [
    { id: "estructura", titulo: "Estructura de los datos" },
    { id: "cruce", titulo: "Concordancia frente, reverso y CURP" },
    { id: "registro", titulo: "Contra lo que capturó el alumno" },
    { id: "duplicados", titulo: "Posible duplicado o plagio" },
    { id: "imagen", titulo: "Calidad de la imagen" }
  ];

  function crearLista() {
    const lista = [];
    const agregar = (grupo, titulo, estado, detalle = "", campos = []) =>
      lista.push({ grupo, titulo, estado, detalle, campos });
    return { lista, agregar };
  }

  const ft = R.fechaTexto;
  const UMBRAL_DUDOSO = 60; // confianza del OCR por debajo de la cual un dato se toma como dudoso

  /**
   * @param {object} p
   * @param {object} p.campos     lo que leyó el lector (ver lector.js)
   * @param {object} [p.registro] {nombre, curp, fechaNacimiento:"dd/mm/aaaa", sexo}
   * @param {object} [p.calidad]  {frente, reverso} de Imagen.medirCalidad
   * @param {Array}  [p.duplicados] coincidencias de historial.buscar
   * @param {object} [p.exif]     {frente, reverso} de Imagen.leerExif
   * @param {boolean}[p.carasIguales] el frente y el reverso son la misma foto
   * @param {Date}   [p.hoy]
   */
  function auditar(p) {
    const c = p.campos || {};
    const hoy = p.hoy || new Date();
    const { lista, agregar } = crearLista();
    const val = k => (c[k] && c[k].valor) || null;

    const curp = val("curp");
    const ac = curp ? R.analizarCurp(curp) : null;
    const clave = val("clave");
    const mrz = val("mrz");
    const fechaFrente = val("fechaNacimiento");
    const sexoFrente = val("sexo");
    const vigencia = val("vigencia");
    const nombre = val("nombre");

    /* ----- Estructura ----- */
    const rasgos = c.rasgos || { frente: [], reverso: [] };
    if (rasgos.frente.length >= 3) agregar("estructura", "Textos propios de la credencial", "ok", `Se leyeron: ${rasgos.frente.join(", ")}.`);
    else agregar("estructura", "Textos propios de la credencial", rasgos.frente.length ? "alerta" : "falla",
      rasgos.frente.length ? `Solo se leyó: ${rasgos.frente.join(", ")}. Revisa que sea una INE y que se vea completa.`
        : "No se leyó ningún texto propio de la credencial del INE en el frente.");

    if (!curp) agregar("estructura", "CURP", "nd", "No se encontró una CURP legible.", ["curp"]);
    else {
      if (ac.digito) agregar("estructura", "Dígito verificador de la CURP", "ok", `${curp}`, ["curp"]);
      else agregar("estructura", "Dígito verificador de la CURP", c.curp.cambios ? "alerta" : "falla",
        c.curp.cambios ? `${curp}: no cuadra, pero el OCR corrigió ${c.curp.cambios} carácter(es); compáralo a ojo.`
          : `${curp}: el último dígito no corresponde a los otros 17. Una CURP inventada o alterada suele fallar aquí.`, ["curp"]);
      if (!ac.fechaValida) agregar("estructura", "Fecha dentro de la CURP", "falla", `La CURP trae una fecha que no existe (${curp.slice(4, 10)}).`, ["curp"]);
      if (!ac.entidadValida) agregar("estructura", "Entidad de nacimiento en la CURP", "falla", `«${ac.entidad}» no es una clave de entidad válida.`, ["curp"]);
      if (ac.fechaValida) {
        const edad = R.edadEn(ac.fecha, hoy);
        if (edad < 15 || edad > 100) agregar("estructura", "Edad según la CURP", "alerta", `Daría ${edad} años; poco común para quien tramita.`, ["curp"]);
      }
    }

    if (clave) agregar("estructura", "Clave de elector", "ok", "Formato correcto.", ["clave"]);
    else agregar("estructura", "Clave de elector", "nd", "No se leyó la clave de elector.", ["clave"]);

    if (!mrz) agregar("estructura", "Código del reverso (zona de lectura mecánica)", "nd", "No se leyó el código del reverso.", ["mrz"]);
    else {
      const malos = mrz.controles.filter(x => !x.ok);
      if (!mrz.controles.length) agregar("estructura", "Dígitos de control del reverso", "nd", "Se leyó solo una parte del código.", ["mrz"]);
      else if (!malos.length) agregar("estructura", "Dígitos de control del reverso", "ok", `${mrz.controles.length} de ${mrz.controles.length} correctos.`, ["mrz"]);
      else agregar("estructura", "Dígitos de control del reverso", "alerta",
        `No cuadran: ${malos.map(x => x.campo).join(", ")}. Puede ser lectura dudosa del OCR o un reverso alterado; compáralo a ojo.`, ["mrz"]);
    }

    if (!vigencia) agregar("estructura", "Vigencia", "nd", "No se leyó la vigencia.", ["vigencia"]);
    else if (vigencia.hasta < hoy.getFullYear()) agregar("estructura", "Vigencia", "falla", `Vencida: vigente hasta ${vigencia.hasta}.`, ["vigencia"]);
    else if (vigencia.desde && vigencia.hasta - vigencia.desde > 10) agregar("estructura", "Vigencia", "alerta", `Del ${vigencia.desde} al ${vigencia.hasta}: más de 10 años, poco común.`, ["vigencia"]);
    else agregar("estructura", "Vigencia", "ok", `Vigente hasta ${vigencia.hasta}.`, ["vigencia"]);

    /* ----- Cruces ----- */
    const fechaCurp = ac && ac.fechaValida ? ac.fecha : null;
    const comparar = (titulo, a, b, iguales, textoA, textoB, campos) => {
      if (!a || !b) return agregar("cruce", titulo, "nd", "Falta uno de los dos datos.", campos);
      agregar("cruce", titulo, iguales(a, b) ? "ok" : "falla",
        iguales(a, b) ? `${textoA(a)} en ambos.` : `${textoA(a)} contra ${textoB(b)}.`, campos);
    };

    comparar("Nacimiento: frente y CURP", fechaFrente, fechaCurp, R.mismaFecha, ft, ft, ["fechaNacimiento", "curp"]);
    comparar("Sexo: frente y CURP", sexoFrente, ac && ac.sexo, (a, b) => a === b, x => `Sexo ${x}`, x => `${x} de la CURP`, ["sexo", "curp"]);
    if (clave) {
      const ref = fechaCurp || fechaFrente;
      comparar("Nacimiento: clave de elector", c.clave.fecha, ref, R.mismaFechaCorta,
        x => `${String(x.dia).padStart(2, "0")}/${String(x.mes).padStart(2, "0")}/${String(x.anio % 100).padStart(2, "0")}`, ft, ["clave", "curp"]);
      comparar("Sexo: clave de elector", c.clave.sexo, (ac && ac.sexo) || sexoFrente, (a, b) => a === b, x => `Sexo ${x}`, x => `${x}`, ["clave", "sexo"]);
    }
    if (mrz) {
      if (mrz.nacimiento) comparar("Nacimiento: reverso y frente/CURP", mrz.nacimiento, fechaCurp || fechaFrente, R.mismaFechaCorta,
        x => `${String(x.dia).padStart(2, "0")}/${String(x.mes).padStart(2, "0")}/${String(x.anio % 100).padStart(2, "0")}`, ft, ["mrz", "curp"]);
      if (mrz.sexo) comparar("Sexo: reverso y CURP", mrz.sexo, (ac && ac.sexo) || sexoFrente, (a, b) => a === b, x => `Sexo ${x}`, x => `${x}`, ["mrz", "sexo"]);
      if (mrz.vence && vigencia) comparar("Vigencia: reverso y frente", mrz.vence.anio, vigencia.hasta, (a, b) => a === b, x => `${x}`, x => `${x}`, ["mrz", "vigencia"]);
      if (mrz.nombre && nombre) {
        const cmp = R.compararNombres(mrz.nombre.completo, nombre.completo);
        agregar("cruce", "Nombre: reverso y frente", cmp.porcentaje >= 85 ? "ok" : cmp.porcentaje >= 60 ? "alerta" : "falla",
          cmp.porcentaje >= 85 ? `Parecido ${cmp.porcentaje}%.`
            : `Parecido ${cmp.porcentaje}%. Si el reverso es de otra persona, la credencial pudo armarse con dos caras distintas.`, ["mrz", "nombre"]);
      }
    }
    if (nombre && curp && nombre.paterno && nombre.nombres) {
      const esperado = R.prefijoCurp(nombre.paterno, nombre.materno, nombre.nombres);
      if (esperado) {
        const ok = esperado === curp.slice(0, 4);
        agregar("cruce", "Iniciales del nombre en la CURP", ok ? "ok" : "alerta",
          ok ? `${esperado}.` : `Por el nombre leído serían ${esperado} y la CURP trae ${curp.slice(0, 4)}. Revisa el nombre; hay excepciones (nombres compuestos, palabras altisonantes).`,
          ["nombre", "curp"]);
      }
    }

    /* ----- Registro del alumno ----- */
    const reg = p.registro || {};
    if (!reg.nombre) agregar("registro", "Nombre del registro", "nd", "No hay nombre del folio para comparar. Captura el folio primero.", ["nombre"]);
    else if (!nombre) agregar("registro", "Nombre del registro", "nd", "No se leyó el nombre en la credencial.", ["nombre"]);
    else {
      const cmp = R.compararNombres(nombre.completo, reg.nombre);
      const faltan = [...cmp.palabras.filter(x => !x.pareja).map(x => x.palabra), ...cmp.faltan];
      agregar("registro", "Nombre del registro", cmp.porcentaje >= 90 ? "ok" : cmp.porcentaje >= 70 ? "alerta" : "falla",
        `Parecido ${cmp.porcentaje}%.${faltan.length ? ` Sin pareja: ${faltan.join(", ")}.` : ""}`, ["nombre"]);
    }
    const curpReg = R.compactar(reg.curp || "");
    if (curpReg) {
      if (!curp) agregar("registro", "CURP del registro", "nd", "No se leyó la CURP en la credencial.", ["curp"]);
      else {
        const d = R.levenshtein(curp, curpReg);
        agregar("registro", "CURP del registro", d === 0 ? "ok" : d <= 1 && c.curp.cambios ? "alerta" : "falla",
          d === 0 ? "Coincide." : `Difiere en ${d} carácter(es): credencial ${curp}, registro ${curpReg}.`, ["curp"]);
      }
      const acReg = R.analizarCurp(curpReg);
      if (curpReg.length === 18 && acReg.formato && acReg.digito === false) {
        agregar("registro", "CURP capturada por el alumno", "falla", "El dígito verificador de la CURP capturada no cuadra.", []);
      }
    }
    if (reg.fechaNacimiento) {
      const m = String(reg.fechaNacimiento).match(/(\d{1,2})\D(\d{1,2})\D(\d{4})/);
      const f = m ? { dia: +m[1], mes: +m[2], anio: +m[3] } : null;
      comparar("Nacimiento del registro", f, fechaCurp || fechaFrente, R.mismaFecha, ft, ft, ["fechaNacimiento"]);
      lista[lista.length - 1].grupo = "registro";
    }
    if (reg.sexo) {
      comparar("Sexo del registro", String(reg.sexo).trim().toUpperCase()[0], (ac && ac.sexo) || sexoFrente, (a, b) => a === b, x => x, x => x, ["sexo"]);
      lista[lista.length - 1].grupo = "registro";
    }

    /* ----- Duplicados ----- */
    const dup = p.duplicados || [];
    if (p.carasIguales) agregar("duplicados", "Frente y reverso", "falla", "Las dos imágenes son la misma foto.", []);
    if (!dup.length) agregar("duplicados", "Cargas anteriores en este equipo", "ok", "Ni la imagen ni la CURP aparecen en otro folio revisado aquí.");
    dup.forEach(d => agregar("duplicados", `Ya visto en el folio ${d.folio}`, "falla",
      `${d.que} (revisado el ${new Date(d.fecha).toLocaleDateString("es-MX")}). Puede ser credencial prestada o copiada.`, d.campos || []));

    /* ----- Imagen ----- */
    ["frente", "reverso"].forEach(cara => {
      const q = p.calidad && p.calidad[cara];
      const nombreCara = cara === "frente" ? "Frente" : "Reverso";
      if (!q) return;
      const problemas = [];
      if (q.ladoMayor < 900) problemas.push(`resolución baja (${q.ancho}×${q.alto})`);
      if (q.nitidez < 60) problemas.push("borrosa");
      if (q.reflejo > 0.06) problemas.push(`reflejo en ${Math.round(q.reflejo * 100)}% de la imagen`);
      if (q.brillo < 60) problemas.push("oscura");
      if (q.contraste < 25) problemas.push("poco contraste");
      agregar("imagen", nombreCara, problemas.length ? "alerta" : "ok",
        problemas.length ? `${problemas.join(", ")}.` : `${q.ancho}×${q.alto}, nítida y sin reflejos fuertes.`);
      const conf = c.confianza && c.confianza[cara];
      if (typeof conf === "number" && conf < 55) agregar("imagen", `Lectura del ${cara}`, "alerta", `Confianza del OCR ${conf}%: los datos leídos pueden tener errores.`);
      const ex = p.exif && p.exif[cara];
      if (ex && ex.editor) agregar("imagen", `Edición del ${cara}`, "alerta", `El archivo dice que pasó por «${ex.editor}». No prueba alteración, pero conviene mirarlo con cuidado.`);
    });

    // Si una falla se apoya en un dato que el OCR leyó con poca confianza,
    // puede ser error de lectura y no de la credencial: se baja a «revisar».
    lista.forEach(v => {
      if (v.estado !== "falla" || v.grupo === "duplicados") return;
      const dudosos = v.campos.map(k => c[k]).filter(f => f && typeof f.confianza === "number" && f.confianza < UMBRAL_DUDOSO);
      if (!dudosos.length) return;
      const minima = Math.min(...dudosos.map(f => f.confianza));
      v.estado = "alerta";
      v.detalle += ` Lectura dudosa (confianza ${minima}%): compáralo a ojo antes de decidir.`;
    });

    const resumen = { ok: 0, alerta: 0, falla: 0, nd: 0 };
    lista.forEach(v => resumen[v.estado]++);
    return { verificaciones: lista, resumen, grupos: GRUPOS };
  }

  /** Estado más grave de las verificaciones que tocan un campo (para pintar su recuadro). */
  function estadoDeCampo(verificaciones, campo) {
    const orden = { falla: 3, alerta: 2, ok: 1, nd: 0 };
    let peor = null;
    verificaciones.forEach(v => {
      if (!v.campos.includes(campo)) return;
      if (!peor || orden[v.estado] > orden[peor]) peor = v.estado;
    });
    return peor || "nd";
  }

  const auditor = { auditar, estadoDeCampo, GRUPOS };
  if (typeof module === "object" && module.exports) module.exports = auditor;
  else (raiz.INE = raiz.INE || {}).auditor = auditor;
})(typeof window !== "undefined" ? window : globalThis);
