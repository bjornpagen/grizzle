/**
 * A load (lane BULK-SET, Bjorn 2026-12-13 d-window and d-build): a set-based bulk apply of one load program's documents,
 * built on the data-step machinery, which the next bulk load of an installation runs in a window that holds the store
 * alone. One apply, one transaction:
 *
 * 1. its borrow: one lock per unit the program writes, exclusive (`Load.units`), so no per-key lock is taken;
 * 2. its stages: each input of the program (a relation parameter, a member's slot, its filled rows) is COPY'd into its
 *    stage (`Stage`, COPY step 2's temporary table of the session, emptied at COMMIT), the apply's documents' inputs
 *    concatenated in document order, every row carrying its document's ordinal in the apply (`DocOrdinal`, the witness
 *    serial order) beside the row's ordinal the per-call statements read (`stageOrdinals`);
 * 3. the data-step bracket (physical/ddl/immutable.ts dataStepBracket): guards lifted, and no capture and no judge for
 *    any relation the apply writes, its checks holding every law instead;
 * 4. its cut: the least document that writes a key of a mutable or upkeep unit an earlier document of the apply writes
 *    (sealed units aside, whose repeats insert nothing), before which the apply ends, so every stored row changes at
 *    most once in it; then its pre-insert checks (`StageGuard`): each native constraint the inserts could trip (CHECK, domain, key, reference),
 *    checked over the stages first, so no native fires inside an apply (one that does is a defect, the apply aborted);
 * 5. a SAVEPOINT, then its strata (`LoadStratum`), the per-call program's own insert statements over the stages, an
 *    exact repeat of a stored row or of an earlier document's (a sealed unit's among them) inserting nothing, each
 *    inserted row's key recorded in its relation's added twin and credited to the least document stating it, by its
 *    key's lineage to its stage (`RowLineage`);
 * 6. its refills (`SetRefill`): each stored relation the program's relations reach made its definition's rows at the
 *    keys the apply touched (physical/ddl/refill.ts refillOf, restricted), in the judge's upkeep order, each changed key
 *    credited to the least document deriving it;
 * 7. its checks (`SetCheck`): every law the per-call judge holds the program's writes to, the judge's own probes, each
 *    document judged against the store and the documents before it (the witness prefix), answering the documents that
 *    violate a law;
 * 8. where a check answers a document, the least, d: ROLLBACK TO the savepoint, the stages' rows of documents d and
 *    after dropped, steps 5-6 run again over the documents before d alone (each passed its checks against its prefix
 *    already); then the bracket's reguard and COMMIT. So an apply runs at most two passes, and documents after a refused
 *    one are the caller's next apply.
 *
 * Its outcome (`ApplyOutcome`) is every document applied, or the least document it refused, with the law that refused
 * it and a witness, the documents before it applied and those after it not. Equality with the per-call served path (the same final store, modulo
 * server instants, and the same refusals, for any batch) is held by the proof harness (test/pg/load).
 *
 * @module
 */
import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { nominal } from "#compiler/core/brand.ts"
import type { InputKey } from "#compiler/core/certificate.ts"
import type { ProgramName } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import type {
	Dml,
	Expr,
	Insert,
	ObjectName,
	OperandSelect,
	Select,
	StageCheck,
	StageCopy,
	StagedRead
} from "#compiler/sql/ast.ts"
import { stageDocument, stageOrdinal } from "#compiler/sql/print.ts"

declare const docOrdinalBrand: unique symbol

/**
 * A document's place in one apply, from 0: the order of the documents its caller hands the apply, the serial order the
 * apply is proved equal to the per-call path in (the witness order). Two documents of one apply never share one.
 */
export type DocOrdinal = number & { readonly [docOrdinalBrand]: true }

/** A DocOrdinal minted from a document's index in its apply's input (unchecked: the caller's index is one). */
export const docOrdinal = nominal<number, DocOrdinal>()

/**
 * The columns every stage holds beside its input's own, by their names in the stage, as the stage's DDL names them
 * (sql/print.ts stageDocument, stageOrdinal, the one statement of each name): `document`, the row's document's ordinal
 * (DocOrdinal), and `row`, the row's ordinal in the apply's concatenation of the input, document-major, from 1, the
 * ordinal the per-call statements read a stage by. A row of a stage names its document.
 */
export const stageOrdinals = { document: stageDocument, row: stageOrdinal } as const

/** A column of a stage past its ordinals: one field of its input, by its column's name and type. */
export interface StageColumn {
	readonly name: string
	readonly type: TypeRef
}

/**
 * The stage of one input of a load program (a relation parameter, a member's slot, its filled rows; `input`, its label):
 * the temporary table (`table`) the apply COPYs the input's rows into, its ordinals (`stageOrdinals`) then `columns`, as
 * COPY step 2 stages the input of a call; a field the program's relations generate (a digest among them) is no column
 * of a stage, the inserts computing it as the per-call path does.
 */
export interface Stage {
	readonly input: string
	readonly table: ObjectName
	readonly columns: NonEmptyReadonlyArray<StageColumn>
}

/**
 * What a stage column holds (LoadStage `fields`): a field of the input's relation, by its name (`field`), or a column
 * grizzle draws for a law of it that no field states, a counted family's index among them, by its column's name
 * (`lawColumn`), which no field lookup names.
 */
export type StageField =
	| { readonly kind: "field"; readonly field: string }
	| { readonly kind: "lawColumn"; readonly column: string }

/**
 * A load's stage of one input as its compile reads it (Stage, with what its checks read): the input it stages (`of`),
 * each column of it, a field or a law's drawn column (StageField), with its staged read (`fields`), the checks a call's COPY admits each row by (`checks`),
 * which a load's pre-insert guards hold its documents to instead, and its COPY (`copy`), which admits every row.
 */
export interface LoadStage extends Stage {
	readonly of: InputKey
	readonly fields: NonEmptyReadonlyArray<{ readonly of: StageField; readonly read: StagedRead }>
	readonly checks: ReadonlyArray<StageCheck>
	readonly copy: StageCopy
}

/**
 * Where a row an insert writes comes from in one stage (LoadInsert `lineage`): the stage's table (`stage`) and, per
 * column, its value as an expression over that stage's row, aliased `s` (a stage column, a constant, or a deterministic
 * expression over the row's columns, a key generation's digest among them): each primary key column (`key`, the apply's
 * instant out of it), and each other column the insert writes that traces to the same row (`columns`; one that does
 * not is absent). A check reads which documents state a key by it, the least load_document among the stage's rows whose
 * values equal the key's, and judges a row's CHECKs over the stage by `columns`. A load some relation's key of which
 * reaches no stage, or two, does not compile (an internal error naming the relation and column).
 */
export interface RowLineage {
	readonly relation: string
	readonly stage: ObjectName
	readonly key: NonEmptyReadonlyArray<{ readonly column: string; readonly value: Expr }>
	readonly columns: ReadonlyArray<{ readonly column: string; readonly value: Expr }>
}

/**
 * A relation's added twin (LoadInsert `added`): a temporary table of the session, emptied at COMMIT, one row per key an
 * apply inserted into the relation: `load_document` (stageOrdinals `document`), the least document stating it, by its
 * insert's RowLineage, then the key (`key`, its columns as the relation stores them, generated ones among them), its
 * primary key, beside an index on load_document. The load statement that inserts the rows fills it.
 */
export interface Twin {
	readonly table: ObjectName
	readonly key: NonEmptyReadonlyArray<StageColumn>
}

/**
 * One relation's insert of a load statement (LoadStatement `inserts`): the relation, its added twin (`added`) and its
 * key's lineage (`lineage`), which names the documents that state each inserted key.
 */
export interface LoadInsert {
	readonly relation: string
	readonly added: Twin
	readonly lineage: RowLineage
}

/**
 * The other inserts of the statement an admitted insert is of (load/checks.ts loadAdmits `statement`), by their installed tables
 * (nameKey): one stated `before` it in the WITH that states it, its CTE (`cte`) and, by each installed column of its
 * table, the name its RETURNING gives that column's value (`returns`); or one it cannot read (`unread`), stated after it
 * or at another WITH of the statement. A data-modifying CTE's rows are seen by no other part of its statement but through its RETURNING, while the
 * per-call statement's immediate references fire at the statement's end, past every insert of it, so an admit that read
 * the stored table alone would refuse a row whose target the same statement inserts.
 */
export type StatementInserts = ReadonlyMap<
	string,
	| { readonly kind: "before"; readonly cte: string; readonly returns: ReadonlyMap<string, string> }
	| { readonly kind: "unread" }
>

/**
 * One statement of a stratum: a per-call program's statement over the stages in the load's form (load/stage.ts): each
 * staged read its input's normal form, the first document winning an exact repeat; every refusal guard folded to false;
 * each insert ON CONFLICT DO NOTHING, RETURNING the relation's key as inserted into its twin, credited to the least
 * document by its lineage. One statement may insert into several relations (`inserts`), as its per-call statement does.
 */
export interface LoadStatement {
	readonly statement: Dml
	readonly inserts: ReadonlyArray<LoadInsert>
	/** Whether a refusal site of it records into the load's refusals (load/stage.ts loadRefusals, loadRefusalsCheck). */
	readonly refusals: "recorded" | "none"
}

/**
 * A stratum of an apply: statements no two of which read each other's rows, each after every stratum whose rows it
 * reads (a reference's target before its referrer), in the per-call program's order.
 */
export interface LoadStratum {
	readonly statements: NonEmptyReadonlyArray<LoadStatement>
}

/**
 * The table an apply's refill of one stored relation writes its net change to (SetRefill `delta`), a temporary table of
 * the session emptied at COMMIT: per stored key the refill inserted, changed or removed, the least document deriving it,
 * so a check reads the stored relation at a document as its per-call upkeep had kept it by then.
 */
export interface RefillDelta {
	readonly table: ObjectName
	readonly columns: NonEmptyReadonlyArray<StageColumn>
}

/**
 * A stored relation's refill over an apply's touched keys (physical/ddl/refill.ts refillOf, restricted), its two
 * `statements`, sent in their order, which load/derive.ts states once where it builds the refill: the removal, which computes the relation's derived rows at those keys once, staging them into `staged`,
 * and deletes the rows the refill drops, recording them in `delta`; then the addition, the MERGE of the staged rows, which
 * makes the relation's rows at those keys its definition's and records the rest of its net change in `delta`. The
 * removal's statement ends before the addition's begins, so a unique key a dropped row held is free when the MERGE
 * writes.
 */
export interface SetRefill {
	readonly relation: string
	readonly statements: readonly [removal: Insert, addition: Insert]
	readonly delta: RefillDelta
	readonly staged: RefillDelta
	/**
	 * Once both statements have ended, each document's bytes of each side of the refill's change as a map holds them
	 * (load/visible.ts entryBytes): rows (load_document, load_side, bytes), which the runner decides the apply by,
	 * fitting, cut again or refusing a document as InputTooLarge `derived` (core/wire.ts derivedFit).
	 */
	readonly measure: Select
}

/**
 * The columns a check of an apply answers, one row per refusal, by what refuses (`answers`): `native`, a constraint
 * PostgreSQL holds (a CHECK, a domain, a key, a reference), as its error names it: `document` (DocOrdinal), its
 * SQLSTATE `state`, the table that owns it `owner`, its `constraint` and the violating row's canonical text `witness`;
 * or `law`, grizzle's own refusal as the per-call path raises it (write/refusal.ts): `document`, its `state`, its law
 * object `constraint` and its `detail`, which the per-call classifier reads by its state. A check answers no row where
 * every document keeps what it holds.
 */
export const refusalColumns = {
	native: ["document", "state", "owner", "constraint", "witness"],
	law: ["document", "state", "constraint", "detail"]
} as const

/** What a check's refusals are (refusalColumns): a native constraint's, or grizzle's own law's. */
export type Answers = keyof typeof refusalColumns

/**
 * A pre-insert check (Load `guards`): what an apply's inserts could trip, read over the stages before any insert,
 * answering each refusal in its layout (`answers`, refusalColumns).
 */
export interface StageGuard {
	readonly answers: Answers
	readonly query: OperandSelect
}

/**
 * A check over an apply's writes (Load `checks`): the per-call judge's probe of its laws, or a recorded refusal site's
 * read, read after the inserts and refills, each document judged against the store and the documents before it,
 * answering each refusal in its layout (`answers`, refusalColumns).
 */
export interface SetCheck {
	readonly answers: Answers
	readonly query: OperandSelect
}

/**
 * A load program's set-based apply, compiled per installation (the module's doc): the units it borrows, one lock each,
 * its stages, its pre-insert checks (`guards`), its strata in order, its refills in the judge's upkeep order and its
 * checks in law order.
 */
export interface Load {
	readonly program: ProgramName
	readonly units: NonEmptyReadonlyArray<string>
	readonly stages: NonEmptyReadonlyArray<Stage>
	readonly strata: NonEmptyReadonlyArray<LoadStratum>
	readonly guards: ReadonlyArray<StageGuard>
	readonly refills: ReadonlyArray<SetRefill>
	readonly checks: ReadonlyArray<SetCheck>
}

/** One refusal of a document, by its layout (refusalColumns): a native constraint's, or grizzle's own law's. */
export type Refusal =
	| {
			readonly kind: "native"
			readonly state: string
			readonly owner: string
			readonly constraint: string
			readonly witness: string
	  }
	| {
			readonly kind: "law"
			readonly state: string
			readonly constraint: string
			readonly detail: string
	  }

/**
 * A document an apply refused: its ordinal and the refusals its set-based checks answered for it, which decide that it
 * is the apply's least refused document. They do not decide its law: the apply replays the document's own per-call
 * call over the documents before it, and the error that call raises, classified as the served path classifies it, is
 * the refusal its caller sees; a replay that succeeds is a defect naming these refusals' checks.
 */
export interface DocRefusal {
	readonly document: DocOrdinal
	readonly refusals: NonEmptyReadonlyArray<Refusal>
}

/**
 * What an apply did: `applied`, every document's rows stored (`documents`, how many); `ended`, the documents before
 * `applied` stored and none after, because document `applied` writes a key of a mutable or upkeep unit an earlier
 * document of the apply writes, so it begins its caller's next apply (no document is refused); or `refused`, its least
 * document that violates a law (DocRefusal), every document before it stored and none after it, which its caller applies
 * next.
 */
export type ApplyOutcome =
	| { readonly kind: "applied"; readonly documents: number }
	| { readonly kind: "ended"; readonly applied: DocOrdinal }
	| { readonly kind: "refused"; readonly refusal: DocRefusal }
