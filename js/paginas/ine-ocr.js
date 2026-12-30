/* =========================================================================
   REVISIÓN DE LA INE · js/paginas/ine-ocr.js
   -------------------------------------------------------------------------
   Une las piezas de js/ine/ para el convertidor:
     lector.js    lee las dos caras con OCR (Tesseract, a pedido)
     reglas.js    valida CURP, clave de elector, código del reverso, fechas
     auditor.js   coteja todo y arma la lista de verificaciones
     historial.js recuerda huellas de cargas anteriores (solo este equipo)
     imagen.js    prepara la foto, mide calidad, huellas y EXIF
     vista.js     dibuja el panel

   Lo usa convertidor.js con prepararOcr() y ejecutarValidacionOcrIne().
   Usa de convertidor.js: imagesObj, archivosObj y ocrToken.
   Es apoyo para quien revisa, no un veredicto. Lo leído solo se muestra en
   pantalla: no se envía, no se escribe en consola ni se guarda (del
   historial solo quedan huellas, ver historial.js).
   ========================================================================= */

window.folioNombreActual = "";
window.folioRegistroActual = {};   // CURP, fecha o sexo, si el servicio los da

let ineRevision = null;            // última lectura de las imágenes actuales

function prepararOcr() {
  INE.lector.precargar();
}

async function ejecutarValidacionOcrIne() {
  if (!imagesObj.ineFrontal || !imagesObj.ineLateral) return;

  const miToken = ++ocrToken;
  const vigente = () => miToken === ocrToken;
  const frente = imagesObj.ineFrontal;
  const reverso = imagesObj.ineLateral;
  ineRevision = null;
  INE.vista.cargando();

  try {
    const lectura = await INE.lector.leer(frente, reverso, { alProgreso: INE.vista.progreso, sigueVigente: vigente });
    if (!vigente()) return;

    const { imagen } = INE;
    const [exifFrente, exifReverso] = await Promise.all([
      imagen.leerExif(archivosObj.ineFrontal),
      imagen.leerExif(archivosObj.ineLateral)
    ]);
    const huellaFrente = imagen.huella(frente);
    const huellaReverso = imagen.huella(reverso);

    ineRevision = {
      lectura,
      calidad: { frente: imagen.medirCalidad(frente), reverso: imagen.medirCalidad(reverso) },
      exif: { frente: exifFrente, reverso: exifReverso },
      huellaFrente,
      huellaReverso,
      carasIguales: imagen.distanciaHuellas(huellaFrente, huellaReverso) <= 3,
      curpManual: undefined
    };
    if (vigente()) await auditarIne_();
  } catch (err) {
    if (!vigente() || err instanceof INE.lector.Cancelado) return;
    INE.vista.error(err && err.message ? err.message : String(err));
  }
}

/** Vuelve a cotejar sin volver a leer (cambió el folio o la CURP capturada). */
async function auditarIne_() {
  const rev = ineRevision;
  if (!rev) return;
  const folio = $("#folioInput").val().trim();
  const campos = rev.lectura.campos;

  const registro = { ...window.folioRegistroActual, nombre: window.folioNombreActual };
  if (rev.curpManual !== undefined) registro.curp = rev.curpManual;

  const huellas = await INE.historial.huellas({
    huellaFrente: rev.huellaFrente,
    huellaReverso: rev.huellaReverso,
    curp: campos.curp && campos.curp.valor,
    clave: campos.clave && campos.clave.valor,
    cic: campos.mrz && campos.mrz.valor.numero
  });
  if (rev !== ineRevision) return;

  const duplicados = INE.historial.buscar(huellas, folio);
  const auditoria = INE.auditor.auditar({
    campos, registro, duplicados,
    calidad: rev.calidad, exif: rev.exif, carasIguales: rev.carasIguales
  });
  if (folio) INE.historial.registrar(huellas, folio);

  INE.vista.mostrar({
    lectura: rev.lectura,
    auditoria,
    registro,
    historialTotal: INE.historial.cuantos(),
    alCotejar: curp => { rev.curpManual = String(curp || "").trim().toUpperCase(); auditarIne_(); },
    alReleer: () => ejecutarValidacionOcrIne(),
    alBorrarHistorial: () => {
      if (!confirm("¿Borrar de este equipo las huellas de las credenciales revisadas? Ya no se podrá avisar de duplicados anteriores.")) return;
      INE.historial.borrar();
      auditarIne_();
    }
  });
}

/** convertidor.js la llama cuando llega la información del folio. */
function reauditarIneOcr() {
  if (ineRevision) auditarIne_();
}

window.addEventListener("pagehide", () => { INE.lector.terminar(); });
