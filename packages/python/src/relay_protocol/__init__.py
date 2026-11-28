"""Python SDK for RELAY: programmable Execution Accounts with on-chain agent permissions on Solana."""

from . import instructions
from .accounts import (
    AgentAuthorization,
    ExecutionAccount,
    ExecutionPolicy,
    ExecutionRequest,
    TransactionRecord,
    VaultAccount,
    decode_any_account,
)
from .client import ExecutionResult, PreflightResult, RelayClient, RequestResult, TxResult
from .constants import (
    ASSOCIATED_TOKEN_PROGRAM_ID,
    EXECUTION_ACCOUNT_FIELD_OFFSET,
    MAX_REQUEST_TTL,
    MIN_REQUEST_TTL,
    OWNER_FIELD_OFFSET,
    PURPOSE_LEN,
    RELAY_PROGRAM_ID,
    SYSTEM_PROGRAM_ID,
    TOKEN_PROGRAM_ID,
    WINDOW_SECONDS,
    Ops,
    Outcome,
    explorer_address,
    explorer_tx,
    outcome_name,
)
from .encoding import (
    ZERO_HASH,
    decode_fixed_string,
    encode_label,
    encode_purpose,
    from_base_units,
    intent_hash,
    new_request_id,
    request_id_to_string,
    to_base_units,
)
from .errors import RelayError, RelayErrorInfo, decode_relay_error, relay_error_from_code
from .idl import IDL
from .pda import (
    find_agent_authorization,
    find_associated_token_address,
    find_execution_account,
    find_policy,
    find_record,
    find_request,
    find_vault,
    find_vault_token_account,
)
from .policy import (
    SpendLimits,
    SpendState,
    authorize_spend,
    breaker_would_trip,
    has_op,
    is_expired,
    remaining_allowance,
)

__version__ = "0.1.0"

__all__ = [name for name in dir() if not name.startswith("_")]
