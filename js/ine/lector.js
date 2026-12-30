/* =========================================================================
   LECTOR DE LA INE (OCR) · js/ine/lector.js                (window.INE.lector)
   -------------------------------------------------------------------------
   Lee el frente y el reverso con Tesseract.js dentro del navegador y
   devuelve cada dato con su nivel de confianza y su ubicación en la foto.

   Cómo lee (cada paso se puede ajustar en PASADAS):
   1. Prepara la foto: la pone horizontal, a ≤ ladoMaximoOcr px, en grises
      y con el contraste estirado.
   2. Pasada general sobre toda la cara.
   3. Pasadas por zona, en blanco y negro y ampliadas:
      - frente: la zona de datos (a la derecha de la foto de la persona),
        solo si faltó algún dato clave en la general;
      - reverso: la franja inferior con el código de lectura mecánica,
        con la lista de caracteres limitada a A–Z, 0–9 y «<».
   4. De cada pasada se toma el mejor candidato de cada dato (por ejemplo,
      la CURP cuyo dígito verificador cuadra).

   Tesseract.js (≈ 3 MB con el idioma) se descarga la primera vez que se
   elige una imagen de INE, no al abrir la página. El navegador lo guarda
   para las siguientes veces.
   ========================================================================= */
(function () {
  "use strict";

  const R = () => window.INE.reglas;
  const IMG = () => window.INE.imagen;

  const MRZ_CARACTERES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<";

  /** Zonas de cada cara, en fracciones de la imagen base. */
  const PASADAS = {
    frente: [
      { id: "general", psm: "3" },
      { id: "datos", psm: "6", zona: { x: 0.24, y: 0.12, w: 0.76, h: 0.88 }, bn: true, siFalta: true }
    ],
    reverso: [
      { id: "general", psm: "3" },
      { id: "codigo", psm: "6", zona: { x: 0, y: 0.56, w: 1, h: 0.44 }, bn: true, lista: MRZ_CARACTERES },
      { id: "codigo-amplio", psm: "6", zona: { x: 0, y: 0.38, w: 1, h: 0.62 }, bn: true, lista: MRZ_CARACTERES, siFaltaMrz: true }
    ]
  };

  class Cancelado extends Error {}

  /* ---------- Tesseract a pedido ---------- */

  let trabajador = null;
  let alAvanzar = () => {};

  function obtenerTrabajador() {
    if (!trabajador) {
      trabajador = window.Comun.cargarScript(window.APP_CONFIG.librerias.tesseract)
        .then(() => window.Tesseract.createWorker("spa", 1, {
          logger: m => { if (m && m.status) alAvanzar(m.status, Math.round((Number(m.progress) || 0) * 100)); }
        }))
        .catch(err => { trabajador = null; throw err; });
    }
    return trabajador;
  }

  /** Adelanta la descarga al elegir la primera cara. Si falla, el aviso sale al leer. */
  function precargar() { obtenerTrabajador().catch(() => {}); }

  async function terminar() {
    if (!trabajador) return;
    try { (await trabajador).terminate(); } catch (_) {}
    trabajador = null;
  }

  /* ---------- Lectura ---------- */

  function cajaDe(b, p) {
    return b ? { x: p.x + b.x0 / p.escala, y: p.y + b.y0 / p.escala, w: (b.x1 - b.x0) / p.escala, h: (b.y1 - b.y0) / p.escala } : null;
  }

  function unirCajas(cajas) {
    const v = cajas.filter(Boolean);
    if (!v.length) return null;
    const x0 = Math.min(...v.map(c => c.x)), y0 = Math.min(...v.map(c => c.y));
    const x1 = Math.max(...v.map(c => c.x + c.w)), y1 = Math.max(...v.map(c => c.y + c.h));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  async function reconocer(w, canvas, pasada, origen) {
    await w.setParameters({
      tessedit_pageseg_mode: pasada.psm,
      tessedit_char_whitelist: pasada.lista || "",
      preserve_interword_spaces: "1"
    });
    const { data } = await w.recognize(canvas);
    const lineas = data.lines || (data.blocks || []).flatMap(b => (b.paragraphs || []).flatMap(p => p.lines || []));
    const palabras = data.words || lineas.flatMap(l => l.words || []);
    return {
      id: pasada.id,
      texto: data.text || "",
      confianza: Math.round(Number(data.confidence) || 0),
      lineas: lineas.map(l => ({ texto: l.text || "", confianza: Math.round(l.confidence || 0), caja: cajaDe(l.bbox, origen) })),
      palabras: palabras.map(p => ({ texto: p.text || "", confianza: Math.round(p.confidence || 0), caja: cajaDe(p.bbox, origen) }))
    };
  }

  /** Palabras de una pasada que forman parte de un valor: confianza media y caja. */
  function localizar(pasada, valor) {
    if (!pasada || !valor) return { confianza: null, caja: null };
    const objetivo = R().compactar(valor);
    const usadas = pasada.palabras.filter(p => {
      const t = R().compactar(p.texto);
      return t.length >= 2 && (objetivo.includes(t) || (t.length >= 6 && t.includes(objetivo.slice(0, 6))));
    });
    if (!usadas.length) return { confianza: pasada.confianza, caja: null };
    return {
      confianza: Math.round(usadas.reduce((s, p) => s + p.confianza, 0) / usadas.length),
      caja: unirCajas(usadas.map(p => p.caja))
    };
  }

  function faltaAlgoDelFrente(pasadas) {
    const t = pasadas.map(p => p.texto).join("\n");
    const curp = R().buscarCurp(t);
    return !curp || !curp.analisis.digito || !R().buscarNombre(t) || !R().buscarFechaNacimiento(t) || !R().buscarVigencia(t);
  }

  async function leerCara(img, cara, sigueVigente) {
    const w = await obtenerTrabajador();
    const base = IMG().preparar(img, window.APP_CONFIG.imagenes.ladoMaximoOcr);
    const vista = IMG().aLienzo(img, 1100, base.girada).canvas; // a color, para mostrar
    const hechas = [];

    for (const p of PASADAS[cara]) {
      if (!sigueVigente()) throw new Cancelado();
      if (p.siFalta && !faltaAlgoDelFrente(hechas)) continue;
      if (p.siFaltaMrz) {
        const m = R().analizarMrz(hechas.map(x => x.texto).join("\n"));
        if (m && m.lineas.filter(Boolean).length >= 2) continue;
      }
      alAvanzar(`Leyendo ${cara}: ${p.id}`, 0);
      let lienzo = base.canvas, origen = { x: 0, y: 0, escala: 1 };
      if (p.zona) {
        const r = IMG().recortar(p.bn ? IMG().binarizar(base.canvas) : base.canvas, p.zona);
        lienzo = r.canvas; origen = r;
      }
      hechas.push(await reconocer(w, lienzo, p, origen));
    }

    return {
      cara,
      pasadas: hechas,
      confianza: hechas[0] ? hechas[0].confianza : 0,
      texto: hechas.map(p => p.texto).join("\n"),
      base: { ancho: base.canvas.width, alto: base.canvas.height, girada: base.girada },
      vista
    };
  }

  /* ---------- Datos ---------- */

  /** El mejor candidato de un dato entre las pasadas. */
  function mejorEnPasadas(pasadas, buscar, puntuar) {
    let mejor = null;
    pasadas.forEach(p => {
      const v = buscar(p.texto);
      if (!v) return;
      const puntos = puntuar ? puntuar(v) : 0;
      if (!mejor || puntos > mejor.puntos) mejor = { v, p, puntos };
    });
    return mejor;
  }

  function campo(cara, encontrado, texto, extra = {}) {
    if (!encontrado) return null;
    const lugar = localizar(encontrado.p, texto);
    return { valor: extra.valor !== undefined ? extra.valor : encontrado.v, confianza: lugar.confianza, caja: lugar.caja, cara, pasada: encontrado.p.id, ...extra };
  }

  function extraer(frente, reverso) {
    const r = R();
    const todas = [...frente.pasadas, ...reverso.pasadas];
    const c = { confianza: { frente: frente.confianza, reverso: reverso.confianza } };

    const curp = mejorEnPasadas(todas, r.buscarCurp, v => v.puntos);
    if (curp) {
      const cara = frente.pasadas.includes(curp.p) ? "frente" : "reverso";
      c.curp = campo(cara, curp, curp.v.valor, { valor: curp.v.valor, cambios: curp.v.cambios });
    }

    const clave = mejorEnPasadas(frente.pasadas, r.buscarClaveElector, v => -v.cambios);
    if (clave) c.clave = campo("frente", clave, clave.v.valor, { valor: clave.v.valor, fecha: clave.v.fecha, sexo: clave.v.sexo, cambios: clave.v.cambios });

    const nombre = mejorEnPasadas(frente.pasadas, r.buscarNombre, v => v.completo.split(" ").length);
    if (nombre) c.nombre = campo("frente", nombre, nombre.v.completo);

    const fecha = mejorEnPasadas(frente.pasadas, r.buscarFechaNacimiento);
    if (fecha) c.fechaNacimiento = campo("frente", fecha, `${String(fecha.v.dia).padStart(2, "0")}${String(fecha.v.mes).padStart(2, "0")}${fecha.v.anio}`);

    const sexo = mejorEnPasadas(frente.pasadas, r.buscarSexo);
    if (sexo) c.sexo = campo("frente", sexo, "SEXO");

    const vig = mejorEnPasadas(todas, r.buscarVigencia, v => (v.desde ? 1 : 0));
    if (vig) c.vigencia = campo(frente.pasadas.includes(vig.p) ? "frente" : "reverso", vig, String(vig.v.hasta));

    const sec = mejorEnPasadas(frente.pasadas, r.buscarSeccion);
    if (sec) c.seccion = campo("frente", sec, sec.v);

    const mrz = mejorEnPasadas(reverso.pasadas, r.analizarMrz,
      v => v.controles.filter(x => x.ok).length * 10 + v.lineas.filter(Boolean).length);
    if (mrz) {
      const lineas = mrz.p.lineas.filter(l => r.compactar(l.texto).replace(/[^A-Z0-9<]/g, "").length >= 20);
      c.mrz = { valor: mrz.v, cara: "reverso", pasada: mrz.p.id, confianza: lineas.length ? Math.round(lineas.reduce((s, l) => s + l.confianza, 0) / lineas.length) : mrz.p.confianza, caja: unirCajas(lineas.map(l => l.caja)) };
    }

    c.rasgos = r.rasgosDelDocumento(frente.texto, reverso.texto);
    return c;
  }

  /**
   * Lee las dos caras.
   * @param {HTMLImageElement} imgFrente
   * @param {HTMLImageElement} imgReverso
   * @param {{alProgreso?:Function, sigueVigente?:Function}} opciones
   */
  async function leer(imgFrente, imgReverso, opciones = {}) {
    alAvanzar = opciones.alProgreso || (() => {});
    const vigente = opciones.sigueVigente || (() => true);
    const frente = await leerCara(imgFrente, "frente", vigente);
    const reverso = await leerCara(imgReverso, "reverso", vigente);
    if (!vigente()) throw new Cancelado();
    return { frente, reverso, campos: extraer(frente, reverso) };
  }

  (window.INE = window.INE || {}).lector = Object.freeze({ leer, precargar, terminar, extraer, Cancelado, PASADAS });
})();
