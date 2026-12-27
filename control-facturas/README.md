# Control de Facturas: configurar Google Drive

La app puede guardar los datos y documentos en Google Drive, o funcionar sólo
en el navegador. La conexión usa OAuth de Google desde el navegador; **no**
requiere una cuenta de servicio ni un secreto de cliente.

## 1. Configura Google Cloud

1. En [Google Cloud Console](https://console.cloud.google.com/), crea o elige
   un proyecto.
2. En **APIs y servicios → Biblioteca**, habilita **Google Drive API**.
3. En **Google Auth Platform** (o **Pantalla de consentimiento OAuth**),
   configura la marca y el público. Para probar con la app en estado **Testing**,
   agrega en **Test users** cada cuenta de Google que vaya a iniciar sesión.
   Las cuentas que no estén en esa lista no podrán usar la app mientras siga
   en pruebas. Para dar acceso a más personas, revisa los requisitos de
   publicación y verificación de Google para los permisos de Drive solicitados.
4. En **Clientes → Crear cliente → Aplicación web**, agrega los orígenes
   autorizados de JavaScript:

   - Sitio publicado en este repositorio: `https://nequizunam.github.io`
   - Servidor local sugerido: `http://localhost:8000`

   Si publicas en otro dominio o usas un puerto distinto, agrega también ese
   origen exacto. Un origen lleva protocolo, dominio y, si aplica, puerto; no
   lleva la ruta `/control-facturas/`.
5. Crea el cliente y copia su **ID de cliente**. No copies ni publiques un
   secreto de cliente; esta app no lo usa.

## 2. Pega el ID en la app

Abre `config.js` y reemplaza el valor de `GOOGLE_CLIENT_ID` con el ID creado en Google Cloud:

```js
GOOGLE_CLIENT_ID: 'TU-ID-DE-CLIENTE.apps.googleusercontent.com',
```

`DRIVE_ROOT_FOLDER` define el nombre de la carpeta que la app creará en el
Drive de la persona propietaria; por defecto es `Control Facturas`. Si cambias
ese nombre, usa el mismo en todas las instalaciones que deban encontrar la
carpeta compartida.

Publica juntos `index.html`, `config.js`, `app.js` y `templates.html` en HTTPS. Para probar
localmente, desde esta carpeta ejecuta `python -m http.server 8000` y abre
`http://localhost:8000`. No abras `index.html` con doble clic: la app necesita
cargar `templates.html` desde un servidor.

## 3. Conecta tu Drive

1. Abre la app y desbloquéala.
2. Elige **Google Drive** como almacenamiento y presiona **Conectar con Google**.
3. Inicia sesión con la cuenta propietaria y acepta el permiso solicitado.
   La app creará la carpeta raíz configurada y guardará allí su base de datos,
   carpetas y documentos.

El permiso de propietario es `drive.file`: permite a la app trabajar con los
archivos que crea o que el usuario abre con ella, no explorar todo el Drive.
Si se deja `GOOGLE_CLIENT_ID` vacío, la app sólo guarda datos en ese navegador.

## Cancelar y sustituir un complemento

En el formulario de una factura con complemento, usa **Cancelar complemento** y
selecciona el PDF de cancelación. La app conserva cada PDF de cancelación en los
documentos de la factura y permite subir el nuevo PDF y XML del complemento,
incluso en el mismo guardado. Los PDF de cancelación quedan listados en el
formulario para volver a abrirlos.

## Compartir en modo de sólo lectura

Para que otra persona vea el panel, comparte la carpeta raíz desde la opción
**Compartir solo lectura** de la app, con el correo exacto de su cuenta Google.
La persona debe estar autorizada como usuaria de prueba en Google Cloud mientras
la aplicación esté en modo de pruebas. Luego entra con la contraseña de sólo
lectura de la app y autoriza el permiso de lectura de Drive. La app buscará la
carpeta compartida y no permitirá editar desde su interfaz.

La contraseña de la app no protege los archivos: `config.js` se descarga
públicamente y solo guarda su código SHA-256. La contraseña de solo lectura la
entregas tú por otro medio; la app ya no la muestra ni la escribe en el mensaje.
La autorización real para ver los archivos depende de la cuenta Google y de los
permisos con los que se compartió la carpeta. Comparte sólo con personas
autorizadas y no guardes contraseñas, secretos ni credenciales privadas en los
archivos publicados.
