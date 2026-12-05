// Shared shapes of the canary pipeline: watcher -> classifier -> publisher.

/** An input that spends a P2PK output (public key already visible on chain). */
export interface OldInput {
  coinHeight: number; // block that created the coin
  sats: number;
}

export interface Output {
  type: string; // Esplora scriptpubkey_type
  address?: string;
  sats: number;
}

export interface OldSpend {
  txid: string;
  blockHeight: number;
  oldInputs: OldInput[];
  outputs: Output[];
  simulated?: boolean; // true only for hand-written demo scenarios
}

export enum Level {
  CALM = 0,
  NOTICE = 1,
  ELEVATED = 2,
  ALERT = 3,
}

export interface Signal {
  id: string;
  points: "migration" | "sweep" | "scale" | "neutral";
  detail: string;
}

export interface Classification {
  level: Level;
  confidenceBps: number;
  ttlSeconds: number;
  label: string;
  signals: Signal[];
  satsMoved: number; // value of the old P2PK inputs only
}
