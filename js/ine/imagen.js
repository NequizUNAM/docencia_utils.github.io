/* =========================================================================
   IMAGEN DE LA INE · js/ine/imagen.js                     (window.INE.imagen)
   -------------------------------------------------------------------------
   Preparación de la foto para el OCR y mediciones de calidad. Todo ocurre
   en canvas dentro del navegador; nada se envía ni se guarda.

   - preparar(): gira si viene vertical, pasa a grises y estira el contraste.
   - binarizar(): blanco y negro con umbral de Otsu (texto más limpio).
   - recortar(): una zona de la imagen, ampliada si es pequeña.
   - medirCalidad(): resolución, nitidez, brillo, contraste y reflejos.
   - huella(): huella perceptual (dHash) para reconocer la misma foto
     aunque la hayan recortado un poco o vuelto a comprimir.
   - leerExif(): programa con que se guardó el archivo (Photoshop, Canva…).
   ========================================================================= */
(function () {
  "use strict";

  function lienzo(ancho, alto) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(ancho));
    c.height = Math.max(1, Math.round(alto));
    return c;
  }

  /** Dibuja la imagen con su lado mayor ≤ ladoMaximo; gira 90° si se pide. */
  function aLienzo(img, ladoMaximo, girar = false) {
    const w = img.width, h = img.height;
    const escala = Math.min(1, ladoMaximo / Math.max(w, h));
    const c = girar ? lienzo(h * escala, w * escala) : lienzo(w * escala, h * escala);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingQuality = "high";
    if (girar) { ctx.translate(c.width, 0); ctx.rotate(Math.PI / 2); }
    ctx.drawImage(img, 0, 0, w * escala, h * escala);
    return { canvas: c, escala };
  }

  function grises(datos) {
    const g = new Uint8ClampedArray(datos.length / 4);
    for (let i = 0, j = 0; i < datos.length; i += 4, j++) {
      g[j] = 0.299 * datos[i] + 0.587 * datos[i + 1] + 0.114 * datos[i + 2];
    }
    return g;
  }

  function escribirGrises(ctx, ancho, alto, g) {
    const img = ctx.createImageData(ancho, alto);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) {
      img.data[i] = img.data[i + 1] = img.data[i + 2] = g[j];
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  /** Grises con contraste estirado entre los percentiles 1 y 99 (aguanta fotos lavadas u oscuras). */
  function estirarContraste(canvas) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const { width: w, height: h } = canvas;
    const g = grises(ctx.getImageData(0, 0, w, h).data);
    const hist = new Uint32Array(256);
    g.forEach(v => hist[v]++);
    const corte = g.length * 0.01;
    let lo = 0, hi = 255, acum = 0;
    while (lo < 255 && (acum += hist[lo]) < corte) lo++;
    acum = 0;
    while (hi > 0 && (acum += hist[hi]) < corte) hi--;
    const rango = Math.max(1, hi - lo);
    for (let i = 0; i < g.length; i++) g[i] = ((g[i] - lo) * 255) / rango;
    escribirGrises(ctx, w, h, g);
    return canvas;
  }

  /** Blanco y negro con umbral de Otsu. Devuelve una copia. */
  function binarizar(origen) {
    const c = lienzo(origen.width, origen.height);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(origen, 0, 0);
    const g = grises(ctx.getImageData(0, 0, c.width, c.height).data);
    const hist = new Float64Array(256);
    g.forEach(v => hist[v]++);
    let total = g.length, suma = 0;
    for (let i = 0; i < 256; i++) suma += i * hist[i];
    let sumaB = 0, pesoB = 0, mejor = 0, umbral = 128;
    for (let t = 0; t < 256; t++) {
      pesoB += hist[t];
      if (!pesoB) continue;
      const pesoF = total - pesoB;
      if (!pesoF) break;
      sumaB += t * hist[t];
      const mB = sumaB / pesoB, mF = (suma - sumaB) / pesoF;
      const entre = pesoB * pesoF * (mB - mF) * (mB - mF);
      if (entre > mejor) { mejor = entre; umbral = t; }
    }
    for (let i = 0; i < g.length; i++) g[i] = g[i] > umbral ? 255 : 0;
    escribirGrises(ctx, c.width, c.height, g);
    return c;
  }

  /**
   * Recorta una zona (en fracciones del ancho y alto) y la amplía hasta anchoMinimo.
   * @returns {{canvas:HTMLCanvasElement, x:number, y:number, escala:number}}
   *          x, y y escala sirven para regresar las cajas del OCR a la imagen base.
   */
  function recortar(origen, zona, anchoMinimo = 1600) {
    const x = Math.round(origen.width * zona.x), y = Math.round(origen.height * zona.y);
    const w = Math.round(origen.width * zona.w), h = Math.round(origen.height * zona.h);
    const escala = Math.max(1, Math.min(3, anchoMinimo / w));
    const c = lienzo(w * escala, h * escala);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(origen, x, y, w, h, 0, 0, c.width, c.height);
    return { canvas: c, x, y, escala };
  }

  /**
   * Imagen base para leer: lado mayor ≤ ladoMaximo, horizontal y con contraste estirado.
   * @returns {{canvas, escala, girada}} escala = base / original.
   */
  function preparar(img, ladoMaximo) {
    const girada = img.height > img.width * 1.15; // la credencial es horizontal
    const { canvas, escala } = aLienzo(img, ladoMaximo, girada);
    estirarContraste(canvas);
    return { canvas, escala, girada };
  }

  /** Resolución, nitidez (varianza del laplaciano), brillo, contraste y proporción de reflejos. */
  function medirCalidad(img) {
    const { canvas } = aLienzo(img, 640);
    const { width: w, height: h } = canvas;
    const g = grises(canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data);
    let suma = 0, suma2 = 0, quemados = 0;
    for (const v of g) { suma += v; suma2 += v * v; if (v >= 250) quemados++; }
    const media = suma / g.length;
    let lapSum = 0, lapSum2 = 0, n = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const lap = g[i - w] + g[i + w] + g[i - 1] + g[i + 1] - 4 * g[i];
        lapSum += lap; lapSum2 += lap * lap; n++;
      }
    }
    const lapMedia = lapSum / n;
    return {
      ancho: img.width, alto: img.height,
      ladoMayor: Math.max(img.width, img.height),
      brillo: Math.round(media),
      contraste: Math.round(Math.sqrt(Math.max(0, suma2 / g.length - media * media))),
      nitidez: Math.round(lapSum2 / n - lapMedia * lapMedia),
      reflejo: quemados / g.length
    };
  }

  /** dHash de 64 bits en hexadecimal. */
  function huella(img) {
    const c = lienzo(9, 8);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 9, 8);
    const g = grises(ctx.getImageData(0, 0, 9, 8).data);
    let bits = "";
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += g[y * 9 + x] > g[y * 9 + x + 1] ? "1" : "0";
    let hex = "";
    for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
  }

  function distanciaHuellas(a, b) {
    if (!a || !b || a.length !== b.length) return 64;
    let d = 0;
    for (let i = 0; i < a.length; i++) {
      let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
      while (x) { d += x & 1; x >>= 1; }
    }
    return d;
  }

  const EDITORES = /photoshop|lightroom|gimp|canva|picsart|snapseed|pixelmator|affinity|paint\.net|photopea|fotor|befunky|facetune|remini|meitu|inshot|polarr|vsco|illustrator|corel/i;

  /** Lee la etiqueta Software del EXIF de un JPEG (solo los primeros 128 KB). */
  async function leerExif(archivo) {
    try {
      if (!archivo || !/jpe?g/i.test(archivo.type || archivo.name || "")) return null;
      const v = new DataView(await archivo.slice(0, 131072).arrayBuffer());
      if (v.getUint16(0) !== 0xffd8) return null;
      let p = 2;
      while (p + 4 < v.byteLength) {
        const marca = v.getUint16(p), largo = v.getUint16(p + 2);
        if (marca === 0xffe1 && v.getUint32(p + 4) === 0x45786966) { // "Exif"
          const t = p + 10, le = v.getUint16(t) === 0x4949;
          const u16 = o => v.getUint16(o, le), u32 = o => v.getUint32(o, le);
          const ifd = t + u32(t + 4), n = u16(ifd);
          for (let i = 0; i < n; i++) {
            const e = ifd + 2 + i * 12;
            if (u16(e) !== 0x0131) continue;
            const cuenta = u32(e + 4), off = cuenta > 4 ? t + u32(e + 8) : e + 8;
            let s = "";
            for (let k = 0; k < cuenta - 1 && off + k < v.byteLength; k++) s += String.fromCharCode(v.getUint8(off + k));
            s = s.trim();
            return { software: s, editor: EDITORES.test(s) ? s : null };
          }
          return { software: null, editor: null };
        }
        if ((marca & 0xff00) !== 0xff00) break;
        p += 2 + largo;
      }
    } catch (_) { /* archivo raro: no se reporta nada */ }
    return null;
  }

  /**
   * SHA-256 en hexadecimal (para guardar solo huellas, nunca el dato).
   * Devuelve null donde el navegador no lo ofrece (páginas http que no son localhost).
   */
  async function sha256(texto) {
    if (!(window.crypto && crypto.subtle)) return null;
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
    return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
  }

  (window.INE = window.INE || {}).imagen = Object.freeze({
    aLienzo, preparar, binarizar, recortar, estirarContraste,
    medirCalidad, huella, distanciaHuellas, leerExif, sha256
  });
})();
