// Deterministic, explainable rules. This file alone decides the level; no model is involved.
// The rules are documented in CLASSIFIER.md. Keep both in step.
import { Level, type Classification, type OldSpend, type Output, type Signal } from "./types.ts";

export const RULES = {
  windowBlocks: 6, // other old-coin spends this recent are considered together
  manyInputs: 10,
  unrelatedSpreadBlocks: 10_000, // coin heights further apart than this look unrelated
  multiSweepTxs: 3, // this many spends into one address within the window
  largeSats: 1_000 * 1e8,
  hiddenShare: 0.9,
  ttl: { [Level.NOTICE]: 600, [Level.ELEVATED]: 1200, [Level.ALERT]: 3600 },
} as const;

// Output types that do not put a public key on chain until the coin is spent again.
const HIDDEN = new Set(["p2pkh", "p2sh", "v0_p2wpkh", "v0_p2wsh"]);

function mainDestination(outputs: Output[]): string | undefined {
  return [...outputs].sort((a, b) => b.sats - a.sats)[0]?.address;
}

/**
 * @param spend the transaction being classified
 * @param recent old-coin spends seen recently (may include `spend` itself)
 * @param exchanges known exchange deposit addresses (approximate; may be empty)
 */
export function classify(spend: OldSpend, recent: OldSpend[] = [], exchanges: Set<string> = new Set()): Classification {
  const signals: Signal[] = [];
  const add = (id: string, points: Signal["points"], detail: string) => signals.push({ id, points, detail });

  const n = spend.oldInputs.length;
  const satsMoved = spend.oldInputs.reduce((s, i) => s + i.sats, 0);
  const total = spend.outputs.reduce((s, o) => s + o.sats, 0);
  const hidden = spend.outputs.filter((o) => HIDDEN.has(o.type)).reduce((s, o) => s + o.sats, 0);
  const hiddenShare = total > 0 ? hidden / total : 0;
  const hidesKey = hiddenShare >= RULES.hiddenShare;

  if (hidesKey) {
    add("destination-hides-key", "migration", `${Math.round(hiddenShare * 100)}% of value goes to outputs that keep the public key hidden`);
  } else {
    add("destination-exposes-or-unknown", "sweep", `only ${Math.round(hiddenShare * 100)}% of value goes to outputs that hide the public key`);
  }

  const heights = spend.oldInputs.map((i) => i.coinHeight);
  const spread = Math.max(...heights) - Math.min(...heights);
  const unrelated = n > 1 && spread > RULES.unrelatedSpreadBlocks;
  if (n === 1) add("single-old-input", "migration", `one old coin, created in block ${heights[0]}`);
  else add("several-old-inputs", unrelated ? "sweep" : "neutral", `${n} old coins, created ${spread} blocks apart${unrelated ? " (look unrelated)" : ""}`);

  // Recent spends of old coins into the same main destination.
  const dest = mainDestination(spend.outputs);
  const cluster = new Map<string, OldSpend>([[spend.txid, spend]]);
  for (const r of recent) {
    if (dest && Math.abs(spend.blockHeight - r.blockHeight) <= RULES.windowBlocks && mainDestination(r.outputs) === dest) {
      cluster.set(r.txid, r);
    }
  }
  const clusterInputs = [...cluster.values()].reduce((s, t) => s + t.oldInputs.length, 0);
  const multiSweep = cluster.size >= RULES.multiSweepTxs;
  if (cluster.size > 1) {
    add("same-destination-cluster", "sweep", `${cluster.size} recent old-coin transactions (${clusterInputs} old inputs) pay the same address`);
  }

  const toExchange = spend.outputs.some((o) => o.address && exchanges.has(o.address));
  if (toExchange) add("exchange-deposit", "sweep", "pays an address on the local exchange list (attribution is approximate)");

  const large = satsMoved >= RULES.largeSats;
  if (large) add("large-amount", "scale", `${satsMoved / 1e8} BTC from old coins`);

  let level: Level;
  let confidenceBps: number;
  let label: string;
  const massSweep = (n >= RULES.manyInputs && unrelated) || (multiSweep && clusterInputs >= RULES.manyInputs);

  if (massSweep) {
    [level, confidenceBps, label] = [Level.ALERT, hidesKey ? 6000 : 7500, "pattern consistent with an unauthorized sweep"];
  } else if (!hidesKey || toExchange) {
    [level, confidenceBps, label] = [Level.ELEVATED, 3500, "ambiguous movement of old coins"];
  } else if (unrelated || multiSweep || n >= RULES.manyInputs) {
    [level, confidenceBps, label] = [Level.ELEVATED, 4500, "several old coins moving together, cause unclear"];
  } else {
    [level, confidenceBps, label] = [Level.NOTICE, n === 1 ? 8000 : 6500, "likely owner migration"];
  }

  // Size raises the level by one step; it never changes the direction of the reading.
  if (large && level < Level.ALERT) level += 1;

  const ttlSeconds = RULES.ttl[level as Level.NOTICE | Level.ELEVATED | Level.ALERT];
  return { level, confidenceBps, ttlSeconds, label, signals, satsMoved };
}
