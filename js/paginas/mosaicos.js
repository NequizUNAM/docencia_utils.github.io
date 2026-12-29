/* =========================================================================
   MOSAICOS · js/paginas/mosaicos.js
   -------------------------------------------------------------------------
   Sube imágenes a Drive agrupadas por captura y con numeración continua.
   Reduce las imágenes grandes antes de subir y manda varias por petición.

   Nombre final: CURSO_grupo_TURNO_Captura_N_orden.ext
   Orden 0 = imagen sola; 1 y 2 = par.
   ========================================================================= */
(() => {

  const CFG = window.APP_CONFIG.mosaicos;
  const { blobABase64, comprimirSiNecesario, enParalelo, esperar } = window.Comun;
  const { llenarSelect, opcionesCurso, gruposMosaicos } = window.CATALOGOS;

  /* ===========================================================
     ESTADO
     =========================================================== */

  let imagenesSeleccionadas = [];
  let subiendo = false;
  let tareasActuales = [];  // último lote de grupos [[tarea,...], ...]
  let rutaActual = null;
  let urlsVistaPrevia = [];

  /* ===========================================================
     UTILIDADES BÁSICAS
     =========================================================== */

  const $ = (id) => document.getElementById(id);

  function partesFecha(fecha) {
    return {
      dia: String(fecha.getDate()).padStart(2, "0"),
      mes: String(fecha.getMonth() + 1).padStart(2, "0"),
      anio: String(fecha.getFullYear())
    };
  }

  function obtenerExtension(nombreArchivo) {
    const partes = nombreArchivo.split(".");
    if (partes.length < 2) return "img";
    return partes.pop().toLowerCase();
  }

  /* ===========================================================
     RED
     Un lote puede guardarse en Drive aunque la respuesta no llegue.
     Por eso, antes de repetir, se pregunta qué archivos ya están y
     solo se mandan los que faltan: así no se duplican.
     =========================================================== */

  /** Lanza un error si el servicio respondió { ok: false }. */
  function exigirOk(data) {
    if (!data.ok) throw new Error(data.error || "Respuesta con error del servidor");
    return data;
  }

  const prepararCarpeta = async (ruta) => exigirOk(await Api.prepararCarpeta(ruta));

  /** Marca como subidas las tareas cuyo archivo ya está en la carpeta. */
  async function descontarYaSubidas(ruta, tareas) {
    const { files = [] } = await prepararCarpeta(ruta);
    const existentes = new Set(files);
    tareas.forEach((t) => {
      if (existentes.has(t.nombreFinal)) { t.ok = true; t.error = undefined; }
    });
  }

  /**
   * Sube un lote. Cada tarea termina con ok (true/false) y error.
   * @param {boolean} verificar true si las tareas ya se intentaron antes
   */
  async function subirLoteSinDuplicar(ruta, tareas, verificar) {
    for (let intento = 0; ; intento++) {
      try {
        if (verificar || intento > 0) await descontarYaSubidas(ruta, tareas);
        const pendientes = tareas.filter((t) => !t.ok);
        if (!pendientes.length) return;

        const archivos = await Promise.all(pendientes.map(async (t) => ({
          nombre: t.nombreFinal,
          contenidoBase64: await blobABase64(t.blob)
        })));
        const respuesta = exigirOk(await Api.subirLote(ruta, archivos));
        const porNombre = new Map((respuesta.resultados || []).map((r) => [r.nombre, r]));

        pendientes.forEach((t) => {
          const r = porNombre.get(t.nombreFinal);
          t.ok = !!(r && r.ok);
          t.error = r ? r.error : "Sin respuesta del servidor";
        });
        return;
      } catch (err) {
        tareas.filter((t) => !t.ok).forEach((t) => { t.ok = false; t.error = err.message; });
        if (intento >= CFG.reintentosLote) return;
        await esperar(600 * (intento + 1));
      }
    }
  }

  /* ===========================================================
     NUMERACIÓN Y AGRUPACIÓN
     =========================================================== */

  function obtenerUltimaCaptura(nombres, curso, grupo, turno) {
    const prefijo = `${curso}_${grupo}_${turno}_Captura_`;

    // El sufijo de orden puede ser 0 (modo individual) o 1/2 (modo en pares).
    const patron = new RegExp(
      `^${prefijo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\d+)_\\d\\.[^.]+$`,
      "i"
    );

    let maximo = 0;
    for (const nombre of nombres) {
      const m = nombre.match(patron);
      if (m) maximo = Math.max(maximo, parseInt(m[1], 10));
    }

    return maximo;
  }

  // Toggle desactivado (por defecto): cada imagen es su propia captura,
  // numeradas de forma consecutiva con sufijo "_0" (1_0, 2_0, 3_0...).
  // Toggle activado: las imágenes se agrupan de a 2 por captura, con
  // sufijos "_1" y "_2" (1_1, 1_2, 2_1, 2_2...).
  function modoParesActivo() {
    return $("toggleAgrupar").checked;
  }

  function tamanoGrupoActual() {
    return modoParesActivo() ? 2 : 1;
  }

  function agruparImagenes(archivos, tamanoGrupo) {
    const capturas = [];
    for (let i = 0; i < archivos.length; i += tamanoGrupo) {
      capturas.push(archivos.slice(i, i + tamanoGrupo));
    }
    return capturas;
  }

  function actualizarInfoToggle() {
    const info = $("toggleAgruparInfo");
    info.textContent = modoParesActivo()
      ? "Cada captura tomará 2 imágenes consecutivas (ej. Captura_1_1, Captura_1_2)."
      : "Cada imagen será una captura independiente y consecutiva (ej. Captura_1_0, Captura_2_0, Captura_3_0).";
  }

  $("toggleAgrupar").addEventListener("change", () => {
    actualizarInfoToggle();
    mostrarVistaPrevia();
    revisarBotonSubir();
  });

  /* ===========================================================
     SELECCIÓN DE ARCHIVOS
     =========================================================== */

  function validarArchivos(archivos) {
    return archivos.filter((f) => !f.type || !f.type.startsWith("image/"));
  }

  function agregarImagenes(nuevosArchivos) {
    const invalidos = validarArchivos(nuevosArchivos);
    const avisoFormato = $("avisoFormato");

    if (invalidos.length > 0) {
      avisoFormato.textContent =
        `Estos archivos no son imágenes válidas y no fueron agregados: ` +
        `${invalidos.map((f) => f.name).join(", ")}`;
      avisoFormato.classList.remove("d-none");
    } else {
      avisoFormato.classList.add("d-none");
    }

    const validos = nuevosArchivos.filter((f) => !invalidos.includes(f));

    imagenesSeleccionadas = imagenesSeleccionadas.concat(validos);

    $("mensajeFinal").classList.add("d-none");
    $("reintentarBox").classList.add("d-none");

    mostrarVistaPrevia();
    revisarBotonSubir();
  }

  $("inputImagenes").addEventListener("change", (e) => {
    agregarImagenes(Array.from(e.target.files));
    e.target.value = ""; // permite volver a seleccionar el mismo archivo
  });

  const dropzone = $("dropzone");

  ["dragenter", "dragover"].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      if (!subiendo) dropzone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    });
  });

  dropzone.addEventListener("drop", (e) => {
    if (subiendo) return;
    const archivos = Array.from(e.dataTransfer.files || []);
    if (archivos.length) agregarImagenes(archivos);
  });

  $("btnLimpiar").addEventListener("click", () => {
    if (subiendo) return;

    imagenesSeleccionadas = [];
    tareasActuales = [];

    $("mensajeFinal").classList.add("d-none");
    $("reintentarBox").classList.add("d-none");
    $("progresoBox").classList.add("d-none");
    $("avisoFormato").classList.add("d-none");
    mostrarEstado(null);

    mostrarVistaPrevia();
    revisarBotonSubir();
  });

  /* ===========================================================
     VISTA PREVIA
     =========================================================== */

  function mostrarVistaPrevia() {
    const cont = $("listaCapturas");
    urlsVistaPrevia.forEach(url => URL.revokeObjectURL(url));
    urlsVistaPrevia = [];
    cont.innerHTML = "";

    const capturas = agruparImagenes(imagenesSeleccionadas, tamanoGrupoActual());

    capturas.forEach((imgs, idx) => {
      const col = document.createElement("div");
      col.className = "col";

      const completa = imgs.length > 1;
      const urlImagen1 = URL.createObjectURL(imgs[0]);
      const urlImagen2 = completa ? URL.createObjectURL(imgs[1]) : null;
      urlsVistaPrevia.push(urlImagen1);
      if (urlImagen2) urlsVistaPrevia.push(urlImagen2);

      col.innerHTML = `
        <div class="captura-card card border">
          <div class="captura-header">
            <span>Captura ${idx + 1}</span>
            <i class="bi bi-clock-history estado-icono pendiente" data-captura="${idx}"></i>
          </div>
          <div class="captura-thumbs">
            <img class="${completa ? "" : "unica"}" src="${urlImagen1}" alt="Imagen 1" loading="lazy" decoding="async">
            ${completa ? `<img src="${urlImagen2}" alt="Imagen 2" loading="lazy" decoding="async">` : ""}
          </div>
        </div>
      `;

      cont.appendChild(col);
    });
  }

  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    urlsVistaPrevia.forEach(url => URL.revokeObjectURL(url));
    urlsVistaPrevia = [];
  });

  /* ===========================================================
     FORMULARIO Y BOTÓN
     =========================================================== */

  function formularioValido() {
    const curso = $("curso").value;
    const grupo = $("grupo").value;
    const turno = document.querySelector('input[name="turno"]:checked');
    return curso && grupo && turno;
  }

  ["curso", "grupo"].forEach((id) => $(id).addEventListener("change", revisarBotonSubir));

  document.querySelectorAll('input[name="turno"]').forEach((radio) => {
    radio.addEventListener("change", revisarBotonSubir);
  });

  function revisarBotonSubir() {
    const invalidosPresentes = !$("avisoFormato").classList.contains("d-none");

    $("btnSubir").disabled =
      subiendo ||
      !formularioValido() ||
      imagenesSeleccionadas.length === 0 ||
      invalidosPresentes;
  }

  function bloquearUI(bloqueado) {
    ["curso", "grupo"].forEach((id) => { $(id).disabled = bloqueado; });
    document.querySelectorAll('input[name="turno"]').forEach((r) => { r.disabled = bloqueado; });
    $("inputImagenes").disabled = bloqueado;
    $("btnLimpiar").disabled = bloqueado;
    $("toggleAgrupar").disabled = bloqueado;
    dropzone.style.pointerEvents = bloqueado ? "none" : "";
    dropzone.style.opacity = bloqueado ? "0.6" : "";
  }

  function mostrarEstado(texto) {
    const el = $("estadoCarga");
    if (!texto) {
      el.classList.add("d-none");
      return;
    }
    el.textContent = texto;
    el.classList.remove("d-none");
  }

  function mostrarError(texto) {
    const el = $("mensajeFinal");
    el.className = "alert alert-danger py-2";
    el.textContent = texto;
    el.classList.remove("d-none");
  }

  /* ===========================================================
     ÍCONOS DE ESTADO POR CAPTURA
     =========================================================== */

  function actualizarIconoCaptura(idx, estado) {
    const icono = document.querySelector(`i[data-captura="${idx}"]`);
    if (!icono) return;

    icono.className =
      `bi ${
        estado === "ok" ? "bi-check-circle-fill" :
        estado === "error" ? "bi-x-circle-fill" :
        "bi-arrow-repeat"
      } estado-icono ${estado}`;
  }

  /* ===========================================================
     CONSTRUCCIÓN DE TAREAS
     (compresión + numeración, sin tocar la red de subida)
     =========================================================== */

  async function construirGruposPorCaptura(archivosOriginales, ruta, curso, grupo, turno) {
    mostrarEstado("Consultando carpeta en Drive...");
    const { files: existentes } = await prepararCarpeta(ruta);

    mostrarEstado(`Comprimiendo imágenes (0/${archivosOriginales.length})...`);
    const comprimidas = new Array(archivosOriginales.length);
    let listas = 0;

    await enParalelo(archivosOriginales, CFG.compresionesEnParalelo, async (archivo, idx) => {
      comprimidas[idx] = await comprimirSiNecesario(archivo);
      listas++;
      mostrarEstado(`Comprimiendo imágenes (${listas}/${archivosOriginales.length})...`);
    });

    const paresActivos = modoParesActivo();
    const capturas = agruparImagenes(comprimidas, paresActivos ? 2 : 1);
    let numeroCaptura = obtenerUltimaCaptura(existentes, curso, grupo, turno);

    const gruposPorCaptura = [];

    capturas.forEach((imgs) => {
      numeroCaptura += 1;
      const idxCaptura = gruposPorCaptura.length;
      const tareasCaptura = [];

      // Modo individual (toggle desactivado): sufijo fijo "0".
      // Modo pares (toggle activado): sufijo "1" para la primera
      // imagen del par y "2" para la segunda.
      imgs.forEach((img, i) => {
        if (!img) return;

        const orden = paresActivos ? i + 1 : 0;
        const extension = obtenerExtension(img.name);

        tareasCaptura.push({
          capturaIdx: idxCaptura,
          nombreFinal: `${curso}_${grupo}_${turno}_Captura_${numeroCaptura}_${orden}.${extension}`,
          blob: img
        });
      });

      gruposPorCaptura.push(tareasCaptura);
    });

    return gruposPorCaptura;
  }

  /* ===========================================================
     SUBIDA POR LOTES
     Varias imágenes viajan en una sola petición, y la
     ubicación de la carpeta se resuelve una sola vez
     (con caché) del lado del servidor.
     =========================================================== */

  async function subirGrupos(gruposPorCaptura, ruta, onProgreso, esReintento = false) {
    const lotes = [];
    for (let i = 0; i < gruposPorCaptura.length; i += CFG.capturasPorLote) {
      lotes.push(gruposPorCaptura.slice(i, i + CFG.capturasPorLote));
    }

    const totalTareas = gruposPorCaptura.reduce((n, g) => n + g.length, 0);
    let completadas = 0;

    await enParalelo(lotes, CFG.lotesEnParalelo, async (lote) => {
      const tareasLote = lote.flat();
      if (tareasLote.length === 0) return;

      tareasLote.forEach((t) => actualizarIconoCaptura(t.capturaIdx, "subiendo"));

      await subirLoteSinDuplicar(ruta, tareasLote, esReintento);

      completadas += tareasLote.length;
      onProgreso(Math.round((completadas / totalTareas) * 100));

      lote.forEach((tareasCaptura) => {
        if (tareasCaptura.length === 0) return;
        const exito = tareasCaptura.every((t) => t.ok);
        actualizarIconoCaptura(tareasCaptura[0].capturaIdx, exito ? "ok" : "error");
      });
    });
  }

  function resumenResultado(gruposPorCaptura) {
    const tareas = gruposPorCaptura.flat();
    const exitosas = tareas.filter((t) => t.ok).length;
    const capturasConError = gruposPorCaptura.filter((g) => g.length > 0 && g.some((t) => !t.ok));

    const mensajeFinal = $("mensajeFinal");
    mensajeFinal.className = `alert py-2 ${capturasConError.length > 0 ? "alert-warning" : "alert-success"}`;
    mensajeFinal.textContent = capturasConError.length > 0
      ? `Imágenes cargadas: ${exitosas} de ${tareas.length}. ` +
        `Hubo errores en ${capturasConError.length} captura(s); puedes reintentar solo esas.`
      : `Imágenes cargadas: ${exitosas}.`;
    mensajeFinal.classList.remove("d-none");

    $("reintentarBox").classList.toggle("d-none", capturasConError.length === 0);

    return capturasConError;
  }

  /* ===========================================================
     BOTÓN CARGAR IMÁGENES
     =========================================================== */

  $("btnSubir").addEventListener("click", async () => {
    if (subiendo) return;

    subiendo = true;
    bloquearUI(true);

    const btn = $("btnSubir");
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span> Cargando...`;

    $("mensajeFinal").classList.add("d-none");
    $("reintentarBox").classList.add("d-none");
    $("progresoBox").classList.remove("d-none");
    $("barraProgreso").style.width = "0%";

    const curso = $("curso").value;
    const grupo = $("grupo").value;
    const turno = document.querySelector('input[name="turno"]:checked').value;
    const { dia, mes, anio } = partesFecha(new Date());
    const ruta = { curso, anio, mes, dia };
    rutaActual = ruta;

    try {
      const gruposPorCaptura = await construirGruposPorCaptura(
        imagenesSeleccionadas, ruta, curso, grupo, turno
      );
      tareasActuales = gruposPorCaptura;

      await subirGrupos(gruposPorCaptura, ruta, (pct) => {
        $("barraProgreso").style.width = pct + "%";
        mostrarEstado(`Subiendo imágenes... ${pct}%`);
      });

      const conError = resumenResultado(gruposPorCaptura);

      if (conError.length === 0) {
        imagenesSeleccionadas = [];
        mostrarVistaPrevia();
      }

      mostrarEstado(null);
    } catch (errGeneral) {
      mostrarError(`Error durante la carga: ${errGeneral.message}`);
      mostrarEstado(null);
    } finally {
      subiendo = false;
      bloquearUI(false);
      btn.innerHTML = `<i class="bi bi-upload me-1"></i> Cargar imágenes`;
      revisarBotonSubir();
    }
  });

  /* ===========================================================
     REINTENTAR SOLO LAS CAPTURAS CON ERROR
     =========================================================== */

  $("btnReintentar").addEventListener("click", async () => {
    if (subiendo || !rutaActual) return;

    subiendo = true;
    bloquearUI(true);
    $("btnReintentar").disabled = true;

    const gruposConError = tareasActuales.filter((g) => g.length > 0 && g.some((t) => !t.ok));

    try {
      mostrarEstado("Reintentando capturas con error...");

      await subirGrupos(gruposConError, rutaActual, (pct) => {
        $("barraProgreso").style.width = pct + "%";
      }, true);

      const conError = resumenResultado(tareasActuales);

      if (conError.length === 0) {
        imagenesSeleccionadas = [];
        mostrarVistaPrevia();
      }

      mostrarEstado(null);
    } catch (err) {
      mostrarError(`Error al reintentar: ${err.message}`);
    } finally {
      subiendo = false;
      bloquearUI(false);
      $("btnReintentar").disabled = false;
      revisarBotonSubir();
    }
  });

  /* ===========================================================
     ESTADO INICIAL
     =========================================================== */

  llenarSelect($("curso"), opcionesCurso());
  llenarSelect($("grupo"), gruposMosaicos);
  actualizarInfoToggle();
  revisarBotonSubir();

})();
