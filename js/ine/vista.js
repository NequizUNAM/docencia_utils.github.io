/* =========================================================================
   VISTA DE LA REVISIÓN · js/ine/vista.js                    (window.INE.vista)
   -------------------------------------------------------------------------
   Dibuja el panel de apoyo: cada cara con sus datos marcados en color, la
   tabla de datos leídos con su confianza y las verificaciones agrupadas.
   Verde = concuerda · ámbar = mirar a ojo · rojo = no concuerda ·
   gris = no se pudo leer. No guarda ni envía nada.
   ========================================================================= */
(function () {
  "use strict";

  const esc = v => window.Comun.escapeHtml(v);

  const ESTADOS = {
    ok: { icono: "bi-check-circle-fill", clase: "ine-ok", texto: "Concuerda", color: "#198754" },
    alerta: { icono: "bi-exclamation-triangle-fill", clase: "ine-alerta", texto: "Revisar", color: "#b45309" },
    falla: { icono: "bi-x-octagon-fill", clase: "ine-falla", texto: "No concuerda", color: "#b02a37" },
    nd: { icono: "bi-question-circle", clase: "ine-nd", texto: "Sin leer", color: "#6c757d" }
  };

  const CAMPOS = [
    { id: "nombre", titulo: "Nombre", texto: v => v.completo },
    { id: "curp", titulo: "CURP", texto: v => v },
    { id: "clave", titulo: "Clave de elector", texto: v => v },
    { id: "fechaNacimiento", titulo: "Nacimiento", texto: v => window.INE.reglas.fechaTexto(v) },
    { id: "sexo", titulo: "Sexo", texto: v => v },
    { id: "vigencia", titulo: "Vigencia", texto: v => (v.desde ? `${v.desde} – ${v.hasta}` : `${v.hasta}`) },
    { id: "seccion", titulo: "Sección", texto: v => v },
    { id: "mrz", titulo: "Código del reverso", texto: v => v.lineas.filter(Boolean).join("\n") }
  ];

  function icono(estado) {
    const e = ESTADOS[estado];
    return `<i class="bi ${e.icono} ${e.clase}" title="${e.texto}" aria-label="${e.texto}"></i>`;
  }

  function barraConfianza(conf) {
    if (typeof conf !== "number") return '<span class="text-muted">—</span>';
    const clase = conf >= 80 ? "bg-success" : conf >= 60 ? "bg-warning" : "bg-danger";
    return `<div class="ine-conf" title="Confianza del OCR"><div class="progress"><div class="progress-bar ${clase}" style="width:${conf}%"></div></div><span>${conf}%</span></div>`;
  }

  /** Copia la vista de una cara y le dibuja los recuadros. */
  function dibujarCara(cara, campos, auditoria, verPalabras) {
    const c = document.createElement("canvas");
    c.width = cara.vista.width;
    c.height = cara.vista.height;
    c.className = "ine-cara-canvas";
    const ctx = c.getContext("2d");
    ctx.drawImage(cara.vista, 0, 0);
    const k = c.width / cara.base.ancho;
    const marco = (caja, color, grosor) => {
      ctx.strokeStyle = color; ctx.lineWidth = grosor;
      ctx.strokeRect(caja.x * k - 3, caja.y * k - 3, caja.w * k + 6, caja.h * k + 6);
    };

    if (verPalabras) {
      cara.pasadas.forEach(p => p.palabras.forEach(w => {
        if (!w.caja || !w.texto.trim()) return;
        marco(w.caja, w.confianza >= 80 ? "rgba(25,135,84,.55)" : w.confianza >= 60 ? "rgba(180,83,9,.55)" : "rgba(176,42,55,.6)", 1);
      }));
    }

    ctx.font = "bold 15px system-ui, sans-serif";
    CAMPOS.forEach(def => {
      const f = campos[def.id];
      if (!f || f.cara !== cara.cara || !f.caja) return;
      const color = ESTADOS[window.INE.auditor.estadoDeCampo(auditoria.verificaciones, def.id)].color;
      marco(f.caja, color, 3);
      const etiqueta = def.titulo;
      const ancho = ctx.measureText(etiqueta).width + 10;
      const x = Math.max(0, f.caja.x * k - 3), y = Math.max(18, f.caja.y * k - 5);
      ctx.fillStyle = color;
      ctx.fillRect(x, y - 18, ancho, 19);
      ctx.fillStyle = "#fff";
      ctx.fillText(etiqueta, x + 5, y - 4);
    });
    return c;
  }

  function resumenTexto(r) {
    const partes = [];
    if (r.falla) partes.push(`${r.falla} no concuerda${r.falla > 1 ? "n" : ""}`);
    if (r.alerta) partes.push(`${r.alerta} por revisar`);
    partes.push(`${r.ok} bien`);
    if (r.nd) partes.push(`${r.nd} sin leer`);
    return partes.join(" · ");
  }

  /**
   * @param {object} p {lectura, auditoria, registro, historialTotal, alCotejar(curp), alReleer(), alBorrarHistorial()}
   */
  function mostrar(p) {
    const { lectura, auditoria } = p;
    const campos = lectura.campos;
    const r = auditoria.resumen;
    const peor = r.falla ? "falla" : r.alerta ? "alerta" : "ok";

    $("#ineOcrScoreBadge")
      .removeClass("bg-secondary bg-success bg-warning text-dark bg-danger")
      .addClass(peor === "falla" ? "bg-danger" : peor === "alerta" ? "bg-warning text-dark" : "bg-success")
      .text(resumenTexto(r));

    const filas = CAMPOS.map(def => {
      const f = campos[def.id];
      const estado = window.INE.auditor.estadoDeCampo(auditoria.verificaciones, def.id);
      const valor = f && f.valor ? def.texto(f.valor) : null;
      return `<tr>
        <td class="fw-semibold">${def.titulo}${f ? `<div class="text-muted small">${f.cara}</div>` : ""}</td>
        <td class="ine-valor">${valor ? esc(valor).replace(/\n/g, "<br>") : '<span class="text-muted">No se leyó</span>'}
          ${f && f.cambios ? `<div class="small ine-alerta">El OCR corrigió ${f.cambios} carácter(es)</div>` : ""}</td>
        <td>${f ? barraConfianza(f.confianza) : "—"}</td>
        <td class="text-center">${icono(estado)}</td>
      </tr>`;
    }).join("");

    const grupos = auditoria.grupos.map(g => {
      const items = auditoria.verificaciones.filter(v => v.grupo === g.id);
      if (!items.length) return "";
      return `<div class="ine-grupo">
        <div class="ine-grupo-titulo">${esc(g.titulo)}</div>
        <ul class="ine-lista">${items.map(v => `<li class="ine-v-${v.estado}">${icono(v.estado)}
          <div><strong>${esc(v.titulo)}</strong>${v.detalle ? `<div class="ine-detalle">${esc(v.detalle)}</div>` : ""}</div></li>`).join("")}</ul>
      </div>`;
    }).join("");

    const reg = p.registro || {};
    $("#ineOcrResultado").html(`
      <div class="ine-resumen ine-resumen-${peor}">
        ${icono(peor)}
        <div><strong>${esc(resumenTexto(r))}</strong>
          <div class="small">Apoyo para tu revisión: compara a ojo lo marcado en rojo y ámbar. Tú decides.</div></div>
      </div>

      <div class="row g-2 mt-1">
        <div class="col-12 col-lg-6"><figure class="ine-figura" data-cara="frente"><figcaption>Frente · OCR ${lectura.frente.confianza}%</figcaption></figure></div>
        <div class="col-12 col-lg-6"><figure class="ine-figura" data-cara="reverso"><figcaption>Reverso · OCR ${lectura.reverso.confianza}%</figcaption></figure></div>
      </div>
      <div class="form-check form-switch small mt-1">
        <input class="form-check-input" type="checkbox" id="ineVerPalabras">
        <label class="form-check-label" for="ineVerPalabras">Mostrar cada palabra leída (verde segura, ámbar dudosa, rojo poco legible)</label>
      </div>

      <div class="table-responsive mt-2">
        <table class="table table-sm align-middle ine-tabla mb-2">
          <thead><tr><th>Dato</th><th>Leído en la credencial</th><th style="width:130px">Confianza</th><th class="text-center" style="width:60px">Estado</th></tr></thead>
          <tbody>${filas}</tbody>
        </table>
      </div>

      <div class="ine-cotejo">
        <div class="small text-muted mb-1">Registro del folio: <strong>${esc(reg.nombre || "sin nombre")}</strong></div>
        <div class="input-group input-group-sm">
          <span class="input-group-text bg-white">CURP capturada por el alumno</span>
          <input type="text" id="ineCurpRegistro" class="form-control text-uppercase" maxlength="18" autocomplete="off"
                 placeholder="Opcional, para cotejar" value="${esc(reg.curp || "")}">
          <button class="btn btn-outline-marino" type="button" id="ineBtnCotejar">Cotejar</button>
        </div>
      </div>

      <div class="ine-verificaciones">${grupos}</div>

      <details class="mt-2 small"><summary>Texto que leyó el OCR</summary>
        <div class="row g-2 mt-1">
          <div class="col-md-6"><pre class="ine-texto">${esc(lectura.frente.texto)}</pre></div>
          <div class="col-md-6"><pre class="ine-texto">${esc(lectura.reverso.texto)}</pre></div>
        </div>
      </details>

      <div class="d-flex flex-wrap gap-2 mt-2">
        <button class="btn btn-sm btn-outline-secondary" type="button" id="ineBtnReleer"><i class="bi bi-arrow-repeat me-1"></i>Volver a leer</button>
        <button class="btn btn-sm btn-outline-secondary" type="button" id="ineBtnBorrarHistorial"><i class="bi bi-trash me-1"></i>Borrar historial de este equipo (${p.historialTotal})</button>
      </div>
      <div class="ocr-note">El OCR y los cotejos corren en este navegador; las imágenes y los datos no se envían a otro servicio.
        Estas señales no certifican que la credencial sea auténtica.</div>
    `);

    const pintar = () => {
      const ver = $("#ineVerPalabras").is(":checked");
      ["frente", "reverso"].forEach(cara => {
        const fig = document.querySelector(`.ine-figura[data-cara="${cara}"]`);
        fig.querySelector("canvas")?.remove();
        fig.insertBefore(dibujarCara(lectura[cara], campos, auditoria, ver), fig.firstChild);
      });
    };
    pintar();
    $("#ineVerPalabras").on("change", pintar);
    $("#ineBtnCotejar").on("click", () => p.alCotejar($("#ineCurpRegistro").val()));
    $("#ineCurpRegistro").on("keydown", e => { if (e.key === "Enter") p.alCotejar($("#ineCurpRegistro").val()); });
    $("#ineBtnReleer").on("click", p.alReleer);
    $("#ineBtnBorrarHistorial").on("click", p.alBorrarHistorial);
  }

  function progreso(texto, pct) {
    $("#ineOcrResultado .ocr-progress-text").text(`${texto}${pct ? ` · ${pct}%` : ""}`);
    if (pct) $("#ineOcrResultado .ocr-progress-bar").css("width", `${Math.max(0, Math.min(100, pct))}%`);
  }

  function cargando() {
    $("#ineOcrPanel").removeClass("d-none");
    $("#ineOcrScoreBadge").removeClass("bg-success bg-warning text-dark bg-danger").addClass("bg-secondary").text("Leyendo…");
    $("#ineOcrResultado").html(`
      <div class="text-info small mb-2"><span class="spinner-border spinner-border-sm me-2"></span>Leyendo la credencial en este navegador…</div>
      <div class="progress" style="height:5px;"><div class="progress-bar ocr-progress-bar" role="progressbar" style="width:0%;"></div></div>
      <div class="ocr-progress-text text-muted mt-1" style="font-size:.72rem;">Iniciando…</div>`);
  }

  function error(mensaje) {
    $("#ineOcrScoreBadge").removeClass("bg-secondary").addClass("bg-danger").text("Error de lectura");
    $("#ineOcrResultado").html(`<div class="alert alert-danger py-2 px-3 mb-0 small">
      <i class="bi bi-exclamation-triangle-fill me-1"></i><strong>No fue posible leer la credencial.</strong><br>${esc(mensaje)}</div>
      <div class="ocr-note">La subida de imágenes no depende de esta lectura.</div>`);
  }

  (window.INE = window.INE || {}).vista = Object.freeze({ mostrar, progreso, cargando, error });
})();
