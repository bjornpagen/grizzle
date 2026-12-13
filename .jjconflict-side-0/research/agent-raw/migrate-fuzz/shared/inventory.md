# Inventory of grizzle's migration test coverage

Every test/pg/migrate/*.test.ts file (48) is a toolchain property with at least one kill. Kinds: G = explore with
steering/aims, X = exhaust over a finite box, SM = explore over a commands machine. Data = rows stored before the
migration. Steps = generate+migrate steps chained.

| file | claim | kind | edits | data | steps | oracle |
|---|---|---|---|---|---|---|
| admission | hand edits of drafted files: same-state edits admitted, state-changing ones refused at drift, a raising statement stops at itself | G | hand file edits | no | 1–2 | admission spec; ledger target |
| adoption | migration identity can end a backend of a role it created | X | login/role install | no | 1 | PG activity; drift |
| attnums | draft refuses ADD COLUMN past 1600 attnums where PG refuses (54011) | X | add/drop many columns | no | 2 | PG verdict |
| backfill-cost | tree backfill touches rows linearly | X | add tree family + data step | yes | 1 | linear-growth law |
| backfill-shared | two families over one member table give one UPDATE per row | G | add 2 counted families | yes | 1 | drafted shape; counts |
| backfill | backfill of counted/ordered families, folds, trees; owner re-key with regroup data step (5 properties) | G | family/fold/copy add, key change, --drop M.at, data step | yes | 1–2 | reference fold; PG commits/refuses naming law |
| catalog-names | objects named like pg_catalog types migrate under any search path; re-migrate applies nothing | X | install | no | 1 + re-apply | PG; drift; idempotence |
| catalog-reads | drift-check catalog reads reach exactly the schema (3 properties) | X | stray objects | n/a | n/a | spec; EXPLAIN counts |
| composite-locks | lock model counts what PG holds for composite columns and rewrites | X | add column, rewrite | no | 1 | pg_locks |
| concurrent | 2–3 installations migrate into one database at once | X | first install | no | 1 each | PG; fresh catalog |
| custom-guard | hand data steps on immutable relations: guard bracket | X | custom data step, roster shrink, level drop | yes | 1–2 | spec |
| cutover | identity cutover deltas over a populated world, facts written before each migrate | SM 2–14 | re-key uuid→compound / uuid→text with references, ordered→counted, family dropped, generated columns, data-step field, oversized key refused | yes, writes between steps | ≤14 | world model: rows, fresh catalog, ≤1 rewrite per table, regenerate drafts nothing |
| data-step-recheck | data step re-checks closed-relation rules and refills stored relations | X | data steps | yes | 1 | spec |
| declared-step-cost | --writes data step over a referenced column costs linearly | X | data step | yes | 1 | linear law |
| decoder-again | live source removed and re-added keeps replication right | X | login served/unserved | no | 2 | PG catalog; drift |
| deferral | FK deferral-only change is ALTER CONSTRAINT in place | X | FK deferral | yes | 2 | spec + fresh catalog |
| drift-proofs | drift proofs replay only unproven objects; hand edits caught | G+X | shop v1..v3; hand edits | no | 1–3 | spec; PG |
| drop-datums | drops of TOASTed catalog rows counted in lock model | X | drops | no | 1 | pg_locks |
| drops | column steps on kept tables accepted in order | G | drop/widen/convert/generated fields, drop CHECK/FK | yes | 1 | PG acceptance + catalog |
| family-renames | a family rename changes no byte; changed filler redrawn; stored index is data | G | renames, roster rename, filler change, regroup data step | yes | 3 | OID/relfilenode/attnum/xmin unchanged; drift |
| fixtures | worked examples walked over levels | G | levels, extensions, logins/roles, --drop @login | no | 2–4 | 3-way catalog agreement; drift; re-apply runs nothing; Db.open |
| flights | each migrate step is one protocol round trip | X | shop 1–3, split folder | no | 1–3 | flight model |
| forced-row-security | migration sessions run with row security off | X | law add | yes | 1 | PG refusal |
| foreign-key-types | FK comparability model agrees with PG (42804) | G | FK + retype | n/a | 1 | PG vs model |
| functions | declared functions fates, grants, drift on plants | G | function edits | no | 2 + plant | PG SHA-256; catalog; drift |
| generated-fill-memory | backfill with 49 generated columns keeps flat memory | X | count then fold | yes | 3 | memory |
| histories | rename histories against an identity model | SM 1–5 | relation rename/swap/chain/back, field rename (+retype), drop+add, login rename (+roles), role entries, context, login/role exchange refused | yes, before step 1 only | 1–5 | identity model; fresh catalog; login OIDs; rows carried |
| keys | primary key moved over stored rows | G | key changes | yes | 3 | key over rows; fresh catalog |
| ledger | ledger as a state machine over three fixed folders | SM | apply-as-of-k, injected failing statement, edits, busy, identity | some | variable | ledger model; ledger and catalog unchanged after refusal |
| literals | constants survive line-normalizing tools | G | install | no | 1 | PG; drift |
| lock-demand | stated lock counts bound PG's peak per file | G+X | A→B→C paths | yes | 2 | pg_locks |
| lock-table | 53200 as LockTableExhausted, nothing committed | G+X | injected refusal at k-th statement | no | 1–2 | ledger and relations unchanged |
| lowering | rule flips between FK and triggers | G | law form, constant change, rename | yes | 3 | law over rows; fresh catalog |
| param-domains | parameter pattern domains come and go | X | field/domain | no | 2 | PG; fresh catalog |
| paths | A→B→C generated paths (random successors and adversarial rename intents) | G | rename, swap, chain, retype, keys over retyped fields, roster rename/remove, namespace hops, field add/remove, key change, mutable, containment add/remove, relation add/remove | yes (A's facts) | 2 + direct A→C | catalog = fresh; carry model rows; A→C commutation |
| recorded-drift | recorded-snapshot drift catches function/constant plants | X | plants | no | 1 | PG SHA-256 |
| redefined-checks / reexpressed-checks | CHECK over a redrawn column dropped before backfill / SET EXPRESSION | G | fold or generated change | yes | 2–3 | second implementation |
| redraft | partial folder resumed under a regeneration | G | regeneration variants | some | chain + partial + resume | ledger spec; catalog |
| renames | declared renames keep OID/attnum/codes | G | relation/field rename, drop, handle rename/remove | yes | 2 | identity; OIDs; served read |
| rewrites | each table rewritten at most once | G | generated columns, int→bigint, add/drop, CHECK, UNIQUE+FK | yes | 2 | table_rewrite events + catalog |
| role-drop | dropping a role ends exactly sessions holding temp objects | X | role drop | sessions | 2 | PG activity |
| runner-advice | file transactions run under recorded plan advice | X | data step | yes | 1 | plans |
| sealed | seal/unseal a unit between migrations | X | seal toggle | yes | 2 | spec |
| session-domains | domain change blocked by another client's temp table refused 2BP01 | X | domain change | yes | 2 | PG |
| stored-locks | lock model for stored tables | X | statements | yes | 1 | pg_locks |
| variant-arms | variant arms grow without rewrite; removed handle validated | G | arms, handles | yes | 2 | reference; 23514 |
| worlds | worlds across migrations keep OIDs and grants | G | query/policy, context domain, login rename, roster grow, int→bigint | no | 2–3 | OIDs; drift; Db.open; grants |

Elsewhere: test/pg/cli/workflow (SM over the CLI loop: generate, review, check, migrate stopping at a failing custom
data step then resuming after the fix, drift on a stray table, tampering); test/pg/cli/drift (drawn hand changes to
world objects); test/pg/closed/migrations (SM roster history, removal refused 23514 fixed by a custom data step);
test/schedules/migrate/validate (two direct writers race a FK validation under every order of five moves: the only
concurrent-writers-during-migrate test); test/schedules/migrate/uninstall (every interleaving of uninstall and
migrate); test/unit/deploy/* (draft-level programs: attnums, rosters, renames, swaps, continuity, ledger, resume-order,
backfill, grants, ...); test/unit/cli/project (SM edit→generate→review→check without a database).

Duplicated helpers across fixtures: refusedFolder (keys, lowering), reviewed placeholder filler (drops, rewrites),
linear/scales/smallest/costAt (backfill-cost, declared-step-cost, generated-fill-memory), statement-target helpers
(composite-locks, stored-locks, drop-datums), migratedOver/inserted/storedOf (redefined-checks, reexpressed-checks,
backfill*), the walk skeleton (keys, lowering, deferral, concurrent), rename situations/aims (renames,
family-renames), observe = readLedger + catalog (ledger, redraft), rowsSql/tableOf/declaredOf (drops, rewrites,
cutover), firstOf/secondOf (drops, role-drop, session-domains, functions, recorded-drift); per-file caseGen,
aims, versionOf, schemaOf.

Gaps: no walk mixes add/drop/rename/retype/key/law/level/role edits over data; histories writes facts only before
step 1; several retypes never chained; key changes never inside a long walk; level changes never carry data;
interruption is only an injected failing statement, never a caller-requested cancellation of migrate; writers during
migrate only in one small box; draft-level refusals never followed by a fix; idempotent re-migrate never after a long
walk with data; atomic failure never across arbitrary edit kinds.
