// Lógica del complemento: detectar las citas del texto (APA autor-año), emparejarlas con la
// bibliografía del final (si existe) y armar el RIS. Sin red y sin Word: funciona igual en el
// panel y en Node (pruebas).

export const MAX_REFS = 400;
const MAX_CITATIONS = 2000;
const MAX_NOTE_CHARS = 600;
const MAX_MANUAL_CHARS = 250;

// ---------- Texto ----------

export const clean = (s) => String(s ?? "").split(/\s+/).filter(Boolean).join(" ");

/** Minúsculas, sin tildes, solo letras y números separados por espacios. */
export function normalize(s) {
  return String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ");
}

// ---------- Fechas de una cita ----------

// "2020", "2020a", "s. f.", "s.f.", "n.d.", "en prensa", "in press".
const DATE = /(?<![\p{L}\d])(?<!\p{L}[-–])(?:([12]\d{3})([a-z])?(?![\p{L}\d])|(s\.\s?f\.?|n\.\s?d\.?)(?!\p{L})|(en prensa|in press)(?!\p{L}))/iu;

/** Primera fecha de una cita: { start, end, label ("2020a", "s. f.", "en prensa"), year ("2020" o "") }. */
export function dateIn(s) {
  const m = DATE.exec(String(s ?? ""));
  if (!m) return null;
  let label;
  let year = "";
  if (m[1]) {
    year = m[1];
    label = m[1] + (m[2] ?? "").toLowerCase();
  } else if (m[3]) label = /^n/i.test(m[3]) ? "n. d." : "s. f.";
  else label = m[4].toLowerCase();
  return { start: m.index, end: m.index + m[0].length, label, year };
}

/** Fechas seguidas de un mismo autor: "2020, 2021" o "2020a, 2020b" → todas; se detiene en "p. 15". */
function datesAt(rest) {
  const out = [];
  let s = String(rest ?? "");
  let d = dateIn(s);
  if (!d || d.start !== 0) return out;
  while (d && out.length < 10) {
    out.push(d.label);
    s = s.slice(d.end);
    const next = /^\s*,\s*/.exec(s);
    if (!next) break;
    d = dateIn(s.slice(next[0].length));
    if (!d || d.start !== 0) break;
    s = s.slice(next[0].length);
  }
  return out;
}

// ---------- Detección en el documento ----------

const BIB_TITLES = new Set(["referencias", "referencias bibliograficas", "referencias bibliograficas y electronicas", "lista de referencias", "bibliografia", "bibliografia consultada", "references", "reference list", "bibliography", "fuentes consultadas", "fuentes de informacion"]);
const END_TITLES = new Set(["anexos", "anexo", "apendices", "apendice", "appendix", "appendices"]);

function headingKey(line) {
  // "VII. REFERENCIAS", "6 Bibliografía" → "referencias", "bibliografia"
  return normalize(line.replace(/^[\dIVXLC.\s]+(?=\p{L})/u, "")).trim();
}

/** Separa el cuerpo y las líneas de la sección Referencias. */
export function collect(paragraphs) {
  let section = null;
  const sections = [];
  const body = [];
  for (const raw of paragraphs ?? []) {
    const line = clean(raw);
    const key = headingKey(line);
    // "3.4.3 Fuentes de información" es un apartado de la metodología, no la bibliografía.
    if (BIB_TITLES.has(key) && !/^\s*\d+\.\d+/.test(line)) {
      section = [];
      sections.push(section);
      continue;
    }
    if (section) {
      if (END_TITLES.has(key)) {
        section = null;
        continue;
      }
      if (line && section.length < 2000) section.push(line);
    } else {
      body.push(line);
    }
  }
  // El índice del documento también lista «Bibliografía»: esa «sección» no trae ninguna fecha
  // de referencia («(2020)»), así que se descarta. Si ninguna la trae, se usa lo que haya.
  const real = sections.filter((s) => s.some((l) => REF_DATE.test(l)));
  const bib = (real.length ? real : sections).flat().slice(0, 400);
  return { body: body.join("\n"), bibLines: bib };
}

// Palabras de enlace que abren una frase ("Asimismo, Mujica et al. (2013)") y títulos de apartado.
const STARTERS = ["asimismo", "tambien", "ademas", "conforme", "igualmente", "finalmente", "asi", "luego", "mientras", "incluso", "pero", "aunque", "entonces", "respecto", "sin", "embargo", "por", "otra", "otro", "parte", "lado", "igual", "manera", "forma", "modo", "similarmente", "posteriormente", "previamente", "recientemente", "actualmente", "inicialmente", "anteriormente", "segun", "acuerdo", "locales", "nacionales", "internacionales", "regionales", "antecedentes", "also", "however", "moreover", "furthermore", "similarly", "recently", "according"];
const COMMON = new Set([...STARTERS, "en", "el", "la", "los", "las", "un", "una", "segun", "de", "del", "para", "por", "con", "sin", "desde", "durante", "hasta", "entre", "sobre", "mediante", "a", "al", "este", "esta", "estos", "estas", "y", "e", "o"]);

const CONNECTORS = new Set(["y", "e", "&", "and"]);

// Palabras que preceden a los autores dentro del paréntesis: "(véase Pérez, 2020)".
const LEAD = /^(?:v[eé]ase(?:\s+tambi[eé]n)?|ver|cfr\.?|cf\.?|p\.\s?ej\.?,?|e\.\s?g\.?,?|como)\s+/iu;
// "(Gómez, 1990, citado en Pérez, 2020)": son dos citas.
const CITED_IN = /,?\s*(?:citad[oa]s?\s+(?:en|por)|como\s+se\s+cit[aó]\s+en|como\s+lo\s+cita|cit\.\s+(?:en|por)|as\s+cited\s+in)\s+/iu;

/**
 * Autores de una cita narrativa, tal como están escritos justo antes del paréntesis:
 * "Pérez", "Braun y Clarke", "Quispe Mamani", "Gómez et al.", "Ruiz, Soto y Paz".
 * Se detiene en palabras comunes ("Según", "La"…) y en el final de la oración anterior.
 */
function narrativePhrase(prefix) {
  // Solo el párrafo de la cita: un título de la línea anterior ("Internacionales") no es autor.
  const para = prefix.slice(prefix.lastIndexOf("\n") + 1);
  // "Getawa et al., (2020)", "Tasayco, (2023)": coma antes del paréntesis (frecuente en tesis).
  const words = para.trimEnd().replace(/,$/, "").split(/\s+/).filter(Boolean);
  const isName = (w) => {
    const core = w.replace(/,$/, "");
    const letters = core.replace(/[^\p{L}'-]/gu, "");
    return letters.length >= 2 && letters === core && /^\p{Lu}/u.test(letters) && !COMMON.has(normalize(letters).trim());
  };
  const out = [];
  let i = words.length - 1;
  if (i >= 1 && /^al\.?$/i.test(words[i]) && /^et\.?$/i.test(words[i - 1])) {
    out.unshift(words[i - 1], words[i]);
    i -= 2;
  }
  // La palabra pegada al paréntesis debe ser un apellido (sin coma ni punto final).
  if (i < 0 || !isName(words[i]) || /,$/.test(words[i])) return null;
  let names = 0;
  while (i >= 0 && names < 6) {
    const w = words[i];
    // Partículas de apellido delante de un nombre: "de la Cruz", "van Dijk", "Del Río".
    const lead = particleBefore(words, i);
    if (isName(w)) {
      out.unshift(w);
      names++;
      i--;
      if (lead) {
        out.unshift(...words.slice(i - lead + 1, i + 1));
        i -= lead;
      }
    } else if (CONNECTORS.has(w.toLowerCase()) && i >= 1 && (isName(words[i - 1]) || /^\p{Lu}/u.test(words[i - 1]))) {
      out.unshift(w);
      i--;
    } else break;
  }
  if (!out.length) return null;
  const etAl = /^et\.?$/i.test(out.at(-2) ?? "");
  const tail = etAl ? out.slice(-2) : [];
  let list = etAl ? out.slice(0, -2) : [...out];
  // "Ministerio de Educación del Perú (2014)": un "de" suelto sí vale dentro del nombre de una institución.
  if (!etAl) {
    let k = i;
    const ext = [];
    while (k >= 1 && ext.length < 10) {
      const lw = words[k].toLowerCase();
      if (!["de", "del", "la", "las", "los", "y", "e", "para"].includes(lw) || !isName(words[k - 1]) || /,$/.test(words[k - 1])) break;
      ext.unshift(words[k - 1], words[k]);
      k -= 2;
      if (INSTITUTION.test(words[k + 1])) {
        list = [...ext, ...list];
        i = k;
        break;
      }
    }
  }
  // Recorta desde la izquierda lo que no puede ser parte de una lista de autores:
  // - "LoRA, y Fernández": una coma antes de "y" con un solo nombre delante cierra otra frase;
  // - "México, Carballo-Mendívil": un lugar delante de una coma;
  // - "Asimismo, Mujica et al.": con et al. solo va un autor.
  const cut = (k) => {
    list = list.slice(k);
    i = -2;
  };
  const prevWord = normalize(words[i] ?? "").trim();
  for (let k = 0; k < list.length; k++) {
    const w = list[k];
    if (/,$/.test(w) && (CONNECTORS.has((list[k + 1] ?? "").toLowerCase()) && list.slice(0, k).every((x) => !/,$/.test(x))) && k === list.findIndex((x) => /,$/.test(x)) && list.slice(0, k + 1).length <= 3 && !list.slice(k + 2).some((x) => /,$/.test(x))) {
      // Solo si no hay otras comas de lista ("Pérez, Gómez, y Ruiz" es una lista válida).
      cut(k + 2);
      break;
    }
    if (/,$/.test(w) && PLACES.has(normalize(w.replace(/,$/, "")).trim())) {
      cut(k + 1);
      break;
    }
    // "…de muchos adolescentes en el Perú y Zirena (2019) concluyó": el lugar no es coautor.
    // Solo tras «en el / del / en»: "Cuba y Rojas (2019)" sí son dos autores.
    if (k === 0 && ["el", "la", "en", "del", "de", "al", "a"].includes(prevWord) && PLACES.has(normalize(w).trim()) && CONNECTORS.has((list[k + 1] ?? "").toLowerCase()) && k + 2 < list.length) {
      cut(k + 2);
      break;
    }
  }
  // Con et al. solo va un autor; sin "y"/"&", una coma tampoco une autores ("UNA-Puno, Tapia (2023)").
  if (etAl || !list.some((w) => CONNECTORS.has(w.toLowerCase()))) {
    const c = list.map((w) => /,$/.test(w)).lastIndexOf(true);
    if (c >= 0) cut(c + 1);
  }
  while (list.length && CONNECTORS.has(list[0].toLowerCase())) list.shift();
  // "del MINEDU", "Currículo Nacional de la Educación Básica del MINEDU": la sigla es el autor.
  const acr = list.findLastIndex((w, k) => k > 0 && /^(?:de|del|de\s?la)$/i.test(list[k - 1]) && /^\p{Lu}{2,}$/u.test(w.replace(/[^\p{L}]/gu, "")));
  if (acr > 0 && acr === list.length - 1 && !INSTITUTION.test(list[0])) cut(acr);
  if (!list.length) return null;
  out.length = 0;
  out.push(...list, ...tail);
  // "El Perú (2019)", "la Lima (2020)": un artículo delante de un lugar no es un autor.
  const before = normalize(words[i] ?? "").trim();
  if (names === 1 && out.length === 1 && ARTICLES.has(before) && PLACES.has(normalize(out[0]).trim())) return null;
  return out.join(" ");
}

// Grupos de partículas que forman parte de un apellido (en minúscula o mayúscula inicial).
const SURNAME_PARTICLES = [["de", "la"], ["de", "las"], ["de", "los"], ["van", "der"], ["van", "den"], ["von", "der"], ["del"], ["van"], ["von"], ["da"], ["di"], ["du"], ["dos"], ["das"], ["le"], ["ten"], ["ter"], ["della"], ["dello"]];
const ARTICLES = new Set(["el", "la", "los", "las", "del", "al", "en"]);
// Lugares frecuentes en tesis peruanas y latinoamericanas: delante de un año suelen ser contexto, no autor.
const PLACES = new Set(["peru", "lima", "cusco", "cuzco", "arequipa", "puno", "trujillo", "piura", "chiclayo", "iquitos", "huancayo", "tacna", "ayacucho", "cajamarca", "junin", "loreto", "ica", "callao", "bolivia", "chile", "colombia", "ecuador", "argentina", "mexico", "espana", "brasil", "venezuela", "paraguay", "uruguay", "cuba", "guatemala", "honduras", "panama", "costa rica", "latinoamerica", "america latina", "europa", "asia", "africa", "china", "japon", "francia", "alemania", "italia", "inglaterra",
  // Regiones y ciudades del Perú (y de Puno) que las tesis nombran como «un estudio en Huánuco (2019)».
  "huanuco", "juliaca", "moquegua", "apurimac", "abancay", "amazonas", "ancash", "huaraz", "huancavelica", "pasco", "cerro de pasco", "madre de dios", "puerto maldonado", "san martin", "tarapoto", "tumbes", "ucayali", "pucallpa", "lambayeque", "la libertad", "chimbote", "sullana", "ilave", "azangaro", "ayaviri", "yunguyo", "desaguadero", "huancane", "chucuito", "el collao", "carabaya", "putina", "andahuaylas", "jaen", "chachapoyas", "moyobamba",
  "estados unidos", "eeuu", "ee. uu.", "canada", "reino unido", "portugal", "india", "rusia", "australia", "nicaragua", "el salvador", "republica dominicana", "puerto rico", "oceania", "norteamerica", "sudamerica", "centroamerica",
  "bogota", "quito", "buenos aires", "la paz", "madrid", "barcelona", "ciudad de mexico", "guadalajara", "medellin", "guayaquil", "cochabamba", "sao paulo", "caracas"]);

/** Cuántas palabras antes de words[i] forman una partícula de apellido ("de la" → 2), o 0. */
function particleBefore(words, i) {
  // "Al Kaabi", "Al-Ghazali": solo con mayúscula ("al" es la contracción "a el").
  if (i >= 1 && words[i - 1] === "Al") return 1;
  // "del MINEDU": delante de una sigla no es partícula de apellido.
  if (/^\p{Lu}{2,}$/u.test((words[i] ?? "").replace(/[^\p{L}]/gu, ""))) return 0;
  for (const group of SURNAME_PARTICLES) {
    const n = group.length;
    if (i - n < 0) continue;
    const slice = words.slice(i - n, i).map((w) => w.toLowerCase());
    // Un "de" suelto no cuenta ("la teoría de Pérez"); "de la", "del", "van"… sí.
    if (slice.every((w, k) => w === group[k])) return n;
  }
  return 0;
}

// Palabras que pueden ir en minúscula dentro de un nombre de autor: "Ministerio de Salud", "De la Cruz".
const PARTICLES = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "&", "and", "of", "the", "for", "on", "in", "van", "von", "der", "den", "da", "do", "dos", "das", "di", "du", "le", "ten", "ter", "della", "dello", "et", "al", "al.", "en", "para"]);
// Comienzo de apellido en minúscula: "(de la Cruz, 2020)", "(van Dijk, 2008)".
const LOWER_SURNAME_START = /^(?:(?:de|del|la|las|los|van|von|der|den|da|di|du|dos|das|le|ten|ter|della|dello)\s+)+(?=\p{Lu})/u;

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "setiembre", "octubre", "noviembre", "diciembre", "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december", "primavera", "verano", "otono", "invierno"];
const NOT_AUTHORS = new Set(["capitulo", "tabla", "figura", "grafico", "cuadro", "anexo", "apendice", "seccion", "parte", "introduccion", "conclusiones", "conclusion", "resumen", "abstract", "metodologia", "resultados", "discusion", "objetivo", "objetivos", "hipotesis", "pregunta", "ecuacion", "nota", "fuente", "elaboracion"]);

const INSTITUTION = /^(?:Ministerio|Instituto|Organizaci[oó]n|Universidad|Direcci[oó]n|Gobierno|Municipalidad|Fondo|Banco|Comisi[oó]n|Consejo|Oficina|Superintendencia|Seguro|Centro|Asociaci[oó]n|Sociedad|Fundaci[oó]n|Agencia|Servicio|Unidad|Hospital|Defensor[ií]a|Colegio|Programa|Red|Federaci[oó]n|Comit[eé]|Secretar[ií]a|Departamento|World|National|American|Centers?|Organisation|Organization|Ministry|Department|Institute|Association|Society)$/u;
const LEGAL = /^(?:Ley|Decreto(?:\s+(?:Supremo|Legislativo|de\s+Urgencia))?|Resoluci[oó]n(?:\s+\p{L}+){0,3}|Ordenanza|Directiva|Constituci[oó]n Pol[ií]tica)\b/u;

/** "Pérez", "Braun y Clarke", "Organización Mundial de la Salud [OMS]": parece una lista de autores. */
/** "Basantes – Morales" → "Basantes-Morales" (guion con espacios por error de tipeo). */
const joinDash = (s) => s.replace(/(\p{L})\s+[–-]\s+(\p{Lu})/gu, "$1-$2");

function looksLikeAuthors(part) {
  const p = joinDash(part).replace(LEAD, "").replace(/[,\s]+$/, "");
  // Normas: "(Ley N.° 30220, 2014)", "(Decreto Supremo 004-2019-SA, 2019)": se aceptan (y el panel pregunta).
  if (LEGAL.test(p)) return p.length <= 120 && !/[=<>%]/.test(p);
  if (!/^\p{Lu}/u.test(p.replace(LOWER_SURNAME_START, "")) || !/\p{L}{2,}/u.test(p) || /[\d=<>%]/.test(p)) return false;
  const words = p.split(/[\s,]+/).filter(Boolean);
  // Títulos y rótulos de la tesis, no autores: "Capítulo III", "Tabla 2", "Figura", "Anexo B".
  if (NOT_AUTHORS.has(normalize(words[0] ?? "").trim()) || words.some((w) => /^[IVXLC]+\.?$/.test(w) && w.length > 1)) return false;
  // Cada palabra empieza en mayúscula (o es una partícula): "La anemia infantil" no es un autor.
  if (words.length <= 14 && words.every((w) => /^[\p{Lu}[(]/u.test(w) || PARTICLES.has(w.toLowerCase()))) return true;
  // Instituciones escritas con minúsculas: "Ministerio de salud", "EKF Diagnostic life" (el panel pregunta).
  const lower = words.filter((w) => /^\p{Ll}/u.test(w) && !PARTICLES.has(w.toLowerCase()));
  return words.length <= 10 && lower.length <= 2 && (INSTITUTION.test(words[0]) || /^\p{Lu}{2,}$/u.test(words[0]) || words.slice(0, 2).every((w) => /^\p{Lu}/u.test(w)));
}

/**
 * Citas autor-año: "(Pérez, 2020)", "(Pérez 2020)", "(Gómez, 2022; Ruiz, s. f.)", "[Pérez, 2020]",
 * "(véase Pérez, 2020)", "Pérez (2020)", "Gómez et al. (2022, p. 3)".
 */
export function detectCitations(text) {
  const src = String(text ?? "");
  const found = [];
  const re = /\(([^()]{1,220})\)|\[([^[\]]{1,220})\]/g;
  let m;
  while ((m = re.exec(src)) && found.length < MAX_CITATIONS) {
    const bracket = m[2] != null;
    const [open, close] = bracket ? ["[", "]"] : ["(", ")"];
    clean(m[1] ?? m[2])
      .split(";")
      .flatMap((f) => f.split(CITED_IN))
      .map((f) => f.trim())
      .filter(Boolean)
      .forEach((fragment, i) => {
        const d = dateIn(fragment);
        if (!d) return;
        const prefix = fragment.slice(0, d.start);
        let candidate = "";
        if (/\p{L}/u.test(prefix) && looksLikeAuthors(prefix)) {
          candidate = `${open}${fragment}${close}`;
        } else if (!bracket && i === 0 && d.start === 0) {
          const before = src.slice(0, m.index);
          const authors = narrativePhrase(before);
          // Tal como está escrito (con la coma de "Tasayco, (2023)"), para hallarla en Word.
          if (authors) candidate = `${authors}${/,?[^\S\n]*$/.exec(before)?.[0] ?? " "}(${fragment})`;
        }
        if (candidate && !found.includes(candidate)) found.push(candidate);
      });
  }
  return found;
}

/** "LeCun et al." → { surnames: ["LeCun"], etAl: true }; "Braun y Clarke" → 2 apellidos. */
function splitSurnames(part) {
  if (LEGAL.test(clean(part).replace(LEAD, ""))) return { surnames: [clean(part).replace(LEAD, "").replace(/[,\s]+$/, "")], etAl: false };
  part = joinDash(part);
  const etAl = /\bet\.?\s+al\b\.?/i.test(part);
  const stripped = part.replace(LEAD, "").replace(/\bet\.?\s+al\b\.?/gi, " ");
  // Una institución no se parte en su "y": "Ministerio de Agricultura y Riego", "Organisation for … and Development".
  // Solo se separa cuando tras la "y" empieza otra institución.
  const inst = INSTITUTION.test(clean(stripped).split(/\s+/)[0] ?? "");
  const splitter = inst ? new RegExp(`\\s*(?:;|,?\\s+(?:y|e|&|and)\\s+(?=${INSTITUTION.source.replace(/^\^|\$$/g, "")}\\b))\\s*`, "u") : /\s*(?:,|;|&|\by\b|\be\b|\band\b)\s*/;
  const surnames = stripped
    .split(splitter)
    .map((x) => clean(x))
    .filter((x) => /^\p{Lu}/u.test(x.replace(LOWER_SURNAME_START, "")));
  return { surnames: surnames.slice(0, 6), etAl };
}

/** "(LeCun et al., 2015)", "Braun y Clarke (2006)", "(Pérez, 2020, 2021)" → { surnames, etAl, years }. */
export function parseCitation(text) {
  const t = clean(text);
  const wrapped = /^[([].*[)\]]$/.test(t);
  let authors;
  let rest;
  if (wrapped) {
    const inner = t.slice(1, -1);
    const d = dateIn(inner);
    if (!d) return null;
    authors = inner.slice(0, d.start);
    rest = inner.slice(d.start);
  } else {
    const p = t.lastIndexOf("(");
    if (p < 0) return null;
    authors = t.slice(0, p);
    rest = t.slice(p + 1).replace(/\)$/, "");
  }
  const { surnames, etAl } = splitSurnames(authors.replace(/[,\s]+$/, ""));
  const years = datesAt(rest.trim());
  return surnames.length && years.length ? { surnames, etAl, years } : null;
}

/**
 * Cita agregada a mano (texto seleccionado en Word): se acepta con o sin paréntesis y aunque
 * no tenga año: "Pérez, s.f.", "Pérez 2020", "Ministerio de Salud".
 */
// Palabras con que suele empezar una selección hecha a mano: "Según el Ministerio…".
const MANUAL_LEAD = /^(?:seg[uú]n|como|de acuerdo (?:con|a)|para|tal como|conforme a|v[eé]ase|ver|cfr\.?)\s+(?:(?:el|la|los|las|lo)\s+)?/iu;

/** Limpia una selección de Word: caracteres invisibles, puntuación de los bordes y paréntesis a medias. */
function tidySelection(text) {
  let t = clean(String(text ?? "").replace(/[\u0000-\u001f\u200b-\u200f\u2028\u2029\ufeff]/g, " "));
  for (let i = 0; i < 3; i++) {
    t = t.replace(/^[\s.,;:«»"“”']+|[\s.,;:«»"“”']+$/gu, "");
    const opens = (t.match(/[([]/g) ?? []).length;
    const closes = (t.match(/[)\]]/g) ?? []).length;
    if (opens > closes && /^[([]/.test(t)) t = t.slice(1);
    else if (closes > opens && /[)\]]$/.test(t)) t = t.slice(0, -1);
  }
  return t.replace(MANUAL_LEAD, "").trim();
}

export function parseManual(text) {
  const t = tidySelection(text);
  if (!t || Array.from(t).length > MAX_MANUAL_CHARS) return null;
  const found = detectCitations(t);
  if (found.length) return found;
  if (parseCitation(t) || parseCitation(`(${t})`)) return [t];
  return looksLikeAuthors(t.replace(/^[([]|[)\]]$/g, "")) ? [t] : null;
}

function parseLoose(c) {
  const p = parseCitation(c) ?? parseCitation(`(${c})`);
  if (p) return p;
  const { surnames, etAl } = splitSurnames(c.replace(/^[([]|[)\]]$/g, ""));
  return surnames.length ? { surnames, etAl, years: [""] } : null;
}

/** Lo que se busca en Word: la cita sin el paréntesis o corchete de fuera. */
export const needleOf = (c) => (/^[([].*[)\]]$/.test(c) ? c.slice(1, -1) : c);

/**
 * Agrupa las citas del texto (y las agregadas a mano) en obras: mismos apellidos y año.
 * Una cita con varios años, "(Pérez, 2020, 2021)", pertenece a varias obras.
 */
export function buildWorks(body, extra = []) {
  const text = String(body ?? "");
  const sentences = text
    .split(/(?<=[.!?])\s+(?=\p{Lu})|\n+/u)
    .map(clean)
    .filter(Boolean);
  const citations = [...new Set([...detectCitations(text), ...(Array.isArray(extra) ? extra : [])])];
  const works = [];
  const byKey = new Map();
  for (const c of citations) {
    const p = parseLoose(c);
    if (!p) continue;
    for (const year of p.years) {
      // "et al." cuenta: "(Pérez, 2020)" y "(Pérez et al., 2020)" pueden ser obras distintas.
      const key = `${p.surnames.map((x) => normalize(x).trim()).join("|")}${p.etAl ? "|etal" : ""}|${year}`;
      let w = byKey.get(key);
      if (!w) {
        if (works.length >= MAX_REFS) return works;
        w = { id: `C${works.length + 1}`, key, keys: [key], citas: [], surnames: p.surnames, etAl: p.etAl, year, contextos: [], manual: false };
        byKey.set(key, w);
        works.push(w);
      }
      if (!w.citas.includes(c)) w.citas.push(c);
      w.etAl ||= p.etAl;
      w.manual ||= extra.includes?.(c) ?? false;
      for (const sentence of sentences) if (w.contextos.length < 5 && sentence.includes(needleOf(c)) && !w.contextos.includes(sentence)) w.contextos.push(sentence);
    }
  }
  return mergeAcronyms(works);
}

/** Junta una obra en otra (mismas citas, frases y claves). */
function absorb(into, from) {
  for (const c of from.citas) if (!into.citas.includes(c)) into.citas.push(c);
  for (const k of from.keys) if (!into.keys.includes(k)) into.keys.push(k);
  for (const x of from.contextos) if (into.contextos.length < 5 && !into.contextos.includes(x)) into.contextos.push(x);
  into.manual ||= from.manual;
}

/** "INEI (2020)" es la misma obra que "(Instituto Nacional de Estadística e Informática [INEI], 2020)". */
function mergeAcronyms(works) {
  const out = [];
  for (const w of works) {
    const acr = w.surnames.length === 1 && /^\p{Lu}{2,10}$/u.test(w.surnames[0]) ? w.surnames[0] : "";
    const full = acr && works.find((o) => o !== w && o.year === w.year && o.surnames.some((s) => new RegExp(`[[(]${acr}[\\])]`).test(s)));
    if (full) absorb(full, w);
    else out.push(w);
  }
  // Primero lo que se absorbió en otra obra; luego se renumera.
  return out.map((w, i) => ({ ...w, id: `C${i + 1}` }));
}

// Primera palabra de "autores" que suele ser un documento, una norma o un dato, no una persona.
// (Las normas legales —Ley, Decreto, Resolución…— sí son citas válidas en APA.)
const DOUBTFUL_FIRST = new Set(["encuesta", "censo", "informe", "plan", "programa", "manual", "guia", "proyecto", "base", "datos", "sistema", "estadisticas", "reporte", "boletin", "acuerdo", "convenio", "tabla", "figura"]);

/** Motivo para dudar de una obra (o "" si no hay): lo usa el panel para pedir confirmación. */
function doubtOf(w, hasBib) {
  if (w.choices?.length) return `Hay ${w.choices.length} referencias que podrían ser esta. Elige cuál.`;
  if (hasBib && !w.ref) return `No está en tu bibliografía.${w.refNote ? ` ${w.refNote}` : ""} Puede estar mal escrita, faltar la referencia o ser inventada.`;
  if (w.ref && w.refNote) return w.refNote;
  const first = normalize(w.surnames[0] ?? "").trim().split(" ")[0];
  if (!w.ref && DOUBTFUL_FIRST.has(first)) return "Parece el nombre de un documento o de un dato, no de un autor.";
  if (!w.ref && w.surnames.length === 1 && MONTHS.includes(normalize(w.surnames[0]).trim())) return `«${w.surnames[0]}» puede ser un mes o una estación, o un apellido.`;
  if (!w.ref && w.surnames.some((x) => x.split(/\s+/).slice(1).some((y) => /^\p{Ll}/u.test(y) && !PARTICLES.has(y.toLowerCase()))))
    return "Tiene palabras en minúscula: revisa que sea el nombre de un autor o institución.";
  const place = w.surnames.find((x) => PLACES.has(normalize(x).trim()));
  if (!w.ref && place) return `«${place}» puede ser un lugar o un apellido.`;
  // Narrativa tras un artículo: "La Universidad Nacional (2018) aprobó…".
  const narrative = w.citas.find((c) => !/^[([]/.test(c) && !/^\p{Lu}{2,10}\s*\(/u.test(c));
  if (!w.ref && narrative && w.contextos.some((x) => new RegExp(`(?:^|\\s)(?:el|la|los|las|del|al)\\s+${narrative.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu").test(x)))
    return "Va después de «el/la»: puede ser una institución que firma la obra (está bien) o un nombre común que no es autor.";
  if (w.surnames.length === 1 && !w.etAl && !w.ref && w.surnames[0].split(/\s+/).length >= 4 && !/\[/.test(w.surnames[0]))
    return "Es un nombre largo: puede ser una institución (está bien) o un título copiado como autor.";
  return "";
}

/** Total de citas en el texto: cada aparición cuenta una vez (una cita dentro de otra más larga no se cuenta doble). */
export function countCitations(body, works) {
  const text = String(body ?? "");
  const spans = [];
  for (const needle of new Set(works.flatMap((w) => w.citas.map(needleOf)))) {
    if (!needle) continue;
    for (let i = text.indexOf(needle); i >= 0 && spans.length < 20000; i = text.indexOf(needle, i + needle.length)) spans.push([i, i + needle.length]);
  }
  spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let n = 0;
  let end = -1;
  for (const [s, e] of spans) {
    if (e <= end) continue;
    n++;
    end = e;
  }
  return n;
}

// ---------- Bibliografía (APA) ----------

const MAX_AUTHORS = 30;
// "(2020)", "(2020a)", "(2020, 3 de mayo)", "(s. f.)", "(n.d.)", "(en prensa)".
// También «(14 de diciembre de 2023)» y «(Diciembre de 2020)»: la fecha completa delante del año.
const REF_DATE = /\(\s*(?:([12]\d{3}[a-z]?|s\.\s?f\.?|n\.\s?d\.?|en prensa|in press)(?:\s*,\s*[^()]{0,40})?|(?:\d{1,2}\s+de\s+)?(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|january|february|march|april|may|june|july|august|september|october|november|december)\s+(?:de\s+)?([12]\d{3}))\s*\)\.?/iu;
// "J.", "J. A.", "Ma.", "J.-P.", "R. del P." y, sin punto, una o dos iniciales sueltas ("Cárdenas, M").
const INITIALS = /^(?:(?:\p{Lu}\p{Ll}?\.(?:\s?-\s?|\s)?|(?:del?|de la)\s)+|\p{Lu}(?:\s\p{Lu})?|\p{Ll}\.)$/u;
const DOI = /(?:https?:\/\/(?:dx\.)?doi\.org\/|\bdoi:\s*)(10\.\d{4,9}\/[^\s]+)/i;
const THESIS = /\[\s*((?:tesis|trabajo|disertaci[oó]n|memoria|doctoral|master'?s?|dissertation|thesis)[^\]]*)\]/iu;
// "[Universidad Nacional del Altiplano]": tesis citada solo con la universidad.
const PUBLISHER_WORD = /\b(?:Company|Co\.|Inc\.?|Ltd\.?|S\.\s?A\.?|S\.\s?A\.\s?C\.?|Press|Publishing|Publishers|Editorial|Ediciones|Editores|Verlag|Books|Wiley|Elsevier|Springer|McGraw|Pearson|Freeman)\b/iu;
const INSTITUTION_IN = /(?:Universidad|Universidade|University|Pontificia|Instituto|Escuela)\b[^.,;()[\]]*/u;
const THESIS_INST = /\[\s*((?:Universidad|Universidade|Universitat|Università|University|Pontificia|Instituto|Escuela|Facultad)\b[^\]]*)\]/u;

/** "Braun, V., & Clarke, V." → [{ surname: "Braun", given: "V." }, …]; "Ministerio de Salud." → 1 autor (institución). */
// "María", "P. Anthony", "Juan C.": nombres de pila escritos (del todo o en parte) con letras.
const FULL_GIVEN = /^(?=.*\p{Ll}{2})(?:\p{Lu}\p{Ll}+|\p{Lu}\.)(?:\s(?:\p{Lu}\p{Ll}+|\p{Lu}\.))*\.?$/u;

function parseAuthors(text) {
  const s = String(text ?? "")
    // "Kahn, C. (Ed.)": libro editado; el editor queda como autor, sin la marca.
    .replace(/\s*\((?:Eds?|Coords?|Comps?|Dirs?)\.?\)\.?/giu, "")
    // "Arias, J. L. (with Covinos, M.)": coautor que Zotero escribe entre paréntesis.
    .replace(/\s*\((?:with|con)\s+([^()]+?)\.?\)\.?/giu, ", $1.")
    // "y otros" / "et al." al final de la lista de autores de una referencia.
    .replace(/,?\s*(?:y\s+otros|et\s+al)\.?,?\s*$/iu, "")
    // "Carmona, E.; Abad, M.": punto y coma entre autores.
    .replace(/(\p{Lu}\.)\s*;\s*/gu, "$1, ")
    .replace(/(\p{Lu}\.)\s+(?:&|y|e|and)\s+/gu, "$1, ")
    // "Navarro, Melisa & Rengifo, S.": "&"/"y" antes de otro "Apellido, X".
    // (No en "L., Fernández y Fernández, C. A.": ahí la "y" es parte del apellido.)
    .replace(/(?<=[\p{L}'’-]{2},\s*\p{Lu}\p{Ll}+)\s+(?:&|y|e|and)\s+(?=[\p{Lu}][\p{L}'’ -]*,\s*\p{Lu})/gu, ", ")
    .replace(/,?\s*(?:\.\.\.|…)\s*/g, ", ");
  const tokens = s.split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean);
  const isGiven = (t) => t && (INITIALS.test(t) || FULL_GIVEN.test(t));
  const out = [];
  for (let i = 0; i < tokens.length && out.length < MAX_AUTHORS; i++) {
    const tok = tokens[i].replace(/^(?:&|y|e|and)\s+/i, "").trim();
    const next = tokens[i + 1];
    // Nombre de pila escrito entero ("Navarro, María"): solo si encaja en el patrón Apellido, Nombre.
    const fullOk = next && FULL_GIVEN.test(next) && (i + 2 >= tokens.length || isGiven(tokens[i + 3]));
    if (next && (INITIALS.test(next) || fullOk)) {
      out.push({ surname: tok, given: next.replace(/(\p{Ll}{2})\.$/u, "$1") });
      i++;
    } else if (tok) out.push({ surname: tok.replace(/\.$/, ""), given: "" });
  }
  // Formato "Bilalis D, Kakabouke I, … y Hela D" (apellido + iniciales sin coma ni punto).
  const vanc = tokens.map((t) => /^(?:(?:&|y|e|and)\s+)?(\p{Lu}[\p{L}'’-]+(?:\s\p{Lu}[\p{L}'’-]+)*)\s(\p{Lu}{1,3})\.?$/u.exec(t));
  // También un solo autor: "Ander E. (2016)", "Diaz N. (2015)" (una o dos iniciales, sin coma).
  if ((tokens.length >= 2 || (tokens.length === 1 && vanc[0]?.[2].length <= 2 && !INSTITUTION.test(vanc[0][1].split(" ")[0]))) && vanc.every(Boolean)) return vanc.slice(0, MAX_AUTHORS).map((m) => ({ surname: m[1], given: m[2].split("").join(". ") + "." }));
  // Sin iniciales: es una institución, aunque su nombre tenga comas.
  if (!out.some((a) => a.given)) {
    const org = clean(s).replace(/\.$/, "");
    return org ? [{ surname: org, given: "" }] : [];
  }
  return out;
}

const JOURNAL_START = /^(?:Revista|Rev\b|Journal|Anales|Annals|Archivos|Archives|Bolet[ií]n|Bulletin|Cuadernos|Acta|Proceedings|International|Ciencia|Studies|Estudios)/iu;

/** "(S. d. X, Ed.) México: McGraw Hill. 978-1-45…" → editorial "McGraw Hill", lugar "México". */
function tidyPublisher(ref) {
  if (!ref.publisher) return;
  let pb = ref.publisher
    .replace(/^\([^()]*,\s*Eds?\.\)\s*/u, "")
    .replace(/[.,]?\s*(?:ISBN:?\s*)?97[89][\d-]{10,}\.?$/u, "")
    .replace(/^(?:Obtenido de|Recuperado de|Disponible en|Retrieved from)\s*:?\s*/iu, "")
    .replace(/\s*:\s*$/, "");
  const place = /^(\p{Lu}[\p{L} .,]{1,40}?):\s+(\S.*)$/u.exec(pb);
  if (place && place[1].trim().split(/\s+/).length <= 4 && !/^(?:En|In)$/i.test(place[1].trim())) {
    ref.place = clean(place[1]);
    pb = place[2];
  }
  ref.publisher = clean(pb).replace(/\.$/, "");
}

/** Datos de la fuente que siguen al título: revista, libro, capítulo o tesis. */
function parseSource(source, ref) {
  const src = clean(source).replace(/\.$/, "");
  if (!src) return;
  // "En A. Pérez (Ed.), Libro (2.ª ed., Vol. 2, pp. 12–30). Editorial." — editores opcionales.
  const chapter = /^(?:En|In)\s+(?:(.+?)\s*\((?:Eds?|Coords?|Comps?|Dirs?|Ed\. lit|Trads?)\.?\)\s*,\s*)?(.+?)\s*\(([^()]*?)\bpp?\.\s*([\p{L}]?\d+)(?:\s*[–-]\s*([\p{L}]?\d+))?\)\.?\s*(.*)$/iu.exec(src);
  if (chapter) {
    const extra = chapter[3];
    Object.assign(ref, {
      type: "CHAP",
      editors: chapter[1] ?? "",
      container: chapter[2],
      edition: /(\d+(?:st|nd|rd|th|\.?ª|º|ra|da|ta|ma|va)?\.?\s*(?:ed|edición|edicion)\.?)/iu.exec(extra)?.[1] ?? ref.edition,
      volume: /\bVol\.\s*(\w+)/i.exec(extra)?.[1] ?? "",
      sp: chapter[4],
      ep: chapter[5] ?? "",
      publisher: chapter[6].replace(/\.$/, ""),
    });
    return;
  }
  const series = /^(?:En|In)\s+(.+?)\s*\(([^()]*\b(?:ed\.|edición|Vol\.)[^()]*)\)\.?\s*(.*)$/iu.exec(src);
  if (series && INSTITUTION.test(series[1].split(/\s+/)[0])) {
    Object.assign(ref, {
      type: "BOOK",
      publisher: series[1],
      edition: /(\d+(?:st|nd|rd|th|\.?ª|º|ra|da|ta|ma|va)?\.?\s*(?:ed|edición|edicion)\.?)/iu.exec(series[2])?.[1] ?? ref.edition,
    });
    return;
  }
  if (series && /\b(?:Issue|Número|Number|No\.)\s*\w+/iu.test(series[2]) && !/\bed\.|edición/iu.test(series[2])) {
    Object.assign(ref, {
      type: "JOUR",
      container: series[1],
      volume: /\bVol\.\s*(\w+)/i.exec(series[2])?.[1] ?? "",
      issue: /\b(?:Issue|Número|Number|No\.)\s*(\w+)/iu.exec(series[2])?.[1] ?? "",
    });
    return;
  }
  if (series) {
    Object.assign(ref, {
      type: "CHAP",
      container: series[1],
      edition: /(\d+(?:st|nd|rd|th|\.?ª|º|ra|da|ta|ma|va)?\.?\s*(?:ed|edición|edicion)\.?)/iu.exec(series[2])?.[1] ?? ref.edition,
      volume: /\bVol\.\s*(\w+)/i.exec(series[2])?.[1] ?? "",
      publisher: series[3].replace(/\.$/, ""),
    });
    return;
  }
  const PAGES = String.raw`(?:[,:]\s*(?:pp?\.\s*)?([\p{L}]?\d+)(?:\s*[–-]\s*([\p{L}]?\d+))?)?`;
  // "10(1), 24–36": volumen y páginas sin nombre de revista (el autor lo olvidó).
  const bare = new RegExp(String.raw`^(\d+)\s*\(([^)]{1,20})\)\s*` + PAGES + "\\s*$", "u").exec(src);
  if (bare) {
    Object.assign(ref, { type: "JOUR", container: "", volume: bare[1], issue: bare[2], sp: bare[3] ?? "", ep: bare[4] ?? "" });
    return;
  }
  const onlyIssue = new RegExp(String.raw`^(.+?),\s*\((\d+)\)\s*` + PAGES + "\\s*$", "u").exec(src);
  if (onlyIssue && /\p{L}/u.test(onlyIssue[1]) && !/^\p{Ll}/u.test(onlyIssue[1])) {
    Object.assign(ref, { type: "JOUR", container: onlyIssue[1], volume: "", issue: onlyIssue[2], sp: onlyIssue[3] ?? "", ep: onlyIssue[4] ?? "" });
    return;
  }
  // "Ius Praxis , 115-134" / "127–144": solo páginas, sin volumen.
  const pagesOnly = /^(?:(.+?)\s*,\s*)?(?:pp?\.\s*)?(\d+)\s*[–-]\s*(\d+)$/u.exec(src);
  if (pagesOnly && !/\d|\(|,\s*(?:Vol|[IVXLC]{1,7}$)/.test(pagesOnly[1] ?? "") && !/^\p{Ll}/u.test(pagesOnly[1] ?? "")) {
    Object.assign(ref, { type: "JOUR", container: clean(pagesOnly[1] ?? ""), volume: "", issue: "", sp: pagesOnly[2], ep: pagesOnly[3] });
    return;
  }
  // "Journal of Blood Medicine, Volume 11, 465–470": "Volume"/"Vol." delante del volumen.
  const journal = new RegExp(String.raw`^(.+?),\s*(?:Vol(?:ume|umen|\.)?\s*)?(\d+|[IVXLC]{1,7}(?=\s*[(,]|\s*$))\s*(?:\(([^)]{1,20})\))?\s*` + PAGES, "u").exec(src);
  if (journal && !/^\p{Ll}/u.test(journal[1]) && /\p{L}/u.test(journal[1])) {
    let container = journal[1];
    // "…de larga duración. El caso andaluz (España). ARQ, 32(1)": el título seguía tras su punto.
    // Solo si el corte está tras una palabra larga o un paréntesis (no "Rev. Med.") y lo que pasa al
    // título no empieza como nombre de revista.
    const more = /^(.*(?:\p{L}{4}|\)))\.\s+(?=\p{Lu})(.{2,})$/u.exec(container);
    if (more && ref.title && !JOURNAL_START.test(more[1]) && more[1].trim().split(/\s+/).length >= 3) {
      ref.title = `${ref.title}. ${more[1]}`;
      container = more[2];
    }
    Object.assign(ref, { type: "JOUR", container, volume: journal[2], issue: journal[3] ?? "", sp: journal[4] ?? "", ep: journal[5] ?? "" });
    return;
  }
  const thesis = THESIS.exec(src);
  const thesisInst = thesis ? null : THESIS_INST.exec(src);
  if ((thesis || thesisInst) && /^\s*\[/.test(src)) {
    ref.type = "THES";
    ref.publisher ||= clean(thesis ? thesis[1].split(",").slice(1).join(",") : thesisInst[1]);
    return;
  }
  if (/^\(?\s*Tesis\b/iu.test(src)) {
    ref.type = "THES";
    ref.publisher ||= INSTITUTION_IN.exec(src)?.[0] ?? /\bU[A-Z]{2,7}\b/.exec(src)?.[0] ?? "";
    return;
  }
  if (ref.type !== "THES") ref.type = "BOOK";
  // "Editorial X. Pág. 173": el n.º de páginas del libro no es parte de la editorial.
  if (ref.publisher) return;
  const kept = [];
  for (const part of src.replace(/[.,]?\s*(?:(?:p[áa]gs?|pp?)\.\s*\d+(?:\s*[–-]\s*\d+)?|\d+\s*p[áa]?g?s?\.?)$/iu, "").split(/\.\s+/)) {
    if (/^\d+\s*\p{L}{0,3}\.?\s*(?:ed\.?|edici[oó]n|reimpresi[oó]n)$/iu.test(part.trim())) ref.edition ||= part.trim();
    else kept.push(part);
  }
  ref.publisher = clean(kept.join(". "));
}

/**
 * Una referencia APA de la bibliografía → { authors, year, title, type, container, volume, issue,
 * sp, ep, publisher, doi, url, raw }. Devuelve null si la línea no parece una referencia.
 */
export function parseReference(line) {
  const t = clean(line);
  if (t.length < 8 || t.length > 2000) return null;
  const m = REF_DATE.exec(t);
  if (!m || m.index === 0 || m.index > 800) return null;
  const authors = parseAuthors(t.slice(0, m.index).replace(/[,\s]+$/, ""));
  const date = dateIn(m[1] ?? m[2]);
  if (!authors.length || !date) return null;
  let rest = t.slice(m.index + m[0].length).trim();
  const doi = DOI.exec(rest)?.[1]?.replace(/[.,;]+$/, "") ?? "";
  const URL_PIECES = /(?:https?:\/\/|\bdoi:\s*)\S+(?:\s+(?!https?:)[^\s,;()]*[_/#=&+][^\s,;()]*)*/gi;
  let url = doi ? "" : (/https?:\/\/\S+(?:\s+(?!https?:)[^\s,;()]*[_/#=&+][^\s,;()]*)*/i.exec(rest)?.[0]?.replace(/\s+/g, "").replace(/[.,;]+$/, "") ?? "");
  // "https://doi.org/ISBN:" o "https://doi.org/" a secas: no es un enlace.
  if (/ISBN|:$/i.test(url) || /^https?:\/\/(?:dx\.)?doi\.org\/?$/i.test(url)) url = "";
  rest = rest
    .replace(URL_PIECES, "")
    .replace(/\b(?:Recuperado (?:el [^,]*,? )?de|Retrieved (?:[^,]*,? )?from|Disponible en)\s*:?\s*$/i, "")
    .trim();
  const ref = { authors, year: date.label, title: "", type: "GEN", container: "", editors: "", edition: "", volume: "", issue: "", sp: "", ep: "", publisher: "", place: "", doi, url, raw: t, more: /(?:y\s+otros|et\s+al)\.?,?\s*$/iu.test(t.slice(0, m.index).replace(/[,\s]+$/, "")) };
  // Título: hasta el primer punto (o ? / !) seguido de espacio, fuera de corchetes.
  const endAt = (marks, from = 0) => {
    let depth = 0;
    for (let i = from; i < rest.length; i++) {
      const ch = rest[i];
      if (ch === "[" || ch === "(") depth++;
      else if ((ch === "]" || ch === ")") && depth > 0) depth--;
      else if (depth === 0 && marks.includes(ch) && (i + 1 === rest.length || /\s/.test(rest[i + 1]))) return i + 1;
    }
    return rest.length;
  };
  let cut = endAt(".?!");
  // "What works? A review of methods. Journal…": el "?" es parte del título si lo que sigue hasta
  // el siguiente punto no es la fuente (no trae ", 12" de volumen) y después todavía queda la fuente.
  if (/[?!]$/.test(rest.slice(0, cut))) {
    const next = endAt(".", cut);
    const between = rest.slice(cut, next);
    if (next < rest.length && !/,\s*\d/.test(between) && !/^\s*(?:En|In)\s/.test(between) && rest.slice(next).trim()) cut = next;
  }
  let title = rest.slice(0, cut).trim();
  const thesis = THESIS.exec(title);
  const thesisInst = thesis ? null : THESIS_INST.exec(title);
  if (thesis) {
    ref.type = "THES";
    const parts = thesis[1].split(",");
    ref.publisher = clean(parts.slice(1).join(","));
    title = title.replace(thesis[0], " ");
  } else if (thesisInst) {
    ref.type = "THES";
    ref.publisher = clean(thesisInst[1]);
    title = title.replace(thesisInst[0], " ");
  } else {
    const paren = /\s*\(\s*(Tesis\b[^)]*)\)/iu.exec(title);
    if (paren && paren.index > 10) {
      ref.type = "THES";
      ref.publisher = INSTITUTION_IN.exec(paren[1])?.[0] ?? "";
      title = title.slice(0, paren.index).replace(/[\s,;:–-]+$/u, "");
    }
  }
  // "Manual de APA (7.ª ed.)" → edición aparte.
  const ed = /\s*\(([^()]*?\b(?:ed|edición|edicion)\.?)\)\s*\.?$/iu.exec(clean(title));
  if (ed) {
    const editions = [];
    for (const part of ed[1].split(";").map(clean).filter(Boolean)) {
      // "Freeman and Company, Ed." (Mendeley pone la editorial como editor) → editorial; "A. Pérez, Ed." → editor.
      const who = /^(.+?),?\s*\(?Eds?\.\)?$/u.exec(part);
      if (who && !/\d|edici[oó]n/iu.test(who[1])) {
        if (PUBLISHER_WORD.test(who[1]) || !/(?:^|\s)\p{Lu}\./u.test(who[1])) ref.publisher ||= who[1];
        else ref.editors ||= who[1];
      } else editions.push(part);
    }
    ref.edition = editions.join("; ");
    title = clean(title).slice(0, ed.index);
  }
  ref.title = clean(title).replace(/[\s.,;:]+$/, "");
  let source = rest.slice(cut);
  // "… de la world music. ¿Es posible una protección legal? El oído pensante": el «¿…?» es subtítulo.
  const question = /^\s*(¿[^?]{3,200}\?)/u.exec(source);
  if (question && ref.title && source.slice(question[0].length).trim()) {
    ref.title = `${ref.title}. ${question[1]}`;
    source = source.slice(question[0].length);
  }
  parseSource(source, ref);
  tidyPublisher(ref);
  // Fecha con mes o día («(2022, agosto 15)», «(14 de diciembre de 2023)») y enlace: página web o noticia, no libro.
  if (ref.type === "BOOK" && url && /\p{L}{3,}/u.test(m[0].replace(/s\.\s?f|n\.\s?d|en prensa|in press/iu, ""))) ref.type = "ELEC";
  if (/^\s*(?:Obtenido de|Recuperado de|Disponible en|Retrieved from)\b/iu.test(source) && url && ref.type === "BOOK") ref.type = "ELEC";
  if (LEGAL.test(authors[0].surname)) ref.type = "STAT";
  else if (ref.type === "GEN" && (ref.edition || ref.publisher)) ref.type = "BOOK";
  else if (ref.type === "GEN" && url) ref.type = "ELEC";
  return ref.title || ref.doi || ref.url ? ref : null;
}

/** Referencias de las líneas de la bibliografía (las que no lo parecen se ignoran). */
export function parseReferences(lines) {
  const out = [];
  for (const line of lines ?? []) {
    if (out.length >= MAX_REFS) break;
    const r = parseReference(line);
    if (r) out.push({ ...r, n: out.length + 1 });
  }
  return out;
}

/** Formas de un apellido para comparar: "Organización Mundial de la Salud [OMS]" → nombre y sigla. */
function nameKeys(name) {
  const raw = String(name ?? "");
  const keys = [normalize(raw.replace(/\[[^\]]*\]|\([^)]*\)/g, " ")).trim()];
  for (const m of raw.matchAll(/[[(]([^\])]{2,20})[\])]/g)) keys.push(normalize(m[1]).trim());
  return keys.filter(Boolean);
}

/** 2 = mismo nombre; 1 = la cita usa solo el primer apellido de uno compuesto ("Quispe" ↔ "Quispe Mamani"); 0 = distinto. */
function nameMatch(cited, refName) {
  const a = nameKeys(cited);
  const b = nameKeys(refName);
  if (a.some((x) => b.includes(x))) return 2;
  // "Quispe" ↔ "Quispe Mamani"; "Melisa Navarro" (nombre + apellido en la cita) ↔ "Navarro".
  // "Calvo" ↔ "Calvo-Brenes" (apellido compuesto con guion).
  return a.some((x) => b.some((y) => y.startsWith(`${x} `) || y.startsWith(`${x}-`) || x.endsWith(` ${y}`))) ? 1 : 0;
}

const yearKey = (y) => normalize(y).replace(/\s+/g, "").replace(/^nd$/, "sf");

/**
 * Empareja cada obra citada con su referencia (mismos apellidos en orden y mismo año). Nunca
 * elige al azar: si hay varias posibles devuelve `choices` y `doubt` para que la persona decida.
 * `decisions` guarda lo que la persona ya respondió (por clave de obra):
 *   chosen: Map clave → n.º de referencia; unlink: Set (no es esa referencia);
 *   merge: Map clave → clave (es la misma obra que otra); confirmed: Set (sí es una cita).
 * Devuelve las obras con `ref`, `refNote`, `choices`, `sameAs`, `doubt`, y las referencias que nadie cita.
 */
export function linkReferences(works, refs, decisions = {}) {
  const chosenMap = decisions.chosen ?? new Map();
  const unlink = decisions.unlink ?? new Set();
  const mergeMap = decisions.merge ?? new Map();
  const confirmed = decisions.confirmed ?? new Set();
  // Uniones que la persona confirmó: "(Pérez et al., 2020)" es la misma obra que "(Pérez, Gómez y Ruiz, 2020)".
  const base = [];
  for (const w of works ?? []) {
    const copy = { ...w, citas: [...w.citas], keys: [...(w.keys ?? [w.key])], contextos: [...w.contextos] };
    const target = mergeMap.get(copy.key);
    const into = target && base.find((o) => o.keys.includes(target));
    if (into) absorb(into, copy);
    else base.push(copy);
  }
  for (const w of base) {
    const target = mergeMap.get(w.key);
    const into = target && base.find((o) => o !== w && o.keys.includes(target));
    if (into) {
      absorb(into, w);
      w.merged = true;
    }
  }
  const used = new Set();
  const linked = base.filter((w) => !w.merged).map((w) => {
    // "(H. Zhang et al., 2026)": APA pone la inicial cuando dos primeros autores comparten apellido.
    const initialOf = (s) => /^((?:\p{Lu}\.\s?)+)\s*(?=\p{Lu}\p{Ll})/u.exec(s)?.[1].replace(/\s/g, "") ?? "";
    const bare = (s) => s.replace(/^(?:\p{Lu}\.\s?)+\s*(?=\p{Lu}\p{Ll})/u, "");
    const authorsOk = (r) =>
      w.surnames.length > 0 &&
      w.surnames.every((s, i) => {
        const a = r.authors[i];
        if (!a || !nameMatch(bare(s), a.surname)) return false;
        const ini = initialOf(s);
        return !ini || a.given.replace(/\s/g, "").startsWith(ini);
      }) &&
      (!w.etAl || r.authors.length > w.surnames.length || r.more);
    const candidates = (refs ?? []).filter(authorsOk);
    const wy = yearKey(w.year);
    // Mismo año; entre ellas, primero las que tienen tantos autores como pide la cita
    // (1 o 2 nombrados = esos mismos; "et al." = 3 o más).
    const sameYear = candidates.filter((r) => !wy || yearKey(r.year) === wy);
    const fits = (r) => (w.etAl ? r.authors.length >= 3 || r.more : r.authors.length === w.surnames.length && !r.more);
    const best = sameYear.filter(fits).length ? sameYear.filter(fits) : sameYear;
    const isUnlinked = w.keys.some((k) => unlink.has(k));
    const chosenN = w.keys.map((k) => chosenMap.get(k)).find((n) => n != null);
    const chosen = chosenN != null ? ((refs ?? []).find((r) => r.n === chosenN) ?? null) : null;
    let ref = isUnlinked ? null : (chosen ?? (best.length === 1 ? best[0] : null));
    const choices = !isUnlinked && !chosen && best.length > 1 ? [...best] : [];
    let refNote = isUnlinked ? "Le quitaste la referencia que le asigné." : "";
    // "2020" ↔ "2020a": solo si hay una única referencia así; si hay varias, se pregunta.
    if (!isUnlinked && !ref && !choices.length && wy && /^\d{4}/.test(wy)) {
      const near = candidates.filter((r) => yearKey(r.year).slice(0, 4) === wy.slice(0, 4));
      if (near.length === 1) {
        ref = near[0];
        refNote = `El año no coincide exacto: en el texto ${w.year}, en la bibliografía ${ref.year}.`;
      } else if (near.length > 1) choices.push(...near);
    }
    // Mismo autor con otro año: no se empareja (podría ser otra obra, o una inventada), solo se sugiere.
    if (!isUnlinked && !ref && !choices.length && candidates.length) {
      const who = (r) => `${r.authors[0].surname}${r.authors.length > 2 ? " et al." : r.authors[1] ? ` y ${r.authors[1].surname}` : ""} (${r.year})`;
      refNote = `Con ese año no está en la bibliografía; ahí figura ${candidates.slice(0, 3).map(who).join(", ")}.`;
    }
    if (ref && !chosen) {
      const partial = w.surnames.find((s, i) => nameMatch(bare(s), ref.authors[i].surname) === 1);
      if (partial) refNote ||= `La cita dice «${partial}» y la bibliografía «${ref.authors[w.surnames.indexOf(partial)].surname}».`;
      if (!w.etAl && ref.authors.length > w.surnames.length) refNote ||= `La referencia tiene ${ref.authors.length} autores y la cita nombra ${w.surnames.length}.`;
      if (w.etAl && ref.authors.length < 3) refNote ||= `La cita usa «et al.» y la referencia tiene ${ref.authors.length} autores.`;
    }
    if (ref) used.add(ref);
    for (const c of choices) used.add(c);
    return { ...w, ref: ref ?? null, refNote, choices };
  });
  // Citas distintas de una misma referencia son una sola obra: "(Pérez, Gómez y Ruiz, 2020)" y "(Pérez et al., 2020)".
  const merged = [];
  for (const w of linked) {
    const same = w.ref && merged.find((o) => o.ref === w.ref);
    if (same) {
      absorb(same, w);
      if (!same.refNote) same.refNote = w.refNote;
    } else merged.push({ ...w, citas: [...w.citas], keys: [...w.keys], contextos: [...w.contextos] });
  }
  const hasBib = (refs ?? []).length > 0;
  // Sin referencia que lo resuelva: "(Pérez et al., 2020)" podría ser la misma obra que "(Pérez, Gómez y Ruiz, 2020)".
  for (const w of merged) {
    if (w.ref || !w.etAl) continue;
    const full = merged.find((o) => o !== w && !o.ref && !o.etAl && o.year === w.year && o.surnames.length >= 3 && nameMatch(w.surnames[0], o.surnames[0]) === 2);
    if (full) w.sameAs = { key: full.key, cita: full.citas[0] };
  }
  const works2 = merged.map((w, i) => {
    const sure = w.keys.some((k) => confirmed.has(k));
    let doubt = sure ? "" : doubtOf(w, hasBib);
    if (!sure && w.sameAs) doubt = `¿Es la misma obra que ${w.sameAs.cita}? Si lo es, se cuenta una sola vez en el RIS.${doubt ? ` ${doubt}` : ""}`;
    return { ...w, id: `C${i + 1}`, doubt, confirmed: sure };
  });
  return { works: works2, uncited: (refs ?? []).filter((r) => !used.has(r)) };
}

// ---------- RIS ----------

const truncate = (s, max) => Array.from(String(s ?? "")).slice(0, max).join("");

function risLine(out, code, value) {
  const v = clean(value).replace(/[\r\n]/g, " ");
  if (v) out.push(`${code}  - ${v}`);
}

/** Entrada completa a partir de la referencia de la bibliografía. */
function risFromRef(w, r) {
  const out = [`TY  - ${r.type}`];
  for (const a of r.authors) risLine(out, "AU", a.given ? `${a.surname}, ${a.given}` : a.surname);
  risLine(out, "PY", /^\d{4}/.exec(r.year)?.[0] ?? "");
  risLine(out, "TI", r.title);
  if (r.type === "JOUR") risLine(out, "JO", r.container);
  else risLine(out, "T2", r.container);
  if (r.editors) risLine(out, "A2", r.editors);
  risLine(out, "ET", r.edition);
  risLine(out, "VL", r.volume);
  risLine(out, "IS", r.issue);
  risLine(out, "SP", r.sp);
  risLine(out, "EP", r.ep);
  risLine(out, "PB", r.publisher);
  risLine(out, "CY", r.place);
  risLine(out, "DO", r.doi);
  risLine(out, "UR", r.url);
  risLine(out, "ID", w.id);
  const more = r.more ? " Revisar: la referencia dice «y otros»; completa los demás autores en Mendeley." : "";
  risLine(out, "N1", truncate(`Citada en el texto como ${w.citas.join("; ")}.${w.refNote ? ` Revisar: ${w.refNote}` : ""}${more}`, MAX_NOTE_CHARS));
  return out;
}

/**
 * Una entrada RIS por obra. Con referencia: todos sus datos (título, revista, DOI…). Sin ella:
 * autores y año tal como están en la cita, y una nota para revisar que la obra exista.
 */
export function risFromWorks(works) {
  return works
    .map((w) => {
      let out;
      if (w.ref) out = risFromRef(w, w.ref);
      else {
        out = ["TY  - GEN"];
        for (const a of w.surnames) risLine(out, "AU", a);
        const year = /^\d{4}/.exec(w.year)?.[0] ?? "";
        risLine(out, "PY", year);
        risLine(out, "ID", w.id);
        const label = w.year && w.year !== year ? ` Año en el texto: ${w.year}${w.year.endsWith(".") ? "" : "."}` : "";
        const where = w.contextos[0] ? ` Frase: «${w.contextos[0]}»` : "";
        const missing = "ref" in w ? `SIN REFERENCIA en la bibliografía: revisa que esta obra exista.${w.refNote ? ` ${w.refNote}` : ""} ` : "";
        risLine(out, "N1", truncate(`${missing}Citada en el texto como ${w.citas.join("; ")}.${w.etAl ? " Tiene más autores (et al.)." : ""}${label}${where}`, MAX_NOTE_CHARS));
      }
      out.push("ER  - ");
      return out.join("\r\n");
    })
    .join("\r\n");
}
