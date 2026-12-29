/* =========================================================================
   REPORTE DE EVALUACIÓN · js/paginas/formulario.js
   -------------------------------------------------------------------------
   Arma el texto del reporte, lo copia al portapapeles y guarda los últimos 60
   en este navegador (localStorage). No envía nada a internet.
   ========================================================================= */
const { escapeHtml } = window.Comun;

class RegistroManager {
  constructor() {
    this.key = 'historico_DASHBOARD';
    this.limite = 60;
  }

  guardar(registro) {
    let actual = this.obtener();
    actual.unshift(registro);
    if (actual.length > this.limite) actual = actual.slice(0, this.limite);
    localStorage.setItem(this.key, JSON.stringify(actual));
    this.render();
  }

  obtener() {
    return JSON.parse(localStorage.getItem(this.key) || "[]");
  }

  render() {
    const data = this.obtener();
    const html = data.map((r, i) => `
      <tr>
          <td><small class="text-muted">${escapeHtml(r.fecha)}</small></td>
          <td><div class="texto-reporte">${escapeHtml(r.textoCopiable)}</div></td>
          <td class="text-center"><span class="badge bg-primary">${escapeHtml(r.total || 0)}</span></td>
          <td class="text-center">
              <button class="btn btn-sm btn-outline-primary btn-copiar" data-indice="${i}" aria-label="Copiar reporte">
                  <i class="bi bi-clipboard"></i>
              </button>
          </td>
      </tr>`).join('');
    $("#historicoTabla").html(html || '<tr><td colspan="4" class="text-center p-4 text-muted">No hay registros.</td></tr>');
  }
}

const manager = new RegistroManager();

$(document).ready(function() {
  const data = {
    preguntas: [
      { label: "PREGUNTA 1" }, { label: "PREGUNTA 2" },
      { label: "PREGUNTA 3" }, { label: "PREGUNTA 4" }
    ]
  };
  $("#preguntasContainer").html($.templates("#preguntaTemplate").render(data));
  manager.render();
});

function resetForm() {
  $("#evaluacionForm")[0].reset();
}

async function copiarAlPortapapeles(texto) {
  if (!texto) return;
  try {
    await navigator.clipboard.writeText(texto);
  } catch (err) {
    console.error('Error al copiar: ', err);
  }
}

// Un solo manejador para todos los botones. Antes el texto iba dentro del
// onclick y un nombre con apóstrofo dejaba el botón sin funcionar.
$("#historicoTabla").on("click", ".btn-copiar", function () {
  copiarAlPortapapeles(manager.obtener()[this.dataset.indice]?.textoCopiable);
  Swal.fire({ title: 'Copiado', icon: 'success', timer: 800, showConfirmButton: false });
});

function procesarYEvaluar() {
  const nombreRaw = $("#nombre").val().trim();
  const respuestas = $(".respuesta").map(function() { return $(this).val(); }).get();

  if (!nombreRaw || respuestas.includes("")) {
    Swal.fire('Atención', 'Completa el nombre y todas las preguntas.', 'warning');
    return;
  }

  const nombre = nombreRaw.charAt(0).toUpperCase() + nombreRaw.slice(1).toLowerCase();

  let total = 0;
  let textoCopiable = `Hola ${nombre}:\n`;

  respuestas.forEach((val, i) => {
    textoCopiable += `${i + 1}: ${val}\n`;
    const puntos = parseInt(val.match(/\d+/)) || 0;
    total += puntos;
  });

  const fecha = new Date().toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });

  manager.guardar({ fecha, textoCopiable, total });
  copiarAlPortapapeles(textoCopiable.trim());

  Swal.fire({
    title: '¡Reporte Generado!',
    html: `<p class="small text-success">Copiado al portapapeles automáticamente</p>
           <div class="text-start bg-light p-3 rounded mt-2">
                <pre class="m-0" style="font-family: inherit;">${escapeHtml(textoCopiable)}<strong>Total: ${total} pts</strong></pre>
           </div>`,
    icon: 'success',
    confirmButtonColor: '#003366'
  });

  resetForm();
}
