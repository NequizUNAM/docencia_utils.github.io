/* =========================================================================
   UTILIDADES COMPARTIDAS · js/comun.js      (window.Comun)
   -------------------------------------------------------------------------
   Texto seguro, imágenes, librerías a pedido y tareas en paralelo.
   No usa jQuery ni conoce las páginas.
   ========================================================================= */
window.Comun = (() => {
  const CFG = window.APP_CONFIG;

  /** Convierte texto en HTML seguro. Úsalo con todo dato que venga de fuera. */
  function escapeHtml(valor) {
    return String(valor ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /** Devuelve la URL si es http(s); si no, "". Evita enlaces javascript:. */
  function urlSegura(valor) {
    if (!valor) return "";
    try {
      const url = new URL(valor, window.location.href);
      return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch (_) {
      return "";
    }
  }

  const esperar = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- Librerías a pedido ---------- */

  const cargas = new Map(); // url → Promise, para no pedir dos veces lo mismo

  /** Carga un script la primera vez que se necesita. Si falla, se puede reintentar. */
  function cargarScript(url) {
    if (!cargas.has(url)) {
      cargas.set(url, new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = url;
        s.onload = () => resolve();
        s.onerror = () => {
          cargas.delete(url);
          s.remove();
          reject(new Error(`No se pudo cargar ${new URL(url).pathname.split("/").pop()}. Revisa tu conexión.`));
        };
        document.head.appendChild(s);
      }));
    }
    return cargas.get(url);
  }

  /** DataTables (~30 KB) solo se descarga al abrir una tabla que la usa. */
  async function cargarDataTables() {
    const lib = CFG.librerias;
    if (!document.querySelector(`link[href="${lib.dataTablesCss}"]`)) {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = lib.dataTablesCss;
      document.head.appendChild(css);
    }
    await cargarScript(lib.dataTables);
    await cargarScript(lib.dataTablesBootstrap); // depende de la anterior
  }

  /* ---------- Imágenes ---------- */

  /** Contenido de un archivo en base64, sin el prefijo "data:…". */
  function blobABase64(blob) {
    return new Promise((resolve, reject) => {
      const lector = new FileReader();
      lector.onload = () => resolve(lector.result.split(",")[1]);
      lector.onerror = () => reject(lector.error);
      lector.readAsDataURL(blob);
    });
  }

  /**
   * Abre una imagen elegida por la persona. Usa una URL temporal en vez de
   * base64: ocupa mucha menos memoria con fotos de celular.
   * @returns {Promise<HTMLImageElement>}
   */
  function abrirImagen(archivo) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(archivo);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("El archivo no es una imagen que el navegador pueda abrir."));
      };
      img.src = url;
    });
  }

  /** Dibuja la imagen en un canvas cuyo lado mayor no pasa de ladoMaximo. */
  function aCanvas(img, ladoMaximo, opciones) {
    const escala = Math.min(1, ladoMaximo / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * escala));
    canvas.height = Math.max(1, Math.round(img.height * escala));
    const ctx = canvas.getContext("2d", opciones);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function cambiarExtension(nombre, extension) {
    const punto = nombre.lastIndexOf(".");
    return `${punto === -1 ? nombre : nombre.slice(0, punto)}.${extension}`;
  }

  /**
   * Reduce una imagen grande antes de subirla. Devuelve la original si ya es
   * ligera, si es SVG o GIF, si no mejora o si algo falla.
   * PNG se queda en PNG (conserva transparencia); lo demás sale en JPEG.
   */
  async function comprimirSiNecesario(archivo) {
    const { ladoMaximo, pesoMinimo, calidadJpeg } = CFG.imagenes;
    const tipo = archivo.type || "";
    if (tipo === "image/svg+xml" || tipo === "image/gif") return archivo;

    try {
      const bitmap = await createImageBitmap(archivo);
      if (Math.max(bitmap.width, bitmap.height) <= ladoMaximo && archivo.size <= pesoMinimo) {
        bitmap.close();
        return archivo;
      }
      const canvas = aCanvas(bitmap, ladoMaximo);
      bitmap.close();

      const salida = tipo === "image/png" ? "image/png" : "image/jpeg";
      const blob = await new Promise(r => canvas.toBlob(r, salida, calidadJpeg));
      if (!blob || blob.size >= archivo.size) return archivo;
      return new File([blob], cambiarExtension(archivo.name, salida === "image/png" ? "png" : "jpg"), { type: salida });
    } catch (err) {
      console.warn("No se pudo comprimir; se usa la imagen original:", err);
      return archivo;
    }
  }

  /* ---------- Paralelo ---------- */

  /** Procesa una lista con un máximo de tareas a la vez. */
  async function enParalelo(items, maximo, procesar) {
    let cursor = 0;
    const trabajador = async () => {
      while (cursor < items.length) {
        const i = cursor++;
        await procesar(items[i], i);
      }
    };
    await Promise.all(Array.from({ length: Math.min(maximo, items.length) }, trabajador));
  }

  return Object.freeze({
    escapeHtml, urlSegura, esperar, cargarScript, cargarDataTables,
    blobABase64, abrirImagen, aCanvas, comprimirSiNecesario, enParalelo
  });
})();
