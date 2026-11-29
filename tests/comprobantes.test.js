import test from "node:test";
import assert from "node:assert/strict";
import { validarComprobante, tamanoReducido, aprobacion, pendientes, filasPago, MAX_IMAGEN } from "../src/lib/comprobantes.js";

const IMG = "data:image/jpeg;base64,/9j/4AAQ";
const T0 = Date.UTC(2026, 5, 1), DIA = 86400000;

test("valida el comprobante: medio, imagen y valor opcional", () => {
  assert.equal(validarComprobante({ medio: "nequi", imagen: IMG }).ok, true);
  assert.equal(validarComprobante({ medio: "nequi", imagen: IMG, valor: "1.200.000", referencia: " M123 " }).datos.valor, 1200000);
  assert.equal(validarComprobante({ medio: "nequi", imagen: IMG, referencia: " M123 " }).datos.referencia, "M123");
  assert.equal(validarComprobante({ medio: "nequi", imagen: IMG }).datos.valor, null);
  assert.equal(validarComprobante({ medio: "cheque", imagen: IMG }).ok, false);
  assert.equal(validarComprobante({ medio: "llave" }).ok, false);
  assert.equal(validarComprobante({ medio: "llave", imagen: "http://x/y.png" }).ok, false);
  assert.equal(validarComprobante({ medio: "daviplata", imagen: IMG, valor: "-5" }).ok, false);
  assert.equal(validarComprobante({ medio: "daviplata", imagen: IMG, valor: "abc" }).ok, false);
  assert.equal(validarComprobante({ medio: "daviplata", imagen: "data:image/jpeg;base64," + "A".repeat(MAX_IMAGEN) }).ok, false);
});
test("reducir imagen: conserva la proporción y no agranda", () => {
  assert.deepEqual(tamanoReducido(4000, 2000, 1280), { ancho: 1280, alto: 640 });
  assert.deepEqual(tamanoReducido(800, 600, 1280), { ancho: 800, alto: 600 });
  assert.deepEqual(tamanoReducido(0, 0), { ancho: 0, alto: 0 });
});
test("aprobar: renueva sumando al vencimiento si sigue vigente, o desde hoy si ya venció", () => {
  const colegio = { licencia: { plan: "basico", vence: T0 + 3 * DIA, maxEstudiantes: 300 } };
  const a = aprobacion({ comprobante: { valor: 1200000 }, colegio, meses: 12, ahora: T0 });
  assert.equal(a.ok, true); assert.equal(a.valor, 1200000); assert.equal(a.vence, Date.UTC(2027, 5, 4)); assert.equal(a.licencia.plan, "basico");
  const vencido = { licencia: { plan: "basico", vence: T0 - 10 * DIA } };
  assert.equal(aprobacion({ comprobante: {}, colegio: vencido, valor: "1.000.000", ahora: T0 }).vence, Date.UTC(2027, 5, 1));
  assert.equal(aprobacion({ comprobante: {}, colegio: vencido, ahora: T0 }).ok, false, "sin valor no se aprueba");
  assert.equal(aprobacion({ comprobante: { valor: 5 }, colegio: vencido, meses: 0, ahora: T0 }).ok, false);
  assert.equal(aprobacion({ comprobante: { valor: 5 }, colegio: {}, ahora: T0 }).ok, true, "colegio sin licencia: crea una");
});
test("pendientes y datos de pago", () => {
  assert.equal(pendientes([{ estado: "pendiente" }, { estado: "aprobado" }, { estado: "pendiente" }]), 2);
  assert.equal(pendientes(undefined), 0);
  assert.deepEqual(filasPago({ nequi: "1", daviplata: "", llave: "@x" }), [["Nequi", "1"], ["Transferencia a llave", "@x"]]);
  assert.deepEqual(filasPago(null), []);
});
