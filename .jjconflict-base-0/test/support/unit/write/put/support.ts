import * as Result from "@bjornpagen/grizzle-text/base/result"
import { Record as Rec } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { once } from "#compiler/core/lazy.ts"
import { noClock, transactionClock } from "#compiler/ir/clock.ts"
import type { ParamDecl } from "#compiler/ir/products.ts"
import { writeOptionsOf } from "#compiler/program/write-world.ts"
import { Logic } from "#compiler/public/compute.ts"
import { drawn, natural, int8 } from "#compiler/public/fields.ts"
import {
	check,
	contained,
	counted,
	fin,
	key,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { type QueryValue, queryOver as query, varsOver as v } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { changeSetOver as ChangeSet, type ChangeSetValue } from "#compiler/write/changeset/value.ts"
import { compileChangeSet } from "#compiler/write/frontend/compile.ts"
import {
	type CompiledWrite,
	type CompileWriteOptions,
	compileWrite
} from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { servingArtifacts, testArtifacts, testCompile, writeLocks } from "#test/support/compile.ts"
import { conservativeWrite } from "#test/support/conservative.ts"
import { Id } from "#test/support/ids.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

/** Shared fixtures for the put, read-back, scheduling and WriteProgram tests: a small schema whose
 * relations cover every put target (immutable and mutable relations, a numbered key, a field outside the key, a
 * candidate key, a key over a field outside the primary key, a counted family with a check on its count, a pure set),
 * its installed names, and ChangeSet builders over it. */
const label = str.regex("^[a-z]{1,8}$")

/** Item is immutable, the pinned default; Stock is its mutable twin. */
export const Item = relation("Item", { id: Id, label, qty: int8 }, ["id"])
export const Stock = relation("Stock", { id: Id, label, qty: int8 }, ["id"])
/** A mutable relation keyed by its number. */
export const Seat = relation("Seat", { no: int8, label }, ["no"])
/** A mutable relation with a candidate key outside its primary key. */
export const Code = relation("Code", { id: Id, code: label }, ["id"])
/** A mutable pure set. */
export const Pair = relation("Pair", { a: Id, b: label }, ["a", "b"])
/** A mutable relation with a field outside its key. */
export const Counter = relation("Counter", { name: label, n: int8 }, ["name"])
/** An immutable relation referencing Stock: a put on Stock can replace a referenced row, so the reference is deferred
 * and its check is a deferred event of each Line fact. */
const Line = relation("Line", { id: Id, stock: Id }, ["id"])
/** A mutable relation keyed on a field outside its primary key: at most one Task per Worker, a key over Task's worker
 * (fin.md §6, at most one). */
const Worker = relation("Worker", { id: Id }, ["id"])
const Task = relation("Task", { id: Id, worker: Id }, ["id"])
/** Every Crew has one or two Hands: Hand a counted family of Crew over its drawn count, and a check on the count
 * (fin.md §6, a count in [lo, hi]). */
export const Crew = relation("Crew", { id: Id, hands: drawn(natural) }, ["id"])
export const Hand = relation("Hand", { id: Id, crew: Id, label }, ["id"])

const shopRelations = {
	Item,
	Stock,
	Seat,
	Code,
	Pair,
	Counter,
	Line,
	Worker,
	Task,
	Crew,
	Hand
} as const

const shopLaws = [
	unit("Row", { id: Id }, "keyed"),
	unit("Seats", { no: int8 }, "keyed"),
	unit("Pairs", { a: Id }, "keyed"),
	unit("Counters", { name: label }, "keyed"),
	mutable(Stock),
	mutable(Seat),
	mutable(Code),
	mutable(Pair),
	mutable(Counter),
	mutable(Task),
	mutable(Hand),
	key(on(Code, "code")),
	contained(on(Line, "stock"), on(Stock, "id")),
	contained(on(Task, "worker"), on(Worker, "id")),
	key(on(Task, "worker")),
	contained(on(Hand, "crew"), on(Crew, "id")),
	counted(on(Hand, "crew"), fin(Crew, "hands")),
	check("OneOrTwoHands", Crew, (r) => Logic.between(r.hands, 1n, 2n))
] as const

const Shop = schema("Shop", Rec.values(shopRelations), shopLaws)

/**
 * The Shop with Crew mutable: a Hand's delete then shrinks a stored Crew's family, which the Shop's immutable Crew keeps
 * fixed from its insert.
 */
const MutableCrewShop = schema("Shop", Rec.values(shopRelations), [...shopLaws, mutable(Crew)])

export const shopChangeSet = (): ChangeSetValue => ChangeSet.empty(Shop)
export const mutableCrewChangeSet = (): ChangeSetValue => ChangeSet.empty(MutableCrewShop)

/** How a test compiles a write of the Shop: which contexts the Db holds a fact of, every one for reality. shopCompile
 * states that, and a test spreads it with what it changes. */
type ShopCompile = Pick<CompileWriteOptions, "claims">
export const shopCompile: ShopCompile = { claims: { kind: "every" } }

/** A Shop's write compiler, and its write oracle's baseline of a write it compiled. */
interface ShopWriter {
	readonly write: (
		value: unknown,
		options: ShopCompile
	) => Result.Result<CompiledWrite, CompileError>
	readonly conservative: (program: CompiledWrite) => Result.Result<CompiledWrite, CompileError>
}

/**
 * The write compiler of a Shop: the artifacts of the installation that serves the write (test/support/compile.ts
 * servingArtifacts), which installs the types its declared parameters cast to, which its front end reads
 * (write/frontend/compile.ts compileChangeSet), and nothing else of a workload, so the write names only a pattern
 * domain or domain its installation installs; and the reality it writes, under the options production builds
 * (program/write-world.ts writeOptionsOf).
 */
const shopWriter = (s: typeof Shop | typeof MutableCrewShop): ShopWriter => {
	const artifacts = succeeded(testArtifacts(s, testCompile))
	const serving = (params: ReadonlyArray<ParamDecl>) =>
		servingArtifacts(artifacts, "the Shop's write", params)
	return {
		write: (value: unknown, options: ShopCompile) => {
			const desc = descOf(value)
			return Result.flatMap(
				compileChangeSet(checking(s), desc, {
					claims: options.claims,
					laws: artifacts.laws,
					views: artifacts.views,
					codes: artifacts.names.codes,
					clock: noClock,
					source: transactionClock
				}),
				(frontend) =>
					Result.flatMap(serving(frontend.params), (served) =>
						compileWrite(checking(s), desc, {
							...writeOptionsOf(served, options.claims, noClock, transactionClock),
							locks: writeLocks(served)
						})
					)
			)
		},
		/** The write oracle's baseline of a write of the Shop (write/program/compile.ts conservativeWrite), over the names
		 * of the installation that serves it. */
		conservative: (program: CompiledWrite) =>
			Result.flatMap(serving(program.frontend.params), (served) =>
				conservativeWrite(
					program,
					writeOptionsOf(served, { kind: "every" }, noClock, transactionClock)
				)
			)
	}
}

/** A write of the Shop compiled, or the compiler's refusal of it; each writer made where a test first compiles one. */
const shopWrite = once(() => shopWriter(Shop))
const mutableCrewWrite = once(() => shopWriter(MutableCrewShop))

export const shopCompiled = (value: unknown, options: ShopCompile): CompiledWrite =>
	succeeded(shopWrite().write(value, options))

export const mutableCrewCompiled = (value: unknown, options: ShopCompile): CompiledWrite =>
	succeeded(mutableCrewWrite().write(value, options))

/** A compiled write of the Shop, or of the mutable-crew Shop, with its conservative realization as its artifact. */
export const shopConservative = (program: CompiledWrite): CompiledWrite =>
	succeeded(shopWrite().conservative(program))

export const mutableCrewConservative = (program: CompiledWrite): CompiledWrite =>
	succeeded(mutableCrewWrite().conservative(program))

/** The facts of a relation parameter `name` of Item's or Stock's heading, its fields (`relation.fields`), put as they
 * are: a described put that reads no stored relation. */
export const stockFromParam = (relation: typeof Item | typeof Stock, name: string): QueryValue =>
	query(Shop).rule((r: RuleValue) => {
		const { id, label: l, qty } = v(relation, "relation")
		return r
			.match(r.relation(name, relation.fields), { id, label: l, qty })
			.find({ id, label: l, qty })
	})

/**
 * Every Stock fact's label and quantity as a Counter, keyed by its name: a described insert whose facts' key two stocks
 * may share (two of one label), so nothing proves it unique and its statement checks its facts for a same-key pair
 * (write/insert/protocol.ts sameKeyCheck).
 */
export const countersOfStock: QueryValue = query(Shop).rule((r: RuleValue) => {
	const { id, label: l, qty } = v(Stock, "stock")
	return r.match(Stock, { id, label: l, qty }).find({ name: l, n: qty })
})

/** Every Stock fact with label `from` moved to label `to`: a described put that reads only existing keys. */
export const relabel = (from: string, to: string): QueryValue =>
	query(Shop).rule((r: RuleValue) => {
		const { id, qty } = v(Stock, "stock")
		return r.match(Stock, { id, label: from, qty }).find({ id, label: to, qty })
	})
