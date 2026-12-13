/**
 * A load program as its load file holds it (lane BULK-H): what `grizzle generate` writes to
 * `<migrations>/<schema>/loads/<login>.<member>.json` for each loaded member of a login's workload (workload loaded,
 * load/types.ts), what `grizzle check` compiles again and holds the committed file to, byte for byte, and what the
 * installation's owner's runner (adapter/load/run.ts) sends, in load/apply.ts's order, every statement printed. It is the
 * compiled Load (load/types.ts) printed: its parts (load/apply.ts Parts) as texts, each statement the runner sends one
 * text, and beside them what the runner binds documents with, the member's per-call served write (ServedWrite), whose
 * stages a load's ingest (load/ingest.ts) COPYs every document's rows into, under the load's own COPY texts.
 *
 * @module
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import type { Advice } from "#compiler/core/advice.ts"
import type { HeldName } from "#compiler/core/identity.ts"
import type { SchemaFingerprint } from "#compiler/core/ids.ts"
import type { Prepared } from "#compiler/core/prepared.ts"
import type { Sla } from "#compiler/core/sla.ts"
import type { RosterCodes } from "#compiler/ir/cells.ts"
import type { ClosedRows } from "#compiler/ir/rel.ts"
import type { Parts } from "#compiler/load/apply.ts"
import type { KeyRead } from "#compiler/load/ingest.ts"
import type { Answers } from "#compiler/load/types.ts"
import type { ServedWrite } from "#compiler/runtime/write/flight.ts"
import type { ArrayMember } from "#compiler/runtime/write/members.ts"
import type { ServedMatchers } from "#compiler/scalar/regex/matcher.ts"
import type { ServedContext, ServedPrologue, ServedRefusals } from "#compiler/served/forms.ts"
import type { Variants } from "#compiler/served/variants.ts"
import type { CutKeyRead } from "#compiler/load/compile.ts"
import type { EmittedText, StageTexts } from "#compiler/sql/ast.ts"
import type { ParamValue } from "#compiler/types/core/phantom.ts"

/**
 * A stage of a load file (load/types.ts Stage): its name, the stage of the member's served write of that name
 * (ServedWrite `stages`, whose fills encode a document's rows into it), its input as a refusal names it, and its texts in
 * the load's form: its CREATE, a temporary table of the session emptied at COMMIT, and its COPY, which admits every row
 * (load/stage.ts LoadStage `copy`), the load's guards holding each document to what a call's COPY checks.
 */
export interface ServedLoadStage {
	readonly stage: string
	readonly input: string
	readonly texts: StageTexts
	/** How each insert's key reads the stage's rows (load/ingest.ts KeyRead), which ingest counts a document's credit
	 * map bytes by (BoundDocument `mapBytes`). */
	readonly keys: ReadonlyArray<KeyRead>
	/** How the cut's keys read the stage's rows (load/compile.ts CutKeyRead): each unit a load's documents may share a key
	 * of, and the stage columns of its key, by which a runner skips a refused document's later sharers. */
	readonly cutKeys: ReadonlyArray<CutKeyRead>
}

/**
 * A statement of a load file: its text, named (core/prepared.ts), and each session table it reads or writes (a stage, a
 * twin, the refusals, a refill's delta or staged rows) as the commands that make it (`ServedLoadForm` `stages` texts'
 * CREATE, sql/emit.ts addedCommands), each sent alone, outside any transaction, before the first statement that names
 * it, once a session: the session makes what each statement it sends names, so no statement reads a table nobody made,
 * and no apply's transaction holds DDL.
 */
export interface ServedLoadStatement {
	readonly text: Prepared<EmittedText>
	readonly tables: ReadonlyArray<NonEmptyReadonlyArray<EmittedText>>
}

/**
 * A refill of a load file (load/types.ts SetRefill): its two statements, sent in order, its removal then its addition,
 * and its measure (load/apply.ts `measure`), read once both have ended: rows (load_document, load_side, bytes), each
 * document's bytes of each side of the refill's change, by which the runner decides the apply (core/wire.ts derivedFit).
 */
export interface ServedLoadRefill {
	readonly statements: readonly [removal: ServedLoadStatement, addition: ServedLoadStatement]
	readonly measure: ServedLoadStatement
}

/**
 * A pre-insert check or a check of a load file (load/types.ts StageGuard, SetCheck), printed (ServedLoadStatement), and
 * the layout of the refusals it answers (load/types.ts Answers, refusalColumns), which its runner reads its rows by.
 */
export interface ServedCheck extends ServedLoadStatement {
	readonly answers: Answers
}

/**
 * A load's borrow (write/borrow/apply.ts ApplyBorrow): its one statement, every unit the load writes exclusive and every
 * one it reads alone shared, and the entries of the server's lock table its transaction holds, which its runner holds
 * to the server's max_locks_per_transaction before it sends the apply.
 */
export interface ServedBorrow {
	readonly text: Prepared<EmittedText>
	readonly entries: number
}

/**
 * A loaded member compiled for one set of its fill contexts (served/variants.ts Variants), as a ChangeSet's per-call
 * variants are (served/forms.ts ServedVariants): its parts (load/apply.ts Parts) printed: `stages` (ServedLoadStage);
 * `guards`, each pre-insert check over the stages (ServedCheck); `strata`, each stratum's statements, in order;
 * `refills`, each stored relation's refill, in upkeep order (ServedLoadRefill); and `checks`, each law's check over the apply's writes
 * (ServedCheck), the load's refusals' read among them; each check and guard answering in its layout (load/types.ts
 * refusalColumns), the refusing object classified into its law by the file's `refusals`. Beside them:
 *
 * - `write`, `bound` and `members`: the member's per-call served write (ServedWrite), which a load's ingest binds each
 *   document with, under the file's `rosters`, `matchers` and `closed`, as a served file's write is loaded
 *   (runtime/write/flight.ts loadWrite), the values its declaration bound and the array members a document supplies
 *   facts for (served/forms.ts ServedChange `bound`, `members`), which a document is read as a call of it by;
 * - `borrow` (ServedBorrow), the apply's first statement after BEGIN;
 * - `cut`: one query of the opening, over the stages, of each document's keys of every mutable or upkeep unit the load
 *   writes (a sealed one's aside), answering one row, `document`, the least document a key of which an earlier document
 *   writes too, every stage's rows of it and after it dropped in the same statement, and none where none does, which
 *   the apply ends before (its documents before it committed, it and those
 *   after it its caller's next apply); none where the load writes no unit but sealed ones;
 * - `truncate`: one statement dropping every stage's rows of documents from its one parameter, `$1`, a DocOrdinal, on;
 * - `advice`: its transaction's plan advice, printed of every statement's plan (sql/advice.ts transactionAdvice), which
 *   the file's `advise` sets where its installation pins advice.
 *
 * Every statement an apply may send more than once a session is named (Prepared), and carries the session tables it
 * names (ServedLoadStatement `tables`).
 */
export interface ServedLoadForm
	extends Parts<
		ServedLoadStage,
		ServedCheck,
		NonEmptyReadonlyArray<ServedLoadStatement>,
		ServedLoadRefill,
		ServedCheck
	> {
	readonly write: ServedWrite
	readonly bound: ReadonlyMap<string, ParamValue>
	readonly members: ReadonlyArray<ArrayMember>
	readonly borrow: ServedBorrow
	readonly cut: { readonly kind: "none" } | ({ readonly kind: "query" } & ServedLoadStatement)
	readonly truncate: ServedLoadStatement
	readonly advice: Advice
}

/**
 * A load file: a loaded member compiled per installation (the module's doc), its forms by its fill contexts
 * (`variants`, ServedLoadForm), of which a runner applies the one the apply's claims hold, as a call takes the variant
 * its Db's claims hold, and beside them what every form shares:
 *
 * - `login`, `member`, `fingerprint`, `schema`, `sla`: the login and loaded member it compiles, the snapshot it was
 *   compiled under, which a runner refuses a file of another snapshot by, the PostgreSQL schema of the login's base and
 *   the login's SLA (served/forms.ts ServedFile `sla`), which a runner sizes its applies by;
 * - `admit`: its transaction's first statement after BEGIN, the snapshot guard's admission of its one parameter, `$1`,
 *   the file's `fingerprint`, as the owner, refusing the apply as a Db's entry refuses a stale call (deploy/ledger/ledger.ts
 *   ownerEntry);
 * - `advise`: under an installation that pins plan advice, the statement setting its one parameter, `$1`, a form's
 *   `advice`, as the transaction's; none where the installation has no advice to set;
 * - `claims` and `contexts`: the statement entering the apply's claims, as the owner, the claims of a Db transaction's
 *   prologue alone (deploy/ledger/ledger.ts enteredClaims, its parameters `claimSettings` and `claimArrays` its $1 and
 *   $2), and the contexts of the login's one role (ServedContext), whose fields' claims it sets, encoded as a call of the
 *   role's encodes them, so every statement of the apply reads its contexts as a call does; `refusals`, the role's
 *   classifier (ServedRefusals), which names the law of each refusal a check answers;
 * - `rosters`, `matchers`, `closed`: what each form's write is loaded under, as a served file's (served/forms.ts
 *   ServedFile);
 * - `mark`: the apply's owner-apply marker, a setting local to its transaction, named (Prepared) as every statement
 *   an apply sends that PostgreSQL plans, under which the installation's guards,
 *   captures and judge stand aside for the owner's session (BULK-SET's ruling: a load issues no DDL), every law held by
 *   the load's own checks instead;
 * - `savepoint` and `rollback`: the savepoint a prefix pass rolls back to, and its rollback;
 * - `call`: the replay of a refused document, a transaction of its own after the prefix commits, as the one call the per-call path would make of it (ServedLoadCall), which
 *   names its refusal as that call's.
 */
/**
 * A transaction control a load sends (SAVEPOINT, ROLLBACK TO SAVEPOINT, SET CONSTRAINTS): a utility statement,
 * which PostgreSQL never plans, so it goes one-shot. Minted only by printing a TransactionControl (load/project.ts
 * `control`), so every statement a load sends per apply that PostgreSQL plans is a Prepared one: no field of a load
 * file can hold a planned statement one-shot.
 */
export type ControlText = EmittedText & { readonly [controlBrand]: true }

declare const controlBrand: unique symbol

export interface ServedLoad {
	readonly login: string
	readonly member: string
	readonly fingerprint: SchemaFingerprint
	readonly schema: string
	readonly sla: Sla
	readonly admit: Prepared<EmittedText>
	readonly advise:
		| { readonly kind: "absent" }
		| { readonly kind: "pinned"; readonly text: Prepared<EmittedText> }
	readonly claims: Prepared<EmittedText>
	readonly contexts: ReadonlyArray<ServedContext>
	readonly refusals: ServedRefusals
	readonly rosters: ReadonlyMap<HeldName, RosterCodes>
	readonly matchers: ServedMatchers
	readonly closed: ReadonlyMap<string, ClosedRows>
	readonly variants: Variants<ServedLoadForm>
	readonly mark: Prepared<EmittedText>
	readonly savepoint: ControlText
	readonly rollback: ControlText
	readonly call: ServedLoadCall
}

/**
 * The replay of a refused document as one call, a transaction of its own after the apply's prefix commits (load/apply.ts
 * `call`), what the login's served session sends of it, verbatim, the per-call path its oracle; the owner-apply marker,
 * local to the apply's transaction, is not set in it, so the installation's guards, captures and judge act as for a
 * call: `enter`, the login's role, its one parameter, `$1`, the role its runner names for the login's stem (`loginRole`) in its installation's
 * role space, as a served session names its role (core/identity.ts roleInSpace), and every startup setting a login's session holds at another value than an owner's
 * (physical/ddl/startup.ts loginStartupDifference: row security on and its fixed defaults), each local to the
 * transaction, as the login's session connects, the role one the installation adopts to its owner (compile refuses a
 * load whose login it does not); `prologue`, the login's served prologue (served/
 * forms.ts ServedPrologue), whose entry takes the role of the member's world as a call's does, the runner naming it from its stem (`worldRole`) in its role space as a served role's (served/forms.ts ServedRoleForm `installed`); then the
 * document's own COPYs and statements, its runner's, of the form's served write; `immediate`, SET CONSTRAINTS ALL
 * IMMEDIATE, the call's deferred judge and probes fired at once, so its refusal is the call's before its transaction
 * ends; the transaction's end undoes the role and every setting `enter` made.
 */
export interface ServedLoadCall {
	readonly enter: Prepared<EmittedText>
	readonly loginRole: string
	readonly worldRole: string
	readonly prologue: ServedPrologue
	readonly immediate: ControlText
}
