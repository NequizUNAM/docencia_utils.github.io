/* Portada: dibuja las tarjetas definidas en datos/catalogos.js. */
document.getElementById("cards-container").innerHTML =
  `<div class="row row-cols-1 row-cols-md-3 g-4">${$.render.cardTpl(window.CATALOGOS.portada)}</div>`;
