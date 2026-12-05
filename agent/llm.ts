// Writes the plain-language verdict AFTER the level is decided. It cannot change the level.
// Any failure, or an out-of-bounds sentence, falls back to a template built from the rules.
import Anthropic from "@anthropic-ai/sdk";
import { Level, type Classification, type OldSpend } from "./types.ts";

const MAX_CHARS = 320;
const FORBIDDEN = /quantum (attack|computer)|has been (broken|hacked|compromised)|cracked|stolen|theft/i;

export function templateVerdict(spend: OldSpend, c: Classification): string {
  const btc = c.satsMoved / 1e8;
  const coins = spend.oldInputs.length === 1 ? "1 old coin" : `${spend.oldInputs.length} old coins`;
  const reasons = c.signals.map((s) => s.detail).join("; ");
  const label = c.label.charAt(0).toUpperCase() + c.label.slice(1);
  return `${label}: ${btc} BTC from ${coins}. ${reasons}.`.slice(0, MAX_CHARS);
}

const SYSTEM = `You write the public explanation for a Bitcoin old-coin monitor.
The risk level and label were already decided by fixed rules; do not question or change them.
Write 1 or 2 calm sentences in plain English, under 300 characters, using only the facts given.
Never say or imply that a quantum computer or any attack on Bitcoin's cryptography occurred.
No break of Bitcoin's signatures has been demonstrated. The classification is a heuristic, not proof.
Reply with the sentences only.`;

export async function verdictFor(spend: OldSpend, c: Classification): Promise<{ text: string; source: "llm" | "template" }> {
  const fallback = { text: templateVerdict(spend, c), source: "template" as const };
  if (!process.env.ANTHROPIC_API_KEY) return fallback;
  try {
    const client = new Anthropic({ timeout: 20_000, maxRetries: 1 });
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: JSON.stringify({
            level: Level[c.level],
            label: c.label,
            confidencePercent: c.confidenceBps / 100,
            btcFromOldCoins: c.satsMoved / 1e8,
            coinCreationBlocks: spend.oldInputs.map((i) => i.coinHeight).slice(0, 20),
            ruleContributions: c.signals,
          }),
        },
      ],
    });
    if (response.stop_reason !== "end_turn") return fallback;
    const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(" ").trim();
    if (!text || text.length > MAX_CHARS || FORBIDDEN.test(text)) return fallback;
    return { text, source: "llm" };
  } catch (err) {
    console.warn(`LLM unavailable, using template: ${err instanceof Error ? err.message : err}`);
    return fallback;
  }
}
