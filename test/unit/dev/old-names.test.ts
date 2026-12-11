/**
 * Nothing in grizzle's tree spells its API as it was spelt before PostgreSQL's names (old-names.fixtures.ts): no
 * member of the pg namespace, no name gone from every entry, no old name read off an entry's namespace or imported from
 * a public module, no contract entry, in a document no code span of an old name and no word of a name's history, in
 * a package's source no old word in a text it shows its user, and nowhere, a path, an identifier, a key, a literal, a
 * comment or a word, a range's or a domain's retired name, the engine's internals included, and no call on a rule's
 * or a row's callback parameter of a member that value does not hold (`r.eq`, `r.param`, `row.eq`), and outside the
 * packages' sources no member of a rule or a compute namespace written by substitution but through the typed spelling
 * helpers (`r.${op}(`, `Logic.${op}(`), but where another owner
 * spells it (PostgreSQL's, Effect's tracer's, the testing library's, the command-line generator's OpenAPI contract).
 * The documents (README, CONTRIBUTING, SKILL and docs/), the root's configurations, the tests, the benchmarks,
 * the scripts and the packages' sources are read whole, so a program a test builds as a string is held as a module
 * is; the scripts that rewrite a consumer's old spellings (the codemod, scripts/dev/star-imports.sh and its plugin,
 * and consumer-dump's restates, scripts/consumer-dump.sh and scripts/consumer-dump/) are no file of the scan, since
 * spelling them is their job.
 *
 * Oracle: the specification, the old spellings Bjorn's cutover deletes, read over the checkout's files.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { oldNameFiles } from "#test/unit/dev/old-names.dictionary.ts"
import { oldSpellingsOf } from "#test/unit/dev/old-names.fixtures.ts"

/** No file of the documents, the configurations, the tests, the benchmarks, the scripts or the sources holds an old spelling of grizzle's API or a retired word. */
export const noFileSpellsGrizzlesApiAsItWasSpeltBefore = property.exhaust(oldNameFiles, {
	box: "every document, configuration, test, benchmark, script and source module of the checkout, the scan's own modules and the codemod apart",
	needs: { checkout: Checkout.dir },
	situations: [],
	check: (resources) => (file) =>
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
			const spellings = yield* oldSpellingsOf(checkout, file)
			assert.deepEqual(spellings, [])
		}),
	oracle: {
		kind: "specification",
		name: "the old spellings the cutover deletes, read over the checkout's files"
	},
	show: (file) => file,
	kept: [],
	kills: [
		{
			file: "packages/engine/src/core/decoder.ts",
			original:
				" * child a parent may lack is a relation's rows, read where they hold, or a variant's arm, never an optional value.",
			replacement: ' * child a parent may lack is delivered `"option"`, an optional value.',
			why: "The engine's own account of a delivery states the banned delivery of a value that may be absent again: grizzle's language states optional semantics, which the cutover deleted."
		},
		{
			file: "docs/reads-and-writes.md",
			original: 'delivery `"array"` or `"one"`',
			replacement: 'delivery `"array"`, `"option"` or `"one"`',
			why: "The reference documents the banned delivery: a reader learns to state a value that may be absent."
		},
		{
			file: "README.md",
			original: "export const feed = g.query(Member).rule((r) => {",
			replacement: "export const feed = g.query(Member).rule((r) => { const old = pg.integer",
			why: "A README block reads the pg namespace's integer, a name the root exports as int4: the reference spells the API as it was."
		},
		{
			file: "packages/engine/src/core/errors.ts",
			original: "the installation installs no domain ",
			replacement: "the installation installs no contract ",
			why: "A refusal names a domain by its old name, contract: grizzle's voice teaches the vocabulary the cutover deleted to every user who reads it."
		},
		{
			file: "packages/engine/src/check/allen.ts",
			original: "export interface Range {",
			replacement: "export interface Span {",
			why: "An engine-internal type keeps a range's old name: no user reads it, but the engine half speaks the vocabulary the cutover retired, which every reader of the source relearns."
		},
		{
			file: "test/support/agreement/changesets.ts",
			original: '\t\t\t\t\t\t"export type Expect<T extends true> = T",',
			replacement: '\t\t\t\t\t\t"export type Expect<T extends true> = T // typeof pg.bigint",',
			why: "A program a test builds as a string reads the pg namespace, which tsgo then reports as no name: an embedded old spelling the scan must find as it finds one in a module."
		},
		{
			file: "test/types/changeset/budget/members.ts",
			original:
				'return q.match(P, stored).where(Logic.eq(stored.package, param("package", Name))).find(stored)',
			replacement:
				'return q.match(P, stored).where(q.eq(stored.package, q.param("package", Name))).find(stored)',
			why: "A program a test builds as a string calls its rule's eq and param, members the rule no longer holds: tsgo refuses it only when the cost gate compiles it, and the scan must refuse it first."
		},
		{
			file: "test/support/agreement/attachments.ts",
			original: `\`.where(\${computeCall("Logic", child.filter.op, \`\${childScope}.\${child.filter.field}, p.\${child.filter.parent}\`)})\``,
			replacement: `\`.where(r.\${child.filter.op}(\${childScope}.\${child.filter.field}, p.\${child.filter.parent}))\``,
			why: "A generator writes a child's comparison as a member of its rule chosen by substitution, which no type reads: it spelt `r.le` after the comparison moved to Logic, and only the population's program failed. The scan must refuse the substitution where it is written."
		},
		{
			file: "docs/reads-and-writes.md",
			original: "(b) => Logic.eq(b.bits, Num.floatBits(b.value))",
			replacement: "(b) => b.eq(b.bits, Num.floatBits(b.value))",
			why: "The reference's row check calls a row's eq, which a row no longer holds: a reader learns a spelling grizzle refuses."
		},
		{
			file: "packages/engine/src/schema/api.ts",
			original:
				'`on(select(T, (t) => Logic.and([Logic.eq(t.kind, "x"), Logic.eq(t.root, t.id)])), "id")`',
			replacement: '`on(select(T, (t) => t.and([t.eq(t.kind, "x"), t.eq(t.root, t.id)])), "id")`',
			why: "The engine's own account of contained shows a selection calling its row's and and eq, which a row no longer holds: the API's doc teaches the old spelling at the call site."
		}
	]
})
