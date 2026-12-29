/* =========================================================================
   ENLACES DE DRIVE · js/drive-links.js
   -------------------------------------------------------------------------
   Pone en la página los enlaces definidos en config/config.js (drive).
   Antes los pedía a un JSON aparte; ahora ya vienen cargados y el botón
   funciona de inmediato.
   ========================================================================= */
(() => {
  const PERMITIDOS = ["drive.google.com", "docs.google.com"];

  document.querySelectorAll("[data-drive-link], [data-drive-preview]").forEach(el => {
    const esVista = el.hasAttribute("data-drive-preview");
    const nombre = el.dataset.driveLink || el.dataset.drivePreview;
    const entrada = window.APP_CONFIG.drive[nombre];
    const valor = entrada && (esVista ? entrada.previewUrl : entrada.url);

    try {
      const url = new URL(valor);
      if (url.protocol !== "https:" || !PERMITIDOS.includes(url.hostname)) throw new Error("dirección no permitida");
      el[esVista ? "src" : "href"] = url.href;
    } catch (err) {
      el.setAttribute("aria-disabled", "true");
      el.title = "Enlace no disponible. Revisa config/config.js.";
      console.error(`Enlace de Drive "${nombre}":`, err);
    }
  });
})();
