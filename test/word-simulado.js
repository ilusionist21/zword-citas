// Word simulado para probar el panel sin Word: imita la parte de Office.js que usa
// taskpane.js (párrafos, búsqueda, resaltado, cursiva, reemplazo, selección, comentarios)
// y dibuja el documento para ver el resultado. Solo para pruebas (`/test/prueba-word.html`).

export function crearDocumento(lineas) {
  const doc = {
    paras: lineas.map((text) => ({ text, marks: [], italics: [], comments: [] })),
    selected: null,
    log: [],
  };

  const findAll = (text, needle, matchCase) => {
    const hay = matchCase ? text : text.toLowerCase();
    const n = matchCase ? needle : needle.toLowerCase();
    const out = [];
    if (!n) return out;
    let i = hay.indexOf(n);
    while (i >= 0) {
      out.push([i, i + n.length]);
      i = hay.indexOf(n, i + n.length);
    }
    return out;
  };

  function range(p, start, end) {
    const para = doc.paras[p];
    return {
      get text() {
        return para.text.slice(start, end);
      },
      load() {},
      font: {
        set highlightColor(v) {
          para.marks = para.marks.filter(([s, e]) => e <= start || s >= end);
          if (v) para.marks.push([start, end]);
          doc.log.push(`resaltado ${v ?? "quitado"}: «${para.text.slice(start, end)}»`);
        },
        set italic(v) {
          para.italics = para.italics.filter(([s, e]) => e <= start || s >= end);
          if (v) para.italics.push([start, end]);
        },
      },
      select() {
        doc.selected = [p, start, end];
      },
      insertComment(text) {
        para.comments.push(text);
      },
    };
  }

  function paragraph(p) {
    const para = doc.paras[p];
    return {
      get text() {
        return para.text;
      },
      select() {
        doc.selected = [p, 0, para.text.length];
      },
      insertText(text, where) {
        if (where !== "Replace") throw new Error("solo Replace en la simulación");
        para.text = text;
        para.marks = [];
        para.italics = [];
      },
      getRange() {
        return range(p, 0, para.text.length);
      },
      search(needle, opts = {}) {
        if (needle.length > 255) throw new Error("SearchStringInvalidOrTooLong");
        const items = findAll(para.text, needle, opts.matchCase).map(([s, e]) => range(p, s, e));
        return { items, load() {} };
      },
    };
  }

  const body = {
    get paragraphs() {
      return { items: doc.paras.map((_, i) => paragraph(i)), load() {} };
    },
    search(needle, opts = {}) {
      if (needle.length > 255) throw new Error("SearchStringInvalidOrTooLong");
      const items = [];
      doc.paras.forEach((para, p) => findAll(para.text, needle, opts.matchCase).forEach(([s, e]) => items.push(range(p, s, e))));
      return { items, load() {} };
    },
  };

  const Word = {
    async run(fn) {
      const getSelection = () => {
        const [p, s, e] = doc.selected ?? [0, 0, 0];
        return range(p, s, e);
      };
      const ctx = { document: { body, getSelection }, sync: async () => {} };
      const out = await fn(ctx);
      render();
      return out;
    },
  };

  const Office = {
    HostType: { Word: "Word" },
    CoercionType: { Text: "text" },
    AsyncResultStatus: { Succeeded: "succeeded", Failed: "failed" },
    context: {
      requirements: { isSetSupported: () => true },
      document: {
        getSelectedDataAsync(type, cb) {
          const [p, s, e] = doc.selected ?? [0, 0, 0];
          setTimeout(() => cb({ status: "succeeded", value: doc.paras[p]?.text.slice(s, e) ?? "" }), 0);
        },
      },
    },
    onReady(cb) {
      setTimeout(() => cb({ host: "Word" }), 0);
    },
  };

  let target = null;
  function render() {
    if (!target) return;
    target.replaceChildren();
    doc.paras.forEach((para, p) => {
      const el = document.createElement("p");
      const cuts = new Set([0, para.text.length]);
      for (const [s, e] of [...para.marks, ...para.italics]) cuts.add(s).add(e);
      const pts = [...cuts].sort((a, b) => a - b);
      for (let i = 0; i < pts.length - 1; i++) {
        const [s, e] = [pts[i], pts[i + 1]];
        const span = document.createElement("span");
        span.textContent = para.text.slice(s, e);
        if (para.marks.some(([a, b]) => a <= s && e <= b)) span.className = "hl";
        if (para.italics.some(([a, b]) => a <= s && e <= b)) span.style.fontStyle = "italic";
        el.append(span);
      }
      if (doc.selected?.[0] === p) el.classList.add("sel");
      for (const c of para.comments) {
        const note = document.createElement("small");
        note.className = "comment";
        note.textContent = c;
        el.append(note);
      }
      target.append(el);
    });
  }

  return {
    doc,
    Word,
    Office,
    mostrarEn(el) {
      target = el;
      render();
    },
  };
}
