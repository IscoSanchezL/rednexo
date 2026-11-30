// Emisión del recibo en Firestore. Número consecutivo y un solo recibo por pago (el id del recibo es el del pago).
import { doc, serverTimestamp } from "firebase/firestore";
import { crearRecibo } from "./recibo.js";

/**
 * Prepara el recibo dentro de una transacción: hace todas las lecturas y devuelve la función que escribe.
 * Firestore exige leer antes de escribir, así que llámala antes de la primera escritura de la transacción.
 */
export async function prepararRecibo(tx, db, { colegioId, colegioNombre, pagoId, pago, licencia, por }) {
  const ref = doc(db, "recibos", pagoId), contadorRef = doc(db, "plataforma", "recibos");
  const [actual, contador, empresa, legal] = await Promise.all([
    tx.get(ref), tx.get(contadorRef), tx.get(doc(db, "plataforma", "empresa")), tx.get(doc(db, "colegios", colegioId, "legal", "datos")),
  ]);
  if (actual.exists()) return { recibo: actual.data(), escribir: () => {} };
  const consecutivo = (contador.exists() ? contador.data().ultimo : 0) + 1;
  const recibo = crearRecibo({ consecutivo, colegioId, colegioNombre, pagoId, pago, licencia, empresa: empresa.exists() ? empresa.data() : {}, legal: legal.exists() ? legal.data() : {} });
  return {
    recibo,
    escribir: () => {
      tx.set(contadorRef, { ultimo: consecutivo });
      tx.set(ref, { ...recibo, creadoPor: por, creadoEn: serverTimestamp() });
    },
  };
}
