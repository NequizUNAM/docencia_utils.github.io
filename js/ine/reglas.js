/* =========================================================================
   REGLAS DE LA INE · js/ine/reglas.js                    (window.INE.reglas)
   -------------------------------------------------------------------------
   Funciones puras: no tocan la página, la red ni el almacenamiento.
   Reciben texto ya leído y devuelven datos estructurados o verificaciones.
   Se pueden probar en Node: node pruebas/ine/reglas.test.js

   Qué hay aquí:
   - Normalización y comparación de textos y nombres.
   - CURP: corrección por posición de errores típicos de OCR, formato,
     fecha real, siglo, entidad y dígito verificador (algoritmo de RENAPO).
   - Clave de elector: formato, fecha y sexo.
   - Zona de lectura mecánica del reverso (MRZ, norma ICAO 9303 TD1):
     dígitos de control de número, nacimiento, vigencia y total.
   - Fechas, sexo, vigencia y nombre del frente.
   ========================================================================= */
(function (raiz) {
  "use strict";

  /* ---------------- Texto ---------------- */

  function normalizar(texto) {
    return String(texto || "")
      .toUpperCase()
      .replace(/Ñ/g, "\u0001")              // se protege la Ñ antes de quitar acentos
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\u0001/g, "Ñ")
      .replace(/[^A-Z0-9Ñ<\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function compactar(texto) {
    return normalizar(texto).replace(/\s+/g, "");
  }

  function normalizarNombre(texto) {
    return normalizar(texto).replace(/[<0-9]/g, " ").replace(/\s+/g, " ").trim();
  }

  function levenshtein(a, b) {
    a = String(a || ""); b = String(b || "");
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const curr = [i];
      for (let j = 1; j <= b.length; j++) {
        curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = curr;
    }
    return prev[b.length];
  }

  /** Parecido de dos palabras, 0 a 1. */
  function parecido(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
  }

  const PARTICULAS = new Set(["DE", "DEL", "LA", "LAS", "LOS", "Y", "MC", "MAC", "VAN", "VON", "DA", "DI"]);

  function palabrasNombre(texto) {
    return normalizarNombre(texto).split(" ").filter(p => p && !PARTICULAS.has(p));
  }

  /**
   * Compara dos nombres sin importar el orden (el registro puede venir como
   * «Nombre Apellido Apellido» y la INE como «Apellido Apellido Nombre»).
   * Cada palabra de A busca su mejor pareja en B.
   * @returns {{porcentaje:number, palabras:Array<{palabra:string, pareja:string|null, parecido:number}>, faltan:string[]}}
   */
  function compararNombres(a, b) {
    const pa = palabrasNombre(a);
    const pb = palabrasNombre(b);
    if (!pa.length || !pb.length) return { porcentaje: null, palabras: [], faltan: [] };

    const usadas = new Set();
    const palabras = pa.map(palabra => {
      let mejor = { i: -1, p: 0 };
      pb.forEach((otra, i) => {
        if (usadas.has(i)) return;
        const p = parecido(palabra, otra);
        if (p > mejor.p) mejor = { i, p };
      });
      if (mejor.p >= 0.75) usadas.add(mejor.i);
      return { palabra, pareja: mejor.p >= 0.75 ? pb[mejor.i] : null, parecido: Math.round(mejor.p * 100) };
    });
    const faltan = pb.filter((_, i) => !usadas.has(i));
    const total = palabras.length + faltan.length;
    const suma = palabras.reduce((s, x) => s + (x.pareja ? x.parecido : 0), 0);
    return { porcentaje: Math.round(suma / total), palabras, faltan };
  }

  /* ---------------- Corrección por posición ---------------- */

  // Lo que el OCR suele leer en lugar de un dígito, y al revés.
  const A_DIGITO = { O: "0", Q: "0", D: "0", U: "0", I: "1", L: "1", T: "7", Z: "2", S: "5", B: "8", G: "6", A: "4" };
  const A_LETRA = { 0: "O", 1: "I", 2: "Z", 4: "A", 5: "S", 6: "G", 7: "T", 8: "B" };

  /**
   * Ajusta cada carácter a lo que admite su posición.
   * patron: cadena con L (letra), D (dígito), S (sexo H/M/X), A (cualquiera).
   * @returns {{texto:string, cambios:number}|null} null si algo no se pudo ajustar.
   */
  function corregirPorPosicion(texto, patron) {
    if (texto.length !== patron.length) return null;
    let salida = "";
    let cambios = 0;
    for (let i = 0; i < patron.length; i++) {
      let c = texto[i];
      const tipo = patron[i];
      if (tipo === "D" && !/\d/.test(c)) { c = A_DIGITO[c]; cambios++; }
      else if (tipo === "L" && !/[A-ZÑ]/.test(c)) { c = A_LETRA[c]; cambios++; }
      else if (tipo === "S" && !/[HMX]/.test(c)) { c = { N: "M", W: "M", "4": "H", "#": "H" }[c]; cambios++; }
      if (!c) return null;
      salida += c;
    }
    return { texto: salida, cambios };
  }

  /* ---------------- Fechas ---------------- */

  function fechaReal(anio, mes, dia) {
    const f = new Date(Date.UTC(anio, mes - 1, dia));
    return f.getUTCFullYear() === anio && f.getUTCMonth() === mes - 1 && f.getUTCDate() === dia;
  }

  function fechaTexto(f) {
    return f ? `${String(f.dia).padStart(2, "0")}/${String(f.mes).padStart(2, "0")}/${f.anio}` : "";
  }

  function mismaFecha(a, b) {
    return !!a && !!b && a.anio === b.anio && a.mes === b.mes && a.dia === b.dia;
  }

  /** Mismo día y mes, y año igual en sus dos últimas cifras (para fechas YYMMDD). */
  function mismaFechaCorta(a, b) {
    return !!a && !!b && a.anio % 100 === b.anio % 100 && a.mes === b.mes && a.dia === b.dia;
  }

  function edadEn(fecha, hoy) {
    let edad = hoy.getFullYear() - fecha.anio;
    if (hoy.getMonth() + 1 < fecha.mes || (hoy.getMonth() + 1 === fecha.mes && hoy.getDate() < fecha.dia)) edad--;
    return edad;
  }

  /* ---------------- CURP ---------------- */

  const DICCIONARIO_CURP = "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ";
  const PATRON_CURP = "LLLLDDDDDDSLLLLLAD";
  const REGEX_CURP = /^[A-ZÑ]{4}\d{6}[HMX][A-ZÑ]{5}[0-9A-Z]\d$/;

  const ENTIDADES = {
    AS: "Aguascalientes", BC: "Baja California", BS: "Baja California Sur", CC: "Campeche",
    CL: "Coahuila", CM: "Colima", CS: "Chiapas", CH: "Chihuahua", DF: "Ciudad de México",
    DG: "Durango", GT: "Guanajuato", GR: "Guerrero", HG: "Hidalgo", JC: "Jalisco",
    MC: "Estado de México", MN: "Michoacán", MS: "Morelos", NT: "Nayarit", NL: "Nuevo León",
    OC: "Oaxaca", PL: "Puebla", QT: "Querétaro", QR: "Quintana Roo", SP: "San Luis Potosí",
    SL: "Sinaloa", SR: "Sonora", TC: "Tabasco", TS: "Tamaulipas", TL: "Tlaxcala",
    VZ: "Veracruz", YN: "Yucatán", ZS: "Zacatecas", NE: "Nacido en el extranjero"
  };

  /** Dígito verificador de RENAPO. Devuelve null si hay un carácter inválido. */
  function digitoCurp(curp) {
    if (!curp || curp.length < 17) return null;
    let suma = 0;
    for (let i = 0; i < 17; i++) {
      const v = DICCIONARIO_CURP.indexOf(curp[i]);
      if (v < 0) return null;
      suma += v * (18 - i);
    }
    return (10 - (suma % 10)) % 10;
  }

  /**
   * Revisa una CURP de 18 caracteres.
   * @returns {{formato:boolean, digito:boolean|null, fecha:object|null, fechaValida:boolean,
   *           sexo:string|null, entidad:string|null, entidadValida:boolean}}
   */
  function analizarCurp(curp) {
    const r = { curp, formato: false, digito: null, fecha: null, fechaValida: false, sexo: null, entidad: null, entidadValida: false };
    if (!curp || !REGEX_CURP.test(curp)) return r;
    r.formato = true;

    const yy = Number(curp.slice(4, 6));
    const mm = Number(curp.slice(6, 8));
    const dd = Number(curp.slice(8, 10));
    // Carácter 17: dígito para nacidos antes de 2000, letra a partir de 2000.
    const siglo2000 = /[A-Z]/.test(curp[16]);
    const anio = (siglo2000 ? 2000 : 1900) + yy;
    r.fecha = { anio, mes: mm, dia: dd };
    r.fechaValida = fechaReal(anio, mm, dd);
    r.sexo = curp[10];
    r.entidad = curp.slice(11, 13);
    r.entidadValida = Object.prototype.hasOwnProperty.call(ENTIDADES, r.entidad);
    r.digito = digitoCurp(curp) === Number(curp[17]);
    return r;
  }

  /**
   * El carácter 17 dice el siglo (dígito: 1900, letra: 2000), pero el OCR
   * confunde O/0, I/1, S/5… y el dígito verificador no lo nota (O y 0 dan
   * el mismo residuo). Si se ve ambiguo, se elige el siglo con edad posible.
   */
  function resolverSiglo(curp, anioActual = new Date().getFullYear()) {
    const c = curp[16];
    const yy = Number(curp.slice(4, 6));
    const otro = /\d/.test(c) ? A_LETRA[c] : A_DIGITO[c];
    if (!otro) return curp;
    const como2000 = 2000 + yy <= anioActual;
    const edad1900 = anioActual - (1900 + yy);
    const quiereLetra = como2000 && edad1900 > 100;
    const esLetra = /[A-Z]/.test(c);
    if (quiereLetra === esLetra) return curp;
    return curp.slice(0, 16) + otro + curp[17];
  }

  /**
   * Busca la CURP en el texto. Prueba cada tramo de 18 caracteres, corrige por
   * posición y prefiere: dígito verificador correcto, menos correcciones y que
   * esté junto a la palabra CURP.
   * @returns {{valor:string, cambios:number, analisis:object}|null}
   */
  function buscarCurp(texto) {
    const lineas = String(texto || "").split(/\r?\n/).map(compactar).filter(Boolean);
    const candidatos = [];
    lineas.forEach((linea, idx) => {
      const cercaDeEtiqueta = /CURP/.test(linea) || (idx > 0 && /CURP$/.test(lineas[idx - 1]));
      const fuente = linea.replace(/^.*?CURP/, "");
      for (let i = 0; i + 18 <= fuente.length; i++) {
        const tramo = corregirPorPosicion(fuente.slice(i, i + 18), PATRON_CURP);
        if (!tramo || tramo.cambios > 3) continue;
        tramo.texto = resolverSiglo(tramo.texto);
        const analisis = analizarCurp(tramo.texto);
        if (!analisis.formato) continue;
        let puntos = 0;
        if (analisis.digito) puntos += 10;
        if (analisis.fechaValida) puntos += 3;
        if (analisis.entidadValida) puntos += 3;
        if (cercaDeEtiqueta) puntos += 2;
        puntos -= tramo.cambios * 2;
        candidatos.push({ valor: tramo.texto, cambios: tramo.cambios, analisis, puntos });
      }
    });
    candidatos.sort((a, b) => b.puntos - a.puntos);
    return candidatos[0] || null;
  }

  /**
   * Las 4 primeras letras que tendría la CURP según el nombre (paterno, materno, nombres).
   * Reglas de RENAPO simplificadas: se omiten partículas y José/María como primer
   * nombre si hay otro; Ñ cuenta como X; sin segundo apellido va X.
   */
  function prefijoCurp(paterno, materno, nombres) {
    const limpiar = t => palabrasNombre(t).join(" ").replace(/Ñ/g, "X");
    const p = limpiar(paterno).split(" ")[0] || "";
    const m = limpiar(materno).split(" ")[0] || "";
    const ns = limpiar(nombres).split(" ").filter(Boolean);
    if (!p || !ns.length) return null;
    const omitir = new Set(["JOSE", "J", "MARIA", "MA", "MA."]);
    const nombre = ns.length > 1 && omitir.has(ns[0]) ? ns[1] : ns[0];
    const vocal = (p.slice(1).match(/[AEIOU]/) || ["X"])[0];
    return p[0] + vocal + (m ? m[0] : "X") + nombre[0];
  }

  /* ---------------- Clave de elector ---------------- */

  const PATRON_CLAVE = "LLLLLLDDDDDDDDSDDD";

  /** Clave de elector: 6 letras, fecha AAMMDD, entidad (2), sexo H/M y 3 dígitos. */
  function buscarClaveElector(texto) {
    const lineas = String(texto || "").split(/\r?\n/).map(compactar).filter(Boolean);
    let mejor = null;
    lineas.forEach(linea => {
      const fuente = linea.replace(/^.*?ELECTOR/, "");
      for (let i = 0; i + 18 <= fuente.length; i++) {
        const tramo = corregirPorPosicion(fuente.slice(i, i + 18), PATRON_CLAVE);
        if (!tramo || tramo.cambios > 3) continue;
        const v = tramo.texto;
        const yy = Number(v.slice(6, 8)), mm = Number(v.slice(8, 10)), dd = Number(v.slice(10, 12));
        const ent = Number(v.slice(12, 14));
        if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || ent < 1 || ent > 33) continue;
        if (/CURP/.test(v)) continue;
        const cand = { valor: v, cambios: tramo.cambios, fecha: { anio: 1900 + yy, mes: mm, dia: dd }, sexo: v[14], entidad: ent };
        if (!mejor || cand.cambios < mejor.cambios) mejor = cand;
      }
    });
    return mejor;
  }

  /* ---------------- MRZ (reverso) ---------------- */

  function valorIcao(c) {
    if (c === "<") return 0;
    if (/\d/.test(c)) return Number(c);
    if (/[A-Z]/.test(c)) return c.charCodeAt(0) - 55;
    return null;
  }

  /** Dígito de control ICAO 9303 (pesos 7, 3, 1). */
  function digitoIcao(campo) {
    let suma = 0;
    for (let i = 0; i < campo.length; i++) {
      const v = valorIcao(campo[i]);
      if (v === null) return null;
      suma += v * [7, 3, 1][i % 3];
    }
    return suma % 10;
  }

  function controlOk(campo, digito) {
    const d = digitoIcao(campo);
    return d !== null && String(d) === digito;
  }

  function limpiarLineaMrz(linea) {
    return String(linea || "")
      .toUpperCase()
      .replace(/«/g, "<<")
      .replace(/[‹(\[{]/g, "<")
      .replace(/\s+/g, "")
      .replace(/[^A-Z0-9<]/g, "");
  }

  function aTreinta(linea) {
    return (linea + "<".repeat(30)).slice(0, 30);
  }

  /**
   * Encuentra y revisa las tres líneas del reverso (TD1: 3 × 30 caracteres).
   * @returns {object|null}
   */
  function analizarMrz(texto) {
    const lineas = String(texto || "").split(/\r?\n/).map(limpiarLineaMrz).filter(l => l.length >= 20);

    let l1 = null, l2 = null, l3 = null;
    for (const linea of lineas) {
      if (!l1) {
        const m = linea.match(/[I1][D0O][MN][E3F][X%K]/);
        if (m && m.index <= 3) { l1 = aTreinta("IDMEX" + linea.slice(m.index + 5)); continue; }
      }
      if (!l2) {
        const tramo = linea.length >= 30 ? linea.slice(0, 30) : aTreinta(linea);
        const c = corregirPorPosicion(tramo.slice(0, 18), "DDDDDDDADDDDDDDLLL");
        if (c && /^\d{7}[MFHX<]\d{7}MEX$/.test(c.texto)) { l2 = c.texto + tramo.slice(18); continue; }
      }
      if (!l3 && /^[A-Z<]{20,}$/.test(linea) && linea.includes("<<") && /[A-Z]{2,}/.test(linea)) {
        l3 = aTreinta(linea);
      }
    }
    if (!l1 && !l2 && !l3) return null;

    const r = { lineas: [l1, l2, l3], numero: null, nacimiento: null, sexo: null, vence: null, nombre: null, controles: [] };

    if (l1) {
      const corr = corregirPorPosicion(l1.slice(5, 15), "DDDDDDDDDD");
      const doc = corr ? corr.texto : l1.slice(5, 15);
      r.numero = doc.slice(0, 9);
      r.controles.push({ campo: "Número de credencial (CIC)", ok: controlOk(doc.slice(0, 9), doc[9]) });
      l1 = l1.slice(0, 5) + doc + l1.slice(15);
      r.lineas[0] = l1;
    }
    if (l2) {
      const nac = l2.slice(0, 6), ven = l2.slice(8, 14);
      const dn = { anio: 1900 + Number(nac.slice(0, 2)), mes: Number(nac.slice(2, 4)), dia: Number(nac.slice(4, 6)) };
      const dv = { anio: 2000 + Number(ven.slice(0, 2)), mes: Number(ven.slice(2, 4)), dia: Number(ven.slice(4, 6)) };
      r.nacimiento = dn;
      r.vence = dv;
      const s = l2[7];
      r.sexo = s === "F" ? "M" : s === "H" ? "H" : null; // ICAO: F = mujer; "M" es ambiguo (male / mujer)
      r.controles.push({ campo: "Fecha de nacimiento", ok: controlOk(nac, l2[6]) });
      r.controles.push({ campo: "Vigencia", ok: controlOk(ven, l2[14]) });
      if (l1) {
        const compuesto = l1.slice(5, 30) + l2.slice(0, 7) + l2.slice(8, 15) + l2.slice(18, 29);
        r.controles.push({ campo: "Control general", ok: controlOk(compuesto, l2[29]) });
      }
    }
    if (l3) {
      const [apellidos, nombres] = l3.split("<<");
      r.nombre = {
        apellidos: (apellidos || "").replace(/</g, " ").trim(),
        nombres: (l3.slice((apellidos || "").length + 2) || nombres || "").replace(/</g, " ").trim()
      };
      r.nombre.completo = `${r.nombre.apellidos} ${r.nombre.nombres}`.trim();
    }
    return r;
  }

  /* ---------------- Frente ---------------- */

  const NO_ES_NOMBRE = /DOMICILIO|FECHA|SEXO|CURP|CLAVE|VIGENCIA|INSTITUTO|ELECTORAL|MEXICO|REGISTRO|ELECTORES|CREDENCIAL|NACIMIENTO|VOTAR|ESTADOS|UNIDOS|SECCION|EMISION|ANO|COL |CALLE|AV |NUM/;

  /**
   * Nombre del frente: las líneas en mayúsculas que siguen a NOMBRE, hasta DOMICILIO.
   * En la credencial vienen en este orden: paterno, materno, nombres.
   */
  function buscarNombre(texto) {
    const lineas = String(texto || "").split(/\r?\n/).map(normalizarNombre).filter(Boolean);
    const idx = lineas.findIndex(l => /\bNOMBRE\b/.test(l));
    let partes = [];
    if (idx !== -1) {
      const resto = lineas[idx].replace(/^.*\bNOMBRE\b/, "").trim();
      if (resto && !NO_ES_NOMBRE.test(resto)) partes.push(resto);
      for (const l of lineas.slice(idx + 1, idx + 6)) {
        if (/DOMICILIO|FECHA|SEXO/.test(l)) break;
        if (/^[A-ZÑ ]{2,}$/.test(l) && !NO_ES_NOMBRE.test(l) && l.split(" ").length <= 5) partes.push(l);
        if (partes.length >= 3) break;
      }
    }
    if (!partes.length) return null;
    const palabras = partes.join(" ").split(" ");
    return {
      completo: partes.join(" "),
      // Si salieron tres renglones se toman como paterno / materno / nombres.
      paterno: partes.length >= 3 ? partes[0] : palabras[0],
      materno: partes.length >= 3 ? partes[1] : palabras[1] || "",
      nombres: partes.length >= 3 ? partes.slice(2).join(" ") : palabras.slice(2).join(" ")
    };
  }

  function buscarFechaNacimiento(texto) {
    const t = normalizar(String(texto || "").replace(/[\/\-.]/g, " "));
    const m = t.match(/NACIMIENTO\s*(\d{2})\s*(\d{2})\s*(\d{4})/) || t.match(/\b(\d{2}) (\d{2}) ((?:19|20)\d{2})\b/);
    if (!m) return null;
    const f = { dia: Number(m[1]), mes: Number(m[2]), anio: Number(m[3]) };
    return fechaReal(f.anio, f.mes, f.dia) ? f : null;
  }

  function buscarSexo(texto) {
    const m = normalizar(texto).match(/\bSEXO\s*([HM])\b/);
    return m ? m[1] : null;
  }

  /** Vigencia: el año mayor cerca de la palabra VIGENCIA (formato «2020 2030» o solo «2030»). */
  function buscarVigencia(texto) {
    const t = normalizar(texto);
    const i = t.search(/VIGEN[CG]IA|VIGENTE/);
    if (i === -1) return null;
    const anios = (t.slice(i, i + 40).match(/\b(?:19|20)\d{2}\b/g) || []).map(Number);
    return anios.length ? { desde: anios.length > 1 ? Math.min(...anios) : null, hasta: Math.max(...anios) } : null;
  }

  function buscarSeccion(texto) {
    const m = normalizar(texto).match(/SECCION\s*(\d{4})\b/);
    return m ? m[1] : null;
  }

  function buscarAnioRegistro(texto) {
    const m = normalizar(texto).match(/REGISTRO\s*((?:19|20)\d{2})\b/);
    return m ? Number(m[1]) : null;
  }

  /** Palabras que traen todas las credenciales recientes del INE. */
  function rasgosDelDocumento(textoFrente, textoReverso) {
    const tiene = (t, frase) => {
      const n = normalizar(t);
      if (n.includes(frase)) return true;
      const ventanas = n.split(" "), largo = frase.split(" ").length;
      for (let i = 0; i + largo <= ventanas.length; i++) {
        if (levenshtein(ventanas.slice(i, i + largo).join(" "), frase) <= Math.ceil(frase.length * 0.2)) return true;
      }
      return false;
    };
    return {
      frente: ["INSTITUTO NACIONAL ELECTORAL", "CREDENCIAL PARA VOTAR", "NOMBRE", "DOMICILIO", "CLAVE DE ELECTOR", "CURP"]
        .filter(f => tiene(textoFrente, f)),
      reverso: ["INSTITUTO NACIONAL ELECTORAL", "MEXICO"].filter(f => tiene(textoReverso, f))
    };
  }

  const reglas = {
    normalizar, compactar, normalizarNombre, levenshtein, parecido, palabrasNombre, compararNombres,
    corregirPorPosicion, fechaReal, fechaTexto, mismaFecha, mismaFechaCorta, edadEn,
    ENTIDADES, digitoCurp, analizarCurp, resolverSiglo, buscarCurp, prefijoCurp,
    buscarClaveElector, digitoIcao, analizarMrz,
    buscarNombre, buscarFechaNacimiento, buscarSexo, buscarVigencia, buscarSeccion, buscarAnioRegistro,
    rasgosDelDocumento
  };

  if (typeof module === "object" && module.exports) module.exports = reglas;
  else (raiz.INE = raiz.INE || {}).reglas = reglas;
})(typeof window !== "undefined" ? window : globalThis);
