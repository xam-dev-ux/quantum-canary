// Renders the submission images into media/: logo, cover and screenshots. Run: npm run media
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const SITE = "https://quantum-canary-n38t.vercel.app";

const bird = (size: number) => `<svg width="${size}" height="${size}" viewBox="0 0 200 200">
  <path d="M38 118 L8 96 L44 92 Z" fill="#e0b52a"/>
  <ellipse cx="94" cy="112" rx="62" ry="50" fill="#f7d44c"/>
  <circle cx="134" cy="72" r="36" fill="#f7d44c"/>
  <path d="M166 66 L194 76 L166 88 Z" fill="#f08c3c"/>
  <circle cx="143" cy="65" r="7" fill="#0f1216"/>
  <path d="M62 100 Q104 92 122 126 Q88 150 58 124 Z" fill="#e0b52a"/>
  <path d="M82 160 V180 M112 160 V180 M70 180 H128" stroke="#f08c3c" stroke-width="7" stroke-linecap="round"/>
</svg>`;
const page0 = (body: string) =>
  `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#0f1216;color:#e8ecf1;font-family:system-ui,sans-serif">${body}`;

mkdirSync("media", { recursive: true });
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage();
const shot = async (name: string, width: number, height: number) => {
  await page.setViewportSize({ width, height });
  await page.screenshot({ path: `media/${name}.png` });
  console.log(`media/${name}.png ${width}x${height}`);
};

await page.setContent(page0(`<div style="width:512px;height:512px;display:flex;align-items:center;justify-content:center">${bird(420)}</div>`));
await shot("logo", 512, 512);

await page.setContent(
  page0(`<div style="width:1280px;height:720px;display:flex;align-items:center;gap:60px;padding:0 90px;box-sizing:border-box">${bird(340)}
  <div><div style="font-size:78px;font-weight:800">Quantum Canary</div>
  <div style="font-size:34px;line-height:1.45;margin-top:22px">Old Bitcoin coins move.<br>A Uniswap v4 hook raises LP fees for a while.</div>
  <div style="font-size:22px;color:#9aa5b3;margin-top:30px">Base Sepolia &middot; testnet &middot; mock tokens</div></div></div>`),
);
await shot("cover", 1280, 720);

await page.setViewportSize({ width: 1280, height: 720 });
await page.goto(SITE);
await page.getByText("Live from Base Sepolia").waitFor({ timeout: 30_000 });
await shot("screenshot-1-status", 1280, 720);
for (const [name, heading] of [["screenshot-2-readings", "Classified movements"], ["screenshot-3-comparison", "With and without the hook"]] as const) {
  await page.locator("h2", { hasText: heading }).evaluate((el) => el.scrollIntoView());
  await shot(name, 1280, 720);
}

// Real output of the agent in dry-run mode: nothing is sent onchain.
const run = spawnSync(
  process.execPath,
  ["--use-system-ca", "--import", "tsx", "agent/index.ts", "--replay", "data/replay-dec2026.json", "--speed", "0", "--dry-run"],
  { encoding: "utf8" },
);
if (run.status !== 0) throw new Error(run.stderr);
await page.setContent(page0(`<pre style="margin:0;padding:34px;font:15px/1.5 Consolas,monospace;white-space:pre-wrap"></pre>`));
await page.locator("pre").evaluate((el, text) => (el.textContent = text), `> npm run agent -- --replay data/replay-dec2026.json --dry-run\n${run.stdout}`);
await shot("screenshot-4-agent", 1280, 720);
await browser.close();
