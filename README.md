# Quantum Canary

Protecting Uniswap LPs when Satoshi-era coins wake up. Built for ETHGlobal Agentic Markets.

An agent watches Bitcoin for movements of old coins with exposed public keys, classifies each one as
"owner migrating" or "attack-like pattern", and publishes a bounded risk level on Base that a
Uniswap v4 hook uses to raise swap fees during the shock window.

> **No break of RSA or of Bitcoin's secp256k1 signatures has been demonstrated.** This project
> classifies old-coin movements; it does not claim, detect or prove a quantum attack.

**Status:** work in progress. Nothing is deployed yet.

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
