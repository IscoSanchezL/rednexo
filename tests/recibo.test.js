import test from "node:test";
import assert from "node:assert/strict";
import { crearRecibo, renderReciboHTML, valorEnLetras, numeroRecibo } from "../src/lib/recibo.js";

const base = { consecutivo: 7, colegioId: "c1", colegioNombre: "Colegio Uno", pagoId: "p1", pago: { valor: 1200000, medio: "nequi", referencia: "<script>x</script>", fecha: Date.UTC(2026, 10, 29, 12) }, licencia: { plan: "basico", vence: Date.UTC(2027, 10, 29, 12), maxEstudiantes: 300 }, empresa: { razonSocial: "Persona Prueba", nit: "1-2", cedula: "999888" } };

test("número y datos del recibo", () => {
  const r = crearRecibo(base);
  assert.equal(numeroRecibo(7), "RP-00007");
  assert.equal(r.cliente.nombre, "Colegio Uno");
  assert.equal(JSON.stringify(r).includes("999888"), false, "la cédula del titular no se copia al recibo");
});
test("HTML: logo, aviso de que no es factura y texto escapado", () => {
  const h = renderReciboHTML(crearRecibo(base));
  assert.match(h, /data:image\/png;base64/);
  assert.match(h, /No es una factura de venta ni una factura electrónica/);
  assert.match(h, /&lt;script&gt;/);
  assert.equal(h.includes("<script>"), false);
});
test("valor en letras", () => {
  const casos = { 1: "Un peso m/cte", 100: "Cien pesos m/cte", 21000: "Veintiún mil pesos m/cte", 101000: "Ciento un mil pesos m/cte", 1000000: "Un millón de pesos m/cte", 1200000: "Un millón doscientos mil pesos m/cte", 2520000: "Dos millones quinientos veinte mil pesos m/cte", 21000031: "Veintiún millones treinta y un pesos m/cte" };
  for (const [n, t] of Object.entries(casos)) assert.equal(valorEnLetras(n), t);
  assert.equal(valorEnLetras(0), "");
});
