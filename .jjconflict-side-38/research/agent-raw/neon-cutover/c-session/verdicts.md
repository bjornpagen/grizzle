# Verdicts: c-session
Status: none (Neon v2 exhausted, length, no answer) | Cost: $0.00

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1 | Holds | Every statement is extended protocol with its own Sync inside an explicit BEGIN (simple Query); a refusal aborts the block, the server answers later statements 25P02 and COMMIT answers ROLLBACK. Only a refused BEGIN lets later statements run in implicit transactions: BEGIN is refused in an aborted block (25P02, so they fail too) or for read-write on a standby (they fail as read-only); BeginRefused retires the session. |
| 2 | Breaks | The session's state (SessionState: open/retired/ended) never reads ReadyForQuery's transaction status, so a session whose server holds an open transaction is `open` and reusable: reached lawfully by c-batch#own-1 (interruption between share flights, PROVED refusal, probe shows `idle in transaction` and the next call failing) and by w-adapter-apply#own-2 (defect). The fix lives here (session state from ReadyForQuery `I`) and is stated once, in c-batch#own-1. An aborted transaction cannot outlive a flight (every whole flight ends; endAlone ends a partial one) and a failed pipeline cannot either (each query has its own Sync). |
| 3 | Holds | One pg Query per position, answered once by `end` or `error`; pg pairs by its Sync/ReadyForQuery queue; `send`'s closure keeps each index. pg answers a query twice only where its bind's value mapper throws, which no string or Uint8Array parameter does. |
| 4 | Holds | batch.ts execute retires the session before abandon, and abandon waits for the server's answers, a CancelRequest per answer, until drained, or destroys the connection when a CancelRequest is unreached; a retired session is released closed (pool.ts release). The waits after the last statement (COMMIT's) cancel nothing but end only at the drain. |

## Findings

None of this slice's own: the one defect found (session reused with an open transaction) is c-batch#own-1, with w-adapter-apply#own-2 its defect-path sibling.

Checked and holding, beside the questions: TLS from the first byte under the policy with verify-full against the parsed bundle only (createSecureContext of the bundle, rejectUnauthorized, checkServerIdentity on servername; pg's `servername := host` override is harmless since identity is checked explicitly) and a post-handshake re-check (policyChecked); the startup packet that may precede the re-check carries user, database and options only; passwords only through the configured function, never PGPASSWORD or a password file; the bearer token only after verified TLS, b64token-checked; a CancelRequest over the same verified TLS; `cut` (write failed while the stream stood) decided only before Node destroys the stream (onwriteError calls the callback before errorOrDestroy), so a ConnectionLost there means COMMIT never left the process.
