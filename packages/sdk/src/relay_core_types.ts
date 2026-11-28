/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/relay_core.json`.
 */
export type RelayCore = {
  "address": "9yhzRYBeUKddHtsPbuCcSB9p76Syiz4H743t81Pw9215",
  "metadata": {
    "name": "relayCore",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "RELAY Core: programmable Execution Accounts with on-chain agent permissions",
    "repository": "https://github.com/amoomustakim-hue/relay"
  },
  "instructions": [
    {
      "name": "acceptOwner",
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
          "name": "newOwner",
          "signer": true
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "addApprovedProgram",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "agentAuthorization"
          ]
        },
        {
          "name": "agentAuthorization",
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "agentAuthorization.agent",
                "account": "agentAuthorization"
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
      "name": "addApprovedRecipient",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "agentAuthorization"
          ]
        },
        {
          "name": "agentAuthorization",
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "agentAuthorization.agent",
                "account": "agentAuthorization"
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
      "name": "approveRequest",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "agentAuthorization",
            "executionPolicy",
            "vault",
            "executionRequest"
          ]
        },
        {
          "name": "agentAuthorization",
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "agentAuthorization.agent",
                "account": "agentAuthorization"
              }
            ]
          },
          "relations": [
            "executionPolicy",
            "executionRequest"
          ]
        },
        {
          "name": "executionPolicy",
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
                "path": "agentAuthorization"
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
                "path": "executionAccount"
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
            "executionPolicy",
            "vault",
            "executionRequest"
          ]
        },
        {
          "name": "vaultTokenAccount",
          "writable": true
        },
        {
          "name": "destination",
          "writable": true
        },
        {
          "name": "executionRequest",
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
                "path": "agentAuthorization"
              },
              {
                "kind": "account",
                "path": "executionRequest.nonce",
                "account": "executionRequest"
              }
            ]
          }
        },
        {
          "name": "transactionRecord",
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
                "path": "agentAuthorization"
              },
              {
                "kind": "account",
                "path": "executionRequest.nonce",
                "account": "executionRequest"
              }
            ]
          }
        },
        {
          "name": "rentPayer",
          "writable": true,
          "relations": [
            "executionRequest"
          ]
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "authorizeAgent",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          }
        },
        {
          "name": "agentAuthorization",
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
                "path": "executionAccount"
              },
              {
                "kind": "arg",
                "path": "agent"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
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
          "name": "allowedOps",
          "type": "u16"
        },
        {
          "name": "expiresAt",
          "type": {
            "option": "i64"
          }
        }
      ]
    },
    {
      "name": "closeTransactionRecord",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "transactionRecord"
          ]
        },
        {
          "name": "transactionRecord",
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
                "path": "transactionRecord.agentAuthorization",
                "account": "transactionRecord"
              },
              {
                "kind": "account",
                "path": "transactionRecord.nonce",
                "account": "transactionRecord"
              }
            ]
          }
        },
        {
          "name": "rentPayer",
          "writable": true,
          "relations": [
            "transactionRecord"
          ]
        }
      ],
      "args": []
    },
    {
      "name": "configureCircuitBreaker",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "vault.mint",
                "account": "vaultAccount"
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
      "name": "configurePolicy",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "agentAuthorization",
            "vault"
          ]
        },
        {
          "name": "agentAuthorization",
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "agentAuthorization.agent",
                "account": "agentAuthorization"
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
                "path": "executionAccount"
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
          "name": "executionPolicy",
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
                "path": "agentAuthorization"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "maxPerTx",
          "type": "u64"
        },
        {
          "name": "dailyLimit",
          "type": "u64"
        },
        {
          "name": "approvalLimit",
          "type": "u64"
        }
      ]
    },
    {
      "name": "denyRequest",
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
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "executionRequest"
          ]
        },
        {
          "name": "executionRequest",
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
                "path": "executionRequest.agentAuthorization",
                "account": "executionRequest"
              },
              {
                "kind": "account",
                "path": "executionRequest.nonce",
                "account": "executionRequest"
              }
            ]
          }
        },
        {
          "name": "rentPayer",
          "writable": true,
          "relations": [
            "executionRequest"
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
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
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
                "path": "executionAccount"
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
          "name": "vaultTokenAccount",
          "writable": true
        },
        {
          "name": "depositorTokenAccount",
          "writable": true
        },
        {
          "name": "tokenProgram",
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
      "name": "executeTransfer",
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
            "agentAuthorization"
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
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "agentAuthorization",
            "executionPolicy",
            "vault"
          ]
        },
        {
          "name": "agentAuthorization",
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "agent"
              }
            ]
          },
          "relations": [
            "executionPolicy"
          ]
        },
        {
          "name": "executionPolicy",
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
                "path": "agentAuthorization"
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
                "path": "executionAccount"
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
            "executionPolicy",
            "vault"
          ]
        },
        {
          "name": "vaultTokenAccount",
          "writable": true
        },
        {
          "name": "destination",
          "writable": true
        },
        {
          "name": "transactionRecord",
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
                "path": "agentAuthorization"
              },
              {
                "kind": "account",
                "path": "agentAuthorization.nextNonce",
                "account": "agentAuthorization"
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "docs": [
            "Fixed target program. `Program<Token>` rejects any substitute."
          ],
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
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
          "name": "requestId",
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
          "name": "intentHash",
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
      "name": "initializeExecutionAccount",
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
          "name": "executionAccount",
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
                "path": "accountId"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "accountId",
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
      "name": "proposeOwner",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "newOwner",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "reactivateExecutionAccount",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "registerAsset",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "mint"
              }
            ]
          }
        },
        {
          "name": "vaultTokenAccount",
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "tokenProgram"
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
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "associatedTokenProgram",
          "address": "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "removeApprovedProgram",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "agentAuthorization"
          ]
        },
        {
          "name": "agentAuthorization",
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "agentAuthorization.agent",
                "account": "agentAuthorization"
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
      "name": "removeApprovedRecipient",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "agentAuthorization"
          ]
        },
        {
          "name": "agentAuthorization",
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "agentAuthorization.agent",
                "account": "agentAuthorization"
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
      "name": "renounceAgent",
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
            "agentAuthorization"
          ]
        },
        {
          "name": "agentAuthorization",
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
                "path": "agentAuthorization.executionAccount",
                "account": "agentAuthorization"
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
      "name": "requestTransfer",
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
            "agentAuthorization"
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
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "agentAuthorization",
            "executionPolicy",
            "vault"
          ]
        },
        {
          "name": "agentAuthorization",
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "agent"
              }
            ]
          },
          "relations": [
            "executionPolicy"
          ]
        },
        {
          "name": "executionPolicy",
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
                "path": "agentAuthorization"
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
                "path": "executionAccount"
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
            "executionPolicy",
            "vault"
          ]
        },
        {
          "name": "vaultTokenAccount"
        },
        {
          "name": "destination"
        },
        {
          "name": "executionRequest",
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
                "path": "agentAuthorization"
              },
              {
                "kind": "account",
                "path": "agentAuthorization.nextNonce",
                "account": "agentAuthorization"
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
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
          "name": "requestId",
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
          "name": "intentHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "ttlSeconds",
          "type": "u32"
        }
      ]
    },
    {
      "name": "revokeAgent",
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
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "agentAuthorization"
          ]
        },
        {
          "name": "agentAuthorization",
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "agentAuthorization.agent",
                "account": "agentAuthorization"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "suspendExecutionAccount",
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
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "updateAgent",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "agentAuthorization"
          ]
        },
        {
          "name": "agentAuthorization",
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "agentAuthorization.agent",
                "account": "agentAuthorization"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "allowedOps",
          "type": "u16"
        },
        {
          "name": "expiresAt",
          "type": {
            "option": "i64"
          }
        }
      ]
    },
    {
      "name": "updateExecutionAccount",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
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
      "name": "updateSpendingLimit",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
              }
            ]
          },
          "relations": [
            "agentAuthorization",
            "executionPolicy"
          ]
        },
        {
          "name": "agentAuthorization",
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
                "path": "executionAccount"
              },
              {
                "kind": "account",
                "path": "agentAuthorization.agent",
                "account": "agentAuthorization"
              }
            ]
          },
          "relations": [
            "executionPolicy"
          ]
        },
        {
          "name": "executionPolicy",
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
                "path": "agentAuthorization"
              },
              {
                "kind": "account",
                "path": "executionPolicy.mint",
                "account": "executionPolicy"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "maxPerTx",
          "type": "u64"
        },
        {
          "name": "dailyLimit",
          "type": "u64"
        },
        {
          "name": "approvalLimit",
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
            "executionAccount"
          ]
        },
        {
          "name": "executionAccount",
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
                "path": "executionAccount.creator",
                "account": "executionAccount"
              },
              {
                "kind": "account",
                "path": "executionAccount.accountId",
                "account": "executionAccount"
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
                "path": "executionAccount"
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
          "name": "vaultTokenAccount",
          "writable": true
        },
        {
          "name": "destination",
          "writable": true
        },
        {
          "name": "tokenProgram",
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
      "name": "agentAuthorization",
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
      "name": "executionAccount",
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
      "name": "executionPolicy",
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
      "name": "executionRequest",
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
      "name": "transactionRecord",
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
      "name": "vaultAccount",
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
      "name": "accountStatusChanged",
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
      "name": "agentAuthorized",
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
      "name": "agentRevocation",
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
      "name": "agentUpdated",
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
      "name": "allowlistChanged",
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
      "name": "assetRegistered",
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
      "name": "circuitBreakerConfigured",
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
      "name": "circuitBreakerTripped",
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
      "name": "deposited",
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
      "name": "executionAccountCreated",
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
      "name": "executionRequestResolved",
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
      "name": "executionRequested",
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
      "name": "guardianUpdated",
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
      "name": "ownershipTransferProposed",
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
      "name": "ownershipTransferred",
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
      "name": "policyConfigured",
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
      "name": "transactionRecordClosed",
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
      "name": "transferExecuted",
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
      "name": "withdrawn",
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
      "name": "accountSuspended",
      "msg": "Execution Account is suspended"
    },
    {
      "code": 6001,
      "name": "accountAlreadyActive",
      "msg": "Execution Account is already active"
    },
    {
      "code": 6002,
      "name": "notOwner",
      "msg": "Signer is not the Execution Account owner"
    },
    {
      "code": 6003,
      "name": "notOwnerOrGuardian",
      "msg": "Signer is not the owner or guardian"
    },
    {
      "code": 6004,
      "name": "notPendingOwner",
      "msg": "Signer is not the pending owner"
    },
    {
      "code": 6005,
      "name": "agentRevoked",
      "msg": "Agent authorization has been revoked"
    },
    {
      "code": 6006,
      "name": "agentExpired",
      "msg": "Agent authorization has expired"
    },
    {
      "code": 6007,
      "name": "operationNotPermitted",
      "msg": "Operation is not permitted for this agent"
    },
    {
      "code": 6008,
      "name": "programNotApproved",
      "msg": "Target program is not approved for this agent"
    },
    {
      "code": 6009,
      "name": "recipientNotApproved",
      "msg": "Recipient is not approved for this agent"
    },
    {
      "code": 6010,
      "name": "invalidNonce",
      "msg": "Nonce does not match the agent's next nonce"
    },
    {
      "code": 6011,
      "name": "zeroAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6012,
      "name": "exceedsPerTransactionLimit",
      "msg": "Amount exceeds the per-transaction limit"
    },
    {
      "code": 6013,
      "name": "exceedsDailyLimit",
      "msg": "Amount exceeds the remaining daily limit"
    },
    {
      "code": 6014,
      "name": "invalidLimits",
      "msg": "Spending limits are invalid (zero, or max_per_tx > daily_limit)"
    },
    {
      "code": 6015,
      "name": "insufficientVaultBalance",
      "msg": "Vault balance is insufficient"
    },
    {
      "code": 6016,
      "name": "assetDisabled",
      "msg": "Asset is not enabled for this Execution Account"
    },
    {
      "code": 6017,
      "name": "decimalsMismatch",
      "msg": "Mint decimals do not match the policy"
    },
    {
      "code": 6018,
      "name": "invalidDestination",
      "msg": "Destination token account is not allowed"
    },
    {
      "code": 6019,
      "name": "invalidAgent",
      "msg": "Invalid agent key"
    },
    {
      "code": 6020,
      "name": "invalidOperations",
      "msg": "Invalid operations mask"
    },
    {
      "code": 6021,
      "name": "invalidExpiration",
      "msg": "Expiration must be in the future"
    },
    {
      "code": 6022,
      "name": "alreadyApproved",
      "msg": "Address is already in the allowlist"
    },
    {
      "code": 6023,
      "name": "allowlistFull",
      "msg": "Allowlist is full"
    },
    {
      "code": 6024,
      "name": "notInAllowlist",
      "msg": "Address is not in the allowlist"
    },
    {
      "code": 6025,
      "name": "unsupportedProgram",
      "msg": "Program is not a supported adapter target"
    },
    {
      "code": 6026,
      "name": "invalidGuardian",
      "msg": "Invalid guardian key"
    },
    {
      "code": 6027,
      "name": "invalidOwner",
      "msg": "Invalid owner key"
    },
    {
      "code": 6028,
      "name": "arithmeticOverflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6029,
      "name": "escalationDisabled",
      "msg": "Approval escalation is not enabled for this policy"
    },
    {
      "code": 6030,
      "name": "exceedsApprovalLimit",
      "msg": "Amount exceeds the approval limit"
    },
    {
      "code": 6031,
      "name": "requestExpired",
      "msg": "Execution request has expired"
    },
    {
      "code": 6032,
      "name": "invalidRequestTtl",
      "msg": "Request TTL must be between 60 seconds and 7 days"
    },
    {
      "code": 6033,
      "name": "missingPurpose",
      "msg": "A payment purpose is required"
    },
    {
      "code": 6034,
      "name": "requestMismatch",
      "msg": "Accounts do not match the execution request"
    }
  ],
  "types": [
    {
      "name": "accountStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "active"
          },
          {
            "name": "suspended"
          }
        ]
      }
    },
    {
      "name": "accountStatusChanged",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
      "name": "agentAuthorization",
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
            "name": "executionAccount",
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
                "name": "agentStatus"
              }
            }
          },
          {
            "name": "allowedOps",
            "docs": [
              "Bitmask of `relay_policies::ops`."
            ],
            "type": "u16"
          },
          {
            "name": "approvedPrograms",
            "docs": [
              "Programs this agent may cause RELAY to CPI into."
            ],
            "type": {
              "vec": "pubkey"
            }
          },
          {
            "name": "approvedRecipients",
            "docs": [
              "Wallet owners whose token accounts may receive funds."
            ],
            "type": {
              "vec": "pubkey"
            }
          },
          {
            "name": "expiresAt",
            "type": {
              "option": "i64"
            }
          },
          {
            "name": "nextNonce",
            "docs": [
              "Replay protection: every execution must carry exactly this value."
            ],
            "type": "u64"
          },
          {
            "name": "lastExecutedAt",
            "type": "i64"
          },
          {
            "name": "createdAt",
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
      "name": "agentAuthorized",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "allowedOps",
            "type": "u16"
          },
          {
            "name": "expiresAt",
            "type": {
              "option": "i64"
            }
          }
        ]
      }
    },
    {
      "name": "agentRevocation",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
      "name": "agentStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "active"
          },
          {
            "name": "revoked"
          }
        ]
      }
    },
    {
      "name": "agentUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
            "type": "pubkey"
          },
          {
            "name": "agent",
            "type": "pubkey"
          },
          {
            "name": "allowedOps",
            "type": "u16"
          },
          {
            "name": "expiresAt",
            "type": {
              "option": "i64"
            }
          }
        ]
      }
    },
    {
      "name": "allowlistChanged",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
      "name": "assetRegistered",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
            "name": "tokenAccount",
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
      "name": "circuitBreakerConfigured",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
      "name": "circuitBreakerTripped",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
            "name": "attemptedAmount",
            "type": "u64"
          },
          {
            "name": "spentInWindow",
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
      "name": "deposited",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
      "name": "executionAccount",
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
            "name": "accountId",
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
            "name": "pendingOwner",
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
                "name": "accountStatus"
              }
            }
          },
          {
            "name": "agentCount",
            "type": "u16"
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "updatedAt",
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
      "name": "executionAccountCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "accountId",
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
      "name": "executionPolicy",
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
            "name": "executionAccount",
            "type": "pubkey"
          },
          {
            "name": "agentAuthorization",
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
            "name": "maxPerTx",
            "type": "u64"
          },
          {
            "name": "dailyLimit",
            "type": "u64"
          },
          {
            "name": "approvalLimit",
            "docs": [
              "Escalation: amounts up to this can be REQUESTED by the agent and executed only after",
              "owner approval. `0` = disabled; otherwise must be > `max_per_tx`."
            ],
            "type": "u64"
          },
          {
            "name": "windowStart",
            "type": "i64"
          },
          {
            "name": "spentInWindow",
            "type": "u64"
          },
          {
            "name": "lifetimeSpent",
            "type": "u128"
          },
          {
            "name": "txCount",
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
      "name": "executionRequest",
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
            "name": "executionAccount",
            "type": "pubkey"
          },
          {
            "name": "agentAuthorization",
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
            "name": "requestId",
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
            "name": "recipientOwner",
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
            "name": "intentHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "expiresAt",
            "type": "i64"
          },
          {
            "name": "rentPayer",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "executionRequestResolved",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
      "name": "executionRequested",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
            "name": "requestId",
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
            "name": "expiresAt",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "guardianUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
      "name": "ownershipTransferProposed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "pendingOwner",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "ownershipTransferred",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
            "type": "pubkey"
          },
          {
            "name": "previousOwner",
            "type": "pubkey"
          },
          {
            "name": "newOwner",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "policyConfigured",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
            "name": "maxPerTx",
            "type": "u64"
          },
          {
            "name": "dailyLimit",
            "type": "u64"
          },
          {
            "name": "approvalLimit",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "transactionRecord",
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
            "name": "executionAccount",
            "type": "pubkey"
          },
          {
            "name": "agentAuthorization",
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
            "name": "requestId",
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
            "name": "targetProgram",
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
            "name": "recipientOwner",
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
            "name": "rentPayer",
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
            "name": "intentHash",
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
      "name": "transactionRecordClosed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
      "name": "transferExecuted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
            "name": "requestId",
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
            "name": "recipientOwner",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "spentInWindow",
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
            "name": "intentHash",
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
      "name": "vaultAccount",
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
            "name": "executionAccount",
            "type": "pubkey"
          },
          {
            "name": "mint",
            "type": "pubkey"
          },
          {
            "name": "tokenAccount",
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
            "name": "totalDeposited",
            "type": "u128"
          },
          {
            "name": "totalWithdrawn",
            "type": "u128"
          },
          {
            "name": "totalExecuted",
            "type": "u128"
          },
          {
            "name": "totalShares",
            "docs": [
              "Reserved for share-based accounting; always 0 in v1."
            ],
            "type": "u128"
          },
          {
            "name": "breakerLimit",
            "docs": [
              "Circuit breaker: max total spent by ALL agents per window in this mint.",
              "When an execution would exceed it, the account is suspended instead. `0` = disabled."
            ],
            "type": "u64"
          },
          {
            "name": "breakerWindowStart",
            "type": "i64"
          },
          {
            "name": "breakerSpent",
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
      "name": "withdrawn",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "executionAccount",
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
};
