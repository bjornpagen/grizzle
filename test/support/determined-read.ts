/**
 * One read of an insert-only relation R(u, …) under the unit U at u, as the borrow rules see it (analysis/isolation
 * borrows.ts memberBorrows): R keyed by declared keys over its other fields, read with each field bound as a test states
 * it and u bound to nothing, so the read is keyed only through the sites its bound fields determine (determinedSites).
 */
import { Array as Arr } from "effect"
import { borrowInstallation } from "#compiler/analysis/isolation/borrows.ts"
import type {
	FieldBinding,
	MemberFacts,
	ReadBinding,
	RelationFacts,
	UnionRows
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

/** The installation holding R, insert-only, keyed by `keys` in their order, under U at u. */
export const determinedInstallation = (keys: ReadonlyArray<ReadonlyArray<string>>) =>
	borrowInstallation(
		new Map<string, RelationFacts>([
			[
				"R",
				{
					triggerLaws: [],
					keys,
					primary: keys[0] ?? [],
					exclusions: [],
					generated: [],
					countedGroups: [],
					families: [],
					references: [],
					containments: [],
					inserts: { kind: "repeatable" },
					upkept: []
				}
			]
		]),
		[new Map<string, ReadonlySet<TablePrivilege>>([["R", new Set(["SELECT", "INSERT"])]])],
		new Map([["R", { unit: "U", fields: [{ key: "u", field: "u" }] }]]),
		new Map(),
		new Set(),
		new Set(),
		new Map(),
		new Map()
	)

/** One member, one statement reading R with its fields bound as `bound` states. */
export const determinedRead = (bound: ReadonlyArray<FieldBinding>): MemberFacts => ({
	name: "read",
	statements: [
		{
			writes: [],
			reads: [
				{
					relation: "R",
					mode: "positive",
					base: "positive",
					probes: [],
					columns: [],
					bound
				}
			],
			probes: [],
			cores: [],
			uses: [],
			ctes: [],
			fills: [],
			stashes: true
		}
	]
})

/** A parameter's binding. */
export const param = (name: string): ReadBinding => ({ kind: "param", name })

/** An own column's binding, which holds no value the call holds. */
export const column = (name: string): ReadBinding => ({
	kind: "own",
	alias: "s",
	column: name,
	rows: "many"
})

/** The rows of the UNION numbered `union`. */
export const rowsOf = (union: number): UnionRows => ({ uses: [], union })

/** U's learned sites, each as `field=:param` joined by commas, one per key. */
export const learnedSites = (borrows: ReadonlyArray<Borrow>): ReadonlyArray<string> =>
	Arr.flatMap(borrows, (b) =>
		b.lock.kind === "unit" && b.lock.unit === "U"
			? Arr.flatMap(b.keys, (k) =>
					k.kind === "learned"
						? Arr.map(k.keys, (key) =>
								Arr.join(
									Arr.map(key, (f) =>
										f.source.kind === "param" ? `${f.field}=:${f.source.name}` : f.field
									),
									","
								)
							)
						: [k.kind]
				)
			: []
	)
