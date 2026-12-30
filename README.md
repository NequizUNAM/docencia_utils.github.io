# Docencia Utilities

Portal estático de herramientas docentes. Se publica desde la raíz del
repositorio; las páginas utilizan HTML/JavaScript y algunos servicios externos
(CDN, Google Apps Script y Google Drive).

## Páginas principales

| Página | Función |
|---|---|
| `index.html` | Portada y accesos al portal |
| `pagina1-formulario.html` | Genera reportes de evaluación y guarda un histórico local |
| `pagina2-convertidor-drive.html` | Convierte fotos/INE, da una revisión de apoyo de la INE con OCR y permite subirlas a Drive |
| `pagina2-convertidor-drive2.0.html` | Misma página con el panel de revisión arriba del botón de subir |
| `pagina3-pdf.html` | Consulta y descarga el PDF de capacitación |
| `pagina4-itinerario.html` | Muestra el itinerario 2026 y su imagen |
| `pagina5-iframe.html` | Muestra el mapa del plantel |
| `pagina6-asistencias.html` | Registra asistencia, incidencias y fotografías |
| `pagina7-Mosaicos.html` | Organiza y sube imágenes en grupos de captura |
| `contador_cuentas.html` | Extrae y cuenta números de un texto |
| `revisiones_comite.html` | Revisa cuadernillos PDF y genera observaciones |
| `control-facturas/` | Control de facturas y complementos; ver su README |
| `lista_jeraquizada/comunes-cataloga.html` | Herramienta de catálogo/consulta de trayectoria académica |

`respaldo/` conserva versiones anteriores y materiales complementarios; no es
la navegación principal. `respaldo/rutas.html` contiene enlaces de ejemplo
(`ejemplo1` a `ejemplo10`), no destinos reales.

### Páginas conservadas en `respaldo/`

| Página | Función |
|---|---|
| `index.html` | Galería de recursos y calendario |
| `evaluacion.html` | Versión anterior del generador de reportes |
| `convertidor.html` | Versión anterior del convertidor INE/fotos |
| `archivo_bat.html` | Organiza archivos ZIP por práctica/semana |
| `buscador_palabras.html` | Extrae números asociados a “Participación” |
| `manual.html` | Manual PDF de asesores en Drive |
| `rutas.html` | Accesos de ejemplo a carpetas de Drive |
| `semana1.html`, `semana2.html` | Guías de actividades de curso |
| `test.html` | Página de prueba de guía y contenidos |

## Organización del código

| Archivo | Qué contiene |
|---|---|
| `config/config.js` | Direcciones de Apps Script, enlaces y carpetas de Drive, tiempos y límites |
| `config/credenciales.ejemplo.js` | Plantilla de credenciales; la copia real no se sube |
| `datos/catalogos.js` | Cursos, turnos, sesiones, grupos, portada e itinerario |
| `js/comun.js` | Texto seguro, imágenes, librerías a pedido, tareas en paralelo |
| `js/api.js` | Todas las consultas y subidas a Apps Script |
| `js/app.js` | Menú y pie de página |
| `js/drive-links.js` | Pone los enlaces de Drive en la página |
| `js/paginas/` | La lógica de cada página, un archivo por página |
| `js/ine/` | Lectura y revisión de la INE: ver «Revisión de apoyo de la INE» abajo |
| `control-facturas/config.js` | Ajustes de Control de Facturas |

Para cambiar un enlace, una carpeta o el servicio, edita solo `config/config.js`. Para agregar un curso,
`datos/catalogos.js`. **Nunca escribas contraseñas en esos archivos: son públicos.**

## Trabajar en local

Para desarrollar localmente, sirve el repositorio desde un servidor HTTP; las
páginas no funcionan correctamente con `file://`. Con XAMPP encendido:
`http://localhost/docencia_utils.github.io/`.

## Observaciones de mantenimiento

- Los convertidores `pagina2-convertidor-drive*.html` comparten todo el código y
  el mismo panel de revisión; solo cambia dónde queda el panel. Conviene decidir
  cuál será la versión oficial.
- Las páginas de `respaldo/` enlazaban semanas 3 y 4, pero esos archivos no
  existen; se quitaron esos accesos muertos. Si se recuperan los materiales,
  pueden volver a agregarse.
- `pagina7-Mosaicos.html` envía imágenes en lotes codificados en Base64 porque
  ese es el protocolo actual de Apps Script. Reducir aún más la memoria o el
  tráfico requiere cambiar el servicio receptor y probar su compatibilidad.
- Las fotos de asistencia se conservan en su calidad original. Si se desea
  reducir su tamaño antes de subirlas, hay que acordar la calidad y dimensiones
  máximas para no degradar evidencia documental. Ya está listo para activarse con
  `comprimirIncidencias` en `config/config.js`.
- La herramienta `lista_jeraquizada/comunes-cataloga.html` incluye imágenes
  embebidas y depende de rutas absolutas (`/lib`, `/Comunes/Girar`) que no están
  incluidas aquí; requiere sus dependencias del sitio de origen para funcionar.

## Revisión de apoyo de la INE

Al elegir el frente y el reverso, la página lee la credencial **dentro del
navegador** (Tesseract.js) y muestra un panel de apoyo. No da un veredicto:
marca lo que conviene mirar a ojo y quien revisa decide.

| Archivo | Qué hace |
|---|---|
| `js/ine/reglas.js` | CURP (dígito verificador de RENAPO, fecha, siglo, entidad), clave de elector, código del reverso (dígitos de control ICAO 9303), nombre, fechas y vigencia. Funciones puras |
| `js/ine/auditor.js` | Coteja todo y arma las verificaciones: estructura, frente contra reverso contra CURP, registro del folio, duplicados y calidad |
| `js/ine/lector.js` | OCR por pasadas: general, zona de datos del frente y franja del código del reverso. Cada dato sale con confianza y ubicación |
| `js/ine/imagen.js` | Prepara la foto (horizontal, grises, contraste, blanco y negro), mide calidad, huella perceptual y EXIF |
| `js/ine/historial.js` | Avisa si la misma foto, CURP, clave o número de credencial ya salió en otro folio revisado en ese equipo |
| `js/ine/vista.js` | Dibuja el panel: caras con recuadros de color, tabla con confianza y lista de verificaciones |
| `js/paginas/ine-ocr.js` | Une las piezas para el convertidor |

Colores: verde concuerda, ámbar revisar a ojo, rojo no concuerda, gris no se leyó.
Si un dato se leyó con poca confianza, una diferencia se marca en ámbar y no en rojo,
porque puede ser error de lectura.

Privacidad:
- Las imágenes y los datos leídos no salen del navegador ni se escriben en consola.
- El historial de duplicados guarda en `localStorage` solo huellas: 64 bits por foto
  y SHA-256 con sal propia del equipo para CURP, clave y número de credencial. Se
  borra a los 120 días o con «Borrar historial de este equipo».
- Tesseract.js y el idioma español se descargan de jsDelivr la primera vez que se
  elige una imagen de INE, no al abrir la página.

Para ajustar la lectura: las zonas y pasadas están en `PASADAS` de `lector.js`;
los umbrales de calidad y de confianza, en `auditor.js`.

Si el servicio de Apps Script agrega `curp`, `fechaNacimiento` o `sexo` a la
respuesta de `getFolioInfo`, el panel los coteja solo. Mientras, quien revisa
puede escribir la CURP capturada en el campo del panel.

Pruebas (datos ficticios, sin dependencias): `node pruebas/ine/reglas.test.js`

## Subidas simultáneas

Ver `docs/apps-script/subidas-simultaneas.md`: qué hace ya la página y qué
conviene agregar al Apps Script para que dos personas no se encimen.
