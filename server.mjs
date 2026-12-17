// Servidor local del panel: https://localhost:3197 (Word exige HTTPS).
// Usa el certificado de desarrollo de `npm run certificado`. Sin él, sirve por HTTP solo para
// probar el panel en el navegador (Word no lo aceptará).
import { createServer as https } from "node:https";
import { createServer as http } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT) || 3197;
// Rutas relativas a este archivo: el instalador lo arranca desde cualquier carpeta.
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "src");
const TEST = join(HERE, "test");
// `node server.mjs --http`: fuerza HTTP para probar el panel en el navegador.
const forceHttp = process.argv.includes("--http");
const CERTS = join(homedir(), ".office-addin-dev-certs");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".json": "application/json", ".xml": "application/xml" };

async function handle(req, res) {
  try {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    // La página de prueba con Word simulado (/test/…) solo se sirve en modo --http.
    const base = forceHttp && path.startsWith("/test/") ? TEST : ROOT;
    const rel = base === TEST ? path.slice("/test".length) : path;
    const file = normalize(join(base, rel === "/" ? "taskpane.html" : rel));
    // Nunca servir nada fuera de src/ (o test/).
    if (file !== base && !file.startsWith(base + sep)) {
      res.writeHead(403).end();
      return;
    }
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store" });
    res.end(data);
  } catch {
    res.writeHead(404).end("No encontrado");
  }
}

// Certificado: el que crea el instalador (localhost.pfx junto a este archivo) o, en desarrollo,
// el de `npm run certificado`.
const pfx = join(HERE, "localhost.pfx");
const key = join(CERTS, "localhost.key");
const cert = join(CERTS, "localhost.crt");
const tls = forceHttp
  ? null
  : existsSync(pfx)
    ? { pfx: await readFile(pfx), passphrase: "zword-citas" }
    : existsSync(key) && existsSync(cert)
      ? { key: await readFile(key), cert: await readFile(cert) }
      : null;
if (tls) {
  https(tls, handle).listen(PORT, "localhost", () => {
    console.log(`Panel listo en https://localhost:${PORT}/taskpane.html`);
  });
} else {
  http(handle).listen(PORT, "localhost", () => {
    console.log(`Sin certificado: http://localhost:${PORT}/taskpane.html (solo navegador). Ejecuta "npm run certificado" para Word.`);
  });
}
