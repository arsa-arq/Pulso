import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("./dist/", import.meta.url));
const types = new Map([
  [".html", "text/html"],
  [".css", "text/css"],
  [".js", "text/javascript"],
  [".json", "application/json"],
  [".webmanifest", "application/manifest+json"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"]
]);
const port = Number(process.env.PULSO_PORT ?? 4317);
const host = process.env.PULSO_HOST ?? "127.0.0.1";

export const server = createServer(async (request, response) => {
  let path;
  try {
    path = decodeURIComponent(new URL(request.url, "http://pulso").pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  if (path.endsWith("/")) path += "index.html";
  const file = normalize(root + path.slice(1));
  const type = types.get(extname(file));
  if (!file.startsWith(root) || file.slice(root.length).split(sep).some((part) => part.startsWith(".")) || !type) {
    response.writeHead(404).end();
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, { "Content-Type": type + (type.startsWith("text") || type.includes("json") ? "; charset=utf-8" : ""), "Cache-Control": "no-cache" });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch (error) {
    response.writeHead(error.code === "ENOENT" || error.code === "EISDIR" ? 404 : 500).end();
  }
});
server.listen(port, host, () => console.log(`Pulso · http://${host}:${port}/`));
