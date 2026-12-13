import { Array as Arr, String as Str } from "effect"

/**
 * Where a registered difference comes from: a red dropped at F (the full suite's reds, item 192), a NEON-SWEEP finding
 * deferred past F, or an improvement v2 makes on purpose (a G7 migration, a redesigned feature).
 */
type Origin = "droppedRed" | "deferredFinding" | "improvement"

/**
 * How a registered difference is recognized in a report's difference lines: not yet bound to one (it is seeded from
 * its origin and waits for the first run that shows it), or bound by the texts a difference line holds.
 */
type Binding =
	| { readonly kind: "unbound" }
	| { readonly kind: "bound"; readonly holds: readonly [string, ...ReadonlyArray<string>] }

/**
 * A row of the improvements register: a difference between the reference and the candidate that is expected, by its
 * id, origin, area and why; every other difference is a bug.
 */
interface Row {
	readonly id: string
	readonly origin: Origin
	readonly area: string
	readonly why: string
	readonly binding: Binding
}

const deferred = (area: string): Row => ({
	id: `neon-sweep-${area}`,
	origin: "deferredFinding",
	area,
	why: `NEON-SWEEP's ${area} verdicts (research/NEON-SWEEP/verdicts/${area}.md) not landed on F: v2 redesigns what they name, so its outputs may differ there`,
	binding: { kind: "unbound" }
})

const dropped = (area: string, classes: string): Row => ({
	id: `red-192-${area}`,
	origin: "droppedRed",
	area,
	why: `F's full-suite reds in ${area} (item 192: ${classes}), dropped at the freeze: F's behaviour there is a known bug v2 does not reproduce`,
	binding: { kind: "unbound" }
})

/** The register, seeded at F with every dropped red class of item 192 and every deferred NEON-SWEEP area. */
const register: ReadonlyArray<Row> = [
	{
		id: "pool-sessions",
		origin: "improvement",
		area: "runtime",
		why: "v1 holds a row for each pool session it opens (`__grizzle_<root>.__sessions`), so that table's rows follow the pool's concurrency, never the program; v2 has no such table (docs/names.md deletes the concept)",
		binding: { kind: "bound", holds: [".__sessions "] }
	},
	dropped("migrate", "apply, redraft, old-colour-serves, family-renames, role-space"),
	dropped("write", "fill-order, whole-call, swarm/families, reinsert, oracle"),
	dropped("isolation", "probes case 4 (item 142), revocation"),
	dropped("plan-bounds", "planned-queries, first-plans, realized-variant, publish-budget"),
	dropped("derived", "founding-needs, founding-bound"),
	dropped("adapter", "warm-pool, second-call"),
	dropped("physical", "digest-seeks, index-directions, indexes, serving"),
	...Arr.map(
		[
			"core-identity",
			"ddl",
			"deploy-diff",
			"eq-classes",
			"eq-scalar",
			"ir-desc",
			"isolation",
			"key-repr",
			"live-served",
			"migrate",
			"optimize",
			"row-decode",
			"runtime-write",
			"scalar-compute",
			"shapes",
			"sql-bind",
			"theory",
			"types-fields",
			"wire",
			"write-family"
		] as const,
		deferred
	)
]

/** A difference line as the register classifies it: a bug, or a registered row's. */
type Classified =
	| { readonly kind: "bug"; readonly line: string }
	| { readonly kind: "registered"; readonly line: string; readonly id: string }

/** Classifies one difference line: the first bound row whose every text the line holds, else a bug. */
export const classify = (line: string): Classified => {
	for (const row of register) {
		if (
			row.binding.kind === "bound" &&
			Arr.every(row.binding.holds, (text) => Str.includes(text)(line))
		) {
			return { kind: "registered", line, id: row.id }
		}
	}
	return { kind: "bug", line }
}

/** The register's rows still unbound: each waits for the run that first shows its difference. */
export const unbound = (): ReadonlyArray<string> =>
	Arr.flatMap(register, (row) =>
		row.binding.kind === "unbound" ? [`${row.id} (${row.origin}): ${row.why}`] : []
	)
