// Une los módulos de src/ en dist/app.js, un script clásico que funciona con cualquier servidor local.
import { readFile, writeFile } from "node:fs/promises";

const order = ["dom.js", "model.js", "storage.js", "charts.js", "icons.js", "app.js"];
const parts = [];
for (const name of order) {
  const code = await readFile(new URL(`./src/${name}`, import.meta.url), "utf8");
  const body = code
    .replace(/^import[\s\S]*?from\s+"[^"]+";\n/gm, "")
    .replace(/^export (?=(async function|function|const|let) )/gm, "");
  if (/^\s*(import|export)\b/m.test(body)) throw new Error(`Quedó un import/export en src/${name}`);
  parts.push(`// ---- src/${name} ----\n${body.trim()}\n`);
}
const output = `// Archivo generado por build.mjs a partir de src/. No lo edites a mano: ejecuta npm run build.\n"use strict";\n(() => {\n${parts.join("\n")}})();\n`;
await writeFile(new URL("./dist/app.js", import.meta.url), output);
console.log("dist/app.js generado");
