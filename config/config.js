/* =========================================================================
   CONFIGURACIÓN CENTRAL · config/config.js
   -------------------------------------------------------------------------
   Único lugar para cambiar URL, enlaces, carpetas, ID y límites del portal.
   Las páginas lo leen como window.APP_CONFIG.

   ⚠ Este archivo ES PÚBLICO (GitHub Pages lo entrega a cualquiera).
     No escribas aquí contraseñas ni claves: van en config/credenciales.js,
     que no se sube a Git (ver config/credenciales.ejemplo.js).

   Control de Facturas tiene su propia configuración:
   control-facturas/config.js
   ========================================================================= */
window.APP_CONFIG = Object.freeze({

  /** Servicios de Google Apps Script (terminan en /exec). */
  appsScript: {
    /** Asistencias, incidencias, INE y selfies. */
    registro: "https://script.google.com/macros/s/AKfycbygqhpJct88ZhbtH6tnfkPys3vgggJiVLyjufqJ-Pz9bSLcvM1ohYS4sVgAFe8Al3ed/exec",
    /** Mosaicos (imágenes por captura). */
    mosaicos: "https://script.google.com/macros/s/AKfycbyM785Mm5p9PyTz8aQuxrcR1q3wRrUDHtAVuk9M4k_avfNY2FJSwUeDFRrt2EjRugv-6A/exec"
  },

  /**
   * Enlaces de Drive. En el HTML se usan por nombre:
   *   data-drive-link="nombre"    → pone url en href
   *   data-drive-preview="nombre" → pone previewUrl en src
   */
  drive: {
    /** Carpeta destino para INE y fotografías desde ambas versiones del convertidor. */
    convertidorImagenes: {
      url: "https://drive.google.com/drive/folders/1fTY4BJ_MHE6IBLHOy5okDO2lFWPMed8e"
    },
    /** Carpeta de Drive donde se organizan los mosaicos SDCP. */
    mosaicos: {
      url: "https://drive.google.com/drive/folders/1wANpKZvUpoSGIVAUtzhSJgx31YTkWIEp?usp=drive_link"
    },
    /** Manual PDF de asesores; url abre Drive y previewUrl se muestra en el iframe. */
    manualAsesores: {
      url: "https://drive.google.com/file/d/1Lh7SE3WkUL4Q7RjplL4B8MSOQrUu83DJ/view?usp=drive_link",
      previewUrl: "https://drive.google.com/file/d/1Lh7SE3WkUL4Q7RjplL4B8MSOQrUu83DJ/preview"
    },
    /** Hoja publicada de datos/bitácora enlazada desde Registro de Asistencia. */
    bitacoraAsistencia: {
      url: "https://docs.google.com/spreadsheets/d/e/2PACX-1vR_dzYtU6M2pXhM_WP076ksiU0cwHXFcFd6Xj977SFpyv6QHlKafcp0KcZjjvvC-ivklZ9QEgYGizWW/pubhtml"
    }
  },

  /** Límites de red, en milisegundos. */
  red: {
    esperaConsulta: 30000,      // una consulta (GET)
    esperaSubida: 120000,       // una subida (POST con imagen)
    reintentosConsulta: 2,      // las consultas se pueden repetir sin riesgo
    vigenciaFiltros: 5 * 60000, // fechas y grupos guardados en la pestaña
    vigenciaFolio: 60000        // datos de un folio, solo en memoria
  },

  /** Tratamiento de imágenes antes de subir. */
  imagenes: {
    ladoMaximo: 1920,            // px del lado más largo
    pesoMinimo: 700 * 1024,      // debajo de esto no se comprime
    calidadJpeg: 0.82,
    ladoMaximoOcr: 2200,         // px para leer la INE; no afecta lo que se sube
    /**
     * Foto de incidencias: false = se sube la original (acuerdo vigente).
     * Con true se reduce con los límites de arriba y sube mucho más rápido.
     */
    comprimirIncidencias: false
  },

  /** Subida de Mosaicos. */
  mosaicos: {
    lotesEnParalelo: 3,
    capturasPorLote: 2,          // hasta 4 imágenes por petición
    compresionesEnParalelo: 3,
    reintentosLote: 2
  },

  /** Librerías que solo se descargan cuando hacen falta. */
  librerias: {
    tesseract: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js",
    dataTables: "https://cdn.datatables.net/1.13.8/js/jquery.dataTables.min.js",
    dataTablesBootstrap: "https://cdn.datatables.net/1.13.8/js/dataTables.bootstrap5.min.js",
    dataTablesCss: "https://cdn.datatables.net/1.13.8/css/dataTables.bootstrap5.min.css"
  }
});
