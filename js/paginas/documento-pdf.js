/* Visor de PDF: permite abrir otro documento con ?pdf=docs/archivo.pdf
   Solo acepta PDF de este mismo sitio; antes aceptaba cualquier dirección,
   incluso javascript:, y eso permitía ejecutar código ajeno. */
(() => {
  const pedido = new URLSearchParams(location.search).get("pdf");
  if (!pedido) return; // el HTML ya trae el documento por defecto: no se carga dos veces

  let url;
  try { url = new URL(pedido, location.href); } catch (_) { return; }
  if (url.origin !== location.origin || !["http:", "https:"].includes(url.protocol) || !/\.pdf$/i.test(url.pathname)) {
    console.warn("Se ignoró ?pdf= porque no es un PDF de este sitio.");
    return;
  }
  document.getElementById("pdf-viewer").src = url.href;
  document.getElementById("pdf-download").href = url.href;
})();
