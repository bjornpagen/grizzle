/**
 * A load program as its load file holds it (lane BULK-H): what `grizzle generate` writes to
 * `<migrations>/<schema>/loads/<login>.<member>.json` for each loaded member of a login's workload (workload loaded,
 * load/types.ts), what `grizzle check` compiles again and holds the committed file to, byte for byte, and what the
 * login's runner (adapter/load/run.ts) sends: per form, its stages' COPYs and the call of its apply, one installed
 * function whose body is the compiled Load (load/types.ts, load/body.ts), and beside them what the runner binds
 * documents with, the member's per-call served write (ServedWrite), whose stages a load's ingest (load/ingest.ts) COPYs
 * every document's rows into, under the load's own COPY texts.
 *
 * @module
 */
import type { HeldName } from "#compiler/core/identity.ts"
import type { SchemaFingerprint } from "#compiler/core/ids.ts"
import type { Prepared } from "#compiler/core/prepared.ts"
import type { Sla } from "#compiler/core/sla.ts"
import type { RosterCodes } from "#compiler/ir/cells.ts"
import type { ClosedRows } from "#compiler/ir/rel.ts"
import type { KeyRead } from "#compiler/load/ingest.ts"
import type { ServedWrite } from "#compiler/runtime/write/flight.ts"
import type { ArrayMember } from "#compiler/runtime/write/members.ts"
import type { ServedMatchers } from "#compiler/scalar/regex/matcher.ts"
import type { ServedContext, ServedPrologue, ServedRefusals } from "#compiler/served/forms.ts"
import type { Variants } from "#compiler/served/variants.ts"
import type { CutKeyRead } from "#compiler/load/compile.ts"
import type { EmittedText } from "#compiler/sql/ast.ts"
import type { ParamValue } from "#compiler/types/core/phantom.ts"

/**
 * A stage of a load file (load/types.ts Stage): its name, the stage of the member's served write of that name
 * (ServedWrite `stages`, whose fills encode a document's rows into it), its input as a refusal names it, and its COPY,
 * which admits every row (load/stage.ts LoadStage `copy`), the load's guards holding each document to what a call's
 * COPY checks, into the table the form's `open` made.
 */
export interface ServedLoadStage {
	readonly stage: string
	readonly input: string
	readonly copy: EmittedText
	/** How each insert's key reads the stage's rows (load/ingest.ts KeyRead), which ingest counts a document's credit
	 * map bytes by (BoundDocument `mapBytes`). */
	readonly keys: ReadonlyArray<KeyRead>
	/** How the cut's keys read the stage's rows (load/compile.ts CutKeyRead): each unit a load's documents may share a key
	 * of, and the stage columns of its key, by which a runner skips a refused document's later sharers. */
	readonly cutKeys: ReadonlyArray<CutKeyRead>
}

/**
 * A loaded member compiled for one set of its fill contexts (served/variants.ts Variants), as a ChangeSet's per-call
 * variants are (served/forms.ts ServedVariants), its apply one function of the installation (physical/ddl/load-apply.ts,
 * its body load/body.ts applyBlock): `stages` (ServedLoadStage), each COPYed into once an apply; `open`, the call of
 * the variant's open, which makes its session tables once a session; `apply`, the call of its apply, one statement after
 * the COPYs, its parameters the input's count of documents (`$1`, int4), the file's `fingerprint` (`$2`, text), which
 * its admission refuses a file of another snapshot by, and `reserve` (`$3`, int8), the entries of the server's lock
 * table its transaction holds beside its borrows (load/project.ts loadReserve), which its borrow hands the borrow
 * function, answering one row: how the apply ended, the first document it did not write and the least refused
 * document's refusals (`__end`, `__at`, `__refusals`). Beside them `write`, `bound` and `members`: the member's per-call
 * served write (ServedWrite), which a load's ingest binds each document with, under the file's `rosters`, `matchers`
 * and `closed`, as a served file's write is loaded (runtime/write/flight.ts loadWrite), the values its declaration bound
 * and the array members a document supplies facts for (served/forms.ts ServedChange `bound`, `members`).
 */
export interface ServedLoadForm {
	readonly write: ServedWrite
	readonly bound: ReadonlyMap<string, ParamValue>
	readonly members: ReadonlyArray<ArrayMember>
	readonly stages: ReadonlyArray<ServedLoadStage>
	readonly open: Prepared<EmittedText>
	readonly apply: Prepared<EmittedText>
	readonly reserve: number
	/** The entries of the server's lock table an apply holds: its `reserve` and one lock for each unit its borrow takes
	 * (write/borrow/apply.ts borrowedUnits), which its runner holds to the server's max_locks_per_transaction before
	 * it sends any document (LoadLocksShort). */
	readonly entries: number
}

/**
 * A load file: a loaded member compiled per installation (the module's doc), its forms by its fill contexts
 * (`variants`, ServedLoadForm), of which a runner applies the one the apply's claims hold, as a call takes the variant
 * its Db's claims hold, and beside them what every form shares:
 *
 * - `login`, `member`, `fingerprint`, `schema`, `sla`: the login and loaded member it compiles, the snapshot it was
 *   compiled under, which each apply hands its admission, the PostgreSQL schema of the login's base and the login's SLA
 *   (served/forms.ts ServedFile `sla`), which a runner sizes its applies by;
 * - `claims` and `contexts`: the statement entering the apply's claims, the claims of a Db transaction's prologue alone
 *   (deploy/ledger/ledger.ts enteredClaims, its parameters `claimSettings` and `claimArrays` its $1 and $2), and the
 *   contexts of the login's one role (ServedContext); `refusals`, the role's classifier (ServedRefusals), which names
 *   the law of each refusal an apply answers;
 * - `rosters`, `matchers`, `closed`: what each form's write is loaded under, as a served file's (served/forms.ts
 *   ServedFile);
 * - `call`: the replay of a refused document, a transaction of its own after the apply commits, as the one call the
 *   per-call path would make of it (ServedLoadCall), which names its refusal as that call's.
 */
/**
 * A transaction control a load sends (SET CONSTRAINTS): a utility statement,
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
	readonly claims: Prepared<EmittedText>
	readonly contexts: ReadonlyArray<ServedContext>
	readonly refusals: ServedRefusals
	readonly rosters: ReadonlyMap<HeldName, RosterCodes>
	readonly matchers: ServedMatchers
	readonly closed: ReadonlyMap<string, ClosedRows>
	readonly variants: Variants<ServedLoadForm>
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
