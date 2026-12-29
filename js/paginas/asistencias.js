/* =========================================================================
   REGISTRO DE ASISTENCIA · js/paginas/asistencias.js
   -------------------------------------------------------------------------
   1. Filtros (curso, fecha, turno, grupo, sesión)
   2. Lista de participantes: cada casilla se guarda al instante
   3. Incidencias con foto opcional
   4. Histórico de incidencias

   Los datos llegan por js/api.js y las listas fijas por datos/catalogos.js.
   ========================================================================= */
(() => {
  const { escapeHtml, urlSegura } = window.Comun;
  const { llenarSelect, opcionesCurso, turnos, sesiones } = window.CATALOGOS;

  let tablaHistorico = null;   // instancia de DataTables
  let sesionCargada = null;    // sesión que muestra la tabla (Sesión1…Sesión10)
  let vistaPrevia = null;      // URL temporal de la foto de la incidencia

  // Cada carga lleva un turno: si llega una respuesta vieja, se ignora.
  const turnoDe = { fechas: 0, participantes: 0, historico: 0 };

  /* ---------- Utilidades ---------- */

  /** "2026-08-22" → "22/08/2026" */
  function formatoFecha(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || "");
  }

  function hoyIso() {
    const h = new Date();
    return [h.getFullYear(), String(h.getMonth() + 1).padStart(2, "0"), String(h.getDate()).padStart(2, "0")].join("-");
  }

  /** La hoja guarda "Sí" o "Si". */
  const esAsistencia = v => ["sí", "si"].includes(String(v ?? "").trim().toLowerCase());

  function mostrarEstado(selector, mensaje, tipo = "muted") {
    const clases = { muted: "text-muted", ok: "text-success", error: "text-danger" };
    $(selector).removeClass("text-muted text-success text-danger text-primary")
      .addClass(clases[tipo] || "text-muted").text(mensaje);
  }

  /** Un renglón que ocupa toda la tabla. El html debe venir ya escapado. */
  const renglonAviso = (columnas, html, clase = "text-muted") =>
    `<tr><td colspan="${columnas}" class="text-center ${clase} py-4">${html}</td></tr>`;

  const girando = '<span class="spinner-border spinner-border-sm text-primary me-2"></span>';

  /* ---------- 1. Filtros ---------- */

  /** Llena Fecha según curso y turno. Conserva la elegida o propone la de hoy. */
  async function cargarFechas() {
    const miTurno = ++turnoDe.fechas;
    const $sel = $("#selectFecha").prop("disabled", true);
    const previa = $sel.val();
    try {
      const { fechas = [], error } = await Api.fechas($("#selectCurso").val(), $("#selectTurno").val());
      if (error) throw new Error(error);
      if (miTurno !== turnoDe.fechas) return;

      $sel.find("option:not(:first)").remove();
      llenarSelect($sel[0], fechas.map(f => ({ valor: f, texto: formatoFecha(f) })));
      $sel.find("option:first").text(fechas.length ? "Seleccione una fecha" : "Sin fechas disponibles");

      const elegir = [previa, hoyIso()].find(f => f && fechas.includes(f));
      if (elegir) $sel.val(elegir);
    } catch (err) {
      if (miTurno !== turnoDe.fechas) return;
      console.error(err);
      mostrarEstado("#estadoGuardado", `No se pudieron cargar las fechas. ${err.message}`, "error");
    } finally {
      if (miTurno === turnoDe.fechas) $sel.prop("disabled", false);
    }
  }

  async function cargarGrupos() {
    try {
      const { grupos = [], error } = await Api.grupos();
      if (error) throw new Error(error);
      llenarSelect($("#selectGrupo")[0], grupos.map(g => ({ valor: g, texto: g })));
    } catch (err) {
      console.error(err);
      mostrarEstado("#estadoGuardado", `No se pudieron cargar los grupos. ${err.message}`, "error");
    }
  }

  /* ---------- 2. Participantes ---------- */

  function actualizarResumen() {
    const total = $("#tablaParticipantes tbody tr[data-folio]").length;
    const presentes = $("#tablaParticipantes .chk-asistencia:checked").length;
    $("#resumenAsistencia").text(total ? `Presentes: ${presentes} de ${total}` : "");
  }

  function dibujarParticipantes(participantes, sesion) {
    $("#badgeSesionActual").text(sesion.replace("Sesión", "Sesión "));
    const filas = participantes.map(p => {
      const marcado = esAsistencia(p[sesion]);
      // En la hoja, "lastname" trae el nombre completo y "firstname" el RFC.
      const nombre = String(p.lastname ?? "").trim();
      const rfc = String(p.firstname ?? "").trim();
      return `
        <tr data-folio="${escapeHtml(p.Folio)}" data-row="${escapeHtml(p._rowIndex)}" class="${marcado ? "marcado-si" : "marcado-no"}">
          <td class="fw-semibold">${escapeHtml(p.Folio)}</td>
          <td>${escapeHtml(nombre)}${rfc ? `<div class="small text-muted">${escapeHtml(rfc)}</div>` : ""}</td>
          <td class="text-center">${escapeHtml(p.Grupo)}</td>
          <td class="text-center">
            <input type="checkbox" class="form-check-input chk-asistencia custom-checkbox"
                   aria-label="Asistencia de ${escapeHtml(nombre || p.Folio)}" ${marcado ? "checked" : ""}>
          </td>
        </tr>`;
    });
    $("#tablaParticipantes tbody").html(filas.join("") || renglonAviso(4, "Sin participantes para los filtros seleccionados."));
    actualizarResumen();
  }

  async function buscarParticipantes() {
    const curso = $("#selectCurso").val();
    const fecha = $("#selectFecha").val();
    const turno = $("#selectTurno").val();
    const sesion = $("#selectSesion").val();
    const grupo = $("#selectGrupo").val(); // vacío = todos

    const faltan = [!curso && "curso", !fecha && "fecha", !turno && "turno", !sesion && "sesión"].filter(Boolean);
    if (faltan.length) {
      mostrarEstado("#estadoGuardado", `Falta seleccionar: ${faltan.join(", ")}.`, "error");
      $("#tablaParticipantes tbody").html(renglonAviso(4, 'Selecciona curso, fecha, turno y sesión (grupo es opcional), luego presiona "Buscar".'));
      $("#resumenAsistencia").text("");
      return;
    }

    const miTurno = ++turnoDe.participantes;
    sesionCargada = null; // hasta que lleguen los datos nuevos
    $("#btnCargar").prop("disabled", true);
    $("#tablaParticipantes tbody").html(renglonAviso(4, `${girando} Buscando participantes...`));
    $("#resumenAsistencia").text("");
    mostrarEstado("#estadoGuardado", "Cargando participantes...", "ok");

    try {
      const { participantes = [], error } = await Api.participantes({ curso, fecha, turno, grupo });
      if (error) throw new Error(error);
      if (miTurno !== turnoDe.participantes) return;
      sesionCargada = sesion;
      dibujarParticipantes(participantes, sesion);
      mostrarEstado(
        "#estadoGuardado",
        participantes.length
          ? `¡${participantes.length} participante(s) cargado(s)${grupo ? ` del grupo ${grupo}` : " (todos los grupos)"}!`
          : "No se encontraron participantes con esos filtros.",
        participantes.length ? "ok" : "error"
      );
    } catch (err) {
      if (miTurno !== turnoDe.participantes) return;
      console.error(err);
      mostrarEstado("#estadoGuardado", `Error al cargar participantes. ${err.message}`, "error");
      $("#tablaParticipantes tbody").html(renglonAviso(4, "Error al cargar datos.", "text-danger"));
    } finally {
      if (miTurno === turnoDe.participantes) $("#btnCargar").prop("disabled", false);
    }
  }

  /** Guarda una casilla. Si falla, la regresa a como estaba. */
  async function guardarAsistencia(casilla) {
    const $chk = $(casilla);
    const $fila = $chk.closest("tr");
    const presente = casilla.checked;

    $chk.prop("disabled", true);
    actualizarResumen();
    try {
      const resp = await Api.marcarAsistencia({
        folio: $fila.data("folio"),
        columnaSesion: sesionCargada,
        valor: presente ? "Sí" : "No",
        rowIndex: $fila.data("row")
      });
      if (resp.status !== "success") throw new Error(resp.message);
      $fila.toggleClass("marcado-si", presente).toggleClass("marcado-no", !presente);
    } catch (err) {
      console.error(err);
      casilla.checked = !presente;
      alert("No se pudo guardar la asistencia. Intenta de nuevo.");
    } finally {
      $chk.prop("disabled", false);
      actualizarResumen();
    }
  }

  /* ---------- 3. Incidencias ---------- */

  function quitarVistaPrevia() {
    if (vistaPrevia) URL.revokeObjectURL(vistaPrevia);
    vistaPrevia = null;
    $("#incidenciaImagenPreview").addClass("d-none").removeAttr("src");
  }

  function mostrarVistaPrevia() {
    const archivo = $("#incidenciaImagen")[0].files[0];
    quitarVistaPrevia();
    if (!archivo) return;
    vistaPrevia = URL.createObjectURL(archivo);
    $("#incidenciaImagenPreview").attr("src", vistaPrevia).removeClass("d-none");
  }

  function bloquearIncidencia(bloqueado) {
    $("#btnGuardarIncidencia").prop("disabled", bloqueado)
      .html(bloqueado ? `${girando}Guardando...` : '<i class="bi bi-save"></i> Guardar Incidencia');
    $("#btnCancelarIncidencia").prop("disabled", bloqueado);
  }

  function abrirIncidencia() {
    $("#incidenciaFolio, #incidenciaTexto, #incidenciaImagen").val("");
    quitarVistaPrevia();
    mostrarEstado("#incidenciaEstado", "");
    bloquearIncidencia(false);
    bootstrap.Modal.getOrCreateInstance("#modalIncidencia").show();
  }

  async function guardarIncidencia() {
    const folio = $("#incidenciaFolio").val().trim();
    const detalle = $("#incidenciaTexto").val().trim();
    const original = $("#incidenciaImagen")[0].files[0];

    if (!folio) return mostrarEstado("#incidenciaEstado", "Por favor ingresa un número de folio.", "error");
    if (!detalle) return mostrarEstado("#incidenciaEstado", "Por favor escribe el detalle de la incidencia.", "error");

    bloquearIncidencia(true);
    mostrarEstado("#incidenciaEstado", original ? "Preparando y subiendo la foto..." : "Guardando la incidencia...");

    try {
      let foto = { base64Data: null, fileName: null, mimeType: null };
      if (original) {
        const archivo = window.APP_CONFIG.imagenes.comprimirIncidencias
          ? await Comun.comprimirSiNecesario(original) : original;
        foto = {
          base64Data: await Comun.blobABase64(archivo),
          fileName: `incidencia_${Date.now()}_${archivo.name}`,
          mimeType: archivo.type
        };
      }

      const resp = await Api.registrarIncidencia({ tipo: "Incidencia", folio, detalle, ...foto });
      if (resp.status !== "success") throw new Error(resp.message);

      // Se guarda SIEMPRE, aunque el folio no exista en la hoja de asistencias.
      const sinFolio = resp.encontrado === false;
      mostrarEstado("#incidenciaEstado", sinFolio
        ? "Incidencia guardada (el folio no se encontró en la lista de participantes, se guardó sin nombre/grupo)."
        : "Incidencia guardada correctamente.", "ok");
      setTimeout(() => bootstrap.Modal.getInstance("#modalIncidencia")?.hide(), sinFolio ? 1800 : 800);
    } catch (err) {
      console.error(err);
      // Con error de red no se sabe si alcanzó a guardarse: se avisa para no duplicarla.
      mostrarEstado("#incidenciaEstado", err instanceof Api.ErrorDeRed
        ? `${err.message} Revisa el histórico antes de volver a guardar, para no duplicarla.`
        : "Error al guardar la incidencia.", "error");
      bloquearIncidencia(false);
    }
  }

  /* ---------- 4. Histórico ---------- */

  /**
   * Miniatura ligera para fotos guardadas en Drive (en vez de bajar la foto
   * completa para mostrarla en 70 px). Si Drive no la da, se usa la original.
   */
  function miniatura(urlFoto) {
    const url = new URL(urlFoto);
    const id = /(^|\.)(drive|docs)\.google\.com$/.test(url.hostname)
      && (url.searchParams.get("id") || (url.pathname.match(/\/d\/([\w-]+)/) || [])[1]);
    return id ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w200` : urlFoto;
  }

  function filaHistorico(r) {
    const foto = urlSegura(r.imagenUrl);
    const insignia = r.tipo === "Bitácora" ? "bg-primary" : "bg-warning text-dark";
    return `
      <tr>
        <td class="text-nowrap small fw-semibold">${escapeHtml(r.fecha || "-")}</td>
        <td><span class="badge ${insignia}">${escapeHtml(r.tipo || "Registro")}</span></td>
        <td class="fw-bold">${escapeHtml(r.folio || "-")}</td>
        <td>${escapeHtml(r.nombre || "-")}</td>
        <td class="small">${escapeHtml(r.grupo || "-")}</td>
        <td><span class="badge bg-secondary">${escapeHtml(r.sesion || "-")}</span></td>
        <td style="min-width: 250px;">
          <div class="p-2 bg-light rounded border-start border-3 border-primary small fw-medium" style="white-space: pre-wrap;">${escapeHtml(r.comentario || r.detalle || "-")}</div>
        </td>
        <td class="text-center">${foto
          ? `<img src="${escapeHtml(miniatura(foto))}" class="thumb-historico img-thumbnail" data-img-url="${escapeHtml(foto)}" alt="Evidencia" loading="lazy" decoding="async">`
          : '<span class="text-muted small">Sin foto</span>'}</td>
      </tr>`;
  }

  /** Últimas 40 incidencias, o las de un folio. */
  async function cargarHistorico(folio = "") {
    const miTurno = ++turnoDe.historico;
    if (tablaHistorico) { tablaHistorico.destroy(); tablaHistorico = null; }
    const $tbody = $("#tablaHistoricoData tbody").html(renglonAviso(8, `${girando}Cargando incidencias...`));

    try {
      const [resp] = await Promise.all([Api.historico(folio), Comun.cargarDataTables()]);
      if (miTurno !== turnoDe.historico) return;
      if (resp.error) throw new Error(resp.error);

      const registros = resp.registros || [];
      if (!registros.length) {
        $tbody.html(renglonAviso(8, "No se encontraron registros de incidencias/bitácoras."));
        return;
      }
      $tbody.html(registros.map(filaHistorico).join(""));
      $tbody.find(".thumb-historico").one("error", function () { this.src = this.dataset.imgUrl; });

      tablaHistorico = $("#tablaHistoricoData").DataTable({
        pageLength: 10,
        lengthChange: false,
        ordering: false,
        language: {
          search: "Buscar en la lista:",
          zeroRecords: "No se encontraron coincidencias",
          info: "Mostrando _START_ a _END_ de _TOTAL_ incidencias",
          infoEmpty: "Sin registros disponibles",
          infoFiltered: "(filtrado de _MAX_ registros totales)",
          paginate: { first: "Primero", last: "Último", next: "Siguiente", previous: "Anterior" }
        }
      });
    } catch (err) {
      if (miTurno !== turnoDe.historico) return;
      console.error(err);
      $tbody.html(renglonAviso(8, `Error al obtener los datos. ${escapeHtml(err.message)}`, "text-danger"));
    }
  }

  /* ---------- Arranque ---------- */

  llenarSelect($("#selectCurso")[0], opcionesCurso());
  llenarSelect($("#selectTurno")[0], turnos.map(t => ({ valor: t.valor, texto: t.valor })));
  llenarSelect($("#selectSesion")[0], sesiones);

  // Los botones se activan antes de pedir datos: antes esperaban a que
  // terminara la consulta de grupos y durante segundos no respondían.
  $("#selectCurso, #selectTurno").on("change", cargarFechas);
  $("#btnCargar").on("click", buscarParticipantes);
  $("#selectSesion").on("change", () => { if (sesionCargada) buscarParticipantes(); });
  $("#tablaParticipantes").on("change", ".chk-asistencia", function () { guardarAsistencia(this); });

  $("#btnAbrirIncidencia").on("click", abrirIncidencia);
  $("#incidenciaImagen").on("change", mostrarVistaPrevia);
  $("#btnGuardarIncidencia").on("click", guardarIncidencia);
  $("#modalIncidencia").on("hidden.bs.modal", quitarVistaPrevia);

  $("#btnAbrirHistorico").on("click", () => {
    $("#inputBuscaFolio").val("");
    bootstrap.Modal.getOrCreateInstance("#modalHistorico").show();
    cargarHistorico();
  });
  $("#btnEjecutarBusquedaHistorico").on("click", () => cargarHistorico($("#inputBuscaFolio").val().trim()));
  $("#btnRecargarTop40").on("click", () => { $("#inputBuscaFolio").val(""); cargarHistorico(); });

  $(document).on("click", ".thumb-historico", function () {
    $("#imgGrandeSrc").attr("src", this.dataset.imgUrl);
    $("#btnDescargarImagen").attr("href", this.dataset.imgUrl);
    bootstrap.Modal.getOrCreateInstance("#modalImagenGrande").show();
  });

  cargarFechas();
  cargarGrupos();
})();
