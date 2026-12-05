// Signs with the PUBLISHER key and calls CanaryFeed.publish. It can do nothing else onchain.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, keccak256, parseAbi, toHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { Level, type Classification, type OldSpend } from "./types.ts";

const LOG = "ai-log/runs/readings.jsonl";
const abi = parseAbi([
  "function publish(uint8 level, uint16 confidenceBps, uint64 ttl, bytes32 btcTxid, uint64 satsMoved, string verdict)",
  "function current() view returns ((uint8 level, uint16 confidenceBps, uint64 publishedAt, uint64 expiresAt, bytes32 btcTxid, uint64 satsMoved))",
]);

/** Simulated scenarios get a hash of their name, never something that looks like a real txid. */
const txidBytes = (s: OldSpend): Hex => (s.simulated ? keccak256(toHex(s.txid)) : `0x${s.txid}`);

function alreadyPublished(txid: string): boolean {
  if (!existsSync(LOG)) return false;
  return readFileSync(LOG, "utf8")
    .split("\n")
    .some((line) => line && JSON.parse(line).txid === txid && JSON.parse(line).status === "published");
}

export async function publish(
  spend: OldSpend,
  c: Classification,
  verdict: string,
  options: { dryRun: boolean; force: boolean },
): Promise<void> {
  const record = (status: string, extra: Record<string, unknown> = {}) => {
    mkdirSync("ai-log/runs", { recursive: true });
    const line = {
      at: new Date().toISOString(),
      status,
      txid: spend.txid,
      simulated: !!spend.simulated,
      level: Level[c.level],
      confidenceBps: c.confidenceBps,
      ttlSeconds: c.ttlSeconds,
      satsMoved: c.satsMoved,
      label: c.label,
      verdict,
      signals: c.signals,
      ...extra,
    };
    appendFileSync(LOG, `${JSON.stringify(line)}\n`);
    console.log(`  -> ${status}${extra.tx ? ` ${extra.tx}` : ""}`);
  };

  if (options.dryRun) return console.log("  -> dry run, nothing sent");
  if (!options.force && alreadyPublished(spend.txid)) return console.log("  -> already published, skipped");

  const { canaryFeed } = JSON.parse(readFileSync("data/deployments.json", "utf8")) as { canaryFeed: Hex };
  const transport = http(process.env.BASE_SEPOLIA_RPC_URL);
  const account = privateKeyToAccount(process.env.PUBLISHER_PRIVATE_KEY as Hex);
  const reader = createPublicClient({ chain: baseSepolia, transport });
  const wallet = createWalletClient({ account, chain: baseSepolia, transport });

  const active = await reader.readContract({ address: canaryFeed, abi, functionName: "current" });
  if (active.level > c.level) return record("held-back-higher-level-active");

  const { request } = await reader.simulateContract({
    account,
    address: canaryFeed,
    abi,
    functionName: "publish",
    args: [c.level, c.confidenceBps, BigInt(c.ttlSeconds), txidBytes(spend), BigInt(c.satsMoved), verdict],
  });
  const tx = await wallet.writeContract(request);
  const receipt = await reader.waitForTransactionReceipt({ hash: tx });
  record(receipt.status === "success" ? "published" : "failed", { tx });
}
