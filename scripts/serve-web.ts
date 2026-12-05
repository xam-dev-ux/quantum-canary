// Minimal local server for web/. Run: npm run web  ->  http://localhost:8787
import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const files: Record<string, [string, string]> = {
  "/": ["web/index.html", "text/html"],
  "/index.html": ["web/index.html", "text/html"],
  "/data.json": ["web/data.json", "application/json"],
};

createServer((req, res) => {
  const hit = files[(req.url ?? "/").split("?")[0]!];
  if (!hit) return void res.writeHead(404).end();
  res.writeHead(200, { "content-type": `${hit[1]}; charset=utf-8` }).end(readFileSync(hit[0]));
}).listen(8787, "127.0.0.1", () => console.log("http://localhost:8787"));
