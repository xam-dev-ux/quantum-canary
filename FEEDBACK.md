# Uniswap v4 developer feedback

From building a dynamic-fee hook on Windows 11 with Foundry 1.8.1, targeting Base Sepolia.
Drafted by the AI assistant from what happened during the build; the author should edit it.

## What worked well

- Per-swap fee override (`DYNAMIC_FEE_FLAG` plus `OVERRIDE_FEE_FLAG`) worked on the first onchain try.
- The `Swap` event includes the fee actually charged, so verifying a hook onchain takes one receipt.
- `PoolSwapTest` and `PoolModifyLiquidityTest` in `v4-core/src/test` are enough to run a real demo
  without PositionManager action encoding.
- `deployments.json` on the developer docs gave a machine-checkable PoolManager address.

## Friction

- **Where the hook helpers live.** In the current `v4-periphery` we found no `BaseHook` under `src/`,
  and `HookMiner` sat under `test/shared/`. We implemented the two callbacks directly and mined the
  salt in our own script.
- **CREATE2 in scripts.** `new Hook{salt: salt}()` in a `forge script` simulation without
  `--broadcast` did not deploy at the address computed for the deterministic deployer. Calling the
  deployer directly (calldata = salt ++ initCode) behaved the same in simulation and broadcast.
- **Deployments page.** The docs page is very long and spread across redirects; the JSON feed was
  much easier to check than the page.
- **Dependency weight.** Recursive submodules of `v4-periphery` took a long time to clone on a slow
  connection.
- **Hook permissions in the address.** Nothing warns you until `initialize` or deployment if the
  mined flags and the implemented callbacks disagree, so we kept the flag set in one place by hand.
