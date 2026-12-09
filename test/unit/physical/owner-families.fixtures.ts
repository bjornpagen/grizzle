/** What owner-families.test.ts reads: a role writing the members of an owner's families, and the owner, by a claim. */

import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type FiniteSpace, finite } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { drawn, int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	context,
	counted,
	fin,
	login,
	on,
	relation,
	role,
	schema
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { installationsOf, ownLogin, rostersOf } from "#compiler/schema/own.ts"
import { loginDescOf } from "#compiler/schema/world.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { owning } from "#test/support/policy.ts"

const Name = str.bytes(64, str.regex("^[a-z_0-9]+$"))

const Session = context("Session", { sub: Name })

/** An owner, its count of Lefts and of Rights drawn, each member carrying its owner's `by`. */
const Owner = relation(
	"Owner",
	{ o: int4, by: Name, lefts: drawn(natural), rights: drawn(natural) },
	["o"]
)
const Left = relation("Left", { o: int4, l: int4, by: Name }, ["o", "l"])
const Right = relation("Right", { o: int4, r: int4, by: Name }, ["o", "r"])

const base = schema(
	"OwnerFamilies",
	[Owner, Left, Right],
	[
		counted(on(Left, "o"), fin(Owner, "lefts")),
		counted(on(Right, "o"), fin(Owner, "rights")),
		contained(on(Left, "o", "by"), on(Owner, "o", "by")),
		contained(on(Right, "o", "by"), on(Owner, "o", "by"))
	]
)

/** The claim's owners. */
const myOwners = query(base).rule((r) => {
	const { o, by } = v(Owner, "mine")
	return r.match(Session, { sub: by }).match(Owner, { o, by }).find({ o })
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

/**
 * A case: the families whose members the role writes, Left's alone or Left's and Right's; Right's filter, the claim
 * Left's and Owner's state, or owner 1's Rights; and whether the role writes Owner too, through the claim's owners, or
 * not at all, its policy on Owner then the members' translated filters alone.
 */
export interface Shape {
	readonly families: "left" | "both"
	readonly right: "claim" | "first"
	readonly owner: "entry" | "none"
}

export const shapeGen: FiniteSpace<Shape> = finite((source) => ({
	families: source.draw(element(["left", "both"] as const)),
	right: source.draw(element(["claim", "first"] as const)),
	owner: source.draw(element(["entry", "none"] as const))
}))

/** The entries the case's role inserts through. */
const insertsOf = (shape: Shape): ReadonlyArray<"MyOwner" | "MyLeft" | "MyRight"> => [
	...(shape.owner === "entry" ? (["MyOwner"] as const) : []),
	"MyLeft",
	...(shape.families === "both" ? (["MyRight"] as const) : [])
]

/** The role writing the case's entries, every relation read whole beside them. */
const writerOf = (shape: Shape) =>
	role(
		base,
		"writer",
		{
			Owner,
			Left,
			Right,
			MyOwner: myOwners,
			MyLeft: myLefts,
			MyRight: shape.right === "claim" ? myRights : firstRights
		},
		{ contexts: [Session], insert: insertsOf(shape) }
	)

/** The installation of the case's role, held by one login. */
export const installationOf = (shape: Shape): Result.Result<Installation, CompileError> => {
	const owned = owning(base)
	const own = ownLogin(
		defined(loginDescOf(login(base, "desk", [writerOf(shape)])), "a login built by login(...)")
	)
	return compileInstallation(
		owned,
		completeInstallOptions(
			owned,
			installationsOf(owned),
			[own.ok ? own.value : assert.fail(own.error.message)],
			[],
			firstCodebook(rostersOf(owned))
		)
	)
}

/** The predicates of the installation's policies on `table`. */
export const policiesOn = (i: Installation, table: string): ReadonlyArray<Expr> =>
	Arr.flatMap(i.statements, (s) =>
		s.kind === "createPolicy" && s.table.name === table ? [s.filter] : []
	)
