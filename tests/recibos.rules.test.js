// Recibos de pago: solo el superadmin emite; cada administrador lee los de su colegio; nadie edita ni borra.
import { test, before, after } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, query, where, Timestamp } from "firebase/firestore";

let env;
const as = (email) => env.authenticatedContext(email, { email, email_verified: true }).firestore();
before(async () => {
  env = await initializeTestEnvironment({ projectId: "rednexo-test-recibos", firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    for (const cid of ["a", "b"]) {
      await setDoc(doc(db, `colegios/${cid}`), { nombre: cid, licencia: { plan: "basico", vence: Timestamp.fromMillis(Date.now() + 86400000 * 90) } });
      await setDoc(doc(db, `colegios/${cid}/miembros/admin@${cid}.co`), { email: `admin@${cid}.co`, role: "admin", status: "active" });
      await setDoc(doc(db, `colegios/${cid}/miembros/psi@${cid}.co`), { email: `psi@${cid}.co`, role: "psychologist", status: "active" });
    }
    await setDoc(doc(db, "recibos/r1"), { colegioId: "a", valor: 1 });
  });
});
after(async () => { await env.cleanup(); });

test("recibos: lectura y escritura", async () => {
  const root = as("franksanlo@gmail.com"), admin = as("admin@a.co");
  await assertSucceeds(setDoc(doc(root, "recibos/r2"), { colegioId: "b", valor: 2 }));
  await assertSucceeds(getDoc(doc(admin, "recibos/r1")));
  await assertSucceeds(getDocs(query(collection(admin, "recibos"), where("colegioId", "==", "a"))));
  await assertFails(getDoc(doc(admin, "recibos/r2")));
  await assertFails(getDocs(collection(admin, "recibos")));
  await assertFails(getDoc(doc(as("psi@a.co"), "recibos/r1")));
  await assertFails(setDoc(doc(admin, "recibos/r3"), { colegioId: "a", valor: 3 }));
  await assertFails(setDoc(doc(admin, "plataforma/recibos"), { ultimo: 9 }));
  await assertFails(updateDoc(doc(root, "recibos/r1"), { valor: 9 }));
  await assertFails(deleteDoc(doc(root, "recibos/r1")));
});
