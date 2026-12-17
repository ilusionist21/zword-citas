// Pruebas de la lógica de citas: `npm test` (node --test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorks, collect, countCitations, detectCitations, linkReferences, parseCitation, parseManual, parseReference, parseReferences, risFromWorks } from "../src/core/citas.js";

test("detecta citas entre paréntesis, varias juntas y narrativas", () => {
  assert.deepEqual(
    detectCitations("Algo (Pérez, 2020). Otros (Rivera, 2021; Gómez et al., 2022). En los datos (2020) no."),
    ["(Pérez, 2020)", "(Rivera, 2021)", "(Gómez et al., 2022)"],
  );
  assert.deepEqual(
    detectCitations("Braun y Clarke (2006) lo usan. Según Quispe Mamani (2021) también. Ruiz, Soto y Paz (2019) coinciden. Gómez et al. (2022) no."),
    ["Braun y Clarke (2006)", "Quispe Mamani (2021)", "Ruiz, Soto y Paz (2019)", "Gómez et al. (2022)"],
  );
});

test("lee apellidos y año de cada cita", () => {
  assert.deepEqual(parseCitation("(LeCun et al., 2015)"), { surnames: ["LeCun"], etAl: true, years: ["2015"] });
  assert.deepEqual(parseCitation("Braun y Clarke (2006)"), { surnames: ["Braun", "Clarke"], etAl: false, years: ["2006"] });
  assert.deepEqual(parseCitation("(Kahneman & Tversky, 1979)"), { surnames: ["Kahneman", "Tversky"], etAl: false, years: ["1979"] });
  assert.deepEqual(parseCitation("(Pérez, 2020a, 2020b, p. 4)"), { surnames: ["Pérez"], etAl: false, years: ["2020a", "2020b"] });
  assert.deepEqual(parseCitation("(véase Pérez, s.f.)"), { surnames: ["Pérez"], etAl: false, years: ["s. f."] });
});

test("reconoce los formatos que antes fallaban", () => {
  const t =
    "A (Pérez 2020). B (Gómez et al. 2019). C (Ruiz, s. f.). D (Soto, en prensa). E [Paz, 2018]. " +
    "F (véase Rivera, 2017). G (Lima, 2020, 2021). H (Vega, 1990, citado en Mora, 2015). I (cfr. Díaz, 2016, p. 9).";
  assert.deepEqual(detectCitations(t), [
    "(Pérez 2020)",
    "(Gómez et al. 2019)",
    "(Ruiz, s. f.)",
    "(Soto, en prensa)",
    "[Paz, 2018]",
    "(véase Rivera, 2017)",
    "(Lima, 2020, 2021)",
    "(Vega, 1990)",
    "(Mora, 2015)",
    "(cfr. Díaz, 2016, p. 9)",
  ]);
  const works = buildWorks(t);
  assert.deepEqual(
    works.map((w) => `${w.surnames.join("+")}|${w.year}`),
    ["Pérez|2020", "Gómez|2019", "Ruiz|s. f.", "Soto|en prensa", "Paz|2018", "Rivera|2017", "Lima|2020", "Lima|2021", "Vega|1990", "Mora|2015", "Díaz|2016"],
  );
  assert.equal(countCitations(t, works), 10);
  const ris = risFromWorks(works);
  assert.equal((ris.match(/^TY {2}-/gm) || []).length, 11);
  assert.match(ris, /AU {2}- Ruiz\r\nID {2}- C3\r\nN1 {2}- .*Año en el texto: s\. f\. Frase/, "sin PY cuando no hay año");
});

test("no confunde números ni paréntesis comunes con citas", () => {
  assert.deepEqual(detectCitations("La muestra (N = 2019) y el periodo (2010-2020), en 2020 (ver tabla 3) y (Figura 2, 2021) (Encuesta nacional 2019)."), []);
});

test("cita agregada a mano: con o sin paréntesis y sin año", () => {
  assert.deepEqual(parseManual("(Pérez, 2020)"), ["(Pérez, 2020)"]);
  assert.deepEqual(parseManual("Pérez, s.f."), ["Pérez, s.f"]);
  assert.deepEqual(parseManual("Ministerio de Salud"), ["Ministerio de Salud"]);
  assert.equal(parseManual("la muestra fue pequeña"), null);
  assert.equal(parseManual("La anemia infantil sigue"), null);
  assert.equal(parseManual("Capítulo III"), null);
  assert.equal(parseManual("Tabla 2"), null);
  assert.deepEqual(detectCitations("Ver (Figura Anual, 2020) y (Fuente, 2019)."), []);
  // Selecciones imperfectas hechas en Word.
  assert.deepEqual(parseManual("(Ríos, s. f."), ["Ríos, s. f"]);
  assert.deepEqual(parseManual(" Ríos, s. f.); "), ["Ríos, s. f"]);
  assert.deepEqual(parseManual("según el Ministerio de Salud del Perú,"), ["Ministerio de Salud del Perú"]);
  assert.deepEqual(parseManual("Ministerio\u200b de Salud\r"), ["Ministerio de Salud"]);
  assert.equal(parseManual(""), null);
  assert.equal(parseManual("   \r "), null);
  assert.deepEqual(parseManual("Organización Mundial de la Salud [OMS]"), ["Organización Mundial de la Salud [OMS]"]);
  assert.equal(parseManual("x".repeat(300)), null);
  const body = "Según el Ministerio de Salud, la anemia sube (Pérez, 2020).";
  const works = buildWorks(body, ["Ministerio de Salud"]);
  assert.deepEqual(works.map((w) => [w.surnames.join("+"), w.year, w.manual]), [["Pérez", "2020", false], ["Ministerio de Salud", "", true]]);
  assert.equal(countCitations(body, works), 2);
  assert.ok(!/PY {2}- \r/.test(risFromWorks(works)));
});

test("no lee la bibliografía del final", () => {
  const { body } = collect(["Uno (Pérez, 2020).", "VII. REFERENCIAS", "Gómez, J. (2019). Algo (Ruiz, 2018).", "Anexos", "Tabla (Soto, 2017)."]);
  assert.deepEqual(detectCitations(body), ["(Pérez, 2020)", "(Soto, 2017)"]);
});

test("agrupa en obras, cuenta todas las apariciones y arma el RIS", () => {
  const body = "Uno (Pérez, 2020). Dos (Pérez, 2020; Gómez et al., 2019). Pérez (2020) insiste.";
  const works = buildWorks(body);
  assert.deepEqual(works.map((w) => [w.id, w.surnames.join("+"), w.year, w.citas.length]), [["C1", "Pérez", "2020", 2], ["C2", "Gómez", "2019", 1]]);
  assert.equal(countCitations(body, works), 4);
  const ris = risFromWorks(works);
  assert.equal((ris.match(/^TY {2}- GEN\r$/gm) || []).length, 2);
  assert.match(ris, /^AU {2}- Pérez\r$/m);
  assert.match(ris, /^PY {2}- 2020\r$/m);
  assert.match(ris, /N1 {2}- Citada en el texto como \(Pérez, 2020\); Pérez \(2020\)\. Frase: «Uno \(Pérez, 2020\)\.»/);
  assert.match(ris, /Tiene más autores \(et al\.\)/);
  assert.ok(ris.endsWith("ER  - "));
  assert.ok(!/[^\r]\n/.test(ris), "líneas con CRLF");
});

test("texto basura o enorme nunca rompe nada", () => {
  for (const junk of ["", "((((", ")(", "(, 2020)", "(2020, 2021)", "a".repeat(50000), "(".repeat(5000) + "Pérez, 2020" + ")".repeat(5000), null, undefined]) {
    const works = buildWorks(junk);
    assert.equal(typeof risFromWorks(works), "string");
    assert.equal(typeof countCitations(junk, works), "number");
  }
});

const TESIS = [
  "Capítulo II. Marco teórico",
  "El aprendizaje profundo cambió todo (LeCun et al., 2015). Braun y Clarke (2006) propusieron el análisis temático.",
  "Según Quispe (2021), la IA ayuda. La anemia preocupa (OMS, 2020). Hay estudios nutricionales (Ríos, n.d.).",
  "Un autor inventado lo afirma (Fantasma, 2019). Otro cambia el año (Bandura, 1978).",
  "Referencias",
  "Bandura, A. (1977). Social learning theory. Prentice Hall.",
  "Braun, V., & Clarke, V. (2006). Using thematic analysis in psychology. Qualitative Research in Psychology, 3(2), 77–101. https://doi.org/10.1191/1478088706qp063oa",
  "LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436–444. https://doi.org/10.1038/nature14539.",
  "Organización Mundial de la Salud [OMS]. (2020). Informe mundial sobre la anemia. https://www.who.int/anemia",
  "Quispe Mamani, J. C. (2021). Inteligencia artificial en tesis andinas [Tesis de maestría, Universidad Nacional del Altiplano]. Repositorio UNA.",
  "Ríos, P. (s. f.). Nutrición infantil en el Perú. Recuperado de https://example.org/ninos",
  "Vaswani, A., Shazeer, N., Parmar, N., Uszkoreit, J., Jones, L., Gomez, A. N., Kaiser, L., & Polosukhin, I. (2017). Attention is all you need. Advances in Neural Information Processing Systems, 30, 5998–6008.",
  "Anexos",
  "Anexo 1. Matriz de consistencia (2024).",
];

test("lee referencias APA: revista, libro, tesis, institución, capítulo", () => {
  const lecun = parseReference(TESIS[7]);
  assert.equal(lecun.type, "JOUR");
  assert.deepEqual(lecun.authors.map((a) => a.surname), ["LeCun", "Bengio", "Hinton"]);
  assert.equal(lecun.title, "Deep learning");
  assert.equal(lecun.container, "Nature");
  assert.deepEqual([lecun.volume, lecun.issue, lecun.sp, lecun.ep], ["521", "7553", "436", "444"]);
  assert.equal(lecun.doi, "10.1038/nature14539");
  assert.equal(parseReference(TESIS[5]).type, "BOOK");
  assert.equal(parseReference(TESIS[5]).publisher, "Prentice Hall");
  const tesis = parseReference(TESIS[9]);
  assert.equal(tesis.type, "THES");
  assert.equal(tesis.publisher, "Universidad Nacional del Altiplano");
  assert.equal(tesis.title, "Inteligencia artificial en tesis andinas");
  assert.equal(parseReference(TESIS[8]).authors.length, 1);
  assert.equal(parseReference(TESIS[10]).year, "s. f.");
  const cap = parseReference("Torres, M. (2022). Aprendizaje automático. En A. Pérez & B. Soto (Eds.), Manual de datos (pp. 12–30). Editorial Andina.");
  assert.deepEqual([cap.type, cap.container, cap.sp, cap.ep, cap.publisher], ["CHAP", "Manual de datos", "12", "30", "Editorial Andina"]);
  assert.equal(parseReference("Capítulo II. Marco teórico"), null);
  assert.equal(parseReference("(2020) sin autor"), null);
});

test("empareja citas con la bibliografía y marca las que faltan", () => {
  const { body, bibLines } = collect(TESIS);
  assert.equal(bibLines.length, 7, "los anexos no son bibliografía");
  const refs = parseReferences(bibLines);
  assert.equal(refs.length, 7);
  const { works, uncited } = linkReferences(buildWorks(body), refs);
  const by = (s) => works.find((w) => w.citas.some((c) => c.includes(s)));
  assert.equal(by("LeCun").ref.title, "Deep learning");
  assert.equal(by("Braun").ref.doi, "10.1191/1478088706qp063oa");
  assert.equal(by("Quispe").ref.type, "THES", "Quispe ↔ Quispe Mamani");
  assert.equal(by("OMS").ref.title, "Informe mundial sobre la anemia", "la sigla [OMS] también vale");
  assert.equal(by("Ríos").ref.year, "s. f.", "n.d. = s. f.");
  assert.equal(by("Fantasma").ref, null, "cita sin referencia");
  assert.equal(by("Bandura").ref, null, "otro año: no se empareja a la fuerza");
  assert.match(by("Bandura").refNote, /Bandura \(1977\)/);
  assert.deepEqual(uncited.map((r) => r.authors[0].surname), ["Bandura", "Vaswani"]);

  const ris = risFromWorks(works);
  assert.match(ris, /TY {2}- JOUR\r\nAU {2}- LeCun, Y\.\r\nAU {2}- Bengio, Y\.\r\nAU {2}- Hinton, G\.\r\nPY {2}- 2015\r\nTI {2}- Deep learning\r\nJO {2}- Nature\r\nVL {2}- 521\r\nIS {2}- 7553\r\nSP {2}- 436\r\nEP {2}- 444\r\nDO {2}- 10\.1038\/nature14539\r\n/);
  assert.match(ris, /AU {2}- Fantasma\r\nPY {2}- 2019\r\nID {2}- C\d+\r\nN1 {2}- SIN REFERENCIA/);
  assert.match(ris, /N1 {2}- SIN REFERENCIA[^\r]*Bandura \(1977\)/);
  const sufijo = linkReferences(buildWorks("X (Bandura, 1977a)."), refs).works[0];
  assert.equal(sufijo.ref.publisher, "Prentice Hall", "1977a ↔ 1977 sí se empareja");
  assert.match(sufijo.refNote, /año no coincide/);
  assert.match(risFromWorks([sufijo]), /Revisar: El año no coincide/);
  assert.equal((ris.match(/^ER {2}- $/gm) ?? []).length, works.length);
});

test("sin bibliografía el RIS sigue como antes y nada se rompe", () => {
  const { works, uncited } = linkReferences(buildWorks("Algo (Pérez, 2020)."), []);
  assert.equal(works[0].ref, null);
  assert.deepEqual(uncited, []);
  for (const junk of [null, "", "()", "(((", "Pérez, (2020", "a".repeat(5000), "Pérez, J. (2020).", ") (2020) (", "&, ., (2020). ."]) {
    parseReference(junk);
  }
  assert.deepEqual(parseReferences(null), []);
});

test("agrupa bien: et al. aparte, misma referencia junta, siglas con su nombre", () => {
  const t =
    "Primera vez (Pérez, Gómez y Ruiz, 2020) y luego (Pérez et al., 2020). Otra obra (Pérez, 2020). " +
    "Según el INEI (2020). Datos (Instituto Nacional de Estadística e Informática [INEI], 2020). En (Marzo, 2020) no.";
  const works = buildWorks(t);
  const keys = works.map((w) => w.key);
  assert.ok(keys.includes("perez|2020") && keys.includes("perez|etal|2020"), "(Pérez, 2020) ≠ (Pérez et al., 2020)");
  assert.equal(works.find((w) => w.citas.some((c) => c.includes("INEI"))).citas.length, 2, "INEI (2020) es la misma obra");
  assert.match(linkReferences(works, []).works.find((w) => w.citas.some((c) => c.includes("Marzo"))).doubt, /mes/, "un mes puede ser apellido: se pregunta");

  const refs = parseReferences(["Pérez, A., Gómez, B., & Ruiz, C. (2020). Uno. Revista, 1(1), 1–2.", "Pérez, J. (2020). Dos. Editorial."]);
  const linked = linkReferences(works, refs).works;
  const uno = linked.find((w) => w.ref?.title === "Uno");
  assert.deepEqual(uno.citas, ["(Pérez, Gómez y Ruiz, 2020)", "(Pérez et al., 2020)"], "misma referencia = una obra");
  assert.equal(linked.find((w) => w.citas.includes("(Pérez, 2020)")).ref.title, "Dos", "un solo autor ↔ referencia de un autor");
});

test("nunca adivina: pregunta si hay varias referencias posibles y respeta lo que eliges", () => {
  const refs = parseReferences(["Soto, A. (2018). Tres. Ed.", "Soto, B. (2018). Cuatro. Ed.", "Quispe Mamani, J. (2021). Q. Ed.", "Lima, A., & Paz, B. (2019). L. Ed."]);
  const works = buildWorks("(Soto, 2018). Según Quispe (2021). (Lima et al., 2019).");
  const r = linkReferences(works, refs).works;
  const soto = r.find((w) => w.citas[0].includes("Soto"));
  assert.equal(soto.ref, null, "dos Soto (2018): no elige");
  assert.equal(soto.choices.length, 2);
  assert.match(soto.doubt, /Elige cuál/);
  assert.match(r.find((w) => w.citas[0].includes("Quispe")).doubt, /Quispe Mamani/);
  assert.match(r.find((w) => w.citas[0].includes("Lima")).doubt, /et al\./);
  assert.match(risFromWorks([soto]), /SIN REFERENCIA/, "sin decidir no se le ponen datos de otra obra");

  const elegida = linkReferences(works, refs, { chosen: new Map([[soto.key, 2]]) });
  assert.equal(elegida.works.find((w) => w.citas[0].includes("Soto")).ref.title, "Cuatro");
  assert.deepEqual(elegida.uncited.map((x) => x.title).filter((x) => x === "Tres"), ["Tres"]);

  const quispe = r.find((w) => w.citas[0].includes("Quispe"));
  const sinRef = linkReferences(works, refs, { unlink: new Set([quispe.key]) }).works.find((w) => w.citas[0].includes("Quispe"));
  assert.equal(sinRef.ref, null, "«no es esta» quita la referencia");
  const ok = linkReferences(works, refs, { confirmed: new Set([quispe.key]) }).works.find((w) => w.citas[0].includes("Quispe"));
  assert.equal(ok.doubt, "");
  assert.equal(ok.ref.title, "Q");
});

test("sin bibliografía: pregunta si «et al.» es la misma obra y marca documentos", () => {
  const works = buildWorks("(Pérez, Gómez y Ruiz, 2020) y (Pérez et al., 2020). Dato (Encuesta Nacional de Hogares, 2019).");
  const r = linkReferences(works, []).works;
  const et = r.find((w) => w.etAl);
  assert.match(et.doubt, /misma obra que \(Pérez, Gómez y Ruiz, 2020\)/);
  assert.match(r.find((w) => w.citas[0].includes("Encuesta")).doubt, /documento o de un dato/);
  const unidas = linkReferences(works, [], { merge: new Map([[et.key, et.sameAs.key]]) }).works;
  assert.equal(unidas.filter((w) => w.citas.some((c) => c.includes("Pérez"))).length, 1);
});
