// Generates the PUBLISHER testnet key (DEPLOYER is a Foundry keystore). Writes the key to .env only;
// prints and records public addresses only. Refuses to overwrite an existing .env.
import { writeFileSync } from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const roles = ["PUBLISHER"] as const;
const secret: string[] = [];
const example: string[] = ["# Testnet-only keys. Private keys live in .env, never in git."];

for (const role of roles) {
  const key = generatePrivateKey();
  const { address } = privateKeyToAccount(key);
  secret.push(`${role}_PRIVATE_KEY=${key}`, `${role}_ADDRESS=${address}`);
  example.push(`${role}_PRIVATE_KEY=`, `${role}_ADDRESS=${address}`);
  console.log(`${role} ${address}`);
}

const extra = ["BASE_SEPOLIA_RPC_URL=https://sepolia.base.org", "ETHERSCAN_API_KEY="];
writeFileSync(".env", [...secret, ...extra, ""].join("\n"), { flag: "wx" });
writeFileSync(".env.example", [...example, ...extra, ""].join("\n"));
