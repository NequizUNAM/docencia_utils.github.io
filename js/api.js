/* =========================================================================
   CARGA Y ENVÍO DE DATOS · js/api.js        (window.Api)
   -------------------------------------------------------------------------
   Todas las peticiones a Google Apps Script pasan por aquí.

   Reglas:
   - Consultas (GET): se reintentan, porque repetirlas no cambia nada.
   - Envíos (POST): NO se reintentan solos. Si se corta la espera, Apps Script
     puede haber guardado ya el archivo y repetirlo lo duplicaría en Drive.
     Solo se repite un envío marcado como repetible (deja el mismo resultado).
   - En la pestaña solo se guardan fechas y grupos. Nombres, correos, RFC e
     imágenes nunca se guardan en el navegador.
   ========================================================================= */
window.Api = (() => {
  const { red, appsScript } = window.APP_CONFIG;
  const { esperar } = window.Comun;

  /* ---------- Credenciales opcionales (solo en local) ---------- */

  const ES_LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const RUTA_CREDENCIALES = new URL("../config/credenciales.js", document.currentScript.src).href;
  let credenciales = null;

  /** Lee config/credenciales.js si existe. En el sitio publicado no se pide. */
  function leerCredenciales() {
    if (!credenciales) {
      credenciales = !ES_LOCAL ? Promise.resolve({}) :
        window.Comun.cargarScript(RUTA_CREDENCIALES)
          .then(() => window.APP_CREDENCIALES || {}, () => ({}));
    }
    return credenciales;
  }

  /* ---------- Petición base ---------- */

  /** Error de red o de espera: no se sabe si el servidor alcanzó a trabajar. */
  class ErrorDeRed extends Error {}

  async function pedir(url, opciones, espera) {
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), espera);
    try {
      const resp = await fetch(url, { ...opciones, signal: control.signal });
      if (!resp.ok) throw new ErrorDeRed(`El servicio respondió con error ${resp.status}.`);
      return await resp.json();
    } catch (err) {
      if (err.name === "AbortError") throw new ErrorDeRed("Se agotó el tiempo de espera del servicio.");
      if (err instanceof SyntaxError) throw new ErrorDeRed("El servicio respondió algo que no son datos.");
      if (err instanceof TypeError) throw new ErrorDeRed("No hay conexión con el servicio.");
      throw err;
    } finally {
      clearTimeout(reloj);
    }
  }

  async function conReintentos(tarea, reintentos) {
    for (let intento = 0; ; intento++) {
      try {
        return await tarea();
      } catch (err) {
        if (!(err instanceof ErrorDeRed) || intento >= reintentos) throw err;
        await esperar(600 * (intento + 1));
      }
    }
  }

  /** Consulta. Los parámetros van en la URL, como los espera Apps Script. */
  async function consultar(servicio, params) {
    const { claveAppsScript: clave } = await leerCredenciales();
    const query = new URLSearchParams(clave ? { ...params, clave } : params);
    return conReintentos(
      () => pedir(`${appsScript[servicio]}?${query}`, {}, red.esperaConsulta),
      red.reintentosConsulta
    );
  }

  /**
   * Envío. text/plain evita la petición previa de CORS, que Apps Script no atiende.
   * @param {boolean} [repetible=false] true solo si repetirlo deja lo mismo.
   */
  async function enviar(servicio, datos, repetible = false) {
    const { claveAppsScript: clave } = await leerCredenciales();
    const cuerpo = JSON.stringify(clave ? { ...datos, clave } : datos);
    return conReintentos(() => pedir(appsScript[servicio], {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: cuerpo
    }, red.esperaSubida), repetible ? 1 : 0);
  }

  /* ---------- Memoria corta para los filtros ---------- */

  /** Consulta que se guarda en la pestaña unos minutos (solo listas sin datos personales). */
  async function consultarFiltro(params) {
    const llave = `filtro:${new URLSearchParams(params)}`;
    try {
      const { hora, datos } = JSON.parse(sessionStorage.getItem(llave)) || {};
      if (datos && Date.now() - hora < red.vigenciaFiltros) return datos;
    } catch (_) { /* sin almacenamiento: se consulta y ya */ }

    const datos = await consultar("registro", params);
    if (!datos.error) {
      try { sessionStorage.setItem(llave, JSON.stringify({ hora: Date.now(), datos })); } catch (_) {}
    }
    return datos;
  }

  /** Datos de un folio: solo en memoria, se pierden al cerrar o recargar. */
  const folios = new Map();
  async function folio(numero) {
    const previo = folios.get(numero);
    if (previo && Date.now() - previo.hora < red.vigenciaFolio) return previo.datos;
    const datos = await consultar("registro", { action: "getFolioInfo", folio: numero });
    folios.set(numero, { hora: Date.now(), datos });
    return datos;
  }

  /* ---------- Operaciones ---------- */

  return Object.freeze({
    ErrorDeRed,

    // Asistencias e incidencias
    grupos: () => consultarFiltro({ action: "listGrupos" }),
    fechas: (curso = "", turno = "") => consultarFiltro({ action: "listFechas", curso, turno }),
    participantes: ({ curso, fecha, turno, grupo = "" }) =>
      consultar("registro", { action: "listParticipantes", curso, fecha, turno, grupo }),
    historico: (folioBuscado = "") => consultar("registro", { action: "getHistorico", folio: folioBuscado }),
    marcarAsistencia: datos => enviar("registro", { action: "updateAsistencia", ...datos }, true),
    registrarIncidencia: datos => enviar("registro", { action: "addRegistroIncidencia", ...datos }),

    // INE y selfie
    folio,
    olvidarFolio: numero => folios.delete(numero),
    subirImagen: datos => enviar("registro", { action: "uploadImage", ...datos }),
    actualizarBitacora: datos => enviar("registro", { action: "updateBitacora", ...datos }, true),
    bitacora: () => consultar("registro", { action: "listBitacoraAJ", _: Date.now() }),

    // Mosaicos
    prepararCarpeta: ruta => consultar("mosaicos", { accion: "preparar", ...ruta }),
    subirLote: (ruta, archivos) => enviar("mosaicos", { accion: "subirLote", ...ruta, archivos })
  });
})();
