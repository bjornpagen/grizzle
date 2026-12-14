/** What owner-families.test.ts reads: a role writing the members of an owner's families, and the owner, by a claim, the
 * owner closed or open, the members of one of its families copying a column of it. */

import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type FiniteSpace, finite } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { accumulated, drawn, int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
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
import { ownLogin, rostersOf } from "#compiler/schema/own.ts"
import { loginDescOf } from "#compiler/schema/world.ts"
import { type Expr, policyFilters } from "#compiler/sql/ast.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"

const Name = str.and(str.bytes(64), str.regex("^[a-z_0-9]+$"))

const Session = context.claims("Session", { sub: Name })

/** An owner, its count of Lefts, of Rights and of Marks drawn, each member carrying its owner's `by`, a Mark a copy of
 * its owner's `tag` too, `was`, which grizzle draws along its family's owner axis (ir/family.ts isCopy). */
const Owner = relation(
	"Owner",
	{
		o: int4,
		by: Name,
		tag: Name,
		lefts: drawn(natural),
		rights: drawn(natural),
		marks: drawn(natural)
	},
	["o"]
)
const Left = relation("Left", { o: int4, l: int4, by: Name }, ["o", "l"])
const Right = relation("Right", { o: int4, r: int4, by: Name }, ["o", "r"])
const Mark = relation("Mark", { o: int4, m: int4, by: Name, was: accumulated(Name, "nobody") }, [
	"o",
	"m"
])

/** Whether Owner is closed, its families fixed when it is inserted, or open, mutable inside the unit of its `o`, its
 * members open with it, since a closed Mark's copy of its owner's `tag` would change on a closed row. */
type Mutability = "closed" | "open"

/** The schema of an owner of `mutability` and the role's entries over it. */
const worldOf = (mutability: Mutability) => {
	const base = schema(
		"OwnerFamilies",
		[Owner, Left, Right, Mark],
		[
			counted(on(Left, "o"), fin(Owner, "lefts")),
			counted(on(Right, "o"), fin(Owner, "rights")),
			counted(on(Mark, "o"), fin(Owner, "marks")),
			contained(on(Left, "o", "by"), on(Owner, "o", "by")),
			contained(on(Right, "o", "by"), on(Owner, "o", "by")),
			contained(on(Mark, "o", "by"), on(Owner, "o", "by")),
			contained(on(Mark, "o", "was"), on(Owner, "o", "tag")),
			...(mutability === "open"
				? [
						unit("Group", { o: int4 }, "keyed"),
						mutable(Owner),
						mutable(Left),
						mutable(Right),
						mutable(Mark)
					]
				: [])
		]
	)
	/** The claim's owners. */
	const myOwners = query(base).rule((r) => {
		const { o, by, tag } = v(Owner, "mine")
		return r.match(Session, { sub: by }).match(Owner, { o, by, tag }).find({ o, tag })
	})
	/** The claim's Lefts, `by` the copy of their owner's. */
	const myLefts = query(base).rule((r) => {
		const { o, l, by } = v(Left, "myLeft")
		return r.match(Session, { sub: by }).match(Left, { o, l, by }).find({ o, l })
	})
	/** The claim's Rights, `by` the copy of their owner's. */
	const myRights = query(base).rule((r) => {
		const { o, r: right, by } = v(Right, "myRight")
		return r.match(Session, { sub: by }).match(Right, { o, r: right, by }).find({ o, r: right })
	})
	/** The Rights of owner 1, filtered by their group field alone: another predicate over the owner's row than the claim. */
	const firstRights = query(base).rule((r) => {
		const { r: right, by } = v(Right, "firstRight")
		return r.match(Right, { o: 1, r: right, by }).find({ r: right, by })
	})
	/** The claim's Marks, as its Rights. */
	const myMarks = query(base).rule((r) => {
		const { o, m, by } = v(Mark, "myMark")
		return r.match(Session, { sub: by }).match(Mark, { o, m, by }).find({ o, m })
	})
	/** The Marks of owner 1, as its Rights. */
	const firstMarks = query(base).rule((r) => {
		const { m, by } = v(Mark, "firstMark")
		return r.match(Mark, { o: 1, m, by }).find({ m, by })
	})
	return { base, myOwners, myLefts, myRights, firstRights, myMarks, firstMarks }
}

const worlds: { readonly [M in Mutability]: ReturnType<typeof worldOf> } = {
	closed: worldOf("closed"),
	open: worldOf("open")
}

/**
 * A case: the family whose members the role writes beside Left's, none, Right's, or Mark's, which copy their owner's
 * `by`; that family's filter, the claim Left's and Owner's state, or owner 1's members; whether the role writes Owner
 * too, through the claim's owners, or not at all, its policy on Owner then the members' translated filters alone; and
 * whether Owner is closed or open.
 */
interface Shape {
	readonly beside: "none" | "Right" | "Mark"
	readonly filter: "claim" | "first"
	readonly owner: "entry" | "none"
	readonly mutability: Mutability
}

export const shapeGen: FiniteSpace<Shape> = finite((source) => ({
	beside: source.draw(element(["none", "Right", "Mark"] as const)),
	filter: source.draw(element(["claim", "first"] as const)),
	owner: source.draw(element(["entry", "none"] as const)),
	mutability: source.draw(element(["closed", "open"] as const))
}))

/** The role writing the case's entries, each by insert, every relation read whole beside them. */
const writerOf = (shape: Shape) => {
	const world = worlds[shape.mutability]
	return role(
		world.base,
		"writer",
		{
			Owner,
			Left,
			Right,
			Mark,
			MyOwner: world.myOwners,
			MyLeft: world.myLefts,
			MyRight: shape.filter === "claim" ? world.myRights : world.firstRights,
			MyMark: shape.filter === "claim" ? world.myMarks : world.firstMarks
		},
		{
			writes: {
				...(shape.owner === "entry" ? ({ MyOwner: "insert" } as const) : {}),
				MyLeft: "insert",
				...(shape.beside === "Right" ? ({ MyRight: "insert" } as const) : {}),
				...(shape.beside === "Mark" ? ({ MyMark: "insert" } as const) : {})
			},
			contexts: [Session],
			scope: {}
		}
	)
}

/** The installation of the case's role, held by one login. */
export const installationOf = (shape: Shape): Result.Result<Installation, CompileError> => {
	const base = worlds[shape.mutability].base
	const owned = owning(base)
	const own = ownLogin(
		defined(
			loginDescOf(
				login(base, "desk", [writerOf(shape)], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: []
				})
			),
			"a login built by login(...)"
		)
	)
	return fixtureInstallation(
		owned,
		completeInstallOptions(
			owned,
			testKey,
			[own.ok ? own.value : assert.fail(own.error.message)],
			[],
			firstCodebook(rostersOf(owned)),
			"pinned"
		)
	)
}

/** The predicates of the installation's policies on `table`. */
export const policiesOn = (i: Installation, table: string): ReadonlyArray<Expr> =>
	Arr.flatMap(i.statements, (s) =>
		s.kind === "createPolicy" && s.table.name === table ? policyFilters(s.admits) : []
	)
