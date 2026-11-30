// Pago de la licencia: ventana de aviso, datos de pago, subir comprobante, aprobar/rechazar y renovar.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import { doc, setDoc, getDoc, getDocs, collection, Timestamp } from "firebase/firestore";
import { spawn } from "node:child_process";

const env = await initializeTestEnvironment({ projectId: "rednexo-fd35c", firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 } });
await env.clearFirestore();
const DIA = 86400000;
await env.withSecurityRulesDisabled(async (c) => {
  const db = c.firestore();
  await setDoc(doc(db, "plataforma/pago"), { nequi: "3000000001", daviplata: "3000000002", llave: "@LLAVE-PRUEBA" });
  for (const [cid, dias] of [["col-v3", 2.5], ["col-v1", 0.5], ["col-lejos", 20], ["col-bl", -40]]) {
    await setDoc(doc(db, `colegios/${cid}`), { nombre: "Colegio " + cid, licencia: { plan: "basico", vence: Timestamp.fromMillis(Date.now() + dias * DIA), maxEstudiantes: 300 } });
    await setDoc(doc(db, `colegios/${cid}/settings/global`), { colegio: "Colegio " + cid });
    await setDoc(doc(db, `colegios/${cid}/miembros/adm@${cid}.co`), { email: `adm@${cid}.co`, role: "admin", status: "active" });
    await setDoc(doc(db, `colegios/${cid}/miembros/psi@${cid}.co`), { email: `psi@${cid}.co`, role: "psychologist", status: "active" });
    await setDoc(doc(db, `colegios/${cid}/groups/g1`), { id: "g1", name: "5A", color: "#a78bfa" });
  }
});
const leer = async (path) => { let d; await env.withSecurityRulesDisabled(async (x) => { d = await getDoc(doc(x.firestore(), path)); }); return d.exists() ? d.data() : null; };
const lista = async (path) => { let r; await env.withSecurityRulesDisabled(async (x) => { r = (await getDocs(collection(x.firestore(), path))).docs.map((d) => ({ id: d.id, ...d.data() })); }); return r; };
const vite = spawn("npx", ["vite", "--port", "5241", "--strictPort"], { env: { ...process.env, VITE_USE_EMULATORS: "true" }, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 4000));
let failed = 0;
const check = (ok, msg) => { console.log((ok ? "ok     " : "FALLÓ  ") + msg); if (!ok) failed++; };
const b = await chromium.launch();
const entrar = async (email) => { const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); p.on("dialog", (d) => d.accept()); await p.goto("http://localhost:5241/"); await p.waitForFunction(() => !!window.__rnSignIn); await p.evaluate((e) => window.__rnSignIn(e), email); return p; };
const texto = async (p) => (await p.innerText("body")).replace(/\s+/g, " ");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
try {
  // 1) Faltan 3 días: sale la ventana con los datos de pago; el psicólogo no ve el formulario
  let p = await entrar("adm@col-v3.co"); await p.waitForSelector("[data-testid=aviso-licencia]", { timeout: 15000 });
  let t = await texto(p);
  check(/vence el .*en 3 días/.test(t), "faltan 3 días: la ventana avisa del vencimiento");
  check(t.includes("3000000001") && t.includes("3000000002") && t.includes("@LLAVE-PRUEBA"), "la ventana muestra Nequi, Daviplata y la llave");
  check(await p.locator("button:has-text('Adjuntar comprobante de pago')").count() === 1, "el administrador ve «Adjuntar comprobante de pago»");
  const reg = await p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith("rn-aviso-")).map(([, v]) => JSON.parse(v)));
  check(reg.length === 1 && reg[0].veces === 1, "se cuenta una ventana mostrada hoy");

  // 2) Subir el comprobante
  await p.click("button:has-text('Adjuntar comprobante de pago')");
  await p.click("button:has-text('Enviar comprobante')"); await p.waitForSelector("text=Adjunta la imagen del comprobante");
  check(true, "sin imagen no se envía");
  await p.setInputFiles("[data-testid=archivo-comprobante]", { name: "pago.png", mimeType: "image/png", buffer: PNG });
  await p.waitForSelector("text=Imagen lista", { timeout: 8000 });
  await p.fill("[data-testid=form-comprobante] input[type=text] >> nth=0", "NEQ-123");
  await p.click("button:has-text('Enviar comprobante')"); await p.waitForSelector("text=Comprobante enviado", { timeout: 8000 });
  let cs = await lista("comprobantes");
  check(cs.length === 1 && cs[0].estado === "pendiente" && cs[0].colegioId === "col-v3" && cs[0].medio === "nequi" && cs[0].referencia === "NEQ-123" && cs[0].subidoPor === "adm@col-v3.co" && cs[0].imagen.startsWith("data:image/jpeg"), "el comprobante queda pendiente en la plataforma, con la imagen reducida");
  await p.waitForSelector("text=En revisión", { timeout: 5000 }); check(true, "el administrador ve su comprobante «En revisión»");
  await p.click("[data-testid=aviso-licencia] button:has-text('Cerrar')");
  await p.reload(); await p.waitForSelector("text=Dashboard", { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1500));
  check(await p.locator("[data-testid=aviso-licencia]").count() === 0, "al recargar no vuelve a salir de inmediato (se espacian las ventanas)");

  // 3) Psicólogo: ve el aviso pero no puede adjuntar
  p = await entrar("psi@col-v3.co"); await p.waitForSelector("[data-testid=aviso-licencia]", { timeout: 15000 });
  t = await texto(p);
  check(await p.locator("button:has-text('Adjuntar comprobante de pago')").count() === 0 && /Pide al administrador/.test(t), "el psicólogo ve el aviso, sin botón de adjuntar");

  // 4) Último día: ventana crítica; lejos del vencimiento: sin ventana
  p = await entrar("adm@col-v1.co"); await p.waitForSelector("[data-testid=aviso-licencia]", { timeout: 15000 }); check(true, "el último día también sale la ventana");
  p = await entrar("adm@col-lejos.co"); await p.waitForSelector("text=Dashboard", { timeout: 15000 }); await new Promise((r) => setTimeout(r, 1500));
  check(await p.locator("[data-testid=aviso-licencia]").count() === 0, "a 20 días del vencimiento no sale ventana");

  // 5) Bloqueado: pantalla con datos de pago y puede subir su comprobante
  p = await entrar("adm@col-bl.co"); await p.waitForSelector("text=Licencia vencida", { timeout: 15000 });
  await p.click("button:has-text('Pagar / subir comprobante')"); await p.waitForSelector("text=3000000001", { timeout: 8000 });
  check(await p.locator("button:has-text('Adjuntar comprobante de pago')").count() === 1 || await p.locator("[data-testid=form-comprobante]").count() === 1, "bloqueado: ve cómo pagar y puede adjuntar el comprobante");
  await p.setInputFiles("[data-testid=archivo-comprobante]", { name: "pago.png", mimeType: "image/png", buffer: PNG });
  await p.waitForSelector("text=Imagen lista", { timeout: 8000 });
  await p.click("button:has-text('Enviar comprobante')"); await p.waitForSelector("text=Comprobante enviado", { timeout: 8000 });
  cs = await lista("comprobantes");
  check(cs.length === 2 && cs.some((c) => c.colegioId === "col-bl"), "un colegio bloqueado sí puede subir su comprobante");

  // 6) Superadmin: ve el aviso, aprueba y renueva; rechaza el otro
  p = await entrar("franksanlo@gmail.com"); await p.waitForSelector("text=Elige tu colegio", { timeout: 15000 });
  await p.waitForSelector("[data-testid=btn-comprobantes]:has-text('(2)')", { timeout: 8000 }); check(true, "el superadmin ve «Comprobantes (2)» como notificación");
  await p.click("[data-testid=btn-comprobantes]");
  await p.waitForSelector("[data-testid=comprobante]"); 
  const fila = p.locator("[data-testid=comprobante]", { hasText: "Colegio col-v3" });
  await fila.locator("button:has-text('Ver imagen')").click();
  check(await fila.locator("img[alt='Comprobante de pago']").count() === 1, "puede ver la imagen del comprobante");
  await fila.locator("button:has-text('Aprobar y renovar')").click(); await p.waitForSelector("text=Escribe el valor recibido");
  check(true, "sin valor no aprueba");
  await fila.locator("input").nth(0).fill("1200000");
  const antes = (await leer("colegios/col-v3")).licencia.vence.toMillis();
  await fila.locator("button:has-text('Aprobar y renovar')").click(); await p.waitForSelector("text=Aprobado:", { timeout: 10000 });
  const despues = (await leer("colegios/col-v3")).licencia.vence.toMillis();
  check(despues > antes + 360 * DIA && despues < antes + 370 * DIA, "aprobar suma 12 meses al vencimiento");
  const pagos = await lista("colegios/col-v3/pagos"), hist = await lista("colegios/col-v3/historial");
  check(pagos.length === 1 && pagos[0].valor === 1200000 && pagos[0].medio === "nequi" && pagos[0].referencia === "NEQ-123", "se registra el pago (valor, medio y referencia)");
  check(hist.length === 1 && hist[0].accion === "renovar_licencia", "queda en el historial de licencia");
  const aud = await lista("auditoria"); check(aud.some((a) => a.accion === "aprobar_comprobante" && a.colegio === "col-v3"), "queda en la bitácora");
  check((await lista("comprobantes")).find((c) => c.colegioId === "col-v3").estado === "aprobado", "el comprobante queda aprobado");
  let recibos = await lista("recibos");
  check(recibos.length === 1 && recibos[0].numero === "RP-00001" && recibos[0].id === pagos[0].id && recibos[0].valor === 1200000 && recibos[0].vence === despues, "al aprobar se genera el recibo solo, ligado al pago y a la licencia");
  const otra = p.locator("[data-testid=comprobante]", { hasText: "Colegio col-bl" });
  await otra.locator("button:has-text('Rechazar')").click(); await p.waitForSelector("text=Comprobante rechazado", { timeout: 8000 });
  const rech = (await lista("comprobantes")).find((c) => c.colegioId === "col-bl");
  check(rech.estado === "rechazado" && rech.nota, "rechazar deja el motivo");
  check((await leer("colegios/col-bl")).licencia.vence.toMillis() < Date.now(), "el colegio rechazado sigue vencido");

  // 7) Datos de pago editables
  await p.click("button:has-text('Datos de pago')");
  await p.waitForSelector("text=Nequi (número)");
  const campos = p.locator("div:has(> label:has-text('Nequi (número)')) input");
  await campos.fill("3999999999");
  await p.click("button:has-text('Guardar datos de pago')"); await p.waitForSelector("text=Datos de pago guardados");
  check((await leer("plataforma/pago")).nequi === "3999999999", "el superadmin cambia los datos de pago");

  // 8) Tras aprobar, el administrador ve «Aprobado»
  p = await entrar("adm@col-v3.co"); await p.waitForSelector("text=Dashboard", { timeout: 15000 });
  await p.click("button:has-text('Config')"); await p.waitForSelector("text=Costo anual", { timeout: 8000 });
  await p.click("button:has-text('Pagar / subir comprobante')"); await p.waitForSelector("text=Aprobado", { timeout: 8000 });
  check(true, "en Config el administrador ve su comprobante «Aprobado»");
  await p.evaluate(() => { window.__html = ""; window.open = () => ({ document: { write: (h) => { window.__html = h; }, close() {} }, focus() {}, print() {} }); });
  await p.click("[data-testid=recibos-colegio] button:has-text('Ver / descargar')");
  const html = await p.evaluate(() => window.__html);
  check(html.includes("RP-00001") && html.includes("$1.200.000") && html.includes("Colegio col-v3"), "el administrador del colegio abre su recibo");
} catch (e) { console.log("FALLÓ  excepción: " + e.message); failed++; }
await b.close(); vite.kill(); await env.cleanup();
console.log(failed ? `\n${failed} fallo(s)` : "\nComprobantes OK"); process.exit(failed ? 1 : 0);
