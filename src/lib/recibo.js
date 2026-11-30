// Recibo de pago de la licencia: lógica pura (sin Firebase ni React). No es una factura.
import { aMs, PLANES } from "./licencia.js";
import { MEDIOS_PAGO } from "./gestion.js";
import { escapeHtml } from "./contrato.js";
import { LOGO_DATA_URI } from "./logoData.js";

export const numeroRecibo = (n) => "RP-" + String(n).padStart(5, "0");

/** Foto fija de los datos en el momento de emitir: el recibo no cambia aunque luego cambien los datos. */
export function crearRecibo({ consecutivo, colegioId, colegioNombre, pagoId, pago, licencia, legal = {}, empresa = {} }) {
  const t = (v) => String(v ?? "").trim();
  return {
    consecutivo, numero: numeroRecibo(consecutivo), colegioId, pagoId,
    vendedor: { nombre: t(empresa.razonSocial), nit: t(empresa.nit), establecimiento: t(empresa.establecimiento), ciudad: t(empresa.ciudad), direccion: t(empresa.direccion), correo: t(empresa.correo), telefono: t(empresa.telefono) },
    cliente: { nombre: t(legal.razonSocial) || t(colegioNombre) || colegioId, nit: t(legal.nit), ciudad: t(legal.ciudad), direccion: t(legal.direccion), correo: t(legal.correo) },
    plan: licencia?.plan || "", maxEstudiantes: Number(licencia?.maxEstudiantes) || 0, vence: aMs(licencia?.vence),
    valor: Number(pago.valor), medio: t(pago.medio), referencia: t(pago.referencia), fechaPago: aMs(pago.fecha),
  };
}

const UNIDADES = ["", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce", "trece", "catorce", "quince", "dieciséis", "diecisiete", "dieciocho", "diecinueve", "veinte", "veintiún", "veintidós", "veintitrés", "veinticuatro", "veinticinco", "veintiséis", "veintisiete", "veintiocho", "veintinueve"];
const DECENAS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const CENTENAS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];
function letras(n) {
  if (n < 30) return UNIDADES[n];
  if (n < 100) return DECENAS[Math.floor(n / 10)] + (n % 10 ? " y " + UNIDADES[n % 10] : "");
  if (n === 100) return "cien";
  if (n < 1000) return `${CENTENAS[Math.floor(n / 100)]} ${letras(n % 100)}`.trim();
  const [base, uno, varios] = n < 1e6 ? [1000, "mil", "mil"] : [1e6, "un millón", "millones"];
  const q = Math.floor(n / base);
  return `${q === 1 ? uno : `${letras(q)} ${varios}`} ${letras(n % base)}`.trim();
}
/** Valor entero en letras, en pesos colombianos. */
export function valorEnLetras(valor) {
  const n = Math.trunc(Number(valor));
  if (!(n > 0) || n >= 1e12) return "";
  const de = n >= 1e6 && n % 1e6 === 0 ? " de" : "";
  const t = `${letras(n)}${de} ${n === 1 ? "peso" : "pesos"} m/cte`;
  return t[0].toUpperCase() + t.slice(1);
}

const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO");
const fecha = (ms) => ms ? new Date(ms).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" }) : "—";

/** HTML completo del recibo, listo para imprimir o guardar como PDF (tamaño carta o A4). */
export function renderReciboHTML(r) {
  const e = escapeHtml;
  const dato = (k, v) => v ? `<div class="d"><span>${k}</span>${e(v)}</div>` : "";
  const parte = (titulo, x) => `<div class="parte"><h3>${titulo}</h3><div class="nombre">${e(x.nombre || "—")}</div>${dato("NIT", x.nit)}${dato("Establecimiento", x.establecimiento)}${dato("Dirección", [x.direccion, x.ciudad].filter(Boolean).join(", "))}${dato("Correo", x.correo)}${dato("Teléfono", x.telefono)}</div>`;
  const plan = PLANES[r.plan]?.label || r.plan || "—";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Recibo ${e(r.numero)}</title><style>
  @page{size:auto;margin:12mm}
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{margin:0;padding:24px;background:#eef2f9;font-family:'Segoe UI',system-ui,Arial,sans-serif;color:#0d1730;font-size:12px;line-height:1.45}
  .hoja{max-width:720px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 10px 40px rgba(13,23,48,.12)}
  .franja{height:8px;background:linear-gradient(90deg,#0d1730,#0654f4 55%,#18b4ff)}
  .cuerpo{padding:30px 38px 26px}
  header{display:flex;justify-content:space-between;align-items:center;gap:20px;flex-wrap:wrap}
  header img{width:250px;max-width:100%;height:auto}
  .num{text-align:right}.num small{display:block;letter-spacing:.18em;color:#5b6784;font-weight:700;font-size:10px}
  .num b{font-size:24px;color:#0654f4}
  .total{margin:24px 0;padding:18px 22px;border-radius:12px;background:linear-gradient(120deg,#0d1730,#0a3b9e);color:#fff;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}
  .total small{display:block;opacity:.75;font-size:11px}.total .v{font-size:32px;font-weight:800}
  .sello{border:2px solid #5ee6a8;color:#5ee6a8;border-radius:999px;padding:7px 16px;font-weight:800;letter-spacing:.08em;font-size:11px}
  .partes{display:grid;grid-template-columns:1fr 1fr;gap:16px}
  .parte{border:1px solid #dfe6f3;border-radius:12px;padding:14px 16px;overflow-wrap:anywhere}
  h3{margin:0 0 6px;color:#0654f4;font-size:10px;letter-spacing:.16em;text-transform:uppercase}
  .nombre{font-weight:700;font-size:13.5px;margin-bottom:4px}.d span{color:#5b6784;margin-right:5px}.d span:after{content:":"}
  table{width:100%;border-collapse:collapse;margin:18px 0}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #e7ecf6;vertical-align:top;overflow-wrap:anywhere}
  th{width:34%;color:#5b6784;font-weight:600}
  .nota{background:#f2f6ff;border-left:4px solid #0654f4;border-radius:6px;padding:10px 14px;font-size:11px}
  footer{text-align:center;color:#5b6784;font-size:10.5px;margin-top:20px}
  @media(max-width:560px){.partes{grid-template-columns:1fr}.cuerpo{padding:20px}}
  @media print{body{background:#fff;padding:0}.hoja{box-shadow:none;max-width:none;border:1px solid #dfe6f3}.partes{grid-template-columns:1fr 1fr}.parte,.total,table{break-inside:avoid}}
  </style></head><body><div class="hoja"><div class="franja"></div><div class="cuerpo">
  <header><img src="${LOGO_DATA_URI}" alt="RedNexo by Iskonex"><div class="num"><small>RECIBO DE PAGO</small><b>${e(r.numero)}</b></div></header>
  <div class="total"><div><small>Valor recibido</small><div class="v">${cop(r.valor)} COP</div><small>${e(valorEnLetras(r.valor))}</small></div><div class="sello">✓ PAGO VERIFICADO</div></div>
  <div class="partes">${parte("Recibido por", r.vendedor)}${parte("Cliente", r.cliente)}</div>
  <table>
    <tr><th>Concepto</th><td>Licencia de uso de RedNexo · Plan ${e(plan)}</td></tr>
    <tr><th>Capacidad</th><td>${r.maxEstudiantes ? `Hasta ${e(r.maxEstudiantes)} estudiantes` : "Sin tope definido"}</td></tr>
    <tr><th>Licencia habilitada hasta</th><td><b>${fecha(r.vence)}</b></td></tr>
    <tr><th>Medio de pago</th><td>${e(MEDIOS_PAGO[r.medio] || r.medio || "—")}</td></tr>
    <tr><th>Referencia del soporte</th><td>${e(r.referencia || "—")}</td></tr>
    <tr><th>Fecha de registro del pago</th><td>${fecha(r.fechaPago)}</td></tr>
  </table>
  <div class="nota">Este documento es una constancia de pago. <b>No es una factura de venta ni una factura electrónica.</b> El vendedor no es responsable del impuesto sobre las ventas (IVA).</div>
  <footer>Gracias por confiar en RedNexo · by Iskonex</footer>
  </div></div></body></html>`;
}
