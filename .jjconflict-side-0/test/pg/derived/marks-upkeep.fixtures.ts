/** What the property of marks-upkeep.test.ts reads: its schema, its writes and the run of one case. */
import { assert } from "@bjornpagen/testing/assert"
import {
	array,
	constant,
	element,
	finite,
	type Gen,
	int,
	map,
	oneOf,
	weighted
} from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Result, type Scope, String as Str } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { Logic } from "#compiler/public/compute.ts"
import { bool, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	derived,
	mutable,
	on,
	relation,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import {
	derivedTemplate,
	type OracleFixtureFailed,
	openedOver,
	snapshotOf
} from "#test/pg/derived/oracle/harness.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { committedJudged, judgeWorkOf, measuredWork } from "#test/support/judge.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import type { SqlError } from "#test/support/pg.ts"
import { readerLogin, servingInstallation } from "#test/support/serving.ts"
import type { TransactionRolledBack } from "#test/support/substrate/errors.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"

/**
 * metis's three flags, each one head term `r.exists`, in a learner's unit open to every write and over a package's
 * content sealed at founding, and two laws, that a child of a sitting not stretched holds a Plain row, child 2's over
 * the first and child 3's over ChildStretch, a live flag of each child:
 * - Stretch, SittingStretch (A2): each sitting and whether its limit is stretched, an existence of Extended at its key;
 * - Marked, MemberMark (A9): each sitting and whether its latest marking is on, an existence of the query of a
 *   sitting's latest marking held on, which negates a later one;
 * - FormReference (A5): each form of a package and whether a member document of it carries a reference sheet, an
 *   existence of the query joining a form's members to the package's sheets.
 */
const marksUpkeepAt = (name: string) => {
	const Sitting = relation("Sitting", { child: int4, number: int4 }, ["child", "number"])
	const Extended = relation("Extended", { child: int4, number: int4 }, ["child", "number"])
	const Mark = relation("Mark", { child: int4, number: int4, at: int4, on: bool }, [
		"child",
		"number",
		"at"
	])
	const Form = relation("Form", { pkg: int4, path: int4 }, ["pkg", "path"])
	const Member = relation("Member", { pkg: int4, path: int4, doc: int4 }, ["pkg", "path", "doc"])
	const Sheet = relation("Sheet", { pkg: int4, doc: int4 }, ["pkg", "doc"])
	const Plain = relation("Plain", { child: int4 }, ["child"])
	const content = schema(
		name,
		[Sitting, Extended, Mark, Plain, Form, Member, Sheet],
		[
			unit("Child", { child: int4 }, "keyed"),
			unit.sealed("Package", { pkg: int4 }, "keyed"),
			mutable(Sitting),
			mutable(Extended),
			mutable(Mark),
			mutable(Plain)
		]
	)
	const Stretch = derived(
		"Stretch",
		query(content).rule((r) => {
			const { child, number } = v(Sitting, "sitting")
			return r
				.match(Sitting, { child, number })
				.find({ child, number, extended: r.exists(Extended, { child, number }) })
		})
	)
	/** A sitting's markings each but its latest, a later one beside it. */
	const Earlier = query(content).rule((r) => {
		const { child, number, at } = v(Mark, "mark")
		const later = v(Mark, "later").at
		return r
			.match(Mark, { child, number, at })
			.match(Mark, { child, number, at: later })
			.where(Logic.gt(later, at))
			.find({ child, number, at })
	})
	/** The sittings whose latest marking is on. */
	const LatestOn = query(content).rule((r) => {
		const { child, number, at } = v(Mark, "mark")
		return r
			.match(Mark, { child, number, at, on: true })
			.where(r.not(Earlier, { child, number, at }))
			.find({ child, number })
	})
	const Marked = derived(
		"Marked",
		query(content).rule((r) => {
			const { child, number } = v(Sitting, "sitting")
			return r
				.match(Sitting, { child, number })
				.find({ child, number, bookmarked: r.exists(LatestOn, { child, number }) })
		})
	)
	/** The forms a member document of which carries a reference sheet. */
	const Sheeted = query(content).rule((r) => {
		const { pkg, path, doc } = v(Member, "member")
		return r.match(Member, { pkg, path, doc }).match(Sheet, { pkg, doc }).find({ pkg, path })
	})
	const FormReference = derived(
		"FormReference",
		query(content).rule((r) => {
			const { pkg, path } = v(Form, "form")
			return r
				.match(Form, { pkg, path })
				.find({ pkg, path, sheet: r.exists(Sheeted, { pkg, path }) })
		})
	)
	/** The stretched sittings: a query, which ChildStretch's existence reads. */
	const Stretched = query(content).rule((r) => {
		const { child, number } = v(Extended, "extended")
		return r
			.match(Extended, { child, number })
			.match(Sitting, { child, number })
			.find({ child, number })
	})
	/**
	 * Each child and whether a sitting of it is stretched, and whether one is not: live, as its head drops the sitting a
	 * mark is keyed by, so a law over it reads its definition, its existence of Stretched inlined under the law's
	 * selection.
	 */
	const ChildStretch = derived(
		"ChildStretch",
		query(content).rule((r) => {
			const { child, number } = v(Sitting, "sitting")
			return r
				.match(Sitting, { child, number })
				.find({ child, extended: r.exists(Stretched, { child, number }) })
		})
	)
	/**
	 * Each child, where it holds a sitting not stretched, holds a Plain row: child 2 by a law over stored Stretch, child 3
	 * by one over live ChildStretch, each a law over a flag, which a stretch's delete can break; child 1's flags move
	 * under no law.
	 */
	const plainOf = (flag: typeof Stretch | typeof ChildStretch, child: number) =>
		contained(
			on(
				select(flag, (s) => Logic.and([Logic.not(s.extended), Logic.eq(s.child, child)])),
				"child"
			),
			on(Plain, "child")
		)
	const flagged = schema.extend(
		[content],
		`${name}_1`,
		[Stretch, Marked, FormReference, ChildStretch],
		[plainOf(Stretch, 2), plainOf(ChildStretch, 3)]
	)
	/** Stretch's rows as they are, a reader of Stretch besides its law, so a table serves it
	 * (analysis/derived/storage.ts DerivedReaders), live itself as a copy of them. */
	const Seen = derived(
		"Seen",
		query(flagged).rule((r) => {
			const { child, number, extended } = v(Stretch, "s")
			return r.match(Stretch, { child, number, extended }).find({ child, number, extended })
		})
	)
	const top = schema.extend([flagged], `${name}_2`, [Seen], [])
	return { top, served: readerLogin(top, [Stretch, Marked, FormReference, ChildStretch]) }
}

/** The flags, each stored, by name. */
const flags = ["Stretch", "Marked", "FormReference"] as const
type Flag = (typeof flags)[number]

/** Each flag's mark, its one bool field. */
const markOf: Readonly<Record<Flag, string>> = {
	Stretch: "extended",
	Marked: "bookmarked",
	FormReference: "sheet"
}

/** The installation, once per member, serving a read of each flag, so a table holds each (test/support/serving.ts), each
 * case's clone of it. */
export const marksUpkeepTemplate = ((): SubstrateTemplate<Installed> => {
	const { top, served } = marksUpkeepAt("marks_upkeep")
	return derivedTemplate(
		import.meta,
		"marks upkeep",
		top,
		"marks upkeep",
		servingInstallation(served)
	)
})()

/** A sitting's key, of three children and two numbers, so writes meet at one sitting and pass beside one another. */
interface At {
	readonly child: number
	readonly number: number
}

/**
 * One write of the owner's direct SQL: a sitting, its stretch or its child's Plain row toggled, deleted where it stands and else inserted, a marking inserted, deleted or its
 * `on` flipped in place, or a package founded, its forms, their member documents and its sheets in one transaction.
 */
type Write =
	| { readonly kind: "Sitting" | "Extended" | "Plain"; readonly op: "toggle"; readonly at: At }
	| {
			readonly kind: "Mark"
			readonly op: "insert"
			readonly at: At
			readonly mark: number
			readonly on: boolean
	  }
	| {
			readonly kind: "Mark"
			readonly op: "delete" | "flip"
			readonly at: At
			readonly mark: number
	  }
	| {
			readonly kind: "found"
			readonly forms: ReadonlyArray<number>
			readonly members: ReadonlyArray<readonly [number, number]>
			readonly sheets: ReadonlyArray<number>
	  }

/**
 * A sitting's key drawn, of the child under no law and the two under one, each child's first sitting twice as often as
 * its second, so writes of its two sides meet.
 */
const sittingGen: Gen<At> = (source) => ({
	child: int(1, 3)(source),
	number: weighted([
		[2, constant(1)],
		[1, constant(2)]
	])(source)
})

/** A marked sitting's key drawn: each child's first sitting, so a marking meets the sitting and the markings before it. */
const markedGen: Gen<At> = (source) => ({ child: int(1, 2)(source), number: 1 })

const learnerWrite: Gen<Write> = oneOf<Write>([
	(source) => ({
		kind: element(["Sitting", "Extended", "Plain"] as const)(source),
		op: "toggle",
		at: sittingGen(source)
	}),
	(source) => ({
		kind: "Mark",
		op: "insert",
		at: markedGen(source),
		mark: int(1, 3)(source),
		on: element([true, false] as const)(source)
	}),
	(source) => ({
		kind: "Mark",
		op: element(["delete", "flip"] as const)(source),
		at: markedGen(source),
		mark: int(1, 3)(source)
	})
])

const foundingGen: Gen<Write> = (source) => ({
	kind: "found",
	forms: array(int(1, 2), { min: 1, max: 2 })(source),
	members: array((s) => [int(1, 2)(s), int(1, 3)(s)] as const, { min: 0, max: 3 })(source),
	sheets: array(int(1, 3), { min: 0, max: 2 })(source)
})

/** A case: transactions of one to three writes each, a founding standing alone in its own. */
export const marksGen: Gen<ReadonlyArray<ReadonlyArray<Write>>> = array(
	oneOf<ReadonlyArray<Write>>([
		array(learnerWrite, { min: 1, max: 3 }),
		map(foundingGen, (w) => [w])
	]),
	{ min: 1, max: 10 }
)

/** What a case reaches. */
export type MarksFeature =
	| `${Flag} stored`
	| `a ${Flag} mark turned true`
	| `a ${Flag} mark turned false`
	| "a marking flipped in place"
	| "a sitting inserted marked"
	| "the law over a flag refused a write"
	| "the law over the live flag refused a write"

/**
 * The case on its clone of the installation: each transaction committed in turn by the owner's direct SQL, and after
 * each COMMIT, in one read-only snapshot, every flag's stored rows equal to its definition's there, the definition
 * evaluated by the conservative lowering, which relies on no evidence and reads every relation live (oracle/harness.ts
 * snapshotOf).
 */
export const marksRun = (
	installed: Installed,
	writes: ReadonlyArray<ReadonlyArray<Write>>,
	reached: Case<MarksFeature>
): Effect.Effect<
	void,
	OracleFixtureFailed | CompileError | SqlError | TransactionRolledBack,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const opened = yield* openedOver(installed)
		assert.equal(
			opened.checked.canonicalNamed("ChildStretch")?.holding.kind,
			"live",
			"ChildStretch, whose head drops the sitting its mark is keyed by, is live"
		)
		for (const flag of flags) {
			const holding = opened.checked.canonicalNamed(flag)?.holding
			assert.equal(holding?.kind, "stored", `${flag}, whose head marks an existence, is stored`)
			if (holding?.kind === "stored") {
				reached.note(`${flag} stored`)
				assert.deepEqual(
					Arr.map(
						holding.analysis.keys,
						(k) => Arr.filter(k.fields, (f) => f !== markOf[flag]).length
					),
					Arr.map(holding.analysis.keys, (k) => k.fields.length),
					`${flag} is keyed by its match's key alone, which determines its mark`
				)
			}
		}
		const names = installed.names
		const table = (relation: string) => {
			const t = names.relation(relation)
			return `${quoteIdent(t.schema)}.${quoteIdent(t.name)}`
		}
		const col = (relation: string, field: string) => quoteIdent(names.column(relation, field))
		const atKey = (relation: string, at: At) =>
			`${col(relation, "child")} = ${at.child} AND ${col(relation, "number")} = ${at.number}`
		/** A marking's statement: its insert, its delete, or its `on` flipped in place. */
		const markSql = (w: Extract<Write, { readonly kind: "Mark" }>): string => {
			const at = `${atKey("Mark", w.at)} AND ${col("Mark", "at")} = ${w.mark}`
			switch (w.op) {
				case "insert":
					return `INSERT INTO ${table("Mark")} (${col("Mark", "child")}, ${col("Mark", "number")}, ${col("Mark", "at")}, ${col("Mark", "on")}) VALUES (${w.at.child}, ${w.at.number}, ${w.mark}, ${w.on}) ON CONFLICT DO NOTHING`
				case "delete":
					return `DELETE FROM ${table("Mark")} WHERE ${at}`
				case "flip":
					return `UPDATE ${table("Mark")} SET ${col("Mark", "on")} = NOT ${col("Mark", "on")} WHERE ${at}`
			}
		}
		/** The sittings, stretches and Plain rows standing, each `relation:child:number` or `Plain:child`, as the committed
		 * transactions left them; and as the transaction being written leaves them, which a toggle reads: it deletes a
		 * row that stands, else inserts it. */
		let standing = new Set<string>()
		let working = new Set<string>()
		/** The children whose law rows `rows` break: child 2 or 3, with a sitting not stretched, and no Plain row. */
		const breaks = (rows: ReadonlySet<string>): ReadonlySet<string> =>
			new Set(
				Arr.flatMap([...rows], (k) => {
					const [relation, child, number] = Str.split(k, ":")
					return relation === "Sitting" &&
						child !== "1" &&
						!rows.has(`Extended:${child}:${number}`) &&
						!rows.has(`Plain:${child}`)
						? [child ?? ""]
						: []
				})
			)
		/** The packages founded so far: each founding writes a new one. */
		let packages = 0
		const sqlOf = (w: Write): ReadonlyArray<string> => {
			switch (w.kind) {
				case "Plain": {
					const key = `Plain:${w.at.child}`
					const stands = working.delete(key)
					if (!stands) {
						working.add(key)
					}
					return [
						!stands
							? `INSERT INTO ${table("Plain")} (${col("Plain", "child")}) VALUES (${w.at.child}) ON CONFLICT DO NOTHING`
							: `DELETE FROM ${table("Plain")} WHERE ${col("Plain", "child")} = ${w.at.child}`
					]
				}
				case "Sitting":
				case "Extended": {
					const key = `${w.kind}:${w.at.child}:${w.at.number}`
					const stands = working.delete(key)
					if (!stands) {
						working.add(key)
					}
					return [
						!stands
							? `INSERT INTO ${table(w.kind)} (${col(w.kind, "child")}, ${col(w.kind, "number")}) VALUES (${w.at.child}, ${w.at.number}) ON CONFLICT DO NOTHING`
							: `DELETE FROM ${table(w.kind)} WHERE ${atKey(w.kind, w.at)}`
					]
				}
				case "Mark":
					return [markSql(w)]
				case "found": {
					packages += 1
					const pkg = packages
					const rows = (
						relation: string,
						fields: ReadonlyArray<string>,
						values: ReadonlyArray<string>
					) =>
						values.length === 0
							? []
							: [
									`INSERT INTO ${table(relation)} (${Arr.join(
										Arr.map(fields, (f) => col(relation, f)),
										", "
									)}) VALUES ${Arr.join(values, ", ")} ON CONFLICT DO NOTHING`
								]
					return [
						...rows(
							"Form",
							["pkg", "path"],
							Arr.map(Arr.dedupe(w.forms), (path) => `(${pkg}, ${path})`)
						),
						...rows(
							"Member",
							["pkg", "path", "doc"],
							Arr.map(w.members, ([path, doc]) => `(${pkg}, ${path}, ${doc})`)
						),
						...rows(
							"Sheet",
							["pkg", "doc"],
							Arr.map(Arr.dedupe(w.sheets), (doc) => `(${pkg}, ${doc})`)
						)
					]
				}
			}
		}
		/** Each flag's rows as its definition gave them after the transaction before, key text to mark text. */
		let before = new Map<Flag, ReadonlyMap<string, string>>()
		for (const [step, t] of writes.entries()) {
			if (Arr.some(t, (w) => w.kind === "Mark" && w.op === "flip")) {
				reached.note("a marking flipped in place")
			}
			working = new Set(standing)
			const statements = Arr.flatMap(t, sqlOf)
			const broken = breaks(working)
			const ran = yield* Effect.result(transaction(s.admin, statements))
			if (Result.isFailure(ran)) {
				const e = ran.failure
				assert.ok(
					broken.size > 0 && e._tag === "SqlError" && e.reason._tag === "ServerError",
					`transaction ${step} refused (${e._tag === "SqlError" && e.reason._tag === "ServerError" ? e.reason.fields.message : e._tag}) where it breaks no law`
				)
				reached.note(
					broken.has("3")
						? "the law over the live flag refused a write"
						: "the law over a flag refused a write"
				)
			} else {
				assert.deepEqual(
					[...broken],
					[],
					`transaction ${step} committed a sitting not stretched with no Plain row of its child`
				)
				standing = working
			}
			const snapshot = yield* snapshotOf(opened, flags, flags)
			const now = new Map<Flag, ReadonlyMap<string, string>>()
			for (const flag of flags) {
				const defined = snapshot.defined.get(flag) ?? []
				assert.deepEqual<ReadonlyArray<string>>(
					Arr.map(snapshot.stored.get(flag) ?? [], (r) => r.value),
					defined,
					`after transaction ${step}, ${flag} holds its definition's rows`
				)
				/** Each row by its key's text, with its mark's: the row's fields, the mark among them at its place in the
				 * heading, which is in its fields' name order. */
				const heading = Arr.map(
					Arr.findFirst(opened.checked.derived, (d) => d.name === flag).pipe(Option.getOrThrow)
						.heading,
					(h) => h.name
				)
				const markAt = Arr.findFirstIndex(heading, (h) => h === markOf[flag]).pipe(
					Option.getOrThrow
				)
				const marks = new Map(
					Arr.map(defined, (row) => {
						const fields = Str.split(Str.slice(1, -1)(row), ",")
						return [Arr.join(Arr.remove(fields, markAt), ","), fields[markAt] ?? ""] as const
					})
				)
				const was = before.get(flag) ?? new Map<string, string>()
				for (const [key, mark] of marks) {
					const prior = was.get(key)
					if (prior !== undefined && prior !== mark) {
						reached.note(`a ${flag} mark turned ${mark === "t" ? "true" : "false"}`)
					}
					if (prior === undefined && mark === "t" && flag !== "FormReference") {
						reached.note("a sitting inserted marked")
					}
				}
				now.set(flag, marks)
			}
			before = now
		}
	})

/** The write a budget case measures, at child 1's first sitting, or a founding of one package. */
type BudgetWrite =
	| "a stretch inserted"
	| "a stretch deleted"
	| "a sitting inserted"
	| "a marking inserted"
	| "a marking flipped"
	| "a package founded"

/** A budget case: its write, and the children standing beside child 1 before the first measure and added before the second. */
interface BudgetCase {
	readonly write: BudgetWrite
	readonly few: number
	readonly more: number
}

export const budgetGen = finite<BudgetCase>((source) => ({
	write: element([
		"a stretch inserted",
		"a stretch deleted",
		"a sitting inserted",
		"a marking inserted",
		"a marking flipped",
		"a package founded"
	] as const)(source),
	few: element([256, 512] as const)(source),
	more: element([1024, 2048] as const)(source)
}))

/**
 * The work each statement of the judge may do for each row the measured write wrote, by counted rows (bench/harness/explain.ts
 * readWork): the written row read from its delta, and at the one key it writes, the sitting or the form, the stored
 * relation's row read by its key's index and again at its tuple id where the upkeep replaces it, its match's row and
 * each existence's probe, a seek of one index: a handful of rows, never a row of another child's or package's.
 *
 * @limitKind derived
 * @owner the flags' upkeeps' bound (marks-upkeep.test.ts)
 * @unit rows of work at a write of one row
 * @scope every statement the judge runs at the measured write
 * @evidence counted.fixtures.ts's perWrittenRow, three for a count's one probe of its group; a unit form's statement
 *   reads its delta, its table's row twice and its definition's two or three probes
 */
const perWrittenRow = 8

/** What a budget case reaches: its write measured. */
export type BudgetFeature = `measured ${BudgetWrite}`

/**
 * One case on a fresh clone, in one session: children 3 on, `few` of them, each with two sittings, its first stretched
 * and marked on, as many sittings of child 1 numbered past its second, and one package each with a form and its sheet,
 * committed beside child 1's first sitting, stretched
 * or not as the write needs, marked on; the write's judge work at COMMIT measured; then `more` children added,
 * committed, and the work measured again. Each statement does the same work both times, and at most perWrittenRow rows.
 */
export const budgetRun = (
	installed: Installed,
	session: RawSession,
	d: BudgetCase,
	c: Case<BudgetFeature>
) =>
	Effect.gen(function* () {
		const names = installed.names
		const table = (relation: string) => {
			const t = names.relation(relation)
			return `${quoteIdent(t.schema)}.${quoteIdent(t.name)}`
		}
		const columns = (relation: string, fields: ReadonlyArray<string>) =>
			`${table(relation)} (${Arr.join(
				Arr.map(fields, (f) => quoteIdent(names.column(relation, f))),
				", "
			)})`
		/**
		 * Children `from` to `to`, packages of the same numbers, and child 1's sittings of those numbers past its first
		 * two: what a case stands its write beside, in other units and in the written one.
		 */
		const background = (from: number, to: number): ReadonlyArray<string> => {
			const series = `generate_series(${from}, ${to}) AS g(c)`
			return [
				`INSERT INTO ${columns("Sitting", ["child", "number"])} SELECT 1, c FROM ${series}`,
				`INSERT INTO ${columns("Extended", ["child", "number"])} SELECT 1, c FROM ${series}`,
				`INSERT INTO ${columns("Mark", ["child", "number", "at", "on"])} SELECT 1, c, 1, true FROM ${series}`,
				`INSERT INTO ${columns("Sitting", ["child", "number"])} SELECT c, n FROM ${series} CROSS JOIN generate_series(1, 2) AS h(n)`,
				`INSERT INTO ${columns("Extended", ["child", "number"])} SELECT c, 1 FROM ${series}`,
				`INSERT INTO ${columns("Mark", ["child", "number", "at", "on"])} SELECT c, 1, 1, true FROM ${series}`,
				`INSERT INTO ${columns("Plain", ["child"])} SELECT c FROM ${series}`,
				`INSERT INTO ${columns("Form", ["pkg", "path"])} SELECT c, 1 FROM ${series}`,
				`INSERT INTO ${columns("Member", ["pkg", "path", "doc"])} SELECT c, 1, 1 FROM ${series}`,
				`INSERT INTO ${columns("Sheet", ["pkg", "doc"])} SELECT c, 1 FROM ${series}`
			]
		}
		const own = [
			`INSERT INTO ${columns("Sitting", ["child", "number"])} VALUES (1, 1)`,
			`INSERT INTO ${columns("Plain", ["child"])} VALUES (1)`,
			`INSERT INTO ${columns("Mark", ["child", "number", "at", "on"])} VALUES (1, 1, 1, true)`,
			...(d.write === "a stretch deleted"
				? [`INSERT INTO ${columns("Extended", ["child", "number"])} VALUES (1, 1)`]
				: [])
		]
		const col = (relation: string, field: string) => quoteIdent(names.column(relation, field))
		const write = ((): ReadonlyArray<string> => {
			switch (d.write) {
				case "a stretch inserted":
					return [`INSERT INTO ${columns("Extended", ["child", "number"])} VALUES (1, 1)`]
				case "a stretch deleted":
					return [
						`DELETE FROM ${table("Extended")} WHERE ${col("Extended", "child")} = 1 AND ${col("Extended", "number")} = 1`
					]
				case "a sitting inserted":
					return [`INSERT INTO ${columns("Sitting", ["child", "number"])} VALUES (1, 2)`]
				case "a marking inserted":
					return [
						`INSERT INTO ${columns("Mark", ["child", "number", "at", "on"])} VALUES (1, 1, 2, false)`
					]
				case "a marking flipped":
					return [
						`UPDATE ${table("Mark")} SET ${col("Mark", "on")} = false WHERE ${col("Mark", "child")} = 1 AND ${col("Mark", "number")} = 1 AND ${col("Mark", "at")} = 1`
					]
				case "a package founded":
					return [
						`INSERT INTO ${columns("Form", ["pkg", "path"])} VALUES (0, 1)`,
						`INSERT INTO ${columns("Member", ["pkg", "path", "doc"])} VALUES (0, 1, 1)`,
						`INSERT INTO ${columns("Sheet", ["pkg", "doc"])} VALUES (0, 1)`
					]
			}
		})()
		yield* committedJudged(session, [...background(3, d.few + 2), ...own])
		const fewPlans = yield* judgeWorkOf(installed.installation, session, write)
		const few = measuredWork(fewPlans, "by its rule")
		yield* committedJudged(session, background(d.few + 3, d.few + d.more + 2))
		const manyPlans = yield* judgeWorkOf(installed.installation, session, write)
		const many = measuredWork(manyPlans, "by its rule")
		/** The rows the write wrote: each statement's row, an update's two, the row it removes and the row it adds. */
		const written = d.write === "a marking flipped" ? 2 : write.length
		const what = `${d.write}, beside ${d.few} children and then ${d.few + d.more}`
		assert.deepEqual(many, few, `${what}: each statement the judge runs does the same work`)
		for (const m of few) {
			assert.ok(
				m.rows <= perWrittenRow * written,
				`${what}: ${m.statement} does ${m.rows} rows of work for the ${written} rows the write wrote, at most ${perWrittenRow} each`
			)
		}
		c.note(`measured ${d.write}`)
	})
