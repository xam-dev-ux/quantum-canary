# Project: Quantum Canary — protecting Uniswap LPs when Satoshi-era coins wake up

ETHGlobal Agentic Markets. Solo builder. Classic "From Scratch" track. Target prize: Uniswap Foundation.

## One-sentence pitch

An agent watches Bitcoin for movements of old coins with exposed public keys, classifies each one as "owner migrating" or "attack-like pattern", and publishes a bounded risk level on Base that a Uniswap v4 hook uses to raise swap fees during the shock window — so liquidity providers get paid for the risk instead of being picked off by whoever reads the news first.

## Why this exists (context for the README)

In early December 2026, an NSA advisory urging faster post-quantum migration, plus public statements from tech leaders about RSA and elliptic-curve risk, triggered a sharp BTC sell-off. At the same time, dozens of Satoshi-era 50 BTC block rewards started moving. Public analysis found no evidence of any quantum compromise — the moves looked like owners migrating to addresses that hide their public keys — yet BTC dropped several percent within minutes on a single misread wallet movement, then recovered once it was clarified.

Two problems follow, and this project addresses both:

1. **The information gap.** The shock originates on Bitcoin L1. A Uniswap pool on Base cannot see it. Informed traders sell into BTC pools before the price adjusts, and LPs absorb the loss (adverse selection, a.k.a. LVR).
2. **The interpretation gap.** Markets panicked because nobody could say quickly and credibly whether a movement was an owner or an attacker. A calm, explainable classification is itself valuable.

**The README must be explicitly anti-FUD**: state that no break of RSA or of Bitcoin's secp256k1 signatures has been demonstrated, link the official statements the human provides, and present the canary as a tool that reduces panic, not one that feeds it.

## Hard constraints

- **Windows PC.** Pick one shell and stay in it.
- **No wallet, no funds.** Everything starts from zero; wallets are generated in Phase 0 and funded from faucets.
- **Chain:** Base Sepolia (84532) for all contracts. Bitcoin mainnet is read-only, through a public API.
- **Hackathon opened** Dec 3, 2026 at 17:00 UTC. All code must be written after that.
- **Deadline:** Sunday Dec 6 at **17:00 UTC**. Target finishing the build by **Sunday 12:00 UTC** and leave five hours for video, docs and submission.
- **Decision point for Plan B:** if the hook is not executing swaps with a dynamic fee on Base Sepolia by **Sunday 05:00 UTC**, switch to Plan B (see the end). Do not let the hook eat the whole night.

## AI DISCLOSURE — READ FIRST

ETHGlobal **requires** documenting AI tool use. Mandatory.

Their rule: *"Clearly document in your submission where and how AI tools were used in the project. This includes specifying which parts of the code, specific files, or assets were generated or assisted by AI."* And: *"If you use [a spec-driven workflow], you must include all spec files, prompts, and planning artifacts in your submission repository."*

- Create `/ai-log/` in the repo root. Put **this prompt** in it as `ai-log/00-initial-spec.md`, verbatim.
- Append every subsequent instruction as dated files in `/ai-log/`.
- Write `AI-USAGE.md` listing, per file or module, what was AI-generated, AI-assisted, or human-directed. Accurate in both directions: the human chose the concept, made the design calls, generated and funded the wallets, ran every onchain transaction and recorded the demo.
- Commit messages stay clean and descriptive; the disclosure lives in `AI-USAGE.md` and `/ai-log/`.

## Version control

*"Submissions with large single commits or missing histories may be disqualified."*

- Commit after every working step. Target 20–30 meaningful commits.
- First commit includes `.gitattributes` with `* text=auto eol=lf` (Windows line endings would otherwise pollute the history), and a `.gitignore` covering `.env`, `node_modules`, build outputs and caches.

## Prize target

**Uniswap Foundation.** Their most recent agentic track at ETHGlobal asked for projects that build on Uniswap v4 with *"agents that programmatically interact with Uniswap v4 pools for liquidity management, trade execution, routing, coordination, or other behaviors enabled by onchain state"*, adding that *"the use of Hooks is optional and encouraged where it meaningfully supports the design."* Earlier Uniswap tracks repeatedly asked for hooks that mitigate LVR on volatile pairs. Write the README to both.

Reported requirements from other participants at this event: a `FEEDBACK.md` in the repo root, plus the Uniswap Developer Feedback Form submitted separately by the human. **The human must confirm the exact requirements on the live prizes page before submitting.**

## Architecture

```
Bitcoin mainnet (read-only, public API)
        │  new blocks
        ▼
  Canary agent (Node/TypeScript)
   1. detect spends of old P2PK outputs
   2. classify with deterministic rules → level + confidence
   3. LLM writes the plain-language explanation (never decides the level)
   4. publish to CanaryFeed
        │
        ▼
Base Sepolia
  CanaryFeed.sol ── current level, expiry, history events
        │ read on every swap
        ▼
  QuantumCanaryHook.sol (Uniswap v4, beforeSwap fee override)
        │
        ▼
  v4 pool: mock BTC / mock USDC, created with the dynamic-fee flag
```

## PHASE 0 — gate, three hours maximum

Report to the human before writing any contract.

### 0a. Environment (45 min)

- Node.js LTS, Git for Windows. Repo at `C:\dev\quantum-canary` — no spaces, not under OneDrive or Documents.
- **Foundry: one attempt, 30-minute timebox.** Uniswap v4 hook tooling (v4-template, HookMiner, OpenZeppelin uniswap-hooks) is Foundry-first. Try installing Foundry following its official instructions for Windows. If `forge --version` works, use Foundry for contracts and tests.
- **If Foundry fails within 30 minutes, stop trying.** Use Hardhat for contracts and tests, and mine the hook address with a small TypeScript CREATE2 loop (see 0d). Do not install WSL — it can cost hours.
- Report which path you took.

### 0b. Wallets (15 min)

Generate two EOAs with viem (`generatePrivateKey`, `privateKeyToAccount`):

- **DEPLOYER** — deploys contracts, owns CanaryFeed, creates the pool, adds liquidity.
- **PUBLISHER** — the agent key. Can only publish risk levels to CanaryFeed. Nothing else.

Private keys go in `.env` only — never committed, never printed into any file, never in `/ai-log/`. `.env.example` lists variable names and public addresses only. These are freshly generated testnet-only keys; say so in the README as a deliberate scoping decision.

### 0c. Funding (start immediately, in parallel)

Base Sepolia ETH for both wallets. Try the Coinbase Developer Platform faucet first, then Alchemy, QuickNode, thirdweb, Superchain. Some require sign-in or a small mainnet balance. **If every faucet refuses, stop and tell the human at once** — this is the one blocker code cannot solve.

### 0d. Uniswap v4 on Base Sepolia (60 min)

**Get every address from the official Uniswap v4 deployments documentation, never from memory**, and confirm each has bytecode on chain 84532 before using it. You need at least the **PoolManager**.

For swaps and liquidity in the demo, the simplest reliable path is to **deploy your own copies of the test routers that ship in v4-core** (`PoolSwapTest` and `PoolModifyLiquidityTest`, under `src/test/`), pointed at the official PoolManager. This avoids the full PositionManager action-encoding. State this in the README.

**Hook address mining.** In v4 the hook's permissions are encoded in the low bits of its address. Read the flag constants from `Hooks.sol` in v4-core — do not hardcode them from memory. This hook needs `beforeSwap` and `afterInitialize`.

- Foundry path: use HookMiner from v4-periphery / the v4-template.
- Hardhat path: deploy through a CREATE2 factory available on Base Sepolia (verify the deterministic deployer exists there first), loop over salts in TypeScript until `address & ALL_HOOK_MASK == requiredFlags`, then deploy with that salt.

**Gate test:** deploy a trivial dynamic-fee hook that always returns a fixed fee with the override flag, create a pool with `LPFeeLibrary.DYNAMIC_FEE_FLAG`, add liquidity, execute one swap, and confirm from the swap event or balance deltas that the overridden fee was applied. **Nothing else gets built until this passes.**

### 0e. Bitcoin data source (30 min)

Use the public mempool.space REST API (Esplora-compatible). No key needed. Verify each endpoint before relying on it:

- current tip height, block hash by height, list of txids in a block, paginated transactions of a block, and a single transaction.
- **Confirm that transaction inputs include `prevout.scriptpubkey_type`, and that spends of early coinbase outputs show `"p2pk"`.** This is the detection primitive: an input whose previous output is P2PK almost always spends a coin from Bitcoin's earliest years, with its public key in plain view.
- Respect rate limits: throttle, cache every transaction you fetch to disk, back off on 429s. Do not hammer a free public service.

**Replay dataset.** Build `data/replay-dec2026.json` with the real movements of early December 2026. Reported publicly: four ~17-year-old wallets each moved 50 BTC on December 3 into SegWit `bc1q` addresses, and Arkham reported over a hundred more 50 BTC block rewards from 2009–2010 moving after that. Find concrete txids from public reports (Whale Alert, Arkham, news articles) — ask the human for help if search fails — then **verify every txid through the API** and keep only those whose inputs really are P2PK. If txids cannot be found, scan a narrow window of blocks around the reported times with heavy throttling. Record the source of each txid.

### Phase 0 report

- Foundry or Hardhat path?
- Both wallets funded?
- Dynamic-fee override confirmed on an actual swap?
- P2PK detection confirmed via the API? How many replay txids verified?
- Any blocker needing a human decision.

## Contracts — Saturday

Solidity `^0.8.24` or whatever v4-core requires. Deployed by DEPLOYER on Base Sepolia, **verified on Basescan** (free Etherscan API key in `.env` as `ETHERSCAN_API_KEY`; Etherscan's V2 API covers Basescan).

### `CanaryFeed.sol`

The bounded, public signal.

```solidity
enum Level { CALM, NOTICE, ELEVATED, ALERT }

struct Reading {
    Level   level;
    uint16  confidenceBps;   // 0–10000
    uint64  publishedAt;
    uint64  expiresAt;       // reading reverts to CALM after this
    bytes32 btcTxid;         // the Bitcoin transaction that triggered it
    uint64  satsMoved;
}

address public owner;
address public publisher;
uint64  public constant MAX_TTL = 2 hours;

event CanaryReading(Level indexed level, bytes32 indexed btcTxid, uint64 satsMoved,
                    uint16 confidenceBps, uint64 expiresAt, string verdict);

function publish(Level level, uint16 confidenceBps, uint64 ttl, bytes32 btcTxid,
                 uint64 satsMoved, string calldata verdict) external; // onlyPublisher, ttl <= MAX_TTL
function current() external view returns (Reading memory);           // CALM if expired
function setPublisher(address) external;                              // onlyOwner
```

Design rules, all stated in NatSpec and README:

- **Readings always expire.** A silent or compromised agent cannot leave the pool in ALERT forever.
- The publisher can only publish readings. It cannot touch pools, funds or fees directly.
- The plain-language `verdict` lives in the event, not in storage.

### `QuantumCanaryHook.sol`

A v4 hook with `afterInitialize` (reject pools that are not dynamic-fee) and `beforeSwap` (return the fee with `LPFeeLibrary.OVERRIDE_FEE_FLAG`). Base it on OpenZeppelin's `BaseOverrideFee` if it fits; otherwise implement `beforeSwap` directly.

Fee schedule, in pips (1,000,000 = 100%):

| Level | Fee at publish | Behaviour |
|---|---|---|
| CALM | 500 (0.05%) | base fee |
| NOTICE | 1,500 (0.15%) | decays linearly to base by expiry |
| ELEVATED | 5,000 (0.5%) | decays linearly to base by expiry |
| ALERT | 10,000 (1%) | decays linearly to base by expiry |

- `MAX_FEE` is an immutable cap. The hook can never charge above it regardless of what the feed says.
- Linear decay means a migration-type event causes a short, fading bump rather than a cliff.
- If reading the feed reverts for any reason, fall back to the base fee. The hook must never brick the pool.

### Mock tokens

`mBTC` (8 decimals) and `mUSDC` (6 decimals), minted to DEPLOYER. Name them clearly as mocks.

### Tests

- Fee equals base when CALM or expired.
- Fee at each level at publish time, at half-life, and at expiry.
- Fee never exceeds `MAX_FEE`, including with adversarial feed values.
- Feed rejects non-publisher, rejects `ttl > MAX_TTL`.
- Hook rejects a non-dynamic-fee pool at initialization.
- Feed revert → base fee, pool still swaps.
- One end-to-end swap against a pool with the hook, asserting the fee actually charged.

## The canary agent — Saturday evening

TypeScript, Node. Three modules: `watcher`, `classifier`, `publisher`.

### Watcher

Poll the tip every 30 seconds. For each new block, page through its transactions and collect every transaction with at least one input whose prevout is `p2pk`. Also support `--replay data/replay-dec2026.json` to feed historical transactions through the same pipeline at a controllable speed.

### Classifier — deterministic, explainable rules

The level is decided **only** by code. The LLM never chooses it. A judge will not trust an LLM deciding market parameters; they will trust published rules.

Signals, each recorded with its contribution so the verdict can cite them:

- **Destination hides the public key** (P2WPKH `bc1q`, P2SH-wrapped) → points to owner migration.
- **Destination exposes a public key** (P2PK, P2TR) → unusual for a defensive move.
- **Number of distinct old P2PK inputs in one transaction**, and whether they look unrelated (different coinbase eras, spread-out block heights). Many unrelated inputs swept together → attack-like.
- **Several old-coin spends in the same block or short window to one destination cluster** → attack-like.
- **Destination is a known exchange deposit pattern** → sale intent. Keep this conservative; say plainly in the README that exchange attribution is approximate.
- **Amount moved** → scales the level up, not the direction.

Mapping, documented in `CLASSIFIER.md`:

- Single old input → hidden-pubkey destination → **NOTICE**, short TTL (~10 min).
- Several inputs from what looks like one owner, hidden destination → **NOTICE/ELEVATED**, short TTL.
- Many unrelated old inputs swept together, or rapid multi-sweeps → **ALERT**, longer TTL.
- Anything ambiguous → **ELEVATED** with low confidence.

**Never label anything a quantum attack.** The strongest label is "pattern consistent with an unauthorized sweep". Every reading carries a confidence.

### LLM

Called after classification, with the transaction facts and the rule contributions. It writes a 1–2 sentence verdict in plain English, e.g. *"Likely owner migration: one 2010 block reward moved in full to a bc1q address that keeps its public key hidden. No sign of an unauthorized sweep."* If the LLM call fails, publish a template verdict built from the rules. The agent must keep working without the LLM.

### Publisher

Signs with PUBLISHER, calls `CanaryFeed.publish`, logs every reading to `ai-log/runs/`. Deduplicate by txid. If a higher level is active, do not overwrite it with a lower one until it expires.

## The comparison — the core of the demo

`scripts/compare.ts` creates **two pools with identical liquidity**: one with the hook, one with a static 0.05% fee and no hook. It then plays the same scripted shock on both:

1. A canary reading is published.
2. An "informed seller" swaps a large amount of mBTC into each pool before the reference price moves.
3. The reference price drops by a configurable amount (e.g. 5%), and an arbitrageur rebalances each pool to it.
4. Compute each pool's LP position value against simply holding the tokens.

Print and save a table: LP outcome without the hook vs with it, for a migration-type reading and for an attack-type reading. **Be honest about what this is**: a scripted scenario that shows the mechanism, not a backtest. Put the numbers and the assumptions in the README.

## Frontend — Sunday morning, two hours maximum

One static page (Next.js or plain HTML + viem), deployed to Vercel:

- **Canary status:** current level, confidence, time to expiry, current hook fee.
- **Feed of classified movements:** Bitcoin txid (linked to mempool.space), BTC moved, level, the verdict sentence, and which rules fired.
- **The comparison table** from `compare.ts`.
- A short, visible anti-FUD note: no break of Bitcoin's cryptography has been shown; this tool classifies, it does not alarm.

## Demo video — 2 to 4 minutes

Rules: 720p minimum, human voice (no AI voiceover), no mobile recording, no sped-up footage, under 4 minutes.

- **0:00–0:30** The problem: Satoshi-era coins move, BTC drops in minutes, the Uniswap pool on Base can't see Bitcoin, and LPs pay for it.
- **0:30–1:30** Replay of the real December 3 movements: the agent classifies them as migrations, explains why, the fee bumps slightly and fades.
- **1:30–2:30** A simulated attack-like sweep, clearly labeled as simulated: ALERT, the fee jumps, a swap pays it on Basescan, then the comparison table: LPs with and without the hook.
- **2:30–3:15** Design limits on screen: rules not LLM decide, readings always expire, fee is capped, agent can't move funds, classification is evidence not proof.
- **3:15–3:30** Repo, contracts, close.

Record a backup run as soon as the end-to-end flow works.

## Submission artifacts

Repo root: `README.md`, `CLASSIFIER.md`, `FEEDBACK.md`, `AI-USAGE.md`, `/ai-log/`, `/contracts`, `/agent`, `/scripts`, `/web`, `/data`.

- **README:** the problem, architecture diagram, deployed addresses with Basescan links, how to run the agent live and in replay, the comparison results, and a "what is real and what is simulated" section.
- **FEEDBACK.md:** honest developer feedback on Uniswap v4 from the actual build — hook address mining on Windows, dynamic fees, test routers, documentation gaps. Real friction, not platitudes.

## Validation checklist

- [ ] Phase 0 report delivered; dynamic-fee override confirmed on a real swap before anything else.
- [ ] P2PK detection verified against the live API; replay txids verified and sourced.
- [ ] CanaryFeed and QuantumCanaryHook deployed **and verified** on Base Sepolia.
- [ ] Tests green, including the fee cap and feed-failure fallback.
- [ ] Agent runs live against Bitcoin mainnet and in replay mode.
- [ ] At least one real reading published from a real December 2026 movement.
- [ ] Comparison script output saved and shown.
- [ ] Frontend deployed.
- [ ] `FEEDBACK.md`, `AI-USAGE.md`, `CLASSIFIER.md`, `/ai-log/` complete.
- [ ] 20+ meaningful commits, LF line endings.
- [ ] Video 2:00–4:00.
- [ ] Human confirmed the live Uniswap prize requirements.

## Claims to make and to avoid

- **Never claim a quantum attack happened or is happening.** Never call any movement a quantum attack.
- Never claim RSA or secp256k1 has been broken. Say the opposite clearly, with the sources the human provides.
- The classification is heuristic evidence with a stated confidence, not proof.
- The attack scenario in the demo is simulated, and labeled so on screen.
- Everything runs on Base Sepolia with mock tokens.
- Prior art exists for volatility-based dynamic fees. The new part is reacting to a **cause on another chain**, before the price moves, with an explainable classification. Say that, and name the prior art.

## Plan B — if the hook isn't swapping by Sunday 05:00 UTC

Keep CanaryFeed and the whole agent. Replace the hook with an **LP manager agent**: the agent owns a liquidity position in a standard v4 pool (no hook) and removes it when the canary hits ELEVATED or ALERT, then adds it back when the reading expires. Run `compare.ts` with "LP stays" vs "LP withdraws on alert". This still fits Uniswap's agentic-finance brief (liquidity management by an agent based on onchain state). Say in the README that the hook was the first design and why it was cut.

## First actions, in order

1. `git init` at `C:\dev\quantum-canary`. First commit: README skeleton, `.gitattributes`, `.gitignore`, `ai-log/00-initial-spec.md` with this prompt.
2. Generate both wallets and **request faucet funds immediately**.
3. Environment: Foundry attempt (30 min max) or Hardhat.
4. Phase 0d — dynamic-fee gate test. Report.
5. Phase 0e — Bitcoin API and replay dataset. Report.
6. CanaryFeed, hook, tests, deploy, verify.
7. Agent: watcher → classifier → publisher, live and replay.
8. Comparison script.
9. Backup video recording.
10. Frontend.
11. Final video, docs, submission.
