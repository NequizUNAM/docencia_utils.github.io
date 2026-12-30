/* Pruebas de reglas.js y auditor.js con datos FICTICIOS inventados aquí.
   Ninguna CURP, clave o nombre de este archivo es de una persona real.
   Ejecutar: node pruebas/ine/reglas.test.js */
"use strict";
const assert = require("node:assert/strict");
const R = require("../../js/ine/reglas.js");
const A = require("../../js/ine/auditor.js");

let pasaron = 0;
function prueba(nombre, fn) {
  try { fn(); pasaron++; console.log("✓", nombre); }
  catch (e) { console.error("✗", nombre, "\n ", e.message); process.exitCode = 1; }
}

/* --- Datos ficticios --- */
function curpFicticia(base17) { return base17 + R.digitoCurp(base17); }
const CURP = curpFicticia("ZEPQ950312MDFXRL0");           // «Zeta Pérez Quimera Lu», inventada
const CURP_2000 = curpFicticia("XOWA050708HMCXLRA");      // nacida en 2005 (homoclave letra)

function lineaMrz2(nac, sexo, vence) {
  const d = c => String(R.digitoIcao(c));
  return nac + d(nac) + sexo + vence + d(vence) + "MEX" + "<<<<<<<<<<<";
}
function mrzFicticio({ nac = "950312", sexo = "F", vence = "301231", nombre = "ZETA<PEREZ<<QUIMERA<LU" } = {}) {
  const doc = "123456789";
  let l1 = "IDMEX" + doc + R.digitoIcao(doc) + "<<" + "0000000000000";
  l1 = (l1 + "<".repeat(30)).slice(0, 30);
  let l2 = lineaMrz2(nac, sexo, vence);
  l2 = (l2 + "<".repeat(30)).slice(0, 29);
  const compuesto = l1.slice(5, 30) + l2.slice(0, 7) + l2.slice(8, 15) + l2.slice(18, 29);
  l2 += R.digitoIcao(compuesto);
  const l3 = (nombre + "<".repeat(30)).slice(0, 30);
  return [l1, l2, l3].join("\n");
}

const FRENTE = `INSTITUTO NACIONAL ELECTORAL
MÉXICO CREDENCIAL PARA VOTAR
NOMBRE
ZETA
PÉREZ
QUIMERA LU
DOMICILIO
C FICTICIA 00
CLAVE DE ELECTOR ZTPRQM95031209M000
CURP ${CURP} AÑO DE REGISTRO 2013 01
FECHA DE NACIMIENTO 12/03/1995 SECCIÓN 0000 VIGENCIA 2020 - 2030
SEXO M`;

/* --- reglas --- */
prueba("dígito verificador de CURP usa el diccionario de RENAPO (Ñ entre N y O)", () => {
  assert.equal(R.analizarCurp(CURP).digito, true);
  const mala = CURP.slice(0, 17) + ((Number(CURP[17]) + 1) % 10);
  assert.equal(R.analizarCurp(mala).digito, false);
});

prueba("CURP del 2000 en adelante: la homoclave letra da el siglo", () => {
  const a = R.analizarCurp(CURP_2000);
  assert.equal(a.fecha.anio, 2005);
  assert.equal(a.entidadValida, true);
});

prueba("corrige confusiones de OCR por posición (O↔0, I↔1, S↔5)", () => {
  const leida = CURP.slice(0, 4) + "95O3I2" + CURP.slice(10); // O e I donde van dígitos
  const r = R.buscarCurp(`CURP ${leida}`);
  assert.equal(r.valor, CURP);
  assert.equal(r.cambios, 2);
});

prueba("siglo: «O» leída en lugar de 0 en la homoclave", () => {
  const leida = CURP.slice(0, 16) + "O" + CURP[17];      // nacida en 1995, homoclave 0
  assert.equal(R.buscarCurp(`CURP ${leida}`).valor, CURP);
  const c2000 = CURP_2000.slice(0, 16) + "4" + CURP_2000[17]; // A leída como 4
  assert.equal(R.resolverSiglo(c2000, 2026), CURP_2000);
});

prueba("fecha imposible en CURP", () => {
  const c = curpFicticia("ZEPQ950231MDFXRL0"); // 31 de febrero
  assert.equal(R.analizarCurp(c).fechaValida, false);
});

prueba("lee el frente: nombre, fecha, sexo, vigencia, clave", () => {
  const n = R.buscarNombre(FRENTE);
  assert.equal(n.paterno, "ZETA");
  assert.equal(n.materno, "PEREZ");
  assert.equal(n.nombres, "QUIMERA LU");
  assert.deepEqual(R.buscarFechaNacimiento(FRENTE), { dia: 12, mes: 3, anio: 1995 });
  assert.equal(R.buscarSexo(FRENTE), "M");
  assert.deepEqual(R.buscarVigencia(FRENTE), { desde: 2020, hasta: 2030 });
  assert.equal(R.buscarClaveElector(FRENTE).valor, "ZTPRQM95031209M000");
  assert.equal(R.prefijoCurp(n.paterno, n.materno, n.nombres), "ZEPQ");
});

prueba("MRZ: dígitos de control y datos", () => {
  const m = R.analizarMrz(mrzFicticio());
  assert.ok(m.controles.length === 4 && m.controles.every(x => x.ok), JSON.stringify(m.controles));
  assert.equal(m.sexo, "M");
  assert.equal(m.vence.anio, 2030);
  assert.equal(m.nombre.apellidos, "ZETA PEREZ");
});

prueba("MRZ con « y espacios del OCR", () => {
  const sucia = mrzFicticio().replace(/<</g, "«").replace(/MEX/g, "M E X").replace("IDMEX", "1DMEX");
  const m = R.analizarMrz(sucia);
  assert.ok(m.controles.every(x => x.ok));
});

prueba("MRZ alterado: el control de nacimiento falla", () => {
  const t = mrzFicticio().split("\n");
  t[1] = "950313" + t[1].slice(6); // cambian el día y dejan el dígito viejo
  const m = R.analizarMrz(t.join("\n"));
  assert.equal(m.controles.find(x => x.campo === "Fecha de nacimiento").ok, false);
});

prueba("nombres sin importar el orden", () => {
  assert.ok(R.compararNombres("ZETA PEREZ QUIMERA LU", "Quimera Lu Zeta Pérez").porcentaje >= 95);
  assert.ok(R.compararNombres("ZETA PEREZ QUIMERA LU", "Omega Ruiz Ana").porcentaje < 40);
});

/* --- auditor --- */
function camposDe(frente, reverso) {
  const curp = R.buscarCurp(frente + "\n" + reverso);
  const clave = R.buscarClaveElector(frente);
  return {
    nombre: { valor: R.buscarNombre(frente) },
    curp: curp && { valor: curp.valor, cambios: curp.cambios },
    clave: clave && { valor: clave.valor, fecha: clave.fecha, sexo: clave.sexo },
    fechaNacimiento: { valor: R.buscarFechaNacimiento(frente) },
    sexo: { valor: R.buscarSexo(frente) },
    vigencia: { valor: R.buscarVigencia(frente) },
    mrz: { valor: R.analizarMrz(reverso) },
    rasgos: R.rasgosDelDocumento(frente, reverso)
  };
}
const HOY = new Date(2026, 11, 30);

prueba("credencial ficticia consistente: sin fallas", () => {
  const r = A.auditar({ campos: camposDe(FRENTE, mrzFicticio()), registro: { nombre: "Quimera Lu Zeta Pérez", curp: CURP }, hoy: HOY });
  const fallas = r.verificaciones.filter(v => v.estado === "falla");
  assert.equal(fallas.length, 0, JSON.stringify(fallas, null, 1));
  assert.ok(r.resumen.ok >= 12, JSON.stringify(r.resumen));
});

prueba("reverso de otra persona: fallan nacimiento y nombre", () => {
  const otro = mrzFicticio({ nac: "010101", sexo: "H", nombre: "OMEGA<RUIZ<<ANA" });
  const r = A.auditar({ campos: camposDe(FRENTE, otro), registro: { nombre: "Quimera Lu Zeta Pérez" }, hoy: HOY });
  const t = r.verificaciones.filter(v => v.estado === "falla").map(v => v.titulo);
  assert.ok(t.includes("Nacimiento: reverso y frente/CURP"), t.join(" | "));
  assert.ok(t.includes("Nombre: reverso y frente"), t.join(" | "));
});

prueba("datos que no concuerdan con el registro", () => {
  const r = A.auditar({ campos: camposDe(FRENTE, mrzFicticio()), registro: { nombre: "Omega Ruiz Ana", curp: CURP_2000 }, hoy: HOY });
  const t = r.verificaciones.filter(v => v.estado === "falla").map(v => v.titulo);
  assert.ok(t.includes("Nombre del registro") && t.includes("CURP del registro"), t.join(" | "));
});

prueba("CURP inventada (dígito mal) y fecha editada en el frente", () => {
  const curpMala = CURP.slice(0, 17) + ((Number(CURP[17]) + 3) % 10);
  const frente = FRENTE.replace(CURP, curpMala).replace("12/03/1995", "12/03/1998");
  const r = A.auditar({ campos: camposDe(frente, ""), hoy: HOY });
  const t = r.verificaciones.filter(v => v.estado === "falla").map(v => v.titulo);
  assert.ok(t.includes("Dígito verificador de la CURP"), t.join(" | "));
  assert.ok(t.includes("Nacimiento: frente y CURP"), t.join(" | "));
});

prueba("vencida y duplicado", () => {
  const frente = FRENTE.replace("2020 - 2030", "2014 - 2024");
  const r = A.auditar({ campos: camposDe(frente, ""), duplicados: [{ folio: "F-0001", que: "Misma CURP", fecha: Date.now() }], hoy: HOY });
  const t = r.verificaciones.filter(v => v.estado === "falla").map(v => v.titulo);
  assert.ok(t.includes("Vigencia") && t.includes("Ya visto en el folio F-0001"), t.join(" | "));
});

prueba("falla con dato dudoso se baja a revisar", () => {
  const curpMala = CURP.slice(0, 17) + ((Number(CURP[17]) + 3) % 10);
  const campos = camposDe(FRENTE.replace(CURP, curpMala), "");
  campos.curp.confianza = 40;
  const v = A.auditar({ campos, hoy: HOY }).verificaciones.find(x => x.titulo === "Dígito verificador de la CURP");
  assert.equal(v.estado, "alerta");
});

console.log(`\n${pasaron} pruebas pasaron.`);
