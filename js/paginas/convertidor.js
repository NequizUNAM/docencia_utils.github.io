/* =========================================================================
   CONVERTIDOR DE INE Y SELFIE · js/paginas/convertidor.js
   -------------------------------------------------------------------------
   Lo usan las dos versiones de la página. La revisión de apoyo de la INE
   (OCR y cotejos) está en js/paginas/ine-ocr.js y js/ine/.

   Flujo: folio → elegir imágenes → se arman al tamaño fijo en el navegador
   (INE 1300×400, selfie 265×320) → subir a Drive o descargar al equipo.
   Las imágenes no se guardan en el navegador ni salen a otro servicio que
   no sea Apps Script; el OCR corre dentro del propio navegador.
   ========================================================================= */
const { escapeHtml, urlSegura } = window.Comun;

const CLAVE_LS_PROCESADO_POR = "convertidor_procesado_por";

// Imágenes elegidas, tal como las abrió el navegador.
let imagesObj = {
  ineFrontal: null,
  ineLateral: null,
  selfie: null
};

// Archivos tal como se eligieron (solo para leer su EXIF; no se suben así).
let archivosObj = {
  ineFrontal: null,
  ineLateral: null,
  selfie: null
};

let currentIneDataUrl = null;
let currentSelfieDataUrl = null;
let bitacoraDataTable = null;
let folioInfoToken = 0; // evita que una respuesta vieja pise a una nueva
let ocrToken = 0;       // evita que una lectura OCR vieja pise a una nueva

// =======================================
// PROCESADO POR: PERSISTE EN LOCALSTORAGE
// =======================================
$("#procesadoPorInput").val(localStorage.getItem(CLAVE_LS_PROCESADO_POR) || "");

$("#procesadoPorInput").on("input", function () {
  localStorage.setItem(CLAVE_LS_PROCESADO_POR, $(this).val());
});

// "Recargar" borra el nombre guardado antes de recargar la página,
// así la siguiente persona que use el equipo tiene que volver a
// escribirlo.
$("#btnRecargarPagina").on("click", function () {
  localStorage.removeItem(CLAVE_LS_PROCESADO_POR);
  location.reload();
});

// =======================================
// VALIDACIÓN DE FOLIO OBLIGATORIO
// =======================================
function validarFolio() {
  const folio = $("#folioInput").val().trim();
  if (!folio) {
    $("#folioInput").addClass("is-invalid").focus();
    alert("Por favor, coloque el nombre de Folio antes de continuar.");
    return null;
  }
  return folio;
}

$("#folioInput").on("input", function() {
  $(this).removeClass("is-invalid");
  folioInfoToken++; // si venía en camino la respuesta de otro folio, se ignora
  $("#modalFolioInput").val($(this).val());
  // el folio cambió: la info mostrada ya no es confiable, se oculta
  // hasta que se vuelva a consultar en el siguiente "blur"
  $("#folioInfoLabel").addClass("d-none");
  $("#folioInfoEmpty").removeClass("d-none");
  window.folioNombreActual = "";
  window.folioRegistroActual = {};
});

// =======================================
// INFORMATIVO: FOLIO, NOMBRE, CORREO Y ESTATUS DE INE/FOTO
// AL SALIR DEL CAMPO FOLIO. Solo informativo. Si no se encuentra,
// no se muestra nada.
// =======================================
$("#folioInput").on("blur", async function () {
  const folio = $(this).val().trim();
  const $info = $("#folioInfoLabel");

  if (!folio) {
    $info.addClass("d-none");
    $("#folioInfoFolio, #folioInfoNombre, #folioInfoCorreo").text("");
    return;
  }

  const miToken = ++folioInfoToken;

  try {
    const data = await Api.folio(folio);

    // si el usuario ya cambió el folio mientras esperábamos, se ignora
    if (miToken !== folioInfoToken) return;

    if (data.found) {
      window.folioNombreActual = String(data.nombre || "").trim();
      // Si el servicio llega a mandar estos datos, la revisión de la INE los coteja.
      window.folioRegistroActual = {
        curp: data.curp || "",
        fechaNacimiento: data.fechaNacimiento || "",
        sexo: data.sexo || ""
      };

      $("#folioInfoFolio").html(
        `<strong>Folio:</strong> ${escapeHtml(data.folio || folio)}`
      );

      $("#folioInfoNombre").html(
        `<strong>Nombre:</strong> ${escapeHtml(data.nombre || "-")}`
      );

      $("#folioInfoCorreo").html(
        `<strong>Correo:</strong> ${escapeHtml(data.correo || "-")}`
      );

      const ineOk =
        String(data.ineStatus || "").trim().toLowerCase() === "si";
      const fotoOk =
        String(data.fotoStatus || "").trim().toLowerCase() === "si";

      $("#badgeIne")
        .text(`INE: ${ineOk ? "Sí" : "No"}`)
        .removeClass("bg-secondary bg-success bg-danger")
        .addClass(ineOk ? "bg-success" : "bg-danger");

      $("#badgeFoto")
        .text(`Foto: ${fotoOk ? "Sí" : "No"}`)
        .removeClass("bg-secondary bg-success bg-danger")
        .addClass(fotoOk ? "bg-success" : "bg-danger");

      $("#folioInfoEmpty").addClass("d-none");
      $info.removeClass("d-none");
      reauditarIneOcr();
    } else {
          window.folioNombreActual = "";
      window.folioRegistroActual = {};
      $info.addClass("d-none");
      $("#folioInfoEmpty").removeClass("d-none");
      $("#folioInfoFolio").html("<strong>Folio:</strong> -");
      $("#folioInfoNombre").html("<strong>Nombre:</strong> -");
      $("#folioInfoCorreo").html("<strong>Correo:</strong> -");
    }
  } catch (err) {
    // solo es informativo: si falla la consulta, simplemente no se muestra nada
    $info.addClass("d-none");
  }
});

// =======================================
// UI Y COMPORTAMIENTO DE BOTONES
// =======================================
function updateButtonTexts() {
  const modoDescargar = $("#modoToggle").is(":checked");
  const config = [
    { btn: "#downloadIneBtn", driveTxt: "Subir INE a Drive", localTxt: "Descargar INE al equipo" },
    { btn: "#downloadSelfieBtn", driveTxt: "Subir Selfie a Drive", localTxt: "Descargar Selfie al equipo" }
  ];

  config.forEach(item => {
    const $btn = $(item.btn);
    if (!$btn.hasClass("btn-success")) {
      const isDownload = modoDescargar;
      const icon = isDownload ? "bi-download" : "bi-cloud-upload";
      const text = isDownload ? item.localTxt : item.driveTxt;
      $btn.html(`<i class="bi ${icon} me-2"></i>${text}`);
    }
  });
}

$("#modoToggle").on("change", updateButtonTexts);

function setPreview(containerId, placeholderId, dataUrl) {
  $(`#${containerId}`).css('background-image', `url('${dataUrl}')`).addClass('has-image');
  $(`#${placeholderId}`).hide();
}

function resetBtnState($btn) {
  $btn.removeClass("d-none btn-success")
      .addClass("btn-outline-marino")
      .prop("disabled", false);
}

// =======================================
// EVENTOS DE LOS INPUTS
// =======================================
/**
 * Conecta un campo de archivo con su imagen.
 * @param {string} input selector del campo
 * @param {"ineFrontal"|"ineLateral"|"selfie"} destino
 * @param {Function} alCargar qué hacer cuando la imagen ya se abrió
 */
function conectarImagen(input, destino, alCargar) {
  let turno = 0; // si se eligen dos archivos seguidos, gana el último
  $(input).on("change", async e => {
    const archivo = e.target.files[0];
    if (!archivo) return;
    const miTurno = ++turno;
    try {
      const img = await Comun.abrirImagen(archivo);
      if (miTurno !== turno) return;
      imagesObj[destino] = img;
      archivosObj[destino] = archivo;
      alCargar();
    } catch (err) {
      alert(err.message);
    }
  });
}

function alCargarIne() {
  ocrToken++; // la lectura anterior ya no corresponde a estas imágenes
  $("#ineOcrPanel").addClass("d-none");
  $("#ineOcrScoreBadge").text("Pendiente");
  prepararOcr();
  combineIneImages();
}

conectarImagen("#ineFrontalInput", "ineFrontal", alCargarIne);
conectarImagen("#ineLateralInput", "ineLateral", alCargarIne);
conectarImagen("#selfieInput", "selfie", updateSelfie);

// =======================================
// PROCESAMIENTO DE IMÁGENES AL CANVAS
// =======================================
function combineIneImages() {
  const canvas = document.createElement('canvas');
  canvas.width = 1300;
  canvas.height = 400;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 1300, 400);

  ctx.fillStyle = '#dee2e6';
  ctx.font = "bold 24px Arial";
  ctx.textAlign = "center";

  let hasAny = false;

  if (imagesObj.ineFrontal) {
    ctx.drawImage(imagesObj.ineFrontal, 0, 0, 650, 400);
    hasAny = true;
  } else {
    ctx.fillText("FRENTE PENDIENTE", 325, 200);
  }

  if (imagesObj.ineLateral) {
    ctx.drawImage(imagesObj.ineLateral, 650, 0, 650, 400);
    hasAny = true;
  } else {
    ctx.fillText("REVERSO PENDIENTE", 975, 200);
  }

  if (hasAny) {
    currentIneDataUrl = canvas.toDataURL('image/jpeg', 0.90);
    setPreview('ineCombinedPreview', 'inePlaceholder', currentIneDataUrl);
  }

  if (imagesObj.ineFrontal && imagesObj.ineLateral) {
    resetBtnState($("#downloadIneBtn"));
    updateButtonTexts();
    $("#ineStatus").empty();

    // Ambas caras de la INE ya están cargadas: se dispara la
    // revisión de apoyo por OCR (js/paginas/ine-ocr.js).
    ejecutarValidacionOcrIne();
  }
}

function updateSelfie() {
  if (!imagesObj.selfie) return;
  const canvas = document.createElement('canvas');
  canvas.width = 265;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');

  ctx.drawImage(imagesObj.selfie, 0, 0, 265, 320);

  currentSelfieDataUrl = canvas.toDataURL('image/jpeg', 0.90);
  setPreview('selfiePreview', 'selfiePlaceholder', currentSelfieDataUrl);

  resetBtnState($("#downloadSelfieBtn"));
  updateButtonTexts();
  $("#selfieStatus").empty();
}

// =======================================
// DESCARGA Y SUBIDA
// =======================================
function downloadToLocal(dataUrl, fileName, statusId) {
  const $status = $(statusId);
  if (!dataUrl) return $status.html('<span class="text-danger">Sin imagen disponible.</span>');

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  $status.html(`<span class="text-success fw-bold"><i class="bi bi-check-circle me-1"></i>¡Descargado: ${escapeHtml(fileName)}!</span>`);
}

/**
 * Sube una imagen ya procesada.
 *
 * IMPORTANTE:
 * - La imagen se congela en una copia local (dataUrlSnapshot).
 * - El nombre se construye aquí, en el navegador.
 * - El servidor NO calcula folios, NO busca otras imágenes y NO actualiza la hoja.
 * - Cada petición lleva un requestId único.
 */
async function uploadToDrive(dataUrl, fileName, btnId, statusId, tipo) {
  const $btn = $(btnId);
  const $status = $(statusId);

  if (!dataUrl) {
    $status.html('<span class="text-danger">Sin imagen disponible.</span>');
    return false;
  }

  const folio = validarFolio();
  if (!folio) return false;

  // Varias personas pueden estar en esta página a la vez: justo antes de
  // subir se pregunta otra vez al servicio si el folio ya tiene ese archivo,
  // para no encimar el trabajo de alguien más sin darse cuenta.
  if (!(await confirmarSiYaExiste(folio, tipo))) return false;

  // Congelar el contenido antes de iniciar fetch.
  const dataUrlSnapshot = String(dataUrl);
  const base64 = dataUrlSnapshot.includes(",")
    ? dataUrlSnapshot.split(",")[1]
    : dataUrlSnapshot;

  const requestId = (
    window.crypto && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const payload = {
    requestId: requestId,
    folio: folio,
    tipo: tipo,
    base64: base64,
    mimeType: "image/jpeg",
    fileName: fileName,
    procesadoPor: $("#procesadoPorInput").val().trim()
  };

  $btn.prop("disabled", true)
      .html('<span class="spinner-border spinner-border-sm me-2"></span>Subiendo...');
  $status.html('<span class="text-info">Subiendo a Drive. No cierre la página...</span>');

  try {
    const data = await Api.subirImagen(payload);

    if (data.status !== "success") {
      throw new Error(data.message || "No fue posible subir el archivo.");
    }

    // La hoja se actualiza DESPUÉS de que Drive confirmó el archivo.
    let sheetMessage = "";
    try {
      const sheetResult = await actualizarHojaDesdeFront(
        folio,
        tipo,
        data.fileName,
        data.fileUrl
      );

      if (sheetResult && sheetResult.status === "success") {
        sheetMessage = " y la hoja fue actualizada";
      } else {
        const detalle = sheetResult && sheetResult.message
          ? `: ${sheetResult.message}`
          : "";
        sheetMessage = ` (el archivo sí quedó en Drive; la hoja no se actualizó${detalle})`;
        console.error("Respuesta de actualización de hoja:", sheetResult);
      }
    } catch (sheetError) {
      console.warn("No se pudo actualizar la hoja:", sheetError);
      sheetMessage = ` (el archivo sí quedó en Drive; error al actualizar la hoja: ${sheetError.message || sheetError})`;
    }

    $btn.removeClass("btn-outline-marino")
        .addClass("btn-success")
        .html('<i class="bi bi-check-circle-fill me-2"></i>Archivo subido');

    $status.html(
      `<span class="text-success fw-bold">
         <i class="bi bi-check-circle me-1"></i>
         ¡Subido correctamente${escapeHtml(sheetMessage)}!
         <a href="${escapeHtml(urlSegura(data.fileUrl))}" target="_blank" rel="noopener">Ver en Drive</a>
       </span>`
    );

    // Refrescar el informativo de Folio (por si ya estaba visible)
    // para reflejar el nuevo estatus de INE / Foto sin tener que
    // volver a hacer click en el campo.
    Api.olvidarFolio(folio);
    $("#folioInput").trigger("blur");

    return true;

  } catch (err) {
    $status.html(
      `<span class="text-danger fw-bold">
         <i class="bi bi-exclamation-triangle me-1"></i>
         Error: ${escapeHtml(err.message)}
         ${err instanceof Api.ErrorDeRed ? "Revisa en la carpeta de Drive si el archivo ya está antes de volver a subirlo." : ""}
       </span>`
    );

    $btn.prop("disabled", false);
    updateButtonTexts();
    return false;
  }
}

/**
 * ¿Ya hay INE o foto para este folio? Consulta fresca (no de memoria).
 * Si la consulta falla no se bloquea la subida: el servicio decide.
 */
async function confirmarSiYaExiste(folio, tipo) {
  let datos = null;
  try {
    Api.olvidarFolio(folio);
    datos = await Api.folio(folio);
  } catch (_) {
    return true;
  }
  if (!datos || !datos.found) return true;
  const estatus = tipo === "ine" ? datos.ineStatus : datos.fotoStatus;
  if (String(estatus || "").trim().toLowerCase() !== "si") return true;
  const que = tipo === "ine" ? "la INE" : "la foto";
  return confirm(`El folio ${folio} ya tiene ${que} en Drive (quizá la subió otra persona hace un momento).\n\n¿Subirla de nuevo de todos modos?`);
}

/**
 * Actualiza únicamente la fila del folio.
 * La búsqueda de columnas se hace por NOMBRE DE ENCABEZADO,
 * no por número fijo de columna.
 */
function actualizarHojaDesdeFront(folio, tipo, fileName, fileUrl) {
  return Api.actualizarBitacora({
    folio, tipo, fileName, fileUrl,
    procesadoPor: $("#procesadoPorInput").val().trim()
  });
}

// =======================================
// CLICK HANDLERS
// =======================================
$("#downloadIneBtn").on("click", function(e) {
  e.preventDefault();
  const folio = validarFolio();
  if (!folio) return;

  const fileName = `${folio}-ine.jpg`;
  $("#modoToggle").is(":checked")
    ? downloadToLocal(currentIneDataUrl, fileName, "#ineStatus")
    : uploadToDrive(currentIneDataUrl, fileName, "#downloadIneBtn", "#ineStatus", "ine");
});

$("#downloadSelfieBtn").on("click", function(e) {
  e.preventDefault();
  const folio = validarFolio();
  if (!folio) return;

  const fileName = `${folio}-foto.jpg`;
  $("#modoToggle").is(":checked")
    ? downloadToLocal(currentSelfieDataUrl, fileName, "#selfieStatus")
    : uploadToDrive(currentSelfieDataUrl, fileName, "#downloadSelfieBtn", "#selfieStatus", "foto");
});

// =======================================
// MODAL DATA — BITÁCORA A:J
// =======================================
async function cargarDataBitacora() {
  const loading = $("#dataLoading");
  const errorBox = $("#dataError");
  const container = $("#dataTableContainer");

  loading.removeClass("d-none");
  errorBox.addClass("d-none").empty();
  container.addClass("d-none");

  if (bitacoraDataTable) {
    bitacoraDataTable.destroy();
    bitacoraDataTable = null;
  }

  $("#tablaBitacoraHead, #tablaBitacoraFilters").empty();
  $("#tablaBitacora tbody").empty();

  try {
    // La biblioteca de tablas se descarga aquí, no al abrir la página.
    const [data] = await Promise.all([Api.bitacora(), Comun.cargarDataTables()]);

    if (data.status !== "success") {
      throw new Error(data.message || "No fue posible obtener la información.");
    }

    const headers = Array.isArray(data.headers) ? data.headers.slice(0, 10) : [];
    const rows = Array.isArray(data.rows) ? data.rows : [];

    if (!headers.length) {
      throw new Error("La hoja no contiene encabezados en A:J.");
    }

    // Encabezados A:J.
    headers.forEach((header) => {
      $("#tablaBitacoraHead").append($(`<th>${escapeHtml(header || "")}</th>`));
      $("#tablaBitacoraFilters").append(
        $(`<th><input type="text" class="form-control form-control-sm data-filter" placeholder="Filtrar" /></th>`)
      );
    });

    // Se arma todo el texto y se inserta una sola vez: con cientos de
    // renglones es mucho más rápido que agregarlos uno por uno.
    $("#tablaBitacora tbody").html(rows.map(row => `<tr>${headers.map((_, i) => {
      const valor = escapeHtml(row[i]);
      return `<td${i === 8 && valor ? ` title="${valor}"` : ""}>${valor}</td>`;
    }).join("")}</tr>`).join(""));

    loading.addClass("d-none");
    container.removeClass("d-none");

    bitacoraDataTable = $("#tablaBitacora").DataTable({
      orderCellsTop: true,
      fixedHeader: false,
      scrollX: true,
      scrollY: "calc(100vh - 280px)",
      scrollCollapse: true,
      autoWidth: false,
      pageLength: 25,
      lengthMenu: [[10, 25, 50, 100, -1], [10, 25, 50, 100, "Todos"]],
      columnDefs: [
        { targets: 8, width: "220px" }
      ],
      language: {
        decimal: ",",
        thousands: ".",
        processing: "Procesando...",
        search: "Buscar:",
        lengthMenu: "Mostrar _MENU_",
        info: "Mostrando _START_ a _END_ de _TOTAL_ registros",
        infoEmpty: "Mostrando 0 a 0 de 0 registros",
        infoFiltered: "(filtrado de _MAX_ registros)",
        loadingRecords: "Cargando...",
        zeroRecords: "No se encontraron registros",
        emptyTable: "No hay datos disponibles",
        paginate: {
          first: "Primero",
          previous: "Anterior",
          next: "Siguiente",
          last: "Último"
        }
      }
    });

    // Filtro independiente por columna.
    $("#tablaBitacoraFilters input").on("keyup change", function() {
      const index = $(this).closest("th").index();
      bitacoraDataTable.column(index).search(this.value).draw();
    });

  } catch (err) {
    loading.addClass("d-none");
    errorBox
      .removeClass("d-none")
      .html(`<i class="bi bi-exclamation-triangle-fill me-2"></i>${escapeHtml(err.message || err)}`);
  }
}

$("#dataModal").on("shown.bs.modal", function() {
  cargarDataBitacora();
});

// =======================================
// MODAL MACHOTE
// =======================================
function aplicarFolioMachote() {
  const folioValue = $("#modalFolioInput").val().trim() || "[FOLIO]";
  $(".folio-placeholder").fadeOut(150, function() {
    $(this).text(folioValue).fadeIn(150);
  });
}

$("#machoteModal").on("show.bs.modal", function () {
  $("#modalFolioInput").val($("#folioInput").val().trim());
  aplicarFolioMachote();
});

$("#btnAplicarModal").on("click", aplicarFolioMachote);
$("#modalFolioInput").on("keypress", e => { if (e.which === 13) aplicarFolioMachote(); });
