/** What the property of data-step-recheck.test.ts reads: the schema each case installs, its data step and its oracle. */

import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined } from "@bjornpagen/testing/assert"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { fileSteps } from "#adapter/migrate/apply.ts"
import { type MigrateError } from "#adapter/migrate/errors.ts"
import type { FolderTexts } from "#adapter/migrate/input.ts"
import { dataStepRecheckName, identity } from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { draftedStatements, slotFile, type Step as PlanStep } from "#compiler/deploy/diff/plan.ts"
import { isReviewerGated, isReviewerRecheck, readMeta } from "#compiler/deploy/render/folder.ts"
import { splitStatements } from "#compiler/deploy/render/markers.ts"
import { lawsOfConstraint } from "#compiler/ir/products.ts"
import { type Installation } from "#compiler/physical/install/compile.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	type AnyRelation,
	check,
	contained,
	derived,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import type { PlStatement } from "#compiler/sql/ast.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import type { recheckRows, steps } from "#test/pg/migrate/data-step-recheck.dictionary.ts"
import { heldTransaction, lawsHold, routineScopes } from "#test/support/advice.ts"
import { succeeded } from "#test/support/assert.ts"
import { chunked } from "#test/support/chunked.ts"
import { generatedDraft, type Version } from "#test/support/install-migrate.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import { customDataStep, fromSnapshot, noDeclarations } from "#test/support/migrate/kit.ts"
import { standingOfText, writtenAtDataStepSlot } from "#test/support/migrate/review.ts"
import { installFirst, serverOf } from "#test/support/pg/closed/codes.fixtures.ts"
import { apply, noFurther, openMigrator } from "#test/support/pg/migrate/support.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

export type Step = (typeof steps)[number]

/** A version's change from the first (`versionOf`). */
type Change = "first" | "grown" | "stacked" | "paired" | "raised" | "noted" | "memo" | "widened"

/**
 * A family's rows, every relation closed: Parent, keyed by its family g and p beside a cap, in the unit of g; Toy, a
 * parent's toy t, in the same unit; and Child, keyed by c in the unit of c, of a parent (g, p). Child(g, p) ⊆
 * Parent(g, p) and Toy(g, p) ⊆ Parent(g, p), each a foreign key checked at COMMIT, Parent holding a field neither
 * references.
 *
 * - Childless, each parent no child is of, read across the two units, so its rule is the rule judge's, probed: Child
 *   read under a negation, the side of what a write removes of it, which no served write has of a closed relation, so
 *   no probe reads it (analysis/theory/query.ts probedTouches);
 * - Capped, each child beside its parent's cap, its rule the judge's too: Parent's key pinned by Child, Parent closed,
 *   so no probe reads the rows a write adds to Parent (Cover `fresh`);
 * - Toys, each toy beside its parent's cap, read within the unit of g at the parent, a unit wider than g's, so grizzle
 *   stores it, its key (g, p, t) and its cap past the key: its upkeep reads no row a write removes of Parent or Toy,
 *   and none an UPDATE of Parent's cap gives.
 */
const familyOf = (name: string) => {
	const Parent = relation("Parent", { g: int4, p: int4, cap: int4 }, ["g", "p"])
	const Toy = relation("Toy", { g: int4, p: int4, t: int4 }, ["g", "p", "t"])
	const Child = relation("Child", { c: int4, g: int4, p: int4 }, ["c"])
	const Base = schema(
		name,
		[Parent, Toy, Child],
		[
			contained(on(Child, "g", "p"), on(Parent, "g", "p")),
			contained(on(Toy, "g", "p"), on(Parent, "g", "p")),
			unit("Family", { g: int4 }, "keyed"),
			unit("Kin", { c: int4 }, "keyed")
		]
	)
	const Childless = derived(
		"Childless",
		query(Base).rule((r) => {
			const { g, p } = v(Parent, "parent")
			return r.match(Parent, { g, p }).where(r.not(Child, { g, p })).find({ g, p })
		})
	)
	const Capped = derived(
		"Capped",
		query(Base).rule((r) => {
			const { c, g, p } = v(Child, "child")
			const { cap } = v(Parent, "parent")
			return r.match(Child, { c, g, p }).match(Parent, { g, p, cap }).find({ c, cap })
		})
	)
	const Toys = derived(
		"Toys",
		query(Base).rule((r) => {
			const { g, p, t } = v(Toy, "toy")
			const { cap } = v(Parent, "parent")
			return r.match(Toy, { g, p, t }).match(Parent, { g, p, cap }).find({ g, p, t, cap })
		})
	)
	const Top = schema.extend(
		[Base],
		`${name}_top`,
		[Childless, Capped, Toys],
		[
			check("Childless_none", Childless, (d) => Logic.lt(d.p, 0)),
			check("Capped_within", Capped, (d) => Logic.le(d.c, d.cap))
		]
	)
	return { Parent, Toys, Top }
}

/**
 * The level above a family of its notes and marks (`versionOf`): Note, a relation no rule reads, holding one row, with
 * a field memo; and Mark, a parent's mark v, keyed by m apart from every unit, and Marked, each mark beside its parent
 * at m, read across two units, so its rule, every mark at least 1, is the judge's. A later version gives Note a field
 * tier, whose value a placeholder asks (`grown`), opens Note, `mutable(Note)`, which writes no row (`noted`), widens
 * Note's memo to bigint, a fill no rule reads (`memo`), or widens Mark's v to bigint, a fill Marked's rule reads
 * (`widened`, `markedOf`); or, beside the tier, adds Stacked, each toy of Toys at a cap of at least 1, a stored relation
 * over Toys alone, which the migration creates and fills (`stacked`); or, beside Stacked, Paired, each toy of Stacked
 * beside its parent's cap, a stored relation over Stacked and Parent, closed, so the data step's re-check owes it a
 * refill (`paired`); or, beside the tier, Raised, each toy of Lifted at a cap of at least 2, a stored relation over
 * Lifted alone (`raised`). Lifted,
 * each toy of Toys, is stored over Toys alone in every version (`liftedOf`): no step of a migration writes its rows, the
 * judge keeping them as each refill of Toys ends, so Raised's fill reads it as the refill of Toys leaves it.
 */
const notedOf = (
	name: string,
	family: ReturnType<typeof familyOf>,
	change: Exclude<Change, "widened">
): Version => {
	const Mark = relation("Mark", { m: int4, g: int4, v: int4 }, ["m"])
	const Stacked = derived(
		"Stacked",
		query(family.Top).rule((r) => {
			const { g, p, t, cap } = v(family.Toys, "toy")
			return r.match(family.Toys, { g, p, t, cap }).where(Logic.ge(cap, 1)).find({ g, p, t, cap })
		})
	)
	const Lifted = liftedOf(family)
	const Marking = schema.extend(
		[family.Top],
		`${name}_mark`,
		change === "stacked" || change === "paired" ? [Mark, Lifted, Stacked] : [Mark, Lifted],
		[]
	)
	const Marked = derived(
		"Marked",
		query(Marking).rule((r) => {
			const { m, g, v: mark } = v(Mark, "mark")
			return r.match(Mark, { m, g, v: mark }).match(family.Parent, { g, p: m }).find({ m, mark })
		})
	)
	/** Paired, over Stacked, which Marking holds in the version that adds it (`paired`). */
	const paired = () =>
		derived(
			"Paired",
			query(Marking).rule((r) => {
				const { g, p, t, cap } = v(Stacked, "stacked")
				const { cap: held } = v(family.Parent, "parent")
				return r
					.match(Stacked, { g, p, t, cap })
					.match(family.Parent, { g, p, cap: held })
					.find({ g, p, t, cap: held })
			})
		)
	const Raised = derived(
		"Raised",
		query(Marking).rule((r) => {
			const { g, p, t, cap } = v(Lifted, "lifted")
			return r.match(Lifted, { g, p, t, cap }).where(Logic.ge(cap, 2)).find({ g, p, t, cap })
		})
	)
	const Note: AnyRelation =
		change === "grown" || change === "stacked" || change === "paired" || change === "raised"
			? relation("Note", { n: int4, memo: int4, tier: int4 }, ["n"])
			: change === "memo"
				? relation("Note", { n: int4, memo: int8 }, ["n"])
				: relation("Note", { n: int4, memo: int4 }, ["n"])
	/** Paired, made once and only where the version holds it, so Marks and its reader name the one relation. */
	const Paired = Arr.map(change === "paired" ? [0] : [], paired)
	const Marks = schema.extend(
		[Marking],
		`${name}_marks`,
		change === "raised" ? [Marked, Raised] : [Marked, ...Paired],
		[check("Marked_low", Marked, (d) => Logic.ge(d.mark, 1))]
	)
	const level = schema.extend(
		[Marks],
		`${name}_note`,
		[Note],
		[unit("Noted", { n: int4 }, "keyed"), ...(change === "noted" ? [mutable(Note)] : [])]
	)
	/**
	 * The login that serves a read of each toys relation the version holds: a derived relation is stored only where a
	 * served program reaches it or its laws alone need a table (analysis/schema.ts readersOf), and the re-check's refills
	 * and the judge's upkeeps this suite holds to are a stored relation's.
	 */
	const reader = role(level, "reader", wholeEntriesOf(level), {
		writes: {},
		contexts: [],
		scope: {}
	})
	const toys = query(family.Top).rule((r) => {
		const { g, p, t, cap } = v(family.Toys, "toys")
		return r.match(family.Toys, { g, p, t, cap }).find({ g, p, t, cap })
	})
	const lifted = query(Marking).rule((r) => {
		const { g, p, t, cap } = v(Lifted, "lifted")
		return r.match(Lifted, { g, p, t, cap }).find({ g, p, t, cap })
	})
	const stacked = () =>
		query(Marking).rule((r) => {
			const { g, p, t, cap } = v(Stacked, "stacked")
			return r.match(Stacked, { g, p, t, cap }).find({ g, p, t, cap })
		})
	const pairs = Arr.map(Paired, (held) =>
		query(Marks).rule((r) => {
			const { g, p, t, cap } = v(held, "paired")
			return r.match(held, { g, p, t, cap }).find({ g, p, t, cap })
		})
	)
	const raised = () =>
		query(Marks).rule((r) => {
			const { g, p, t, cap } = v(Raised, "raised")
			return r.match(Raised, { g, p, t, cap }).find({ g, p, t, cap })
		})
	const programs =
		change === "paired"
			? {
					toys,
					lifted,
					stacked: stacked(),
					...Rec.fromEntries(Arr.map(pairs, (q) => ["pairs", q] as const))
				}
			: change === "stacked"
				? { toys, lifted, stacked: stacked() }
				: change === "raised"
					? { toys, lifted, raised: raised() }
					: { toys, lifted }
	return {
		schema: level,
		logins: [
			login(level, "readers", [reader], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(reader, programs)]
			})
		]
	}
}

/** Lifted, each toy of Toys numbered at least 0, every toy a case writes, stored over Toys alone (`notedOf`). */
const liftedOf = (family: ReturnType<typeof familyOf>) =>
	derived(
		"Lifted",
		query(family.Top).rule((r) => {
			const { g, p, t, cap } = v(family.Toys, "toy")
			return r.match(family.Toys, { g, p, t, cap }).where(Logic.ge(t, 0)).find({ g, p, t, cap })
		})
	)

/** The level of notes and marks (`notedOf`) with Mark's v widened to bigint, which the version's fill sets. */
const markedOf = (name: string, family: ReturnType<typeof familyOf>): Version => {
	const Mark = relation("Mark", { m: int4, g: int4, v: int8 }, ["m"])
	const Lifted = liftedOf(family)
	const Marking = schema.extend([family.Top], `${name}_mark`, [Mark, Lifted], [])
	const Marked = derived(
		"Marked",
		query(Marking).rule((r) => {
			const { m, g, v: mark } = v(Mark, "mark")
			return r.match(Mark, { m, g, v: mark }).match(family.Parent, { g, p: m }).find({ m, mark })
		})
	)
	const Note = relation("Note", { n: int4, memo: int4 }, ["n"])
	const Marks = schema.extend(
		[Marking],
		`${name}_marks`,
		[Marked],
		[check("Marked_low", Marked, (d) => Logic.ge(d.mark, 1n))]
	)
	const level = schema.extend(
		[Marks],
		`${name}_note`,
		[Note],
		[unit("Noted", { n: int4 }, "keyed")]
	)
	const reader = role(level, "reader", wholeEntriesOf(level), {
		writes: {},
		contexts: [],
		scope: {}
	})
	const toys = query(family.Top).rule((r) => {
		const { g, p, t, cap } = v(family.Toys, "toys")
		return r.match(family.Toys, { g, p, t, cap }).find({ g, p, t, cap })
	})
	const lifted = query(Marking).rule((r) => {
		const { g, p, t, cap } = v(Lifted, "lifted")
		return r.match(Lifted, { g, p, t, cap }).find({ g, p, t, cap })
	})
	return {
		schema: level,
		logins: [
			login(level, "readers", [reader], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(reader, { toys, lifted })]
			})
		]
	}
}

/** The installation's version under `change` (Change): the family (`familyOf`) and the level above it. */
export const versionOf = (name: string, change: Change): Version =>
	change === "widened" ? markedOf(name, familyOf(name)) : notedOf(name, familyOf(name), change)

/** What a reviewer writes at a draft's data-step slot: nothing, its statements, at least one, or the deletion of the
 * draft's reviewer re-check (render/folder.ts isReviewerRecheck). */
type ReviewerStep =
	| { readonly kind: "none" }
	| { readonly kind: "written"; readonly statements: Arr.NonEmptyReadonlyArray<string> }
	| { readonly kind: "recheckDeleted" }

/** `folder` with each file's reviewer re-check deleted, its other statements as they stand. */
const recheckDeleted = (folder: FolderTexts): FolderTexts => ({
	...folder,
	files: Arr.map(folder.files, (f) => {
		const statements = splitStatements(new ChunkView(f.text))
		return Arr.some(statements, isReviewerRecheck)
			? {
					...f,
					text: chunked(
						`${Arr.join(
							Arr.map(
								Arr.filter(statements, (s) => !isReviewerRecheck(s)),
								(s) => `${s};`
							),
							"\n\n"
						)}\n`
					)
				}
			: f
	})
})

/** A draft the reviewer writes no step into, so it needs no data-step slot. */
const noReviewerStep: ReviewerStep = { kind: "none" }

/**
 * What a draft holds of the re-check under `change` (`recheckCase`): whether its Structure holds a data step, whether
 * the steps grizzle drafts refill Toys, the rules they check there, by name, exactly those over a column they write
 * (deploy/diff/diff.ts recheck); and whether it holds the reviewer re-check, every rule over a closed relation checked
 * and Toys refilled, which `grizzle migrate` runs only where a reviewer's statement stands: exactly where Structure
 * holds a data step, a placeholder's or a fill grizzle drafts, the place a reviewer writes a step at. A relation opened
 * is no data step.
 */
const draftedOf: Readonly<
	Record<
		Exclude<Change, "first">,
		{
			readonly slot: boolean
			readonly refills: boolean
			readonly checks: ReadonlyArray<string>
		}
	>
> = {
	grown: { slot: true, refills: false, checks: [] },
	stacked: { slot: true, refills: false, checks: [] },
	paired: { slot: true, refills: false, checks: [] },
	raised: { slot: true, refills: false, checks: [] },
	noted: { slot: false, refills: false, checks: [] },
	memo: { slot: true, refills: false, checks: [] },
	widened: { slot: true, refills: false, checks: ["Marked_low"] }
}

/** The stored relations over Toys a version adds to the first's (`notedOf`), each created and filled by the migration. */
const createdBy: Readonly<
	Record<Exclude<Change, "first">, ReadonlyArray<"Stacked" | "Paired" | "Raised">>
> = {
	grown: [],
	stacked: ["Stacked"],
	paired: ["Stacked", "Paired"],
	raised: ["Raised"],
	noted: [],
	memo: [],
	widened: []
}

/** The stored relations over Toys a case's migration creates (`createdBy`), none where it is a custom step's. */
const createdByStep: Rec.ReadonlyRecord<Step, ReadonlyArray<"Stacked" | "Paired" | "Raised">> = {
	"a custom step deletes a parent's last child": [],
	"a custom step deletes a family": [],
	"a custom step lowers a cap under a child": [],
	"a custom step raises a cap": [],
	"a draft's step deletes a parent's last child": createdBy.grown,
	"a draft's step raises a cap": createdBy.grown,
	"a draft's step adds a toy, which its next statement reads in Toys": createdBy.grown,
	"a draft's step raises a cap beneath a stored relation it creates": createdBy.stacked,
	"a draft's step raises a cap beneath stored relations it creates over one another":
		createdBy.paired,
	"a draft creating stored relations over one another, as drafted": createdBy.paired,
	"a draft's step raises a cap beneath a stored relation it creates over one the judge keeps":
		createdBy.raised,
	"a fill's draft's step deletes a parent's last child": createdBy.memo,
	"a fill's draft's step raises a cap": createdBy.memo,
	"a draft with no data step": createdBy.noted,
	"a draft's generated fill of a column no rule reads": createdBy.memo,
	"a draft's generated fill of a column a rule reads": createdBy.widened,
	"a fill's draft whose reviewer re-check is deleted": createdBy.memo
}

/** The laws a refusal's constraint names: a rule's check names its law itself, a table's constraint through the map. */
const refusedLaws = (installation: Installation, e: MigrateError): ReadonlyArray<string> => {
	if (e.reason._tag === "InputRefused" && e.reason.faults[0].kind === "slotRewritten") {
		return [slotRewritten]
	}
	const server = serverOf(e)
	if (server.constraint._tag === "Unnamed") {
		return assert.fail(`the refusal names a constraint: ${e.message}`)
	}
	const constraint = server.constraint.name
	const table = server.table
	return table._tag === "Unnamed"
		? [constraint]
		: Arr.map(
				lawsOfConstraint(
					installation.constraintToLaw,
					{ kind: "table", name: table.name },
					constraint
				) ?? [],
				String
			)
}

/** The display of the law of `installation` whose id is `law`, which names the check it states. */
const displayOf = (installation: Installation, law: string): string =>
	defined(
		Arr.findFirst(installation.laws.rules, (r) => r.law.id === law).pipe(
			Option.map((r) => r.law.named.display),
			Option.getOrUndefined
		),
		`the law ${law}, a rule of the installation's`
	)

/**
 * The rows a case inserts as the owner, by the installation's names of its tables (`table`) and columns (`column`):
 * family 1's parents 1 and 2 at cap 5, each with child c = p and toy 0, Note's one row, and parent 1's mark 5.
 */
const familyRows = (
	table: (relation: string) => string,
	column: (relation: string, field: string) => string
): ReadonlyArray<string> => [
	...Arr.flatMap([1, 2], (p) => [
		`INSERT INTO ${table("Parent")} (${column("Parent", "g")}, ${column("Parent", "p")}, ${column("Parent", "cap")}) VALUES (1, ${p}, 5)`,
		`INSERT INTO ${table("Child")} (${column("Child", "c")}, ${column("Child", "g")}, ${column("Child", "p")}) VALUES (${p}, 1, ${p})`,
		`INSERT INTO ${table("Toy")} (${column("Toy", "g")}, ${column("Toy", "p")}, ${column("Toy", "t")}) VALUES (1, ${p}, 0)`
	]),
	`INSERT INTO ${table("Note")} (${column("Note", "n")}, ${column("Note", "memo")}) VALUES (1, 7)`,
	`INSERT INTO ${table("Mark")} (${column("Mark", "m")}, ${column("Mark", "g")}, ${column("Mark", "v")}) VALUES (1, 1, 5)`
]

/**
 * One case: the family installed, its rows inserted by the owner (`familyRows`), then `step` migrated through the runner
 * as the installation's owner. Answers the laws a refusal names, by display, none where the migration applied; and
 * whether every stored row of Toys, and of Stacked where the draft creates it, is a row of its definition and the other
 * way round, read after it.
 */
/** The statements of `body`, each whole-reads block's own in its place. */
const flattened = (body: ReadonlyArray<PlStatement>): ReadonlyArray<PlStatement> =>
	Arr.flatMap(body, (s) => (s.kind === "wholeReads" ? flattened(s.body) : [s]))

/**
 * The installation's re-check (physical/ddl/recheck.ts recheckBlock) states SET CONSTRAINTS ALL IMMEDIATE between each
 * refill and the statement after it, the refill of Toys among them, followed by the rules' checks: at it the rule judge,
 * deferred where it fired nested inside the refill's captures (physical/ddl/rules.ts judgeRun), keeps Lifted, so no
 * check or refill after it reads a stored relation the judge keeps as it stood before the data step.
 */
const assertCheckpointed = (installation: Installation): void => {
	const [body, ...more] = Arr.flatMap(installation.statements, (st) =>
		st.kind === "createFunction" &&
		st.language === "plpgsql" &&
		Str.endsWith(dataStepRecheckName)(st.name.name)
			? [flattened(st.body.body)]
			: []
	)
	assert.ok(body !== undefined && more.length === 0, "the installation's one re-check")
	const followed = Arr.flatMap(body, (st, i) =>
		st.kind === "modify" && i + 1 < body.length ? [body[i + 1]] : []
	)
	assert.ok(followed.length > 0, "a refill the re-check reads after")
	assert.deepEqual(
		followed,
		Arr.map(followed, (): PlStatement => ({
			kind: "setConstraints",
			timing: "immediate",
			constraints: "all"
		})),
		"SET CONSTRAINTS ALL IMMEDIATE between each refill and the statement after it"
	)
}

export const recheckCase = (step: Step) =>
	Effect.gen(function* () {
		const { m } = yield* installFirst("data_step_recheck", (name) => ({
			version: versionOf(name, "first")
		}))
		const table = (r: string) => printObjectName(m.names.relation(r))
		const column = (r: string, f: string) => quoteIdent(m.names.column(r, f))
		assert.ok(
			m.installation.checked.holding("Toys")?.kind === "stored",
			"Toys is stored: its definition reads the unit of g alone, at a parent"
		)
		assert.ok(
			m.installation.checked.holding("Lifted")?.kind === "stored",
			"Lifted is stored: its definition reads Toys alone"
		)
		assertCheckpointed(m.installation)
		yield* m.owner.begin
		for (const statement of familyRows(table, column)) {
			yield* m.owner.query(statement, [])
		}
		yield* m.owner.commit
		const lonely = `DELETE FROM ${table("Child")} WHERE ${column("Child", "c")} = 1;`
		const family = [
			`DELETE FROM ${table("Toy")} WHERE ${column("Toy", "p")} = 2;`,
			`DELETE FROM ${table("Child")} WHERE ${column("Child", "p")} = 2;`,
			`DELETE FROM ${table("Parent")} WHERE ${column("Parent", "p")} = 2;`
		] as const
		const capped = (cap: number) =>
			`UPDATE ${table("Parent")} SET ${column("Parent", "cap")} = ${cap} WHERE ${column("Parent", "p")} = 1;`
		/** Toy 1 added to parent 1, a row Toys' upkeep keeps at the judge's run. */
		const toyAdded = `INSERT INTO ${table("Toy")} (${column("Toy", "g")}, ${column("Toy", "p")}, ${column("Toy", "t")}) VALUES (1, 1, 1);`
		/** A statement that reads Toys at parent 1's toy 1, divided by zero (22012) unless it holds it. */
		const readsToyAdded = `SELECT 1 / count(*) FROM ${table("Toys")} WHERE ${column("Toys", "p")} = 1 AND ${column("Toys", "t")} = 1;`
		const lawOf = (name: string) =>
			defined(
				Arr.findFirst(m.installation.laws.rules, (r) =>
					Str.includes(name)(r.law.named.display)
				).pipe(
					Option.map((r) => r.law.id),
					Option.getOrUndefined
				),
				`the rule ${name}`
			)
		const draftWith = (change: Exclude<Change, "first">, step: ReviewerStep) =>
			Effect.gen(function* () {
				const next = yield* Effect.orDie(
					generatedDraft(
						{ ...versionOf(m.declared, change), declarations: noDeclarations },
						{
							installation: identity.schema(parsedSchemaName(m.declared)),
							previous: fromSnapshot(m.snapshot),
							step: m.folders.length
						},
						{ kind: "values", value: () => "'0'" }
					)
				)
				for (const created of createdBy[change]) {
					assert.ok(
						next.plan.installation.checked.holding(created)?.kind === "stored",
						`${created} is stored`
					)
				}
				const expected = draftedOf[change]
				const steps = next.generated.plan.steps
				/** The steps of the draft in `phase`'s file, each with the statements it runs. */
				const inPhase = (phase: "structure" | "validate") =>
					Arr.filter(steps, (s) => slotFile(s.slot).phase === phase)
				const structure = inPhase("structure")
				const statementsOf = (within: ReadonlyArray<PlanStep>) =>
					Arr.flatMap(within, (s) => draftedStatements(s.draft))
				/** The laws whose full violation query the steps of `within` run. */
				const checkedLaws = (within: ReadonlyArray<PlanStep>): ReadonlySet<LawId> =>
					new Set(Arr.flatMap(within, (s) => (s.draft.kind === "violation" ? [s.draft.law] : [])))
				assert.equal(
					Arr.some(statementsOf(structure), (st) => st.kind === "setConstraintsImmediate"),
					expected.slot,
					"the draft's Structure holds a data step, after its SET CONSTRAINTS ALL IMMEDIATE"
				)
				assert.equal(
					Arr.some(structure, (s) => s.draft.kind === "reviewerRecheck"),
					expected.slot,
					"the draft's Structure holds the reviewer re-check exactly where it holds a data step"
				)
				assert.equal(
					Arr.some(
						statementsOf(structure),
						(st) => st.kind === "merge" && printObjectName(st.table) === table("Toys")
					),
					expected.refills,
					"the steps grizzle drafts refill Toys exactly where they write a column it reads"
				)
				const rechecked = checkedLaws(structure)
				const validated = checkedLaws(inPhase("validate"))
				assertThat(
					Arr.filter(["Childless_none", "Capped_within", "Marked_low"], (name) =>
						rechecked.has(lawOf(name))
					),
					setOf(expected.checks),
					"the steps grizzle drafts re-check exactly the rules their writes meet"
				)
				for (const name of expected.checks) {
					assert.ok(
						!validated.has(lawOf(name)),
						`${name}, re-checked in Structure, is checked in Validate no more`
					)
				}
				const folder = (() => {
					switch (step.kind) {
						case "none":
							return next.folder
						case "written":
							return writtenAtDataStepSlot(next.folder, step.statements)
						case "recheckDeleted":
							return recheckDeleted(next.folder)
					}
				})()
				if (step.kind === "none" && expected.slot) {
					/** The file as drafted stands as written, its reviewer re-check the one statement the runner skips. */
					const meta = succeeded(readMeta(folder.metaText))
					const file = defined(
						Arr.findFirst(folder.files, (f) =>
							Arr.some(splitStatements(new ChunkView(f.text)), isReviewerRecheck)
						).pipe(Option.getOrUndefined),
						"the draft's file holding its reviewer re-check"
					)
					const statements = splitStatements(new ChunkView(file.text))
					const standing = standingOfText(meta, file)
					assert.ok(standing.kind === "asWritten", `${file.name} stands as drafted`)
					const gated = Arr.flatMap(statements, (st, i) => (isReviewerGated(st) ? [i] : []))
					assert.ok(
						Arr.some(gated, (i) => isReviewerRecheck(defined(statements[i], "a statement"))),
						"the file's gated statements hold its reviewer re-check"
					)
					assert.deepEqual(
						standing.gated,
						gated,
						"the standing names the reviewer re-check and the reviewer probes"
					)
					assert.ok(
						!Arr.some(
							fileSteps(standing, statements.length),
							(x) => x.kind === "statement" && gated.includes(x.index)
						),
						"the runner runs every statement of the file as drafted but its reviewer re-check and reviewer probes"
					)
				}
				return { snapshot: next.snapshot, folder, names: next.plan.installation.names }
			})
		const migrated = (() => {
			switch (step) {
				case "a custom step deletes a parent's last child":
					return Effect.succeed({
						snapshot: m.snapshot,
						folder: customDataStep(m.snapshot, m.folders.length, [lonely]),
						names: m.names
					})
				case "a custom step deletes a family":
					return Effect.succeed({
						snapshot: m.snapshot,
						folder: customDataStep(m.snapshot, m.folders.length, family),
						names: m.names
					})
				case "a custom step lowers a cap under a child":
					return Effect.succeed({
						snapshot: m.snapshot,
						folder: customDataStep(m.snapshot, m.folders.length, [capped(0)]),
						names: m.names
					})
				case "a custom step raises a cap":
					return Effect.succeed({
						snapshot: m.snapshot,
						folder: customDataStep(m.snapshot, m.folders.length, [capped(9)]),
						names: m.names
					})
				case "a draft's step deletes a parent's last child":
					return draftWith("grown", { kind: "written", statements: [lonely] })
				case "a draft's step raises a cap":
					return draftWith("grown", { kind: "written", statements: [capped(9)] })
				case "a draft's step adds a toy, which its next statement reads in Toys":
					return draftWith("grown", { kind: "written", statements: [toyAdded, readsToyAdded] })
				case "a draft's step raises a cap beneath a stored relation it creates":
					return draftWith("stacked", { kind: "written", statements: [capped(9)] })
				case "a draft's step raises a cap beneath stored relations it creates over one another":
					return draftWith("paired", { kind: "written", statements: [capped(9)] })
				case "a draft creating stored relations over one another, as drafted":
					return draftWith("paired", noReviewerStep)
				case "a draft's step raises a cap beneath a stored relation it creates over one the judge keeps":
					return draftWith("raised", { kind: "written", statements: [capped(9)] })
				case "a fill's draft's step deletes a parent's last child":
					return draftWith("memo", { kind: "written", statements: [lonely] })
				case "a fill's draft's step raises a cap":
					return draftWith("memo", { kind: "written", statements: [capped(9)] })
				case "a draft with no data step":
					return draftWith("noted", noReviewerStep)
				case "a draft's generated fill of a column no rule reads":
					return draftWith("memo", noReviewerStep)
				case "a draft's generated fill of a column a rule reads":
					return draftWith("widened", noReviewerStep)
				case "a fill's draft whose reviewer re-check is deleted":
					return draftWith("memo", { kind: "recheckDeleted" })
			}
		})()
		const { snapshot, folder, names } = yield* migrated
		const substrate = yield* Substrate
		const migrator = yield* openMigrator(substrate, m.ambientOwner.credentials)
		const outcome = yield* Effect.result(
			apply(migrator, { snapshot, folders: [...m.folders, folder] }, noFurther)
		)
		const refused =
			outcome._tag === "Failure"
				? Arr.map(refusedLaws(m.installation, outcome.failure), (law) =>
						law === slotRewritten ? law : displayOf(m.installation, law)
					)
				: []
		if (outcome._tag === "Failure" && !Arr.isReadonlyArrayNonEmpty(refused)) {
			return assert.fail(`the migration refused naming no law: ${outcome.failure.message}`)
		}
		const toys = `SELECT ${column("Toys", "g")}, ${column("Toys", "p")}, ${column("Toys", "t")}, ${column("Toys", "cap")} FROM ${table("Toys")}`
		const definition = `SELECT y.${column("Toy", "g")}, y.${column("Toy", "p")}, y.${column("Toy", "t")}, a.${column("Parent", "cap")} FROM ${table("Toy")} AS y JOIN ${table("Parent")} AS a ON a.${column("Parent", "g")} = y.${column("Toy", "g")} AND a.${column("Parent", "p")} = y.${column("Toy", "p")}`
		const counted = yield* m.owner.values(
			`SELECT count(*) FROM ((${toys} EXCEPT ${definition}) UNION ALL (${definition} EXCEPT ${toys})) AS d`,
			[]
		)
		const apart = defined(counted[0], "one count")[0]
		/** Each stored relation over Toys the migrated installation holds, Lifted and those the migration creates
		 * (`createdBy`), by its definition's rows over Toys' definition, read where the migration applied, under the
		 * names its own installation holds. */
		const overToys = {
			Lifted: `SELECT * FROM (${definition}) AS d WHERE d.${column("Toy", "t")} >= 0`,
			Stacked: `SELECT * FROM (${definition}) AS d WHERE d.${column("Parent", "cap")} >= 1`,
			Paired: `SELECT * FROM (${definition}) AS d WHERE d.${column("Parent", "cap")} >= 1`,
			Raised: `SELECT * FROM (${definition}) AS d WHERE d.${column("Parent", "cap")} >= 2`
		} as const
		const storedApart = (relation: keyof typeof overToys) =>
			Effect.gen(function* () {
				const own = (f: string) => quoteIdent(names.column(relation, f))
				const stored = `SELECT ${own("g")}, ${own("p")}, ${own("t")}, ${own("cap")} FROM ${printObjectName(names.relation(relation))}`
				const rows = yield* m.owner.values(
					`SELECT count(*) FROM ((${stored} EXCEPT ${overToys[relation]}) UNION ALL (${overToys[relation]} EXCEPT ${stored})) AS d`,
					[]
				)
				return Number(defined(rows[0], "one count")[0])
			})
		const storedCounted =
			outcome._tag === "Success"
				? yield* Effect.forEach(["Lifted", ...createdByStep[step]] as const, storedApart)
				: []
		return {
			refused,
			equal: Number(apart) === 0 && Arr.every(storedCounted, (n) => n === 0),
			applied: outcome._tag === "Success"
		}
	})

/** What a refusal names of a drafted file whose data steps' place lost a drafted statement, which no law names: the
 * refusal's fault, before any statement runs (adapter/migrate/errors.ts InputFault `slotRewritten`). */
const slotRewritten = "a rewritten data-step slot"

/** The law each case's step breaks, or a rewritten slot's refusal (`slotRewritten`); none where it breaks none. */
export const brokenBy: Rec.ReadonlyRecord<Step, string | undefined> = {
	"a custom step deletes a parent's last child": "Childless_none",
	"a custom step deletes a family": undefined,
	"a custom step lowers a cap under a child": "Capped_within",
	"a custom step raises a cap": undefined,
	"a draft's step deletes a parent's last child": "Childless_none",
	"a draft's step raises a cap": undefined,
	"a draft's step adds a toy, which its next statement reads in Toys": undefined,
	"a draft's step raises a cap beneath a stored relation it creates": undefined,
	"a draft's step raises a cap beneath stored relations it creates over one another": undefined,
	"a draft creating stored relations over one another, as drafted": undefined,
	"a draft's step raises a cap beneath a stored relation it creates over one the judge keeps":
		undefined,
	"a fill's draft's step deletes a parent's last child": "Childless_none",
	"a fill's draft's step raises a cap": undefined,
	"a draft with no data step": undefined,
	"a draft's generated fill of a column no rule reads": undefined,
	"a draft's generated fill of a column a rule reads": "Marked_low",
	"a fill's draft whose reviewer re-check is deleted": slotRewritten
}

/** What the family's tables hold where the plan laws read its re-check routines (data-step-recheck.dictionary.ts). */
export type RecheckRows = (typeof recheckRows)[number]

/**
 * One case of the re-check routines' plans: the family installed, its tables holding `rows` (RecheckRows), none or the
 * family's rows (`familyRows`), inserted by the owner, each table they fill and Toys analyzed over them; then the plan
 * laws (test/support/advice.ts lawsHold, Laws 1 to 3) over every routine of the installation by the name a custom data
 * step's bracket calls (core/identity.ts dataStepRecheckName), on the owner's session in one transaction, rolled back:
 * its refill of Toys, a MERGE whose WHEN NOT MATCHED BY SOURCE PostgreSQL plans as a FULL join, its target read whole
 * beside its definition's rows and joined to them by a hash (sql/bind.ts Binder `merge`), and each rule's violation
 * check, each query planned under the advice the routine's SET clause carries.
 */
export const recheckLawsCase = (rows: RecheckRows) =>
	Effect.gen(function* () {
		const { m } = yield* installFirst("data_step_recheck", (name) => ({
			version: versionOf(name, "first")
		}))
		const table = (r: string) => printObjectName(m.names.relation(r))
		const column = (r: string, f: string) => quoteIdent(m.names.column(r, f))
		const scopes = Arr.filter(
			routineScopes(m.installation),
			(s) => s.vehicle.kind === "routine" && s.vehicle.routine.name === dataStepRecheckName
		)
		assert.ok(scopes.length > 0, "the installation installs a re-check routine")
		const substrate = yield* Substrate
		const session = yield* substrate.session({
			...ownerSession(),
			label: "data step recheck plans"
		})
		yield* heldTransaction(session, (held) =>
			Effect.gen(function* () {
				const statements = {
					"no row": [],
					"the family's rows, analyzed": [
						...familyRows(table, column),
						...Arr.map(
							["Parent", "Toy", "Child", "Note", "Mark", "Toys"],
							(relation) => `ANALYZE ${table(relation)}`
						)
					]
				} satisfies Record<RecheckRows, ReadonlyArray<string>>
				for (const statement of statements[rows]) {
					yield* held.values(statement, [])
				}
				for (const scope of scopes) {
					yield* lawsHold(held, scope)
				}
			})
		)
	})
