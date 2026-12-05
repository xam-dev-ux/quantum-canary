// Read-only client for the public mempool.space (Esplora) API: throttled, backed off, cached.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { OldSpend } from "./types.ts";

const API = "https://mempool.space/api";
const CACHE = "data/cache";
const MIN_GAP_MS = 250;
let lastRequest = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(path: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    await sleep(Math.max(0, lastRequest + MIN_GAP_MS - Date.now()));
    lastRequest = Date.now();
    try {
      const res = await fetch(API + path, { signal: AbortSignal.timeout(30_000) });
      if (res.ok) return await res.text();
      if (res.status !== 429 && res.status < 500) throw new Error(`HTTP ${res.status} for ${path}`);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("HTTP ")) throw err;
    }
    if (attempt >= 6) throw new Error(`giving up on ${path}`);
    await sleep(Math.min(60_000, 2_000 * 2 ** attempt));
  }
}

/** For data that never changes (confirmed blocks and transactions). */
async function getCached<T>(path: string): Promise<T> {
  const file = `${CACHE}/${path.replaceAll("/", "_").slice(1)}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as T;
  const body = await get(path);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, body);
  return JSON.parse(body) as T;
}

export interface EsploraTx {
  txid: string;
  vin: { txid: string; is_coinbase: boolean; prevout: { scriptpubkey_type: string; value: number } | null }[];
  vout: { scriptpubkey_type: string; scriptpubkey_address?: string; value: number }[];
  status: { confirmed: boolean; block_height?: number };
}

export const tipHeight = async () => Number(await get("/blocks/tip/height"));
export const spendsOldCoin = (tx: EsploraTx) => tx.vin.some((v) => v.prevout?.scriptpubkey_type === "p2pk");

export async function fetchTx(txid: string): Promise<EsploraTx> {
  return getCached<EsploraTx>(`/tx/${txid}`);
}

export async function toOldSpend(tx: EsploraTx): Promise<OldSpend> {
  const oldInputs = [];
  for (const v of tx.vin) {
    if (v.prevout?.scriptpubkey_type !== "p2pk") continue;
    const coin = await fetchTx(v.txid);
    oldInputs.push({ coinHeight: coin.status.block_height!, sats: v.prevout.value });
  }
  return {
    txid: tx.txid,
    blockHeight: tx.status.block_height!,
    oldInputs,
    outputs: tx.vout.map((o) => ({ type: o.scriptpubkey_type, address: o.scriptpubkey_address, sats: o.value })),
  };
}

/** Every transaction in a block that spends at least one P2PK output. */
export async function oldSpendsInBlock(height: number): Promise<OldSpend[]> {
  const hash = await get(`/block-height/${height}`);
  const { tx_count } = await getCached<{ tx_count: number }>(`/block/${hash}`);
  const found: OldSpend[] = [];
  for (let start = 0; start < tx_count; start += 25) {
    const page = await getCached<EsploraTx[]>(`/block/${hash}/txs/${start}`);
    for (const tx of page) if (spendsOldCoin(tx)) found.push(await toOldSpend(tx));
  }
  return found;
}
