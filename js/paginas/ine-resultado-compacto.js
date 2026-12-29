/* Dibuja el resultado del OCR en su presentación compacto (pagina2-convertidor-drive.html).
   datos: lo que arma ejecutarValidacionOcrIne() en ine-ocr.js. */
function renderizarResultadoOcr_(datos) {
  const $resultado = $("#ineOcrResultado");
  const score = datos.score;

  $("#ineOcrScoreBadge")
    .removeClass(
      "bg-secondary bg-success bg-warning text-dark bg-danger"
    )
    .addClass(colorScore_(score))
    .text(`${score}/100 · ${datos.nivel}`);

  const curpCheck = datos.curpValidacion;

  let html = `
    <div class="row g-2">

      <div class="col-12 col-md-6">
        <strong>Nombre detectado (frente):</strong><br>
        ${
          datos.nombre
            ? escapeHtml(datos.nombre)
            : '<span class="text-muted">No se pudo detectar, verifique manualmente</span>'
        }
      </div>

      <div class="col-12 col-md-6">
        <strong>CURP detectado:</strong><br>
        ${
          datos.curp
            ? `<span class="badge bg-secondary">${escapeHtml(datos.curp)}</span>`
            : '<span class="text-muted">No se pudo detectar</span>'
        }
      </div>

      <div class="col-12 col-md-6">
        <strong>Vigencia:</strong><br>
        ${
          datos.vigencia.encontrada
            ? datos.vigencia.vigente
              ? `<span class="badge bg-success">Vigente (hasta ${datos.vigencia.anioFin})</span>`
              : `<span class="badge bg-danger">Vencida (${datos.vigencia.anioFin})</span>`
            : '<span class="text-muted">No se pudo determinar</span>'
        }
      </div>

      <div class="col-12 col-md-6">
        <strong>Coincidencia Nombre / CURP:</strong><br>
        ${
          datos.nombreCurp.determinable
            ? (
                datos.nombreCurp.coincide
                  ? '<span class="badge bg-success">Coincide</span>'
                  : '<span class="badge bg-warning text-dark">Revisar manualmente</span>'
              )
            : '<span class="text-muted">No determinable</span>'
        }
      </div>

    </div>

    <div class="text-muted mt-2" style="font-size:.72rem;">
      <i class="bi bi-info-circle me-1"></i>
      Lectura automática (OCR), puede contener errores. Verifique manualmente.
    </div>
  `;

  $resultado.html(html);
}
