# Subidas simultáneas de INE y foto

Varias personas pueden usar el convertidor al mismo tiempo. Este documento dice
qué cuida ya la página y qué conviene agregar al Apps Script de `registro`
(el que atiende `uploadImage` y `updateBitacora`). El código del Apps Script no
está en este repositorio: los fragmentos de abajo son para pegarlos en el tuyo,
adaptando los nombres de tus funciones.

## Lo que ya hace la página

- Cada subida lleva un `requestId` único (`crypto.randomUUID`).
- La imagen se congela antes de enviarla; si alguien cambia la foto a medio
  envío, se sube la que estaba al pulsar el botón.
- `uploadImage` **no se reintenta solo**: si se corta la conexión, el aviso pide
  revisar Drive antes de volver a subir, para no duplicar.
- La hoja se actualiza solo después de que Drive confirmó el archivo, y esa
  actualización sí se reintenta porque deja el mismo resultado.
- **Nuevo:** justo antes de subir, la página vuelve a consultar el folio (sin
  memoria). Si otra persona ya subió la INE o la foto de ese folio, pregunta
  antes de subir otra vez.

## Lo que conviene agregar al Apps Script

### 1. Candado alrededor de lo que escribe en lugares compartidos

Dos peticiones a la vez pueden leer la misma fila y pisarse. `LockService`
hace que esperen su turno solo en la parte que escribe.

```javascript
function conCandado_(tarea) {
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(30000)) {
    return { status: "error", message: "El servicio está ocupado; intenta de nuevo en unos segundos." };
  }
  try {
    return tarea();
  } finally {
    candado.releaseLock();
  }
}

// En doPost, por ejemplo:
// case "uploadImage":    return responder_(conCandado_(() => subirImagen_(datos)));
// case "updateBitacora": return responder_(conCandado_(() => actualizarBitacora_(datos)));
```

### 2. No repetir una subida que ya llegó (mismo `requestId`)

Si el navegador reenvía la misma petición, se devuelve el resultado guardado en
lugar de crear otro archivo.

```javascript
function unaSolaVez_(requestId, tarea) {
  if (!requestId) return tarea();
  const cache = CacheService.getScriptCache();
  const llave = "req:" + requestId;
  const previo = cache.get(llave);
  if (previo) return JSON.parse(previo);
  const resultado = tarea();
  if (resultado && resultado.status === "success") {
    cache.put(llave, JSON.stringify(resultado), 6 * 60 * 60); // 6 horas
  }
  return resultado;
}

// case "uploadImage":
//   return responder_(conCandado_(() => unaSolaVez_(datos.requestId, () => subirImagen_(datos))));
```

### 3. Un solo archivo por folio y tipo

El nombre ya es fijo (`FOLIO-ine.jpg`, `FOLIO-foto.jpg`). Dentro del candado,
antes de crear el archivo, conviene mandar a la papelera el anterior con el mismo
nombre para que no queden dos copias:

```javascript
const carpeta = DriveApp.getFolderById(ID_CARPETA);
const previos = carpeta.getFilesByName(datos.fileName);
while (previos.hasNext()) previos.next().setTrashed(true);
const archivo = carpeta.createFile(blob.setName(datos.fileName));
```

Si prefieres conservar las versiones anteriores, cambia la papelera por un
nombre con hora (`FOLIO-ine-20261230-1042.jpg`) y deja solo el último enlazado
en la hoja.

### 4. Confirmar que llegó

Responde con el `fileId` y la `fileUrl` del archivo creado (ya lo hace con
`fileUrl`) y, en `updateBitacora`, devuelve `status: "success"` solo después de
escribir la celda. La página ya muestra «el archivo sí quedó en Drive; la hoja
no se actualizó» cuando la segunda parte falla.

## Para aplicarlo

1. Abre el proyecto de Apps Script de `registro`.
2. Agrega `conCandado_` y `unaSolaVez_` y envuelve `uploadImage` y `updateBitacora`.
3. Implementar → Administrar implementaciones → editar → **Nueva versión**, para
   que la URL de `/exec` siga siendo la misma.
