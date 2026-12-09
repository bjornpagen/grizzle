## Roots

Each root is a single grizzle cause; the letters are the ones used in the tables. They are ordered by how many
metis items they would delete.

- **A. An installation's principals are only half grizzle's.** grizzle creates roles but leaves to the operator how
  they sign in (passwords, `rds_iam`, `CONNECT`, the REPLICATION decoder login), what an existing role does (42710),
  the extension schema its own init assumes (`vector_ext`), and per-principal logins. Items: installation.ts:326,
  :356, :206; migrated.ts:104-137; fresh-install.sh; form-kit bootstrap; ROLE_PREFIX_BYTES twice; BP-MCP D42.
  Unified fix: migrate owns the whole principal lifecycle (create-or-adopt, credential mode password or IAM, database
  grants, uninstall of roles left behind by a dropped database), behind a programmatic `migrate`/`drift` Effect API in
  place of the bin (installation.ts:156).
- **B. What grizzle needs from the cluster is restated by hand in every cluster maker.** pg_plan_advice preload and
  `SET ON PARAMETER`, the lock table (1024, 1280, or derived), the builtin locale, SERIALIZABLE's one predicate-lock
  list per server. Fix: grizzle states the cluster contract as data (and `migrationLocks` as the one lock source) and
  checks it at sign-in, so clusters.ts, fresh-install.sh and form-kit read one spec; the lock demand comes from one
  migration per transaction, or a bound that is proved.
- **C. Generated artifacts are committed but not proved.** `check` is offline, so installing from empty is proved by
  a script outside the gate. Drafts need a person to resolve them (GENERATE-FILL), rebases regenerate, a format bump
  means purge and reinstall, and uninstall needs the old checkout. Fix: `grizzle check` (or a `grizzle prove`)
  installs the committed migrations into a throwaway database and drifts, so fresh-install.sh is deleted; and the
  installation records what uninstall needs.
- **D. No named types for a served program's rows and terms.** Hand-written `FinishedRow`, `StandingRow`, `Written`,
  seven-parameter `g.Term<…unknown…>`, `Iterable<unknown>`, `ReadonlyArray<unknown>` relations, a caller-stated L in
  `servedLogin<…>`. Fix: export `RowOf<member>`, `OutcomeOf<member>`, `TermOf<domain>`, `AnyRelation`, with L
  inferred from the config.
- **E. grizzle values are branded by module instance and loaded through dynamic imports.** Two grizzles refuse each
  other's schema (level-source.ts, den's nested vendor/grizzle, QTI-PIE-PKGREF), the config needs `() => import()`
  (a lint exception), and an uncommitted level tree is loaded as `unknown` JSON through a throwing constructor. Fix:
  structural (digest) identity for schema values, and a `servedLogin` that returns a `Result` and is typed by its
  file.
- **F. grizzle domains and Effect Schema are two type systems.** metis re-decodes row values into
  `@metis/vocabulary` brands with `orDie`, converts numbers via `toString`, and converts `said` on the host because the
  builder has no row map. Fix: a domain carries (or is derived from) its Effect Schema, so a row's field is already
  the brand, and a query gets a row map.
- **G. Ordered families start at 0 and can't append from a query.** This is behind the ±1 codec, the global-lock
  `g.series` with a predecessor law, the hand-written PLACE_MAX check and APPENDQUERY. Fix: a declared origin for a
  family, and append-from-query under a drawn key (query entries' drawn fields at 9c469bda2 and e608b693f may already
  be it; confirm).
- **H. Refusals are not typed per law or per program.** Standing is read back to explain a refusal, CallError is
  `orDie`d everywhere, and `verify` cannot say "unavailable". Fix: a write's error channel is the union of its laws'
  named refusals (4b2208512 removed `RelationLaws.named` without replacing it), and `Verify` gets an unavailable arm.
- **I. The HTTP handler has no mount and serves no document.** metis rewrites paths and serves `GET /ops` itself.
  Fix: a `base` in `HttpConfig`, and the login's OpenAPI served behind the same verify.
- **J. A role belongs to exactly one login, and program names are flat per login.** This is behind the speech login
  that holds every role, ops making den requests through another login, the separate media_aliases login, role-name
  clashes across logins (STANDARDS) and COMPILER's per-role builders. Fix: namespaced programs, and a role shareable
  across logins.
- **K. Numbers the caller must give and grizzle could derive.** `heartbeatMs`, the pool's `max`, and the decoder login
  that every reading login must carry. Fix: grizzle derives (or proves needless) each one.
- **L. Binding parameters to queries** (ISEE-PNP's three posted gaps): a bound value still served as required, a stack
  overflow with a same-named scalar, and a scalar-to-query bind that type-checks and fails at load. Unconfirmed at
  64da76fa.
- **M. Generated code doesn't follow the house's Effect rules** (`Data.TaggedError` in the CLI runtime, PIPE).
- **N. Writer identity and time can't both flow through a query entry** (InstantRefused, members written whole,
  editor-only Conflicts, gapless naturals in place of instants).
- **O. The direct-SQL surface is thinner than the Db's**: no claims encoder, roster codes that depend on install
  history, no null parameter, manual stand-ups.
- **P. Laws cannot count or relate across sealed units**, so the blueprint compiler and the standards load re-check
  them in TypeScript (COUNT-OF-MATCH, Series sums, the conservative founding borrow).
- **Q. Import and served-file cost** (67-69 MB of served files, compiling the whole tower), which is why budgets are
  held loose; dc640690 is partial.
- **R. One base per level** (G-8), which makes the tower a single chain.

Already fixed at 64da76fa, so its workarounds can go at the repin: every item in COMMON.md's pin list, scoped-role
reads (69e4d879), init step order (9b4582a9), frozen claims queries (cae50afa), the claims seal (008683e0), rules
over the base's closed and derived relations (0f8ce528, 4d6513f69), the lazy rowEvaluator (dc640690), the empty-IN
borrow (f00d87fe), and entry-filter equality and owner-whole through an entry (024d3b6e, 0dbfb958).
