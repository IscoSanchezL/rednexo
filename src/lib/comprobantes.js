// Comprobantes de pago (cobro manual): lógica pura, sin Firebase ni React.
// El administrador del colegio sube una imagen del comprobante; el superadmin la revisa y renueva la licencia.
import { renovar, licenciaNueva, aMs } from "./licencia.js";

export const MEDIOS_COMPROBANTE = { nequi: "Nequi", daviplata: "Daviplata", llave: "Transferencia a llave" };
export const MAX_IMAGEN = 300000; // caracteres de la imagen en base64 (≈ 220 KB reales); las reglas aceptan hasta 400000
export const TIPOS_IMAGEN = ["image/jpeg", "image/png", "image/webp"];

/** Valida el formulario de subida. `f` = { medio, referencia, valor, imagen }. */
export function validarComprobante(f) {
  const errores = [];
  if (!MEDIOS_COMPROBANTE[f?.medio]) errores.push("Elige cómo pagaste (Nequi, Daviplata o llave).");
  const referencia = String(f?.referencia || "").trim().slice(0, 120);
  const bruto = String(f?.valor ?? "").replace(/[.\s$]/g, "").replace(",", ".");
  const valor = bruto === "" ? null : Number(bruto);
  if (valor !== null && (!Number.isFinite(valor) || valor <= 0 || !Number.isInteger(valor))) errores.push("El valor debe ser un número entero mayor que cero (o déjalo vacío).");
  const img = f?.imagen;
  if (typeof img !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(img)) errores.push("Adjunta la imagen del comprobante (foto o captura).");
  else if (img.length > MAX_IMAGEN) errores.push("La imagen es muy pesada. Intenta con otra captura.");
  return { ok: errores.length === 0, errores, datos: { medio: f?.medio, referencia, valor, imagen: img } };
}

/** Tamaño final (px) al reducir una imagen para que el lado mayor no pase de `max`. */
export function tamanoReducido(ancho, alto, max = 1280) {
  const m = Math.max(ancho, alto);
  if (!(m > 0)) return { ancho: 0, alto: 0 };
  const k = m > max ? max / m : 1;
  return { ancho: Math.max(1, Math.round(ancho * k)), alto: Math.max(1, Math.round(alto * k)) };
}

/**
 * Qué se registra al aprobar un comprobante: la licencia renovada y el pago.
 * Solo se necesita el valor para el registro del pago (si el comprobante no lo trae, el superadmin lo escribe).
 */
export function aprobacion({ comprobante, colegio, meses = 12, valor, ahora = Date.now() }) {
  const lic = colegio?.licencia ? renovar(colegio.licencia, meses, ahora) : licenciaNueva("basico", ahora, meses);
  const v = Number(String(valor ?? comprobante?.valor ?? "").replace(/[.\s$]/g, "").replace(",", "."));
  const errores = [];
  if (!Number.isFinite(v) || v <= 0 || !Number.isInteger(v)) errores.push("Escribe el valor recibido (entero, en pesos).");
  if (!Number.isInteger(Number(meses)) || Number(meses) < 1 || Number(meses) > 36) errores.push("Los meses deben ser un entero entre 1 y 36.");
  return { ok: errores.length === 0, errores, licencia: lic, valor: v, vence: aMs(lic.vence) };
}

/** Conteos para el aviso del superadmin. */
export function pendientes(lista) {
  return (lista || []).filter((c) => c.estado === "pendiente").length;
}

/** Texto de estado para el colegio. */
export const ESTADO_COMPROBANTE = { pendiente: "En revisión", aprobado: "Aprobado", rechazado: "Rechazado" };

/** Datos de pago tal como los guarda el superadmin (plataforma/pago). Devuelve las filas que se muestran al colegio. */
export function filasPago(datos) {
  const d = datos || {};
  const filas = [];
  if (d.nequi) filas.push(["Nequi", String(d.nequi)]);
  if (d.daviplata) filas.push(["Daviplata", String(d.daviplata)]);
  if (d.llave) filas.push(["Transferencia a llave", String(d.llave)]);
  return filas;
}
