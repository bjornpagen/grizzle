# Agents working on grizzle

The code is the single source of truth: grizzle keeps no documentation but README.md and the skill it ships
(packages/grizzle/skills/grizzle/SKILL.md). The settled decisions below are closed questions: do not propose, prototype
or reintroduce a settled decision's rejected design.

## Settled decisions (do not reopen)

- **No silent hashing: keys at PostgreSQL's natural limits, explicit SHA-256 digests, never md5 (2026-11-20,
  2026-11-21).** grizzle holds every key, UNIQUE, family axis, reference target and drafted lookup column as itself: it
  never installs a column over a digest of its own (no SHA-256 image of a key's text or numeric, no `md5` lookup
  expression), and never rewrites a statement to compare digests. A key whose widest entry, in any order of its
  columns, could pass PostgreSQL's B-tree limit (2,704 bytes), or that holds a text of no byte bound, is refused at
  compile as `UnrepresentableKey`, naming the relation, the key, the field and the fix. A drafted lookup leaves a bounded
  column that cannot fit out of its index, a filter beside it; one that binds a text of no byte bound by equality seeks
  by the digest its relation declares, or is refused as `UnrepresentableKey` (`undigestedText`) unless its other
  equalities bind a key; the checker holds the rule (packages/engine's UnrepresentableKey). A schema sizes its keys
  from its data:
  - **Key texts are bounded at PostgreSQL's natural limits.** A key's text takes the byte bound its key's B-tree entry
    leaves it (`str.bytes(keyTextBytes(fields))`), checked against the longest value the real data holds, so almost
    every table keys by its texts as themselves.
  - **Only a field whose real data does not fit spills to an explicit digest**: a field the author declares beside it,
    `generated(sha256, Crypto.sha256(row.text))`, SHA-256's raw 32 bytes, which the key holds like any other field.
    grizzle states the digest's equality wherever a read states the text's (check/checker.ts `#stateDigests`), so the
    read seeks by the digest and rechecks the text, and a query whose head copies the text carries the declared digest
    beside it, by lineage, wherever its reader equates the text (check/carry.ts): the carried column is the relation's
    own digest field, never one grizzle computes. The digest's cost stands in the schema, where its author chose it;
    grizzle never derives one.
  - **Never md5.** Every digest grizzle and its tests compute is SHA-256. md5 stands only where an outside system
    defines the digest (an integration's own, such as Timeback's), never in grizzle.

  Bjorn, verbatim, 2026-11-20: "yes, if no one requires automatic hashing, and if it's spooky action, hard revert it,
  get grizzle green, and tell all the subagents to repin. huge keys are almost certainly a bug anyways, we should never
  be getting anywhere near the hash limit for grizzle right? can we please pin and document this so this never gets
  overturned again". 2026-11-21: "my problem was never hashes, it was SILENT hashes, TRANSPARENT hashes. zig
  philosophy, costs should be EXPLICIT, not implicit. hard refactor it everywhere"; "and never md5. lmfao. sha256";
  "hard cull all md5 … except when we integrate with timeback or externally"; and on the bounds: "so, data driven.
  postgres natural limits, for any fields that don't fit we spill over to explicit digests." Why:
  - **Costs are explicit.** A digest costs a column, a computation on every write and a read that states it. A schema
    that pays them says so; a hidden one changed what every statement over the key cost at a size no one wrote down.
  - **Action at a distance.** A key that crossed an invisible width moved to a hidden column, every statement over it
    changed shape, and a reference listing the same columns in another order could decide differently from the key it
    lands on.
  - **No consumer used it.** edullm's qti, pantry and learning-commons drafts and metis's qti held no key over a digest;
    the only images were md5 lookups beside one unbounded text, which a filter serves.
  - **Its bugs.** On 2026-11-20 alone it shipped six: a first write over an imaged text key compared bytea with text; a
    numeric key's write target bound the raw field; the installed-catalog checker refused the digest function's shape;
    one text carried two images, a key's SHA-256 and a read's md5, so a read by the key scanned its table; a migration
    adding a family's image copy left stored members NULL (23502), then broke the family's CHECK (23514); and a reference deciding images at its
    own column order referenced a column no unique constraint held.
  - **Big keys are a modelling bug.** An identity is a short name, a path or a digest, never a document. A schema that
    needs a long text's identity declares its digest as a field and keys by it, in plain sight.

- **Format crossings carry the data: from the cutover, a format change ships the migration that carries every
  installation across it (2026-12-09; replaces migration bankruptcy, 2026-11-26, for installations that hold data).**
  grizzle reads exactly its own format (core/format.ts): at run time no command tolerates two formats, reads another
  format's snapshot, manifest, meta.json, ledger or served file as its own, or converts one silently, and no code cleans
  up what an older format left in a database. A change to what any of those files holds is still allowed, and ships, in
  the same change, its crossing: one declared, typed step from the format before it to the new one, which carries an
  installed installation's records and data across, run once, explicitly, and recorded like any migration, so the
  crossing is a migration `grizzle migrate` applies in its transactions and the ledger records, and every grizzle
  after it reads the new format alone. meta.json's shape is fixed: an applied folder is held by its text's digest, so
  a migration's new facts are derived at migrate time from the snapshot and the folder's own files, never added to
  meta.json. Each crossing is held by the migration fuzzers: an installation at the old format holding data, crossed,
  has the catalog and rows a fresh install at the new format holding the same data has.
  A crossing that cannot carry an installation (one whose old records state what the new format cannot) refuses it,
  naming what to migrate first at the old pin, and never drops or rewrites data. The installations this binds are those
  holding valuable data, metis production first, from grizzle 95f9bdfb, its last reinstall; an installation that holds
  none (a preview, a local or test database), or one at a format before that, may still be purged and regenerated:
  `grizzle uninstall` at the pin that wrote it, its migrations directory emptied, `grizzle generate` and `grizzle
  migrate`. `grizzle generate` and `grizzle migrate` between versions of a consumer's own schema (the diff, data steps,
  renames, drift, the ledger of applied folders) are the product and carry data as they always have. Bjorn, verbatim,
  2026-12-09: "today today is the day you have to do the cutover. I take all your recommendations.", the
  recommendation he took on formats being "After the cutover, may grizzle still change its own file formats? Format
  changes stay allowed, each shipping with a migration that carries the data." (a format freeze was the other, which he
  did not take); and, relayed by qti-pie the same day: "we can keep dropping the database migration schema until a
  certain given day, when we cut over... as soon as we have valuable data in that Grizzle database, we stop doing it".
  It replaces, for installations holding data, the 2026-11-26 migration bankruptcy (Bjorn, verbatim: "no need to keep
  migration backwards compat btw. there is too much defensive migration logic, let's just declare migration
  bankruptcy, sweep all the code to remove and purge all branches that are now moot, and for all of our apps like
  qti-pie, qti app in edullm, metis, just fully purge and regen all the schemas."), whose one remedy was to purge and
  regenerate every installation of another format, and the 2026-11-21 ruling before it (`grizzle upgrade`, a rebase,
  deleted with its readers). Why:
  - **Installations now hold data**, so a purge loses rows no one can write again; bankruptcy held while no app had a
    student.
  - **One explicit step, not a tolerance.** A reader that took two formats would carry an old one's cases through every
    command for ever; a crossing reads the old format once, where it is declared and tested, and the code after it
    sees only the new.
  - **Defensive code stays deleted.** No cleanup of an older format's leftovers and no reader of other formats returns:
    what a crossing carries it states, and its fuzz property proves it.

- **No optional: nothing in grizzle means "maybe a value" (2026-12-09).** No delivery, type, parameter, field, input or
  output of grizzle's language states a value that may be absent: an attachment delivers every child (`"array"`) or
  exactly one (`"one"`), and the delivery that meant "at most one", an option, is deleted with every proof that existed
  to produce it and is no literal anywhere in the tree (test/unit/dev/old-names.test.ts). A list of at most one is that
  delivery in disguise and is no replacement. Each absence is one of two things, decided by what the absence means in
  the domain: an enum, a variant whose arms name the states and each carry their own fields (an attempt is Pending, or
  Processed carrying its record, never "processed: maybe"); or a representation fix, the reader reading the relation
  that holds the fact (processed attempts as their own read), so no maybe is left to express. A defaulted or omittable
  parameter or field is the same "maybe" and becomes a required field or a variant with named arms; no field, parameter,
  record member or type alias of a package's source holds an Option, `| undefined` or a `?` mark;
  test/unit/dev/optional-members.test.ts holds each package to at most the sites the cut has left, a bound that only
  goes down, and none where it states no bound. Bjorn, verbatim, 2026-12-09: "optional type is banned from Grizzle. Make
  sure optional is fully fucking gone. Do you understand me? Fully fucking gone, and never reintroduce optional. This
  goes against why we removed nullables."; "Extremely good, hard cutover. No optional types allowed"; "My problem with
  optional isn't what it's lowered to; it's the fucking semantics of optional, right? Either use an enum or fix the
  fucking representation and don't get the fucking bullshit"; "nothing may mean maybe a value". Why:
  - **It is a nullable by another name.** grizzle has no nullable columns because a value that may be missing is a row
    that may be missing; an optional delivery or parameter put the null back one level up, in the
    reader's hands, where every consumer branched on it.
  - **The semantics, not the lowering.** What an optional is lowered to (an Option, a null, an array of at most one)
    does not matter: each states "maybe", which names no state of the domain. A variant names each state and what it
    carries; a relation of the fact holds it where it holds and nowhere else.
