/* =========================================================================
   LECTURA AUTOMÁTICA DE LA INE (OCR) · js/paginas/ine-ocr.js
   -------------------------------------------------------------------------
   Lee ambas caras con Tesseract.js dentro del navegador, busca CURP, nombre,
   fecha, sexo y vigencia, y compara los datos entre sí.

   Son controles de consistencia, legibilidad y formato: NO certifican que la
   credencial sea auténtica. Subir la imagen no depende de este resultado.
   Lo leído solo se muestra en pantalla; no se guarda ni se envía.

   Usa de convertidor.js: imagesObj, ocrToken y escapeHtml.
   ========================================================================= */

let ineOcrWorker = null;
let ineOcrWorkerPromise = null;
window.folioNombreActual = "";

/** Descarga Tesseract.js la primera vez que hace falta. */
async function cargarTesseract_() {
  await Comun.cargarScript(window.APP_CONFIG.librerias.tesseract);
  return window.Tesseract;
}

/**
 * Adelanta la descarga del OCR al elegir la primera cara, para que esté listo
 * cuando llegue la segunda. Si falla, el aviso sale al leer.
 */
function prepararOcr() {
  obtenerIneOcrWorker_().catch(() => {});
}

async function obtenerIneOcrWorker_() {
  if (ineOcrWorker) return ineOcrWorker;

  if (!ineOcrWorkerPromise) {
    ineOcrWorkerPromise = cargarTesseract_().then(tesseract => tesseract.createWorker("spa", 1, {
      logger: info => {
        if (!info || !info.status) return;

        const pct = Math.round((Number(info.progress) || 0) * 100);

        $("#ineOcrResultado .ocr-progress-text").text(
          `${info.status}${pct ? ` · ${pct}%` : ""}`
        );

        $("#ineOcrResultado .ocr-progress-bar")
          .css("width", `${Math.max(0, Math.min(100, pct))}%`);
      }
    }));
  }

  try {
    ineOcrWorker = await ineOcrWorkerPromise;
    return ineOcrWorker;
  } catch (error) {
    ineOcrWorkerPromise = null;
    throw error;
  }
}

function normalizarTexto_(texto) {
  return String(texto || "")
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9Ñ\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizarNombre_(texto) {
  return normalizarTexto_(texto)
    .replace(/\b(MEXICO)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function distanciaLevenshtein_(a, b) {
  a = String(a || "");
  b = String(b || "");

  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);

  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;

    for (let j = 1; j <= b.length; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;

      curr[j] = Math.min(
        curr[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + costo
      );
    }

    for (let j = 0; j <= b.length; j++) {
      prev[j] = curr[j];
    }
  }

  return prev[b.length];
}

function similitudTexto_(a, b) {
  a = normalizarNombre_(a);
  b = normalizarNombre_(b);

  if (!a || !b) return 0;
  if (a === b) return 100;

  const corto = a.length <= b.length ? a : b;
  const largo = a.length <= b.length ? b : a;

  // Útil cuando el OCR corta el final de un apellido/nombre.
  if (corto.length >= 8 && largo.includes(corto)) {
    return Math.min(96, Math.round((corto.length / largo.length) * 100));
  }

  const distancia = distanciaLevenshtein_(a, b);
  const base = Math.max(a.length, b.length);
  const similitudCaracteres =
    base ? (1 - distancia / base) * 100 : 0;

  const tokensA = new Set(a.split(/\s+/).filter(t => t.length >= 3));
  const tokensB = new Set(b.split(/\s+/).filter(t => t.length >= 3));

  let comunes = 0;
  tokensA.forEach(token => {
    if (tokensB.has(token)) comunes++;
  });

  const union = new Set([...tokensA, ...tokensB]).size;
  const jaccard = union ? (comunes / union) * 100 : 0;

  return Math.round(
    (similitudCaracteres * 0.45) +
    (jaccard * 0.55)
  );
}

// ============================================================
// INEOcrLib — biblioteca reutilizable de utilidades de OCR/INE.
//
// Agrupa aquí las piezas que antes eran funciones sueltas y que
// conviene poder reutilizar o probar de forma independiente:
// coincidencia aproximada de palabras clave (tolerante a errores
// típicos de OCR) y corrección de confusiones de caracteres
// frecuentes al buscar una CURP.
//
// No participa en la carga/subida de imágenes: solo en la lectura
// y evaluación del texto que arroja Tesseract.
// ============================================================
const INEOcrLib = {
  // Distancia de edición, reutilizando la implementación ya
  // existente en la página.
  distancia(a, b) {
    return distanciaLevenshtein_(a, b);
  },

  /**
   * ¿El texto contiene una palabra/frase igual o muy parecida a
   * "objetivo"? Permite un pequeño margen de error proporcional a
   * la longitud de la frase, para tolerar letras que el OCR
   * confundió (p. ej. "INSTITUTO NACIQNAL ELECTORAL").
   */
  contieneAprox(texto, objetivo, tolerancia = 0.18) {
    const t = normalizarTexto_(texto);
    const obj = normalizarTexto_(objetivo);
    if (!t || !obj) return false;

    if (t.includes(obj)) return true;

    const ventanas = t.split(/\s+/);
    const palabrasObjetivo = obj.split(/\s+/);
    const anchoVentana = palabrasObjetivo.length;

    for (let i = 0; i <= ventanas.length - anchoVentana; i++) {
      const fragmento = ventanas.slice(i, i + anchoVentana).join(" ");
      const maxDist = Math.ceil(obj.length * tolerancia);

      if (this.distancia(fragmento, obj) <= maxDist) {
        return true;
      }
    }

    return false;
  },

  /**
   * Corrige confusiones de OCR muy comunes entre letras y dígitos
   * (O/0, I/1, S/5, B/8, Z/2) y regresa varias VARIANTES del texto
   * de entrada, para intentar encontrar una CURP válida aunque el
   * OCR haya leído mal uno o dos caracteres.
   */
  variantesConfusionOCR(texto) {
    const base = String(texto || "").toUpperCase();
    const mapas = [
      { O: "0", I: "1", S: "5", B: "8", Z: "2" }, // letras -> dígitos
      { "0": "O", "1": "I", "5": "S", "8": "B", "2": "Z" } // dígitos -> letras
    ];

    const variantes = new Set([base]);

    mapas.forEach(mapa => {
      let variante = "";
      for (const ch of base) {
        variante += mapa[ch] || ch;
      }
      variantes.add(variante);
    });

    return Array.from(variantes);
  }
};

function validarCalidadImagen_(img) {
  if (!img || !img.width || !img.height) {
    return {
      ok: false,
      score: 0,
      motivos: ["No se pudo leer la imagen."]
    };
  }

  const ladoMayor = Math.max(img.width, img.height);
  const ladoMenor = Math.min(img.width, img.height);

  let score = 100;
  const motivos = [];

  if (ladoMayor < 1000) {
    score -= 30;
    motivos.push("Resolución baja para OCR.");
  } else if (ladoMayor < 1400) {
    score -= 12;
    motivos.push("Resolución aceptable, pero puede afectar el OCR.");
  }

  if (ladoMenor < 500) {
    score -= 15;
    motivos.push("Poca altura útil.");
  }

  const relacion = ladoMayor / ladoMenor;

  if (relacion > 4.5 || relacion < 1.2) {
    score -= 10;
    motivos.push("Proporción poco habitual.");
  }

  return {
    ok: score >= 55,
    score: Math.max(0, score),
    motivos
  };
}

/** Copia en grises y con más contraste, para la segunda pasada. */
function prepararImagenParaOcr_(img) {
  const canvas = Comun.aCanvas(img, 1800, { willReadFrequently: true });
  const ctx = canvas.getContext("2d");

  const imageData =
    ctx.getImageData(0, 0, canvas.width, canvas.height);

  const data = imageData.data;

  // Grises + contraste moderado.
  for (let i = 0; i < data.length; i += 4) {
    const gris =
      (0.299 * data[i]) +
      (0.587 * data[i + 1]) +
      (0.114 * data[i + 2]);

    const contraste = ((gris - 128) * 1.35) + 128;
    const v = Math.max(0, Math.min(255, contraste));

    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }

  ctx.putImageData(imageData, 0, 0);

  return canvas; // Tesseract lee el canvas directo, sin pasar por base64
}

async function reconocerCaraIne_(img, etiqueta) {
  const worker = await obtenerIneOcrWorker_();

  // Una foto de celular trae de 3 a 5 veces más píxeles de los que el OCR
  // aprovecha; se lee una copia reducida y la foto original no se toca.
  const original = Comun.aCanvas(img, window.APP_CONFIG.imagenes.ladoMaximoOcr);

  $("#ineOcrResultado .ocr-progress-text").text(
    `Leyendo ${etiqueta.toLowerCase()}...`
  );

  $("#ineOcrResultado .ocr-progress-bar")
    .css("width", "5%");

  // Primera pasada con la imagen original.
  const primero = await worker.recognize(original);

  const texto1 = primero?.data?.text || "";
  const conf1 =
    Number(primero?.data?.confidence || 0);

  let texto = texto1;
  let confidence = conf1;

  // Segunda pasada únicamente cuando hace falta.
  if (conf1 < 72 || texto1.trim().length < 25) {
    const segundo = await worker.recognize(prepararImagenParaOcr_(img));

    const texto2 = segundo?.data?.text || "";
    const conf2 =
      Number(segundo?.data?.confidence || 0);

    if (
      conf2 > conf1 ||
      texto2.trim().length > texto1.trim().length
    ) {
      texto = texto2;
      confidence = conf2;
    }
  }

  return {
    texto,
    confidence: Math.round(confidence),
    calidad: validarCalidadImagen_(img)
  };
}

function evaluarCaracteristicasIne_(texto, lado) {
  const t = normalizarTexto_(texto);

  const encontradas = [];
  let puntos = 0;

  // No se pretende que el reverso tenga las mismas palabras que
  // el frente. En el reverso se agrega una señal específica para
  // MRZ/código alfanumérico, sin afirmar que OCR pueda autenticarlo.
  //
  // Cada palabra clave se busca con INEOcrLib.contieneAprox, que
  // tolera errores típicos de OCR (letras confundidas, acentos
  // perdidos, espacios de más), en vez de exigir una coincidencia
  // exacta de regex. Esto reduce falsos negativos en fotos con
  // poca definición.
  const reglasFrente = [
    { frase: "INSTITUTO NACIONAL ELECTORAL", nombre: "Instituto Nacional Electoral", puntos: 22 },
    { frase: "CREDENCIAL PARA VOTAR", nombre: "Credencial para votar", puntos: 10 },
    { frase: "CREDENCIAL", nombre: "Credencial", puntos: 6 },
    { frase: "NOMBRE", nombre: "Nombre", puntos: 12 },
    { frase: "DOMICILIO", nombre: "Domicilio", puntos: 10 },
    { frase: "CURP", nombre: "CURP", puntos: 13 },
    { frase: "CLAVE DE ELECTOR", nombre: "Clave de elector", puntos: 13 },
    { frase: "FECHA DE NACIMIENTO", nombre: "Fecha de nacimiento", puntos: 8 },
    { frase: "SEXO", nombre: "Sexo", puntos: 6 },
    { frase: "ESTADOS UNIDOS MEXICANOS", nombre: "Estados Unidos Mexicanos", puntos: 10 }
  ];

  const reglasReverso = [
    { frase: "INSTITUTO NACIONAL ELECTORAL", nombre: "Instituto Nacional Electoral", puntos: 22 },
    { frase: "REGISTRO FEDERAL DE ELECTORES", nombre: "Registro Federal de Electores", puntos: 18 },
    { frase: "REGISTRO NACIONAL DE CIUDADANOS", nombre: "Registro Nacional de Ciudadanos", puntos: 12 },
    { frase: "ELECCIONES", nombre: "Elecciones", puntos: 12 },
    { frase: "VOTAR", nombre: "Votar", puntos: 12 },
    { frase: "MEXICO", nombre: "México", puntos: 8 },
    { frase: "VIGENCIA", nombre: "Vigencia", puntos: 8 },
    { frase: "SECCION", nombre: "Sección electoral", puntos: 6 }
  ];

  const reglas =
    lado === "frente"
      ? reglasFrente
      : reglasReverso;

  reglas.forEach(regla => {
    if (INEOcrLib.contieneAprox(t, regla.frase)) {
      puntos += regla.puntos;
      encontradas.push(regla.nombre);
    }
  });

  // El reverso suele contener MRZ/código alfanumérico.
  // Lo usamos solamente como señal OCR adicional.
  if (lado === "reverso") {
    const lineas = t
      .split(/\s+/)
      .filter(Boolean);

    const posiblesMrz = lineas.filter(
      l =>
        l.length >= 12 &&
        /^[A-Z0-9<]+$/.test(l) &&
        /[A-Z]/.test(l) &&
        /\d/.test(l)
    );

    if (posiblesMrz.length) {
      puntos += 20;
      encontradas.push("Secuencia alfanumérica compatible con MRZ/código");
    }
  }

  return {
    puntos: Math.min(100, puntos),
    encontradas
  };
}

// ============================================================
// CURP — VALIDACIONES ESTRUCTURALES Y CRUZADAS
// ============================================================

function extraerCurp_(texto) {
  const limpio = normalizarTexto_(texto)
    .replace(/[^A-Z0-9Ñ]/g, "");

  // Formato estructural de 18 caracteres.
  const regex =
    /[A-ZÑ]{4}\d{6}[HM][A-ZÑ]{5}[A-Z0-9]\d/g;

  const candidatos = limpio.match(regex) || [];

  // Preferimos una CURP cuyo dígito verificador sea correcto.
  for (const candidato of candidatos) {
    if (validarCurpCompleta_(candidato).digitoVerificador) {
      return candidato;
    }
  }

  if (candidatos.length) {
    return candidatos[0];
  }

  // Nada encontrado con el texto tal cual: se prueban variantes
  // que corrigen confusiones típicas de OCR entre letras y
  // dígitos (por ejemplo, una "O" leída donde debía ir un "0"
  // dentro del bloque de la fecha de nacimiento).
  for (const variante of INEOcrLib.variantesConfusionOCR(limpio)) {
    const candidatosVariante = variante.match(regex) || [];

    for (const candidato of candidatosVariante) {
      if (validarCurpCompleta_(candidato).digitoVerificador) {
        return candidato;
      }
    }
  }

  return null;
}

function valorCurp_(caracter) {
  const c = String(caracter || "").toUpperCase();

  if (c >= "0" && c <= "9") {
    return Number(c);
  }

  if (c === "Ñ") {
    return 24;
  }

  if (c >= "A" && c <= "Z") {
    // A=10 ... Z=35
    return c.charCodeAt(0) - 55;
  }

  return null;
}

function calcularDigitoVerificadorCurp_(curp) {
  if (!curp || curp.length !== 18) return null;

  let suma = 0;

  // Primeros 17 caracteres con pesos 18..2.
  for (let i = 0; i < 17; i++) {
    const valor = valorCurp_(curp[i]);

    if (valor === null) return null;

    const peso = 18 - i;
    suma += valor * peso;
  }

  const residuo = suma % 10;

  return (10 - residuo) % 10;
}

function validarDigitoVerificadorCurp_(curp) {
  if (!curp || curp.length !== 18) return false;

  const calculado =
    calcularDigitoVerificadorCurp_(curp);

  const ultimo = Number(curp[17]);

  return (
    calculado !== null &&
    Number.isFinite(ultimo) &&
    calculado === ultimo
  );
}

function extraerFechaNacimientoIne_(texto) {
  const t = normalizarTexto_(texto);

  const patrones = [
    /FECHA\s+DE\s+NACIMIENTO\s*[:\-]?\s*(\d{2})[\/\-\s]+(\d{2})[\/\-\s]+(\d{4})/,
    /NACIMIENTO\s*[:\-]?\s*(\d{2})[\/\-\s]+(\d{2})[\/\-\s]+(\d{4})/
  ];

  for (const patron of patrones) {
    const m = t.match(patron);

    if (m) {
      const dia = Number(m[1]);
      const mes = Number(m[2]);
      const anio = Number(m[3]);

      if (
        mes >= 1 && mes <= 12 &&
        dia >= 1 && dia <= 31 &&
        anio >= 1900 && anio <= 2100
      ) {
        return {
          encontrada: true,
          dia,
          mes,
          anio,
          texto: `${String(dia).padStart(2, "0")}/` +
                 `${String(mes).padStart(2, "0")}/${anio}`
        };
      }
    }
  }

  return {
    encontrada: false
  };
}

function validarFechaCurpContraIne_(curp, fechaIne) {
  if (!curp || curp.length !== 18 || !fechaIne?.encontrada) {
    return {
      determinable: false,
      coincide: null
    };
  }

  const yy = curp.substring(4, 6);
  const mm = curp.substring(6, 8);
  const dd = curp.substring(8, 10);

  const coincide =
    yy === String(fechaIne.anio).slice(-2) &&
    mm === String(fechaIne.mes).padStart(2, "0") &&
    dd === String(fechaIne.dia).padStart(2, "0");

  return {
    determinable: true,
    coincide,
    curpFecha: `${dd}/${mm}/${yy}`,
    fechaIne: fechaIne.texto
  };
}

function extraerSexoIne_(texto) {
  const t = normalizarTexto_(texto);

  const patrones = [
    /\bSEXO\s*[:\-]?\s*([HM])\b/,
    /\bSEXO\s+([HM])\b/
  ];

  for (const patron of patrones) {
    const m = t.match(patron);

    if (m) {
      return {
        encontrada: true,
        sexo: m[1]
      };
    }
  }

  return {
    encontrada: false
  };
}

function validarSexoCurpContraIne_(curp, sexoIne) {
  if (!curp || curp.length !== 18 || !sexoIne?.encontrada) {
    return {
      determinable: false,
      coincide: null
    };
  }

  const sexoCurp = curp[10];

  return {
    determinable: true,
    coincide: sexoCurp === sexoIne.sexo,
    sexoCurp,
    sexoIne: sexoIne.sexo
  };
}

function validarCurpCompleta_(curp) {
  const resultado = {
    formato: false,
    digitoVerificador: false,
    fechaEstructura: false,
    sexo: false
  };

  if (!curp || curp.length !== 18) {
    return resultado;
  }

  resultado.formato =
    /^[A-ZÑ]{4}\d{6}[HM][A-ZÑ]{5}[A-Z0-9]\d$/.test(curp);

  if (!resultado.formato) {
    return resultado;
  }

  const yy = Number(curp.substring(4, 6));
  const mm = Number(curp.substring(6, 8));
  const dd = Number(curp.substring(8, 10));

  resultado.fechaEstructura =
    mm >= 1 && mm <= 12 &&
    dd >= 1 && dd <= 31 &&
    Number.isFinite(yy);

  resultado.sexo =
    curp[10] === "H" || curp[10] === "M";

  resultado.digitoVerificador =
    validarDigitoVerificadorCurp_(curp);

  return resultado;
}

// ============================================================
// NOMBRE: extracción + comparación con el prefijo real de CURP
// ============================================================

function obtenerPrimeraVocalInterna_(palabra) {
  const p = normalizarNombre_(palabra)
    .replace(/[^A-ZÑ]/g, "");

  if (p.length < 2) return null;

  const vocales = "AEIOU";

  for (let i = 1; i < p.length; i++) {
    if (vocales.includes(p[i])) {
      return p[i];
    }
  }

  return null;
}

function limpiarParticulasNombre_(palabras) {
  const ignorar = new Set([
    "DE",
    "DEL",
    "LA",
    "LAS",
    "LOS",
    "Y"
  ]);

  return palabras.filter(
    palabra => !ignorar.has(palabra)
  );
}

function separarNombreParaCurp_(nombre) {
  const palabras = normalizarNombre_(nombre)
    .split(/\s+/)
    .filter(p => p.length >= 1);

  if (palabras.length < 3) {
    return {
      determinable: false,
      paterno: null,
      materno: null,
      nombres: null
    };
  }

  const limpias = limpiarParticulasNombre_(palabras);

  if (limpias.length < 3) {
    return {
      determinable: false,
      paterno: null,
      materno: null,
      nombres: null
    };
  }

  return {
    determinable: true,
    paterno: limpias[0],
    materno: limpias[1],
    nombres: limpias.slice(2).join(" ")
  };
}

function primeraLetraNombreCurp_(nombres) {
  const palabras = normalizarNombre_(nombres)
    .split(/\s+/)
    .filter(Boolean);

  if (!palabras.length) return null;

  // Excepciones comunes de nombres compuestos que suelen
  // omitirse en la primera posición de la CURP.
  const omitirComoPrimero = new Set([
    "MARIA",
    "MA",
    "JOSE",
    "J",
    "JOSEFA"
  ]);

  const candidato =
    palabras.find(p => !omitirComoPrimero.has(p)) ||
    palabras[0];

  return candidato[0] || null;
}

function construirPrefijoCurpDesdeNombre_(nombre) {
  const partes = separarNombreParaCurp_(nombre);

  if (!partes.determinable) {
    return {
      determinable: false
    };
  }

  const paterno = partes.paterno;
  const materno = partes.materno;
  const nombres = partes.nombres;

  const primeraPaterno = paterno[0] || null;
  const vocalInterna = obtenerPrimeraVocalInterna_(paterno);
  const primeraMaterno = materno[0] || null;
  const primeraNombre = primeraLetraNombreCurp_(nombres);

  if (
    !primeraPaterno ||
    !vocalInterna ||
    !primeraMaterno ||
    !primeraNombre
  ) {
    return {
      determinable: false,
      partes
    };
  }

  return {
    determinable: true,
    prefijo:
      primeraPaterno +
      vocalInterna +
      primeraMaterno +
      primeraNombre,
    partes
  };
}

function extraerNombreIne_(textoFrontal) {
  const lineas = String(textoFrontal || "")
    .split(/\r?\n/)
    .map(l => normalizarNombre_(l))
    .filter(Boolean);

  const idx =
    lineas.findIndex(l => /\bNOMBRE\b/.test(l));

  const prohibidas =
    /DOMICILIO|FECHA|SEXO|CURP|CLAVE|VIGENCIA|INSTITUTO|ELECTORAL|MEXICO|REGISTRO|ELECTORES|CREDENCIAL|NACIMIENTO/;

  let posibles = [];

  if (idx !== -1) {
    posibles = lineas
      .slice(idx + 1, idx + 5)
      .filter(l =>
        /^[A-ZÑ\s]{2,}$/.test(l) &&
        !prohibidas.test(l) &&
        l.split(/\s+/).length <= 8
      );
  }

  if (!posibles.length) {
    posibles = lineas
      .filter(l =>
        /^[A-ZÑ\s]{4,}$/.test(l) &&
        !prohibidas.test(l) &&
        l.split(/\s+/).length <= 8
      )
      .slice(0, 3);
  }

  return posibles.length
    ? posibles.join(" ")
        .replace(/\s+/g, " ")
        .trim()
    : null;
}

function compararNombreConCurp_(nombre, curp) {
  if (!nombre || !curp || curp.length !== 18) {
    return {
      determinable: false,
      metodo: "No determinable"
    };
  }

  const esperado =
    construirPrefijoCurpDesdeNombre_(nombre);

  if (!esperado.determinable) {
    return {
      determinable: false,
      metodo: "Aproximado no disponible",
      esperado: null,
      actual: curp.substring(0, 4)
    };
  }

  const actual = curp.substring(0, 4);

  return {
    determinable: true,
    coincide: esperado.prefijo === actual,
    metodo: "Prefijo CURP",
    esperado: esperado.prefijo,
    actual,
    partes: esperado.partes
  };
}

function extraerVigencia_(texto) {
  const original = String(texto || "");
  const upper = normalizarTexto_(original);

  const patrones = [
    // El segundo año es opcional: en "VIGENCIA 2024 - 2034" cuenta el último.
    /VIGENCIA[\s:]*((?:19|20)\d{2})(?:[\s\-]+((?:19|20)\d{2})\b)?/,
    /VIGENTE[\s:]*((?:19|20)\d{2})(?:[\s\-]+((?:19|20)\d{2})\b)?/
  ];

  let anioFin = null;

  for (const patron of patrones) {
    const m = upper.match(patron);

    if (m) {
      anioFin = Math.max(Number(m[1]), Number(m[2] || 0));
      break;
    }
  }

  if (!anioFin) {
    // Formato de rango "VIGENCIA 2020 2030": se busca la zona
    // cercana a la palabra y se toma el año MAYOR de los que
    // aparezcan ahí (el de inicio y el de término).
    const idxVigencia = upper.search(/VIGEN[CG]IA/);
    const idx = idxVigencia !== -1
      ? idxVigencia
      : upper.indexOf("VIGENCIA");

    if (idx !== -1) {
      const contexto =
        upper.substring(idx, idx + 90);

      const anios =
        contexto.match(/\b(?:19|20)\d{2}\b/g) || [];

      if (anios.length) {
        anioFin =
          Math.max(...anios.map(Number));
      }
    }
  }

  if (!anioFin) {
    return {
      encontrada: false,
      vigente: null,
      anioFin: null,
      tipo: "No determinada"
    };
  }

  const anioActual =
    new Date().getFullYear();

  return {
    encontrada: true,
    vigente: anioFin >= anioActual,
    anioFin,
    anioActual,
    tipo:
      anioFin >= anioActual
        ? "Vigencia aparente"
        : "Vencida"
  };
}

function compararNombreConRegistro_(nombreOcr, nombreRegistro) {
  if (!nombreOcr || !nombreRegistro) {
    return {
      determinable: false,
      porcentaje: null,
      nivel: "No determinable"
    };
  }

  const porcentaje =
    similitudTexto_(nombreOcr, nombreRegistro);

  let nivel = "Baja";

  if (porcentaje >= 90) nivel = "Alta";
  else if (porcentaje >= 70) nivel = "Media";

  return {
    determinable: true,
    porcentaje,
    nivel
  };
}

function colorScore_(score) {
  if (score >= 85) return "bg-success";
  if (score >= 60) return "bg-warning text-dark";
  return "bg-danger";
}

function calcularScoreDocumental_(datos) {
  // Pesos que suman exactamente 100:
  // Frente 15
  // Reverso 10
  // Confianza OCR 10
  // CURP/checksum 20
  // Fecha nacimiento 15
  // Sexo 10
  // Vigencia 10
  // Nombre/registro 5
  // Prefijo nombre/CURP 5
  let score = 0;
  const razones = [];

  score +=
    Math.min(100, datos.frente.puntos || 0) * 0.15;

  score +=
    Math.min(100, datos.reverso.puntos || 0) * 0.10;

  const confPromedio =
    (
      Number(datos.frente.confidence || 0) +
      Number(datos.reverso.confidence || 0)
    ) / 2;

  score += Math.min(100, confPromedio) * 0.10;

  if (!datos.curp) {
    razones.push(
      "No se identificó una CURP con formato reconocible."
    );
  } else {
    if (datos.curpValidacion.formato) {
      score += 5;
    }

    if (datos.curpValidacion.digitoVerificador) {
      score += 15;
    } else {
      razones.push(
        "El dígito verificador de la CURP no coincide."
      );
    }
  }

  if (datos.fechaCurp.determinable) {
    if (datos.fechaCurp.coincide) {
      score += 15;
    } else {
      razones.push(
        "La fecha de nacimiento no coincide con la CURP."
      );
    }
  } else {
    razones.push(
      "No fue posible comparar fecha de nacimiento y CURP."
    );
  }

  if (datos.sexoCurp.determinable) {
    if (datos.sexoCurp.coincide) {
      score += 10;
    } else {
      razones.push(
        "El sexo indicado no coincide con el carácter de la CURP."
      );
    }
  } else {
    razones.push(
      "No fue posible comparar sexo y CURP."
    );
  }

  if (datos.vigencia.encontrada) {
    if (datos.vigencia.vigente) {
      score += 10;
    } else {
      razones.push(
        "La vigencia aparente está vencida."
      );
    }
  } else {
    razones.push(
      "No se pudo determinar la vigencia."
    );
  }

  if (datos.nombreRegistro.determinable) {
    if (datos.nombreRegistro.porcentaje >= 90) {
      score += 5;
    } else {
      razones.push(
        "El nombre OCR no coincide completamente con el registro."
      );
    }
  } else {
    razones.push(
      "No fue posible comparar el nombre OCR con el registro."
    );
  }

  if (datos.nombreCurp.determinable) {
    if (datos.nombreCurp.coincide) {
      score += 5;
    } else {
      razones.push(
        `Prefijo CURP: se esperaba ${datos.nombreCurp.esperado} y se encontró ${datos.nombreCurp.actual}.`
      );
    }
  } else {
    razones.push(
      "No fue posible calcular el prefijo de CURP desde el nombre OCR."
    );
  }

  const final =
    Math.round(Math.max(0, Math.min(100, score)));

  let nivel = "Consistencia insuficiente";

  if (final >= 85) {
    nivel = "Consistencia alta";
  } else if (final >= 60) {
    nivel = "Revisión manual";
  }

  return {
    score: final,
    nivel,
    razones
  };
}

function renderBadgeResultado_(texto, ok, warning = false) {
  if (ok) {
    return `<span class="badge bg-success">${escapeHtml(texto)}</span>`;
  }

  if (warning) {
    return `<span class="badge bg-warning text-dark">${escapeHtml(texto)}</span>`;
  }

  return `<span class="badge bg-danger">${escapeHtml(texto)}</span>`;
}

async function ejecutarValidacionOcrIne() {
  if (!imagesObj.ineFrontal || !imagesObj.ineLateral) return;

  const miToken = ++ocrToken;
  const $panel = $("#ineOcrPanel");
  const $resultado = $("#ineOcrResultado");

  $panel.removeClass("d-none");

  $("#ineOcrScoreBadge")
    .removeClass("bg-success bg-warning text-dark bg-danger")
    .addClass("bg-secondary")
    .text("Procesando...");

  $resultado.html(`
    <div class="text-info small mb-2">
      <span class="spinner-border spinner-border-sm me-2"></span>
      Preparando OCR...
    </div>

    <div class="progress" style="height:5px;">
      <div class="progress-bar ocr-progress-bar"
           role="progressbar" style="width:0%;"></div>
    </div>

    <div class="ocr-progress-text text-muted mt-1"
         style="font-size:.72rem;">
      Iniciando...
    </div>
  `);

  try {
    // Secuencial para que el indicador de progreso no se mezcle.
    const frente =
      await reconocerCaraIne_(
        imagesObj.ineFrontal,
        "Frente"
      );

    if (miToken !== ocrToken) return;

    const reverso =
      await reconocerCaraIne_(
        imagesObj.ineLateral,
        "Reverso"
      );

    if (miToken !== ocrToken) return;

    const textoCompleto =
      `${frente.texto}\n${reverso.texto}`;

    const nombre =
      extraerNombreIne_(frente.texto);

    const curp =
      extraerCurp_(textoCompleto);

    const curpValidacion =
      validarCurpCompleta_(curp);

    const fechaNacimientoIne =
      extraerFechaNacimientoIne_(
        frente.texto
      );

    const fechaCurp =
      validarFechaCurpContraIne_(
        curp,
        fechaNacimientoIne
      );

    const sexoIne =
      extraerSexoIne_(frente.texto);

    const sexoCurp =
      validarSexoCurpContraIne_(
        curp,
        sexoIne
      );

    const vigencia =
      extraerVigencia_(textoCompleto);

    const frenteCaracteristicas =
      evaluarCaracteristicasIne_(
        frente.texto,
        "frente"
      );

    const reversoCaracteristicas =
      evaluarCaracteristicasIne_(
        reverso.texto,
        "reverso"
      );

    const nombreCurp =
      compararNombreConCurp_(
        nombre,
        curp
      );

    const nombreRegistro =
      compararNombreConRegistro_(
        nombre,
        window.folioNombreActual
      );

    const datos = {
      frente: {
        confidence: frente.confidence,
        calidad: frente.calidad,
        puntos: frenteCaracteristicas.puntos,
        encontradas:
          frenteCaracteristicas.encontradas
      },

      reverso: {
        confidence: reverso.confidence,
        calidad: reverso.calidad,
        puntos: reversoCaracteristicas.puntos,
        encontradas:
          reversoCaracteristicas.encontradas
      },

      nombre,
      curp,
      curpValidacion,
      fechaNacimientoIne,
      fechaCurp,
      sexoIne,
      sexoCurp,
      vigencia,
      nombreCurp,
      nombreRegistro
    };

    const evaluacion =
      calcularScoreDocumental_(datos);

    datos.score = evaluacion.score;
    datos.nivel = evaluacion.nivel;
    datos.razones = evaluacion.razones;

    renderizarResultadoOcr_(datos);

  } catch (err) {
    if (miToken !== ocrToken) return;

    $("#ineOcrScoreBadge")
      .removeClass("bg-secondary")
      .addClass("bg-danger")
      .text("Error OCR");

    $resultado.html(
      `<div class="alert alert-danger py-2 px-3 mb-0 small">
         <i class="bi bi-exclamation-triangle-fill me-1"></i>
         <strong>No fue posible completar el OCR.</strong><br>
         ${escapeHtml(err.message || err)}
       </div>
       <div class="ocr-note">
         Verifique que ambas imágenes sean claras, completas y legibles.
         La carga de imágenes no depende de esta validación.
       </div>`
    );
  }
}

window.addEventListener("beforeunload", async () => {
  if (ineOcrWorker) {
    try {
      await ineOcrWorker.terminate();
    } catch (_) {}
  }
});
