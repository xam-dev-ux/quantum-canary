import { test } from "node:test";
import assert from "node:assert/strict";
import { classify } from "./classifier.ts";
import { Level, type OldSpend } from "./types.ts";

const COIN = 50 * 1e8;

function spend(txid: string, coinHeights: number[], type = "v0_p2wsh", address = `addr-${txid}`): OldSpend {
  return {
    txid,
    blockHeight: 978_583,
    oldInputs: coinHeights.map((coinHeight) => ({ coinHeight, sats: COIN })),
    outputs: [{ type, address, sats: coinHeights.length * COIN }],
  };
}

test("one old coin to a hidden-key output is a likely migration", () => {
  const r = classify(spend("a", [32_512]));
  assert.equal(r.level, Level.NOTICE);
  assert.equal(r.ttlSeconds, 600);
  assert.equal(r.label, "likely owner migration");
});

test("separate migrations to different addresses do not add up", () => {
  const all = [spend("a", [32_512]), spend("b", [30_629]), spend("c", [33_888])];
  for (const s of all) assert.equal(classify(s, all).level, Level.NOTICE);
});

test("a few related coins stay at NOTICE", () => {
  assert.equal(classify(spend("a", [30_000, 30_100, 30_200])).level, Level.NOTICE);
});

test("a few unrelated coins are ELEVATED", () => {
  assert.equal(classify(spend("a", [5_000, 60_000])).level, Level.ELEVATED);
});

test("many unrelated coins swept together are ALERT", () => {
  const r = classify(spend("a", Array.from({ length: 12 }, (_, i) => 2_000 + i * 5_000)));
  assert.equal(r.level, Level.ALERT);
  assert.equal(r.ttlSeconds, 3600);
  assert.match(r.label, /consistent with an unauthorized sweep/);
});

test("rapid multi-sweeps into one address are ALERT", () => {
  const all = ["a", "b", "c"].map((id, i) => spend(id, [3_000 + i, 40_000 + i, 70_000 + i, 90_000 + i], "p2pkh", "sink"));
  assert.equal(classify(all[2]!, all).level, Level.ALERT);
});

test("an exposed-key destination is ambiguous: ELEVATED, low confidence", () => {
  const r = classify(spend("a", [30_000], "v1_p2tr"));
  assert.equal(r.level, Level.ELEVATED);
  assert.ok(r.confidenceBps < 5_000);
});

test("a listed exchange address is ELEVATED", () => {
  assert.equal(classify(spend("a", [30_000], "p2sh", "cex"), [], new Set(["cex"])).level, Level.ELEVATED);
});

test("size raises the level one step", () => {
  const big = spend("a", [30_000]);
  big.oldInputs[0]!.sats = 2_000 * 1e8;
  big.outputs[0]!.sats = 2_000 * 1e8;
  assert.equal(classify(big).level, Level.ELEVATED);
});

test("no label ever claims a quantum attack", () => {
  const cases = [spend("a", [1]), spend("b", [1, 90_000], "p2pk"), spend("c", Array.from({ length: 20 }, (_, i) => i * 6_000))];
  for (const c of cases) assert.doesNotMatch(classify(c).label, /quantum|attack|broken/i);
});
