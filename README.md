# ZWord Citas: complemento para Microsoft Word

Detecta las **citas del texto** de una tesis en Word y las convierte en un archivo **RIS** para Mendeley. Nada más.

- **Analizar**: cuenta las citas autor-año y las **resalta en amarillo**: (Pérez, 2020), (Pérez 2020), Pérez y Gómez (2019), (García et al., 2018, p. 4), (Ruiz, s. f.), (Soto, en prensa), [Paz, 2018], (véase Rivera, 2017), (Lima, 2020, 2021), (Vega, 1990, citado en Mora, 2015), (Organización Mundial de la Salud [OMS], 2019). El botón **Quitar resaltado / Resaltar en amarillo** alterna el resaltado.
- **Agregar cita seleccionada**: si alguna cita no se reconoció, selecciónala en el documento y pulsa el botón; se suma a la cuenta, se resalta y entra al RIS.
- **RIS**: una entrada por obra (mismos autores y año) con los apellidos, el año y la frase donde se cita. **Descargar .ris** o **Copiar RIS**.
- Si la tesis tiene una sección **Referencias** o **Bibliografía** al final, cada cita se empareja con su referencia APA (mismos apellidos en orden y mismo año) y el RIS lleva sus datos completos: tipo (artículo, libro, capítulo, tesis, web), título, revista, volumen, número, páginas, editorial, DOI y URL.
- Las citas **sin referencia** salen primero en la lista, con un aviso: pueden estar mal escritas o ser inventadas (por ejemplo, por una IA). Si el autor está en la bibliografía con otro año, no se empareja a la fuerza: se sugiere cuál es. En el RIS llevan la nota «SIN REFERENCIA».
- Las referencias que ninguna cita nombra se listan aparte («Referencias que no citas») y no van al RIS.
- Cada obra tiene una papelera para sacarla de la lista y del RIS (con «Deshacer» y «Recuperar»).
- **Nunca adivina.** Si algo no es seguro, lo marca como **cita dudosa** y, al terminar el análisis, te propone revisarlas una por una con un diálogo (SweetAlert2), llevándote a cada cita en el documento:
  - varias referencias posibles (dos «Soto (2018)»): eliges cuál, o «Ninguna es»;
  - emparejamiento parcial («Quispe» ↔ «Quispe Mamani», «et al.» con 2 autores, «2020a» ↔ «2020»): confirmas o lo desvinculas;
  - sin referencia, o con forma de documento o norma («Ley…», «Encuesta…»): confirmas que es cita o la quitas;
  - sin bibliografía, «(Pérez et al., 2020)» junto a «(Pérez, Gómez y Ruiz, 2020)»: confirmas si es la misma obra.
  Mientras no decidas, la obra va al RIS **sin** datos de otra referencia y con una nota. Tus respuestas se conservan al volver a analizar.
- Agrupa como APA: «(Pérez, 2020)» y «(Pérez et al., 2020)» son obras distintas; citas distintas de una misma referencia («(Pérez, Gómez y Ruiz, 2020)» y luego «(Pérez et al., 2020)») son una sola; «INEI (2020)» se une con «(Instituto Nacional de Estadística e Informática [INEI], 2020)». Meses y estaciones («(Marzo, 2020)») no cuentan como autores.

Todo ocurre en el equipo: no se envía nada a internet.

## Instalarlo en cualquier PC (un clic)

El panel está publicado en GitHub Pages: <https://ilusionist21.github.io/zword-citas/src/taskpane.html>. Solo son archivos: las citas se analizan dentro de Word, en la PC, y no se envían a ningún sitio.

1. `npm run empaquetar` crea `dist/ZWord-Citas.zip` (unos pocos KB: el manifiesto y el instalador).
2. En la otra PC: descomprimir y doble clic en **INSTALAR.bat**. Registra el complemento en Word para ese usuario. No instala nada más, no deja nada encendido y no necesita ser administrador.
3. Word: **Inicio › ZWord › Revisar citas**. Para quitarlo: menú Inicio › «Desinstalar ZWord Citas».

Para publicar cambios del panel basta con subirlos a `main`: GitHub Pages los sirve en unos minutos.

## Cargarlo en Word (Windows, desarrollo, con `manifest.dev.xml`)

Requiere Node.js 18 o superior.

1. **Certificado local** (una sola vez). Word solo abre paneles por HTTPS; esto crea un certificado de desarrollo para `localhost` y lo añade a los certificados de confianza de Windows (pide confirmación):

   ```powershell
   npm run certificado
   ```

2. **Abrir Word con el complemento**. Inicia el servidor local, registra el complemento y abre Word:

   ```powershell
   npm run cargar
   ```

   En Word: **Inicio › ZWord › Revisar citas**.

3. **Quitarlo** cuando quieras:

   ```powershell
   npm run descargar
   ```

Para probar el panel sin Word: `npm run servidor` y abre `http://localhost:3197/taskpane.html` (modo de prueba con texto pegado).

## Cómo usarlo

1. Abre tu tesis y pulsa **Inicio › ZWord › Revisar citas**, y luego **Analizar**.
2. Verás «Se encontraron N citas» y las citas resaltadas en amarillo en el documento.
3. ¿Falta alguna? Selecciónala en el documento y pulsa **Agregar cita seleccionada**.
4. **Descargar .ris** o **Copiar RIS** e impórtalo en Mendeley (*Archivo › Importar › RIS*).

## Límites

- Sin bibliografía, una cita solo trae apellidos y año: en Mendeley cada obra llega sin título; complétalo allí.
- Emparejar con la bibliografía no prueba que la obra exista: si la cita y su referencia se inventaron juntas, coinciden. Para eso hay que buscar el DOI o el título en una base real (necesita internet; no está incluido).
- Cada referencia debe estar en su propio párrafo y seguir APA (Autor, A. A. (año). Título. Fuente.).
- Con «et al.» solo se conoce el primer autor.
- Detecta citas autor-año (APA). Los estilos numéricos ([1]) todavía no.

## Estructura

| Archivo | Función |
|---|---|
| `manifest.xml` | Nombre, botón de la cinta y dirección del panel |
| `src/taskpane.*` | Panel lateral (HTML, CSS, JS) en 2 pasos: Analizar y Resultado |
| `src/bely-ui.css` | Hoja de estilo BELY (copiada sin cambios; los ajustes del panel van en `taskpane.css`) |
| `src/core/citas.js` | Lógica: detectar citas, leer la bibliografía, emparejarlas, marcar dudas y armar el RIS (sin red ni Word) |
| `src/vendor/sweetalert2.esm.all.min.js` | SweetAlert2 11.26.28 (MIT, licencia en `sweetalert2.LICENSE.txt`): diálogos de revisión, guardado aquí para no descargar nada |
| `test/prueba-word.html` | Word simulado para probar el panel en el navegador (`node server.mjs --http`) |
| `test/citas.test.mjs` | Pruebas (`npm test`) |
| `scripts/iconos.py` | Dibuja los iconos por código (originales) |
| `server.mjs` | Servidor HTTPS local |

La lógica viene de ZWord (`crates/engine/src/cmd/academic_verify.rs`).

## Recursos

- Icono del complemento: original, dibujado por `scripts/iconos.py`.
- Iconos del panel: [Phosphor Icons](https://phosphoricons.com) (licencia MIT), cargados desde unpkg.
- Estilo visual: BELY UI (hoja propia del autor).

No hay imágenes, iconos ni plantillas de Microsoft.
