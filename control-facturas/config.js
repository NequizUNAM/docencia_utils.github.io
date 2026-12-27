/* =========================================================================
   CONTROL DE FACTURAS · config.js
   -------------------------------------------------------------------------
   Ajustes de la app (antes estaban al inicio de app.js).
   ⚠ Este archivo es público en GitHub Pages: no escribas contraseñas en
     texto. Aquí solo van sus códigos SHA-256. Los PDF y los datos están
     protegidos por la cuenta de Google y por con quién se comparte la carpeta.
   ========================================================================= */
window.CF_CONFIG = {
  APP_NAME: 'Control de Facturas',

  /** Súbelo cada vez que cambies templates.html (evita usar copia vieja en caché). */
  VERSION: '23',

  /**
   * SHA-256 de la contraseña de desbloqueo.
   * Para cambiarla: Ajustes → "Cambiar contraseña" genera el código a pegar aquí.
   */
  PASSWORD_SHA256: '',

  /**
   * SHA-256 de la contraseña de SOLO LECTURA (vacío = sin acceso de lectura).
   * Quien entra con ella se conecta con SU cuenta de Google y la app encuentra
   * sola la carpeta "Control Facturas" que le compartiste en Drive. No puede
   * agregar, editar ni borrar. La contraseña se la das tú; la app no la muestra.
   */
  READONLY_PASSWORD_SHA256: '',
  /**
   * GASTOS · tipos de factura (columna "Tipo Factura" de tu Excel).
   *   iva: '16'      → subtotal = monto / 1.16 ; IVA = monto − subtotal
   *   iva: 'exento'  → subtotal = monto ; IVA = 0 (honorarios médicos)
   *   cuenta: false  → no suma (nómina, banco, no aplica)
   * Puedes agregar tipos nuevos aquí.
   */
  TIPOS_GASTO: [
    { tipo: 'GASTOS EN GENERAL', iva: '16' },
    { tipo: 'EQUIPO DE OFICINA', iva: '16' },
    { tipo: 'GASTOS MEDICOS', iva: 'exento' },
    { tipo: 'NOMINA', cuenta: false },
    { tipo: 'BANCO', cuenta: false },
    { tipo: 'NO APLICA', cuenta: false }
  ],
  /** Reglas por nombre del emisor (de tu macro ResaltarCriterios) */
  REGLAS_GASTO: [
    { texto: 'universidad', tipo: 'NOMINA' },
    { texto: 'gobernacion', tipo: 'NOMINA' },
    { texto: 'impulso', tipo: 'NOMINA' }
  ],
  /** BANCO · diferencia máxima (pesos) que usaba la conciliación automática.
   *  Ya no se usa: desde la v20 no hay vínculo automático banco→factura;
   *  el vínculo se hace a mano en Banco → "Vincular factura". */
  TOLERANCIA_BANCO: 1.00,

  /** Minutos sin uso antes de bloquear la app. */
  AUTO_LOCK_MINUTES: 15,

  /**
   * ID de cliente OAuth de Google Cloud (tipo "Aplicación web").
   * Vacío = la app guarda todo sólo en este navegador.
   * Pasos: console.cloud.google.com → habilitar "Google Drive API" →
   * pantalla de consentimiento (agrega tu correo como usuario de prueba) →
   * Credenciales → ID de cliente OAuth → Aplicación web → en "Orígenes de
   * JavaScript autorizados" pon https://TU-USUARIO.github.io
   */
  GOOGLE_CLIENT_ID: '283041748014-l5okmhe1f1ff8o0b19klfu90035napjj.apps.googleusercontent.com',

  /** Carpeta que se crea en tu Drive. */
  DRIVE_ROOT_FOLDER: 'Control Facturas',

  /** Nombre de archivos:  053_XAXX010101000_03124.pdf / .xml */
  RFC_EMISOR: 'XAXX010101000',   // se usa si el XML no trae el RFC del emisor
  SEQ_DIGITS: 3,                 // 53 → 053

  /** Texto de la marca de agua que se pone al PDF de la factura cobrada. */
  WATERMARK_TEXT: 'FACTURADO',

  /** Valores iniciales del desglose (en %). */
  IVA_DEFAULT: 16,
  RET_ISR_DEFAULT: 10,       // honorarios UNAM: 10 %  (RESICO: 1.25)
  /**
   * Retención de IVA. Tu factura timbrada usa la tasa exacta 10.67 %
   * (11,075 × 0.1067 = 1,181.70 → total 10,557.80). La solicitud de la UNAM
   * usa 2/3 del IVA (1,181.33 → 10,558.17); por eso el total puede diferir
   * unos centavos y la app usa el cálculo del SAT.
   */
  RET_IVA_DEFAULT: 10.67,

  /** Idioma del OCR para PDF escaneados o fotos (tesseract.js). */
  OCR_LANG: 'spa',

  /**
   * Datos para facturar a la UNAM (tomados de tu factura y tu complemento timbrados).
   * Se usan como valores por defecto y en el botón "Datos para facturar".
   */
  EMISOR: {
    rfc: 'XAXX010101000',
    nombre: 'PEDRO ERNESTO NEQUIZ MEDINA',
    cp: '56340',
    regimen: '612 · Personas Físicas con Actividades Empresariales y Profesionales'
  },
  RECEPTOR: {
    rfc: 'UNA2907227Y5',
    nombre: 'UNIVERSIDAD NACIONAL AUTONOMA DE MEXICO',
    cp: '04510',
    regimen: '603 · Personas Morales con Fines no Lucrativos',
    usoCfdi: 'G03 · Gastos en general'
  },
  /** Factura de ingreso a la UNAM (honorarios por actividad) */
  FACTURA: {
    tipo: 'I · Ingreso', moneda: 'MXN · Peso Mexicano', formaPago: '99 · Por definir',
    metodoPago: 'PPD · Pago en parcialidades o diferido', exportacion: '01 · No aplica',
    claveProdServ: '86101601', cantidad: '1', claveUnidad: 'ACT', unidad: 'Actividad',
    objetoImp: '02 · Sí objeto de impuesto',
    tasaIva: '0.160000', tasaRetIva: '0.106700', tasaRetIsr: '0.100000'
  },
  /** Complemento de pago (REP 2.0), tomado de tu complemento timbrado */
  COMPLEMENTO: {
    tipo: 'P · Pago', usoCfdi: 'CP01 · Pagos', claveProdServ: '84111506', cantidad: '1', claveUnidad: 'ACT',
    descripcion: 'Pago', valorUnitario: '0', objetoImp: '01 · No objeto de impuesto', moneda: 'XXX',
    version: '2.0', formaPago: '03 · Transferencia electrónica de fondos', monedaPago: 'MXN · Peso Mexicano', tipoCambio: '1',
    objetoImpDR: '02 · Sí objeto de impuesto'
  }
};
