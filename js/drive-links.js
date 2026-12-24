(() => {
  const scriptUrl = document.currentScript && document.currentScript.src;
  if (!scriptUrl) throw new Error("No se pudo determinar la ubicación de drive-links.js");

  const elements = Array.from(document.querySelectorAll("[data-drive-link], [data-drive-preview]"));
  elements.forEach(el => {
    el.setAttribute("aria-disabled", "true");
    el.title = "Cargando enlace de Google Drive…";
  });

  const configUrl = new URL("../config/drive-links.json", scriptUrl);
  fetch(configUrl)
    .then(response => {
      if (!response.ok) throw new Error(`No se pudo cargar ${configUrl} (${response.status})`);
      return response.json();
    })
    .then(config => {
      if (!config || !config.links) throw new Error("La configuración de enlaces no contiene links");

      const resolved = elements.map(el => {
        const preview = el.hasAttribute("data-drive-preview");
        const key = el.dataset.driveLink || el.dataset.drivePreview;
        const entry = config.links[key];
        const value = entry && (preview ? entry.previewUrl : entry.url);
        if (!value) throw new Error(`Falta la URL ${preview ? "de vista previa" : ""} para "${key}"`);

        const url = new URL(value);
        if (url.protocol !== "https:" || !["drive.google.com", "docs.google.com"].includes(url.hostname)) {
          throw new Error(`La URL configurada para "${key}" no es un enlace HTTPS de Google Drive`);
        }
        return { el, preview, url: url.href };
      });

      resolved.forEach(({ el, preview, url }) => {
        if (preview) el.src = url;
        else el.href = url;
        el.setAttribute("aria-disabled", "false");
        el.removeAttribute("title");
      });
    })
    .catch(error => {
      elements.forEach(el => {
        if (el.tagName === "IFRAME") el.removeAttribute("src");
        else el.removeAttribute("href");
        el.setAttribute("aria-disabled", "true");
        el.title = "No se pudo cargar la configuración de enlaces. Recarga la página.";
      });
      console.error("Error cargando los enlaces de Google Drive:", error);
    });
})();
