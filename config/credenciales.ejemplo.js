/* =========================================================================
   CREDENCIALES · PLANTILLA
   -------------------------------------------------------------------------
   1. Copia este archivo como config/credenciales.js (está en .gitignore).
   2. Escribe ahí tus valores. No los pongas en este archivo.

   Solo se carga cuando abres el portal en local (localhost): el sitio
   publicado no puede guardar secretos, porque todo lo que recibe el
   navegador lo puede leer cualquiera.

   claveAppsScript: se manda como "clave" en cada petición a Apps Script.
   Hoy el servicio no la revisa; sirve cuando se active la validación
   propuesta en README-AUDITORIA.md (sección 5).
   ========================================================================= */
window.APP_CREDENCIALES = {
  claveAppsScript: ""
};
