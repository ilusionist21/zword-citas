// Casos difíciles de tesis reales: lo que debe detectar, lo que no, y lo que debe preguntar.
// Regla: nunca un dato equivocado en silencio. O acierta, o la cita queda como dudosa.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorks, detectCitations, linkReferences, parseReference, risFromWorks } from "../src/core/citas.js";

// [texto, citas esperadas]
const DETECTA = [
  ["Así lo dice de la Cruz (2020).", ["de la Cruz (2020)"]],
  ["Lo explica De la Cruz (2020).", ["De la Cruz (2020)"]],
  ["(de la Cruz, 2020)", ["(de la Cruz, 2020)"]],
  ["(van Dijk, 2008)", ["(van Dijk, 2008)"]],
  ["Lo analiza van Dijk (2008).", ["van Dijk (2008)"]],
  ["Según Del Río (2017) sí.", ["Del Río (2017)"]],
  ["Según O'Brien (2019) no.", ["O'Brien (2019)"]],
  ["(García-Márquez, 1967)", ["(García-Márquez, 1967)"]],
  ["(Pérez, 2020, p. 15)", ["(Pérez, 2020, p. 15)"]],
  ["(Pérez, 2020, pp. 15-20)", ["(Pérez, 2020, pp. 15-20)"]],
  ["(Freud, 1900/1999)", ["(Freud, 1900/1999)"]],
  ["Pérez y Gómez (2019) y Ruiz (2018).", ["Pérez y Gómez (2019)", "Ruiz (2018)"]],
  ["(Pérez & Gómez, 2019)", ["(Pérez & Gómez, 2019)"]],
  ["(Pérez, Gómez, & Ruiz, 2019)", ["(Pérez, Gómez, & Ruiz, 2019)"]],
  ["(MINSA, 2021)", ["(MINSA, 2021)"]],
  ["(Organización Mundial de la Salud [OMS], 2020)", ["(Organización Mundial de la Salud [OMS], 2020)"]],
  ["El método Delphi (Dalkey, 1963) sirve.", ["(Dalkey, 1963)"]],
  ["(Pérez, 2020; véase también Ruiz, 2019)", ["(Pérez, 2020)", "(véase también Ruiz, 2019)"]],
  ["Smith et al. (2015) and Jones (2016).", ["Smith et al. (2015)", "Jones (2016)"]],
  ["(Hernández-Sampieri y Mendoza, 2018)", ["(Hernández-Sampieri y Mendoza, 2018)"]],
  ["(Hernández et al., 2014, p. 4; Creswell, 2014)", ["(Hernández et al., 2014, p. 4)", "(Creswell, 2014)"]],
  ["(Pérez, 2020, como se citó en Gómez, 2021)", ["(Pérez, 2020)", "(Gómez, 2021)"]],
  ["(Vega, 1990, as cited in Mora, 2015)", ["(Vega, 1990)", "(Mora, 2015)"]],
  ["(e. g., Pérez, 2020)", ["(e. g., Pérez, 2020)"]],
  ["(Ley N.° 30220, 2014)", ["(Ley N.° 30220, 2014)"]],
  ["Según la OMS (2020) sí.", ["OMS (2020)"]],
  ["El modelo de Pérez (2020) funciona.", ["Pérez (2020)"]],
  // No son citas
  ["En 2020 (año de la pandemia) hubo cambios.", []],
  ["Se usó el SPSS (versión 25, 2019).", []],
  ["El Perú (2019) registró casos.", []],
  ["La muestra (n = 120, 2021) fue pequeña.", []],
  ["Resultados (Tabla 4, 2022).", []],
  ["(Pérez, comunicación personal, 3 de mayo de 2021)", []],
  ["Ver la página (p. 45).", []],
  // Formas reales de tesis de la UNA Puno
  ["Getawa et al., (2020) en Etiopía estudió.", ["Getawa et al., (2020)"]],
  ["Tasayco, (2023) concluyó.", ["Tasayco, (2023)"]],
  ["Internacionales\nMbowe et al., (2025) halló.", ["Mbowe et al., (2025)"]],
  ["Así lo indica Al Kaabi et al., (2023).", ["Al Kaabi et al., (2023)"]],
  ["En el Perú (Verano, 2025) hubo casos.", ["(Verano, 2025)"]],
  ["Meses (Ministerio de salud, 2024) atrás.", ["(Ministerio de salud, 2024)"]],
  ["Reyes Narváez et al., (2022) encontró.", ["Reyes Narváez et al., (2022)"]],
  ["Asimismo, Mujica et al., (2013) señala.", ["Mujica et al., (2013)"]],
  ["También, García y Plazas (2018) dicen.", ["García y Plazas (2018)"]],
  ["Conforme Mujica (1997) la quinua crece.", ["Mujica (1997)"]],
  ["Por otra parte, Cisneros-Bravo et al. (2023) halló.", ["Cisneros-Bravo et al. (2023)"]],
  ["En México, Carballo-Mendívil et al. (2025) usó.", ["Carballo-Mendívil et al. (2025)"]],
  ["En la UNA-Puno, Tapia Catacora (2023) analizó.", ["Tapia Catacora (2023)"]],
  ["con LoRA, y Fernández et al. (2025) ajustó.", ["Fernández et al. (2025)"]],
  ["El Currículo Nacional de la Educación Básica del MINEDU (2016) dice.", ["MINEDU (2016)"]],
  ["Según el Ministerio de Educación del Perú (2014) sí.", ["Ministerio de Educación del Perú (2014)"]],
  ["Además, Mujica et. al. (2013) dice.", ["Mujica et. al. (2013)"]],
  ["Se aplicó la Evaluación Censal (ECE-2019).", []],
  ["Altura (Basantes – Morales et al., 2019).", ["(Basantes – Morales et al., 2019)"]],
  ["Riesgo (Organisation for Economic Co-operation and Development, 2021).", ["(Organisation for Economic Co-operation and Development, 2021)"]],
  ["Según Pérez, Gómez y Ruiz (2019) sí.", ["Pérez, Gómez y Ruiz (2019)"]],
];

test("detección: casos difíciles", () => {
  const fallas = [];
  for (const [t, esperado] of DETECTA) {
    const obtuvo = detectCitations(t);
    if (JSON.stringify(obtuvo) !== JSON.stringify(esperado)) fallas.push(`${t}\n  esperado ${JSON.stringify(esperado)}\n  obtuvo   ${JSON.stringify(obtuvo)}`);
  }
  assert.deepEqual(fallas, []);
});

test("ambiguos: se detectan pero preguntan", () => {
  for (const t of ["La Universidad Nacional (2018) aprobó.", "Lima (2020) es la capital.", "Dato (Encuesta Nacional de Hogares, 2019).", "Durante (Marzo, 2020) hubo cuarentena.", "Datos (Ministerio de salud, 2024)."]) {
    const w = linkReferences(buildWorks(t), []).works[0];
    assert.ok(w?.doubt, `${t} debe quedar como dudosa`);
  }
  for (const t of ["Según Pérez (2020) sí.", "(Ley N.° 30220, 2014)", "Según la OMS (2020) sí."]) {
    const w = linkReferences(buildWorks(t), []).works[0];
    assert.equal(w?.doubt, "", `${t} no necesita pregunta`);
  }
});

// [referencia, comprobación]
const REFERENCIAS = [
  ["Pérez, J. y Gómez, A. (2020). Título del artículo. Revista Peruana, 5(1), 1–10.", (r) => r.authors.length === 2 && r.title === "Título del artículo" && r.container === "Revista Peruana" && r.type === "JOUR"],
  ["De la Cruz, M. (2019). Libro de prueba. Editorial Universitaria.", (r) => r.authors[0].surname === "De la Cruz" && r.type === "BOOK" && r.publisher === "Editorial Universitaria"],
  ["García-Márquez, G. (1967). Cien años de soledad. Sudamericana.", (r) => r.authors[0].surname === "García-Márquez" && r.publisher === "Sudamericana"],
  ["Ministerio de Salud [MINSA]. (2021). Plan nacional de anemia 2021–2025. https://www.gob.pe/minsa", (r) => r.title === "Plan nacional de anemia 2021–2025" && r.url === "https://www.gob.pe/minsa"],
  ["Smith, J. A., & Lee, K. (2018). What works? A review of methods. Journal of Testing, 12(3), 45–67. doi:10.1234/jt.2018.003", (r) => r.title === "What works? A review of methods" && r.container === "Journal of Testing" && r.doi === "10.1234/jt.2018.003" && r.volume === "12"],
  ["Lee, K. (2020). Is it real? Journal of Doubt, 2(1), 3–4.", (r) => r.title === "Is it real?" && r.container === "Journal of Doubt" && r.volume === "2"],
  ["Soto, M. (2019). ¿Por qué leer? Editorial Andina.", (r) => r.title === "¿Por qué leer?" && r.publisher === "Editorial Andina" && r.type === "BOOK"],
  ["Soto, M. (2021). ¿Por qué leer? Una guía práctica. Editorial Andina.", (r) => r.title === "¿Por qué leer? Una guía práctica" && r.publisher === "Editorial Andina"],
  ["Rojas, P. (2022, 15 de marzo). La anemia sigue. El Comercio. https://elcomercio.pe/x", (r) => r.year === "2022" && r.title === "La anemia sigue"],
  ["Vega, L. (2017). Tesis sobre suelos [Tesis de licenciatura, Universidad Nacional de San Agustín]. Repositorio UNSA.", (r) => r.type === "THES" && r.publisher === "Universidad Nacional de San Agustín" && r.title === "Tesis sobre suelos"],
  ["Ruiz, A. (2020). Capítulo. En B. Soto (Ed.), Libro grande (2.ª ed., pp. 5–9). Editorial X.", (r) => r.type === "CHAP" && r.container === "Libro grande" && r.edition === "2.ª ed." && r.sp === "5" && r.ep === "9" && r.publisher === "Editorial X"],
  ["Smith, A. (2010). Methods. In B. Jones & C. Lee (Eds.), Handbook of methods (pp. 1–20). Wiley.", (r) => r.type === "CHAP" && r.container === "Handbook of methods" && r.editors === "B. Jones & C. Lee" && r.publisher === "Wiley"],
  ["American Psychological Association. (2020). Publication manual of the American Psychological Association (7th ed.). https://doi.org/10.1037/0000165-000", (r) => r.authors.length === 1 && r.title === "Publication manual of the American Psychological Association" && r.edition === "7th ed." && r.doi === "10.1037/0000165-000"],
  ["Hernández, R., Fernández, C., & Baptista, P. (2014). Metodología de la investigación (6.ª ed.). McGraw-Hill.", (r) => r.authors.length === 3 && r.title === "Metodología de la investigación" && r.edition === "6.ª ed." && r.publisher === "McGraw-Hill"],
  ["Hernández-Sampieri, R., & Mendoza, C. P. (2018). Metodología de la investigación: Las rutas cuantitativa, cualitativa y mixta. McGraw-Hill.", (r) => r.title === "Metodología de la investigación: Las rutas cuantitativa, cualitativa y mixta" && r.authors[1].given === "C. P."],
  ["Lee, K. (2021). Deep nets. PLOS ONE, 16(4), e0249404. https://doi.org/10.1371/journal.pone.0249404", (r) => r.container === "PLOS ONE" && r.sp === "e0249404" && r.doi === "10.1371/journal.pone.0249404"],
  ["Gómez, L. (2015). Estudio local. Revista X, 3(1), pp. 20-30.", (r) => r.container === "Revista X" && r.sp === "20" && r.ep === "30"],
  ["Instituto Nacional de Estadística e Informática. (2021). Perú: Encuesta Demográfica y de Salud Familiar 2020. INEI.", (r) => r.authors.length === 1 && r.title === "Perú: Encuesta Demográfica y de Salud Familiar 2020" && r.publisher === "INEI"],
  ["Ley N.° 30220. (2014). Ley Universitaria. Diario Oficial El Peruano.", (r) => r.type === "STAT" && r.title === "Ley Universitaria"],
  ["Pérez, J. (2020a). Primera obra. Editorial.", (r) => r.year === "2020a"],
  // Formas reales de bibliografías de tesis de la UNA Puno
  ["Cárdenas, M (1944). Descripción preliminar de la quinua. Revista X, 2(1), 1-5.", (r) => r.authors[0].surname === "Cárdenas" && r.authors[0].given === "M"],
  ["Castillo, R. del P. (2023). Procrastinación laboral. Editorial Y.", (r) => r.authors[0].surname === "Castillo" && r.authors[0].given === "R. del P."],
  ["Kennelly, P. J., Botham, K. M., McGuinness, O. P. & Weil, P. Anthony. (2026). Harper’s illustrated biochemistry (33rd ed.). Mcgraw Hill.", (r) => r.authors.length === 4 && r.authors[3].given === "P. Anthony" && r.edition === "33rd ed."],
  ["Martínez Sixto, L., Fernández y Fernández, C. A., y Millán Hernández, C. E. (2025). Comparación de LLMs. Revista X, 1(2), 3-4.", (r) => r.authors.map((a) => a.surname).join("|") === "Martínez Sixto|Fernández y Fernández|Millán Hernández"],
  ["Navarro, Melisa & Rengifo, S. (2021). Factores asociados. Editorial.", (r) => r.authors.map((a) => a.surname).join("|") === "Navarro|Rengifo"],
  ["Marieb, E. & Hoehn, k. (2022). Anatomía humana (12th ed.). Pearson.", (r) => r.authors.length === 2],
  ["Bilalis D, Kakabouke I, Karkanis A, y Hela D, (2012) Seed and saponin production. Journal X, 4(2), 1-9.", (r) => r.authors.length === 4 && r.authors[0].surname === "Bilalis" && r.authors[0].given === "D."],
  ["Carmona, E.; Abad, M. (2008). Aplicación del compost. Mundi-Prensa.", (r) => r.authors.map((a) => a.surname).join("|") === "Carmona|Abad"],
  ["Salinas, Andrés y otros., (2008). Efecto de las heladas. Revista X, 4(1), 1-5.", (r) => r.authors.length === 1 && r.more === true],
  ["Organisation for Economic Co-operation and Development. (2021). OECD digital education outlook 2021. OECD Publishing.", (r) => r.authors.length === 1 && r.publisher === "OECD Publishing"],
];

test("bibliografía: referencias difíciles", () => {
  const fallas = [];
  for (const [linea, ok] of REFERENCIAS) {
    const r = parseReference(linea);
    let bien = false;
    try {
      bien = !!r && ok(r);
    } catch {}
    if (!bien) fallas.push(`${linea}\n  ${JSON.stringify(r && { ...r, raw: undefined })}`);
  }
  assert.deepEqual(fallas, []);
});

test("partículas: la cita «de la Cruz» se empareja con «De la Cruz, M.»", () => {
  const refs = [parseReference("De la Cruz, M. (2019). Libro de prueba. Editorial Universitaria."), parseReference("van Dijk, T. A. (2008). Discourse and power. Palgrave.")].map((r, i) => ({ ...r, n: i + 1 }));
  const { works, uncited } = linkReferences(buildWorks("Así lo dice de la Cruz (2019). Otros (van Dijk, 2008)."), refs);
  assert.deepEqual(works.map((w) => w.ref?.title), ["Libro de prueba", "Discourse and power"]);
  assert.deepEqual(uncited, []);
  assert.match(risFromWorks(works), /AU {2}- De la Cruz, M\./);
});

test("tesis reales: enlaces que no deben fallar", () => {
  const refs = [
    "Zhang, H., Li, W., & Liu, Y. (2026). SceneLLM. Journal Z, 1(2), 3-9.",
    "Zhang, T., Kishore, V., & Wu, F. (2020). BERTScore. Journal Z, 1(2), 3-9.",
    "Zhang, H., Ko, A., & Mo, B. (2020). Third. Journal Z, 1(2), 3-9.",
    "Calvo-Brenes, P., Zambrano, D., & Picado, F. (2020). Agua. Editorial.",
    "Salinas, Andrés y otros., (2008). Efecto de las heladas. Revista X, 4(1), 1-5.",
    "Organisation for Economic Co-operation and Development. (2021). OECD outlook. OECD Publishing.",
    "Ministerio de Educación del Perú. (2014). Marco de buen desempeño. MINEDU.",
  ].map((l, i) => ({ ...parseReference(l), n: i + 1 }));
  const text = "(H. Zhang et al., 2026). (T. Zhang et al., 2020). (Zhang et al., 2020). (Calvo et al., 2020). (Salinas et al., 2008). (Organisation for Economic Co-operation and Development, 2021). Según el Ministerio de Educación del Perú (2014) sí.";
  const { works } = linkReferences(buildWorks(text), refs);
  const by = (c) => works.find((w) => w.citas.some((x) => x.includes(c)));
  assert.equal(by("H. Zhang").ref?.title, "SceneLLM");
  assert.equal(by("T. Zhang").ref?.title, "BERTScore");
  assert.equal(by("(Zhang et al., 2020)").ref, null, "sin inicial y con dos Zhang 2020: se pregunta");
  assert.equal(by("(Zhang et al., 2020)").choices.length, 2);
  assert.equal(by("Calvo").ref?.title, "Agua");
  assert.match(by("Calvo").doubt, /Calvo-Brenes/, "apellido incompleto: se confirma");
  assert.equal(by("Salinas").ref?.title, "Efecto de las heladas");
  assert.match(risFromWorks([by("Salinas")]), /y otros/);
  assert.equal(by("Organisation").ref?.title, "OECD outlook");
  assert.equal(by("Ministerio de Educación").ref?.title, "Marco de buen desempeño");
});

test("RIS: campos bien separados en referencias reales difíciles", () => {
  const ref = (l) => parseReference(l);
  // Tesis citada solo con la universidad entre corchetes.
  let r = ref("Cutipa, N. (2019). Factores de riesgo de anemia [Universidad Nacional del Altiplano]. https://repositorio.unap.edu.pe/handle/20.500.14082/13106");
  assert.equal(r.type, "THES");
  assert.equal(r.title, "Factores de riesgo de anemia");
  assert.equal(r.publisher, "Universidad Nacional del Altiplano");
  // URL partida por el salto de línea del PDF.
  r = ref("Asencio, E. (2020). Propiedades psicométricas [Universidad Católica Santo Toribio de Mogrovejo]. https://tesis.usat.edu.pe/bitstream/20.500.12423/4022/3/TL_A rella_Torres.pdf");
  assert.equal(r.url, "https://tesis.usat.edu.pe/bitstream/20.500.12423/4022/3/TL_Arella_Torres.pdf");
  assert.equal(r.publisher, "Universidad Católica Santo Toribio de Mogrovejo");
  // Editorial puesta como editor por Mendeley, y la edición aparte.
  r = ref("Nelson, D. & Cox, M. (2021). Lehninger Principles of Biochemistry (W. H. Freeman and Company, Ed.; 7th ed.).");
  assert.equal(r.type, "BOOK");
  assert.equal(r.publisher, "W. H. Freeman and Company");
  assert.equal(r.edition, "7th ed.");
  r = ref("Pérez, A. (2019). Libro de prueba (A. Gómez, Ed.; 2.ª ed.). Editorial Universitaria.");
  assert.equal(r.editors, "A. Gómez");
  assert.equal(r.edition, "2.ª ed.");
  assert.equal(r.publisher, "Editorial Universitaria");
  // "e" en vez de "y" antes de un apellido con I-; el n.º de páginas no es la editorial.
  r = ref("Tapia, M.E., Cañahua, A., e Ignacio, S., (2014). Razas de Quinuas del Perú. Asociación Nacional de Productores Ecológicos del Perú. Pág. 173.");
  assert.deepEqual(r.authors.map((a) => a.surname), ["Tapia", "Cañahua", "Ignacio"]);
  assert.equal(r.publisher, "Asociación Nacional de Productores Ecológicos del Perú");
  // Páginas tras dos puntos.
  r = ref("Lumsden, R.D.; Millner, P.D. (1986) Suppression of lettuce drop. Plant Dis., 70: 197-201.");
  assert.deepEqual([r.container, r.volume, r.sp, r.ep], ["Plant Dis.", "70", "197", "201"]);
  // Volumen y páginas sin nombre de revista: no se inventa la revista.
  r = ref("Dávila-Torres, G. A. (2020). Impacto de la COVID-19 en odontología. 10(1), 24–36. https://doi.org/10.15446/aoc.v10n3.89052");
  assert.deepEqual([r.type, r.container, r.volume, r.issue, r.sp, r.ep], ["JOUR", "", "10", "1", "24", "36"]);
  // Título con un punto dentro: el resto del título no pasa a la revista.
  r = ref("Flores Ruiz, D. (2018). Aportaciones de los servicios sociales a los cuidados de larga duración. El caso andaluz (España). ARQ, 32(1), 205– 218.");
  assert.equal(r.title, "Aportaciones de los servicios sociales a los cuidados de larga duración. El caso andaluz (España)");
  assert.equal(r.container, "ARQ");
  // …pero las abreviaturas y los nombres de revista se quedan como están.
  assert.equal(ref("Pérez, J. (2020). Un título. Rev. Med. Hered., 31(2), 10–20.").container, "Rev. Med. Hered.");
  assert.equal(ref("Gil, J. (2015). Título largo de ejemplo. Anales de la Facultad. Universidad de Lima, 76(2), 1–9.").title, "Título largo de ejemplo");
});

test("RIS: revistas con punto en el nombre y editoriales sin «Company»", () => {
  let r = parseReference("Maquera, B. (2024). Inteligencias múltiples y rendimiento académico. Horizontes. Revista de Investigación en Ciencias de la Educación, 8(35), 1989–2002.");
  assert.equal(r.title, "Inteligencias múltiples y rendimiento académico");
  assert.equal(r.container, "Horizontes. Revista de Investigación en Ciencias de la Educación");
  r = parseReference("Zambrano, J. (2023). Análisis del clima escolar. DISCE. Revista Científica Educativa y Social, 2(2), 249–267.");
  assert.equal(r.container, "DISCE. Revista Científica Educativa y Social");
  r = parseReference("Sherwood, L. (2022). Fisiología humana (Cengage Learning, Ed.; 10th ed.).");
  assert.deepEqual([r.publisher, r.editors, r.edition], ["Cengage Learning", "", "10th ed."]);
  r = parseReference("Ticona, J. (2018). El estrés y el rendimiento laboral. [Tesis de licenciatura, Universidad Nacional del Altiplano].");
  assert.deepEqual([r.type, r.publisher], ["THES", "Universidad Nacional del Altiplano"]);
});

test("RIS: segunda ronda de referencias reales", () => {
  const ref = (l) => parseReference(l);
  let r = ref("Getawa, S. (2020). Hematological abnormalities. Journal of Blood Medicine, Volume 11, 465–478.");
  assert.deepEqual([r.container, r.volume, r.sp, r.ep], ["Journal of Blood Medicine", "11", "465", "478"]);
  r = ref("Pérez, D., & Puentes, A. (2022). Clima escolar. Pensamiento y Acción, (32), 51–71.");
  assert.deepEqual([r.container, r.volume, r.issue, r.sp, r.ep], ["Pensamiento y Acción", "", "32", "51", "71"]);
  r = ref("Abugoch, L. E. (2009). Quinoa: Composition and chemistry. In Advances in Food and Nutrition Research (1st ed., Vol. 58, Issue 09). Elsevier Inc.");
  assert.deepEqual([r.type, r.container, r.volume, r.edition, r.publisher], ["CHAP", "Advances in Food and Nutrition Research", "58", "1st ed.", "Elsevier Inc"]);
  r = ref("Gómez, L., & Aguilar, E. (2016). Guía de cultivo de la quinua. In Organización de las Naciones Unidas para la Alimentación y la Agricultura (2nd ed.).");
  assert.deepEqual([r.type, r.publisher, r.edition], ["BOOK", "Organización de las Naciones Unidas para la Alimentación y la Agricultura", "2nd ed."]);
  r = ref("Ramos, J. (1977). Comportamiento de seis variedades de quinua. Tesis de Ing. Agro. Universidad Nacional del Altiplano. Facultad de Ciencias Agrarias. Puno, Perú. 105 p");
  assert.deepEqual([r.type, r.publisher], ["THES", "Universidad Nacional del Altiplano"]);
  r = ref("Meza, E. (2015). Abonamiento orgánico en quinua. Tesis Agronomía. UNSCH. Ayacucho – Perú.");
  assert.deepEqual([r.type, r.publisher], ["THES", "UNSCH"]);
  r = ref("Pérez, W. (2018). Adaptación de variedades de quinua en San Pedro de Chonta – 2017, (tesis ingeniero agrónomo) Huánuco, Perú.");
  assert.deepEqual([r.type, r.title], ["THES", "Adaptación de variedades de quinua en San Pedro de Chonta – 2017"]);
  r = ref("Churata, J. A. (2019). Informe en la empresa SURAGROAS E.I.R.L. [Universidad Nacional San Agustín de Arequipa]. http://repositorio.unsa.edu.pe/bitstream/handle/UNSA/11278/IAchtoja.pdf? sequence=1&isAllowed=y");
  assert.deepEqual([r.type, r.publisher, r.url], ["THES", "Universidad Nacional San Agustín de Arequipa", "http://repositorio.unsa.edu.pe/bitstream/handle/UNSA/11278/IAchtoja.pdf?sequence=1&isAllowed=y"]);
  r = ref("National Plant Food Institute. (2001). Manual de fertilizantes. Editorial Limusa, S.A. de C.V. Grupo Noriega Editores. 17ma Reimpresión. 292 p");
  assert.deepEqual([r.publisher, r.edition], ["Editorial Limusa, S.A. de C.V. Grupo Noriega Editores", "17ma Reimpresión"]);
});

test("bibliografía: el índice y la metodología no se confunden con ella", async () => {
  const { collect } = await import("../src/core/citas.js");
  const { body, bibLines } = collect([
    "ÍNDICE", "3.4.3 Fuentes de información", "BIBLIOGRAFÍA", "ANEXOS",
    "3.4.3 Fuentes de información", "La fuente fue primaria (Hernández et al., 2014).",
    "BIBLIOGRAFÍA", "Hernández, R. (2014). Metodología de la investigación. McGraw Hill.", "ANEXOS", "Anexo 1",
  ]);
  assert.deepEqual(bibLines, ["Hernández, R. (2014). Metodología de la investigación. McGraw Hill."]);
  assert.match(body, /Hernández et al\., 2014/);
});

test("lugares: «un estudio en Huánuco (2019)» no es un autor", () => {
  const works = linkReferences(buildWorks("Un estudio en Huánuco (2019) halló esto. Otro (Huánuco, Perú 2019) también."), []).works;
  for (const w of works) assert.ok(w.doubt, `${w.citas[0]} debe preguntar o no detectarse`);
});

test("referencias con la fecha completa delante del año y lugar antes de «y»", () => {
  let r = parseReference("Clip, R. (14 de Diciembre de 2023). Who owns a sound recording? Obtenido de Go Clip: https://goclip.org/en/music");
  assert.equal(r.year, "2023");
  r = parseReference("Stoner, R., & Dutra, J. (Diciembre de 2020). Recording Industry Association of America.");
  assert.equal(r.year, "2020");
  assert.deepEqual(r.authors.map((a) => a.surname), ["Stoner", "Dutra"]);
  const refs = [parseReference("Zirena, M. (2019). Influencia de la educación financiera. Revista X, 1(1), 1-2.")].map((x) => ({ ...x, n: 1 }));
  const { works } = linkReferences(buildWorks("Lleva al fracaso de muchos adolescentes en el Perú y Zirena (2019) concluyó que sí."), refs);
  assert.deepEqual(works.map((w) => w.citas[0]), ["Zirena (2019)"]);
  assert.equal(works[0].ref?.n, 1);
});

test("autores: «(Ed.)» y «(with X)» de Zotero", () => {
  assert.deepEqual(parseReference("Kahn, C. (Ed.). (2000). Manual Merck de veterinaria. Océano.").authors, [{ surname: "Kahn", given: "C." }]);
  assert.deepEqual(parseReference("Arias, J. L. (with Covinos, M.). (2021). Diseño y metodología de la investigación. Enfoques Consulting.").authors.map((a) => a.surname), ["Arias", "Covinos"]);
});

test("«Cuba y Rojas (2019)» son dos autores aunque Cuba sea un país", () => {
  const refs = [parseReference("Cuba, L., & Rojas, M. (2019). La contabilidad gubernamental. Universidad Privada de Pucallpa.")].map((x) => ({ ...x, n: 1 }));
  const { works } = linkReferences(buildWorks("Cuba y Rojas (2019), realizaron la investigación."), refs);
  assert.equal(works[0].ref?.n, 1);
});

test("un solo autor con la inicial sin coma: «Ander E. (2016)»", () => {
  assert.deepEqual(parseReference("Ander E. (2016). Diccionario de Psicología (3ra. edición). Editorial Brujas.").authors, [{ surname: "Ander", given: "E." }]);
  assert.deepEqual(parseReference("Baena Paz, G. (2014). Metodología de la investigación. Patria.").authors, [{ surname: "Baena Paz", given: "G." }]);
  assert.equal(parseReference("UNESCO. (2023). Informe mundial. UNESCO.").authors[0].surname, "UNESCO");
});

test("RIS: tercera ronda (tesis UNAP de Derecho, Economía, Turismo, Veterinaria y Trabajo Social)", () => {
  const ref = (l) => parseReference(l);
  let r = ref("Chiong, F. (2018). Gestión colectiva de derechos de autor, especialmente la música,. Santiago de Chile: Universidad de Chile.");
  assert.deepEqual([r.title, r.publisher, r.place], ["Gestión colectiva de derechos de autor, especialmente la música", "Universidad de Chile", "Santiago de Chile"]);
  r = ref("Olave, S. (2020). La música de tradición oral. ¿Es posible una protección legal más allá del derecho de autor? El oído pensante, 8, 61–104.");
  assert.equal(r.title, "La música de tradición oral. ¿Es posible una protección legal más allá del derecho de autor?");
  assert.equal(r.container, "El oído pensante");
  r = ref("Gutiérrez, W. (2019). Los contratos atípicos . Ius Praxis , 115-134.");
  assert.deepEqual([r.type, r.container, r.volume, r.sp, r.ep], ["JOUR", "Ius Praxis", "", "115", "134"]);
  r = ref("Clip, R. (14 de Diciembre de 2023). Who owns a sound recording? Obtenido de Go Clip: https://goclip.org/en/music/recording");
  assert.deepEqual([r.type, r.publisher], ["ELEC", "Go Clip"]);
  r = ref("Kemp, S. (2022, agosto 15). La audiencia de TikTok [Noticias]. HootSuite. https://blog.hootsuite.com/es/informe");
  assert.equal(r.type, "ELEC");
  r = ref("Thaler, R. (2000). Del homo economicus al homo sapiens. Journal of Economic Perspectives, XVIII, 735–774.");
  assert.deepEqual([r.container, r.volume, r.sp, r.ep], ["Journal of Economic Perspectives", "XVIII", "735", "774"]);
  r = ref("Sotomayor, M. (2018). Propuesta de difusión turística. Caso de estudio: cantón Loja, Ecuador. Revista SIEMBRA, 6(1), 68 - 84.");
  assert.deepEqual([r.title, r.container], ["Propuesta de difusión turística. Caso de estudio: cantón Loja, Ecuador", "Revista SIEMBRA"]);
  r = ref("Rivera, A. (2024). Canine distemper virus. In Life (Vol. 14, Issue 8). Multidisciplinary Digital Publishing Institute (MDPI).");
  assert.deepEqual([r.type, r.container, r.volume, r.issue], ["JOUR", "Life", "14", "8"]);
  r = ref("Hernandez-Sampieri, H., & Mendoza, C. P. (2018). Metodología de investigación (Primera Edicion ed.). (S. d. Interamericana Editores, Ed.) Mexico: Mc Graw Hill Education. 978-1-4562-6096-5");
  assert.deepEqual([r.publisher, r.place, r.edition], ["Mc Graw Hill Education", "Mexico", "Primera Edicion ed."]);
  assert.match(risFromWorks([{ id: "C1", citas: ["(Chiong, 2018)"], ref: ref("Chiong, F. (2018). Gestión colectiva. Santiago de Chile: Universidad de Chile."), refNote: "" }]), /CY {2}- Santiago de Chile/);
});
