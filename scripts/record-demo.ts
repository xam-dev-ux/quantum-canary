// Records the demo with burned-in subtitles, in real time, at 1920x1080 (video/*.webm).
// The terminal panel shows the live output of the real agent process.
//   npm run record -- --rehearsal   short scenes, agent in --dry-run, nothing sent onchain
//   npm run record                  full take: PUBLISHES the replay and the simulated sweep
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync } from "node:fs";
import { createServer } from "node:http";
import { chromium } from "playwright";

const rehearsal = process.argv.includes("--rehearsal");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, rehearsal ? Math.min(ms, 1500) : ms));
const node = (args: string[]) => ["--use-system-ca", "--import", "tsx", ...args];

const STAGE = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>
body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#0f1216;color:#e8ecf1;font-family:system-ui,sans-serif}
#main{position:absolute;inset:0 0 170px 0}
.pane{position:absolute;inset:0;display:none;box-sizing:border-box}
#card{flex-direction:column;justify-content:center;padding:0 180px}
#card h1{font-size:64px;margin:0 0 30px}#card li,#card p{font-size:38px;line-height:1.6}
#term{padding:30px 50px;background:#05070a;font:26px/1.55 Consolas,monospace;white-space:pre-wrap;overflow:hidden;flex-direction:column;justify-content:flex-end}
iframe{width:1280px;height:607px;border:0;transform:scale(1.5);transform-origin:0 0}
#sim{position:absolute;top:18px;right:24px;display:none;background:#c79bf2;color:#0f1216;font:700 30px system-ui;padding:8px 24px;border-radius:30px;z-index:2}
#sub{position:absolute;left:0;right:0;bottom:0;height:170px;background:#000;display:flex;align-items:center;justify-content:center;text-align:center;font-size:36px;line-height:1.4;padding:0 120px;box-sizing:border-box}
</style><div id="sim">SIMULATED SCENARIO</div><div id="main"><div class="pane" id="card"></div><div class="pane" id="term"></div><div class="pane" id="web"><iframe src="/web"></iframe></div></div><div id="sub"></div>`;

const server = createServer((req, res) => {
  const path = (req.url ?? "/").split("?")[0];
  const [file, type] =
    path === "/web" ? ["web/index.html", "text/html"] : path === "/data.json" ? ["web/data.json", "application/json"] : ["", "text/html"];
  res.writeHead(200, { "content-type": `${type}; charset=utf-8` }).end(file ? readFileSync(file) : STAGE);
});
await new Promise<void>((r) => server.listen(8788, "127.0.0.1", r));
const buildWeb = () => spawnSync(process.execPath, node(["scripts/build-web.ts"]), { stdio: "inherit" });
buildWeb();

mkdirSync("video", { recursive: true });
const browser = await chromium.launch({ channel: "msedge" });
const size = { width: 1920, height: 1080 };
const context = await browser.newContext({ viewport: size, recordVideo: { dir: "video", size } });
const page = await context.newPage();
await page.goto("http://localhost:8788/");

const show = (id: "card" | "term" | "web") =>
  page.evaluate((id) => {
    for (const el of document.querySelectorAll<HTMLElement>(".pane")) el.style.display = el.id === id ? "flex" : "none";
  }, id);

const card = async (html: string) => {
  await page.evaluate((h) => void (document.getElementById("card")!.innerHTML = h), html);
  await show("card");
};

let frameNo = 0;
/** Shows each subtitle long enough to read it. */
async function say(...lines: string[]) {
  for (const line of lines) {
    await page.evaluate((t) => void (document.getElementById("sub")!.textContent = t), line);
    await sleep(2500 + line.length * 55);
    if (rehearsal) await page.screenshot({ path: `video/frames/${String(++frameNo).padStart(2, "0")}.png` });
  }
}

async function terminal(command: string, args: string[]) {
  await page.evaluate((c) => void (document.getElementById("term")!.textContent = `> ${c}\n`), command);
  await show("term");
  const child = spawn(process.execPath, node(["agent/index.ts", ...args, ...(rehearsal ? ["--dry-run"] : [])]));
  let queue: Promise<unknown> = Promise.resolve();
  const write = (chunk: Buffer) => {
    queue = queue.then(() => page.evaluate((t) => void document.getElementById("term")!.append(t), chunk.toString()));
  };
  child.stdout.on("data", write);
  child.stderr.on("data", write);
  const done = new Promise<number | null>((r) => child.on("close", r));
  return async () => {
    const code = await done;
    await queue;
    if (code !== 0) throw new Error(`agent exited with ${code}`);
    buildWeb();
  };
}

const frame = () => page.frameLocator("iframe");
async function dashboard(heading?: string) {
  await page.evaluate(() => document.querySelector("iframe")!.contentWindow!.location.reload());
  await show("web");
  await frame().locator("#fee").filter({ hasText: "%" }).waitFor({ timeout: 30_000 });
  if (heading) await scrollTo(heading);
}
const scrollTo = (heading: string) =>
  frame().locator("h2", { hasText: heading }).evaluate((el) => el.scrollIntoView({ behavior: "smooth" }));

await card("<h1>Quantum Canary</h1><p>Protecting Uniswap LPs when Satoshi-era coins wake up</p><p>ETHGlobal Agentic Markets &middot; Base Sepolia, mock tokens</p>");
await say("Quantum Canary: a Uniswap v4 hook that reacts to something happening on another chain.");
await card("<h1>The problem</h1><ul><li>Bitcoins untouched since 2009 start moving</li><li>A Uniswap pool on Base cannot see Bitcoin</li><li>Whoever reads the news first trades against LPs</li></ul>");
await say(
  "In early December 2026, very old bitcoins moved during a week of public worry about cryptography.",
  "A pool on Base cannot see that. Informed traders can act first, and liquidity providers pay for it.",
  "No break of Bitcoin's signatures has been demonstrated. This project does not claim one.",
);

let finished = await terminal("npm run agent -- --replay data/replay-dec2026.json --speed 10 --force", [
  "--replay", "data/replay-dec2026.json", "--speed", "10", "--force",
]);
await say(
  "These are four real Bitcoin transactions from 3 December 2026.",
  "Each spends a 50 BTC coin from an early block, whose public key was already visible.",
  "Fixed rules classify each one. No AI model chooses the level.",
  "All four send to addresses that hide the public key: likely owner migration, level NOTICE.",
);
await finished();
await dashboard();
await say(
  "The readings are onchain. The hook fee rose from 0.05% towards 0.15% and fades back over ten minutes.",
  "A calm, explainable answer, instead of a rumour.",
);
await scrollTo("Classified movements");
await say("Every movement shows its Bitcoin transaction, the rules that fired, and a confidence.");

await page.evaluate(() => void (document.getElementById("sim")!.style.display = "block"));
finished = await terminal("npm run agent -- --replay data/simulated-sweep.json --force", [
  "--replay", "data/simulated-sweep.json", "--force",
]);
await say(
  "Now a SIMULATED attack-like sweep. These coins and this transaction do not exist.",
  "Fourteen unrelated old coins swept together: level ALERT.",
  "The strongest label is only 'pattern consistent with an unauthorized sweep', with a confidence.",
);
await finished();
await dashboard("Canary status");
await say("The hook fee jumps to about 1% and decays to the base fee within an hour.");

await scrollTo("With and without the hook");
await say(
  "A scripted scenario, not a backtest: two pools with equal liquidity, one with the hook, one without.",
  "On a 5% drop, LPs lose about $3,100 per $10M without the hook, and about $2,100 with an ALERT.",
  "The hook reduces the loss. It does not remove it.",
  "It assumes the informed seller still trades at the higher fee, which favours the hook.",
);

await page.evaluate(() => void (document.getElementById("sim")!.style.display = "none"));
await card("<h1>Design limits</h1><ul><li>Rules decide the level; a model may only word it</li><li>Every reading expires (2 hours at most)</li><li>Fee capped at 1% by an immutable value</li><li>Feed failure means base fee; the pool keeps working</li><li>The agent key can only publish readings</li><li>Classification is evidence, not proof</li></ul>");
await say(
  "The design assumes the agent can be wrong, silent or compromised.",
  "A thief could also send to an address that hides the key. This is evidence, not proof.",
);
await card("<h1>Quantum Canary</h1><p>CanaryFeed 0x9dcFb564B8201557A523240fd8cbc27Ca4BF666b</p><p>QuantumCanaryHook 0x57F87570e830721854421768d73469bF38239080</p><p>Verified on Base Sepolia</p>");
await say(
  "Volatility-based dynamic fees already exist. What is new here is reacting to a cause on another chain.",
  "Built with AI assistance, documented in the repository. Thank you.",
);

const video = page.video()!;
await context.close();
const out = `video/${rehearsal ? "rehearsal" : "demo"}-${Date.now()}.webm`;
renameSync(await video.path(), out);
await browser.close();
server.close();
console.log(`saved ${out}`);
