// Comprobantes de pago y datos de pago: quién puede subir, leer y revisar.
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, addDoc, collection, query, where, serverTimestamp, Timestamp } from "firebase/firestore";

let env;
const ROOT = "franksanlo@gmail.com";
const as = (email) => env.authenticatedContext(email, { email, email_verified: true }).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const DIA = 86400000;
before(async () => { env = await initializeTestEnvironment({ projectId: "rednexo-test-comprobantes", firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 } }); });
after(async () => { await env.cleanup(); });

const ESCENARIOS = { vigente: 100, gracia: -2, bloqueado: -40 };
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    for (const [cid, dias] of Object.entries(ESCENARIOS)) {
      await setDoc(doc(db, `colegios/${cid}`), { nombre: cid, licencia: { plan: "basico", vence: Timestamp.fromMillis(Date.now() + dias * DIA) } });
      await setDoc(doc(db, `colegios/${cid}/miembros/admin@${cid}.co`), { email: `admin@${cid}.co`, role: "admin", status: "active" });
      await setDoc(doc(db, `colegios/${cid}/miembros/psi@${cid}.co`), { email: `psi@${cid}.co`, role: "psychologist", status: "active" });
    }
    await setDoc(doc(db, "colegios/suspendido"), { nombre: "s", estado: "suspendido", licencia: { plan: "basico", vence: Timestamp.fromMillis(Date.now() + 100 * DIA) } });
    await setDoc(doc(db, "colegios/suspendido/miembros/admin@suspendido.co"), { email: "admin@suspendido.co", role: "admin", status: "active" });
  });
});
const IMG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const comp = (cid, extra = {}) => ({ colegioId: cid, colegioNombre: cid, medio: "nequi", referencia: "M1", imagen: IMG, estado: "pendiente", subidoPor: `admin@${cid}.co`, creadoEn: serverTimestamp(), ...extra });
const sembrar = async (id, cid, extra = {}) => env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), `comprobantes/${id}`), { ...comp(cid), creadoEn: Timestamp.now(), ...extra }); });

test("el administrador sube su comprobante, también con la licencia en solo lectura o bloqueada (para poder pagar)", async () => {
  for (const cid of ["vigente", "gracia", "bloqueado"]) await assertSucceeds(addDoc(collection(as(`admin@${cid}.co`), "comprobantes"), comp(cid)));
  await assertSucceeds(addDoc(collection(as("admin@vigente.co"), "comprobantes"), comp("vigente", { valor: 1200000 })));
});
test("no lo suben: psicólogo, ajeno, sin sesión, colegio suspendido ni a nombre de otro colegio", async () => {
  await assertFails(addDoc(collection(as("psi@vigente.co"), "comprobantes"), comp("vigente", { subidoPor: "psi@vigente.co" })));
  await assertFails(addDoc(collection(as("admin@gracia.co"), "comprobantes"), comp("vigente")));
  await assertFails(addDoc(collection(as("admin@vigente.co"), "comprobantes"), comp("gracia")));
  await assertFails(addDoc(collection(anon(), "comprobantes"), comp("vigente")));
  await assertFails(addDoc(collection(as("admin@suspendido.co"), "comprobantes"), comp("suspendido")));
});
test("el comprobante se valida: estado pendiente, medio válido, imagen razonable, solo campos conocidos, firmado por quien lo sube", async () => {
  const db = as("admin@vigente.co");
  await assertFails(addDoc(collection(db, "comprobantes"), comp("vigente", { estado: "aprobado" })));
  await assertFails(addDoc(collection(db, "comprobantes"), comp("vigente", { medio: "efectivo" })));
  await assertFails(addDoc(collection(db, "comprobantes"), comp("vigente", { imagen: "" })));
  await assertFails(addDoc(collection(db, "comprobantes"), comp("vigente", { imagen: "http://x.co/a.png" })));
  await assertFails(addDoc(collection(db, "comprobantes"), comp("vigente", { imagen: "data:image/jpeg;base64," + "A".repeat(400001) })));
  await assertSucceeds(addDoc(collection(db, "comprobantes"), comp("vigente", { imagen: "data:image/jpeg;base64," + "A".repeat(390000) })));
  await assertFails(addDoc(collection(db, "comprobantes"), comp("vigente", { referencia: "x".repeat(121) })));
  await assertFails(addDoc(collection(db, "comprobantes"), comp("vigente", { valor: "mucho" })));
  await assertFails(addDoc(collection(db, "comprobantes"), comp("vigente", { subidoPor: "otro@x.co" })));
  await assertFails(addDoc(collection(db, "comprobantes"), comp("vigente", { revisadoPor: ROOT })));
  await assertFails(addDoc(collection(db, "comprobantes"), comp("vigente", { creadoEn: Timestamp.fromMillis(1) })));
});
test("lectura: el superadmin ve todos; el administrador solo los de su colegio y mientras su licencia permita leer", async () => {
  await sembrar("a", "vigente"); await sembrar("b", "gracia"); await sembrar("c", "bloqueado");
  await assertSucceeds(getDocs(query(collection(as(ROOT), "comprobantes"), where("estado", "==", "pendiente"))));
  await assertSucceeds(getDoc(doc(as(ROOT), "comprobantes/c")));
  await assertSucceeds(getDocs(query(collection(as("admin@vigente.co"), "comprobantes"), where("colegioId", "==", "vigente"))));
  await assertSucceeds(getDoc(doc(as("admin@gracia.co"), "comprobantes/b")));
  await assertFails(getDoc(doc(as("admin@vigente.co"), "comprobantes/b")), "de otro colegio");
  await assertFails(getDocs(collection(as("admin@vigente.co"), "comprobantes")), "sin filtrar: no puede listar todos");
  await assertFails(getDoc(doc(as("psi@vigente.co"), "comprobantes/a")));
  await assertFails(getDoc(doc(as("admin@bloqueado.co"), "comprobantes/c")), "bloqueado: puede subir pero no leer");
  await assertFails(getDoc(doc(anon(), "comprobantes/a")));
});
test("solo el superadmin aprueba, rechaza o borra", async () => {
  await sembrar("a", "vigente");
  await assertFails(updateDoc(doc(as("admin@vigente.co"), "comprobantes/a"), { estado: "aprobado" }));
  await assertFails(deleteDoc(doc(as("admin@vigente.co"), "comprobantes/a")));
  await assertFails(updateDoc(doc(as("psi@vigente.co"), "comprobantes/a"), { estado: "aprobado" }));
  await assertSucceeds(updateDoc(doc(as(ROOT), "comprobantes/a"), { estado: "aprobado", revisadoPor: ROOT }));
  await assertSucceeds(deleteDoc(doc(as(ROOT), "comprobantes/a")));
});
test("plataforma/pago: cualquier sesión lee los datos de pago; solo el superadmin los escribe; empresa sigue privada", async () => {
  await assertSucceeds(setDoc(doc(as(ROOT), "plataforma/pago"), { nequi: "1", daviplata: "2", llave: "@x" }));
  await assertSucceeds(getDoc(doc(as("admin@bloqueado.co"), "plataforma/pago")));
  await assertSucceeds(getDoc(doc(as("psi@vigente.co"), "plataforma/pago")));
  await assertFails(getDoc(doc(anon(), "plataforma/pago")));
  await assertFails(setDoc(doc(as("admin@vigente.co"), "plataforma/pago"), { nequi: "9" }));
  await assertFails(getDoc(doc(as("admin@vigente.co"), "plataforma/empresa")));
});
test("renovar el colegio (lo hace el superadmin al aprobar) reabre al instante al administrador", async () => {
  await assertFails(getDoc(doc(as("admin@bloqueado.co"), "colegios/bloqueado/students/1")));
  await assertSucceeds(updateDoc(doc(as(ROOT), "colegios/bloqueado"), { "licencia.vence": Timestamp.fromMillis(Date.now() + 365 * DIA) }));
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), "colegios/bloqueado/students/1"), { id: "1", name: "Ana", group: "5A" }); });
  await assertSucceeds(getDoc(doc(as("admin@bloqueado.co"), "colegios/bloqueado/students/1")));
});
