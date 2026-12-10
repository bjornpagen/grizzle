# Neon review: deploy: migration plan, ledger, rendering, snapshots, with their contract (call 4 of 4)

Call `deploy-rest.4`: Gemini 4 Neon, reasoning effort xhigh, 2026-12-08, over a clean snapshot of grizzle main ba267d2a (toolchain e4c99f2f for toolchain sections). Answer complete.

## Scope

- `packages/engine/src/deploy/render/folder.ts`

## Findings (verbatim)

1. **Soundness hole, $O(D \cdot N)$ scan, duplicate digesting, and boolean/string state in `indistinct`, `Site`, `RecordFault`, and `recordedStep` (`packages/engine/src/deploy/render/folder.ts`)**
   > **Status:** fixed 72239ad9 — each drafted statement is read once, a template or concrete with its digest, and a decision's statement is concrete, a defect of the generator where it holds a placeholder; indistinct compares each decision with each other statement once; RecordFault and Site's boolean and prose are deleted.
   - **Why it matters:**
     - *Soundness bug:* `indistinct` checks `writtenAs(p.spelled.tokens, q.spelled.tokens) || writtenAs(q.spelled.tokens, p.spelled.tokens)`. That checks subsumption, not unifiability (`∃w. writtenAs(p, w) ∧ writtenAs(q, w)`). When a deciding statement `p` and another statement `q` both hold placeholders in different positions (e.g., `UPDATE t SET a = <PH>, b = 1` and `UPDATE t SET a = 2, b = <PH>`), neither subsumes the other, so `indistinct` accepts the draft and mints `DecisionRecord`. If the reviewer removes `p` and fills `q` with `1`, the resulting statement matches `p` under `writtenAs`, causing `lossDecisions` (or a `confirm` check) to falsely read the removed decision as accepted.
     - *Performance bug & redundant work:* `indistinct` performs $O(D \cdot N \cdot T)$ token-sequence comparisons across all $D$ deciding statements and $N$ total statements—and tests every pair of deciding statements twice—even though statements without placeholders compare by exact `StatementDigest` in $O(1)$. Immediately afterward, `recordedStep` runs `holdsPlaceholder` and `statementDigest` a second time.
     - *Weak representation:* `Site` encodes a 3-way role (`statement` / `loss` / `confirm`) as `decides: boolean` plus an untyped prose string `at: string` and duplicates `spelled.text` in `statement: string`; `RecordFault` carries a single-variant dead discriminant `kind: "indistinct"`.
   - **Concrete change:**
     - Export `patternsOverlap(a: ReadonlyArray<StatementToken>, b: ReadonlyArray<StatementToken>): boolean` from `packages/engine/src/deploy/render/markers.ts` deciding whether two placeholder-bearing token patterns share a concrete filling `w` (`∃w. writtenAs(a, w) ∧ writtenAs(b, w)`).
     - Classify each spelled statement once before `indistinct`, replacing `Site`, `RecordSite`, `RecordFault`, and `stepSites`:
       ```ts
       type SiteRole = "statement" | "loss" | "confirm"

       const roleLabel: Record<SiteRole, string> = {
       	statement: "a statement",
       	loss: "the statement of a data loss",
       	confirm: "a confirmed statement"
       }

       type ClassifiedStatement =
       	| { readonly shape: "concrete"; readonly spelled: Spelled; readonly digest: StatementDigest }
       	| { readonly shape: "template"; readonly spelled: Spelled }

       interface ClassifiedSite {
       	readonly file: string
       	readonly role: SiteRole
       	readonly stmt: ClassifiedStatement
       }

       interface IndistinctFault {
       	readonly decided: ClassifiedSite
       	readonly other: ClassifiedSite
       }
       ```
     - Classify each `Spelled` once: `holdsPlaceholder(spelled.tokens) ? { shape: "template", spelled } : { shape: "concrete", spelled, digest: unwrap(statementDigest(spelled.tokens)) }`.
     - Run `indistinct` in one pass over `ClassifiedSite`:
       - Index concrete sites in `firstByDigest: Map<StatementDigest, ClassifiedSite>`: if `prev = firstByDigest.get(s.stmt.digest)` exists and either `s.role !== "statement"` or `prev.role !== "statement"`, return the fault in $O(1)$.
       - For each template site `t`, check `writtenAs(t.stmt.spelled.tokens, c.stmt.spelled.tokens)` against `firstByDigest.values()` only when `t.role !== "statement" || c.role !== "statement"`, and check `patternsOverlap(t.stmt.spelled.tokens, u.stmt.spelled.tokens)` against each earlier template `u` (`j < i`) only when `t.role !== "statement" || u.role !== "statement"`.
     - Feed the classified steps directly into `recordedStep` so non-placeholder `statement` steps emit `{ kind: "digest", digest: stmt.digest }` without calling `holdsPlaceholder` or `statementDigest` again.
     - **Deletes:** `RecordSite`, `RecordFault.kind`, `Site.decides`, `Site.at`, `Site.statement`, duplicate `(p, q)`/`(q, p)` checks, $O(D \cdot N)$ concrete comparisons, and the second `holdsPlaceholder`/`statementDigest` pass in `recordedStep`.
     - **Bug class eliminated:** Unsound `DecisionRecord` proofs on mutually-unifiable placeholder statements, quadratic draft-proof cost on migrations with many `confirm`/`loss` statements, and out-of-sync role prose strings.

> **Verdict: ADAPTED** (S-PLAN, small, P4). The unifiability gap is unreachable. Deciding statements never hold a placeholder: a loss is the schema's CREATE SCHEMA (deploy/diff/diff.ts:2503-2507) and a confirm is the aside renames (diff.ts:1504-1510). For a placeholder-free statement, the two-way writtenAs test (folder.ts:296-299) is exactly unifiability, and holdsPlaceholder and statementDigest already run only once, in recordedStep (folder.ts:314-325). Better: state the precondition (raise a defect in spellStep when a loss or confirm statement holds a placeholder), replace Site's decides boolean and its at prose with a role tag, and drop RecordFault's single kind. patternsOverlap is not needed. At `packages/engine/src/deploy/render/folder.ts:289`.

2. **Broken proof & seal boundary, infallible `Result`, double tokenization, and duplicated step/meta types across `provedRecord`, `decisionRecord`, `DraftedMeta`, `metaSeal`, `writeMeta`, `readDecodedMeta`, `MetaStep`, and `ReadStep` (`packages/engine/src/deploy/render/folder.ts`)**
   > **Status:** fixed c26d8171 — provedRecord returns the branded RecordedFiles and the record of one reading; meta.json is read through one engine door, folder.ts decodeMeta and readMeta, which checks its format and seal; boundary/meta.ts and readDecodedMeta's infallible Result are deleted.
   - **Why it matters:**
     - *Parse, don't validate violated in both directions:* `provedRecord` runs the `indistinct` proof and then throws the proof away by returning plain `ReadonlyArray<MetaFile>`. Conversely, `decisionRecord` is publicly exported and stamps `DecisionRecord` onto any arbitrary `ReadonlyArray<MetaFile>` with zero proof. Nothing in the types prevents constructing `DraftedMeta` with unproved files, sealing it via `writeMeta`, or forging a `DecisionRecord`.
     - *Check that cannot fail & comment-only trust boundary:* `readDecodedMeta(meta: MigrationMeta): Result.Result<ReadMeta, CompileError>` unconditionally returns `Result.ok(...)` in both switch arms—an impossible `Err` branch propagated to every caller—while trusting only a comment that `boundary/meta.ts` checked `metaSeal` first.
     - *Double tokenization:* `provedRecord` tokenizes every drafted statement via `spellStep`, throws away the `Spelled` tokens to emit `MetaFile[]`, and callers that want the draft's `DecisionRecord` call `decisionRecord(metaFiles)` which tokenizes every text step a second time.
     - *Duplicated parallel unions:* `MetaStep` and `ReadStep` repeat the same 4-arm union (`string` vs `Spelled`), and `ReadMeta`'s drafted arm duplicates `DraftedMeta`'s fields in an anonymous intersection.
   - **Concrete change:**
     - Parameterize the step union once and factor the shared drafted fields:
       ```ts
       type Step<T> =
       	| { readonly kind: "statement"; readonly statement: T }
       	| { readonly kind: "digest"; readonly digest: StatementDigest }
       	| { readonly kind: "loss"; readonly loses: MetaLosses; readonly statement: T }
       	| { readonly kind: "confirm"; readonly statements: NonEmptyReadonlyArray<T> }

       export type MetaStep = Step<string>
       export type DraftedStep = Exclude<Step<string>, { readonly kind: "digest" }>
       type ReadStep = Step<Spelled>
       export type ReadLoss = Extract<ReadStep, { readonly kind: "loss" }>

       declare const recordedFilesBrand: unique symbol
       export type RecordedFiles = ReadonlyArray<MetaFile> & { readonly [recordedFilesBrand]: true }

       interface DraftedBase extends MetaFields, DraftedPath {
       	readonly kind: "drafted"
       	readonly declared: Declarations
       }
       export interface DraftedMeta extends DraftedBase {
       	readonly files: RecordedFiles
       }
       export interface ReadDraftedMeta extends DraftedBase {
       	readonly record: DecisionRecord
       }
       export type ReadMeta = ReadDraftedMeta | CustomMeta
       ```
     - Have `provedRecord` return both outputs from the single classified/spelled pass—building `DecisionRecord` directly from the already-spelled steps and digests without re-tokenizing:
       ```ts
       export const provedRecord = (
       	files: ReadonlyArray<DraftedFile>
       ): Result.Result<{ readonly files: RecordedFiles; readonly record: DecisionRecord }, CompileError>
       ```
     - Keep `metaSeal`, `decisionRecord`, and `toReadMeta` private to `folder.ts`, and replace `readDecodedMeta` with one seal-enforcing boundary entry point:
       ```ts
       export type DecodedMigrationMeta =
       	| (DraftedBase & { readonly files: ReadonlyArray<MetaFile> })
       	| CustomMeta

       export const unsealMeta = <E>(
       	envelope: { readonly meta: unknown; readonly seal: string },
       	decode: (raw: unknown) => Result.Result<DecodedMigrationMeta, E>
       ): Result.Result<ReadMeta, CompileError | E> =>
       	Result.flatMap(metaSeal(envelope.meta), (expected) =>
       		expected !== envelope.seal
       			? Result.err(malformedArtifact(metaFileName, [], "a meta.json whose seal matches its meta"))
       			: Result.map(decode(envelope.meta), toReadMeta)
       	)
       ```
     - **Deletes:** Exported `decisionRecord`, exported `metaSeal`, exported `readDecodedMeta` (and its unreachable `Result.err` branch at every caller), the duplicate `ReadStep`/`ReadLoss` definitions, the anonymous `ReadMeta` drafted intersection, and the second `statementTokens` pass on generated drafts.
     - **Bug class eliminated:** Sealing unproved `DraftedMeta`, minting unproved `DecisionRecord`, reading unsealed `meta.json` by forgetting to call `metaSeal`, and handling impossible `readDecodedMeta` errors.

> **Verdict: ACCEPTED** (S-PLAN, small, P4). provedRecord returns plain MetaFile[] (folder.ts:333-353), and generate re-reads them through the exported decisionRecord (generate.ts:352-365), which stamps the proof brand on any files (folder.ts:360-368). readDecodedMeta cannot fail but returns a Result (folder.ts:778-794), and the seal is checked separately in the shell (packages/grizzle/src/adapter/boundary/meta.ts:27-44). Return both the files and the record from provedRecord's single pass, type DraftedMeta.files by a brand only provedRecord mints, and make one engine entry point that checks the seal and reads the meta, with decisionRecord private. At `packages/engine/src/deploy/render/folder.ts:333`.

3. **Illegal states, `""` sentinel, lock-count proxy boolean, eager allocations, missing short-circuits, and re-parsing wrappers in `RecordedStanding`, `StatedAdvice`, `recordedStanding`, `recordsAsWritten`, `statedLocks`, and `statedAdvice` (`packages/engine/src/deploy/render/folder.ts`)**
   > **Status:** fixed a8e1e9bb — RecordedStanding is a union by kind (asWritten, advised, unrecorded), read once where the runner splits the file; StatedAdvice, the locks proxy and the re-splitting wrappers are deleted. The empty advice is the setting's own empty value, kept.
   - **Why it matters:**
     - *Illegal states representable:* `RecordedStanding` (`{ advice: { advice: string, reviewed: ReadonlyArray<boolean> }, locks: number | undefined }`) admits impossible states—`locks` present alongside `reviewed` containing `true`, and `advice: ""` as an empty-string sentinel paired with a meaningless `reviewed` array. Because the standing itself has no discriminant, `recordsAsWritten` tests `standingOf(meta, file).locks !== undefined`, conflating exact 1-to-1 match with lock-count presence.
     - *Wasted allocations and missing short-circuits:* `recordedStanding` allocates `none` (`written.map(() => false)`) unconditionally on every call—including the happy path where it is immediately discarded. It also never short-circuits when `written.length < drafted.length`, when `written.length === drafted.length` hits a mismatch at statement `0`, when `written.length - i < drafted.length - next` makes completion impossible, or when `written.length > drafted.length` on a file with no plan advice (`recorded.advice === ""`), tokenizing and hashing every statement of edited DDL files for nothing.
     - *Repeated full-file parsing:* `recordsAsWritten`, `statedLocks`, and `statedAdvice` are three separate wrappers around `standingOf` that each re-split `file.text` and re-tokenize every statement from scratch.
   - **Concrete change:**
     - Brand non-empty `PlanAdvice` (`string & { readonly [planAdviceBrand]: true }`), parsing `f.advice === "" ? undefined : planAdvice(f.advice)` once when constructing `DecisionRecord` (keeping `meta.json` byte-identical).
     - Replace `StatedAdvice` and `RecordedStanding` with one 3-arm discriminated union:
       ```ts
       export type RecordedStanding =
       	| {
       			readonly kind: "asWritten"
       			readonly locks: number
       			readonly advice: PlanAdvice | undefined
       	  }
       	| {
       			readonly kind: "advised"
       			readonly advice: PlanAdvice
       			readonly reviewed: ReadonlyArray<boolean>
       	  }
       	| { readonly kind: "none" }
       ```
     - Implement `recordedStanding` with direct fast paths and zero wasted allocations:
       - If `meta.kind === "custom"` or `recorded === undefined` or `written.length < drafted.length`: return `{ kind: "none" }`.
       - If `written.length === drafted.length`: exact 1-to-1 loop returning `{ kind: "none" }` on the first mismatch, else `{ kind: "asWritten", locks: recorded.locks, advice: recorded.advice }` (no `reviewed` array allocated).
       - If `written.length > drafted.length`: if `recorded.advice === undefined`, return `{ kind: "none" }` immediately with zero tokenization; otherwise scan for subsequence, returning `{ kind: "none" }` as soon as `written.length - i < drafted.length - next`, else `{ kind: "advised", advice: recorded.advice, reviewed }`.
     - Hard cutover: delete `StatedAdvice`, `standingOf`, `recordsAsWritten`, `statedLocks`, and `statedAdvice`; callers pass pre-split statements to `recordedStanding` once and switch exhaustively on `standing.kind`.
     - **Deletes:** `StatedAdvice`, `standingOf`, `recordsAsWritten`, `statedLocks`, `statedAdvice`, the `""` advice sentinel, the `locks !== undefined` proxy check, and eager `none` array allocations.
     - **Bug class eliminated:** Treating an edited file as lock-counted, applying advice to an unmatched file if an empty-string check is forgotten, and 2x–3x redundant SQL splitting/tokenization across callers.

> **Verdict: ADAPTED** (S-PLAN, small, P4). RecordedStanding (folder.ts:443-501) is exact today: locks is defined exactly when every written statement matches the record one for one (folder.ts:494-500), so recordsAsWritten gives no wrong answer, and production reads it once per file (packages/grizzle/src/adapter/migrate/input.ts:111-115). Make it a union (asWritten with locks, advised with reviewed, none) and delete statedLocks and statedAdvice, which only tests call. Keep the empty advice string: it is the setting's own empty value, the one the runner sets (apply.ts:988), not a sentinel anything checks for. The proposed short-circuits would only speed up edited files. At `packages/engine/src/deploy/render/folder.ts:457`.

4. **Grammar drift bug (`maxMigrationNameLength` bypassed) in `folderParts`, unvalidated `timestampText`, and unbranded timestamps/folder names re-validated in `folderName` (`packages/engine/src/deploy/render/folder.ts`)**
   > **Status:** fixed b465902e — one read of a folder's name, parseFolderName: its timestamp by parseFolderTimestamp and its words by parseMigrationName's one grammar, into FolderName and FolderTimestamp brands only those reads and the now infallible folderName mint, so the CLI no longer re-renders and re-parses a timestamp it parsed; folderParts, isFolderName, timestampParts, timestampText and folderName's refusal deleted.
   - **Why it matters:**
     - *Real bug (two definitions of one concept):* `parseMigrationName` requires `isWords(name) && utf8Length(name) <= maxMigrationNameLength` (where `maxMigrationNameLength` is owned by `deploy/ledger/layout.ts`). `folderParts` checks only `isWords(name.slice(prefix.length))`, bypassing `maxMigrationNameLength`. A hand-made directory named `20260101000000_<overlong>` is accepted by `folderParts` and `isFolderName`, passes chain reading, and only fails downstream when hitting the ledger's length bound.
     - *Validation instead of parsing:* `timestampText(parts: TimestampParts): string` formats arbitrary unvalidated numbers (including years `< 1000` or `> 9999`, negative values, or invalid dates like Feb 30) into a plain `string`, relying on `folderName(timestamp: string, name: MigrationName)` to re-parse the string via `timestampParts` and return `Result<string, CompileError>`. Meanwhile `folderParts` validates the migration name and throws it away, and `MigrationFolder.name` is an unbranded `string`.
   - **Concrete change:**
     - Brand `FolderTimestamp` and `FolderName`, and centralize timestamp validation in one predicate `isValidTimestampParts(parts)` shared by parsing and formatting:
       ```ts
       declare const folderTimestampBrand: unique symbol
       export type FolderTimestamp = string & { readonly [folderTimestampBrand]: true }

       declare const folderNameBrand: unique symbol
       export type FolderName = string & { readonly [folderNameBrand]: true }

       export interface ParsedFolderName {
       	readonly name: FolderName
       	readonly timestamp: FolderTimestamp
       	readonly parts: TimestampParts
       	readonly migrationName: MigrationName
       }

       export const parseTimestamp = (
       	text: string
       ): { readonly timestamp: FolderTimestamp; readonly parts: TimestampParts } | undefined

       export const formatTimestamp = (
       	parts: TimestampParts
       ): Result.Result<FolderTimestamp, CompileError>

       export const folderName = (timestamp: FolderTimestamp, name: MigrationName): FolderName =>
       	brandFolderName(`${timestamp}${folderSeparator}${name}`)

       export const parseFolderName = (name: string): ParsedFolderName | undefined => {
       	if (name.length <= timestampLength + folderSeparator.length || name[timestampLength] !== folderSeparator) {
       		return undefined
       	}
       	const ts = parseTimestamp(name.slice(0, timestampLength))
       	const migName = parseMigrationName(name.slice(timestampLength + folderSeparator.length))
       	return ts !== undefined && migName !== undefined
       		? { name: brandFolderName(name), timestamp: ts.timestamp, parts: ts.parts, migrationName: migName }
       		: undefined
       }
       ```
     - Type `MigrationFolder.name: FolderName`.
     - **Deletes:** `timestampText` (unvalidated), `folderParts`, `isFolderName`, the duplicate `isWords` check in `folderParts`, and the `Result` wrapper + `timestampParts` re-validation in `folderName`.
     - **Bug class eliminated:** Hand-made folders exceeding `maxMigrationNameLength` slipping past chain reading into the ledger, invalid timestamps silently formatted by `timestampText`, and mixing raw `string`s with `FolderTimestamp` or `FolderName`.

> **Verdict: ADAPTED** (S-PLAN, small, P4). This cannot happen. A directory name is at most NAME_MAX (255 bytes), so the part after the timestamp and separator is at most maxMigrationNameLength, 240 bytes (deploy/ledger/layout.ts:54-61), and isWords admits only ASCII, so folderParts (folder.ts:732-738) admits nothing that parseMigrationName (folder.ts:664-665) refuses. Still, have folderParts read the name through parseMigrationName so there is one grammar. The new FolderTimestamp and FolderName brands are not needed, and folderName already refuses a timestampText past year 9999 (folder.ts:650-653, 714-725). At `packages/engine/src/deploy/render/folder.ts:732`.

5. **Unconditional full-file SQL splitting and tokenization in `lossDecisions` (`packages/engine/src/deploy/render/folder.ts`)**
   > **Status:** fixed 72239ad9 — lossDecisions skips each file that records no loss before it reads the file.
   - **Why it matters:**
     - *Performance bug (cost above first-principles bound):* `lossDecisions` calls `splitStatements(new ChunkView(reviewed.text)).map((x) => statementTokens(x))` for every file in `record.files` *before* checking whether `file.steps` contains any `kind === "loss"` step. Because `loss` steps occur only for abandoned schemas on a schema's first migration, virtually every migration file has zero `loss` steps—yet `lossDecisions` scans, splits, and tokenizes the entire SQL text of every file in the folder and discards all tokens.
   - **Concrete change:**
     - Pre-group `loss` steps per file (or skip files with no `loss` steps before touching `files`):
       ```ts
       export const lossDecisions = (
       	record: DecisionRecord,
       	files: ReadonlyArray<{ readonly name: string; readonly text: TextChunks }>
       ): ReadonlyArray<LossDecided> =>
       	record.files.flatMap((file) => {
       		const losses = file.steps.filter((s): s is ReadLoss => s.kind === "loss")
       		if (losses.length === 0) {
       			return []
       		}
       		const reviewed = files.find((f) => f.name === file.name)
       		const held =
       			reviewed === undefined
       				? []
       				: splitStatements(new ChunkView(reviewed.text)).map(statementTokens)
       		return losses.map((loss): LossDecided => ({
       			kind: held.some((h) => writtenAs(loss.statement.tokens, h)) ? "lost" : "unresolved",
       			file: file.name,
       			loss
       		}))
       	})
       ```
       (Better yet, since `DecisionRecord` is built once in `provedRecord`/`toReadMeta`, index `lossesByFile: ReadonlyArray<{ readonly file: string; readonly losses: NonEmptyReadonlyArray<ReadLoss> }>` directly on `DecisionRecord` so `lossDecisions` doesn't even scan `file.steps` and exits in $O(1)$ whenever `record.lossesByFile.length === 0`.)
     - **Deletes:** Unconditional `splitStatements` + `statementTokens` work on every non-loss migration file.
     - **Bug class eliminated:** $O(\text{total SQL bytes})$ lexing/tokenization overhead in `grizzle check` on every migration without data losses.

> **Verdict: ACCEPTED** (S-PLAN, small, P4). lossDecisions splits and tokenizes every file of a folder before it looks for a loss step (folder.ts:383-400). grizzle check runs it over every drafted folder in the chain (packages/grizzle/src/cli/files-check.ts:255), and migrate over every folder it runs (adapter/migrate/plan.ts:232), yet losses occur only on a schema's first migration beside abandoned schemas (deploy/diff/diff.ts:2490-2507). Skip files that have no loss step before reading them. At `packages/engine/src/deploy/render/folder.ts:383`.

6. **Unsafe integer / `Infinity` overflow in `fileOrdinal`, plus $O(n^2)$ duplicate check and exception-based control flow in `orderFolderFiles` (`packages/engine/src/deploy/render/folder.ts`)**
   > **Status:** fixed b465902e — fileOrdinal admits 1 to int4Max, the ledger's ordinal column, so an unsafe integer, Infinity and 2147483648 are refused at the folder; orderFolderFiles checks a Set of the ordinals seen and returns its refusals directly, where it scanned per file and threw a Refusal through catchRefusal for an early return.
   - **Why it matters:**
     - *Real bug:* `fileOrdinal` parses arbitrary-length digit prefixes with `Number(digits)` and checks only `n > 0`. A prefix with $\ge 16$ digits loses precision—so two distinct files like `9007199254740992-a.sql` and `9007199254740993-b.sql` both evaluate to `9007199254740992` and spuriously fail as duplicate ordinals, and distinct large ordinals sort arbitrarily. A prefix with $\ge 309$ digits evaluates to `Infinity`, which passes `Infinity > 0` and enters `orderFolderFiles` as a valid ordinal.
     - *Unnecessary complexity & quadratic check:* `orderFolderFiles` checks duplicate ordinals with `out.some((f) => f.ordinal === ordinal)` ($O(n^2)$) and wraps a flat `for` loop in `catchRefusal` + `throw new Refusal(...)` instead of returning `Result.err(...)` directly.
   - **Concrete change:**
     - Tighten `fileOrdinal` to reject unsafe integers and `Infinity`:
       ```ts
       const n = Number(digits)
       return Number.isSafeInteger(n) && n > 0 ? n : undefined
       ```
     - In `orderFolderFiles`, replace `catchRefusal` / `throw new Refusal` with direct `return Result.err(...)` and track seen ordinals in `const seen = new Set<number>()`:
       ```ts
       export const orderFolderFiles = <F extends { readonly name: string }>(
       	files: ReadonlyArray<F>
       ): Result.Result<ReadonlyArray<{ readonly file: F; readonly ordinal: number }>, CompileError> => {
       	const out: Array<{ readonly file: F; readonly ordinal: number }> = []
       	const seen = new Set<number>()
       	for (const file of files) {
       		if (file.name === metaFileName) {
       			continue
       		}
       		const ordinal = fileOrdinal(file.name)
       		if (ordinal === undefined) {
       			return Result.err(
       				malformedArtifact(
       					"folder",
       					[],
       					`files named NN-<phase>.sql beside meta.json; ${file.name} is not one`
       				)
       			)
       		}
       		if (seen.has(ordinal)) {
       			return Result.err(
       				malformedArtifact("folder", [], `one file per ordinal; ${ordinal} has two`)
       			)
       		}
       		seen.add(ordinal)
       		out.push({ file, ordinal })
       	}
       	return Result.ok(
       		out.toSorted(mapInput(compareNumbers, (f: { readonly ordinal: number }) => f.ordinal))
       	)
       }
       ```
     - **Deletes:** `catchRefusal`/`Refusal` exception control flow and `out.some` scan in `orderFolderFiles`.
     - **Bug class eliminated:** `Infinity` ordinals and IEEE-754 precision-loss collisions/misordering on long numeric file prefixes.

> **Verdict: ADAPTED** (S-PLAN, small, P4). fileOrdinal (folder.ts:745-760) accepts a digit run of any length. A reviewer's file with a huge prefix therefore passes parsing and fails only at apply, because the ledger's ordinal column is a 4-byte integer (deploy/ledger/ledger.ts:93-98, 269-270). Bound the ordinal by that column at parse (at most 2147483647), which also excludes unsafe integers and Infinity. Keep catchRefusal, the repo's convention, and keep the linear duplicate scan, since a folder holds only a handful of files. At `packages/engine/src/deploy/render/folder.ts:758`.
