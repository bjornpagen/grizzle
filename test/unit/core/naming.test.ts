/**
 * The name ledger (core/naming.ts): an allocating Naming names each identity it is asked for once, readably and within
 * its namespace's bound, and the ledger it leaves names every identity alike in the next compile, whatever order that
 * compile asks in.
 *
 * - Injective: no two identities hold one name in a pool they share (Namespace), and no allocation takes a name the
 *   ledger it started from retired or a name grizzle fixes (fixedNames).
 * - Readable: a name is its namespace's lead and its spelling cut at a segment boundary to the bound less the room of
 *   its ordinal, `_<n>` for n of 2 or more; the bare spelling where it fits and is free; within 62 bytes for a name that
 *   makes a pg_type and 63 otherwise.
 * - Stable: an allocating Naming over the ledger a compile left names each identity it holds as that compile did, asked
 *   in reverse order, and retires every identity it is not asked for, whose name no later allocation takes.
 * - Versioned: a changed definition of an addressed function takes `<base>_v<n>`, its last version standing superseded.
 *
 * Oracle: the specification above, checked name by name over the requests drawn.
 *
 * Features: spellings of one word, of many, past the bound; namespaces sharing pools (a key's constraint and the
 * client relations) and apart; a spelling taken twice and thrice; a fixed name spelled.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, finite, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	cutSpelling,
	emptyLedger,
	type Namespace,
	namespace,
	Naming,
	type NameRequest
} from "#compiler/core/naming.ts"

/** What a case reaches. */
type Shape = "a bare spelling" | "an ordinal" | "a cut spelling" | "a retired name passed over"

/** The spelling words drawn: few, so spellings meet, and one long, so a spelling passes its bound. */
const word = element(["ledger", "doc", "at", "pk", "nfc", "x".repeat(40), "now", "a1"])

const namespaces: ReadonlyArray<Namespace> = [
	namespace.internalsRelation,
	namespace.internalsFunction,
	namespace.clientRelation,
	namespace.index,
	namespace.key("Doc"),
	namespace.bound("constraint", "Doc"),
	namespace.bound("constraint", "Item")
]

/** The pools a namespace occupies, as the specification states them (Namespace). */
const poolsOf = (ns: Namespace): ReadonlyArray<string> => {
	switch (ns.kind) {
		case "internals":
			return [`internals.${ns.catalog}`]
		case "client":
			return [`client.${ns.catalog}`]
		case "index":
			return ["client.relation"]
		case "key":
			return [`constraint:${ns.on}`, "client.relation"]
		case "bound":
			return [`${ns.catalog}:${ns.on}`]
		default:
			return [ns.kind]
	}
}

const leadOf = (ns: Namespace): string => (ns.kind === "internals" ? "" : "__")

const boundOf = (ns: Namespace): number =>
	ns.kind === "index" ||
	ns.kind === "key" ||
	(ns.kind !== "bound" && "catalog" in ns && ns.catalog === "relation")
		? 62
		: 63

const requestOf = (i: number, segments: ReadonlyArray<string>, ns: Namespace): NameRequest => ({
	canonical: `test(${i})`,
	segments,
	display: `identity ${i}`,
	place: { form: "ledgered", namespace: ns }
})

/** An allocating Naming names injectively, readably and stably. */
export const anAllocatingNamingNamesInjectivelyReadablyAndStably = property.explore(
	(s) =>
		s.draw(
			array(
				(t) => ({
					segments: t.draw(array((u) => u.draw(word), { min: 1, max: 4 })),
					ns: t.draw(element(namespaces)),
					asked: t.draw(int(0, 1))
				}),
				{ min: 1, max: 24 }
			)
		),
	{
		needs: {},
		budget: { floor: 75, steered: 200 },
		situations: [
			"a bare spelling",
			"an ordinal",
			"a cut spelling",
			"a retired name passed over"
		] satisfies ReadonlyArray<Reached<Shape>>,
		check: (_, c: Case<Shape>) => (drawn) =>
			Effect.sync(() => {
				const first = Naming.allocating(emptyLedger)
				const requests = drawn.map((d, i) => requestOf(i, d.segments, d.ns))
				const names = requests.map((r) => first.nameOf(r))
				const held = new Map<string, string>()
				for (const [i, r] of requests.entries()) {
					const name = names[i] ?? ""
					const ns = r.place.namespace
					assert.equal(first.nameOf(r), name, "one identity, one name")
					assert.ok(Buffer.byteLength(name) <= boundOf(ns), `${name} within its bound`)
					assert.ok(name.startsWith(leadOf(ns)), `${name} led by its namespace's lead`)
					assert.ok(
						!(ns.kind === "internals" && name.startsWith("_")),
						`${name} leads no _ in the internals`
					)
					const body = name.slice(leadOf(ns).length)
					const ordinal = /_(\d+)$/.exec(body)
					const spelled = r.segments.join("_")
					const room = boundOf(ns) - leadOf(ns).length
					if (body === cutSpelling(r.segments, room)) {
						c.note(body === spelled ? "a bare spelling" : "a cut spelling")
					} else {
						assert.ok(ordinal !== null, `${name} is its spelling or its spelling and an ordinal`)
						const n = Number(ordinal?.[1])
						assert.ok(n >= 2, `${name}'s ordinal is 2 or more`)
						assert.equal(body, `${cutSpelling(r.segments, room - `_${n}`.length)}_${n}`)
						c.note("an ordinal")
					}
					for (const p of poolsOf(ns)) {
						const key = `${p}\u0000${name}`
						const other = held.get(key)
						assert.ok(
							other === undefined || other === r.canonical,
							`${name} names one identity in ${p}`
						)
						held.set(key, r.canonical)
					}
					assert.ok(
						!(ns.kind === "internals" && ns.catalog === "relation" && name === "ledger"),
						"no allocation takes a fixed name"
					)
				}
				const ledger = first.ledger()
				const second = Naming.allocating(ledger)
				const kept = requests.filter((_, i) => drawn[i]?.asked === 1)
				for (const r of kept.toReversed()) {
					assert.equal(
						second.nameOf(r),
						names[requests.indexOf(r)],
						"the ledger names a kept identity alike"
					)
				}
				/** Each retired name, by every pool it stood in. */
				const retired = new Set(
					requests
						.filter((r) => !kept.includes(r))
						.flatMap((r) =>
							poolsOf(r.place.namespace).map((p) => `${p}\u0000${names[requests.indexOf(r)]}`)
						)
				)
				const after = second.ledger()
				assert.equal(Object.keys(after.live).length, new Set(kept.map((r) => r.canonical)).size)
				for (const [i, d] of drawn.entries()) {
					const again = second.nameOf(requestOf(requests.length + i, d.segments, d.ns))
					if (poolsOf(d.ns).some((p) => retired.has(`${p}\u0000${again}`))) {
						assert.fail(`${again} retired and allocated again`)
					}
					if (retired.size > 0 && again !== names[i]) {
						c.note("a retired name passed over")
					}
				}
			}),
		oracle: { kind: "specification", name: "the ledger's rules, checked name by name" },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/naming.ts",
				original:
					"\t\treturn poolsOf(ns).every((p) => !isFixedIn(name, p) && !(this.#taken.get(p)?.has(name) ?? false))",
				replacement: "\t\treturn poolsOf(ns).every((p) => !isFixedIn(name, p))",
				why: "occupancy unread: two identities of one spelling take one name; the injective check fails."
			},
			{
				file: "packages/engine/src/core/naming.ts",
				original:
					"\t\tfor (const r of this.#retired) {\n\t\t\tthis.#take(r.namespace, r.name)\n\t\t}",
				replacement: "",
				why: "retired names not taken: a later allocation reuses one; the retired check fails."
			},
			{
				file: "packages/engine/src/core/naming.ts",
				original: '\t\t\treturn ns.catalog === "relation" ? typeNameBytes : identifierBytes',
				replacement: "\t\t\treturn identifierBytes",
				why: "a relation's name of 63 bytes, whose array type PostgreSQL clips; the bound check fails."
			}
		]
	}
)

/** A changed definition of an addressed function takes its next version, its last standing superseded. */
export const aChangedDefinitionTakesItsNextVersion = property.exhaust(finite(int(1, 3)), {
	needs: {},
	situations: [],
	check: () => (changes: number) =>
		Effect.sync(() => {
			const request: NameRequest = {
				canonical: "fn(6:borrow)",
				segments: ["take", "keys"],
				display: "the function take keys",
				place: { form: "versioned", namespace: namespace.internalsFunction, first: { kind: "spelled" } }
			}
			let ledger = emptyLedger
			const names: Array<string> = []
			for (let v = 0; v <= changes; v++) {
				const naming = Naming.allocating(ledger)
				names.push(naming.version(request, `definition ${v}`, "(bigint[])"))
				assert.equal(
					naming.version(request, `definition ${v}`, "(bigint[])"),
					names[v],
					"one definition, one name"
				)
				ledger = naming.ledger()
			}
			assert.deepEqual(names, [
				"take_keys",
				...Array.from({ length: changes }, (_, i) => `take_keys_v${i + 2}`)
			])
			const standing = Naming.allocating(ledger)
				.standing()
				.map((s) => s.name)
			assert.deepEqual(
				standing,
				names.slice(0, -1),
				"every superseded version stands until dropped"
			)
		}),
	oracle: { kind: "specification", name: "D6's versioned names" },
	box: "one to three changes of a definition",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/core/naming.ts",
			original:
				'\t\tif (before !== undefined && before.kind === "versioned" && before.definition === definition) {',
			replacement: '\t\tif (before !== undefined && before.kind === "versioned") {',
			why: "a changed definition keeps its name; the versions check fails."
		}
	]
})
