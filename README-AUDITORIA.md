# Auditoría de Docencia Utilities

**26 de diciembre de 2026** · rama `refactor/auditoria-carga`, sin unir a `main` hasta que Nekiz la revise.

Se revisaron las páginas principales, `control-facturas/`, `lista_jeraquizada/`, `respaldo/` y el historial de Git.
El código de Google Apps Script (`Code.gs`) no está en este repositorio: lo que depende de él se marca **servidor**.

## 1. Lo más importante

| # | Hallazgo | Estado |
|---|---|---|
| 1 | **Datos personales accesibles sin contraseña.** La página publicada consulta nombres, correos, RFC y la bitácora sin mandar ninguna clave. Quien conozca la dirección del servicio, que es pública, podría pedirlos igual. | **Pendiente, servidor** (sección 5) |
| 2 | **La hoja y las carpetas de Drive abren sin iniciar sesión.** Las 4 direcciones configuradas respondieron 200 sin cuenta. No se abrió su contenido. | **Pendiente, Nekiz** |
| 3 | **Contraseñas de Control de Facturas a la vista** en el código: la de lectura en texto, y la principal como «sugerida», que era la vigente. | Quitadas del código; **siguen en el historial: hay que cambiarlas** |
| 4 | **El OCR de la INE nunca arrancaba** desde el 23 de diciembre: revisaba si la biblioteca estaba cargada antes de cargarla. | Corregido |
| 5 | **Mosaicos duplicaba imágenes** si Drive guardaba el lote pero la respuesta tardaba más de 25 s o se perdía. | Corregido |
| 6 | **Los botones de Asistencias no respondían** hasta que terminaba la consulta de grupos. | Corregido |

## 2. Tiempos medidos

**Apps Script es lo lento, no la página.** Cada consulta tardó de 1.4 a 3.4 s (4 mediciones de `listGrupos` y `listFechas`).

| Qué | Antes | Ahora |
|---|---|---|
| Botones de Asistencias listos | al responder «grupos» (1.4 a 3.4 s más) | al abrir la página |
| Repetir el mismo filtro de fechas (5 min) | otra consulta | inmediato |
| Volver al mismo folio (1 min) | otra consulta | inmediato |
| Imagen del Itinerario | 571 KB (PNG) | 55 KB (WebP) |
| Asistencias, descarga inicial | 287 KB | 271 KB |
| Convertidor INE, descarga inicial | 338 KB | 311 KB |
| Mosaicos, descarga inicial | 266 KB | 240 KB |

La primera apertura casi no cambió: alrededor de 1.1 s antes y ahora, con red simulada de 1.6 Mbps y 150 ms.
La ganancia está en las consultas, las subidas y el uso repetido.

## 3. Qué se cambió

**Configuración y datos**

- `config/config.js`: direcciones de Apps Script, enlaces y carpetas de Drive, tiempos de espera y límites de imagen. Sustituye a `config/drive-links.json`.
- `config/credenciales.ejemplo.js`: plantilla. La copia real, `config/credenciales.js`, está en `.gitignore` y solo se lee en localhost.
- `datos/catalogos.js`: cursos, turnos, sesiones, grupos, portada e itinerario. Antes la lista de cursos estaba repetida y no coincidía: faltaba `SMECA` en Asistencias.
- `control-facturas/config.js`: ajustes de esa app, separados de `app.js`.

**Carga y envío (`js/api.js`)**

- Todas las peticiones pasan por un solo archivo, con tiempo límite.
- Las consultas se reintentan. Las subidas no, porque repetirlas puede duplicar archivos; se avisa que se revise Drive primero.
- En el navegador solo se guardan fechas y grupos. Nunca nombres, RFC, correos ni imágenes.

**INE y selfie**

- Las dos versiones de la página comparten el mismo código (antes, unas 2,000 líneas repetidas).
- El OCR se prepara al elegir la primera cara y lee una copia reducida. Lo que se sube no cambió: INE 1300×400, selfie 265×320, JPEG al 90 %.
- La vigencia «2024 - 2034» se leía como vencida en 2024; ahora cuenta el último año. También se reconoce la fecha de nacimiento cuando el OCR pierde las diagonales.
- Si se cambia el folio, ya no puede aparecer el nombre del folio anterior.

**Asistencias**

- Si llega tarde la respuesta de una búsqueda anterior, se ignora.
- El histórico pide miniaturas a Drive en vez de la foto completa; si no hay, usa la original.
- La biblioteca de tablas se descarga al abrir el histórico, no al entrar.

**Mosaicos**

- Antes de repetir un lote pregunta qué archivos ya están y solo manda los que faltan.
- Espera hasta 120 s por lote (antes 25 s).

**Seguridad**

- `pagina3-pdf.html?pdf=` aceptaba cualquier dirección, incluso código; ahora solo PDF del mismo sitio.
- El historial del formulario mostraba el texto sin protegerlo, y un nombre con apóstrofo rompía el botón de copiar.
- `.gitignore` bloquea credenciales, archivos `*-ine.jpg` y `*-foto.jpg`, Excel y CSV.
- No se encontraron fotos de INE ni de alumnos en los archivos ni en el historial.

**Limpieza:** se borró `images/…Zone.Identifier` (marca de descarga de Windows, sin contenido útil).

## 4. Cursos

Son 17 claves. La última letra es el nivel: **B** básico, **I** intermedio, **A** avanzado.

| Curso | Básico | Intermedio | Avanzado |
|---|---|---|---|
| ADO | ADOB | ADOI | |
| HTICIP | HTICIPB | HTICIPI | |
| MBCIW | MBCIWB | MBCIWI | |
| ME | MEB | MEI | |
| MW | MWB | MWI | |
| PMIWE | PMIWEB | PMIWEI | |
| SMEC | | SMECI | SMECA |
| TCN | TCNB | TCNI | |
| CBT (sin nivel en la clave) | | | |

**Los nombres completos no están en el proyecto**, tampoco en el PDF de la convocatoria. Cuando se confirmen, van en
`nombre`, dentro de `datos/catalogos.js`, y aparecen solos en las páginas.

## 5. Propuestas para Apps Script (servidor)

En orden de importancia:

1. **Pedir acceso.** Lo más seguro es publicar el servicio solo para cuentas autorizadas de Google. Una clave compartida
   (`clave`, que `js/api.js` ya puede mandar en local) ayuda, pero no sirve en la página pública: cualquiera la leería.
2. **Subir y anotar en una sola petición.** Hoy cada INE hace dos: `uploadImage` y `updateBitacora`. Juntarlas ahorraría
   una vuelta completa, de 1.4 s o más, y evitaría archivos subidos sin anotar.
3. **Rechazar repetidos** con el `requestId` que la página ya manda. Así se podría reintentar sin duplicar.
4. **Guardar en caché** (`CacheService`) los grupos y las fechas.
5. **Guardar `Code.gs` en un repositorio**, sin claves.

## 6. Decisiones de Nekiz

1. **Foto de incidencias.** Se sigue subiendo la original, como estaba acordado. Con `comprimirIncidencias: true` en
   `config/config.js` se reduce a 1920 px y JPEG al 82 %: es la mejora de subida más grande que falta en esta página.
2. **Contraseñas de Control de Facturas.** Cambiar las dos. La app ya no muestra la de lectura: se entrega por otro medio.
3. **Permisos de Drive.** Limitar la hoja y las carpetas a las cuentas que las usan.
4. **Convertidor.** Decidir cuál de las dos versiones se queda.

## 7. Revisado sin cambios de fondo

- `control-facturas/`: guarda la base completa en cada cambio y crea las carpetas una por una; sirve para el volumen de una persona.
- `revisiones_comite.html` y `contador_cuentas.html`: trabajan en el navegador, sin envíos. El primero trae sus catálogos dentro (267 KB).
- `docs/Capacitacion_2026_v1.pdf`: 3.3 MB; convendría exportarlo más ligero desde el original.
- `respaldo/` y `lista_jeraquizada/`: archivo histórico. No se modificó su código, salvo el enlace de `manual.html`.

**Límite conocido de Mosaicos:** si dos personas suben a la vez el mismo curso, grupo y turno, pueden recibir el mismo número
de captura. Si además se corta la red, una imagen podría darse por subida sin estarlo. Se resuelve numerando en el servidor.

## 8. Cómo se probó

En Chromium, con Apps Script y Drive **simulados** y datos inventados: 13 páginas abiertas sin errores; búsqueda, casillas,
incidencia, histórico, INE, selfie, OCR, bitácora y Mosaicos con una respuesta perdida a propósito. Las mismas pruebas en la
versión anterior confirmaron las fallas 4 y 5. El OCR se probó con una credencial inventada, no con una real. **Falta probar una subida real a Drive**, que debe hacer Nekiz.
