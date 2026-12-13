# Agents working on grizzle

The code is the single source of truth: grizzle keeps no documentation but README.md. Name every concept by its one
name per layer, the semantic layer's or PostgreSQL's: the retired terms of test/unit/dev/retired-names.table.ts stand
nowhere in the tree (test/unit/dev/retired-names.test.ts). The settled decisions below are closed questions: do not
propose, prototype or reintroduce a settled decision's rejected design.

## Settled decisions (do not reopen)

- **No silent hashing: keys at PostgreSQL's natural limits, explicit SHA-256 digests, never md5 (2026-11-20,
  2026-11-21).** grizzle holds every key, UNIQUE constraint, inclusion dependency's target and lookup column as itself:
  it never installs a column over a digest of its own and never rewrites a statement to compare digests. A key whose
  widest entry, in any order of its columns, could pass PostgreSQL's B-tree limit (2,704 bytes), or that holds a text
  of no byte bound, is refused at compile (`KeyTooWide`), naming the relation, the key, the field and the fix. A schema
  sizes its keys from its data:
  - **Key texts are bounded at PostgreSQL's natural limits.** A key's text takes the byte bound its key's B-tree entry
    leaves it, checked against the longest value the real data holds, so almost every table keys by its texts as
    themselves.
  - **Only a field whose real data does not fit spills to an explicit digest**: a computed attribute the author
    declares beside it, SHA-256's raw 32 bytes, which the key holds like any other field. grizzle states the digest's
    equality wherever a read states the text's, so the read seeks by the digest and rechecks the text, and a derived
    relation or a query whose projection copies the text carries the declared digest beside it, by lineage, wherever
    its reader equates the text: the column is the relation's own, never one grizzle computes. The digest's cost stands
    in the schema, where its author chose it.
  - **A lookup over a wide column.** A lookup leaves a bounded column that cannot fit out of its index, a filter beside
    it; one that binds a text of no byte bound by equality seeks by the digest its relation declares, or is refused at
    compile (`KeyTooWide`) unless its other equalities bind a key.
  - **Never md5.** Every digest grizzle and its tests compute is SHA-256. md5 stands only where an outside system
    defines the digest (an integration's own, such as Timeback's), never in grizzle.

  Bjorn, verbatim, 2026-11-20:

  > "yes, if no one requires automatic hashing, and if it's spooky action, hard revert it, get grizzle green, and
  > tell all the subagents to repin. huge keys are almost certainly a bug anyways, we should never be getting
  > anywhere near the hash limit for grizzle right? can we please pin and document this so this never gets
  > overturned again"

  Bjorn, verbatim, 2026-11-21:

  > "my problem was never hashes, it was SILENT hashes, TRANSPARENT hashes. zig philosophy, costs should be
  > EXPLICIT, not implicit. hard refactor it everywhere"; "and never md5. lmfao. sha256"; "hard cull all md5 …
  > except when we integrate with timeback or externally"

  On the bounds, Bjorn, verbatim:

  > "so, data driven. postgres natural limits, for any fields that don't fit we spill over to explicit digests."

  Why:
  - **Costs are explicit.** A digest costs a column, a computation on every write and a read that states it. A schema
    that pays them says so; a hidden one changes what every statement over the key costs at a size no one wrote down.
  - **No action at a distance.** A key that crossed an invisible width would move to a hidden column, and every
    statement over it would change shape.
  - **Big keys are a modelling bug.** An identity is a short name, a path or a digest, never a document. A schema that
    needs a long text's identity declares its digest as a field and keys by it, in plain sight.

- **Format migrations carry the data (2026-12-09).** grizzle reads exactly its own format: no command tolerates two
  formats, reads another format's snapshot, manifest or migration history table as its own, or converts one silently,
  and no code cleans up what an older format left in a database. A change to what any of grizzle's files or tables
  holds ships, in the same change, its format migration: one declared, typed migration from the format before it to
  the new one, which carries an installation's rows across, run once by `grizzle migrate` and recorded like any
  migration, so every grizzle after it reads the new format alone. A format migration that cannot carry an installation
  refuses it, naming what to migrate first, and never drops or rewrites data. Each format migration is held by the
  migration fuzzers: an installation at the old format holding data, migrated, has exactly the catalog and rows a fresh
  install at the new format holding the same data has. An installation that holds no valuable
  data (a preview, a local or test database) may instead be uninstalled and regenerated.

  Bjorn, verbatim, 2026-12-09:

  > "today today is the day you have to do the cutover. I take all your recommendations."

  The recommendation he took on formats, verbatim:

  > "After the cutover, may grizzle still change its own file formats? Format changes stay allowed, each shipping
  > with a migration that carries the data."

  Why:
  - **Installations hold data**, so a purge loses rows no one can write again.
  - **One explicit migration, not a tolerance.** A reader that took two formats would carry an old one's cases through
    every command for ever; a format migration reads the old format once, where it is declared and tested.

- **No optional: nothing in grizzle means "maybe a value" (2026-12-09).** No cardinality, type, parameter, field, input
  or output of grizzle states a value that may be absent: a nested relation is `Many` or `One`, never "at most one", and
  a list of at most one is that in disguise. Each absence is one of two things, decided by what it means in the domain:
  a sum type whose arms name the states and each carry their own fields (an attempt is Pending, or Processed carrying
  its record, never "processed: maybe"); or a representation fix, the reader reading the relation that holds the fact.
  A defaulted or omittable parameter or field is the same "maybe" and becomes a required field or a sum type; no field,
  parameter, record member or type alias of a package's source holds an Option, `| undefined` or a `?` mark
  (test/unit/dev/optional-members.test.ts).

  Bjorn, verbatim, 2026-12-09:

  > "optional type is banned from Grizzle. Make sure optional is fully fucking gone. Do you understand
  > me? Fully fucking gone, and never reintroduce optional. This goes against why we removed nullables."; "My
  > problem with optional isn't what it's lowered to; it's the fucking semantics of optional, right? Either use an
  > enum or fix the fucking representation and don't get the fucking bullshit"; "nothing may mean maybe a value".

  Why:
  - **It is a nullable by another name.** grizzle has no nullable columns because a value that may be missing is a row
    that may be missing; an optional put the null back one layer up, in the reader's hands.
  - **The semantics, not the lowering.** What an optional is lowered to (an Option, a null, an array of at most one)
    does not matter: each states "maybe", which names no state of the domain.

- **Text is NFC: refused otherwise, never normalized (2026-11-28).** Every text grizzle stores is well-formed UTF-8 in
  Unicode Normalization Form C, with no NUL and no lone surrogate. A text in any other form is refused at every input
  boundary and checked in the database where it is stored: each stored text column carries the CHECK
  `is_normalized(c, 'NFC')`, but one whose language the compiler proves in NFC, which carries none; a domain's CHECK
  holds no NFC term, since a read casts its parameters to their domain and a read stores nothing. A computed text
  attribute is proved in NFC where its schema compiles, or refused there: NFC is not closed under concatenation, so
  each join of its expression must fall at a normalization boundary (UAX #15 section 9), the text after it opening with
  a stable starter or the text before it closing in one that composes with nothing after it, and its column carries no
  NFC CHECK. Any other text a write computes in no NFC is refused at its field, by the host where it computes the value
  and by the column's CHECK where PostgreSQL does. grizzle never normalizes a text: a caller that holds text in another form normalizes it
  itself, in plain sight, and bytes that must stay exactly as written are a bytea.

  Bjorn, verbatim, 2026-11-28:

  > "all utf8 text strings should be normalized, the rule here is 'what would rob pike do'. if he thinks
  > different, then do that."

  Why:
  - **One canonical form.** Two canonically equivalent texts in two forms would be two keys and two answers to one
    equality; in one form, equality is canonical equivalence.
  - **No hidden transformation.** A boundary that rewrote a caller's text would store a value other than the one
    written, unseen.

- **Branch `next` is grizzle v2, cut from v1 (2026-12-13).** `next` forks from main at 79640e5b. The compiler is Idris
  (`compiler/`); the TypeScript side is the API (`packages/schema`), the runtime (`packages/run`), the HTTP edge
  (`packages/edge`) and the differential oracle (`packages/oracle`), with `packages/text` (UTF-8, NFC's quick check,
  SHA-256 and HMAC) and `packages/pg` (the PostgreSQL 19 pin and the test postmasters). The v1 TypeScript compiler
  (`packages/engine` at the fork), its adapter, CLI, HTTP, MCP and client (`packages/grizzle`), `packages/openapi`,
  `packages/cli-generator`, `bench/` and every test of them are deleted whole, never restored: a lane that needs v1's
  code reads it at main's 79640e5b (`git show 79640e5b:<path>`) and ports it. A v2 write is one call of its installed
  function from the first release, so no client-pipelined write of v1's is kept. Bjorn, verbatim, 13 Dec:

  > "hard-delete the OpenAI one because PSQL fully replaces the CLI. We don't need a CLI anymore."

- **The code is the single source of truth (2026-12-13).** grizzle keeps no documentation but README.md: every rule
  stands in the code it governs (a type, a check, a test, a comment at its site), and no file cites a document grizzle
  does not keep (test/unit/dev/references.test.ts). The deleted docs are in git history. Bjorn, verbatim, 13 Dec:

  > "All doc files except for README need to be destroyed. The code needs to be the single source of truth"
