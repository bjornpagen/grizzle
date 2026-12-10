# Verdicts: r-served-adapter
Status: none (v2 exhausted) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | Every Db transaction is framed (wire/batch.ts runFramed): fence, then enter, which calls the snapshot guard and SETs the role held.role.installed (load.ts loadRole installed from the file's role stem in the config's role space) and the claims, both transaction-local, so nothing outlives the flight on a pooled session. Explain and measure run in a rolled-back transaction of the Db's own role (served/explain.ts, measure.ts). No served statement runs outside a frame. |
| 2 | Holds | loadServed refuses a file of another login (ServedLoginRefused) and checks nothing else at load by design; each transaction's prologue calls the snapshot guard with the file's fingerprint, refused as StaleSnapshot at a database another snapshot leads, so codes from file.rosters run only against the installation they came from. |
| 3 | Holds | Refusal data (refusals.ts) is laws, table names and parameter domains of the role's own compile; witnesses read the DETAIL of the caller's own write, and PostgreSQL withholds a failing row's columns the current role cannot SELECT. Explain/measure are Db operations of the role itself, not served over HTTP routes (http/routes.ts serves members only). |

## Findings

No finding: none from Neon (v2 exhausted) and none of my own survived verification.
