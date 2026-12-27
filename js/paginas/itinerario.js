/* Itinerario: dibuja las actividades definidas en datos/catalogos.js. */
document.getElementById("itinerario-body").innerHTML =
  $.templates("#itinerarioTemplate").render({ actividades: window.CATALOGOS.itinerario });
