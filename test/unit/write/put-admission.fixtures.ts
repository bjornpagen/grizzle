/** What put-admission.test.ts reads: its drawn puts and its change of two entries' writes, each compiled for READ
 * COMMITTED as generate compiles it. */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Option, Record as Rec } from "effect"
import { drawn, int4, natural, range } from "#compiler/public/fields.ts"
import { param, query } from "#compiler/public/query.ts"
import {
	type AnySchema,
	context,
	counted,
	fin,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { logicValue } from "#compiler/query/build/logic.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import type { AnyRole, EntryValue } from "#compiler/types/schema/world.ts"
import { changeSetOver, type ChangeSetValue } from "#compiler/write/changeset/value.ts"
import type { PlanStep } from "#compiler/write/schedule/plan.ts"
import { changeLogin, compiledMembers, unstated } from "#test/support/change-login.ts"
import { writesOf } from "#test/support/role-writes.ts"

const Name = str.regex("^[a-z]{1,8}$")

/** A visit, insert-only and in no unit, which another role inserts: read at its whole key by every entry's filter, a
 * fact outside every unit, which the gate judges (analysis/isolation/borrows.ts gateFaults). */
const Visit = relation("Visit", { no: int4, seq: int4 }, ["no"])

/** A flag, open in unit Board, which another role updates and deletes: a row of it, once committed, may change or go,
 * so a read of it at no key the call borrows Board at is held by nothing, and a deciding statement that reads it so is
 * refused (core/certificate.ts BorrowFault `key`). */
const Flag = relation("Flag", { flag: int4, on: int4 }, ["flag"])

/** A note, open in unit Doc, over the range of lines it holds, its author its payload, keyed by its doc, its no and its
 * lines, no two ranges of a note overlapping: its put displaces each occupant of its scalars whose lines overlap its
 * own and differs from it, then inserts (write/put/choose.ts, a put of a key holding a range is the pair). */
const Note = relation("Note", { doc: int4, no: int4, lines: range(int4), author: Name }, [
	"doc",
	"no",
	"lines"
])

/** A tag, open in unit Doc, a pure set: its put displaces nothing and inserts alone. */
const Tag = relation("Tag", { doc: int4, no: int4 }, ["doc", "no"])

/** A shelf, open in unit Doc, owning the counted family of its items: its put updates its label in place, then inserts
 * each shelf no row holds (the owner's put). */
const Shelf = relation("Shelf", { doc: int4, label: Name, items: drawn(natural) }, ["doc"])

/** A shelf's item, open in unit Doc. */
const Item = relation("Item", { doc: int4, item: int4 }, ["doc", "item"])

/** Who calls: the doc a claimed writer's claims bind where its visit is recorded (claimedOf). */
const Session = context.claims("Session", { doc: int4 })

/** The form a case puts: a range key's pair, which displaces then inserts; a pure set's, which inserts alone; an owner's,
 * which updates in place then inserts. */
type Form = "displacing" | "pure set" | "owner"

/** What a case's put reads: an array of facts, or a query of its own. */
export type Input = "enumerated" | "described"

export const inputGen: Gen<Input> = element(["enumerated", "described"] as const)

/** A comparison of the visit's count with `k` (CountedReads). */
interface Compared {
	readonly compared: "le" | "eq" | "ge"
	readonly k: 0n | 1n | 2n
}

/** What a counted case's filter reads of the visit: its count at its whole key, a fold of no group field, compared
 * with `k`; or its absence, a negation, the one way a rule states the zero no fold yields. */
type CountedReads = Compared | "absent"

/** What the entry's filter reads at its whole key: the visit, an immutable fact, or the flag, which a role changes;
 * or, in a counted case, the visit's count or its absence (CountedReads). */
type Reads = "visit" | "flag" | CountedReads

/** A case: one put through a query entry whose filter reads the visit or the flag at its whole key. */
export interface Drawn {
	readonly form: Form
	readonly input: Input
	readonly reads: Reads
}

/** Every case: each form, each input, each relation the filter reads. */
const drawns: Arr.NonEmptyReadonlyArray<Drawn> = Arr.flatMap(
	["displacing", "pure set", "owner"] as const,
	(form) =>
		Arr.flatMap(["enumerated", "described"] as const, (input) =>
			Arr.map(["visit", "flag"] as const, (reads) => ({ form, input, reads }))
		)
)

export const drawnGen: Gen<Drawn> = element(drawns)

/** Every counted case: each form of several writes, from an array, its filter the visit's count at most, exactly or
 * at least each `k` it can be compared with, or the visit's absence. */
const counteds: Arr.NonEmptyReadonlyArray<Drawn> = Arr.flatMap(
	["displacing", "owner"] as const,
	(form): Arr.NonEmptyReadonlyArray<Drawn> => [
		...Arr.flatMap(["le", "eq", "ge"] as const, (compared) =>
			Arr.map([0n, 1n, 2n] as const, (k) => ({
				form,
				input: "enumerated" as const,
				reads: { compared, k }
			}))
		),
		{ form, input: "enumerated", reads: "absent" }
	]
)

export const countedGen: Gen<Drawn> = element(counteds)

/** A case's reads as its schema's name holds them. */
export const readsName = (reads: Reads): string =>
	typeof reads === "string" ? reads : `${reads.compared}${reads.k}`

/** Whether a form writes in several statements, so its put is admitted (write/schedule/plan.ts putOps). */
export const admitted = (form: Form): boolean => form !== "pure set"

/** The schema of the case named `name`, of its own. */
const schemaOf = (name: string): AnySchema =>
	schema(
		name,
		[Visit, Flag, Note, Tag, Shelf, Item],
		[
			unit("Doc", { doc: int4 }, "keyed"),
			unit("Board", { flag: int4 }, "keyed"),
			mutable(Flag),
			counted(on(Item, "doc"), fin(Shelf, "items")),
			mutable(Note),
			mutable(Tag),
			mutable(Shelf),
			mutable(Item)
		]
	)

/** The entry each form puts through. */
const entryOf = (form: Form): "Notes" | "Tags" | "Shelves" => {
	switch (form) {
		case "displacing":
			return "Notes"
		case "pure set":
			return "Tags"
		case "owner":
			return "Shelves"
	}
}

/** The entry of a form, its relation's facts at visit 0 or at flag 0, as the world model's View0 reads its Notes at
 * visit 0; in a counted case, where the visit's count compares with its `k`, or where the visit is absent. */
const entryValueOf = (base: AnySchema, form: Form, reads: Reads): EntryValue => {
	/** The visit's count at its whole key: a fold of no group field, its one match binding the key to 0. */
	const visits = queryOver(base).rule((r: RuleValue) => {
		const v = varsOver(Visit, "visit")
		return r.match(Visit, { no: 0, seq: v["seq"] }).find({ n: r.count() })
	})
	/** The filter's read of the visit at its whole key, or of the flags that are on, at no key of Board; or the visit's
	 * count compared, or its absence. */
	const filtered = (r: RuleValue): RuleValue => {
		if (reads === "visit") {
			return r.match(Visit, { no: 0 })
		}
		if (reads === "flag") {
			return r.match(Flag, { on: 1 })
		}
		if (reads === "absent") {
			return r.where(r.not(Visit, { no: 0 }))
		}
		const n = varsOver(visits, "visits")["n"]
		const compared = r.match(visits, { n })
		switch (reads.compared) {
			case "le":
				return compared.where(logicValue.le(n, reads.k))
			case "eq":
				return compared.where(logicValue.eq(n, reads.k))
			case "ge":
				return compared.where(logicValue.ge(n, reads.k))
		}
	}
	switch (form) {
		case "displacing":
			return queryOver(base).rule((r: RuleValue) => {
				const n = varsOver(Note, "note")
				return filtered(
					r.match(Note, { doc: n["doc"], no: n["no"], lines: n["lines"], author: n["author"] })
				).find({
					doc: n["doc"],
					no: n["no"],
					lines: n["lines"],
					author: n["author"]
				})
			})
		case "pure set":
			return queryOver(base).rule((r: RuleValue) => {
				const t = varsOver(Tag, "tag")
				return filtered(r.match(Tag, { doc: t["doc"], no: t["no"] })).find({
					doc: t["doc"],
					no: t["no"]
				})
			})
		case "owner":
			return queryOver(base).rule((r: RuleValue) => {
				const s = varsOver(Shelf, "shelf")
				return filtered(r.match(Shelf, { doc: s["doc"], label: s["label"] })).find({
					doc: s["doc"],
					label: s["label"]
				})
			})
	}
}

/** What a case compiles to: its plan's steps, its member's borrow faults, each `relation|kind@statement`, a gate
 * fault's why after its kind, and the statement each is at, in the same order; its borrows, each `lock|mode`, a
 * unit's lock by its unit, a relation's by its relation; and, by the carrier it fills, the reads each carrier fill is
 * joined with (analysis/isolation/facts.ts Joined `from`), each `relation|mode|probes`, the count of the probes it
 * stands beneath, one flip of polarity or count each, each once. */
interface Compiled {
	readonly steps: ReadonlyArray<PlanStep>
	readonly faults: ReadonlyArray<string>
	readonly faultsAt: ReadonlyArray<number>
	readonly borrows: ReadonlyArray<string>
	readonly filled: ReadonlyMap<string, ReadonlyArray<string>>
}

/** A case's writer: a role of `entries`, writing each through it. */
const writerOf = (base: AnySchema, entries: Readonly<Record<string, EntryValue>>) =>
	role(base, "writer", entries, {
		writes: writesOf([], Rec.keys(entries)),
		contexts: [],
		scope: {}
	})

/** What the writer's member `change` compiles to (Compiled), beside the admin's record of visits, which makes the fact
 * each filter reads true, and the keeper's writes of flags, which change or delete the row a filter reads. */
const compiledChange = (base: AnySchema, writer: AnyRole, change: ChangeSetValue): Compiled => {
	/** Who records visits: the role inserting Visit, so another call can make the fact each filter reads true. */
	const admin = role(
		base,
		"admin",
		{ Visit },
		{ writes: { Visit: "insert" }, contexts: [], scope: {} }
	)
	/** Who keeps flags: the role writing Flag whole, so another call can change or delete the row a filter reads. */
	const keeper = role(
		base,
		"keeper",
		{ Flag },
		{ writes: { Flag: "write" }, contexts: [], scope: {} }
	)
	const record = changeSetOver.empty(admin).insert(Visit, [])
	/** The keeper's put of flags, which changes the row a filter reads: a role runs its writes through its ChangeSets
	 * alone, so one that runs none writes nothing (program/isolation/borrows.ts installationWrites), and Flag would be
	 * unwritten, its reads needing no borrow. */
	const keep = changeSetOver.empty(keeper).put(Flag, [])
	const members = compiledMembers(
		changeLogin(
			login(base, "app", [writer, admin, keeper], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [
					workload(writer, { change: unstated(change) }),
					workload(admin, { record: unstated(record) }),
					workload(keeper, { keep: unstated(keep) })
				]
			})
		)
	)
	const member = defined(
		Option.getOrUndefined(Arr.findFirst(members, (m) => m.member === "change")),
		"the case's member"
	)
	const { compiled } = member.entry
	const facts = defined(
		Option.getOrUndefined(Arr.findFirst(member.facts, (f) => f.name === "change")),
		"the case's member's facts"
	)
	return {
		steps: compiled.plan.steps,
		faults: Arr.map(
			compiled.locks.faults,
			(f) => `${f.relation}|${f.kind}${f.kind === "gate" ? `|${f.why}` : ""}@${f.statement}`
		),
		faultsAt: Arr.map(compiled.locks.faults, (f) => f.statement),
		borrows: Arr.map(
			compiled.locks.borrows,
			(b) => `${b.lock.kind} ${b.lock.kind === "unit" ? b.lock.unit : b.lock.relation}|${b.mode}`
		),
		filled: new Map(
			Arr.flatMap(facts.statements, (statement) =>
				Arr.map(statement.fills, (fill) => [
					fill.carrier,
					Arr.dedupe(
						Arr.flatMap(fill.joined, (clause) =>
							Arr.flatMap(clause, (a) => {
								const read =
									a.kind === "carrier"
										? undefined
										: (a.at.cte === "statement" ? statement : statement.ctes[a.at.cte])?.reads[
												a.at.read
											]
								return read === undefined
									? []
									: [`${read.relation}|${read.mode}|${read.probes.length}`]
							})
						)
					)
				])
			)
		)
	}
}

export const compiledOf = (c: Drawn): Compiled => {
	const entry = entryOf(c.form)
	const base = schemaOf(`PutAdmission_${entry}_${c.input}_${readsName(c.reads)}`)
	const writer = writerOf(base, { [entry]: entryValueOf(base, c.form, c.reads) })
	const target = defined(writer.relations[entry], "the writer's entry")
	const empty = changeSetOver.empty(writer)
	/** The put of the case's query: one fact of its entry, each field a parameter. */
	const described = (): ChangeSetValue => {
		switch (c.form) {
			case "displacing":
				return empty.put(
					target,
					query(writer).rule((r) =>
						r.find({
							doc: param("doc", int4),
							no: param("no", int4),
							lines: param("lines", range(int4)),
							author: param("author", Name)
						})
					)
				)
			case "pure set":
				return empty.put(
					target,
					query(writer).rule((r) => r.find({ doc: param("doc", int4), no: param("no", int4) }))
				)
			case "owner":
				return empty.put(
					target,
					query(writer).rule((r) =>
						r.find({ doc: param("doc", int4), label: param("label", Name) })
					)
				)
		}
	}
	return compiledChange(
		base,
		writer,
		c.input === "enumerated" ? empty.put(target, []) : described()
	)
}

/**
 * What Shelf's put compiles to, from an array or a query of its own (`input`), written whole by a writer whose claims bind
 * unit Doc to its session's doc where the visit at it is recorded (schema/scope.ts): held to the claims, which its
 * precheck checks and the row policy its writes run under reads again, the visit at its whole key, a fact another role
 * inserts, as an entry's filter reads it (write/frontend/compile.ts ClaimsCheck); the owner's put of several writes, its
 * slot from an array carrying the shelf's count beside its facts (insert/input.ts RelationInput `family`), a query's
 * none (Compiled).
 */
export const claimedOf = (input: Input): Compiled => {
	const base = schemaOf(`PutAdmission_Claimed_${input}`)
	/** The session's doc where the visit at it is recorded: the writer's claims. */
	const visited = queryOver(base).rule((r: RuleValue) => {
		const s = varsOver(Session, "session")
		return r
			.match(Session, { doc: s["doc"] })
			.match(Visit, { no: s["doc"] })
			.find({ doc: s["doc"] })
	})
	const writer = role(
		base,
		"writer",
		{ Shelf, Item, Visit },
		{ writes: { Shelf: "write" }, contexts: [Session], scope: { Doc: visited } }
	)
	const empty = changeSetOver.empty(writer)
	return compiledChange(
		base,
		writer,
		input === "enumerated"
			? empty.put(Shelf, [])
			: empty.put(
					Shelf,
					query(writer).rule((r) =>
						r.find({ doc: param("doc", int4), label: param("label", Name) })
					)
				)
	)
}

/** The field of the note's key whose value its entry's filter finds the visit at (ownOf). */
export type OwnField = "no" | "doc"

export const ownFieldGen: Gen<OwnField> = element(["no", "doc"] as const)

/**
 * What Note's put from an array compiles to through an entry over its facts whose visit at their own `field` is
 * recorded, a membership of the row: its filter reads the note's `field` (write/entry/precheck.ts Membership `reads`)
 * (Compiled).
 */
export const ownOf = (field: OwnField): Compiled => {
	const base = schemaOf(`PutAdmission_Own_${field}`)
	const notes = queryOver(base).rule((r: RuleValue) => {
		const n = varsOver(Note, "note")
		return r
			.match(Note, { doc: n["doc"], no: n["no"], lines: n["lines"], author: n["author"] })
			.match(Visit, { no: n[field] })
			.find({ doc: n["doc"], no: n["no"], lines: n["lines"], author: n["author"] })
	})
	const writer = writerOf(base, { Notes: notes })
	const target = defined(writer.relations["Notes"], "the writer's Notes")
	return compiledChange(base, writer, changeSetOver.empty(writer).put(target, []))
}

/** The order a change of Note's put and Tag's insert states its two writes in (acrossOf). */
export type AcrossOrder = "the put first" | "the insert first"

export const acrossGen: Gen<AcrossOrder> = element(["the put first", "the insert first"] as const)

/**
 * What one change compiles to that puts Note through its entry at visit 0 and inserts Tag through an entry of its own
 * at visit 1, a fact group apart from Note's (analysis/isolation/borrows.ts factGroup), each from an array, its two
 * writes stated in `order` (Compiled).
 */
export const acrossOf = (order: AcrossOrder): Compiled => {
	const base = schemaOf(`PutAdmission_Across_${order === "the put first" ? "put" : "insert"}_first`)
	/** Tag's entry: its facts while the visit at no 1 is recorded. */
	const tags = queryOver(base).rule((r: RuleValue) => {
		const t = varsOver(Tag, "tag")
		return r
			.match(Tag, { doc: t["doc"], no: t["no"] })
			.match(Visit, { no: 1 })
			.find({ doc: t["doc"], no: t["no"] })
	})
	const writer = writerOf(base, { Notes: entryValueOf(base, "displacing", "visit"), Tags: tags })
	const notes = defined(writer.relations["Notes"], "the writer's Notes")
	const tagged = defined(writer.relations["Tags"], "the writer's Tags")
	const empty = changeSetOver.empty(writer)
	return compiledChange(
		base,
		writer,
		order === "the put first"
			? empty.put(notes, []).insert(tagged, [])
			: empty.insert(tagged, []).put(notes, [])
	)
}

/**
 * What one change compiles to that puts Note through its entry at visit 0, deletes Tag's facts from an array and
 * inserts Tag's from an array, both through an entry over the tags of a doc that has a tag at no 0, a read of Tag
 * itself, which the deletion changes, the put stated first or the insert (Compiled).
 */
export const selfReadOf = (order: AcrossOrder): Compiled => {
	const base = schemaOf(
		`PutAdmission_SelfRead_${order === "the put first" ? "put" : "insert"}_first`
	)
	/** The docs of a tag at no 0. */
	const firsts = queryOver(base).rule((r: RuleValue) => {
		const t = varsOver(Tag, "tag")
		return r.match(Tag, { doc: t["doc"], no: 0 }).find({ doc: t["doc"] })
	})
	/** Tag's entry: the tags of a doc that has a tag at no 0. */
	const tags = queryOver(base).rule((r: RuleValue) => {
		const t = varsOver(Tag, "tag")
		return r
			.match(Tag, { doc: t["doc"], no: t["no"] })
			.match(firsts, { doc: t["doc"] })
			.find({ doc: t["doc"], no: t["no"] })
	})
	const writer = writerOf(base, { Notes: entryValueOf(base, "displacing", "visit"), Tags: tags })
	const notes = defined(writer.relations["Notes"], "the writer's Notes")
	const tagged = defined(writer.relations["Tags"], "the writer's Tags")
	const empty = changeSetOver.empty(writer)
	return compiledChange(
		base,
		writer,
		order === "the put first"
			? empty.put(notes, []).delete(tagged, []).insert(tagged, [])
			: empty.insert(tagged, []).delete(tagged, []).put(notes, [])
	)
}
