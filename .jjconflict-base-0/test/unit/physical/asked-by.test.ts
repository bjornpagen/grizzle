/**
 * Every refusal of an index request names the reads that asked for it: index planning takes each request with its
 * askers, one at least (ir/products.ts AskedIndexRequest, IndexAsker), a served program by its login, its name and its
 * Description's logical location (ir/desc.ts programAt), never its file, which no recorded text names (core/loc.ts
 * formatLoc), so no request reaches it and no refusal of one is written without
 * them, and a request many reads make is planned once, its refusal naming them all (physical/indexes/engine.ts
 * everyAsker, askedLabel). Where a request carried what it asked alone, metis's generate refused
 * "UnrepresentableKey at access index request on SnapshotSingle(value) for equality lookup" naming no read (METIS-TSGRADE's
 * probe6 at 1b28f756), and finding the read that asked took an instrumented build of the consumer.
 *
 * The box: Note(id, text), keyed by its id, its text of no byte bound with no digest declared; a login serving one to
 * three of its reads, two binding the text alone by equality, a lookup no index finds its rows by, which the
 * installation refuses as UnrepresentableKey, and one binding its id.
 *
 * Oracle: the specification. The draft is refused exactly where a text read is served, the refusal naming each served
 * text read by its login, its name and its Description's logical location, and no other read, and naming no file of
 * this box's fixtures.
 *
 * Features: one text read refused; both refused, named in one refusal; the key read beside them; the key read alone.
 *
 * Budget: a request many reads make is labelled once, of every asker once (physical/indexes/engine.ts everyAsker), so
 * its labels' work is linear in its askers. The box: a login serving 1 to 32 copies of the key read, each its own
 * program asking the one request of Note's key. Oracle: the counted calls of the draft's labels (kernel/calls.ts
 * callCounts), each copy's draft against one copy's: as many labels, and one more asker spelled for each copy more.
 * Where each request spelled its own label of every asker of its text, k copies spelled k labels of k askers each,
 * metis's suite installation 32,594 labels of 453 MB live from index planning to its draft, which ran it out of heap
 * (grizzle d7eb312e).
 */
import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case as CaseOf, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { callCounts } from "#test/support/kernel/calls.ts"
import {
	caseGen,
	copiesOf,
	drafted,
	labelSites,
	refusalOf,
	textReads
} from "#test/unit/physical/asked-by.fixtures.ts"

type Feature =
	| "one text read refused"
	| "both text reads named in one refusal"
	| "the key read beside a text read"
	| "the key read alone"

/** A refusal of an index request names every program that asked for it, at its call site, and no other. */
export const aRefusedRequestNamesEveryReadThatAskedForIt = property.exhaust(caseGen, {
	needs: {},
	situations: [
		"one text read refused",
		"both text reads named in one refusal",
		"the key read beside a text read",
		"the key read alone"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check: (_, notes: CaseOf<Feature>) => (c) =>
		Effect.gen(function* () {
			const refusal = yield* refusalOf(c)
			const asked = Arr.filter(c, (name) => textReads.has(name))
			if (!Arr.isReadonlyArrayNonEmpty(asked)) {
				notes.note("the key read alone")
				assert.equal(refusal, undefined, "a login serving the key read alone drafts")
				return
			}
			notes.note(
				asked.length > 1 ? "both text reads named in one refusal" : "one text read refused"
			)
			if (Arr.contains(c, "byId")) {
				notes.note("the key read beside a text read")
			}
			assert.ok(
				refusal !== undefined && Str.includes("UnrepresentableKey")(refusal),
				`a login serving a text read is refused: ${String(refusal)}`
			)
			for (const name of c) {
				const named = Str.includes(`login app's program ${name} (query.rule)`)(refusal)
				assert.equal(
					named,
					textReads.has(name),
					`the refusal names ${name} at its logical location exactly where it asked for the refused request: ${refusal}`
				)
			}
			assert.ok(
				!Str.includes("asked-by.fixtures.ts")(refusal),
				`the refusal names no read's file: ${refusal}`
			)
		}),
	oracle: {
		kind: "specification",
		name: "the draft refused exactly where a text read is served, naming each served text read by its login, its name and its logical location, and no other, and no file"
	},
	box: "a login serving one to three of Note's reads, two binding its text of no byte bound alone and one its key",
	kept: [
		{
			token: ReplayToken(
				"test/unit/physical/asked-by.test.ts#aRefusedRequestNamesEveryReadThatAskedForIt:-:0.0.0.0"
			),
			reason:
				"a login serving alsoByText alone: the installation refused Note(text) as UnrepresentableKey naming the request and no read, as metis's generate refused SnapshotSingle(value) (METIS-TSGRADE's probe6 at 1b28f756), where the refusal names the program and its logical location",
			since: "2026-11-28"
		}
	],
	kills: [
		{
			file: "packages/engine/src/physical/indexes/engine.ts",
			original: `\t\`\${requestLabel(asked.request)}, asked by \${asked.askedBy.map(askerText).join("; ")}\`\n`,
			replacement: "\trequestLabel(asked.request)\n",
			why: "A refusal names the request alone: a login serving alsoByText is refused as UnrepresentableKey on Note(text) naming no read, so its author cannot tell which program asked."
		},
		{
			file: "packages/engine/src/core/loc.ts",
			original: `\treturn path === "" ? loc.label : \`\${loc.label} at \${path}\``,
			replacement: `\tconst site = "site" in loc ? siteText(loc.site, process.cwd()) : undefined\n\tconst head = path === "" ? loc.label : \`\${loc.label} at \${path}\`\n\treturn site === undefined ? head : \`\${head} (\${site})\``,
			why: "A location's text names its call site again: the refusal names each asker's file and line, so a recorded refusal changes wherever the checkout stands or a line moves (ruling (a), 46ad1d911e)."
		},
		{
			file: "packages/engine/src/physical/indexes/engine.ts",
			original: "\t\t\ta.askedBy\n\t\t)\n",
			replacement:
				'\t\t\taskers.has(defined(texts[at], "a text per request")) ? [] : a.askedBy\n\t\t)\n',
			why: "A request two reads make keeps its first asker alone: a login serving byText and alsoByText is refused naming one of them, the other read asking the same refused request unnamed."
		}
	]
})

/** The label counts of the draft of a login serving `copies` copies of the key read (labelSites). */
const labelCounts = (copies: number) =>
	Effect.flatMap(copiesOf(copies), (configured) =>
		Effect.map(callCounts(drafted(configured), labelSites), ([, counted]) => counted)
	)

/**
 * A request many reads make is labelled once, of every asker once: a login serving k copies of one read spells as many
 * labels as one serving one copy, and k - 1 more askers.
 *
 * Budget: 2, 3, 8 and 32 copies, each counted against one.
 */
export const aRequestManyReadsMakeIsLabelledOnceOfEveryAskerOnce = property.exhaust(
	finite((source) => source.draw(element([2, 3, 8, 32]))),
	{
		needs: { calls: callCounting },
		situations: [],
		check: () => (copies) =>
			Effect.gen(function* () {
				const one = yield* labelCounts(1)
				const many = yield* labelCounts(copies)
				assert.equal(
					many.askedLabel,
					one.askedLabel,
					`${String(copies)} copies of one read spell as many labels as one copy`
				)
				assert.equal(
					many.askerText - one.askerText,
					copies - 1,
					`${String(copies)} copies of one read spell one asker more for each copy more`
				)
			}),
		oracle: { kind: "specification", name: "the counted calls of the draft's labels" },
		box: "a login serving 1, 2, 3, 8 or 32 copies of Note's key read, each its own program asking one request",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\t\t\tconst label = a.label\n",
				replacement: "\t\t\t\tconst label = askedLabel(a)\n",
				why: "Each request spells its own label of every asker of its text: k copies of one read spell k labels of k askers each, metis's suite installation 32,594 labels of 453 MB, which ran its generate out of heap."
			}
		]
	}
)
