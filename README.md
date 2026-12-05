# Quantum Canary

Protecting Uniswap LPs when Satoshi-era coins wake up. Built for ETHGlobal Agentic Markets.

An agent watches Bitcoin for movements of old coins with exposed public keys, classifies each one as
"owner migrating" or "attack-like pattern", and publishes a bounded risk level on Base that a
Uniswap v4 hook uses to raise swap fees during the shock window.

> **No break of RSA or of Bitcoin's secp256k1 signatures has been demonstrated.** This project
> classifies old-coin movements; it does not claim, detect or prove a quantum attack.
>
> Source: [Joint Statement on Recent Advances in Cryptographic and Cybersecurity Capabilities](https://www.cisa.gov/news-events/news/joint-statement-recent-advances-cryptographic-and-cybersecurity-capabilities)
> (ONCD, NSA, CISA, 2 December 2026): the advances "do not present an immediate and widespread threat to
> that cryptography". The statement also urges organisations to upgrade expeditiously.

**Status:** work in progress. Contracts are deployed and verified; the agent publishes readings.

**Live status page:** https://quantum-canary-n38t.vercel.app

## Deployed on Base Sepolia

| Contract | Address |
|---|---|
| poolManager | [`0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408`](https://sepolia.basescan.org/address/0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408) |
| canaryFeed | [`0x9dcFb564B8201557A523240fd8cbc27Ca4BF666b`](https://sepolia.basescan.org/address/0x9dcFb564B8201557A523240fd8cbc27Ca4BF666b) |
| hook | [`0x57F87570e830721854421768d73469bF38239080`](https://sepolia.basescan.org/address/0x57F87570e830721854421768d73469bF38239080) |
| mBTC | [`0xF41E23eB5B89d99829e41BBBD6aE58D7A31e28c4`](https://sepolia.basescan.org/address/0xF41E23eB5B89d99829e41BBBD6aE58D7A31e28c4) |
| mUSDC | [`0x9289a82F630498EE894c128a562854c9bF86eaB8`](https://sepolia.basescan.org/address/0x9289a82F630498EE894c128a562854c9bF86eaB8) |
| poolSwapTest | [`0x92d1C3cb95C7bA88cE740a08A117F5A8b6A0a335`](https://sepolia.basescan.org/address/0x92d1C3cb95C7bA88cE740a08A117F5A8b6A0a335) |
| poolModifyLiquidityTest | [`0xbC9f59D3C8ec6a7083a6a53b392C0799342c368d`](https://sepolia.basescan.org/address/0xbC9f59D3C8ec6a7083a6a53b392C0799342c368d) |

`poolManager` is the official Uniswap v4 deployment. The swap and liquidity routers are our own
copies of the v4-core test routers (`PoolSwapTest`, `PoolModifyLiquidityTest`). mBTC and mUSDC
are mock tokens.

## How it works

```
Bitcoin mainnet (read-only, mempool.space)
        |  new blocks
        v
Canary agent (agent/)
  1. watcher: find spends of old P2PK outputs
  2. classifier: deterministic rules -> level + confidence (CLASSIFIER.md)
  3. explanation: optional LLM, template fallback; never decides the level
  4. publisher: CanaryFeed.publish
        |
        v
Base Sepolia: CanaryFeed  <-- read on every swap --  QuantumCanaryHook  -->  Uniswap v4 pool
```

Fees: CALM 0.05%, NOTICE 0.15%, ELEVATED 0.5%, ALERT 1% at publication, decaying linearly to 0.05%
at expiry. The hook has an immutable cap and falls back to the base fee if the feed fails.

## Run it

Needs Node 22+ and Foundry. Clone with `--recurse-submodules`.

```
npm install
forge test
npm test
npm run agent -- --replay data/replay-dec2026.json --dry-run   # real 3 December 2026 movements
npm run agent -- --replay data/simulated-sweep.json --dry-run  # SIMULATED attack-like sweep
npm run agent -- --dry-run                                     # live, from the Bitcoin tip
```

`npm run build:web && npm run web` serves the status page at http://localhost:8787.

Behind a TLS-inspecting proxy Node needs the system certificate store; `npm run agent` already passes `--use-system-ca`.

Without `--dry-run` the agent signs with `PUBLISHER_PRIVATE_KEY` from `.env`.

## Comparison: with and without the hook

**A scripted scenario that shows the mechanism. It is not a backtest.** Reproduce with
`forge test --match-contract CompareTest -vv`; raw output in [data/comparison.json](data/comparison.json).

Two pools with identical full-range liquidity (scaled to $10M). Each takes an informed sale of 2% of
the pool's BTC side, then the reference price drops, then an arbitrageur trades until no profit is
left after fees. The figure is the LP position minus simply holding the deposit, in USD.

| Reference drop | Reading (fee) | Static 0.05% pool | Hook pool |
|---|---|---|---|
| 0% (false alarm) | NOTICE (0.15%) | +98 | +294 |
| 0% (false alarm) | ALERT (1%) | +98 | +1,853 |
| 2% | NOTICE (0.15%) | -432 | -289 |
| 2% | ALERT (1%) | -432 | +822 |
| 5% | NOTICE (0.15%) | -3,144 | -3,023 |
| 5% | ALERT (1%) | -3,144 | -2,082 |

Read it with these assumptions, several of which favour the hook:

- The informed seller trades the same size whatever the fee. In reality a higher fee would shrink or
  reroute that flow.
- There is no ordinary trading flow, so the volume a higher fee would drive away (and its lost fee
  income) is not counted. The 0% rows overstate the benefit of a false alarm for this reason.
- Trades happen in the block the reading is published, so the fee is at its peak. It decays after.
- The reading is assumed to arrive before the informed trade. Bitcoin confirmation and agent
  latency can make it arrive too late.
- On a 5% move the hook reduces the LP loss; it does not remove it.

## Onchain evidence

- Override fee on a real swap (Phase 0 gate): [12345 pips](https://sepolia.basescan.org/tx/0x9ccd8f3cb76cbc05187b4d973ff8827057bc06e4f73d60b029d7ee523ecbf70d)
- Real 3 December reading published: [NOTICE](https://sepolia.basescan.org/tx/0x711f06a5a52a8be4e77eb0c0e79663c63e9858877a80df12379f5a7b337f8f50)
- Swap on the hook pool during a **simulated** ALERT paid [9936 pips (0.99%)](https://sepolia.basescan.org/tx/0x77966115c2fada1f1141fc8684acfd14343b18dcfb0178bc2c3a898b3439c194) instead of the 500 base fee

## What is real and what is simulated

| Real | Simulated or mock |
|---|---|
| The 3 December 2026 Bitcoin transactions in the replay file | The attack-like sweep (labelled `[SIMULATED]`, including onchain) |
| Contracts and published readings on Base Sepolia | mBTC, mUSDC and their price |
| The classifier rules and their output | The comparison scenario |

## Prior art

Dynamic fees that react to volatility are not new: for example Trader Joe's Liquidity Book variable
fee and Algebra's adaptive fee. What this project tries is reacting to a **cause on another chain**,
possibly before the pool price moves, with an explainable classification.

## Scope

- Contracts on Base Sepolia (84532) only, with mock tokens.
- Bitcoin mainnet is read-only, through a public API.
- PUBLISHER (the agent key) is a freshly generated testnet-only key held in a local `.env`
  so the agent can sign unattended.
- DEPLOYER is the author's existing wallet (`0x8F058fE6b568D97f85d517Ac441b52B95722fDDe`), not a
  fresh one, used through an encrypted Foundry keystore.
- This is a deliberate hackathon scoping decision, not a production key management design.

## AI usage

See [AI-USAGE.md](AI-USAGE.md) and [ai-log/](ai-log/).
