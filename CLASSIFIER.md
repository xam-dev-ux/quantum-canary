# Classifier rules

The risk level is decided only by [agent/classifier.ts](agent/classifier.ts). A language model may
write the explanation afterwards; it never chooses or changes the level.

**The output is a heuristic classification with a stated confidence, not proof of anything.** No
level means that RSA or Bitcoin's secp256k1 signatures have been broken, and no movement is ever
labelled a quantum attack.

## What is detected

A transaction with at least one input whose previous output is **P2PK**: a coin whose public key is
already visible on chain, almost always from Bitcoin's earliest years. Only those inputs count
towards the amount moved and the number of old coins. Other inputs in the same transaction (for
example the ~546 sat outputs seen alongside the 3 December 2026 movements) are ignored.

## Signals

| Signal | Reads as | Rule |
|---|---|---|
| `destination-hides-key` | migration | at least 90% of output value goes to P2PKH, P2SH, P2WPKH or P2WSH |
| `destination-exposes-or-unknown` | sweep | otherwise (P2PK, P2TR, bare multisig, unknown) |
| `single-old-input` | migration | exactly one P2PK input |
| `several-old-inputs` | sweep if unrelated | coins "look unrelated" when created more than 10,000 blocks apart |
| `same-destination-cluster` | sweep | other old-coin spends within 6 blocks pay the same main address |
| `exchange-deposit` | sweep | an output is on `data/exchange-addresses.json` |
| `large-amount` | scale only | 1,000 BTC or more from old coins |

## Level

Evaluated in this order:

| Condition | Level | Confidence | Label |
|---|---|---|---|
| 10+ unrelated old inputs in one transaction, or 3+ recent transactions into one address with 10+ old inputs in total | ALERT | 60% (75% if the destination does not hide the key) | pattern consistent with an unauthorized sweep |
| Destination does not hide the key, or a listed exchange | ELEVATED | 35% | ambiguous movement of old coins |
| Unrelated inputs, 3+ transactions into one address, or 10+ inputs | ELEVATED | 45% | several old coins moving together, cause unclear |
| Anything else | NOTICE | 80% (one input), 65% (several) | likely owner migration |

A large amount then raises the level by one step (never above ALERT). It does not change the label
or the direction.

Time to live: NOTICE 10 minutes, ELEVATED 20 minutes, ALERT 60 minutes. The classifier never
publishes CALM: readings expire to CALM on their own.

The confidence values are judgement calls written into the rules. They are not calibrated
probabilities.

## Known limits

- "Unrelated" is inferred from coin creation heights only. One early miner can own coins that are
  far apart, and one attacker could pick coins that are close together.
- A hidden-key destination is what a careful owner would use, and also what a thief could use.
- No exchange address list ships with the project, so `exchange-deposit` is inactive unless you
  provide one. Exchange attribution is approximate in any case.
- The cluster rule only sees blocks the agent has processed since it started.
- Early coins held in P2PKH outputs are not detected: their key is not exposed before spending.
- All thresholds are untuned. There is no labelled dataset to tune them against.
