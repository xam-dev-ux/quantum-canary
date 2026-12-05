// Gathers what the static page needs into web/data.json. Run: npm run build:web
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const log = "ai-log/runs/readings.jsonl";
const readings = existsSync(log)
  ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.status === "published")
  : [];
// A txid republished for a demo is listed once, with its latest publication.
const latest = [...new Map(readings.map((r) => [r.txid, r])).values()];

writeFileSync(
  "web/data.json",
  `${JSON.stringify({ deployments: json("data/deployments.json"), comparison: json("data/comparison.json"), readings: latest }, null, 1)}\n`,
);
console.log(`web/data.json: ${latest.length} readings`);
