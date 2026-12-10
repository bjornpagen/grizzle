# Verdicts: mig-sign-in

Status: exhausted (Neon v2 and v3 returned no answer; reviewed and verified by NCUT-b03 alone) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | the verifier is computed on the client (scramVerifier), travels only as COPY data into pg_temp.__sign_in (no statement text), is read into a PL/pgSQL variable and EXECUTEd as a nested ALTER ROLE inside a `concealing` block whose error is re-raised with SQLSTATE and SQLERRM alone; pg_stat_statements track=all with track_utility is refused first (SignInTracked); log_statement and log_min_error_statement see only the DO text. The format() over the variable is a simple expression (no executor, no auto_explain); the carrier read's plan holds no value. |
| 2 | Holds | role names go through format %I and literals printed by quoteString, the verifier through %L from a variable; copyField escapes COPY's text-format specials; carrier columns are read alias-qualified, so the variable names never collide with them. |
| 3 | Holds | enterQuery evaluates guard, __enter_claims (as the login, checked against the sealed secret) and set_config('role', $n, true) in target-list order; claims and role are transaction-local; the claims reader recomputes the tag from the backend's secret and the transaction's start, so a copied or SQL-set setting reads as no claims. A session's SQL can RESET ROLE to its login, which the security model states (the login is the boundary). |
| 4 | Holds | one transaction (carrier, COPY, DO) commits or rolls back whole; a login past the identifier limit is refused before anything runs (snapshotLogins roleTooLong); a non-printable-ASCII password is refused at parse by design (SASLprep identity alphabet), not a half-created login. |

## Findings

None: every question holds (above).
