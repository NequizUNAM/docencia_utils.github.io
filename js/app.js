/* =========================================================================
   ARMAZÓN DEL PORTAL · js/app.js
   -------------------------------------------------------------------------
   Carga el menú (partials/header.html) y el pie (partials/footer.html) y
   marca en el menú la página actual.
   ========================================================================= */
(() => {
  /** Inserta un fragmento HTML del propio sitio dentro de un contenedor. */
  async function cargarFragmento(selector, url) {
    const destino = document.querySelector(selector);
    if (!destino) return;
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      destino.innerHTML = await resp.text();
    } catch (err) {
      console.error("Error cargando fragmento:", url, err);
    }
  }

  /** Resalta el enlace de la página actual y el grupo del menú que lo contiene. */
  function marcarPaginaActual() {
    const actual = location.pathname.endsWith("/") ? `${location.pathname}index.html` : location.pathname;
    document.querySelectorAll("#offcanvasNavbar a[href]").forEach(a => {
      if (a.getAttribute("href") === "#" || a.pathname !== actual) return;
      a.classList.add("active");
      a.setAttribute("aria-current", "page");
      a.closest(".dropdown")?.querySelector(".dropdown-toggle").classList.add("active");
    });
  }

  cargarFragmento("#header-container", "partials/header.html").then(marcarPaginaActual);
  cargarFragmento("#footer-container", "partials/footer.html");
})();
