# Names

The one name of each concept on branch `next`, by layer: the semantic layer's and PostgreSQL's. This page is the
normative table (architecture section 1.4); `test/unit/dev/retired-names.test.ts` reads it, so a retired term in its
first column is refused everywhere else in the tree. Each cell of the first column lists retired terms separated by
`;`, a qualifier in parentheses, and a code spelling in backticks.

## The rule

Bjorn, 13 Dec (relayed by main), verbatim: "'Borrow checker' is a fake stupid word. We should rename it to whatever is
maximally aligned with what a Postgres engineer or a contributor would actually be familiar with"; then: "let's not
swing too far in the other direction for the rename. I do prefer academic-style relational-algebra- or type-theoretic
names for things when possible. There's a clean split: the academic names for containment relations, because that's
what the actual Grizzle semantics are, but for lower-level stuff and comments inside the compiler, we should be using
the Postgres language." And: "Another hard cutover: naming is one of the most important things in computer science."

**The rule (normative; a hard cutover).** Every concept has exactly one name per layer, the one in the table below. No
synonyms, no aliases, no transitional spellings, and no retired grizzle term anywhere on `next`: code, `Desc`,
generated output, docs, tests, comments, error and refusal names, commit messages excepted. A concept that lives in both
layers has two names, each confined to its layer. A new concept gets its name here first, in the same change that
introduces it.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
### PostgreSQL schemas

The top layer names the installation and its migration directory. Its bases keep their own PostgreSQL
schemas. A layer with a committed history stays a separate root. Read across roots through a publication
and a pinned import. For example, the `qti` root owns `migrations/qti` and may include `qti_documents`.

An authored schema keeps its declared name. Every generated schema starts with `__grizzle__`.
For `qti`, internals live in `__grizzle__qti`. The reader, publication and import surfaces, when present,
live in `__grizzle__qti__read`, `__grizzle__qti__published` and `__grizzle__qti__imports`. The database
shares `__grizzle__shared__extensions`. Even a root called `extensions` has distinct internals.
The reader surface belongs to the cluster role `qti__reader_owner`. The longest schema suffix leaves
41 ASCII bytes for a root. The compiler refuses overlong names without truncating or hashing them.

During a V1 import, a layer name identifies what moves and its PostgreSQL schema identifies where it
lives. Even a layer with no tables reserves its physical schema. Choose fresh names before copying.

### Semantic and PostgreSQL terminology

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
- **(A) The semantic layer** (the TypeScript and Idris APIs, `Desc`, the type spine of section 3, the logical IR's
  operators, schema refusals, the docs' concepts): relational-algebra, Datalog and type-theory names. Sources:
  Abiteboul, Hull and Vianu, *Foundations of Databases* (1995; "AHV"), Codd (1970), the Datalog EDB/IDB split (AHV
  ch. 12), Casanova, Fagin and Papadimitriou (1984), Green, Karvounarakis and Tannen (2007) on K-relations, Budiu et
  al., DBSP (VLDB 2023), Rizvi et al. (SIGMOD 2004) on authorization views, Vandevoort et al. (PVLDB 2021) on
  robustness, Pierce, *Types and Programming Languages* (2002).
- **(B) The lower level** (generated SQL and DDL, the runtime, deploy, the physical IR and `PlanNode`, compiler
  internals and their comments, runtime errors): PostgreSQL's vocabulary, as its documentation and source use it.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
| Old grizzle term (retired) | (A) Semantic name | (B) PostgreSQL name | Source of the (A) name |
|---|---|---|---|
| relation (`g.relation`) | **base relation** (extensional) | table | AHV ch. 3, 12 (EDB) |
| derived (`g.derived`, live or stored) | **derived relation** (intensional); its storage decision **`Elided \| Computed \| Stored`** | view (computed) / table maintained by the write function (stored) | AHV ch. 12 (IDB) |
| upkeep; fold; accumulated; counted family; drawn | **delta rule** (incremental maintenance) of a derived relation; **aggregate** with its carrier (group or monoid) | maintenance statements inside the write function | Budiu et al., DBSP 2023; Gupta and Mumick 1995 |
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
A first cell of `—` retires nothing: the term Next names the concept by in code is its live name (the lead's ruling of 15 Dec: step, roster, scope, law, stage, place, level, fold, served, door, unit, tree and the like are Next's vocabulary, not retired).

| Old grizzle term (retired) | (A) Semantic name | (B) PostgreSQL name | Source of the (A) name |
|---|---|---|---|
| — | **base relation** (extensional) | table | AHV ch. 3, 12 (EDB) |
| — | **derived relation** (intensional); its storage decision **`Elided \| Computed \| Stored`** | view (computed) / table maintained by the write function (stored) | AHV ch. 12 (IDB) |
| upkeep | **delta rule** (incremental maintenance) of a derived relation; **aggregate** with its carrier (group or monoid) | maintenance statements inside the write function | Budiu et al., DBSP 2023; Gupta and Mumick 1995 |
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
| support count (`__cnt`) | **multiplicity** (a Z-set weight) | `__cnt` column | Green et al. 2007; DBSP |
| closed relation | **insert-only relation** (write mode `InsertOnly`) | insert-only table | AHV ch. 15 (monotone updates) |
| open relation (`mutable`) | **mutable relation** (write mode `Mutable`) | updatable table | — (plain) |
| `closed.relation` | **constant relation** (ground facts) | constant table compiled to arrays | AHV ch. 12 |
| key | **key** (a functional dependency onto the whole heading) | primary key / UNIQUE constraint | Codd 1970; AHV ch. 8 |
| containment (`g.contained`) | **inclusion dependency** | foreign key, or a set-wise check in the write function | Casanova, Fagin, Papadimitriou 1984; AHV ch. 9 |
| containment over ranges | **temporal inclusion dependency** | PERIOD foreign key | Snodgrass, temporal databases |
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
| mirrors | **mutual inclusion dependency** | two foreign keys | AHV ch. 9 |
| check | **tuple constraint** | CHECK constraint | AHV ch. 8 |
| empty (a rule over a query that must hold) | **denial constraint** (an emptiness constraint: its violation query is empty) | set-wise check statement in the write function | AHV ch. 12; Datalog integrity constraints |
| law | **integrity constraint** | constraint | AHV ch. 8-10 |
| judge | — (not a concept) | **constraint check** (the write function's set-wise statement; no trigger) | — |
| provable checks emit nothing | **implied constraint** (the implication problem) | no check emitted | AHV ch. 8-9 |
| witness | **counterexample** (a violating tuple) | violating row | — (plain) |
| transitions (`entered`, `exited`, `step`) | **transition constraint** over **deltas** (Δ⁺, Δ⁻) | `RETURNING OLD, NEW` captures | Widom and Ceri 1996 |
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
| — | **mutual inclusion dependency** | two foreign keys | AHV ch. 9 |
| check | **tuple constraint** | CHECK constraint | AHV ch. 8 |
| empty (a rule over a query that must hold) | **denial constraint** (an emptiness constraint: its violation query is empty) | set-wise check statement in the write function | AHV ch. 12; Datalog integrity constraints |
| — | **integrity constraint** | constraint | AHV ch. 8-10 |
| — | — (not a concept) | **constraint check** (the write function's set-wise statement; no trigger) | — |
| provable checks emit nothing | **implied constraint** (the implication problem) | no check emitted | AHV ch. 8-9 |
| — | **counterexample** (a violating tuple) | violating row | — (plain) |
| — | **transition constraint** over **deltas** (Δ⁺, Δ⁻) | `RETURNING OLD, NEW` captures | Widom and Ceri 1996 |
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
| rule; match; where; find | **Datalog rule**; **atom**; **selection** (σ); **projection** (π) | SELECT; FROM item; WHERE; select list | AHV ch. 4, 12 |
| join (by a shared variable); `not`; exists | **natural join** (⋈); **antijoin** (▷, stratified negation); **semijoin** (⋉) | Hash Join / Nested Loop / Merge Join; `NOT EXISTS`; `EXISTS` | AHV ch. 4-5, 15 |
| `.recursive` | **recursive rule** (least fixpoint, μ) | `WITH RECURSIVE` | AHV ch. 12-13 |
| keyed aggregate | **aggregation** (γ) | `GROUP BY` | AHV ch. 5 |
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
| attachment; delivery (`array \| one`) | **nested relation**; **cardinality** `Many \| One` | LATERAL subquery aggregated into an array | Thomas and Fischer 1986 (NF²) |
| records | **materialized nested result** | tables per nesting path | NF² literature |
| domain | **refinement type** `{ x : base \| φ }` | domain (`CREATE DOMAIN`) | Freeman and Pfenning 1991; Pierce 2002 |
| variant | **sum type** | tag column with per-arm CHECKs | Pierce 2002 |
| roster | **enumerated type** (ordered or unordered) | closed-id column over a constant table | Pierce 2002 |
| generated field | **computed attribute** | generated column | AHV ch. 3 |
| ordered family; tree | **sequence** (caller-given positions, dense); **hierarchy** | position column; parent column | — (plain) |
| instant | **transaction-time timestamp** | commit timestamp | Snodgrass |
| place | **position** | position column | — (plain) |
| race | **first-writer-wins key** | `INSERT ... ON CONFLICT` | — (plain) |
| series | **dense sequence** | gapless counter | — (plain) |
| unit | **lock group** (the rows under one key prefix, taken as one) | lock group, its **lock key** an advisory lock id | Gray et al. 1976 (lock granularity) |
| borrow; borrows; `&mut`; `&` | — (the semantic guarantee is robustness, below) | **advisory lock** / **lock set** / exclusive / shared (`pg_advisory_xact_lock`, `..._shared`) | PostgreSQL docs §13.3.5 |
| borrow checker | **robustness proof against READ COMMITTED** (`RobustRC`: no dangerous cycle in the summary graph) | **lock plan** and its **lock order** (`LockOrder`) | Vandevoort et al. PVLDB 2021; Fekete et al. 2005 |
| role; scope; contexts; writable entries | **policy** (an authorization view per relation and operation) over **claims** | group role, login role, claim parameters | Rizvi et al. SIGMOD 2004 |
| step (a den flow's) | **task** (a den flow's piece of work, its input and output typed) | its tuples in the flow's relations | — (plain; workflow systems' word) |
| scope (a den flow's) | **task group** (it starts tasks and is finished when all its children are) | its tuples in the flow's relations | — (plain; workflow systems' word) |
| `topLevel` (a claims source) | **payload** (a verified token's whole payload) | the JWT payload | RFC 7519 |
| login | — | **login role** | PostgreSQL docs §21.1 |
| ChangeSet; strata | **update program**; **strata** | write function; statement order | AHV ch. 15, 22 |
| fragment; level | **schema module**; **schema layer** | schema library; a PostgreSQL schema | Pierce 2002 (modules) |
| Desc | **schema description** (`SemanticDesc`) | the snapshot | — |
| evidence | **proof term** | — (compiler-internal type) | Pierce 2002 |
| flight | — | **transaction** (one pipelined transaction per call) | PostgreSQL docs; libpq pipeline mode |
| served; served member | **program** | prepared statement; generated module | PostgreSQL `PREPARE` |
| door | — | **endpoint** | — |
| stage | — | **staging table** | ETL usage |
| twin | — | **reference** / **candidate** database | differential testing |
| credit | — | **per-document row tally** | — (no canonical term) |
| carrier (wire) | — | **wire type** | PostgreSQL `typsend`/`typreceive` |
| crossing | — | **format migration** | — |
| ledger | — | **migration history table** | Flyway |
| seal (session) | — (deleted) | — | — |
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
| — | **nested relation**; **cardinality** `Many \| One` | LATERAL subquery aggregated into an array | Thomas and Fischer 1986 (NF²) |
| — | **materialized nested result** | tables per nesting path | NF² literature |
| domain | **refinement type** `{ x : base \| φ }` | domain (`CREATE DOMAIN`) | Freeman and Pfenning 1991; Pierce 2002 |
| — | **sum type** | tag column with per-arm CHECKs | Pierce 2002 |
| — | **enumerated type** (ordered or unordered) | closed-id column over a constant table | Pierce 2002 |
| generated field | **computed attribute** | generated column | AHV ch. 3 |
| ordered family | **sequence** (caller-given positions, dense); **hierarchy** | position column; parent column | — (plain) |
| — | **transaction-time timestamp** | commit timestamp | Snodgrass |
| — | **position** | position column | — (plain) |
| — | **first-writer-wins key** | `INSERT ... ON CONFLICT` | — (plain) |
| — | **dense sequence** | gapless counter | — (plain) |
| — | **lock group** (the rows under one key prefix, taken as one) | lock group, its **lock key** an advisory lock id | Gray et al. 1976 (lock granularity) |
| borrow; borrows; `&mut`; `&` | — (the semantic guarantee is robustness, below) | **advisory lock** / **lock set** / exclusive / shared (`pg_advisory_xact_lock`, `..._shared`) | PostgreSQL docs §13.3.5 |
| borrow checker | **robustness proof against READ COMMITTED** (`RobustRC`: no dangerous cycle in the summary graph) | **lock plan** and its **lock order** (`LockOrder`) | Vandevoort et al. PVLDB 2021; Fekete et al. 2005 |
| role; contexts; writable entries | **policy** (an authorization view per relation and operation) over **claims** | group role, login role, claim parameters | Rizvi et al. SIGMOD 2004 |
| — | **task** (a den flow's piece of work, its input and output typed) | its tuples in the flow's relations | — (plain; workflow systems' word) |
| — | **task group** (it starts tasks and is finished when all its children are) | its tuples in the flow's relations | — (plain; workflow systems' word) |
| `topLevel` (a claims source) | **payload** (a verified token's whole payload) | the JWT payload | RFC 7519 |
| login | — | **login role** | PostgreSQL docs §21.1 |
| ChangeSet; strata | **update program**; **strata** | write function; statement order | AHV ch. 15, 22 |
| — | **schema module**; **schema layer** | schema library; a PostgreSQL schema | Pierce 2002 (modules) |
| Desc | **schema description** (`SemanticDesc`) | the snapshot | — |
| — | **proof term** | — (compiler-internal type) | Pierce 2002 |
| — | — | **transaction** (one pipelined transaction per call) | PostgreSQL docs; libpq pipeline mode |
| — | **program** | prepared statement; generated module | PostgreSQL `PREPARE` |
| — | — | **endpoint** | — |
| — | — | **staging table** | ETL usage |
| twin | — | **reference** / **candidate** database | differential testing |
| credit | — | **per-document row tally** | — (no canonical term) |
| carrier (wire) | — | **wire type** | PostgreSQL `typsend`/`typreceive` |
| — | — | **format migration** | — |
| — | — | **migration history table** | Flyway |
| — | — (deleted) | — | — |
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
| plan law | — | **plan assertion** | — |
| advice-absent; `planAdvice` | — | **plan advice `Off` / `On`** (detected) | pg_plan_advice |

The logical IR names its operators by the algebra (σ, π, ⋈, ⋉, ▷, γ, μ); the physical IR and `PlanNode` by PostgreSQL's
plan nodes (Index Scan, Index Only Scan, Hash Join, Nested Loop, Memoize). Schema refusals are semantic
(`InclusionDependencyUnindexed`, `KeyTooWide`, `NotRobust`); runtime errors are PostgreSQL's (`LockOrderCycle` at
compile, `PlanAdviceModeChanged`, SQLSTATE-mapped `CallError`s).
