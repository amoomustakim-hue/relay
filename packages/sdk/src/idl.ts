// Generated from target/idl/relay_core.json by scripts/sync-idl.mjs. Do not edit.
import type { RelayCore } from "./relay_core_types.js";

export const IDL = {
  "address": "9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215",
  "metadata": {
    "name": "relay_core",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "RELAY Core: programmable Execution Accounts with on-chain agent permissions",
    "repository": "https://github.com/amoomustakim-hue/relay"
  },
  "instructions": [
    {
      "name": "accept_owner",
      "discriminator": [
        176,
        23,
        41,
        28,
        23,
        111,
        8,
        4
      ],
      "accounts": [
        {
          "name": "new_owner",
          "signer": true
        },
        {
          "name": "execution_account",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "add_approved_program",
      "discriminator": [
        42,
        19,
        1,
        81,
        190,
        199,
        159,
        93
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "agent_authorization"
          ]
        },
        {
          "name": "agent_authorization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "agent_authorization.agent",
                "account": "AgentAuthorization"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "program",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "add_approved_recipient",
      "discriminator": [
        84,
        93,
        26,
        95,
        128,
        33,
        185,
        216
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "agent_authorization"
          ]
        },
        {
          "name": "agent_authorization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "agent_authorization.agent",
                "account": "AgentAuthorization"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "recipient",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "approve_request",
      "discriminator": [
        89,
        68,
        167,
        104,
        93,
        25,
        178,
        205
      ],
      "accounts": [
        {
          "name": "owner",
          "docs": [
            "The owner approves and pays the transaction record's rent."
          ],
          "writable": true,
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "agent_authorization",
            "execution_policy",
            "vault",
            "execution_request"
          ]
        },
        {
          "name": "agent_authorization",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "agent_authorization.agent",
                "account": "AgentAuthorization"
              }
            ]
          },
          "relations": [
            "execution_policy",
            "execution_request"
          ]
        },
        {
          "name": "execution_policy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  108,
                  105,
                  99,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "agent_authorization"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "mint",
          "relations": [
            "execution_policy",
            "vault",
            "execution_request"
          ]
        },
        {
          "name": "vault_token_account",
          "writable": true
        },
        {
          "name": "destination",
          "writable": true
        },
        {
          "name": "execution_request",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  101,
                  113,
                  117,
                  101,
                  115,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "agent_authorization"
              },
              {
                "kind": "account",
                "path": "execution_request.nonce",
                "account": "ExecutionRequest"
              }
            ]
          }
        },
        {
          "name": "transaction_record",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  101,
                  99,
                  111,
                  114,
                  100
                ]
              },
              {
                "kind": "account",
                "path": "agent_authorization"
              },
              {
                "kind": "account",
                "path": "execution_request.nonce",
                "account": "ExecutionRequest"
              }
            ]
          }
        },
        {
          "name": "rent_payer",
          "writable": true,
          "relations": [
            "execution_request"
          ]
        },
        {
          "name": "token_program",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "system_program",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "authorize_agent",
      "discriminator": [
        86,
        54,
        71,
        54,
        159,
        100,
        151,
        100
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          }
        },
        {
          "name": "agent_authorization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "arg",
                "path": "agent"
              }
            ]
          }
        },
        {
          "name": "system_program",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "agent",
          "type": "pubkey"
        },
        {
          "name": "label",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "allowed_ops",
          "type": "u16"
        },
        {
          "name": "expires_at",
          "type": {
            "option": "i64"
          }
        }
      ]
    },
    {
      "name": "close_transaction_record",
      "discriminator": [
        114,
        245,
        188,
        102,
        41,
        70,
        100,
        49
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "transaction_record"
          ]
        },
        {
          "name": "transaction_record",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  101,
                  99,
                  111,
                  114,
                  100
                ]
              },
              {
                "kind": "account",
                "path": "transaction_record.agent_authorization",
                "account": "TransactionRecord"
              },
              {
                "kind": "account",
                "path": "transaction_record.nonce",
                "account": "TransactionRecord"
              }
            ]
          }
        },
        {
          "name": "rent_payer",
          "writable": true,
          "relations": [
            "transaction_record"
          ]
        }
      ],
      "args": []
    },
    {
      "name": "configure_circuit_breaker",
      "discriminator": [
        76,
        245,
        86,
        120,
        178,
        168,
        98,
        5
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "vault.mint",
                "account": "VaultAccount"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "limit",
          "type": "u64"
        }
      ]
    },
    {
      "name": "configure_policy",
      "discriminator": [
        217,
        104,
        18,
        229,
        147,
        34,
        32,
        64
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "agent_authorization",
            "vault"
          ]
        },
        {
          "name": "agent_authorization",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "agent_authorization.agent",
                "account": "AgentAuthorization"
              }
            ]
          }
        },
        {
          "name": "vault",
          "docs": [
            "The mint must already be registered as a vault asset on this account."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "mint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "execution_policy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  108,
                  105,
                  99,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "agent_authorization"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "system_program",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "max_per_tx",
          "type": "u64"
        },
        {
          "name": "daily_limit",
          "type": "u64"
        },
        {
          "name": "approval_limit",
          "type": "u64"
        }
      ]
    },
    {
      "name": "deny_request",
      "discriminator": [
        143,
        236,
        238,
        188,
        131,
        164,
        217,
        107
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "execution_request"
          ]
        },
        {
          "name": "execution_request",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  101,
                  113,
                  117,
                  101,
                  115,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_request.agent_authorization",
                "account": "ExecutionRequest"
              },
              {
                "kind": "account",
                "path": "execution_request.nonce",
                "account": "ExecutionRequest"
              }
            ]
          }
        },
        {
          "name": "rent_payer",
          "writable": true,
          "relations": [
            "execution_request"
          ]
        }
      ],
      "args": []
    },
    {
      "name": "deposit",
      "discriminator": [
        242,
        35,
        198,
        137,
        82,
        225,
        242,
        182
      ],
      "accounts": [
        {
          "name": "depositor",
          "signer": true
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "mint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault_token_account",
          "writable": true
        },
        {
          "name": "depositor_token_account",
          "writable": true
        },
        {
          "name": "token_program",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "execute_transfer",
      "discriminator": [
        233,
        126,
        160,
        184,
        235,
        206,
        31,
        119
      ],
      "accounts": [
        {
          "name": "agent",
          "docs": [
            "The authorized agent key."
          ],
          "signer": true,
          "relations": [
            "agent_authorization"
          ]
        },
        {
          "name": "payer",
          "docs": [
            "Pays the transaction record's rent. Can be the agent itself or a relayer."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "execution_account",
          "docs": [
            "Mutable only so the circuit breaker can suspend it."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "agent_authorization",
            "execution_policy",
            "vault"
          ]
        },
        {
          "name": "agent_authorization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "agent"
              }
            ]
          },
          "relations": [
            "execution_policy"
          ]
        },
        {
          "name": "execution_policy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  108,
                  105,
                  99,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "agent_authorization"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "mint",
          "relations": [
            "execution_policy",
            "vault"
          ]
        },
        {
          "name": "vault_token_account",
          "writable": true
        },
        {
          "name": "destination",
          "writable": true
        },
        {
          "name": "transaction_record",
          "docs": [
            "Seeded by the agent's CURRENT `next_nonce`, so the address is unique per execution and",
            "a replayed nonce fails the explicit `InvalidNonce` check rather than an init collision."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  101,
                  99,
                  111,
                  114,
                  100
                ]
              },
              {
                "kind": "account",
                "path": "agent_authorization"
              },
              {
                "kind": "account",
                "path": "agent_authorization.next_nonce",
                "account": "AgentAuthorization"
              }
            ]
          }
        },
        {
          "name": "token_program",
          "docs": [
            "Fixed target program. `Program<Token>` rejects any substitute."
          ],
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "system_program",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "nonce",
          "type": "u64"
        },
        {
          "name": "request_id",
          "type": {
            "array": [
              "u8",
              16
            ]
          }
        },
        {
          "name": "purpose",
          "type": {
            "array": [
              "u8",
              64
            ]
          }
        },
        {
          "name": "intent_hash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "initialize_execution_account",
      "discriminator": [
        250,
        78,
        213,
        23,
        4,
        216,
        24,
        137
      ],
      "accounts": [
        {
          "name": "creator",
          "writable": true,
          "signer": true
        },
        {
          "name": "execution_account",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "creator"
              },
              {
                "kind": "arg",
                "path": "account_id"
              }
            ]
          }
        },
        {
          "name": "system_program",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "account_id",
          "type": "u64"
        },
        {
          "name": "guardian",
          "type": {
            "option": "pubkey"
          }
        }
      ]
    },
    {
      "name": "propose_owner",
      "discriminator": [
        90,
        57,
        141,
        110,
        196,
        241,
        172,
        39
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "new_owner",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "reactivate_execution_account",
      "discriminator": [
        168,
        36,
        225,
        139,
        123,
        56,
        177,
        61
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "register_asset",
      "discriminator": [
        21,
        80,
        155,
        149,
        117,
        207,
        235,
        16
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          }
        },
        {
          "name": "mint"
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "vault_token_account",
          "docs": [
            "The vault's ATA. `init_if_needed` is used ONLY here: anyone can create an ATA for any",
            "owner, so plain `init` would let a third party block registration. Anchor still",
            "verifies the mint, authority and token program of a pre-existing account."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "token_program"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                140,
                151,
                37,
                143,
                78,
                36,
                137,
                241,
                187,
                61,
                16,
                41,
                20,
                142,
                13,
                131,
                11,
                90,
                19,
                153,
                218,
                255,
                16,
                132,
                4,
                142,
                123,
                216,
                219,
                233,
                248,
                89
              ]
            }
          }
        },
        {
          "name": "token_program",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associated_token_program",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "system_program",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "remove_approved_program",
      "discriminator": [
        195,
        219,
        141,
        65,
        179,
        7,
        187,
        80
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "agent_authorization"
          ]
        },
        {
          "name": "agent_authorization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "agent_authorization.agent",
                "account": "AgentAuthorization"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "program",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "remove_approved_recipient",
      "discriminator": [
        86,
        160,
        106,
        91,
        108,
        243,
        249,
        93
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "agent_authorization"
          ]
        },
        {
          "name": "agent_authorization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "agent_authorization.agent",
                "account": "AgentAuthorization"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "recipient",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "renounce_agent",
      "discriminator": [
        255,
        38,
        215,
        113,
        222,
        114,
        49,
        10
      ],
      "accounts": [
        {
          "name": "agent",
          "signer": true,
          "relations": [
            "agent_authorization"
          ]
        },
        {
          "name": "agent_authorization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "agent_authorization.execution_account",
                "account": "AgentAuthorization"
              },
              {
                "kind": "account",
                "path": "agent"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "request_transfer",
      "discriminator": [
        212,
        219,
        87,
        213,
        196,
        139,
        61,
        44
      ],
      "accounts": [
        {
          "name": "agent",
          "signer": true,
          "relations": [
            "agent_authorization"
          ]
        },
        {
          "name": "payer",
          "docs": [
            "Pays the request's rent (refunded when it is approved or denied)."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "agent_authorization",
            "execution_policy",
            "vault"
          ]
        },
        {
          "name": "agent_authorization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "agent"
              }
            ]
          },
          "relations": [
            "execution_policy"
          ]
        },
        {
          "name": "execution_policy",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  108,
                  105,
                  99,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "agent_authorization"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "vault",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "mint",
          "relations": [
            "execution_policy",
            "vault"
          ]
        },
        {
          "name": "vault_token_account"
        },
        {
          "name": "destination"
        },
        {
          "name": "execution_request",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  101,
                  113,
                  117,
                  101,
                  115,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "agent_authorization"
              },
              {
                "kind": "account",
                "path": "agent_authorization.next_nonce",
                "account": "AgentAuthorization"
              }
            ]
          }
        },
        {
          "name": "token_program",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "system_program",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "nonce",
          "type": "u64"
        },
        {
          "name": "request_id",
          "type": {
            "array": [
              "u8",
              16
            ]
          }
        },
        {
          "name": "purpose",
          "type": {
            "array": [
              "u8",
              64
            ]
          }
        },
        {
          "name": "intent_hash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "ttl_seconds",
          "type": "u32"
        }
      ]
    },
    {
      "name": "revoke_agent",
      "discriminator": [
        227,
        60,
        209,
        125,
        240,
        117,
        163,
        73
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "agent_authorization"
          ]
        },
        {
          "name": "agent_authorization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "agent_authorization.agent",
                "account": "AgentAuthorization"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "suspend_execution_account",
      "discriminator": [
        115,
        125,
        76,
        241,
        130,
        175,
        187,
        140
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true
        },
        {
          "name": "execution_account",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "update_agent",
      "discriminator": [
        85,
        2,
        178,
        9,
        119,
        139,
        102,
        164
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "agent_authorization"
          ]
        },
        {
          "name": "agent_authorization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "agent_authorization.agent",
                "account": "AgentAuthorization"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "allowed_ops",
          "type": "u16"
        },
        {
          "name": "expires_at",
          "type": {
            "option": "i64"
          }
        }
      ]
    },
    {
      "name": "update_execution_account",
      "discriminator": [
        242,
        14,
        160,
        133,
        26,
        177,
        238,
        134
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "guardian",
          "type": {
            "option": "pubkey"
          }
        }
      ]
    },
    {
      "name": "update_spending_limit",
      "discriminator": [
        52,
        197,
        101,
        229,
        64,
        88,
        84,
        131
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "agent_authorization",
            "execution_policy"
          ]
        },
        {
          "name": "agent_authorization",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  103,
                  101,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "agent_authorization.agent",
                "account": "AgentAuthorization"
              }
            ]
          },
          "relations": [
            "execution_policy"
          ]
        },
        {
          "name": "execution_policy",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  108,
                  105,
                  99,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "agent_authorization"
              },
              {
                "kind": "account",
                "path": "execution_policy.mint",
                "account": "ExecutionPolicy"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "max_per_tx",
          "type": "u64"
        },
        {
          "name": "daily_limit",
          "type": "u64"
        },
        {
          "name": "approval_limit",
          "type": "u64"
        }
      ]
    },
    {
      "name": "withdraw",
      "discriminator": [
        183,
        18,
        70,
        156,
        148,
        109,
        161,
        34
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "execution_account"
          ]
        },
        {
          "name": "execution_account",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  120,
                  101,
                  99,
                  117,
                  116,
                  105,
                  111,
                  110,
                  95,
                  97,
                  99,
                  99,
                  111,
                  117,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account.creator",
                "account": "ExecutionAccount"
              },
              {
                "kind": "account",
                "path": "execution_account.account_id",
                "account": "ExecutionAccount"
              }
            ]
          },
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "execution_account"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "mint",
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault_token_account",
          "writable": true
        },
        {
          "name": "destination",
          "writable": true
        },
        {
          "name": "token_program",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "AgentAuthorization",
      "discriminator": [
        39,
        68,
        226,
        168,
        22,
        55,
        116,
        187
      ]
    },
    {
      "name": "ExecutionAccount",
      "discriminator": [
        99,
        155,
        10,
        60,
        111,
        133,
        18,
        99
      ]
    },
    {
      "name": "ExecutionPolicy",
      "discriminator": [
        33,
        152,
        158,
        45,
        235,
        223,
        83,
        38
      ]
    },
    {
      "name": "ExecutionRequest",
      "discriminator": [
        88,
        79,
        182,
        197,
        147,
        44,
        123,
        20
      ]
    },
    {
      "name": "TransactionRecord",
      "discriminator": [
        206,
        23,
        5,
        97,
        161,
        157,
        25,
        107
      ]
    },
    {
      "name": "VaultAccount",
      "discriminator": [
        230,
        251,
        241,
        83,
        139,
        202,
        93,
        28
      ]
    }
  ],
  "events": [
    {
      "name": "AccountStatusChanged",
      "discriminator": [
        44,
        30,
        42,
        242,
        228,
        0,
        180,
        158
      ]
    },
    {
      "name": "AgentAuthorized",
      "discriminator": [
        153,
        190,
        9,
        106,
        195,
        225,
        34,
        216
      ]
    },
    {
      "name": "AgentRevocation",
      "discriminator": [
        87,
        217,
        5,
        14,
        91,
        147,
        168,
        233
      ]
    },
    {
      "name": "AgentUpdated",
      "discriminator": [
        210,
        179,
        162,
        250,
        123,
        250,
        210,
        166
      ]
    },
    {
      "name": "AllowlistChanged",
      "discriminator": [
        188,
        211,
        104,
        55,
        41,
        170,
        83,
        47
      ]
    },
    {
      "name": "AssetRegistered",
      "discriminator": [
        252,
        56,
        47,
        89,
        8,
        180,
        249,
        254
      ]
    },
    {
      "name": "CircuitBreakerConfigured",
      "discriminator": [
        44,
        7,
        195,
        20,
        250,
        247,
        150,
        247
      ]
    },
    {
      "name": "CircuitBreakerTripped",
      "discriminator": [
        188,
        9,
        111,
        118,
        136,
        206,
        199,
        65
      ]
    },
    {
      "name": "Deposited",
      "discriminator": [
        111,
        141,
        26,
        45,
        161,
        35,
        100,
        57
      ]
    },
    {
      "name": "ExecutionAccountCreated",
      "discriminator": [
        157,
        35,
        119,
        179,
        123,
        251,
        31,
        6
      ]
    },
    {
      "name": "ExecutionRequestResolved",
      "discriminator": [
        181,
        176,
        171,
        245,
        222,
        157,
        172,
        43
      ]
    },
    {
      "name": "ExecutionRequested",
      "discriminator": [
        52,
        109,
        56,
        47,
        194,
        73,
        112,
        129
      ]
    },
    {
      "name": "GuardianUpdated",
      "discriminator": [
        31,
        95,
        81,
        24,
        90,
        9,
        246,
        32
      ]
    },
    {
      "name": "OwnershipTransferProposed",
      "discriminator": [
        150,
        120,
        242,
        14,
        83,
        116,
        104,
        71
      ]
    },
    {
      "name": "OwnershipTransferred",
      "discriminator": [
        172,
        61,
        205,
        183,
        250,
        50,
        38,
        98
      ]
    },
    {
      "name": "PolicyConfigured",
      "discriminator": [
        94,
        37,
        210,
        212,
        234,
        9,
        18,
        101
      ]
    },
    {
      "name": "TransactionRecordClosed",
      "discriminator": [
        241,
        230,
        230,
        119,
        161,
        229,
        146,
        229
      ]
    },
    {
      "name": "TransferExecuted",
      "discriminator": [
        8,
        128,
        224,
        132,
        112,
        216,
        192,
        35
      ]
    },
    {
      "name": "Withdrawn",
      "discriminator": [
        20,
        89,
        223,
        198,
        194,
        124,
        219,
        13
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "AccountSuspended",
      "msg": "Execution Account is suspended"
    },
    {
      "code": 6001,
      "name": "AccountAlreadyActive",
      "msg": "Execution Account is already active"
    },
    {
      "code": 6002,
      "name": "NotOwner",
      "msg": "Signer is not the Execution Account owner"
    },
    {
      "code": 6003,
      "name": "NotOwnerOrGuardian",
      "msg": "Signer is not the owner or guardian"
    },
    {
      "code": 6004,
      "name": "NotPendingOwner",
      "msg": "Signer is not the pending owner"
    },
    {
      "code": 6005,
      "name": "AgentRevoked",
      "msg": "Agent authorization has been revoked"
    },
    {
      "code": 6006,
      "name": "AgentExpired",
      "msg": "Agent authorization has expired"
    },
    {
      "code": 6007,
      "name": "OperationNotPermitted",
      "msg": "Operation is not permitted for this agent"
    },
    {
      "code": 6008,
      "name": "ProgramNotApproved",
      "msg": "Target program is not approved for this agent"
    },
    {
      "code": 6009,
      "name": "RecipientNotApproved",
      "msg": "Recipient is not approved for this agent"
    },
    {
      "code": 6010,
      "name": "InvalidNonce",
      "msg": "Nonce does not match the agent's next nonce"
    },
    {
      "code": 6011,
      "name": "ZeroAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6012,
      "name": "ExceedsPerTransactionLimit",
      "msg": "Amount exceeds the per-transaction limit"
    },
    {
      "code": 6013,
      "name": "ExceedsDailyLimit",
      "msg": "Amount exceeds the remaining daily limit"
    },
    {
      "code": 6014,
      "name": "InvalidLimits",
      "msg": "Spending limits are invalid (zero, or max_per_tx > daily_limit)"
    },
    {
      "code": 6015,
      "name": "InsufficientVaultBalance",
      "msg": "Vault balance is insufficient"
    },
    {
      "code": 6016,
      "name": "AssetDisabled",
      "msg": "Asset is not enabled for this Execution Account"
    },
    {
      "code": 6017,
      "name": "DecimalsMismatch",
      "msg": "Mint decimals do not match the policy"
    },
    {
      "code": 6018,
      "name": "InvalidDestination",
      "msg": "Destination token account is not allowed"
    },
    {
      "code": 6019,
      "name": "InvalidAgent",
      "msg": "Invalid agent key"
    },
    {
      "code": 6020,
      "name": "InvalidOperations",
      "msg": "Invalid operations mask"
    },
    {
      "code": 6021,
      "name": "InvalidExpiration",
      "msg": "Expiration must be in the future"
    },
    {
      "code": 6022,
      "name": "AlreadyApproved",
      "msg": "Address is already in the allowlist"
    },
    {
      "code": 6023,
      "name": "AllowlistFull",
      "msg": "Allowlist is full"
    },
    {
      "code": 6024,
      "name": "NotInAllowlist",
      "msg": "Address is not in the allowlist"
    },
    {
      "code": 6025,
      "name": "UnsupportedProgram",
      "msg": "Program is not a supported adapter target"
    },
    {
      "code": 6026,
      "name": "InvalidGuardian",
      "msg": "Invalid guardian key"
    },
    {
      "code": 6027,
      "name": "InvalidOwner",
      "msg": "Invalid owner key"
    },
    {
      "code": 6028,
      "name": "ArithmeticOverflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6029,
      "name": "EscalationDisabled",
      "msg": "Approval escalation is not enabled for this policy"
    },
    {
      "code": 6030,
      "name": "ExceedsApprovalLimit",
      "msg": "Amount exceeds the approval limit"
    },
    {
      "code": 6031,
      "name": "RequestExpired",
      "msg": "Execution request has expired"
    },
    {
      "code": 6032,
      "name": "InvalidRequestTtl",
      "msg": "Request TTL must be between 60 seconds and 7 days"
    },
    {
      "code": 6033,
      "name": "MissingPurpose",
      "msg": "A payment purpose is required"
    },
    {
      "code": 6034,
      "name": "RequestMismatch",
      "msg": "Accounts do not match the execution request"
    }
  ],
  "types": [
    {
      "name": "AccountStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "Active"
          },
          {
            "name": "Suspended"
          }
        ]
      }
    },
    {
      "name": "AccountStatusChanged",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "suspended",
            "type": "bool"
          },
          {
            "name": "by",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "AgentAuthorization",
      "docs": [
        "What one agent key may do on one Execution Account.",
        "",
        "Seeds: `[\"agent\", execution_account, agent]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "version",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "label",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "AgentStatus"
              }
            }
          },
          {
            "name": "allowed_ops",
            "docs": [
              "Bitmask of `relay_policies::ops`."
            ],
            "type": "u16"
          },
          {
            "name": "approved_programs",
            "docs": [
              "Programs this agent may cause RELAY to CPI into."
            ],
            "type": {
              "vec": "pubkey"
            }
          },
          {
            "name": "approved_recipients",
            "docs": [
              "Wallet owners whose token accounts may receive funds."
            ],
            "type": {
              "vec": "pubkey"
            }
          },
          {
            "name": "expires_at",
            "type": {
              "option": "i64"
            }
          },
          {
            "name": "next_nonce",
            "docs": [
              "Replay protection: every execution must carry exactly this value."
            ],
            "type": "u64"
          },
          {
            "name": "last_executed_at",
            "type": "i64"
          },
          {
            "name": "created_at",
            "type": "i64"
          },
          {
            "name": "reserved",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "AgentAuthorized",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "allowed_ops",
            "type": "u16"
          },
          {
            "name": "expires_at",
            "type": {
              "option": "i64"
            }
          }
        ]
      }
    },
    {
      "name": "AgentRevocation",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "by",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "AgentStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "Active"
          },
          {
            "name": "Revoked"
          }
        ]
      }
    },
    {
      "name": "AgentUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "allowed_ops",
            "type": "u16"
          },
          {
            "name": "expires_at",
            "type": {
              "option": "i64"
            }
          }
        ]
      }
    },
    {
      "name": "AllowlistChanged",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "list",
            "docs": [
              "0 = recipient, 1 = program"
            ],
            "type": "u8"
          },
          {
            "name": "address",
            "type": "pubkey"
          },
          {
            "name": "added",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "AssetRegistered",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "token_account",
            "type": "pubkey"
          },
          {
            "name": "decimals",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "CircuitBreakerConfigured",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "limit",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "CircuitBreakerTripped",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "attempted_amount",
            "type": "u64"
          },
          {
            "name": "spent_in_window",
            "type": "u64"
          },
          {
            "name": "limit",
            "type": "u64"
          },
          {
            "name": "record",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "Deposited",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "depositor",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "ExecutionAccount",
      "docs": [
        "The root primitive. Its PDA is the SPL token authority for all of its vault token accounts.",
        "",
        "Seeds: `[\"execution_account\", creator, account_id.to_le_bytes()]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "version",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "creator",
            "docs": [
              "PDA seed. Immutable, so the address survives owner rotation."
            ],
            "type": "pubkey"
          },
          {
            "name": "account_id",
            "docs": [
              "PDA seed. Lets one creator hold many accounts."
            ],
            "type": "u64"
          },
          {
            "name": "owner",
            "docs": [
              "Current ultimate authority."
            ],
            "type": "pubkey"
          },
          {
            "name": "pending_owner",
            "type": {
              "option": "pubkey"
            }
          },
          {
            "name": "guardian",
            "docs": [
              "Emergency key: may suspend the account and revoke agents. Nothing else."
            ],
            "type": {
              "option": "pubkey"
            }
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "AccountStatus"
              }
            }
          },
          {
            "name": "agent_count",
            "type": "u16"
          },
          {
            "name": "created_at",
            "type": "i64"
          },
          {
            "name": "updated_at",
            "type": "i64"
          },
          {
            "name": "reserved",
            "type": {
              "array": [
                "u8",
                64
              ]
            }
          }
        ]
      }
    },
    {
      "name": "ExecutionAccountCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "account_id",
            "type": "u64"
          },
          {
            "name": "guardian",
            "type": {
              "option": "pubkey"
            }
          }
        ]
      }
    },
    {
      "name": "ExecutionPolicy",
      "docs": [
        "Spending limits for one agent and one mint, in that mint's base units.",
        "",
        "Seeds: `[\"policy\", agent_authorization, mint]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "version",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "agent_authorization",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "decimals",
            "type": "u8"
          },
          {
            "name": "max_per_tx",
            "type": "u64"
          },
          {
            "name": "daily_limit",
            "type": "u64"
          },
          {
            "name": "approval_limit",
            "docs": [
              "Escalation: amounts up to this can be REQUESTED by the agent and executed only after",
              "owner approval. `0` = disabled; otherwise must be > `max_per_tx`."
            ],
            "type": "u64"
          },
          {
            "name": "window_start",
            "type": "i64"
          },
          {
            "name": "spent_in_window",
            "type": "u64"
          },
          {
            "name": "lifetime_spent",
            "type": "u128"
          },
          {
            "name": "tx_count",
            "type": "u64"
          },
          {
            "name": "reserved",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "ExecutionRequest",
      "docs": [
        "An agent's request to move more than it may move alone. Executes only on owner approval.",
        "",
        "Seeds: `[\"request\", agent_authorization, nonce.to_le_bytes()]`. Creating a request",
        "consumes the agent's nonce, so requests and executions share one replay-protection sequence."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "version",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "agent_authorization",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "request_id",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "destination",
            "type": "pubkey"
          },
          {
            "name": "recipient_owner",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "purpose",
            "type": {
              "array": [
                "u8",
                64
              ]
            }
          },
          {
            "name": "intent_hash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "created_at",
            "type": "i64"
          },
          {
            "name": "expires_at",
            "type": "i64"
          },
          {
            "name": "rent_payer",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "ExecutionRequestResolved",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "request",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "approved",
            "type": "bool"
          },
          {
            "name": "by",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "ExecutionRequested",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "request",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "request_id",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "destination",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "purpose",
            "type": {
              "array": [
                "u8",
                64
              ]
            }
          },
          {
            "name": "expires_at",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "GuardianUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "guardian",
            "type": {
              "option": "pubkey"
            }
          }
        ]
      }
    },
    {
      "name": "OwnershipTransferProposed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "pending_owner",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "OwnershipTransferred",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "previous_owner",
            "type": "pubkey"
          },
          {
            "name": "new_owner",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "PolicyConfigured",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "max_per_tx",
            "type": "u64"
          },
          {
            "name": "daily_limit",
            "type": "u64"
          },
          {
            "name": "approval_limit",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "TransactionRecord",
      "docs": [
        "One successful agent execution.",
        "",
        "Seeds: `[\"record\", agent_authorization, nonce.to_le_bytes()]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "version",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "agent_authorization",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "request_id",
            "docs": [
              "Client idempotency key (e.g. a UUID), for off-chain correlation."
            ],
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "target_program",
            "type": "pubkey"
          },
          {
            "name": "operation",
            "type": "u8"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "destination",
            "type": "pubkey"
          },
          {
            "name": "recipient_owner",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "slot",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          },
          {
            "name": "rent_payer",
            "type": "pubkey"
          },
          {
            "name": "outcome",
            "docs": [
              "`OUTCOME_*` constant: executed, blocked by circuit breaker, or approved by owner."
            ],
            "type": "u8"
          },
          {
            "name": "purpose",
            "docs": [
              "Human-readable reason supplied by the agent (UTF-8, zero-padded), e.g. \"invoice #1042\"."
            ],
            "type": {
              "array": [
                "u8",
                64
              ]
            }
          },
          {
            "name": "intent_hash",
            "docs": [
              "Optional hash committing to the agent's off-chain reasoning/prompt (all zeros = none)."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "TransactionRecordClosed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "record",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "TransferExecuted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "request_id",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "destination",
            "type": "pubkey"
          },
          {
            "name": "recipient_owner",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "spent_in_window",
            "type": "u64"
          },
          {
            "name": "record",
            "type": "pubkey"
          },
          {
            "name": "purpose",
            "type": {
              "array": [
                "u8",
                64
              ]
            }
          },
          {
            "name": "intent_hash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "VaultAccount",
      "docs": [
        "Registers a mint as supported for one Execution Account and keeps accounting.",
        "Tokens live in the ATA of (ExecutionAccount PDA, mint). The token account's `amount`",
        "is the authoritative balance; the counters here are an audit trail.",
        "",
        "Seeds: `[\"vault\", execution_account, mint]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "version",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "token_account",
            "type": "pubkey"
          },
          {
            "name": "decimals",
            "type": "u8"
          },
          {
            "name": "enabled",
            "type": "bool"
          },
          {
            "name": "total_deposited",
            "type": "u128"
          },
          {
            "name": "total_withdrawn",
            "type": "u128"
          },
          {
            "name": "total_executed",
            "type": "u128"
          },
          {
            "name": "total_shares",
            "docs": [
              "Reserved for share-based accounting; always 0 in v1."
            ],
            "type": "u128"
          },
          {
            "name": "breaker_limit",
            "docs": [
              "Circuit breaker: max total spent by ALL agents per window in this mint.",
              "When an execution would exceed it, the account is suspended instead. `0` = disabled."
            ],
            "type": "u64"
          },
          {
            "name": "breaker_window_start",
            "type": "i64"
          },
          {
            "name": "breaker_spent",
            "type": "u64"
          },
          {
            "name": "reserved",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "Withdrawn",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "execution_account",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "destination",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    }
  ]
} as unknown as RelayCore;
