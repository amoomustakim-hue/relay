import { PublicKey } from "@solana/web3.js";
import { Buffer } from "buffer";
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { RELAY_PROGRAM_ID, SEEDS } from "./constants.js";

function u64le(n: bigint | number): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
}

/** `["execution_account", creator, account_id_le]` */
export function findExecutionAccount(creator: PublicKey, accountId: bigint | number = 0n, programId = RELAY_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([SEEDS.executionAccount, creator.toBuffer(), u64le(accountId)], programId)[0];
}

/** `["vault", execution_account, mint]` */
export function findVault(executionAccount: PublicKey, mint: PublicKey, programId = RELAY_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([SEEDS.vault, executionAccount.toBuffer(), mint.toBuffer()], programId)[0];
}

/** The vault's token account: ATA of (ExecutionAccount PDA, mint). */
export function findVaultTokenAccount(executionAccount: PublicKey, mint: PublicKey): PublicKey {
  return getAssociatedTokenAddressSync(mint, executionAccount, true, TOKEN_PROGRAM_ID);
}

/** `["agent", execution_account, agent]` */
export function findAgentAuthorization(executionAccount: PublicKey, agent: PublicKey, programId = RELAY_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([SEEDS.agent, executionAccount.toBuffer(), agent.toBuffer()], programId)[0];
}

/** `["policy", agent_authorization, mint]` */
export function findPolicy(agentAuthorization: PublicKey, mint: PublicKey, programId = RELAY_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([SEEDS.policy, agentAuthorization.toBuffer(), mint.toBuffer()], programId)[0];
}

/** `["record", agent_authorization, nonce_le]` */
export function findRecord(agentAuthorization: PublicKey, nonce: bigint | number, programId = RELAY_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([SEEDS.record, agentAuthorization.toBuffer(), u64le(nonce)], programId)[0];
}

/** `["request", agent_authorization, nonce_le]` */
export function findRequest(agentAuthorization: PublicKey, nonce: bigint | number, programId = RELAY_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([SEEDS.request, agentAuthorization.toBuffer(), u64le(nonce)], programId)[0];
}
