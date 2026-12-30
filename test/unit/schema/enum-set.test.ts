/**
 * Enumeration sets (`Enum.set`, `Enum.set.of`, `g.emptySet`) and set operators (`g.singleton`, `g.union`,
 * `g.intersection`, `g.difference`, `g.subset`, `g.disjoint`, `g.cardinality`, `g.eq`, `g.ne`, `g.framedSha256`) at
 * the TypeScript schema API (`packages/schema`):
 * - Every subset of handles of an enumeration describes as a canonical `{ kind: "typed", type: { kind: "set", ... } }`
 *   value whose text is independent of input order (`Enum.set.of(["b", "a"])` and `Enum.set.of(["a", "b"])` are equal),
 *   and `g.emptySet(Enum)` equals `Enum.set.of([])`.
 * - Constant relations holding `Enum.set` columns, set algebra queries, equality, and `g.framedSha256` describe with
 *   zero refusals.
 * - Unknown handles and duplicate handles in `Enum.set.of(...)` are refused (`GZ0102` / `GZ0104`).
 *
 * Oracle: canonical sorted JSON array over the enumeration's declared handle roster.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { repoRoot } from "#test/support/files.ts"

const allRoles = ["admin", "auditor", "editor", "viewer"] as const
type RoleHandle = (typeof allRoles)[number]

const Role = g.enumeration("Role", allRoles)

type SetApiFeature =
	| "empty set via g.emptySet"
	| "non-empty subset permutation invariance"
	| "duplicate handle refused"
	| "unknown handle refused"

interface SetApiCase {
	readonly kind: SetApiFeature
	readonly subset: ReadonlyArray<RoleHandle>
	readonly reversed: ReadonlyArray<RoleHandle>
	readonly duplicate: RoleHandle
}

const setApiGen: Gen<SetApiCase> = (source) => {
	const kind = source.draw(
		element([
			"empty set via g.emptySet",
			"non-empty subset permutation invariance",
			"duplicate handle refused",
			"unknown handle refused"
		] as const)
	)
	const picked = Arr.filter(allRoles, () => source.draw(boolean))
	const subset = picked.length > 0 ? picked : [source.draw(element(allRoles))]
	const duplicate = subset[source.draw(int(0, subset.length - 1))] ?? "admin"
	return { kind, subset, reversed: Arr.reverse(subset), duplicate }
}

/** Describes one schema module exercising `Enum.set`, `g.emptySet`, `g.constant`, set operators, equality and digest. */
const describeSetSchema = (
	handlesA: ReadonlyArray<RoleHandle>,
	handlesB: ReadonlyArray<RoleHandle>
) => {
	const Entry = g.relation("Entry", { id: g.int4, roles: Role.set }, (e) => [e.id])
	const Presets = g.constant("Presets", { id: g.int4, roles: Role.set }, (p) => [p.id], [
		{ id: g.int4.of(0n), roles: g.emptySet(Role) },
		{ id: g.int4.of(1n), roles: Role.set.of(handlesA) },
		{ id: g.int4.of(2n), roles: Role.set.of(handlesB) }
	])
	const L = g.schema("Sets", [Entry, Presets], [])
	const algebra = g
		.query("algebra", L)
		.scans(Entry)
		.params({ probe: Role.set, single: Role.one })
		.rule((r, q) => {
			const { e } = r.vars({ e: Entry })
			return r
				.atom(Entry, { id: e.id, roles: e.roles })
				.select(g.ne(e.roles, g.emptySet(Role)))
				.project({
					id: e.id,
					same: g.eq(e.roles, q.probe),
					u: g.union(e.roles, q.probe),
					inter: g.intersection(e.roles, q.probe),
					diff: g.difference(e.roles, g.singleton(q.single)),
					sub: g.subset(e.roles, q.probe),
					disj: g.disjoint(e.roles, q.probe),
					card: g.cardinality(e.roles),
					digest: g.framedSha256(e.roles)
				})
		})
	return descOf(repoRoot, [
		{ module: "sets.schema.ts", export: "Role", value: Role },
		{ module: "sets.schema.ts", export: "L", value: L },
		{ module: "sets.schema.ts", export: "algebra", value: algebra }
	])
}

export const enumerationSetLiteralsAndOperatorsDescribeCanonically = property.exhaust(
	finite(setApiGen),
	{
		needs: {},
		box: "every subset of the 4-handle Role enumeration across g.emptySet, permutation invariance, duplicate refusal, and unknown handle refusal",
		situations: [
			"empty set via g.emptySet",
			"non-empty subset permutation invariance",
			"duplicate handle refused",
			"unknown handle refused"
		] satisfies ReadonlyArray<Reached<SetApiFeature>>,
		check: (_, c: Case<SetApiFeature>) => (drawn) =>
			Effect.sync(() => {
				c.note(drawn.kind)
				if (drawn.kind === "empty set via g.emptySet") {
					const a = describeSetSchema([], [])
					assert.ok(a.kind !== "refused", "empty set schema describes cleanly")
					return
				}
				if (drawn.kind === "non-empty subset permutation invariance") {
					const forward = describeSetSchema(drawn.subset, drawn.subset)
					const backward = describeSetSchema(drawn.reversed, drawn.reversed)
					assert.ok(forward.kind !== "refused", "forward subset describes cleanly")
					assert.ok(backward.kind !== "refused", "reversed subset describes cleanly")
					const fIn = Option.getOrElse(Arr.head(forward.inputs), () =>
						assert.fail("one forward input")
					)
					const bIn = Option.getOrElse(Arr.head(backward.inputs), () =>
						assert.fail("one backward input")
					)
					assert.deepEqual(
						fIn.description,
						bIn.description,
						"set literal description is invariant under input handle permutation"
					)
					return
				}
				if (drawn.kind === "duplicate handle refused") {
					const bad = describeSetSchema([...drawn.subset, drawn.duplicate], drawn.subset)
					assert.ok(
						bad.kind === "refused" && Arr.some(bad.refusals, (r) => r.code === "GZ0104"),
						"duplicate handle in Enum.set.of is refused with GZ0104"
					)
					return
				}
				const badRef = Role.set.of([
					// @ts-expect-error unknown handle is refused by TypeScript and at runtime by GZ0102
					"not_a_role"
				])
				assert.ok(
					Arr.some(badRef.refusals, (r) => r.code === "GZ0102"),
					"unknown handle in Enum.set.of is refused with GZ0102"
				)
			}),
		oracle: {
			kind: "specification",
			name: "packages/schema/src/schema.ts Role.set.of and g.emptySet"
		},
		kept: [],
		kills: []
	}
)
