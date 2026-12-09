/** What handle-renames.test.ts reads: its space of handle renames and the draft of each. */

import { element, shuffled, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { trusted } from "#compiler/core/trusted.ts"
import type { Declarations } from "#compiler/deploy/diff/plan.ts"
import { type PreviousNames, restatedLaw } from "#compiler/laws/model/restate.ts"
import { Logic, Type } from "#compiler/public/compute.ts"
import { Bit, bit, closedId, domain, int4, mintOf, variant } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	closed,
	contained,
	derived,
	on,
	relation,
	schema,
	select
} from "#compiler/public/schema.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { succeeded } from "#test/support/assert.ts"
import { installedCodes } from "#test/support/compile.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import {
	asDrafted,
	compile,
	draftCodes,
	draftedAt,
	fromEmpty,
	fromSnapshot,
	stepsOf,
	generate,
	noDeclarations
} from "#test/support/migrate/kit.ts"
import { rowStepsOf, statementsOf } from "#test/unit/deploy/renames.fixtures.ts"

/** The roster's handles in code order, and the name a rename may give a handle beside them. */
const handles = Object.freeze(["a", "b", "c"] as const)

/** A handle of the roster, as the first schema spells it. */
type Handle = (typeof handles)[number]

const fresh = "d"

/** The key of NotB, the domain over a code among a and b that holds every handle but b. */
const notBKey = Symbol("NotB")

/** A handle as a value of NotB, minted by its key. */
const toNotB = mintOf(notBKey)

/**
 * The schema over the roster spelled `spelled`, code order kept, ordered as `order` says: W, a closed relation keyed by
 * a code of it, a weight and a code among a and c for each handle; T holding one code of it, a set of it and a value
 * of a variant over it, whose arm a holds an integer, a code its check holds apart from c and a code of NotB, a domain
 * over a code among a and b whose predicate holds it apart from b, b nothing and c an integer and a code among b and c; and a containment
 * of the rows of T whose variant's tag is not b, whose arm's integer by cases is not negative and whose value is not
 * the one a make of a and b makes, into U, so its selection reads each variant operation. Where it `derives`, over it
 * D, a live derived relation of T's facts, its set among them, joined to W's by their code, and a containment of the
 * rows of D whose code is not b and is in its set, whose set is within the literal set of a and c, whose code among a
 * and c is not c, whose weight W reads at its code
 * is its own or more, whose variant's tag is not b, whose arm's integer by cases is not negative and whose value is not
 * the one a make of a and b makes into U, a rule over a query whose selection reads a derived relation's head, typed by
 * its heading and by no descriptor, by a literal, a closed read, a set's membership and the variant operations over a
 * value.
 * Each handle is typed as the first schema spells it and spelled at run time as `spelled` names it (`at`), so each
 * schema states what the first does, under the renaming's names.
 */
const schemaOf = (spelled: ReadonlyArray<string>, order: Ordering, derives: boolean) => {
	const at = <H extends Handle>(h: H): H => trusted<H>(spelled[handles.indexOf(h)])
	const Kind =
		order === "ordered"
			? closed.ordered("Kind", trusted<typeof handles>(spelled))
			: closed.unordered("Kind", trusted<typeof handles>(spelled))
	const NotB = domain(notBKey, "NotB", closedId(Kind, { only: [at("a"), at("b")] }), (h) =>
		Logic.ne(h, at("b"))
	)
	const V = variant(
		"V",
		Kind,
		{
			[at("a")]: { n: int4, k: closedId(Kind), q: NotB },
			[at("b")]: {},
			[at("c")]: { m: int4, j: closedId(Kind, { only: [at("b"), at("c")] }) }
		},
		{ [at("a")]: (arm) => Logic.ne(arm.k, at("c")) }
	)
	const W = closed.relation(
		"W",
		{ k: closedId(Kind), w: int4, o: closedId(Kind, { only: [at("a"), at("c")] }) },
		["k"],
		[
			{ k: at("a"), w: 1, o: at("c") },
			{ k: at("b"), w: 2, o: at("a") },
			{ k: at("c"), w: 3, o: at("a") }
		]
	)
	const U = relation("U", { id: int4 }, ["id"])
	const T = relation("T", { id: int4, k: closedId(Kind), s: bit(Kind), v: V, u: int4 }, ["id"])
	const base = schema(
		"Renamed",
		[Kind, V, W, T, U],
		[
			contained(
				on(
					select(T, (t) =>
						Logic.and([
							Logic.ne(V.tag(t.v), at("b")),
							Logic.ge(
								V.cases(t.v, {
									[at("a")]: (arm) => arm.n,
									[at("b")]: () => 0,
									[at("c")]: (arm) => arm.m
								}),
								0
							),
							Logic.ne(
								t.v,
								V.make(at("a"), { n: 1, k: at("b"), q: Type.literal(NotB, toNotB(at("a"))) })
							)
						])
					),
					"u"
				),
				on(U, "id")
			)
		]
	)
	if (!derives) {
		return base
	}
	const D = derived(
		"D",
		query(base).rule((r) => {
			const { id, k, s, v: value, u } = v(T, "t")
			const { w, o } = v(W, "w")
			return r
				.match(T, { id, k, s, v: value, u })
				.match(W, { k, w, o })
				.find({ id, k, s, v: value, u, w, o })
		})
	)
	return schema.extend(
		[base],
		"Renamed_derived",
		[D],
		[
			contained(
				on(
					select(D, (d) =>
						Logic.and([
							Logic.ne(d.k, at("b")),
							Bit.subset(Bit.singleton(d.k), d.s),
							Bit.subset(d.s, Bit.of(Kind, [at("a"), at("c")])),
							Logic.ne(d.o, at("c")),
							Logic.ge(W.at("w", d.k), d.w),
							Logic.ne(V.tag(d.v), at("b")),
							Logic.ge(
								V.cases(d.v, {
									[at("a")]: (arm) => arm.n,
									[at("b")]: () => 0,
									[at("c")]: (arm) => arm.m
								}),
								0
							),
							Logic.ne(
								d.v,
								V.make(at("a"), { n: 1, k: at("b"), q: Type.literal(NotB, toNotB(at("a"))) })
							)
						])
					),
					"u"
				),
				on(U, "id")
			)
		]
	)
}

/**
 * How the roster orders its handles: by its codes, which a rename keeps, so a list of its handles stands in one order
 * under either names, or by its handles' names, which a rename moves, so it may reorder one.
 */
type Ordering = "ordered" | "unordered"

/**
 * A rename of the roster's handles: each handle's name after it, an injective map onto the handles and `fresh`, over
 * the roster ordered as `order` says.
 */
interface HandleRenaming {
	readonly to: ReadonlyArray<string>
	readonly order: Ordering
}

/** Every rename of the roster's handles over the roster ordered as `orders` draws, drawn after the rename. */
const renamingsOver =
	(orders: Gen<Ordering>): Gen<HandleRenaming> =>
	(source) => ({
		to: source.draw(shuffled([...handles, fresh], { min: handles.length, max: handles.length })),
		order: source.draw(orders)
	})

/** Every rename of the roster's handles, over the roster ordered and unordered; the simplest ordered. */
export const renamingGen: Gen<HandleRenaming> = renamingsOver(element(["ordered", "unordered"]))

/** The renaming's handle declarations, each handle whose name moves. */
const declarationsOf = (r: HandleRenaming): Declarations => ({
	writes: [],
	renames: Arr.flatMap(handles, (handle, i) => {
		const to = r.to[i] ?? handle
		return to === handle
			? []
			: [
					{
						kind: "handle" as const,
						from: { kind: "handle" as const, roster: parsedName("Kind"), handle },
						to: { kind: "handle" as const, roster: parsedName("Kind"), handle: to }
					}
				]
	}),
	drops: []
})

/**
 * How a renaming moves the roster's names: none, a swap of two handles' names, or a rename to a fresh one; and whether
 * the roster is unordered, its handles ordered by their names.
 */
export type RenamingFeature =
	| "renamed"
	| "swapped"
	| "renamed to a fresh name"
	| "over an unordered roster"

/** The features of a renaming. */
export const renamingNotes = (r: HandleRenaming): ReadonlyArray<RenamingFeature> => {
	const moved = Arr.filter(handles, (h, i) => r.to[i] !== h)
	return [
		...(moved.length > 0 ? (["renamed"] as const) : []),
		...(Arr.some(handles, (h, i) => r.to[i] !== h && Arr.contains(handles, r.to[i] ?? h))
			? (["swapped"] as const)
			: []),
		...(Arr.contains(r.to, fresh) ? (["renamed to a fresh name"] as const) : []),
		...(r.order === "unordered" ? (["over an unordered roster"] as const) : [])
	]
}

/**
 * The first schema's installation and its snapshot, drafted from nothing, and the schema the renaming names compiled
 * under the codes a draft from that snapshot under its declarations gives it, as `grizzle generate --rename` compiles
 * it; each with D where it `derives` (schemaOf).
 */
const renamedOver = (r: HandleRenaming, derives: boolean) => {
	const installed = compile(schemaOf(handles, r.order, derives), asDrafted)
	const { snapshot } = succeeded(
		generate({
			installation: installed,
			ordinal: draftedAt(1),
			previous: fromEmpty,
			declared: noDeclarations,
			name: "installed"
		})
	)
	const second = schemaOf(
		Arr.map(handles, (h, i) => r.to[i] ?? h),
		r.order,
		derives
	)
	const declared = declarationsOf(r)
	const codes = succeeded(draftCodes(second, fromSnapshot(snapshot), declared))
	return {
		installed,
		snapshot,
		declared,
		renamed: compile(second, { ...asDrafted, codes: installedCodes(codes) })
	}
}

/**
 * The draft from the snapshot of the schema over the handles as declared to the schema over them as the renaming names
 * them, declared, as `grizzle generate --rename` drafts it: its statements and the steps it runs over stored rows; each
 * schema with D where it `derives` (schemaOf).
 */
export const renamedDraft = (
	r: HandleRenaming,
	derives: boolean
): {
	readonly statements: ReadonlyArray<SqlStatement>
	readonly rowSteps: ReadonlyArray<string>
} => {
	const { snapshot, declared, renamed } = renamedOver(r, derives)
	const steps = stepsOf(
		succeeded(
			generate({
				installation: renamed,
				ordinal: draftedAt(2),
				previous: fromSnapshot(snapshot),
				declared,
				name: "renamed"
			})
		)
	)
	return { statements: statementsOf(steps), rowSteps: rowStepsOf(steps) }
}

/**
 * How the previous snapshot names what the schema the renaming names holds, as its declarations say (deploy/diff/
 * declared.ts previousNames): every relation and field by its own name, and a handle of the roster by the handle
 * whose name the renaming moved to it, none for a name no handle had.
 */
const previousNamesOf = (r: HandleRenaming): PreviousNames => ({
	relation: (relation) => relation,
	field: (_, field) => field,
	handle: (_, handle) => handles[r.to.indexOf(handle)]
})

/**
 * The identifiers of the first schema's laws, and of the laws of the schema the renaming names each restated under
 * the previous snapshot's names (laws/model/restate.ts restatedLaw), `none` where one does not restate, each sorted;
 * each schema with D (schemaOf), whose rule over a query reads a derived relation's head.
 */
export const restatedLaws = (
	r: HandleRenaming
): { readonly first: ReadonlyArray<string>; readonly restated: ReadonlyArray<string> } => {
	const { installed, renamed } = renamedOver(r, true)
	const names = previousNamesOf(r)
	return {
		first: Arr.sort(
			Arr.map(installed.laws.theory.laws, (law) => law.id),
			Str.Order
		),
		restated: Arr.sort(
			Arr.map(
				renamed.laws.theory.laws,
				(law) => restatedLaw(law, names, renamed.laws)?.identifier ?? "none"
			),
			Str.Order
		)
	}
}
