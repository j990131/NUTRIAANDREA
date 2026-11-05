/**
 * Recibe las solicitudes de cita de la página, las guarda en esta hoja de
 * cálculo y envía los datos por correo a CORREO_AVISOS.
 *
 * Instalación:
 * 1. Con la cuenta de Google donde quieras guardar las solicitudes, crea una
 *    hoja de cálculo en https://sheets.new
 * 2. En la hoja abre Extensiones > Apps Script, borra lo que haya y pega
 *    todo este archivo. Guarda.
 * 3. Elige Implementar > Nueva implementación > Aplicación web, con
 *    "Ejecutar como: Yo" y "Quién tiene acceso: Cualquier usuario".
 * 4. Autoriza los permisos y copia la URL que termina en /exec.
 * 5. En index.html sustituye PEGA_AQUI_LA_URL_DE_GOOGLE por esa URL.
 *
 * Si después cambias este código, publica una versión nueva en
 * Implementar > Administrar implementaciones.
 */

const CORREO_AVISOS = 'maria.otanez@uabc.edu.mx';
const NOMBRE_HOJA = 'Solicitudes';
const ENCABEZADOS = ['Fecha', 'Nombre', 'WhatsApp', 'Correo', 'Servicio', 'Modalidad', 'Días que no puede', 'Estado'];

function doGet() {
  return ContentService.createTextOutput('El formulario de citas está conectado.');
}

function doPost(e) {
  const p = e.parameter;

  // El campo trampa solo lo llenan los robots: se les responde bien y no se guarda nada.
  if (p.sitio_web) return responder(true);

  const solicitud = leerSolicitud(e);
  if (!solicitud) return responder(false);

  const bloqueo = LockService.getScriptLock();
  bloqueo.waitLock(10000);
  try {
    obtenerHoja().appendRow([
      new Date(),
      protegerCelda(solicitud.nombre),
      protegerCelda(solicitud.telefono),
      protegerCelda(solicitud.correo),
      protegerCelda(solicitud.servicio),
      protegerCelda(solicitud.modalidad),
      protegerCelda(solicitud.dias),
      'Nueva'
    ]);
  } finally {
    bloqueo.releaseLock();
  }

  // La solicitud ya está guardada: un fallo del correo no debe contarse como error.
  try {
    avisarPorCorreo(solicitud);
  } catch (error) {
    console.error(error);
  }

  return responder(true);
}

function leerSolicitud(e) {
  const p = e.parameter;
  const numero = limpiar(p.telefono, 25);
  const pais = limpiar(p.pais, 10);
  const correo = limpiar(p.correo, 254);
  const dias = (e.parameters.dias_no || []).map((dia) => limpiar(dia, 20)).join(', ');

  const solicitud = {
    nombre: limpiar(p.nombre, 120),
    telefono: pais === 'Otro' ? numero : `${pais} ${numero}`,
    correo: correo,
    servicio: limpiar(p.servicio, 80),
    modalidad: limpiar(p.modalidad, 40),
    dias: dias || 'Ninguno'
  };

  const completa = solicitud.nombre && numero && solicitud.servicio && solicitud.modalidad;
  const correoValido = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo);
  return completa && correoValido && p.consentimiento === 'si' ? solicitud : null;
}

function obtenerHoja() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const hoja = libro.getSheetByName(NOMBRE_HOJA) || libro.insertSheet(NOMBRE_HOJA);
  if (hoja.getLastRow() === 0) {
    hoja.appendRow(ENCABEZADOS);
    hoja.setFrozenRows(1);
  }
  return hoja;
}

function avisarPorCorreo(solicitud) {
  MailApp.sendEmail({
    to: CORREO_AVISOS,
    replyTo: solicitud.correo,
    subject: `Nueva solicitud de cita: ${solicitud.nombre}`,
    body: [
      `Nombre: ${solicitud.nombre}`,
      `WhatsApp: ${solicitud.telefono}`,
      `Correo: ${solicitud.correo}`,
      `Servicio: ${solicitud.servicio}`,
      `Modalidad: ${solicitud.modalidad}`,
      `Días que no puede: ${solicitud.dias}`
    ].join('\n')
  });
}

function limpiar(valor, maximo) {
  return String(valor || '').replace(/\s+/g, ' ').trim().slice(0, maximo);
}

// Evita que un texto que empieza con =, +, - o @ se ejecute como fórmula en la hoja.
function protegerCelda(valor) {
  return /^[=+\-@]/.test(valor) ? `'${valor}` : valor;
}

function responder(ok) {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: ok }))
    .setMimeType(ContentService.MimeType.JSON);
}
