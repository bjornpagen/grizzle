/** What borrows.test.ts reads: its drawn members and installations, and the borrow rules restated over them. */

import { maxOf } from "@bjornpagen/grizzle-text/base/array"
import { boolean, constant, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr, Option } from "effect"
import {
	type BorrowInstallation,
	borrowInstallation,
	type UnitPlace
} from "#compiler/analysis/isolation/borrows.ts"
import {
	type Joined,
	type ReadBinding,
	type MemberFacts,
	proposesItsKey,
	type ReadFact,
	type RelationFacts,
	type StatementFacts,
	type WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import type { Witness, WitnessOccurrence } from "#compiler/analysis/theory/query.ts"
import type { Borrow, BorrowFault, ReadMode } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { wild } from "#test/support/kernel/naming.ts"

/** The box's relations: L and M, each keyed (k, n), under the unit Learner at k where drawn so; F, a fact keyed (k). */
type Rel = "L" | "M" | "F"

const RELS: Arr.NonEmptyReadonlyArray<Rel> = ["L", "M", "F"]

/** What a read binds its relation's fields to: the call's parameter :k or :n, a column no binding names, or nothing. */
type By = ":k" | ":n" | "row.c"

interface DrawnRead {
	readonly rel: Rel
	readonly mode: ReadMode
	readonly k: By | undefined
	readonly n: By | undefined
}

interface DrawnWrite {
	readonly rel: Rel
	readonly op: WriteFact["op"]
	/** Whether the write's rows are joined with its statement's first read. */
	readonly joined: boolean
	/** Whether the write's rows come through the carrier c an earlier statement filled (WriteFact `carriers`). */
	readonly carried: boolean
}

interface DrawnStatement {
	readonly reads: ReadonlyArray<DrawnRead>
	readonly write: DrawnWrite | undefined
	/** Whether it sets a setting a later statement may read (StatementFacts `stashes`): the carrier c's fill
	 * (StatementFacts `fills`), its rows joined with its statement's first read where `fillJoined` says so. */
	readonly stashes: boolean
	readonly fillJoined: boolean
}

/** Whether a drawn statement makes rows of its call: it writes or it stashes a setting. */
const makesRows = (s: DrawnStatement): boolean => s.write !== undefined || s.stashes

/**
 * The law a case holds over L and M, if any: none; L ⊆ M, whose one witness is a row of L present and its row of M
 * absent; or a check over M ⋈ L, whose witness is a row of M present and the row of L it joins present.
 */
type DrawnShape = "none" | "contained" | "pair"

/**
 * The drawn law: its shape; whether its witness ties L's fields k and n to M's (WitnessOccurrence `fields`), as its rule's
 * join does, or states no class; and whether a whole rule's declared unit, Learner, holds it (facts.ts LawHolding).
 */
interface DrawnLaw {
	readonly shape: DrawnShape
	readonly tied: boolean
	readonly held: "probed" | "unit"
}

/** A case: which of L and M sit in Learner, what roles may do to each relation, the law over L and M, and one
 * member's statements. */
export interface Drawn {
	readonly inUnit: ReadonlySet<Rel>
	readonly grants: ReadonlyMap<Rel, ReadonlySet<TablePrivilege>>
	readonly law: DrawnLaw
	/** Whether Learner is sealed at founding (BorrowInstallation `sealed`). */
	readonly sealed: boolean
	/** M's foreign key into L(k, n), if any: from M(k, n), aligned at the unit key, or from M(n, k), crossed. */
	readonly references: "none" | "aligned" | "crossed"
	readonly statements: Arr.NonEmptyReadonlyArray<DrawnStatement>
}

const byGen: Gen<By | undefined> = element([":k", ":n", "row.c", undefined] as const)

const readGen: Gen<DrawnRead> = (s) => ({
	rel: s.draw(element(RELS)),
	mode: s.draw(element(["positive", "negated", "counted", "arbiter"] as const)),
	k: s.draw(byGen),
	n: s.draw(byGen)
})

const writeGen: Gen<DrawnWrite> = (s) => ({
	rel: s.draw(element(RELS)),
	op: s.draw(
		weighted<WriteFact["op"]>([
			[2, constant("insert")],
			[1, constant("update")],
			[1, constant("delete")]
		])
	),
	joined: s.draw(boolean),
	carried: false
})

const statementGen: Gen<DrawnStatement> = (s) => {
	const reads = Array.from({ length: s.draw(int(0, 2)) }, () => s.draw(readGen))
	return {
		reads,
		write: s.draw(boolean) ? s.draw(writeGen) : undefined,
		stashes: false,
		fillJoined: false
	}
}

const grantGen: Gen<ReadonlySet<TablePrivilege>> = (s) =>
	new Set(
		s.draw(element([[], ["SELECT", "INSERT"], ["SELECT", "INSERT", "UPDATE", "DELETE"]] as const))
	)

export const drawnGen: Gen<Drawn> = (s) => {
	const first = s.draw(statementGen)
	const rest = Array.from({ length: s.draw(int(0, 1)) }, () => s.draw(statementGen))
	return {
		inUnit: new Set(Arr.filter(["L", "M"] as const, () => s.draw(boolean))),
		grants: new Map(Arr.map(RELS, (rel) => [rel, s.draw(grantGen)] as const)),
		law: {
			shape: s.draw(element(["none", "contained", "pair"] as const)),
			tied: s.draw(boolean),
			held: s.draw(element(["probed", "unit"] as const))
		},
		sealed: s.draw(boolean),
		references: s.draw(element(["none", "aligned", "crossed"] as const)),
		statements: Arr.map([first, ...rest] as const, (st) => ({ ...st, stashes: s.draw(boolean) }))
	}
}

/** What a drawn binding is (facts.ts ReadBinding): the parameter :k or :n, or a column of the call's own rows, one per row. */
const bindingOf = (by: By): ReadBinding => {
	switch (by) {
		case ":k":
			return { kind: "param", name: "k" }
		case ":n":
			return { kind: "param", name: "n" }
		case "row.c":
			return { kind: "own", alias: "row", column: "c", rows: "many" }
	}
}

/** An occurrence of the drawn law's witness: k and n of classes 0 and 1 where it is tied, none where not. */
const occurrenceOf = (relation: Rel, tied: boolean): WitnessOccurrence => ({
	relation,
	fields: new Map(
		tied
			? [
					["k", 0],
					["n", 1]
				]
			: []
	),
	reads: new Set(["k", "n"])
})

/** The drawn law's one witness (DrawnShape). */
const witnessOf = (law: DrawnLaw): Witness =>
	law.shape === "contained"
		? { rows: [occurrenceOf("L", law.tied)], present: [], absent: [occurrenceOf("M", law.tied)] }
		: { rows: [occurrenceOf("M", law.tied), occurrenceOf("L", law.tied)], present: [], absent: [] }

const relationFacts = (rel: Rel, d: Drawn): RelationFacts => ({
	triggerLaws:
		d.law.shape === "none" || rel === "F"
			? []
			: [
					{
						law: wild.lawId("l_in_m"),
						witnesses: [witnessOf(d.law)],
						held: d.law.held === "unit" ? { kind: "unit", unit: "Learner" } : { kind: "probed" }
					}
				],
	keys: [rel === "F" ? ["k"] : ["k", "n"]],
	primary: rel === "F" ? ["k"] : ["k", "n"],
	generated: [],
	countedGroups: [],
	families: [],
	references:
		rel === "M" && d.references !== "none"
			? [
					{
						relation: "L",
						pairs:
							d.references === "aligned"
								? [
										{ from: "k", to: "k" },
										{ from: "n", to: "n" }
									]
								: [
										{ from: "n", to: "k" },
										{ from: "k", to: "n" }
									],
						checked: "immediate"
					}
				]
			: [],
	inserts: { kind: "repeatable" },
	containments: [],
	upkept: [],
	exclusions: []
})

/** A case's installation: each relation's facts, Learner's members at k, and one role's grants. */
export const drawnInstallation = (d: Drawn): BorrowInstallation =>
	borrowInstallation(
		new Map(Arr.map(RELS, (rel) => [rel, relationFacts(rel, d)] as const)),
		[new Map(Arr.map([...d.grants], ([rel, held]) => [rel, held] as const))],
		new Map(
			Arr.map([...d.inUnit], (rel): readonly [string, UnitPlace] => [
				rel,
				{ unit: "Learner", fields: [{ key: "child", field: "k" }] }
			])
		),
		new Map(),
		new Set(d.sealed ? ["Learner"] : []),
		new Set(),
		new Map(),
		new Map()
	)

const readOf = (r: DrawnRead): ReadFact => {
	const bound = [
		...(r.k === undefined ? [] : [{ field: "k", by: bindingOf(r.k) }]),
		...(r.n === undefined ? [] : [{ field: "n", by: bindingOf(r.n) }])
	]
	return {
		relation: r.rel,
		mode: r.mode,
		base: r.mode,
		probes: [],
		columns: [],
		bound
	}
}

/** The statement's first read, where its rows can join it: a positive one. */
const firstJoined = (s: DrawnStatement): Joined["joined"] =>
	s.reads[0]?.mode === "positive" ? [[{ kind: "read", at: { cte: "statement", read: 0 } }]] : []

const statementOf = (s: DrawnStatement): StatementFacts => ({
	writes:
		s.write === undefined
			? []
			: [
					{
						relation: s.write.rel,
						op: s.write.op,
						keyedBy: s.write.op === "insert" ? "arbiter" : "reads",
						sets: [],
						certain: s.write.op === "insert" && !s.write.joined && !s.write.carried,
						joined: [
							...(s.write.joined ? firstJoined(s) : []),
							...(s.write.carried ? [[{ kind: "carrier", carrier: "c" } as const] as const] : [])
						]
					}
				],
	fills: s.stashes ? [{ carrier: "c", joined: s.fillJoined ? firstJoined(s) : [] }] : [],
	reads: Arr.map(s.reads, readOf),
	probes: [],
	cores: [],
	uses: [],
	ctes: [],
	stashes: s.stashes
})

export const memberOf = (d: Drawn): MemberFacts => ({
	name: "m",
	statements: Arr.map(d.statements, statementOf)
})

/** What a fault says, as the comparison reads it. */
export const faultKey = (f: BorrowFault): string => `${f.statement}|${f.relation}|${f.kind}`

/** What a borrow says, as the comparison reads it: its unit, mode, place and how many keys it locks. */
export const borrowKey = (b: Borrow): string =>
	`${b.lock.kind === "unit" ? b.lock.unit : b.lock.relation}|${b.mode}|${b.at}|${b.keys.length}`

/** The rules restated over a case (the oracle): the faults by their keys, the borrows, and what it reached. */
interface Expected {
	readonly faults: ReadonlySet<string>
	readonly borrows: ReadonlyArray<string>
	readonly features: ReadonlySet<BorrowFeature>
}

/** What a case reaches, as the oracle reads it off the drawn shape. */
export type BorrowFeature =
	| "a unit written under its exclusive borrow"
	| "a unit written at no key"
	| "a held positive read"
	| "a held absence read"
	| "a unit read at no key"
	| "a sealed unit read at no key, swept"
	| "a change outside every unit"
	| "an insert into a relation a role changes"
	| "a read of a relation no role writes"
	| "a read of a relation a role changes"
	| "an arbitration a unique check decides"
	| "an absence outside every unit"
	| "an immutable fact"
	| "a whole-key count outside every unit, read as an absence"
	| "an unborrowed read"
	| "a write not joined with a fact its statement reads"
	| "a write after a fact, joined with no row its call wrote"
	| "a write after a fact, joined with a held row alone"
	| "a write after a fact, joined with a carrier a gated fill filled"
	| "a write after a fact, through a carrier its fill filled apart from it"
	| "a write before a fact read only later"
	| "a law's occurrence another role can make true"
	| "a law's occurrence its borrows hold"
	| "an arbitration a unique check decides across units"
	| "a foreign key check of a row its write's unit holds"
	| "a foreign key check of a changed unit's row borrowed shared at its referencing key"
	| "a foreign key check of a changed unit's row at no borrowed key"
	| "a foreign key crossed from a row of the write's unit"
	| "a law's occurrence only a whole rule's unit holds"
	| "a law's occurrence in an open unit a present row shows at its key"
	| "a point read of a row an earlier statement's arbitration fixed"
	| "a flight that decides nothing"
	| "an observation's read a decision's rules would fault, unjudged"
	| "a statement that writes nothing but stashes, its reads borrowed"
	| "a precheck's read faulted as a decision's"
	| "a precheck's immutable fact the gate leaves unjudged, which would refuse a write"
	| "a point read at a key an arbitration of a statement inserting nothing there read"
	| "a point read at a key an arbitration of an insert joined with a held row read"
	| "a sealed unit's row a write outside it reads at its own field's key"
	| "a law's occurrence in another unit borrowed shared at the written row's key"
	| "a crossed foreign key check from a row its write's unit holds at another key, borrowed shared"
	| "a crossed foreign key check at the field of a held row of the write's unit, found under the unit itself"

/** The text of a read's group, as two reads of one group share it. */
const groupText = (r: DrawnRead): string =>
	`${r.rel}(${r.k === undefined ? "" : `k=${r.k}`},${r.n === undefined ? "" : `n=${r.n}`})`

/**
 * The gate's verdict over the rows a statement makes: unjoined from a fact it reads, unowned after a fact where the
 * carrier its rows come through is not gated, whatever unit's row it holds it joins (`heldRow`), and early before a
 * fact read first later.
 */
interface GateVerdict {
	readonly unjoined: boolean
	readonly unowned: boolean
	readonly early: boolean
	readonly heldRow: boolean
}

/** The gate over the rows statement `statement` makes, joined with its first read where `joined` says so and coming
 * through c where `carried` does. */
type Gate = (s: DrawnStatement, statement: number, joined: boolean, carried: boolean) => GateVerdict

/** Whether the gate refuses the rows its verdict is over: by any of its three faults. */
const refuses = (g: GateVerdict): boolean => g.unjoined || g.unowned || g.early

/**
 * How the borrow rules judge one read of a statement up to the last that makes rows: a borrow of Learner, shared, at
 * the key it binds (`shared`), a fault by its kind (`fault`), or neither (`free`); each with the feature it notes.
 */
type ReadVerdict =
	| { readonly kind: "shared"; readonly feature: BorrowFeature }
	| {
			readonly kind: "fault"
			readonly fault: "key" | "borrow" | "absence"
			readonly feature: BorrowFeature
	  }
	| { readonly kind: "free"; readonly feature: BorrowFeature }

/**
 * The borrow rules over the drawn case, apart from the code (analysis/isolation/borrows.ts's doc), over the reads of
 * each statement up to the last that writes or stashes, a precheck's among them, those of each statement after it, an
 * observation's, needing no borrow: a read of a unit's
 * relation no role writes, or an arbitration of its whole key, is sealed and takes no borrow whatever it binds k to;
 * any other binding k to a parameter is held, shared, and any other is a fault; a write of a unit's relation is
 * exclusive at the key its statement's arbitration (an insert) or other read (an update or delete) binds, else a fault;
 * outside the unit, an update or delete is a fault, and an insert is its key index's to arbitrate; a read of a relation
 * no role writes is sealed, an arbitration binding a whole key of an insert-only relation too; a read of a changed
 * relation is unborrowed; a positive read binding a whole key to parameters is an immutable fact, and any other
 * negated, counted or arbitration read of an inserted one is an absence, a count at a whole key among them; the gate
 * holds each immutable fact a statement that writes or stashes reads: each write joined with every such fact its
 * statement reads, joined after a statement that read one with a row its call wrote, the carrier's where a gated fill
 * filled it, never a unit's row it holds alone, and before no statement that first reads one; any other read is
 * unborrowed.
 */
export const expectedOf = (d: Drawn): Expected => {
	const last = Arr.findLastIndex(d.statements, makesRows)
	if (Option.isNone(last)) {
		return {
			faults: new Set(),
			borrows: [],
			features: new Set(["a flight that decides nothing"])
		}
	}
	const decided = last.value
	const faults = new Set<string>()
	const features = new Set<BorrowFeature>()
	const keys = new Set<string>()
	let mode: "shared" | "exclusive" | undefined
	const changed = (rel: Rel): boolean => d.grants.get(rel)?.has("UPDATE") ?? false
	const written = (rel: Rel): boolean => (d.grants.get(rel)?.size ?? 0) > 0
	const param = (by: By | undefined): boolean => by === ":k" || by === ":n"
	const take = (r: DrawnRead, as: "shared" | "exclusive"): void => {
		mode = mode === "exclusive" ? "exclusive" : as
		keys.add(r.k ?? "")
	}
	const present = (r: DrawnRead): boolean =>
		r.k !== undefined && (r.rel === "F" || r.n !== undefined)
	/** A whole key read once for the call: no field it binds is bound per own row (ReadGroup `one`). */
	const point = (r: DrawnRead): boolean => present(r) && r.k !== "row.c" && r.n !== "row.c"
	/**
	 * The rows the member's leading statements fix by their arbitrations (seals.ts placementsOf): while no read of a
	 * statement is an outside read, each sealed as a row the call holds, a unit's read at :k, as an arbitration of a
	 * whole key of an insert-only or a unit's relation, or as a read of a relation no role writes, each such
	 * arbitration of a relation the statement inserts by a write that proposes its key for certain (facts.ts proposesItsKey, over the WriteFact `certain` the drawn write states: an
	 * insert joined with no read and through no carrier, one row of the call's values), binding the key to the call's
	 * parameters alone, fixes the row at that key. An insert joined with L's row the call holds proposes nothing where L
	 * holds no row there, so its arbitration fixes none.
	 */
	const fixed: Array<{ readonly statement: number; readonly read: DrawnRead }> = []
	/** The arbitrations of those statements that fix no row, their statement proposing no row there for certain: one
	 * inserting nothing into the relation, or an insert of it joined with a held row (`joined`). */
	const unfixed: Array<{
		readonly statement: number
		readonly read: DrawnRead
		readonly joined: boolean
	}> = []
	for (const [statement, s] of d.statements.entries()) {
		const own = (r: DrawnRead): boolean => d.inUnit.has(r.rel) && param(r.k)
		const arbitration = (r: DrawnRead): boolean =>
			written(r.rel) &&
			r.mode === "arbiter" &&
			present(r) &&
			(!changed(r.rel) || d.inUnit.has(r.rel))
		if (!Arr.every(s.reads, (r) => own(r) || arbitration(r) || !written(r.rel))) {
			break
		}
		for (const r of s.reads) {
			if (
				arbitration(r) &&
				point(r) &&
				s.write?.rel === r.rel &&
				proposesItsKey(statementOf(s), 0)
			) {
				fixed.push({ statement, read: r })
			} else if (arbitration(r) && point(r)) {
				unfixed.push({
					statement,
					read: r,
					joined: s.write?.rel === r.rel && s.write.op === "insert"
				})
			}
		}
	}
	/** Whether a point read of an insert-only relation outside every unit reads a row an earlier statement fixed: its
	 * key's fields bound as that arbitration bound them. */
	const atRow =
		(r: DrawnRead, statement: number) =>
		(f: { readonly statement: number; readonly read: DrawnRead }): boolean =>
			f.statement < statement &&
			f.read.rel === r.rel &&
			f.read.k === r.k &&
			(r.rel === "F" || f.read.n === r.n)
	const pointOutside = (r: DrawnRead): boolean =>
		!d.inUnit.has(r.rel) && written(r.rel) && !changed(r.rel) && r.mode !== "arbiter" && point(r)
	const arbitrated = (r: DrawnRead, statement: number): boolean =>
		pointOutside(r) && Arr.some(fixed, atRow(r, statement))
	const fact = (r: DrawnRead, statement: number): boolean =>
		!d.inUnit.has(r.rel) &&
		written(r.rel) &&
		!changed(r.rel) &&
		r.mode === "positive" &&
		point(r) &&
		!arbitrated(r, statement)
	/**
	 * The gate over the immutable facts the statements `judged` admits read: the first statement that reads one, and its
	 * verdict over the rows each statement makes (GateVerdict).
	 */
	const gateOver = (
		judged: (s: DrawnStatement, statement: number) => boolean
	): { readonly firstFact: number; readonly at: Gate } => {
		const firsts = new Map<string, number>()
		for (const [statement, s] of d.statements.entries()) {
			for (const r of judged(s, statement) ? s.reads : []) {
				if (fact(r, statement) && !firsts.has(groupText(r))) {
					firsts.set(groupText(r), statement)
				}
			}
		}
		const firstFact = Arr.reduce([...firsts.values()], Number.POSITIVE_INFINITY, (least, s) =>
			Math.min(least, s)
		)
		const lastFirst = maxOf(firsts.values(), Number.NEGATIVE_INFINITY)
		/** Whether the carrier c's last fill before each statement met none of the gate's faults: its rows are the call's
		 * own, found only where every fact was. */
		const gatedBefore: Array<boolean> = []
		const at: Gate = (s, statement, joined, carried) => {
			const [first] = s.reads
			const row = joined && first?.mode === "positive" ? first : undefined
			const gated = carried && gatedBefore[statement] === true
			return {
				unjoined: Arr.some(
					s.reads,
					(r) => fact(r, statement) && (row === undefined || groupText(row) !== groupText(r))
				),
				unowned: statement > firstFact && !gated,
				early: lastFirst > statement,
				heldRow: row !== undefined && d.inUnit.has(row.rel) && param(row.k)
			}
		}
		let filled = false
		for (const [statement, s] of d.statements.entries()) {
			gatedBefore.push(filled)
			if (s.stashes) {
				filled = !refuses(at(s, statement, s.fillJoined, false))
			}
		}
		return { firstFact, at }
	}
	/** The gate, over the facts each statement that makes rows reads. */
	const gate = gateOver(makesRows)
	/** The gate were it to judge a precheck's facts too: those of every statement up to the last that makes rows. */
	const prechecked = gateOver((_, statement) => statement <= decided)
	const { firstFact } = gate
	/** The borrow rules' verdict over a read of statement `statement` (ReadVerdict), as a decision's. */
	const judged = (r: DrawnRead, statement: number): ReadVerdict => {
		if (d.inUnit.has(r.rel)) {
			if (!written(r.rel)) {
				return { kind: "free", feature: "a read of a relation no role writes" }
			}
			if (r.mode === "arbiter" && present(r)) {
				return { kind: "free", feature: "an arbitration a unique check decides across units" }
			}
			if (param(r.k)) {
				return {
					kind: "shared",
					feature: r.mode === "positive" ? "a held positive read" : "a held absence read"
				}
			}
			return d.sealed
				? { kind: "free", feature: "a sealed unit read at no key, swept" }
				: { kind: "fault", fault: "key", feature: "a unit read at no key" }
		}
		if (!written(r.rel)) {
			return { kind: "free", feature: "a read of a relation no role writes" }
		}
		if (arbitrated(r, statement)) {
			return {
				kind: "free",
				feature: "a point read of a row an earlier statement's arbitration fixed"
			}
		}
		if (changed(r.rel)) {
			return { kind: "fault", fault: "borrow", feature: "a read of a relation a role changes" }
		}
		if (r.mode === "arbiter" && present(r)) {
			return { kind: "free", feature: "an arbitration a unique check decides" }
		}
		if (r.mode === "positive" && point(r)) {
			return { kind: "free", feature: "an immutable fact" }
		}
		if (r.mode !== "positive") {
			return {
				kind: "fault",
				fault: "absence",
				feature:
					r.mode === "counted" && point(r)
						? "a whole-key count outside every unit, read as an absence"
						: "an absence outside every unit"
			}
		}
		return { kind: "fault", fault: "borrow", feature: "an unborrowed read" }
	}
	for (const [statement, s] of d.statements.entries()) {
		const w = s.write
		if (w !== undefined) {
			if (d.inUnit.has(w.rel)) {
				const at = Arr.filter(
					s.reads,
					(r) =>
						r.rel === w.rel && (w.op === "insert" ? r.mode === "arbiter" : r.mode !== "arbiter")
				)
				const bound = Arr.filter(at, (r) => param(r.k))
				if (Arr.isReadonlyArrayNonEmpty(bound)) {
					for (const r of bound) {
						take(r, "exclusive")
					}
					features.add("a unit written under its exclusive borrow")
				} else {
					faults.add(`${statement}|${w.rel}|key`)
					features.add("a unit written at no key")
				}
			} else if (w.op === "update" || w.op === "delete") {
				faults.add(`${statement}|${w.rel}|${w.op}`)
				features.add("a change outside every unit")
			} else if (changed(w.rel)) {
				features.add("an insert into a relation a role changes")
			}
			const gated = gate.at(s, statement, w.joined, w.carried)
			if (gated.unjoined) {
				faults.add(`${statement}|${w.rel}|gate`)
				features.add("a write not joined with a fact its statement reads")
			}
			if (gated.unowned) {
				faults.add(`${statement}|${w.rel}|gate`)
				features.add(
					w.carried
						? "a write after a fact, through a carrier its fill filled apart from it"
						: "a write after a fact, joined with no row its call wrote"
				)
				if (gated.heldRow && !w.carried) {
					features.add("a write after a fact, joined with a held row alone")
				}
			} else if (statement > firstFact && w.carried) {
				features.add("a write after a fact, joined with a carrier a gated fill filled")
			}
			if (gated.early) {
				faults.add(`${statement}|${w.rel}|gate`)
				features.add("a write before a fact read only later")
			}
			if (refuses(prechecked.at(s, statement, w.joined, w.carried)) && !refuses(gated)) {
				features.add(
					"a precheck's immutable fact the gate leaves unjudged, which would refuse a write"
				)
			}
			if (
				d.references !== "none" &&
				w.rel === "M" &&
				w.op !== "delete" &&
				d.inUnit.has("L") &&
				changed("L")
			) {
				/** M's field referencing L's unit key k: k where the key is aligned, n where it is crossed. */
				const field = d.references === "aligned" ? "k" : "n"
				const keying = Arr.filter(
					s.reads,
					(r) => r.rel === "M" && (w.op === "insert" ? r.mode === "arbiter" : r.mode !== "arbiter")
				)
				/**
				 * Whether a read finding the written rows leaves the referencing field to the row it finds, a held lookup of M in
				 * Learner at a parameter: the field is that row's own, found under Learner itself, a key as any other is
				 * (borrows.ts keyOf); an insert finds no row.
				 */
				const heldRow = (r: DrawnRead): boolean =>
					r[field] === undefined && w.op !== "insert" && d.inUnit.has("M") && param(r.k)
				/**
				 * The key each read finding the written rows holds the referencing field at: the parameter it binds it to; else,
				 * a held row's, beside the lookup's own key, the write's already; none where it binds an own column, or where an
				 * insert binds nothing there.
				 */
				const checkKeys = Arr.flatMap(keying, (r): ReadonlyArray<string> =>
					param(r[field])
						? [r[field] ?? ""]
						: heldRow(r)
							? [r.k ?? "", `found M(k=${r.k ?? ""}).${field}`]
							: []
				)
				if (d.inUnit.has("M") && d.references === "crossed") {
					features.add("a foreign key crossed from a row of the write's unit")
				}
				if (d.inUnit.has("M") && d.references === "aligned") {
					features.add("a foreign key check of a row its write's unit holds")
				} else if (Arr.isReadonlyArrayNonEmpty(checkKeys)) {
					mode = mode === "exclusive" ? "exclusive" : "shared"
					for (const key of checkKeys) {
						keys.add(key)
					}
					features.add(
						"a foreign key check of a changed unit's row borrowed shared at its referencing key"
					)
					if (
						d.inUnit.has("M") &&
						Arr.some(keying, (r) => param(r[field]) && param(r.k) && r.k !== r.n)
					) {
						features.add(
							"a crossed foreign key check from a row its write's unit holds at another key, borrowed shared"
						)
					}
					if (Arr.some(keying, heldRow)) {
						features.add(
							"a crossed foreign key check at the field of a held row of the write's unit, found under the unit itself"
						)
					}
				} else {
					faults.add(`${statement}|L|check`)
					features.add("a foreign key check of a changed unit's row at no borrowed key")
				}
			}
			const unheld = lawFaultsAt(d, w, s.reads, features, (r) => {
				take(r, "shared")
			})
			if (unheld.size > 0) {
				faults.add(`${statement}|${w.rel}|law`)
				features.add("a law's occurrence another role can make true")
			} else if (d.law.shape !== "none") {
				features.add("a law's occurrence its borrows hold")
			}
		}
		/** Whether one of the statement's reads would fault were the borrow rules to judge it (`judged`). */
		const faulting = Arr.some(s.reads, (r) => judged(r, statement).kind === "fault")
		if (statement > decided && faulting) {
			features.add("an observation's read a decision's rules would fault, unjudged")
		}
		if (s.write === undefined && s.stashes && s.reads.length > 0) {
			features.add("a statement that writes nothing but stashes, its reads borrowed")
		}
		if (statement < decided && !makesRows(s) && faulting) {
			features.add("a precheck's read faulted as a decision's")
		}
		for (const r of statement <= decided ? s.reads : []) {
			const missed =
				pointOutside(r) && !arbitrated(r, statement) ? Arr.filter(unfixed, atRow(r, statement)) : []
			if (Arr.some(missed, (u) => !u.joined)) {
				features.add(
					"a point read at a key an arbitration of a statement inserting nothing there read"
				)
			}
			if (Arr.some(missed, (u) => u.joined)) {
				features.add(
					"a point read at a key an arbitration of an insert joined with a held row read"
				)
			}
			const verdict = judged(r, statement)
			features.add(verdict.feature)
			switch (verdict.kind) {
				case "shared":
					take(r, "shared")
					break
				case "fault":
					faults.add(`${statement}|${r.rel}|${verdict.fault}`)
					break
				case "free":
					break
			}
		}
	}
	return {
		faults,
		borrows: mode === undefined ? [] : [`Learner|${mode}|flight|${keys.size}`],
		features
	}
}

/**
 * The law's faults at a write (analysis/isolation/borrows.ts lawFaults), restated over the drawn law: for the written
 * row at each occurrence of its relation the write makes true, none where an occurrence of M it needs present references
 * it, an insert of L, by an aligned key over a tied witness (the witness is that writer's); else each other occurrence
 * some role can make true is a fault unless held: by the whole rule's Learner, by Learner at the written row's key
 * where the witness is tied and both sit in it, or, an occurrence of L needed present that no role changes, by an
 * aligned key over a tied witness from the written row of M, or from M held so; or, Learner sealed, a tied occurrence in
 * it that such a present row shows at its key (`shown`), an open Learner's row there not fixed by it; or, a tied occurrence
 * in Learner, borrowed shared at each key k binds to a parameter at a read of the written relation that finds the
 * written rows (`reads`: an insert's arbitration, any other write's other reads), there being one (`borrow`). Each
 * occurrence the whole rule's Learner alone holds, which no other of these holds and which faults without it, each an
 * open Learner's present row shows, and each borrowed so, is a feature.
 */
const lawFaultsAt = (
	d: Drawn,
	w: DrawnWrite,
	reads: ReadonlyArray<DrawnRead>,
	features: Set<BorrowFeature>,
	borrow: (r: DrawnRead) => void
): ReadonlySet<Rel> => {
	const law = d.law
	if (law.shape === "none") {
		return new Set()
	}
	const can = (rel: Rel, p: TablePrivilege): boolean => d.grants.get(rel)?.has(p) ?? false
	const needs: ReadonlyArray<{ readonly rel: Rel; readonly makes: "present" | "absent" }> =
		law.shape === "contained"
			? [
					{ rel: "L", makes: "present" },
					{ rel: "M", makes: "absent" }
				]
			: [
					{ rel: "M", makes: "present" },
					{ rel: "L", makes: "present" }
				]
	const made =
		w.op === "insert" ? ["present"] : w.op === "delete" ? ["absent"] : ["present", "absent"]
	const settable = (n: (typeof needs)[number]): boolean =>
		n.makes === "present"
			? can(n.rel, "INSERT") || can(n.rel, "UPDATE")
			: can(n.rel, "DELETE") || can(n.rel, "UPDATE")
	/** Whether M's row references L's by the drawn key, its columns of one class with L's. */
	const refers = law.tied && d.references === "aligned"
	/** The reads of the written relation that find the written rows at a parameter k binds (`reads`). */
	const keyed = Arr.filter(
		reads,
		(r) =>
			r.rel === w.rel &&
			(w.op === "insert" ? r.mode === "arbiter" : r.mode !== "arbiter") &&
			(r.k === ":k" || r.k === ":n")
	)
	const unheld = new Set<Rel>()
	for (const [mine, n] of needs.entries()) {
		if (n.rel !== w.rel || !made.includes(n.makes)) {
			continue
		}
		const sameUnit = (o: (typeof needs)[number]): boolean =>
			law.tied && d.inUnit.has(w.rel) && d.inUnit.has(o.rel)
		const unitHeld = (o: (typeof needs)[number]): boolean =>
			(law.held === "unit" && d.inUnit.has(o.rel)) || sameUnit(o)
		const passed =
			w.op === "insert" &&
			Arr.some(
				needs,
				(o, i) => i !== mine && o.makes === "present" && o.rel === "M" && n.rel === "L" && refers
			)
		if (passed) {
			continue
		}
		const anchors = [
			...(n.makes === "present" ? [n] : []),
			...Arr.filter(needs, (o, i) => i !== mine && o.makes === "present" && unitHeld(o))
		]
		/** Whether a present row reads Learner at o's key, the whole founding there where Learner is sealed: a tied row,
		 * whose field k holds o's unit key field k's class, whatever unit it sits in. */
		const shown = (o: (typeof needs)[number]): boolean =>
			law.tied && d.inUnit.has(o.rel) && Arr.isReadonlyArrayNonEmpty(anchors)
		for (const [i, o] of needs.entries()) {
			const implied =
				o.makes === "present" &&
				o.rel === "L" &&
				!(can("L", "UPDATE") || can("L", "DELETE")) &&
				refers &&
				Arr.some(anchors, (h) => h.rel === "M")
			if (i === mine || !settable(o) || implied) {
				continue
			}
			/** Whether a tied occurrence in Learner is borrowed shared at the keys the written relation's reads bind. */
			const borrowed = law.tied && d.inUnit.has(o.rel) && Arr.isReadonlyArrayNonEmpty(keyed)
			if (!sameUnit(o) && unitHeld(o) && !(d.sealed && shown(o)) && !borrowed) {
				features.add("a law's occurrence only a whole rule's unit holds")
			}
			if (!unitHeld(o) && shown(o) && !d.sealed) {
				features.add("a law's occurrence in an open unit a present row shows at its key")
			}
			if (!unitHeld(o) && d.sealed && shown(o) && !d.inUnit.has(w.rel)) {
				features.add("a sealed unit's row a write outside it reads at its own field's key")
			}
			if (!unitHeld(o) && !(d.sealed && shown(o))) {
				if (borrowed) {
					for (const r of keyed) {
						borrow(r)
					}
					features.add(
						"a law's occurrence in another unit borrowed shared at the written row's key"
					)
				} else {
					unheld.add(o.rel)
				}
			}
		}
	}
	return unheld
}

/** A case aimed at the gate: an immutable fact of F read beside a write of M not joined with it, in one statement or
 * the statement after, M in Learner or not. */
export const gateGen: Gen<Drawn> = (s) => {
	const fact: DrawnRead = { rel: "F", mode: "positive", k: ":k", n: undefined }
	const write: DrawnWrite = { rel: "M", op: "insert", joined: s.draw(boolean), carried: false }
	const arbiter: DrawnRead = { rel: "M", mode: "arbiter", k: ":k", n: ":n" }
	const together = s.draw(boolean)
	return {
		inUnit: new Set(s.draw(boolean) ? ["M" as const] : []),
		grants: new Map([
			["L", new Set<TablePrivilege>()],
			["M", new Set<TablePrivilege>(["SELECT", "INSERT"])],
			["F", new Set<TablePrivilege>(["SELECT", "INSERT"])]
		]),
		law: { shape: "none", tied: false, held: "probed" },
		sealed: false,
		references: "none",
		statements: together
			? [{ reads: [fact, arbiter], write, stashes: false, fillJoined: false }]
			: [
					{
						reads: s.draw(boolean) ? [fact] : [],
						write: s.draw(boolean) ? write : undefined,
						stashes: s.draw(boolean),
						fillJoined: false
					},
					{ reads: [arbiter, fact], write, stashes: false, fillJoined: false }
				]
	}
}

/**
 * A case aimed at a statement that neither writes nor stashes beside one that inserts M into Learner or outside it, at
 * its arbitration: before it, a precheck, whose reads are borrowed as the insert's though the gate judges no fact it
 * reads, or after it, an observation, whose reads need no borrow; its read L's row in Learner at no key, which a
 * decision's rules fault, or F's immutable fact, which the gate would hold against the insert after it.
 */
export const asideGen: Gen<Drawn> = (s) => {
	const read: DrawnRead = s.draw(boolean)
		? { rel: "L", mode: s.draw(element(["positive", "negated"] as const)), k: "row.c", n: ":n" }
		: { rel: "F", mode: "positive", k: ":k", n: undefined }
	const aside: DrawnStatement = {
		reads: [read],
		write: undefined,
		stashes: false,
		fillJoined: false
	}
	const insert: DrawnStatement = {
		reads: [{ rel: "M", mode: "arbiter", k: ":k", n: ":n" }],
		write: { rel: "M", op: "insert", joined: false, carried: false },
		stashes: false,
		fillJoined: false
	}
	return {
		inUnit: new Set(s.draw(boolean) ? ["L" as const, "M" as const] : ["L" as const]),
		grants: new Map([
			["L", new Set<TablePrivilege>(["SELECT", "INSERT"])],
			["M", new Set<TablePrivilege>(["SELECT", "INSERT"])],
			["F", new Set<TablePrivilege>(["SELECT", "INSERT"])]
		]),
		law: { shape: "none", tied: false, held: "probed" },
		sealed: false,
		references: "none",
		statements: s.draw(boolean) ? [aside, insert] : [insert, aside]
	}
}

/**
 * A case aimed at a carrier the gate holds: statement 0 reads F's immutable fact and fills the carrier c joined with
 * it or not; statement 1 reads the fact again and writes M joined with it, its rows through c, M in Learner or not (metis's admitStudent: its puts read the carrier its first statement filled from the admitting
 * service account).
 */
export const carriedGen: Gen<Drawn> = (s) => {
	const fact: DrawnRead = { rel: "F", mode: "positive", k: ":k", n: undefined }
	const arbiter: DrawnRead = { rel: "M", mode: "arbiter", k: ":k", n: ":n" }
	return {
		inUnit: new Set(s.draw(boolean) ? ["M" as const] : []),
		grants: new Map([
			["L", new Set<TablePrivilege>()],
			["M", new Set<TablePrivilege>(["SELECT", "INSERT"])],
			["F", new Set<TablePrivilege>(["SELECT", "INSERT"])]
		]),
		law: { shape: "none", tied: false, held: "probed" },
		sealed: false,
		references: "none",
		statements: [
			{
				reads: [fact],
				write: undefined,
				stashes: true,
				fillJoined: s.draw(boolean)
			},
			{
				reads: [fact, arbiter],
				write: { rel: "M", op: "insert", joined: true, carried: true },
				stashes: false,
				fillJoined: false
			}
		]
	}
}

/**
 * A case aimed at a row the call holds after a fact: statement 0 reads F's immutable fact and inserts M joined with it;
 * statement 1 reads L's row at (:k, :n), which Learner holds at :k, F's fact again or not, and inserts M joined with
 * L's row alone, which may have been committed before the call, so it tells nothing of what statement 0 found
 * (held-rows.test.ts); M in Learner or not.
 */
export const heldGen: Gen<Drawn> = (s) => {
	const fact: DrawnRead = { rel: "F", mode: "positive", k: ":k", n: undefined }
	const arbiter: DrawnRead = { rel: "M", mode: "arbiter", k: ":k", n: ":n" }
	const held: DrawnRead = { rel: "L", mode: "positive", k: ":k", n: ":n" }
	return {
		inUnit: new Set(s.draw(boolean) ? ["L" as const, "M" as const] : ["L" as const]),
		grants: new Map([
			["L", new Set<TablePrivilege>(["SELECT", "INSERT"])],
			["M", new Set<TablePrivilege>(["SELECT", "INSERT"])],
			["F", new Set<TablePrivilege>(["SELECT", "INSERT"])]
		]),
		law: { shape: "none", tied: false, held: "probed" },
		sealed: false,
		references: "none",
		statements: [
			{
				reads: [fact, arbiter],
				write: { rel: "M", op: "insert", joined: true, carried: false },
				stashes: false,
				fillJoined: false
			},
			{
				reads: s.draw(boolean) ? [held, arbiter, fact] : [held, arbiter],
				write: { rel: "M", op: "insert", joined: true, carried: false },
				stashes: false,
				fillJoined: false
			}
		]
	}
}

/** A case aimed at a foreign key check: a write of M into Learner beside L, which a role changes, M's foreign key into
 * L aligned at the unit key or crossed, M in Learner or not, its arbitration at a drawn key. */
export const checkGen: Gen<Drawn> = (s) => {
	const arbiter: DrawnRead = { rel: "M", mode: "arbiter", k: s.draw(byGen), n: ":n" }
	const all = new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE", "DELETE"])
	return {
		inUnit: new Set(s.draw(boolean) ? ["L", "M"] : ["L"]),
		grants: new Map([
			["L", all],
			["M", s.draw(boolean) ? all : new Set<TablePrivilege>(["SELECT", "INSERT"])],
			["F", new Set<TablePrivilege>()]
		]),
		law: { shape: "none", tied: false, held: "probed" },
		sealed: s.draw(boolean),
		references: s.draw(element(["aligned", "crossed"] as const)),
		statements: [
			{
				reads: [arbiter],
				write: { rel: "M", op: "insert", joined: s.draw(boolean), carried: false },
				stashes: false,
				fillJoined: false
			}
		]
	}
}

/** A case aimed at a crossed foreign key check at the field of a row the write's unit holds: an update of M in Learner
 * beside L, which a role changes, M's foreign key into L crossed, the row read at k bound to :k or :n, positively,
 * negated or counted, leaving n to the row it finds, beside a second read of M at :k binding n as drawn or none, Learner
 * sealed or open. */
export const foundGen: Gen<Drawn> = (s) => {
	const all = new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE", "DELETE"])
	const held: DrawnRead = {
		rel: "M",
		mode: s.draw(element(["positive", "negated", "counted"] as const)),
		k: s.draw(element([":k", ":n"] as const)),
		n: undefined
	}
	return {
		inUnit: new Set(["L", "M"] as const),
		grants: new Map([
			["L", all],
			["M", s.draw(boolean) ? all : new Set<TablePrivilege>(["SELECT", "INSERT"])],
			["F", new Set<TablePrivilege>()]
		]),
		law: { shape: "none", tied: false, held: "probed" },
		sealed: s.draw(boolean),
		references: "crossed",
		statements: [
			{
				reads: s.draw(boolean)
					? [held, { rel: "M", mode: "positive", k: ":k", n: s.draw(byGen) }]
					: [held],
				write: { rel: "M", op: "update", joined: s.draw(boolean), carried: false },
				stashes: false,
				fillJoined: false
			}
		]
	}
}

/** A case aimed at a law's occurrence another row holds: an insert of L or M under a law over the two, drawn
 * contained or a pair, tied or not, probed or held by Learner, beside M's foreign key into L, Learner sealed or open
 * over either, the other relation's changes granted. */
export const lawGen: Gen<Drawn> = (s) => {
	const rel = s.draw(element(["L", "M"] as const))
	const all = new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE", "DELETE"])
	return {
		inUnit: new Set(s.draw(element([["L"], ["M"], ["L", "M"]] as const))),
		grants: new Map([
			["L", all],
			["M", all],
			["F", new Set<TablePrivilege>()]
		]),
		law: {
			shape: s.draw(element(["contained", "pair"] as const)),
			tied: s.draw(boolean),
			held: s.draw(element(["probed", "unit"] as const))
		},
		sealed: s.draw(boolean),
		references: s.draw(element(["none", "aligned", "crossed"] as const)),
		statements: [
			{
				reads: [{ rel, mode: "arbiter", k: ":k", n: ":n" }],
				write: { rel, op: "insert", joined: false, carried: false },
				stashes: false,
				fillJoined: false
			}
		]
	}
}

/** A case aimed at an open unit's row a present row shows: an insert of M outside Learner, under a tied pair over M and
 * L in Learner, no foreign key of M's borrowing Learner beside the law, Learner open, L granted every change; M in
 * Learner holds L's row at the written row's key, and a sealed Learner founds it, so neither reaches the situation. */
export const shownGen: Gen<Drawn> = () => {
	const all = new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE", "DELETE"])
	return {
		inUnit: new Set(["L"]),
		grants: new Map([
			["L", all],
			["M", all],
			["F", new Set<TablePrivilege>()]
		]),
		law: { shape: "pair", tied: true, held: "probed" },
		sealed: false,
		references: "none",
		statements: [
			{
				reads: [{ rel: "M", mode: "arbiter", k: ":k", n: ":n" }],
				write: { rel: "M", op: "insert", joined: false, carried: false },
				stashes: false,
				fillJoined: false
			}
		]
	}
}

/**
 * A case aimed at an arbitration's fixed row: F's arbitration at :k in the first statement, beside an insert of F or of
 * M, of the call's values or joined with L's row at (:k, :n), which Learner holds at :k (`held`), and a positive or
 * negated read of F at :k or :n in the second, beside an insert of M. The insert joined with L's row proposes nothing
 * where L holds no row there, so its arbitration fixes none and the later read meets whatever another call commits.
 */
export const arbitratedGen: Gen<Drawn> = (s) => {
	const rel = s.draw(element(["F", "M"] as const))
	const k = s.draw(element([":k", ":n"] as const))
	const joined = s.draw(boolean)
	const held = s.draw(boolean)
	const mode = s.draw(element(["positive", "negated"] as const))
	const holding: ReadonlyArray<DrawnRead> = held
		? [{ rel: "L", mode: "positive", k: ":k", n: ":n" }]
		: []
	return {
		inUnit: new Set<Rel>(held ? ["L"] : []),
		grants: new Map([
			["L", new Set<TablePrivilege>(held ? ["SELECT", "INSERT", "UPDATE", "DELETE"] : [])],
			["M", new Set<TablePrivilege>(["SELECT", "INSERT"])],
			["F", new Set<TablePrivilege>(["SELECT", "INSERT"])]
		]),
		law: { shape: "none", tied: false, held: "probed" },
		sealed: false,
		references: "none",
		statements: [
			{
				reads: [...holding, { rel: "F", mode: "arbiter", k: ":k", n: undefined }],
				write: { rel, op: "insert", joined: held, carried: false },
				stashes: false,
				fillJoined: false
			},
			{
				reads: [{ rel: "F", mode, k, n: undefined }],
				write: { rel: "M", op: "insert", joined, carried: false },
				stashes: false,
				fillJoined: false
			}
		]
	}
}

/** A case aimed at an arbitration of a unit's relation a role changes, read where no write of it stands: M in Learner,
 * granted every change, its arbitration at k bound to an own column and n to :n, beside an insert of F or none. */
export const acrossGen: Gen<Drawn> = (s) => {
	const all = new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE", "DELETE"])
	return {
		inUnit: new Set(["M" as const]),
		grants: new Map([
			["L", new Set<TablePrivilege>()],
			["M", all],
			["F", new Set<TablePrivilege>(["SELECT", "INSERT"])]
		]),
		law: { shape: "none", tied: false, held: "probed" },
		sealed: false,
		references: "none",
		statements: [
			{
				reads: [{ rel: "M", mode: "arbiter", k: "row.c", n: ":n" }],
				write: s.draw(boolean)
					? { rel: "F", op: "insert", joined: false, carried: false }
					: undefined,
				stashes: s.draw(boolean),
				fillJoined: false
			}
		]
	}
}

/** A case aimed at a sealed unit's row a write outside it reads: an insert of M outside Learner under a tied pair over
 * M and L in Learner, sealed or open, M's foreign key into L drawn, L granted every change. */
export const sealedGen: Gen<Drawn> = (s) => {
	const all = new Set<TablePrivilege>(["SELECT", "INSERT", "UPDATE", "DELETE"])
	return {
		inUnit: new Set(["L" as const]),
		grants: new Map([
			["L", all],
			["M", all],
			["F", new Set<TablePrivilege>()]
		]),
		law: { shape: "pair", tied: true, held: "probed" },
		sealed: s.draw(boolean),
		references: s.draw(element(["none", "aligned", "crossed"] as const)),
		statements: [
			{
				reads: [{ rel: "M", mode: "arbiter", k: ":k", n: ":n" }],
				write: { rel: "M", op: "insert", joined: false, carried: false },
				stashes: false,
				fillJoined: false
			}
		]
	}
}
