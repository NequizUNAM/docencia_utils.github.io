/* =========================================================================
   HISTORIAL LOCAL DE CARGAS · js/ine/historial.js      (window.INE.historial)
   -------------------------------------------------------------------------
   Sirve para avisar «esta imagen o esta CURP ya la vi en otro folio».

   Qué se guarda, solo en este navegador (localStorage), nunca se envía:
   - el folio y la fecha de revisión;
   - la huella perceptual de cada cara (64 bits que no permiten
     reconstruir la foto);
   - la CURP, la clave de elector y el número de credencial convertidos en
     SHA-256 con una sal aleatoria propia de este navegador. No se guarda el
     dato en claro, solo lo necesario para reconocerlo si vuelve a salir.
   Se borra solo después de 120 días, o con el botón «Borrar historial».
   ========================================================================= */
(function () {
  "use strict";

  const CLAVE = "ine_historial_v1";
  const DIAS = 120;
  const MAXIMO = 3000;
  const PARECIDO_IMAGEN = 5; // bits de diferencia aceptados entre huellas

  function leer() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE));
      if (d && d.sal && Array.isArray(d.items)) {
        const limite = Date.now() - DIAS * 864e5;
        d.items = d.items.filter(x => x.fecha >= limite);
        return d;
      }
    } catch (_) { /* sin almacenamiento o dañado: se empieza de cero */ }
    const sal = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
    return { sal, items: [] };
  }

  function escribir(d) {
    try { localStorage.setItem(CLAVE, JSON.stringify(d)); } catch (_) { /* lleno o bloqueado: no pasa nada */ }
  }

  /** Convierte los datos leídos en huellas guardables. */
  async function huellas({ huellaFrente, huellaReverso, curp, clave, cic }) {
    const d = leer();
    const h = async v => {
      try { return v ? await window.INE.imagen.sha256(`${d.sal}|${v}`) : null; } catch (_) { return null; }
    };
    return { hf: huellaFrente || null, hr: huellaReverso || null, curp: await h(curp), clave: await h(clave), cic: await h(cic) };
  }

  /**
   * Busca coincidencias en otros folios.
   * @returns {Array<{folio, fecha, que, campos}>}
   */
  function buscar(h, folio) {
    const dist = window.INE.imagen.distanciaHuellas;
    const salida = [];
    leer().items.forEach(x => {
      if (folio && x.folio === folio) return;
      const que = [], campos = [];
      if (h.hf && (dist(h.hf, x.hf) <= PARECIDO_IMAGEN || dist(h.hf, x.hr) <= PARECIDO_IMAGEN)) que.push("misma foto del frente");
      if (h.hr && (dist(h.hr, x.hr) <= PARECIDO_IMAGEN || dist(h.hr, x.hf) <= PARECIDO_IMAGEN)) que.push("misma foto del reverso");
      if (h.curp && h.curp === x.curp) { que.push("misma CURP"); campos.push("curp"); }
      if (h.clave && h.clave === x.clave) { que.push("misma clave de elector"); campos.push("clave"); }
      if (h.cic && h.cic === x.cic) { que.push("mismo número de credencial"); campos.push("mrz"); }
      if (que.length) salida.push({ folio: x.folio || "sin folio", fecha: x.fecha, que: que.join(", ").replace(/^./, m => m.toUpperCase()), campos });
    });
    return salida;
  }

  /** Guarda (o reemplaza) la revisión de un folio. */
  function registrar(h, folio) {
    if (!folio) return;
    const d = leer();
    d.items = d.items.filter(x => x.folio !== folio);
    d.items.push({ folio, fecha: Date.now(), ...h });
    if (d.items.length > MAXIMO) d.items = d.items.slice(-MAXIMO);
    escribir(d);
  }

  function cuantos() { return leer().items.length; }
  function borrar() { try { localStorage.removeItem(CLAVE); } catch (_) {} }

  (window.INE = window.INE || {}).historial = Object.freeze({ huellas, buscar, registrar, cuantos, borrar });
})();
