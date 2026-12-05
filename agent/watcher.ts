// Yields old-coin spends from the live chain, a block range, or a replay file.
import { readFileSync } from "node:fs";
import { fetchTx, oldSpendsInBlock, spendsOldCoin, tipHeight, toOldSpend } from "./btc.ts";
import { RULES } from "./classifier.ts";
import type { OldSpend } from "./types.ts";

export interface Event {
  spend: OldSpend;
  recent: OldSpend[]; // spends in the window, for cluster rules
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function* withWindow(batch: OldSpend[], window: OldSpend[]): Generator<Event> {
  window.push(...batch);
  const newest = Math.max(...window.map((s) => s.blockHeight));
  while (window.length && newest - window[0]!.blockHeight > RULES.windowBlocks) window.shift();
  for (const spend of batch) yield { spend, recent: [...window] };
}

export async function* watchLive(from?: number, to?: number): AsyncGenerator<Event> {
  const window: OldSpend[] = [];
  let next = from ?? (await tipHeight());
  while (to === undefined || next <= to) {
    if (next > (await tipHeight())) {
      await sleep(30_000);
      continue;
    }
    console.log(`scanning block ${next}`);
    yield* withWindow(await oldSpendsInBlock(next), window);
    next++;
  }
}

interface ReplayFile {
  transactions: ({ txid: string } | OldSpend)[];
  simulated?: boolean;
}

/** Real files list txids (re-fetched and re-checked); simulated files carry the facts inline. */
export async function* watchReplay(path: string, delaySeconds: number): AsyncGenerator<Event> {
  const file = JSON.parse(readFileSync(path, "utf8")) as ReplayFile;
  const window: OldSpend[] = [];
  let first = true;
  for (const entry of file.transactions) {
    let spend: OldSpend;
    if (file.simulated) {
      spend = { ...(entry as OldSpend), simulated: true };
    } else {
      const tx = await fetchTx(entry.txid);
      if (!spendsOldCoin(tx)) {
        console.warn(`skipping ${entry.txid}: no P2PK input`);
        continue;
      }
      spend = await toOldSpend(tx);
    }
    if (!first) await sleep(delaySeconds * 1000);
    first = false;
    yield* withWindow([spend], window);
  }
}
