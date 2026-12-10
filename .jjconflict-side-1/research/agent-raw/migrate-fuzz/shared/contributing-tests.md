## Tests

The suite tests the correctness, lowering and performance of grizzle's own code.

**In scope:**

- the compiler: checking, analysis, lowering and every rewrite;
- the SQL grizzle emits and the catalog objects it installs, including laws, write outcomes, witnesses, transient
  failures, migrations, admission and drift;
- worlds: what each role reads and writes, as Db.open and as a direct SQL writer that has taken it on, its claims,
  and that no error carries a value outside its world;
- the concurrency semantics of that SQL under concurrent READ COMMITTED writers and the unit borrows they take;
- the runtime's handling of PostgreSQL's documented results: SQLSTATE classification, transient failures, decoding,
  sessions, and cancellation a caller requests;
- the runtime's answer to a session that reports a FATAL error, loses its connection or refuses BEGIN, which the
  flight fuzzer (`test/unit/adapter/batch.test.ts`) draws on a scripted session: these are results the protocol
  documents, so how the runtime reports them is in scope, though injecting them into a real server or network is not;
- the public types, both positive inference and negative fixtures;
- performance: the bench gates, compile cost, and the plans grizzle's SQL produces.

**Out of scope**, because they are other systems' responsibility:

- network faults;
- PostgreSQL restarts, crashes or killed backends;
- operator-set server timeouts, resource exhaustion and read-only standbys;
- clock jumps;
- a host process killed or stopped.

Tests that inject such faults are not written.

**Doctrine:**

1. **Every test is significantly valuable.** A test exists only if it catches a class of bugs that nothing else
   catches. Merge or delete near-duplicates. No test at all beats a ceremonial one.
2. **An oracle, then search; never an example.** A test is an example when a person chose its inputs and wrote its
   verdict, and examples are banned (owner, 2026-11-06): a hand list run through `exhaust`, `explore` or `element` is
   one. The test run refuses a case that runs no search (the reporter's `examples`), and `pnpm check` a search whose
   space is a written list of cases (`no-case-list`). What stays:
   - a search against an oracle, over generated inputs;
   - a box exhausted, each axis drawn on its own from its bounds, its values or a roster the source declares, the
     verdict the oracle's;
   - kept cases, the shrunk failures a search left, replayed through its own property;
   - dictionaries of the values the code branches on, never of verdicts;
   - the README and SKILL mirrors, which hold the documentation to checked code.

   A module that runs no search exports no property, so the runner runs nothing of it (see "Every test case is a
   search" above).
3. **Small, tricky inputs from explicit distributions.** Generators draw few rows and short values, valid by
   construction, from a randomly chosen subset of features (swarm testing), with dictionaries of the values the code
   branches on. Plan diversity comes from perturbing the planner and drawing the thresholds a deciding function takes
   as its own parameter, not from large data.
4. **An escaped bug is a bug in the generator.** Fix the generator so it finds the bug and its relatives, then fix the
   code, then keep the shrunk case.
5. **Assert the law, not the trace.** A property fails only when something its law needs broke, never when the
   implementation took another legal path to the same outcome: a brittle red is a missing matcher, so state the
   property with one (`@bjornpagen/testing/matcher`, gMock's vocabulary) instead of spelling out what the code happens
   to do today.
   - **One narrow assertion of what the property claims.** Agreement with the oracle modulo what the specification
     leaves open: the law outcome and its witness, the fields the claim is about (`fieldsAre`), one plan per
     statement. A whole object compared deep, or a list of everything one module did, asserts every unrelated
     behaviour with it.
   - **No exact SQL text, OIDs, relfilenodes, generated names, statement indices or counts, result order, or digests,
     unless that is the property.** A statement is found by the structure that states it (a flight's own record of
     where its parts sit, the AST, `shapeOf`), never by its text or position; a catalog object by its definition (the
     catalog reader's records), never its OID or name; an unordered result by `setOf` or `multisetOf`, never both sides
     sorted; a name through the naming door (`lawIdOf`, `constraintOf`), never spelled. The text is the property for
     migration DDL a person reviews and the printer's own round trip; an OID is for "this object was not rebuilt";
     results leaving the database are ordered by result key, so that order is the law.
   - **An oracle states the outcome set PostgreSQL may legally produce, never one implementation's path.** Where a
     write breaks several laws, PostgreSQL raises whichever it meets first, so the refusal may name any law the write
     breaks (`each(oneOf(broken))` over the laws it names); a plan, a catalog order or a lock order the server
     chooses is one of its choices, not a verdict.
   - **A bound comes from the structure,** never a hand count or a measured number: pages from the B-tree's height and
     direction, round trips from the protocol, a steered budget of one case per situation its generator aims at.
   - **A property reports the failure it saw.** A harness or setup failure (a compile refusal before the interleaving,
     a fixture that did not install) is that failure, never folded into the oracle's verdict.
   - **Facts the test needs are derived, never copied:** rule rosters from the installed catalog or the law model,
     configuration from the program's own modules, so a fixture cannot drift from what it mirrors.
6. **Waits observe facts, never sleep, and no verdict depends on the clock.** A wait, such as the lock-wait barrier
   (`test/support/substrate/barrier.ts`) or the concurrency driver's, observes a fact (a lock wait in pg_locks, a
   backend gone from pg_stat_activity, a message on the wire) with no deadline; a wait that never ends is a hang, which
   the case's hang guard (`caseHang`) reports.

**A synchronous runaway ends its test process.** Node 26 cannot stop synchronous JavaScript inside a thread without
aborting the process. Termination, by a `vm` timeout or by the inspector's `Runtime.terminateExecution`, skips the
`finally` of every async scope it unwinds, and every Effect fiber resume enters one, so Node then finds its async-hook
stack corrupted. So a case is terminable only with its process. A case that yields is its hang guard's to stop, with
CaseHung. A case that holds the main thread past the moment its guard would stop it (its hang limit, or its search's cut
if that comes first) and the watchdog's grace (`watchdogGraceMillis`, vendor/toolchain/packages/testing/src/live.ts) ends its process.
The watchdog prints the case's hang report, with its replay token, on stderr; the toolchain's packages/testing/src/blocking.test.ts
holds it to that. Replay the token to reproduce the case alone.

**The testing library** (`vendor/toolchain/packages/testing`, `@bjornpagen/testing`) holds the generic testing primitives on Effect and
its runner: a choice-stream engine, where every case is a tape of bounded choices that one generator searches at random,
enumerates exhaustively, replays, mutates and shrinks. grizzle's own primitives, which know its engine and PostgreSQL, live in `test/support`. Use one
primitive per job; a suite never grows its own runner, coverage counter, seed parser, PRNG, fixed-seed sample or SQL
text match. A type agreement's requirements are its property's situations, which the runner's witnesses must reach.

| Job | Primitive |
| --- | --- |
| Search: kept cases, floor, steered and rotating streams, shrinking bounded by a count of candidates, one failure report with its replay token and kept-case literal | `@bjornpagen/testing/explore`: `explore` (`drawn`, `sketched`), `exhaust` |
| Generators on the choice stream: bounded whole numbers, elements, weighted and proportional choices, collections that state their bounds, recursion, patterns, Unicode scalars, doubles and their special values | `@bjornpagen/testing/gen`, `pattern`, `values` |
| What the cases reached: required situations and pairs, judged on the label-fixed witnesses; the Good–Turing residual over independent cases | `@bjornpagen/testing/features` |
| A state machine judged by a pure model, its programs shrunk step by step | `@bjornpagen/testing/commands` |
| Schedules: every order under sleep sets, PCT, drawn and scripted, over a driver of the system | `@bjornpagen/testing/interleave` |
| Steering by a suite's notes or by V8 block coverage | `@bjornpagen/testing/sense` |
| Choosing features and options with a floor for every choice; Live, Stale and Wild values at a public boundary | `@bjornpagen/testing/swarm`, `lsw` |
| A wait that observes a fact | `@bjornpagen/testing/fact` |
| N implementations agreeing modulo a declared equivalence (exact, order, a set that fails on a repeated item, a projection) | `@bjornpagen/testing/oracle` |
| A value matched against the property it claims, its mismatch explained: `assertThat` with `eq`, `fieldsAre`, `oneOf`, `setOf`, `multisetOf`, `containsElement`, `each`, `atMost` and the rest | `@bjornpagen/testing/matcher` |
| grizzle's delivered values compared exactly: a Numeric by `equals`, its one form | `test/support/equivalence.ts` |
| Picks over 0..0xffff, a choice's floor among options | `test/support/pick.ts` |
| Identifier and literal dictionaries, admitted by the production validators | `test/support/kernel/dict.ts` |
| Emitted SQL by structure: `shapeOf` | `test/support/kernel/shape.ts` |
| EXPLAIN plans, through the one reader the tests and the benches share: node types, edges, the indexes read | `bench/harness/explain.ts` |
| SQL generated through the typed AST, and the one-hole walker over `sql/transform.ts` | `test/support/kernel/sqlgen.ts` |
| Object names through the naming door (`core/identity.ts`), and law ids and constraint names read from the engine's law model and installation (`lawIdOf`, `constraintOf`, `namesOf`) | `test/support/kernel/naming.ts` |
| The strict readers of PostgreSQL's output texts, which the trusting decoders must agree with | `test/support/kernel/strict.ts` |
| The connection-leak check: a test's roles have no session left when it ends | `test/support/kernel/sanitize.ts` |
| A schema's full world (`fullWorld`), a login's DbLayer (`loginLayer`), test tokens (`tokenOf`, `testVerify`), the oracle's one world of a script-installed schema (`oracleWorld`) | `test/support/worlds.ts` |

- **Features are semantic:** rules fired, shapes chosen, refusal reasons, plan node kinds, state-machine states, and
  pairs of them. Never SQL text, allocated names, costs or parameter values. A suite declares the features its
  population must reach, and fails when its witnesses stop reaching one.
- **Residual risk** is counted over the rotating stream, the only one that samples the generator afresh, and the
  library's reporter prints it, one line per suite.
- **Coverage steering** is part of a requirement: `coverage: required(situations, { cases, sense })`, or
  `noCoverage`, and `requiredInSpace(situations)` for an exhaustion. Every suite that requires situations states its
  steered phase, which runs only while one is unreached, on a stream its label fixes. The generator of a floor or
  steered case sees what is pending and may draw a case aimed at it: `aimed(gen, aims)` for a table of situations and
  the generators that reach them, `steered((steering) => gen, resolve)` otherwise. A property never sees steering, so
  the case an aim drew is the one the search runs, prints, shrinks, keeps and replays. Rotating cases are plain draws
  and a kept case is its sketch: they never meet a requirement, and only the rotating stream's independent cases enter
  the residual-risk estimate, whose Good-Turing assumption needs them; a witness's notes never reach that tally, by its
  type. An exhaustion steers nothing: every case of its box runs. Never raise `runs` to reach coverage: give the
  generator an arm, aim it, or give the steered phase more cases.
- **The connection-leak check runs everywhere:** a role's release waits until its backends are gone from
  pg_stat_activity. A closed session's backend always goes; a session the test never closed holds the release, its
  backends named on stderr, until the hang guard reports the test.
- **Worlds in tests:** every installation states its logins (`installMigrated(S, { label, logins, extensions })`,
  `test/support/install-migrate.ts`), each over the declared schema, and a test opens a role's Db through its login's
  layer. A fixture gets full roles, which hold every relation whole, so its programs over the base run unchanged; a
  fixture that needs more than one role states its own factory over the named schema (`test/support/fixtures/api`).
  `Installed.as`, `role` and `world` take the login or role value, never a spelled name, and a direct SQL writer is a
  session of the login that has taken on its role (`worldSession`, `worldPsql`). A schedule's direct actors take on
  their role through a login of their own, so a grizzle writer's actor is the one backend of its login.
- **The connection budget:** every connection test support opens on the cluster draws one permit of its holder's
  budget for its life, as it opens, by its label (`test/support/substrate/budget.ts`): a runner worker's on its member
  (`test/support/runner.ts` `WorkerBudgets`), a bench's or a Vitest file's in a database of its own
  (`Substrate.isolatedLayer`), each the worker's share of the connections its member admits, read from the server
  (`test/support/substrate/connections.ts` `workerConnections`), so the workers a member serves never hold more than it
  admits, and a child a case spawns, a command line's run and a test's sessions over a Unix socket draw from the
  permits the case grants them. No holder's count is guessed beside another's. Past its width an open is refused at
  once with `ConnectionBudgetExhausted`, which names every holder that held the budget, a defect of the test that
  asked, and nothing ever waits its turn for the cluster: no lease, no lock and no queue stand between a process and
  its connections.

**The oracles:**

- **The differential oracle** (`test/pg/oracle`, `test/support/oracle`): generated schemas, data and queries run
  through three implementations on PostgreSQL, which must agree. They are the conservative lowering, the optimized
  lowering, and the reference evaluator.
- **The write oracle** (`test/pg/write/oracle`, `test/support/oracle/write`): each run draws a schema (pure sets,
  candidate keys, mutable relations, deferred and immediate foreign keys, references into candidate keys, numerics at
  typmods that round onto each other, and texts of two lengths), planner statistics and a perturbation. Its ChangeSets
  draw Stream members, bound parameters (`ChangeSet.bind`) and compiled handles (`db.compile`). Each ChangeSet runs
  through `db.apply` and through the conservative realization of the same program, and both must give the add-wins
  model's outcome, including the host's refusals, which write nothing, and a domain's refusal of a value its field
  does not admit, such as a longer text read into a shorter field. Every artifact is held to its position invariants,
  and no statement updates an immutable relation's rows in place. A TransientFailure is legitimate only where the
  model's collisions allow one, and every flight must begin READ COMMITTED.
- **The NULL search** (`test/pg/null`): every scalar operation over operands that are each NULL or one of two values,
  exhausted (`operators.test.ts`), and drawn expressions in every position a rule or a query reads one: row checks,
  containments, keys, generated fields, folds, filters, aggregates and heads (`positions.test.ts`). The oracle is
  PostgreSQL evaluating each expression written in plain SQL from its meaning alone; grizzle's host evaluator, the
  scalar language's model, and what grizzle stores and returns must agree with it.
- **The comparison rewrites** (`test/pg/closed/null-rewrites.test.ts`): every form the lowering decides a comparison
  by, such as a concatenation's equation by its lengths or `ends_with` by `right`, in a row check, a generated field, a
  containment, a key and a query's filter. The oracle is the comparison's plain meaning restated over the drawn values:
  NULL at a NULL operand, and Kleene's AND, OR and NOT.
- **The history checker** (`test/support/history`): generated concurrent writers, run in an order a PCT schedule
  chooses, so a history is seeded, shrinkable and replayable. It's checked after the fact:
    - every law must hold on the committed state;
    - the state must be one some real-time-respecting serial order reaches;
    - every `invariant-rejected` must name a law the operation really violates there;
    - every abort, and every discarded transient, must have a cause the history explains: an overlapping operation, the
      touched participant of the law.
- **The concurrency driver** (`test/support/schedules/interleave.ts`): the one driver for every concurrent test. Its
  strategies are every order of the sessions' steps, reduced by sleep sets; one PCT order for larger races; and a
  script, which runs a hand schedule (`runner.ts` compiles the schedule DSL into one). Each run records what the
  database did at every decision point. A replay that meets something else, such as another deadlock victim, is a
  branch of its own, judged by the model and never a failure. Before every decision with a blocked step, the driver
  waits on the server until each blocked step's deadlock check is past. Law races are generated per family
  (`test/schedules/laws/races.ts`).
- **The law families** (`test/pg/laws/families`, and the native projection families in `test/pg/laws/projections`):
  each family (the law-family box of selected-source containments, containments into a selected target, mirrors,
  alternatives and range coverage; alternatives over a single and a composite key; a work queue; range coverage, also
  into a target whose fields are named apart and declared in another heading order; timekeeping) draws schemas from
  its whole parameter space and judges writes against a host model of the laws (`test/support/laws/model.ts`),
  including range keys, range coverage and row checks. Every law is native, so a refusal names its law's constraint. The
  same schemas drive concurrent histories, generated races and a direct SQL writer (`direct-*.test.ts`).
- **The families and trees** (`test/pg/fin`, `test/support/families`): the fin lemmas per direction, ordered and
  counted families, folds, the plans and edits grizzle's apply sends, and the tree theorem over an exhaustive box of
