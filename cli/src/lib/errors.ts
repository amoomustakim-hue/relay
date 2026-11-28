/** An error with a user-facing message and an optional "what to do next" hint. */
export class CliError extends Error {
  constructor(
    message: string,
    readonly hint?: string,
    readonly exitCode = 1,
  ) {
    super(message);
    this.name = "CliError";
  }
}

/** Actionable hints for RELAY program errors, keyed by error name. */
export const ERROR_HINTS: Record<string, string> = {
  AccountSuspended: "The Execution Account is suspended. The owner can run `relay account reactivate <ea>`.",
  AccountAlreadyActive: "Nothing to do: the account is already active.",
  NotOwner: "The --keypair signer is not this Execution Account's owner. Check `relay account inspect <ea>`.",
  NotOwnerOrGuardian: "The --keypair signer must be the owner or the guardian of this Execution Account.",
  AgentRevoked: "This agent's authorization was revoked. The owner must authorize a new agent key.",
  AgentExpired: "This agent's authorization has expired. The owner can re-authorize it with a later --expires.",
  OperationNotPermitted: "The agent's allowed operations do not include transfers.",
  ProgramNotApproved: "Approve the SPL Token program for this agent: `relay agent allow-program <ea> <agent>`.",
  RecipientNotApproved: "Approve the recipient wallet first: `relay agent allow-recipient <ea> <agent> <wallet>`.",
  InvalidNonce: "Another transaction from this agent landed first. Retry the command.",
  ZeroAmount: "Amount must be greater than zero.",
  ExceedsPerTransactionLimit:
    "Amount is above the policy's max-per-tx. Send a smaller amount, or escalate with `relay execute ... --request` if the policy has an approval limit.",
  ExceedsDailyLimit: "The agent's 24h allowance is used up. Check `relay policy inspect <ea> <agent> <mint>`.",
  InvalidLimits: "Limits must be non-zero and max-per-tx must not exceed the daily limit.",
  InsufficientVaultBalance: "The vault does not hold enough tokens. Deposit with `relay account deposit <ea> <mint> <amount>`.",
  AssetDisabled: "This mint is not enabled for the Execution Account. Register it with `relay account register-asset <ea> <mint>`.",
  InvalidExpiration: "The expiry must be in the future.",
  AlreadyApproved: "That address is already on the allowlist.",
  AllowlistFull: "The allowlist is full. Remove an entry first.",
  NotInAllowlist: "That address is not on the allowlist.",
  UnsupportedProgram: "RELAY v1 only supports the SPL Token program (TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA) as a target.",
  EscalationDisabled: "This policy has no approval limit. The owner can set one with `relay policy update ... --approval <amount>`.",
  ExceedsApprovalLimit: "Amount is above the policy's approval limit; even the owner cannot approve it through this policy.",
  RequestExpired: "The request expired. Clean it up with `relay request deny <request>` and create a new one.",
  InvalidRequestTtl: "--ttl must be between 60 seconds and 7 days.",
  MissingPurpose: "Pass a non-empty --purpose.",
  ConstraintHasOne: "An account does not belong to this Execution Account, or the signer is not its owner.",
  ConstraintSeeds: "An address does not match the expected RELAY PDA (wrong Execution Account, agent or mint?).",
  AccountNotInitialized: "A required RELAY account does not exist yet (vault not registered, agent not authorized, or policy not set?).",
  AccountDiscriminatorMismatch: "An address is not the RELAY account type that was expected.",
  AccountOwnedByWrongProgram: "An address is not owned by the RELAY program. Check --cluster/--rpc and the address.",
};

/** Best-effort translation of common low-level RPC / Anchor client errors into actionable messages. */
export function explainLowLevel(err: unknown): { message: string; hint?: string } | null {
  const msg = err instanceof Error ? err.message : String(err);
  const missing = /Account does not exist or has no data (\w+)/.exec(msg);
  if (missing)
    return {
      message: `Account ${missing[1]} does not exist on this cluster.`,
      hint: "Check the address and the --cluster/--rpc you are using (RELAY Core is deployed on Devnet).",
    };
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|socket hang up/i.test(msg))
    return { message: `Could not reach the RPC endpoint: ${msg}`, hint: "Check your network connection and --rpc." };
  if (/429|Too Many Requests/i.test(msg))
    return { message: "The RPC endpoint rate-limited this request (HTTP 429).", hint: "Retry in a moment or use a dedicated RPC with --rpc." };
  if (/Attempt to debit an account but found no record of a prior credit|insufficient lamports|insufficient funds for fee/i.test(msg))
    return {
      message: "The signer has no SOL to pay fees/rent on this cluster.",
      hint: "Fund it on Devnet: `solana airdrop 1 <address> --url devnet` or https://faucet.solana.com",
    };
  return null;
}
