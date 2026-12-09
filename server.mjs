import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const routes = new Map([
  ["/", ["index.html", "text/html"]],
  ["/index.html", ["index.html", "text/html"]],
  ["/style.css", ["style.css", "text/css"]],
  ["/app.js", ["app.js", "text/javascript"]]
]);
const port = Number(process.env.PULSO_PORT ?? 4317);
export const server = createServer(async (request, response) => {
  const route = routes.get(request.url.split("?")[0]);
  if (!route) {
    response.writeHead(404).end();
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  try {
    const [filename, type] = route;
    const file = await readFile(new URL("./dist/" + filename, import.meta.url));
    response.writeHead(200, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
    response.end(request.method === "HEAD" ? undefined : file);
  } catch {
    response.writeHead(500).end();
  }
});
server.listen(port, "127.0.0.1", () => console.log(`Pulso · http://127.0.0.1:${port}/`));
