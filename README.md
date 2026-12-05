# Quantum Canary

Protecting Uniswap LPs when Satoshi-era coins wake up. Built for ETHGlobal Agentic Markets.

An agent watches Bitcoin for movements of old coins with exposed public keys, classifies each one as
"owner migrating" or "attack-like pattern", and publishes a bounded risk level on Base that a
Uniswap v4 hook uses to raise swap fees during the shock window.

> **No break of RSA or of Bitcoin's secp256k1 signatures has been demonstrated.** This project
> classifies old-coin movements; it does not claim, detect or prove a quantum attack.

**Status:** work in progress. Contracts are deployed and verified; the agent is being built.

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
