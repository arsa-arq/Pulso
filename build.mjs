// Une los módulos de src/ en dist/app.js, un script clásico que funciona con cualquier servidor local.
import { readFile, writeFile } from "node:fs/promises";

const order = ["dom.js", "model.js", "storage.js", "charts.js", "reports.js", "icons.js", "sync.js", "richtext.js", "app.js"];
const parts = [];
for (const name of order) {
  const code = await readFile(new URL(`./src/${name}`, import.meta.url), "utf8");
  const body = code
    .replace(/^import[\s\S]*?from\s+"[^"]+";\n/gm, "")
    .replace(/^export (?=(async function|function|const|let|class) )/gm, "");
  if (/^\s*(import|export)\b/m.test(body)) throw new Error(`Quedó un import/export en src/${name}`);
  parts.push(`// ---- src/${name} ----\n${body.trim()}\n`);
}
// Todos los módulos comparten un mismo ámbito: un nombre repetido rompe la aplicación entera.
const seen = new Map();
for (const part of parts) {
  const file = part.match(/^\/\/ ---- (\S+)/)[1];
  for (const [, name] of part.matchAll(/^(?:async )?(?:function|const|let|class) ([A-Za-z_$][\w$]*)/gm)) {
    if (seen.has(name)) throw new Error(`«${name}» está declarado en ${seen.get(name)} y en ${file}`);
    seen.set(name, file);
  }
}
const output = `// Archivo generado por build.mjs a partir de src/. No lo edites a mano: ejecuta npm run build.\n"use strict";\n(() => {\n${parts.join("\n")}})();\n`;
await writeFile(new URL("./dist/app.js", import.meta.url), output);
// Versión en las direcciones de app.js y style.css para que el navegador no use copias viejas en caché.
const { createHash } = await import("node:crypto");
const version = async (file) => createHash("sha256").update(await readFile(new URL(`./dist/${file}`, import.meta.url))).digest("hex").slice(0, 10);
const indexUrl = new URL("./dist/index.html", import.meta.url);
const html = await readFile(indexUrl, "utf8");
const stamped = html
  .replace(/src="app\.js(\?v=[^"]*)?"/, `src="app.js?v=${await version("app.js")}"`)
  .replace(/href="style\.css(\?v=[^"]*)?"/, `href="style.css?v=${await version("style.css")}"`);
if (stamped !== html) await writeFile(indexUrl, stamped);
console.log("dist/app.js generado");
