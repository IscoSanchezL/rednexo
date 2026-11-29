// Licencias: vigente → 1 día de gracia completo → 3 días de solo lectura → bloqueada. Calendario aplicado por las reglas del servidor.
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, serverTimestamp, Timestamp } from "firebase/firestore";

let env;
const ROOT = "franksanlo@gmail.com";
const as = (email) => env.authenticatedContext(email, { email, email_verified: true }).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const DIA = 86400000;
before(async () => { env = await initializeTestEnvironment({ projectId: "rednexo-test-licencia", firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 } }); });
after(async () => { await env.cleanup(); });

// Un colegio por escenario, con distinto vencimiento (relativo a hoy).
const ESCENARIOS = { vigente: 100, diagracia: -0.5, gracia: -2, bloqueado: -40 };
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    for (const [cid, dias] of Object.entries(ESCENARIOS)) {
      await setDoc(doc(db, `colegios/${cid}`), { nombre: cid, licencia: { plan: "basico", vence: Timestamp.fromMillis(Date.now() + dias * DIA), graciaDias: 15 } });
      await setDoc(doc(db, `colegios/${cid}/miembros/admin@${cid}.co`), { email: `admin@${cid}.co`, role: "admin", status: "active" });
      await setDoc(doc(db, `colegios/${cid}/miembros/psi@${cid}.co`), { email: `psi@${cid}.co`, role: "psychologist", status: "active" });
      await setDoc(doc(db, `colegios/${cid}/students/1`), { id: "1", name: "Ana", group: "5A" });
      await setDoc(doc(db, `colegios/${cid}/surveys/sv1`), { id: "sv1", status: "active", questions: [], rosterIds: ["1", "2"] });
    }
    // Colegio anterior al sistema de licencias: sin campo.
    await setDoc(doc(db, "colegios/antiguo"), { nombre: "antiguo" });
    await setDoc(doc(db, "colegios/antiguo/miembros/psi@antiguo.co"), { email: "psi@antiguo.co", role: "psychologist", status: "active" });
    await setDoc(doc(db, "colegios/antiguo/students/1"), { id: "1", name: "Ana", group: "5A" });
  });
});
const sub = () => ({ surveyId: "sv1", respondentId: "2", respondentName: "Beto", answers: { q: ["1"] }, submittedAt: serverTimestamp() });
const nuevoEst = { id: "9", name: "Zoe", group: "5A" };

test("vigente: lee y escribe; la encuesta pública recibe respuestas", async () => {
  await assertSucceeds(getDoc(doc(as("psi@vigente.co"), "colegios/vigente/students/1")));
  await assertSucceeds(setDoc(doc(as("psi@vigente.co"), "colegios/vigente/students/9"), nuevoEst));
  await assertSucceeds(setDoc(doc(anon(), "colegios/vigente/responses/sv1_2"), sub()));
});
test("día de gracia (vencida hace menos de 1 día): todavía lee y escribe", async () => {
  await assertSucceeds(getDoc(doc(as("psi@diagracia.co"), "colegios/diagracia/students/1")));
  await assertSucceeds(setDoc(doc(as("psi@diagracia.co"), "colegios/diagracia/students/9"), nuevoEst));
  await assertSucceeds(setDoc(doc(anon(), "colegios/diagracia/responses/sv1_2"), sub()));
});
test("solo lectura (de 1 a 4 días tras vencer): puede leer pero NO escribir; la encuesta pública deja de recibir", async () => {
  await assertSucceeds(getDoc(doc(as("psi@gracia.co"), "colegios/gracia/students/1")));
  await assertFails(setDoc(doc(as("psi@gracia.co"), "colegios/gracia/students/9"), nuevoEst));
  await assertFails(updateDoc(doc(as("admin@gracia.co"), "colegios/gracia/students/1"), { name: "X" }));
  await assertFails(setDoc(doc(as("admin@gracia.co"), "colegios/gracia/miembros/n@gracia.co"), { email: "n@gracia.co", role: "readonly", status: "active" }));
  await assertFails(setDoc(doc(anon(), "colegios/gracia/responses/sv1_2"), sub()));
  await assertFails(getDoc(doc(anon(), "colegios/gracia/surveys/sv1")));
});
test("bloqueado: ni leer ni escribir; el miembro aún puede ver su colegio (para el aviso)", async () => {
  await assertFails(getDoc(doc(as("psi@bloqueado.co"), "colegios/bloqueado/students/1")));
  await assertFails(setDoc(doc(as("psi@bloqueado.co"), "colegios/bloqueado/students/9"), nuevoEst));
  await assertFails(setDoc(doc(anon(), "colegios/bloqueado/responses/sv1_2"), sub()));
  const c = await assertSucceeds(getDoc(doc(as("psi@bloqueado.co"), "colegios/bloqueado")));
  if (!c.data().licencia) throw new Error("debe ver su licencia");
});
test("un miembro no puede alargar su propia licencia", async () => {
  for (const cid of ["vigente", "gracia", "bloqueado"]) {
    await assertFails(updateDoc(doc(as(`admin@${cid}.co`), `colegios/${cid}`), { licencia: { vence: Timestamp.fromMillis(Date.now() + 999 * DIA) } }));
  }
});
test("superadmin: entra siempre y renovar reabre al instante", async () => {
  await assertSucceeds(getDoc(doc(as(ROOT), "colegios/bloqueado/students/1")));
  await assertFails(getDoc(doc(as("psi@bloqueado.co"), "colegios/bloqueado/students/1")));
  await assertSucceeds(updateDoc(doc(as(ROOT), "colegios/bloqueado"), { "licencia.vence": Timestamp.fromMillis(Date.now() + 365 * DIA) }));
  await assertSucceeds(getDoc(doc(as("psi@bloqueado.co"), "colegios/bloqueado/students/1")));
  await assertSucceeds(setDoc(doc(as("psi@bloqueado.co"), "colegios/bloqueado/students/9"), nuevoEst));
});
test("sin licencia registrada: sin restricciones", async () => {
  await assertSucceeds(setDoc(doc(as("psi@antiguo.co"), "colegios/antiguo/students/9"), nuevoEst));
});
test("el graciaDias guardado en el colegio se ignora: el calendario es fijo", async () => {
  await env.withSecurityRulesDisabled(async (c) => { await updateDoc(doc(c.firestore(), "colegios/bloqueado"), { "licencia.graciaDias": 999 }); });
  await assertFails(getDoc(doc(as("psi@bloqueado.co"), "colegios/bloqueado/students/1")));
  await env.withSecurityRulesDisabled(async (c) => { await updateDoc(doc(c.firestore(), "colegios/gracia"), { "licencia.graciaDias": 0 }); });
  await assertSucceeds(getDoc(doc(as("psi@gracia.co"), "colegios/gracia/students/1")));
});
test("plataforma/planes: cualquier sesión lee, solo el superadmin escribe", async () => {
  await assertSucceeds(setDoc(doc(as(ROOT), "plataforma/planes"), { basico: { maxEstudiantes: 350, precio: 1300000 } }));
  await assertSucceeds(getDoc(doc(as("psi@vigente.co"), "plataforma/planes")));
  await assertFails(getDoc(doc(anon(), "plataforma/planes")));
  await assertFails(setDoc(doc(as("admin@vigente.co"), "plataforma/planes"), { basico: { maxEstudiantes: 1, precio: 1 } }));
});
test("gestión comercial (legal, pagos, historial, contratos) y datos de la empresa: solo superadmin", async () => {
  for (const sub of ["legal", "pagos", "historial", "contratos"]) {
    await assertSucceeds(setDoc(doc(as(ROOT), `colegios/vigente/${sub}/x`), { a: 1 }));
    await assertSucceeds(getDoc(doc(as(ROOT), `colegios/vigente/${sub}/x`)));
    for (const quien of ["admin@vigente.co", "psi@vigente.co"]) {
      await assertFails(getDoc(doc(as(quien), `colegios/vigente/${sub}/x`)));
      await assertFails(setDoc(doc(as(quien), `colegios/vigente/${sub}/y`), { a: 1 }));
    }
    await assertFails(getDoc(doc(anon(), `colegios/vigente/${sub}/x`)));
    await assertFails(getDoc(doc(as("admin@gracia.co"), `colegios/vigente/${sub}/x`)));
  }
  await assertSucceeds(setDoc(doc(as(ROOT), "plataforma/empresa"), { nit: "1" }));
  await assertSucceeds(getDoc(doc(as(ROOT), "plataforma/empresa")));
  await assertFails(getDoc(doc(as("admin@vigente.co"), "plataforma/empresa")));
  await assertFails(setDoc(doc(as("admin@vigente.co"), "plataforma/empresa"), { nit: "2" }));
});
test("eliminar una encuesta para siempre: admin y psicólogo borran sus respuestas y marcas; en gracia ya no", async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    for (const cid of ["vigente", "gracia"]) {
      await setDoc(doc(db, `colegios/${cid}/responses/sv1_1`), { surveyId: "sv1", respondentId: "1", respondentName: "Ana", answers: {} });
      await setDoc(doc(db, `colegios/${cid}/responseMarks/sv1_1`), { surveyId: "sv1", respondentId: "1" });
      await setDoc(doc(db, `colegios/${cid}/miembros/ro@${cid}.co`), { email: `ro@${cid}.co`, role: "readonly", status: "active" });
    }
  });
  await assertFails(deleteDoc(doc(as("ro@vigente.co"), "colegios/vigente/responses/sv1_1")));
  await assertFails(deleteDoc(doc(anon(), "colegios/vigente/responseMarks/sv1_1")));
  await assertFails(deleteDoc(doc(as("psi@gracia.co"), "colegios/gracia/responses/sv1_1")));
  await assertSucceeds(deleteDoc(doc(as("psi@vigente.co"), "colegios/vigente/responses/sv1_1")));
  await assertSucceeds(deleteDoc(doc(as("psi@vigente.co"), "colegios/vigente/responseMarks/sv1_1")));
});
test("explicaciones de las elecciones: se aceptan dentro del límite y se rechazan fuera de él", async () => {
  const con = (j) => ({ ...sub(), ...(j === undefined ? {} : { justificaciones: j }) });
  const pub = (id) => doc(anon(), `colegios/vigente/responses/sv1_${id}`);
  await assertSucceeds(setDoc(pub("2"), con({ "q|1": "Siempre me ayuda en clase" })));
  // máximo permitido: 60 explicaciones de 280 caracteres
  const maximo = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`q${i}|1`, "x".repeat(280)]));
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), "colegios/vigente/surveys/sv1"), { id: "sv1", status: "active", questions: [], rosterIds: ["1", "2", "3", "4", "5", "6"] }); });
  await assertSucceeds(setDoc(pub("3"), { ...sub(), respondentId: "3", justificaciones: maximo }));
  await assertFails(setDoc(pub("4"), { ...sub(), respondentId: "4", justificaciones: { ...maximo, extra: "y" } }));                       // 61 entradas
  await assertFails(setDoc(pub("5"), { ...sub(), respondentId: "5", justificaciones: { "q|1": "z".repeat(20000) } }));                    // un texto enorme
  await assertFails(setDoc(pub("6"), { ...sub(), respondentId: "6", justificaciones: "no soy un mapa" }));
  await assertFails(setDoc(pub("6"), { ...sub(), respondentId: "6", justificaciones: { "q|1": { a: 1 } } }));                               // valor que no es texto (el lector además ignora todo lo que no sea texto)
  await assertFails(setDoc(pub("6"), { ...sub(), respondentId: "6", otroCampo: "x" }));                                                    // sigue sin aceptar campos extra
  // lo de siempre sigue funcionando sin el campo
  await assertSucceeds(setDoc(pub("6"), { ...sub(), respondentId: "6" }));
});
test("preguntas abiertas: el texto libre se acepta dentro del límite y se rechaza fuera de él", async () => {
  const pub = (id) => doc(anon(), `colegios/vigente/responses/sv1_${id}`);
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), "colegios/vigente/surveys/sv1"), { id: "sv1", status: "active", questions: [], rosterIds: ["1", "2", "3", "4", "5", "6"] }); });
  const base = (id) => ({ ...sub(), respondentId: id });
  await assertSucceeds(setDoc(pub("2"), { ...base("2"), answers: {}, abiertas: { q9: "Sugiero más tiempo de recreo" } }));
  const maximo = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`q${i}`, "x".repeat(500)]));
  await assertSucceeds(setDoc(pub("3"), { ...base("3"), abiertas: maximo }));
  await assertFails(setDoc(pub("4"), { ...base("4"), abiertas: { ...maximo, extra: "y" } }));          // 31 respuestas
  await assertFails(setDoc(pub("5"), { ...base("5"), abiertas: { q1: "z".repeat(20000) } }));          // un texto enorme
  await assertFails(setDoc(pub("6"), { ...base("6"), abiertas: "no soy un mapa" }));
  await assertSucceeds(setDoc(pub("6"), { ...base("6"), abiertas: { q1: "hola" }, justificaciones: { "q|1": "porque sí" } }));   // conviven con las explicaciones
});
