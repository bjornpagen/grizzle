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
import type { HeldName } from "#compiler/core/identity.ts"
import type { SchemaFingerprint } from "#compiler/core/ids.ts"
import type { Prepared } from "#compiler/core/prepared.ts"
import type { Sla } from "#compiler/core/sla.ts"
import type { RosterCodes } from "#compiler/ir/cells.ts"
import type { ClosedRows } from "#compiler/ir/rel.ts"
import type { Parts } from "#compiler/load/apply.ts"
import type { Answers } from "#compiler/load/types.ts"
import type { ServedWrite } from "#compiler/runtime/write/flight.ts"
import type { ArrayMember } from "#compiler/runtime/write/members.ts"
import type { ServedMatchers } from "#compiler/scalar/regex/matcher.ts"
import type { ServedContext, ServedRefusals } from "#compiler/served/forms.ts"
import type { Variants } from "#compiler/served/variants.ts"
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
}

/**
 * A pre-insert check or a check of a load file (load/types.ts StageGuard, SetCheck), printed: its query, and the layout
 * of the refusals it answers (load/types.ts Answers, refusalColumns), which its runner reads its rows by.
 */
export interface ServedCheck {
	readonly text: Prepared<EmittedText>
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
 * `refills`, each stored relation's refill, in upkeep order; and `checks`, each law's check over the apply's writes
 * (ServedCheck), the load's refusals' read among them; each check and guard answering in its layout (load/types.ts
 * refusalColumns), the refusing object classified into its law by the file's `refusals`. Beside them:
 *
 * - `write`, `bound` and `members`: the member's per-call served write (ServedWrite), which a load's ingest binds each
 *   document with, under the file's `rosters`, `matchers` and `closed`, as a served file's write is loaded
 *   (runtime/write/flight.ts loadWrite), the values its declaration bound and the array members a document supplies
 *   facts for (served/forms.ts ServedChange `bound`, `members`), which a document is read as a call of it by;
 * - `borrow` (ServedBorrow), the apply's first statement after BEGIN;
 * - `cut`: one query of the opening, over the stages, of each document's keys of every mutable or upkeep unit the load
 *   writes (a sealed one's aside), answering the least document a key of which an earlier document writes too, which
 *   the apply ends before (its documents before it committed, it and those after it its caller's next apply);
 * - `creates`: the session's temporary tables beside the stages, each CREATE ... IF NOT EXISTS, emptied at COMMIT: each
 *   inserted relation's added twin (load/types.ts Twin), the load's refusals and each refill's delta (RefillDelta);
 * - `truncate`: one statement dropping every stage's rows of documents from its one parameter, `$1`, a DocOrdinal, on.
 *
 * Every statement an apply may send more than once a session is named (Prepared).
 */
export interface ServedLoadForm
	extends Parts<
		ServedLoadStage,
		ServedCheck,
		NonEmptyReadonlyArray<Prepared<EmittedText>>,
		Prepared<EmittedText>,
		ServedCheck
	> {
	readonly write: ServedWrite
	readonly bound: ReadonlyMap<string, ParamValue>
	readonly members: ReadonlyArray<ArrayMember>
	readonly borrow: ServedBorrow
	readonly cut: Prepared<EmittedText>
	readonly creates: ReadonlyArray<EmittedText>
	readonly truncate: Prepared<EmittedText>
}

/**
 * A load file: a loaded member compiled per installation (the module's doc), its forms by its fill contexts
 * (`variants`, ServedLoadForm), of which a runner applies the one the apply's claims hold, as a call takes the variant
 * its Db's claims hold, and beside them what every form shares:
 *
 * - `login`, `member`, `fingerprint`, `schema`, `sla`: the login and loaded member it compiles, the snapshot it was
 *   compiled under, which a runner refuses a file of another snapshot by, the PostgreSQL schema of the login's base and
 *   the login's SLA (served/forms.ts ServedFile `sla`), which a runner sizes its applies by;
 * - `claims` and `contexts`: the statement entering the apply's claims, as the owner, the claims of a Db transaction's
 *   prologue alone (deploy/ledger/ledger.ts enteredClaims, its parameters `claimSettings` and `claimArrays` its $1 and
 *   $2), and the contexts of the login's one role (ServedContext), whose fields' claims it sets, encoded as a call of the
 *   role's encodes them, so every statement of the apply reads its contexts as a call does; `refusals`, the role's
 *   classifier (ServedRefusals), which names the law of each refusal a check answers;
 * - `rosters`, `matchers`, `closed`: what each form's write is loaded under, as a served file's (served/forms.ts
 *   ServedFile);
 * - `lift` and `reguard`: the data-step bracket (physical/ddl/immutable.ts dataStepBracket) before the apply's writes and
 *   after them;
 * - `savepoint` and `rollback`: the savepoint a prefix pass rolls back to, and its rollback.
 */
export interface ServedLoad {
	readonly login: string
	readonly member: string
	readonly fingerprint: SchemaFingerprint
	readonly schema: string
	readonly sla: Sla
	readonly claims: Prepared<EmittedText>
	readonly contexts: ReadonlyArray<ServedContext>
	readonly refusals: ServedRefusals
	readonly rosters: ReadonlyMap<HeldName, RosterCodes>
	readonly matchers: ServedMatchers
	readonly closed: ReadonlyMap<string, ClosedRows>
	readonly variants: Variants<ServedLoadForm>
	readonly lift: ReadonlyArray<EmittedText>
	readonly reguard: ReadonlyArray<EmittedText>
	readonly savepoint: EmittedText
	readonly rollback: EmittedText
}
