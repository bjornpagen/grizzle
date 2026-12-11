/** What the properties of drift-proofs.test.ts read: its spaces, models and helpers. */

import { defined, nonEmpty } from "@bjornpagen/testing/assert"
import { element, type Gen, int, steeredAt } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Record as Rec, Result } from "effect"
import type { DriftMismatch, ProofRow } from "#adapter/admission/drift.ts"
import type {
	BatchFailure,
	InputTooLarge,
	ServerError,
	StatementTooLarge
} from "#adapter/errors/failures.ts"
import { type MigrationSession, proofsStage } from "#adapter/migrate/session.ts"
import { type ApartFailure, oneShotStatement, sentAnswer } from "#adapter/wire/batch.ts"
import { textArrayParam } from "#compiler/codec/recordset.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { ProofStatements } from "#compiler/deploy/ledger/ledger.ts"
import type { DeploySnapshot } from "#compiler/deploy/snapshot/types.ts"
import { levelsRoot } from "#compiler/deploy/snapshot/types.ts"
import { innerIdent, parseIdent, qualifiedIdent } from "#compiler/physical/obligations/graph.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, natural } from "#compiler/public/fields.ts"
import {
	contained,
	mutable,
	on,
	pred,
	relation,
	schema,
	select,
	type Statement,
	unit
} from "#compiler/public/schema.ts"
import { firstCodes } from "#test/support/compile.ts"
import { triggerDisabled } from "#test/support/drift/hand-change.ts"
import { mutable as mutableDesc } from "#test/support/fixtures/ir/desc.ts"
import { atName } from "#test/support/kernel/naming.ts"
import {
	type DeploySubject,
	draftChain,
	fromEmpty,
	noDeclarations
} from "#test/support/migrate/kit.ts"
import { testSql } from "#test/support/sql.ts"
import { shopV1, shopV2, shopV3, shopV3Declared } from "#test/support/unit/deploy/schemas.ts"

/**
 * The shop's versions, each over the one before (flights.fixtures.ts), its second with Account open beside Task in
 * their unit: a write changes it, so Task's containment in it is probed by Task's account, through an index over it,
 * the one index a version of the shop holds beyond its keys (laws/model/plan.ts ReverseProbe: into a target no write
 * changes, a reference reads no index of its source).
 */
export const versions = [
	[shopV1, noDeclarations],
	[{ ...shopV2, statements: [...shopV2.statements, mutableDesc("Account")] }, noDeclarations],
	[shopV3, shopV3Declared]
] as const

/**
 * A hand edit of an object no migration changed, made outside any migration once its proof stands: a column added to a
 * table, an index dropped, a CHECK constraint dropped, or a trigger disabled.
 */
const handEdits = [
	"a column added",
	"an index dropped",
	"a check dropped",
	"a trigger disabled"
] as const
type HandEdit = (typeof handEdits)[number]

/**
 * A case: a history of the shop's first `versions` versions, then `edit` of the `k`-th object its last version holds of
 * the edit, a version that holds one (`editable`).
 */
interface ProofCase {
	readonly versions: number
	readonly edit: HandEdit
	readonly k: number
}

const caseGen: Gen<ProofCase> = (source) => {
	const [edit, held] = source.draw(element(editable))
	return { versions: source.draw(element(held)), edit, k: source.draw(int(0, 999)) }
}

export type ProofFeature =
	| "the first version"
	| "a version over another"
	| "nothing changed"
	| `hand edit: ${HandEdit}`

/** A case of `edit` over a history of one of the versions `held` admits, drawn among them. */
const editCase =
	(
		edit: HandEdit,
		held: (versions: Arr.NonEmptyReadonlyArray<number>) => ReadonlyArray<number>
	): Gen<ProofCase> =>
	(source) => {
		const versions = nonEmpty(
			held(
				defined(
					Arr.findFirst(editable, ([e]) => e === edit).pipe(Option.getOrUndefined),
					`the versions holding an object of ${edit}`
				)[1]
			),
			`a history of the shop holding an object of ${edit}`
		)
		return { versions: source.draw(element(versions)), edit, k: source.draw(int(0, 999)) }
	}

/**
 * Each feature with the cases that reach it: every case migrates its first version and finds nothing changed after
 * each version's migrate; a case of a history of two versions or more migrates a version over another, a hand edit's
 * own case over a history that holds an object of it. The steered phase reaches each by construction.
 */
const proofAims = {
	"the first version": caseGen,
	"a version over another": editCase("a column added", (held) => Arr.filter(held, (n) => n > 1)),
	"nothing changed": caseGen,
	"hand edit: a column added": editCase("a column added", (held) => held),
	"hand edit: an index dropped": editCase("an index dropped", (held) => held),
	"hand edit: a check dropped": editCase("a check dropped", (held) => held),
	"hand edit: a trigger disabled": editCase("a trigger disabled", (held) => held)
} as const satisfies { readonly [S in ProofFeature]?: Gen<ProofCase> }

/** The features every case requires, each aimed at (proofAims). */
export const proofSituations: Arr.NonEmptyReadonlyArray<ProofFeature> = nonEmpty(
	Rec.keys(proofAims),
	"the proof situations"
)

/** A case: drawn, and while a feature is pending one constructed to reach it (proofAims). */
export const proofSpace = steeredAt(caseGen, proofAims)

/** The proofs' rows as the drift check reads them, by the proofs' rows statement on the migration session. */
export const proofRowsOf = (
	m: MigrationSession,
	statements: ProofStatements
): Effect.Effect<ReadonlyArray<ProofRow>, ApartFailure | ServerError> =>
	Effect.flatMap(m.apart([oneShotStatement(statements.rows.text, [])]), (answers) =>
		sentAnswer(answers, 0).pipe(
			Result.map((outcome) =>
				Arr.map(outcome.rows, ([object, ddl, description]) => ({
					object: defined(object, "a proof's object"),
					ddl: defined(ddl, "a proof's digest"),
					description: defined(description, "a proof's description")
				}))
			),
			Effect.fromResult
		)
	)

/** The proofs replaced by `rows`, in a transaction of their own, as a migrate records them. */
export const proofsHeld = (
	m: MigrationSession,
	statements: ProofStatements,
	rows: ReadonlyArray<ProofRow>
): Effect.Effect<void, BatchFailure | InputTooLarge | StatementTooLarge> =>
	m.transaction(
		Arr.map(
			[
				oneShotStatement(statements.clear.text, []),
				oneShotStatement(
					statements.record.text,
					Arr.map(statements.record.bind(rows), textArrayParam)
				)
			],
			(statement) => ({ stage: proofsStage, statement })
		)
	)

/**
 * A hand edit's statement, and the one mismatch the drift check finds of it: its kind and the manifest identity of the
 * object its described fact is about (recorded-drift.fixtures.ts describedObject).
 */
interface MadeEdit {
	readonly sql: string
	readonly kind: DriftMismatch["kind"]
	readonly object: string
}

const qualified = (schema: string, name: string): string =>
	`${quoteIdent(schema)}.${quoteIdent(name)}`

/**
 * `edit` of the `k`-th object of `snapshot`'s schema it may be made of, in install order: the edit's statement and the
 * mismatch it leaves, by the identity the drift check reads of its fact's object (adapter/admission/drift.ts
 * descriptionRead); none where the snapshot holds no such object.
 */
export const madeEdit = (
	snapshot: DeploySnapshot,
	edit: HandEdit,
	k: number
): Option.Option<MadeEdit> => {
	const schema = levelsRoot(snapshot.levels).schema
	const objects = snapshot.manifest.objects
	const parsed = Arr.map(objects, (o) => ({ object: o, ident: parseIdent(o.ident) }))
	const edits: { readonly [E in HandEdit]: () => ReadonlyArray<MadeEdit> } = {
		"a column added": () =>
			Arr.flatMap(parsed, ({ object, ident }) =>
				object.kind === "table" && ident.kind === "table" && ident.schema === schema
					? [
							{
								sql: `ALTER TABLE ${qualified(schema, ident.name)} ADD COLUMN "__by_hand" integer`,
								kind: "unexpected" as const,
								object: innerIdent("column", schema, ident.name, "__by_hand")
							}
						]
					: []
			),
		"an index dropped": () =>
			Arr.flatMap(parsed, ({ object, ident }) =>
				object.kind === "index" && ident.kind === "index" && ident.schema === schema
					? [
							{
								sql: `DROP INDEX ${qualified(schema, ident.name)}`,
								kind: "missing" as const,
								object: qualifiedIdent("index", schema, ident.name)
							}
						]
					: []
			),
		"a check dropped": () =>
			Arr.flatMap(parsed, ({ object, ident }) =>
				object.kind === "check" && ident.kind === "constraint" && ident.schema === schema
					? [
							{
								sql: `ALTER TABLE ${qualified(schema, ident.relation)} DROP CONSTRAINT ${quoteIdent(ident.name)}`,
								kind: "missing" as const,
								object: innerIdent("constraint", schema, ident.relation, ident.name)
							}
						]
					: []
			),
		"a trigger disabled": () =>
			Arr.flatMap(parsed, ({ ident }) =>
				ident.kind === "trigger" && ident.schema === schema
					? [
							{
								sql: triggerDisabled({ schema, name: ident.relation }, ident.name),
								kind: "differs" as const,
								object: innerIdent("trigger", schema, ident.relation, ident.name)
							}
						]
					: []
			)
	}
	const made = edits[edit]()
	return Option.fromUndefinedOr(made[k % Math.max(made.length, 1)])
}

/**
 * Each hand edit, with the counts of the shop's first versions whose last holds an object of it (madeEdit), read off the
 * shop drafted once, under one schema's name: the objects an edit may be made of are a snapshot's kinds and identities
 * within its schema, whatever schema a case drafts it under. Task's WeightNonNegative, the shop's one CHECK of a table,
 * stands in its second version alone (shopV3 drops it with Task.weight), so a CHECK is dropped over two versions; a
 * history whose last version holds no object of an edit is no case of it.
 */
const editable: Arr.NonEmptyReadonlyArray<readonly [HandEdit, Arr.NonEmptyReadonlyArray<number>]> =
	(() => {
		const drafted = draftChain(
			Arr.map(versions, ([desc, declared]) => ({
				desc,
				options: { schema: atName("proofs"), logins: [], extensions: [], codes: firstCodes },
				declared
			})),
			fromEmpty
		)
		return Arr.map(
			handEdits,
			(edit) =>
				[
					edit,
					nonEmpty(
						Arr.flatMap(drafted, (g, at) =>
							Option.isSome(madeEdit(g.snapshot, edit, 0)) ? [at + 1] : []
						),
						`a version of the shop holding an object of ${edit}`
					)
				] as const
		)
	})()

/** The statement of a hand edit as the migration session sends it, in a step of its own. */
export const editStatement = (made: MadeEdit) => oneShotStatement(testSql(made.sql), [])

/**
 * The laws over one relation on both sides, or over two, each the one law of a schema of its own: a selection of a
 * relation contained in another selection of it, which the rule judge holds (qti's Track srclang: a `track` whose
 * `kind` attribute is `subtitles` carries a `srclang` one, two rows of Attribute); a relation contained in its own key,
 * a foreign key referencing its own table; and a selection of one relation contained in a selection of another, which
 * the judge holds over two tables.
 */
export const readLaws = [
	"a selection in another of its relation",
	"a relation in its own key",
	"a selection in another relation's"
] as const
export type ReadLaw = (typeof readLaws)[number]

/** A document's attributes, each by its element's start and its name. */
const Attribute = relation("Attribute", { doc: int4, start: int4, name: int4 }, [
	"doc",
	"start",
	"name"
])

/** A document's elements, each by its start, with its parent's start and its kind. */
const Element = relation("Element", { doc: int4, start: int4, parent: int4, kind: int4 }, [
	"doc",
	"start"
])

/** Each law of readLaws over Attribute and Element. */
const readStatements: { readonly [L in ReadLaw]: Statement } = {
	"a selection in another of its relation": contained(
		on(
			select(Attribute, (a) => Logic.eq(a.name, 1)),
			"doc",
			"start"
		),
		on(
			select(Attribute, (a) => Logic.eq(a.name, 2)),
			"doc",
			"start"
		)
	),
	"a relation in its own key": contained(on(Element, "doc", "parent"), on(Element, "doc", "start")),
	"a selection in another relation's": contained(
		on(
			select(Attribute, (a) => Logic.eq(a.name, 1)),
			"doc",
			"start"
		),
		on(
			select(Element, (e) => Logic.eq(e.kind, 2)),
			"doc",
			"start"
		)
	)
}

/** The schema of Attribute and Element under `law` alone. */
export const readSchema = (law: ReadLaw) =>
	schema("Read", [Attribute, Element], [readStatements[law]])

/** The facts S names, open inside the unit of their t. */
const Named = relation("T", { t: natural }, ["t"])
/** S's rows, each by s, with the n whose predecessor names a t. */
const Naming = relation("S", { s: int4, n: natural }, ["s"])

/**
 * The schemas whose every object's replay builds alone (drift-proofs.test.ts eachObjectReplaysAloneWithWhatItIsCreatedAfter):
 * the shop's first two versions, each migrated from nothing, and S's pred(n) contained in T, which a write changes. A
 * pred term into a target a write changes is its foreign key from S's generated column of pred(n) (laws/model/plan.ts
 * targetDischarge, Unjudged `pred`), and the foreign key's reverse probes read an index over that law column alone,
 * which no UNIQUE serves (laws/model/plan.ts ReverseProbe: into a closed target, none).
 */
export const replaySchemas = [
	"the shop's first version",
	"the shop's second version",
	"a law column"
] as const
export type ReplaySchema = (typeof replaySchemas)[number]

/** Each schema of replaySchemas. */
export const replayed: { readonly [S in ReplaySchema]: DeploySubject } = {
	"the shop's first version": shopV1,
	"the shop's second version": shopV2,
	"a law column": schema(
		"Named",
		[Named, Naming],
		[
			contained(on(Naming, pred("n")), on(Named, "t")),
			unit("Fact", { t: natural }, "keyed"),
			mutable(Named)
		]
	)
}
