// Entry point.
//   npm run agent                                   live: follow the Bitcoin tip
//   npm run agent -- --from 978583 --to 978586      scan a block range
//   npm run agent -- --replay data/replay-dec2026.json --speed 20
// Flags: --dry-run (never send), --force (republish a txid already sent).
import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { classify } from "./classifier.ts";
import { verdictFor } from "./llm.ts";
import { publish } from "./publisher.ts";
import { Level } from "./types.ts";
import { watchLive, watchReplay } from "./watcher.ts";

if (existsSync(".env")) process.loadEnvFile(".env");

const { values } = parseArgs({
  options: {
    replay: { type: "string" },
    speed: { type: "string", default: "15" }, // seconds between replayed transactions
    from: { type: "string" },
    to: { type: "string" },
    "dry-run": { type: "boolean", default: false },
    force: { type: "boolean", default: false },
  },
});

const exchangeFile = "data/exchange-addresses.json";
const exchanges = new Set<string>(existsSync(exchangeFile) ? JSON.parse(readFileSync(exchangeFile, "utf8")) : []);

const events = values.replay
  ? watchReplay(values.replay, Number(values.speed))
  : watchLive(values.from ? Number(values.from) : undefined, values.to ? Number(values.to) : undefined);

for await (const { spend, recent } of events) {
  const c = classify(spend, recent, exchanges);
  const { text, source } = await verdictFor(spend, c);
  const verdict = spend.simulated ? `[SIMULATED] ${text}` : text;
  console.log(`\n${spend.simulated ? "[SIMULATED] " : ""}${spend.txid} (block ${spend.blockHeight})`);
  console.log(`  ${Level[c.level]} ${c.confidenceBps / 100}% - ${c.label} [verdict: ${source}]`);
  console.log(`  ${verdict}`);
  try {
    await publish(spend, c, verdict, { dryRun: values["dry-run"]!, force: values.force! });
  } catch (err) {
    console.error(`  publish failed: ${err instanceof Error ? err.message.split("\n")[0] : err}`);
  }
}
