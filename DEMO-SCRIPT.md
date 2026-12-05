# Demo video script (target 3:20, hard limit 4:00)

Rules: 720p or better, your own voice, screen recording only, nothing sped up.

## Before recording

- Terminal in the repo folder, font large. Browser tabs: the web page, Basescan (feed and hook).
- `npm run build:web && npm run web`
- The replay txids were already published once, so use `--force` to show them again.
- **Order matters.** An ALERT stays active for 60 minutes and blocks lower levels, so always record
  the real replay before the simulated sweep.

## 0:00-0:30 Problem

"In early December 2026, bitcoins untouched since around 2009 started moving, in a week of public
worry about cryptography. A Uniswap pool on Base cannot see Bitcoin. Whoever reads the news first
trades against liquidity providers before the price adjusts. No break of Bitcoin's signatures has
been demonstrated, and this project does not claim one."

## 0:30-1:30 Real movements

    npm run agent -- --replay data/replay-dec2026.json --speed 10 --force

"These are four real transactions from 3 December. Each spends a 50 bitcoin coin from an early block
into an address that hides the public key. Fixed rules classify each as a likely owner migration.
The fee goes from 0.05 to 0.15 percent and fades over ten minutes." Show the web page.

## 1:30-2:30 Simulated sweep

Say clearly, and keep on screen: **this scenario is simulated**.

    npm run agent -- --replay data/simulated-sweep.json --force
    & "$HOME\.foundry\bin\forge.exe" script contracts/script/DemoSwap.s.sol:DemoSwap --rpc-url https://sepolia.base.org --account deployer --sender 0x8F058fE6b568D97f85d517Ac441b52B95722fDDe --broadcast

(The second command asks for the keystore password. Run it within a couple of minutes so the fee is
still close to 1%.) Open the swap on Basescan and show the fee in the `Swap` event.

Then the comparison table: "Same pool, same scripted shock. On a 5 percent drop the liquidity
providers lose about 3,100 dollars per 10 million without the hook and about 2,100 with it. It
reduces the loss, it does not remove it. This is a scripted scenario, not a backtest, and it assumes
the informed seller trades even with the higher fee."

## 2:30-3:15 Design limits

- Rules decide the level; a language model only words the explanation.
- Every reading expires. The longest possible is two hours.
- The fee is capped at 1 percent by an immutable value.
- If the feed fails, the pool charges the base fee and keeps working.
- The agent key can only publish readings. It cannot move funds.
- Classification is evidence, not proof. A thief could also use an address that hides the key.

## 3:15-3:30 Close

Show the repository and the verified contracts. Name the prior art: volatility-based dynamic fees
exist; what is new here is reacting to a cause on another chain.
