# Verdicts: c-config-db
Status: none (Neon v2 exhausted, length, no answer) | Cost: $0.00

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1 | Holds | connection/config.ts parseNetwork refuses a directTls transport without a nonempty PEM bundle, a servername, an `open` or a credential, and a host that is a path; the bundle becomes a SecureContext made under tls-policy.ts (TLS 1.3, X25519MLKEM768, two suites) holding only its certificates. wire/session.ts gives pg an explicit `ssl` object (so PGSSLMODE/PGSSLROOTCERT never apply) with rejectUnauthorized, checkServerIdentity pinned to servername, sslnegotiation `direct` with ALPN, and re-checks protocol, group, suite and ALPN after the handshake (policyChecked); a failure refuses, nothing negotiates down. unixSocket and webSocket carry `ssl: false` by kind (no network to protect; the WebSocket's TLS is its runtime's, its URL must be `wss:`). No environment value reaches TLS. |
| 2 | Holds | Secrets are functions (RoleSecret) read once off the typed block, never plain data; the password is Redacted until handed to pg's password callback; pg hides `password` on its parameters; a bearer token goes only into the SASL exchange after verified TLS. Refusals quote no secret (SettingFault names the setting and rule; BearerRefused carries the server's status; StartupRefused the server's ErrorResponse; DriverRefused pg's message, which carries no password). A WebSocket URL with user or password is refused. |
| 3 | Holds | A Db's role, claims and advice enter per transaction (batch.ts enterOf: SET LOCAL role, `__enter_claims` under the session's seal secret, a tag over the transaction's start), so they end with the transaction; the secret is the pool's per session. The one way they outlive a flight is a session released with its transaction open (c-batch#own-1, w-adapter-apply#own-2), where the next lease's fence fails under that role before any of its statements runs. |

## Findings

None.
