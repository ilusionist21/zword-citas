// Panel lateral del complemento: detecta las citas del texto en Word, las resalta en amarillo
// y arma el RIS. Todo en el equipo, sin internet. Fuera de Word (navegador) funciona en
// "modo de prueba" con texto pegado.

import { buildWorks, clean, collect, countCitations, linkReferences, needleOf, parseManual, parseReferences, risFromWorks } from "./core/citas.js";
// SweetAlert2 (MIT) guardado en el complemento: no se descarga nada al usarlo.
import Swal from "./vendor/sweetalert2.esm.all.min.js";

const $ = (id) => document.getElementById(id);

const SAMPLE = `Capítulo II. Marco teórico
El aprendizaje profundo transformó el análisis de datos (LeCun et al., 2015). Braun y Clarke (2006) propusieron el análisis temático. La arquitectura Transformer se basa en mecanismos de atención (Vaswani et al., 2017).
La teoría prospectiva explica las decisiones bajo riesgo (Kahneman & Tversky, 1979). Según Quispe Mamani (2021), la inteligencia artificial mejora las tesis andinas. Otros autores coinciden (Torres, 2022; LeCun et al., 2015).
Referencias
Braun, V., & Clarke, V. (2006). Using thematic analysis in psychology. Qualitative Research in Psychology, 3(2), 77–101. https://doi.org/10.1191/1478088706qp063oa
Kahneman, D., & Tversky, A. (1979). Prospect theory: An analysis of decision under risk. Econometrica, 47(2), 263–291.
LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436–444. https://doi.org/10.1038/nature14539`;

let inWord = false;
let works = [];
let ris = "";
let body = "";
// Referencias de la bibliografía del final (vacía si la tesis no tiene esa sección).
let refs = [];
let uncited = [];
// Citas que la persona agregó a mano (seleccionadas en el documento); se conservan al volver a analizar.
let manual = [];
// Obras que la persona quitó de la lista (por clave autores|año); siguen fuera al volver a analizar.
let removed = new Set();
// Lo que respondiste en los diálogos de revisión (ver linkReferences): se conserva al volver a analizar.
const decisions = { chosen: new Map(), unlink: new Set(), merge: new Map(), confirmed: new Set() };
let highlighted = false;

// ---------- Word ----------

async function readParagraphs() {
  if (!inWord) return $("sample").value.split(/\r?\n/);
  return Word.run(async (ctx) => {
    const ps = ctx.document.body.paragraphs;
    ps.load("items/text");
    await ctx.sync();
    return ps.items.map((p) => p.text);
  });
}

/** Texto que se busca en Word: "(Pérez, 2020)" sin paréntesis, para hallarla también dentro de "(Pérez, 2020; Gómez, 2019)". */
const needle = (cita) => needleOf(cita).replace(/\^/g, "").slice(0, 250);

function withTimeout(promise, ms, message) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => (timer = setTimeout(() => reject(new Error(message)), ms)))]).finally(() => clearTimeout(timer));
}

/** Selección con la API común de Office: responde aunque el panel tenga el foco. */
function readSelectionCommon() {
  return new Promise((resolve, reject) => {
    Office.context.document.getSelectedDataAsync(Office.CoercionType.Text, (r) => {
      if (r.status === Office.AsyncResultStatus.Succeeded) resolve(String(r.value ?? ""));
      else reject(new Error(r.error?.message ?? "No pude leer la selección."));
    });
  });
}

async function readSelectionWord() {
  return Word.run(async (ctx) => {
    const r = ctx.document.getSelection();
    r.load("text");
    await ctx.sync();
    return r.text;
  });
}

/** Texto seleccionado en Word (fuera de Word se pide escrito). Nunca deja el botón esperando para siempre. */
async function readSelection() {
  if (!inWord) return window.prompt("Escribe la cita que faltó, por ejemplo: Pérez, s. f.") ?? "";
  try {
    return await withTimeout(readSelectionCommon(), 5000, "sin respuesta");
  } catch {
    return withTimeout(readSelectionWord(), 5000, "Word no respondió al leer la selección. Haz clic en el documento, selecciona la cita y vuelve a pulsar el botón.");
  }
}

/** Suma a la lista (y al RIS) la cita seleccionada que el análisis no reconoció. */
async function addSelected() {
  const button = $("add-selected");
  button.disabled = true;
  notice("Leyendo la selección…");
  try {
    const text = clean(await readSelection());
    if (!text) return notice("Primero selecciona la cita en el documento: el autor y el año.", "warn");
    const found = parseManual(text);
    if (!found) {
      return notice(Array.from(text).length > 250 ? "Selecciona solo la cita, no el párrafo entero." : "Eso no parece una cita. Selecciona el autor y el año, por ejemplo «Pérez, s. f.».", "warn");
    }
    const before = works.length;
    const previous = manual;
    const previousRemoved = removed;
    // Si la había quitado antes, agregarla a mano la recupera.
    removed = new Set([...removed].filter((k) => !buildWorks("", found).some((w) => w.key === k)));
    manual = [...new Set([...manual, ...found])];
    refresh();
    // Misma obra (mismos autores y año) que una ya reconocida: no se suma nada nuevo.
    if (works.length === before) {
      manual = previous;
      removed = previousRemoved;
      refresh();
      return notice(`«${found.join("; ")}» ya estaba en la lista.`, "info");
    }
    let marked = true;
    if (inWord && highlighted) marked = await withTimeout(setHighlight(true), 8000, "").then(() => true, () => false);
    notice(`Agregué «${found.join("; ")}». Ya está en el RIS.${marked ? "" : " No pude resaltarla; pulsa «Quitar resaltado» y luego «Resaltar en amarillo»."}`, "ok");
  } finally {
    button.disabled = false;
  }
}

function refresh() {
  // Las quitadas no entran a la lista, a la cuenta ni al RIS; los ID del RIS quedan seguidos (C1, C2…).
  works = linkReferences(buildWorks(body, manual), refs, decisions)
    .works.filter((w) => !w.keys.some((k) => removed.has(k)))
    .map((w, i) => ({ ...w, id: `C${i + 1}` }));
  uncited = refs.filter((r) => !works.some((w) => w.ref === r));
  ris = risFromWorks(works);
  render(countCitations(body, works));
}

async function goToCitation(w) {
  await Word.run(async (ctx) => {
    const found = ctx.document.body.search(needle(w.citas[0]), { matchCase: true });
    found.load("items");
    await ctx.sync();
    if (!found.items[0]) return notice("No encontré esa cita; quizá cambió desde el análisis.", "warn");
    found.items[0].select();
    await ctx.sync();
  });
}

/** Pone (on) o quita el resaltado amarillo de las citas. Devuelve cuántas marcó. */
async function setHighlight(on) {
  return paint(works.flatMap((w) => w.citas.map(needle)), on);
}

async function paint(needles, on) {
  return Word.run(async (ctx) => {
    const searches = [...new Set(needles)].filter(Boolean).map((n) => {
      const r = ctx.document.body.search(n, { matchCase: true });
      r.load("items");
      return r;
    });
    await ctx.sync();
    let n = 0;
    for (const r of searches) {
      for (const range of r.items) {
        range.font.highlightColor = on ? "Yellow" : null;
        n++;
      }
    }
    await ctx.sync();
    return n;
  });
}

function showHighlightButton() {
  const b = $("highlight");
  b.hidden = !inWord || !works.length;
  b.replaceChildren(...(highlighted ? [icon("ph-eraser"), "Quitar resaltado"] : [icon("ph-highlighter"), "Resaltar en amarillo"]));
}

/** Saca una obra de la lista y del RIS; en Word le quita el amarillo. Devuelve false si no pudo quitar el amarillo. */
async function dropWork(w) {
  removed = new Set([...removed, ...w.keys]);
  manual = manual.filter((c) => !w.citas.includes(c));
  refresh();
  if (!inWord || !highlighted) return true;
  return withTimeout(
    (async () => {
      await paint(w.citas.map(needle), false);
      // Por si compartía texto con otra cita que sigue en la lista.
      await setHighlight(true);
    })(),
    8000,
    "",
  ).then(
    () => true,
    () => false,
  );
}

async function removeWork(w) {
  const ok = await dropWork(w);
  notice(`Quité «${w.citas.join(" · ")}» de la lista y del RIS.${ok ? "" : " No pude quitarle el amarillo en el documento."}`, "ok", { label: "Deshacer", run: () => restore(w.keys) });
}

/** Devuelve a la lista obras quitadas (todas si no se indican). */
async function restore(keys = [...removed]) {
  removed = new Set([...removed].filter((k) => !keys.includes(k)));
  refresh();
  if (inWord && highlighted) await withTimeout(setHighlight(true), 8000, "").catch(() => {});
  notice(keys.length === 1 ? "La devolví a la lista y al RIS." : `Devolví ${plural(keys.length, "obra", "obras")} a la lista y al RIS.`, "ok");
}

// ---------- Revisión de citas dudosas (SweetAlert2) ----------

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const dialog = Swal.mixin({
  customClass: {
    popup: "zw-swal",
    title: "zw-swal-title",
    htmlContainer: "zw-swal-body",
    actions: "zw-swal-actions",
    confirmButton: "bx-btn bx-btn-primary",
    denyButton: "bx-btn bx-btn-secondary",
    cancelButton: "bx-btn zw-swal-ghost",
    input: "zw-swal-input",
  },
  buttonsStyling: false,
  reverseButtons: false,
  focusConfirm: false,
  returnFocus: false,
  showClass: { popup: "zw-swal-in" },
  hideClass: { popup: "" },
});

/** "Soto, A. (2018). Título." — con iniciales, para distinguir autores del mismo apellido. */
function refLabel(r) {
  const names = r.authors.map((a) => (a.given ? `${a.surname}, ${a.given}` : a.surname));
  const who = names.length > 2 ? `${names[0]} et al.` : names.join(" y ");
  return `${who} (${r.year}). ${r.title || r.raw}`;
}

/** Un diálogo para una obra dudosa. Devuelve false si la persona quiere parar. */
async function reviewOne(w, i, total) {
  if (inWord) await withTimeout(goToCitation(w), 5000, "").catch(() => {});
  const where = w.contextos[0] ? `<p class="zw-swal-quote">«${esc(w.contextos[0])}»</p>` : "";
  const head = `<p class="zw-swal-step">Duda ${i} de ${total}</p><p class="zw-swal-cite">${esc(w.citas.join(" · "))}</p>`;
  const base = { title: "", allowOutsideClick: false, showCancelButton: true, cancelButtonText: "Terminar después" };

  if (w.choices?.length) {
    const inputOptions = Object.fromEntries(w.choices.map((r) => [String(r.n), refLabel(r)]));
    const res = await dialog.fire({
      ...base,
      title: "¿Cuál es su referencia?",
      html: `${head}<p>Hay ${w.choices.length} referencias en tu bibliografía que podrían ser esta. Elige la correcta para que Mendeley reciba los datos buenos.</p>${where}`,
      input: "radio",
      inputOptions,
      inputValidator: (v) => (v ? null : "Elige una, o pulsa «Ninguna»."),
      confirmButtonText: "Usar esta",
      showDenyButton: true,
      denyButtonText: "Ninguna es",
    });
    if (res.isConfirmed) decisions.chosen.set(w.key, Number(res.value));
    else if (res.isDenied) decisions.unlink.add(w.key);
    return !res.isDismissed;
  }

  if (w.sameAs) {
    const res = await dialog.fire({
      ...base,
      title: "¿Es la misma obra?",
      html: `${head}<p>${esc(w.citas[0])} y ${esc(w.sameAs.cita)} tienen el mismo primer autor y año. Si es la misma obra (se cita completa la primera vez y luego con «et al.»), va una sola vez al RIS.</p>${where}`,
      confirmButtonText: "Sí, es la misma",
      showDenyButton: true,
      denyButtonText: "No, son distintas",
    });
    if (res.isConfirmed) decisions.merge.set(w.key, w.sameAs.key);
    else if (res.isDenied) decisions.confirmed.add(w.key);
    return !res.isDismissed;
  }

  if (w.ref) {
    const res = await dialog.fire({
      ...base,
      title: "¿Es esta su referencia?",
      html: `${head}<p>${esc(w.doubt)}</p><p class="zw-swal-ref">${esc(w.ref.raw)}</p>${where}`,
      confirmButtonText: "Sí, es esta",
      showDenyButton: true,
      denyButtonText: "No es esta",
    });
    if (res.isConfirmed) decisions.confirmed.add(w.key);
    else if (res.isDenied) decisions.unlink.add(w.key);
    return !res.isDismissed;
  }

  const res = await dialog.fire({
    ...base,
    title: "¿Es una cita?",
    html: `${head}<p>${esc(w.doubt)}</p>${where}`,
    confirmButtonText: "Sí, es una cita",
    showDenyButton: true,
    denyButtonText: "No es cita: quitarla",
  });
  if (res.isConfirmed) decisions.confirmed.add(w.key);
  else if (res.isDenied) await dropWork(w);
  return !res.isDismissed;
}

/** Pasa por todas las dudas, una por una. Cada respuesta actualiza la lista y el RIS al momento. */
async function reviewAll() {
  const asked = new Set();
  let done = 0;
  for (let guard = 0; guard < 200; guard++) {
    refresh();
    const pending = works.filter((w) => w.doubt && !asked.has(`${w.key}|${w.doubt}`));
    if (!pending.length) break;
    const w = pending[0];
    asked.add(`${w.key}|${w.doubt}`);
    const goOn = await reviewOne(w, done + 1, done + pending.length);
    refresh();
    if (!goOn) break;
    done++;
  }
  const left = works.filter((w) => w.doubt).length;
  notice(left ? `Quedan ${plural(left, "cita dudosa", "citas dudosas")}. Pulsa «Revisar dudosas» cuando quieras.` : "Revisaste todas las dudas. El RIS ya está al día.", left ? "warn" : "ok");
}

async function offerReview() {
  const n = works.filter((w) => w.doubt).length;
  if (!n) return;
  const res = await dialog.fire({
    title: `${plural(n, "cita dudosa", "citas dudosas")}`,
    html: "<p>Para que no entre nada mal a Mendeley, revisémoslas una por una. Te llevo a cada cita en el documento.</p>",
    confirmButtonText: "Revisar ahora",
    showCancelButton: true,
    cancelButtonText: "Después",
  });
  if (res.isConfirmed) await reviewAll();
}

async function toggleHighlight() {
  const b = $("highlight");
  b.disabled = true;
  try {
    const n = await setHighlight(!highlighted);
    highlighted = !highlighted;
    notice(highlighted ? `Resalté ${plural(n, "cita", "citas")} en amarillo.` : "Quité el resaltado.", "ok");
  } finally {
    b.disabled = false;
    showHighlightButton();
  }
}

// ---------- Interfaz ----------

let screen = 1;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function icon(name, fill = false) {
  const i = el("i", `${fill ? "ph-fill" : "ph"} ${name}`);
  i.setAttribute("aria-hidden", "true");
  return i;
}

/**
 * Acción de un botón. En el panel de Word, tras desplazar la lista con la rueda, a veces el clic
 * del ratón no llega como "click" aunque sí llegan pointerdown/pointerup: se acepta también eso,
 * sin disparar dos veces. El teclado (Enter/Espacio) sigue entrando por "click".
 */
function onPress(node, fn) {
  let down = null;
  let fired = 0;
  const run = () => {
    if (Date.now() - fired < 700 || node.disabled) return;
    fired = Date.now();
    Promise.resolve()
      .then(fn)
      .catch(fail);
  };
  node.addEventListener("pointerdown", (e) => {
    if (e.button === 0) down = { x: e.clientX, y: e.clientY };
  });
  node.addEventListener("pointerup", (e) => {
    const d = down;
    down = null;
    if (e.button === 0 && d && Math.abs(e.clientX - d.x) < 8 && Math.abs(e.clientY - d.y) < 8) run();
  });
  node.addEventListener("click", run);
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Muestra un paso (1 analizar, 2 resultado) y lleva el foco a su título. */
function show(n) {
  screen = n;
  for (const k of [1, 2]) $(`screen-${k}`).classList.toggle("hidden", k !== n);
  $("steps-label").textContent = `Paso ${n} de 2`;
  [...$("steps-track").children].forEach((seg, i) => {
    seg.className = i + 1 < n ? "done" : i + 1 === n ? "current" : "";
  });
  window.scrollTo(0, 0);
  $(`screen-${n}`).querySelector(".bx-h1")?.focus();
}

/** Aviso en el paso visible: info (azul), warn (ámbar), error (rojo) u ok (verde); action = { label, run } opcional. */
function notice(text, kind = "info", action = null) {
  for (const k of [1, 2]) $(`notice-${k}`).replaceChildren();
  if (!text) return;
  const icons = { info: "ph-info", warn: "ph-warning-circle", error: "ph-x-circle", ok: "ph-check-circle" };
  const box = el("div", `bx-check ${kind}`);
  box.setAttribute("role", "status");
  box.append(icon(icons[kind] ?? icons.info, true), el("span", null, text));
  if (action) {
    const b = el("button", "notice-action", action.label);
    b.type = "button";
    onPress(b, action.run);
    box.append(b);
  }
  $(`notice-${screen}`).append(box);
}

async function run() {
  notice("");
  const button = $("run");
  button.disabled = true;
  try {
    // Solo el cuerpo del texto: si hay una bibliografía al final, se salta.
    const doc = collect(await readParagraphs());
    body = doc.body;
    refs = parseReferences(doc.bibLines);
    highlighted = false;
    refresh();
    show(2);
    if (!works.length && removed.size) {
      return notice(`Las citas que encontré son las que quitaste antes (${removed.size}). Pulsa «Recuperar» si quieres verlas.`, "info");
    }
    if (!works.length) {
      return notice("No encontré citas en tu texto. Si hay alguna, selecciónala en el documento y pulsa «Agregar cita seleccionada».", "warn");
    }
    const missing = refs.length ? works.filter((w) => !w.ref).length : 0;
    const warning = missing
      ? ` ${missing === 1 ? "Una obra no tiene" : `${missing} obras no tienen`} referencia en tu bibliografía: revísalas en la lista, pueden estar mal escritas o ser inventadas.`
      : "";
    if (inWord) {
      const n = await setHighlight(true);
      highlighted = true;
      showHighlightButton();
      notice(`Resalté en amarillo ${plural(n, "cita", "citas")} de tu documento.${warning}`, missing ? "warn" : "ok");
    } else if (warning) notice(warning.trim(), "warn");
    await offerReview();
  } finally {
    button.disabled = false;
  }
}

function render(total) {
  $("result-title").textContent = `Se encontraron ${plural(total, "cita", "citas")}`;
  const linked = works.filter((w) => w.ref).length;
  $("result-lead").textContent = !refs.length
    ? `De ${plural(works.length, "obra distinta", "obras distintas")}. No encontré una sección «Referencias» o «Bibliografía»: el RIS lleva solo autores y año.`
    : `De ${plural(works.length, "obra distinta", "obras distintas")}: ${linked} con su referencia${linked < works.length ? ` y ${works.length - linked} sin referencia en tu bibliografía` : ""}. El RIS lleva una entrada por obra.`;
  $("works-count").textContent = String(works.length);
  $("download").disabled = $("copy").disabled = !ris;
  const list = $("works");
  list.replaceChildren();
  // Primero las que no tienen referencia: son las que hay que revisar.
  const ordered = [...works.filter((w) => w.doubt), ...works.filter((w) => !w.doubt)];
  for (const w of ordered) {
    const row = el("div", "bx-list-item");
    const label = el("strong", null, w.citas.join(" · "));
    if (w.manual) label.append(el("span", "tag-manual", "Agregada a mano"));
    if (w.ref) {
      const line = el("span", "ref-line found");
      line.append(icon("ph-check-circle", true), el("span", null, w.ref.title || w.ref.raw));
      label.append(line);
    } else if (refs.length && !w.doubt) {
      const line = el("span", "ref-line");
      line.append(icon("ph-info", true), el("span", null, "Sin referencia en tu bibliografía (confirmaste que es una cita)."));
      label.append(line);
    }
    if (w.doubt) {
      const line = el("button", "ref-line missing doubt-link");
      line.type = "button";
      line.append(icon("ph-warning-circle", true), el("span", null, `${w.doubt} Revisar →`));
      onPress(line, async () => {
        await reviewOne(w, 1, 1);
        refresh();
      });
      label.append(line);
    }
    row.append(label);
    const actions = el("div", "row-actions");
    if (inWord) {
      const go = el("button", "bx-btn bx-btn-secondary compact");
      go.type = "button";
      go.append(icon("ph-crosshair"), "Ir");
      onPress(go, () => goToCitation(w));
      actions.append(go);
    }
    const del = el("button", "bx-btn bx-btn-secondary compact icon-only remove");
    del.type = "button";
    del.title = "Quitar de la lista y del RIS";
    del.setAttribute("aria-label", `Quitar ${w.citas[0]} de la lista y del RIS`);
    del.append(icon("ph-trash"));
    onPress(del, () => removeWork(w));
    actions.append(del);
    row.append(actions);
    list.append(row);
  }
  const doubts = works.filter((w) => w.doubt).length;
  const review = $("review");
  review.hidden = !doubts;
  review.replaceChildren(icon("ph-list-checks"), `Revisar ${plural(doubts, "cita dudosa", "citas dudosas")}`);
  $("uncited-box").hidden = !uncited.length;
  $("uncited-count").textContent = String(uncited.length);
  $("uncited").replaceChildren(
    ...uncited.map((r) => {
      const row = el("div", "bx-list-item uncited-item");
      row.append(el("span", null, Array.from(r.raw).length > 220 ? `${Array.from(r.raw).slice(0, 220).join("")}…` : r.raw));
      return row;
    }),
  );
  const restoreBox = $("restore");
  restoreBox.hidden = !removed.size;
  restoreBox.replaceChildren(icon("ph-arrow-counter-clockwise"), `Recuperar ${plural(removed.size, "cita quitada", "citas quitadas")}`);
  showHighlightButton();
}

function download() {
  try {
    const blob = new Blob([ris], { type: "application/x-research-info-systems" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "citas.ris";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    notice("Si no ves la descarga, usa «Copiar RIS» y pégalo en un archivo .ris.");
  } catch {
    notice("Esta versión de Word no permite descargar. Usa «Copiar RIS».", "warn");
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(ris);
  } catch {
    const t = document.createElement("textarea");
    t.value = ris;
    document.body.append(t);
    t.select();
    document.execCommand("copy");
    t.remove();
  }
  notice("RIS copiado. Pégalo en un archivo de texto con extensión .ris e impórtalo en Mendeley.", "ok");
}

function fail(e) {
  notice(`Algo salió mal: ${e?.message ?? e}`, "error");
}

function themeToggle() {
  const root = document.documentElement;
  const button = $("btn-theme");
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const apply = (theme, persist) => {
    const dark = theme === "dark";
    if (dark) root.setAttribute("data-theme", "dark");
    else root.removeAttribute("data-theme");
    button.replaceChildren(icon(dark ? "ph-sun" : "ph-moon"));
    button.setAttribute("aria-label", dark ? "Activar modo claro" : "Activar modo oscuro");
    if (persist) {
      try {
        localStorage.setItem("zword-citas-theme", theme);
      } catch {}
    }
  };
  apply(root.getAttribute("data-theme") === "dark" ? "dark" : "light", false);
  button.addEventListener("click", () => apply(root.getAttribute("data-theme") === "dark" ? "light" : "dark", true));
  media.addEventListener("change", (e) => {
    try {
      if (localStorage.getItem("zword-citas-theme")) return;
    } catch {}
    apply(e.matches ? "dark" : "light", false);
  });
}

function start(host) {
  inWord = host === "Word";
  $("browser-mode").hidden = inWord;
  if (!inWord) $("sample").value = SAMPLE;
  themeToggle();
  $("run").addEventListener("click", () => run().catch(fail));
  $("back-1").addEventListener("click", () => show(1));
  $("download").addEventListener("click", download);
  onPress($("add-selected"), addSelected);
  if (!inWord) $("add-hint").textContent = "¿Falta alguna cita? Pulsa aquí y escríbela.";
  onPress($("copy"), copy);
  onPress($("highlight"), toggleHighlight);
  onPress($("restore"), () => restore());
  onPress($("review"), reviewAll);
}

// Office.js puede faltar (fuera de Word): entonces, modo de prueba.
if (window.Office?.onReady) {
  Office.onReady((info) => start(info.host === Office.HostType.Word ? "Word" : null));
} else {
  start(null);
}
