/**
 * Patterns by language: a Text.matches pattern is its pattern value, its language's key beside its spelling
 * (ir/pattern.ts PatternValue), and its spelling is no part of any identity (core/canonical.ts omitSourceLocs). So a
 * schema whose every match, guard, keyed selection, containment and derived relation reads a pattern installs the same
 * theory, every law under the same identifier with the same check identity, every relation's record and its schema's
 * fingerprint, and the same objects by kind and identifier, under any spelling of the pattern's language; a spelling of
 * another language identifies them otherwise. Each spelling's own SQL is what PostgreSQL reads: its ARE stands in what
 * the installation installs.
 *
 * The oracle is a specification: two installations are one by identity exactly when their patterns' language keys are
 * equal. The space: a pattern admitted over each family's alphabet (test/support/unit/text/generators.ts), written again in a
 * group, beside an empty piece, as an alternation of itself, or beside a code point no alphabet holds.
 *
 * An installation keeps one spelling of each language it installs (ir/pattern.ts installedSpellings), its history as a
 * roster's codes are, so a draft that only spells a pattern again in its language drafts nothing: no rename, no
 * rewrite, no VALIDATE, no index built and no rule checked again, its installation reading the ARE of the spelling the
 * installation holds; a spelling of another language is a change. A language its history does not spell takes the least
 * of the spellings the schema holds of it, by code unit, whatever order they are held in.
 */

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, finite, map } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import { compareStrings } from "#compiler/core/order.ts"
import { installedSpellings, noSpellings, type PatternValue } from "#compiler/ir/pattern.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { spelled } from "#test/support/fixtures/ir/scalar.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import {
	checksReading,
	fieldRenamedOver,
	heldSpellingsGen,
	identityOf,
	installedOf,
	installsAreOf,
	nameTakenOver,
	relationRenameCases,
	relationRenamedOver,
	respelledOver,
	renameCases,
	type SpellingCaseFeature,
	spellingCases
} from "#test/unit/deploy/pattern-identity.fixtures.ts"

/** Two spellings of one pattern install one identity exactly when they spell one language. Its rotating stream runs 60 cases, its count when it was written; its space is aimed at each of its situations (spellingCases), so its steered phase is one case per situation, derived. */
export const twoSpellingsOfAPatternInstallOneIdentityExactlyWhenTheySpellOneLanguage =
	property.explore(spellingCases, {
		needs: {},
		budget: { floor: 15 },
		check: (_, c: Case<SpellingCaseFeature>) => (s) =>
			Effect.sync(() => {
				c.note(s.respelling)
				const first = installedOf(s.first, s.bound)
				const second = installedOf(s.second, s.bound)
				const oneLanguage = s.first.pattern === s.second.pattern
				c.note(oneLanguage ? "one language, two spellings" : "two languages")
				if (oneLanguage) {
					assert.deepEqual(
						identityOf(second.snapshot),
						identityOf(first.snapshot),
						`/${s.second.spelling}/ installs what /${s.first.spelling}/ does, one language`
					)
				} else {
					assert.notDeepEqual(
						identityOf(second.snapshot).theory.laws,
						identityOf(first.snapshot).theory.laws,
						`/${s.second.spelling}/ identifies its laws otherwise than /${s.first.spelling}/`
					)
				}
				assert.ok(
					installsAreOf(second.installation, s.second),
					`the installation reads the ARE of its own spelling, /${s.second.spelling}/`
				)
				const respelled = respelledOver(first, s.second, s.first)
				assert.equal(
					respelled.change,
					oneLanguage ? "none" : "schema",
					`a draft of /${s.second.spelling}/ over /${s.first.spelling}/'s snapshot drafts ${oneLanguage ? "nothing" : "a change"}`
				)
				if (oneLanguage) {
					assert.ok(
						respelled.installsFirst,
						`the draft reads the ARE of the spelling its installation holds, /${s.first.spelling}/`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "two installations one by identity exactly when their patterns' language keys are equal"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/deploy/pattern-identity.test.ts#twoSpellingsOfAPatternInstallOneIdentityExactlyWhenTheySpellOneLanguage:-:0.1.0.0.0.3"
				),
				reason:
					"// and (?:)|\u{2603}, one language, whose session deltas' readers were named by their selections' SQL text, each spelling's ARE in it",
				since: "2026-11-24"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/deltas.ts",
				original:
					"\t\t\t...new Map(conjuncts.map((e) => [printExpr(named.expr(e)), e] as const)).entries()\n",
				replacement:
					"\t\t\t...new Map(conjuncts.map((e) => [printExpr(e), e] as const)).entries()\n",
				why: "A delta's selection is named by its SQL text, each pattern by its spelling's ARE: two spellings of one language name two selections, and the identities differ."
			},
			{
				file: "packages/engine/src/core/canonical.ts",
				original: '\t(key === "loc" && isSourceLoc(value)) || presents(holder, key)',
				replacement: '\tkey === "loc" && isSourceLoc(value)',
				why: "Identity by text: a pattern's spelling is part of every identity, so two spellings of one language are two laws, two checks and two derived relations, and every law over the pattern is identified anew."
			},
			{
				file: "packages/engine/src/ir/pattern.ts",
				original: "[pattern, history.get(pattern) ?? spelled] as const",
				replacement: "[pattern, spelled] as const",
				why: "The spellings table not read: a draft installs each language by the schema's spelling, so a re-spelling in one language moves every CHECK, generated column and index predicate that reads it, a rewrite, a VALIDATE and an index build where nothing changed."
			}
		]
	})

/** Whether a statement does work over stored rows or an index: a table, column or constraint added, dropped,
 * re-expressed or validated, an index built or dropped, a stored derived relation's table created or filled. A SET
 * COMPRESSION, which a table the rule judge makes takes after its creation, is the catalog's alone. */
const worksOverRows = (st: SqlStatement): boolean =>
	st.kind === "createTable" ||
	st.kind === "createIndex" ||
	st.kind === "dropIndex" ||
	st.kind === "createStoredTable" ||
	st.kind === "fillStored" ||
	(st.kind === "alterTable" &&
		Arr.some(
			st.actions,
			(a) =>
				a.kind !== "enableRowSecurity" &&
				a.kind !== "disableRowSecurity" &&
				a.kind !== "replicaIdentity" &&
				a.kind !== "alterConstraintDeferral" &&
				a.kind !== "setCompression"
		))

/**
 * A declared rename of the field a keyed selection and a containment read renames each law column over it, whose
 * statement names the field and whose definition reads its column (deploy/diff/declared.ts lawColumnRenames): the draft
 * renames the field's column and each law column, comments them, and drops, adds, validates, builds and checks nothing
 * again, D's keys' checks among them, which read u and ask nothing a rename moves (ir/meaning-form.ts). The oracle is a
 * specification: every statement a rename or a comment, and no step over stored rows. Its rotating stream runs 16
 * cases, its count when it was written; every case declares u's rename, so its space reaches its one situation by
 * construction (renameCases) and its steered phase is one case, derived.
 */
export const aDeclaredFieldRenameRenamesTheLawColumnsOverItByTheirDefinitions = property.explore(
	renameCases,
	{
		needs: {},
		budget: { floor: 4 },
		check: (_, c: Case<"renamed">) => (r) =>
			Effect.sync(() => {
				const drafted = fieldRenamedOver(installedOf(r.pattern, r.bound), r.pattern, r.to)
				assert.deepEqual(
					Arr.filter(drafted.statements, worksOverRows),
					[],
					`a rename of u to ${r.to} adds, drops, re-expresses, validates and builds nothing`
				)
				assert.deepEqual(drafted.rowSteps, [], `a rename of u to ${r.to} reads no stored row`)
				const kinds = new Set(Arr.map(drafted.statements, (st) => st.kind))
				if (kinds.has("renameColumn")) {
					c.note("renamed")
				}
			}),
		oracle: {
			kind: "specification",
			name: "a declared rename renames what it names and what is named by it"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/deploy/pattern-identity.test.ts#aDeclaredFieldRenameRenamesTheLawColumnsOverItByTheirDefinitions@small-stack:1.0:0.1.0.0.0.0"
				),
				reason:
					"u renamed to Bool under D's keys over t and over k, k T's u: each key's check was identified by a form naming its columns after T's fields and ordering T's scan by them, Bool before id, so the draft ran both keys' violation queries over D's rows again where a declaration only renamed what they read",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original:
					'\t\t\t\t\tcanonicalEquals(\n\t\t\t\t\t\t{ ...heldDefinition(readThrough(d)), name: "" },\n\t\t\t\t\t\t{ ...heldDefinition(definition), name: "" }\n\t\t\t\t\t)',
				replacement: "\t\t\t\t\tfalse",
				why: "A generated law column is not found by its definition, so one a declared rename names otherwise is dropped and drawn again, a rewrite of its table, where it is renamed."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\treturn this.#columns.name(name)",
				replacement: "\t\treturn name",
				why: "A column is held by the name its builder gives it, the field it reads: u renamed renames the columns of every node over it, so each key's check over u is another, and the draft runs its violation query again where a declaration only renamed what it reads."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\t\t.toSorted((a, b) => compareStrings(a.field, b.field))\n",
				replacement: "",
				why: "A scan's heading stands in its builder's order, by its fields' names: u renamed to a name before id moves every column of T's scan after it, so each key's check over T is another, and runs again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\t\t\t\t\t.toSorted((a, b) => place(a) - place(b))\n",
				replacement: "",
				why: "A region's bindings of T stand in its builder's order, by the fields they bind: u renamed past id moves k's binding, so D's keys' checks are others, and run again."
			},
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original: "check.digestUnder(names) === record.digest",
				replacement: "check.digest === record.digest",
				why: "A law's record is held to the target's check as the target names what it reads, not as the previous installation does: each check over u, renamed, is another, and the draft runs it again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\treturn this.#outside.field(relation, field) ?? newName(field)",
				replacement: "\t\treturn field",
				why: "A field is held as the target names it: u renamed, each check that reads it names the new name where the recorded check named u, so the draft runs it again."
			}
		]
	}
)

/**
 * A declared rename of T renames T's table and each law over it, D's keys' checks among them, which read T, as the
 * previous installation names it (ir/meaning-form.ts OutsideNames), and ask nothing a rename moves: the draft drops,
 * adds, validates, builds and checks nothing again. The oracle is a specification, the field rename's: every
 * statement a rename or a comment, and no step over stored rows. Its rotating stream runs 238 cases, its count when it
 * was written; every case declares T's rename, so its space reaches its one situation by construction
 * (relationRenameCases) and its steered phase is one case, derived.
 */
export const aDeclaredRelationRenameChecksNothingItReadsAgain = property.explore(
	relationRenameCases,
	{
		needs: {},
		budget: { floor: 4 },
		check: (_, c: Case<"renamed">) => (r) =>
			Effect.sync(() => {
				const drafted = relationRenamedOver(installedOf(r.pattern, r.bound), r.pattern, r.to)
				assert.deepEqual(
					Arr.filter(drafted.statements, worksOverRows),
					[],
					`a rename of T to ${r.to} adds, drops, re-expresses, validates and builds nothing`
				)
				assert.deepEqual(drafted.rowSteps, [], `a rename of T to ${r.to} reads no stored row`)
				if (Arr.some(drafted.statements, (st) => st.kind === "rename" && st.object === "TABLE")) {
					c.note("renamed")
				}
			}),
		oracle: {
			kind: "specification",
			name: "a declared rename renames what it names and what is named by it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original:
					"\t\t\t\theading: n.scanned(relation, heading),\n\t\t\t\trelation: n.relation(relation),\n\t\t\t\toccurrence,",
				replacement:
					"\t\t\t\theading: n.scanned(relation, heading),\n\t\t\t\trelation,\n\t\t\t\toccurrence,",
				why: "A scan's relation is held as the target names it: T renamed, each check that scans T is another, and the draft runs its violation query again where a declaration only renamed what it reads."
			}
		]
	}
)

/**
 * A field new to T that takes the name a declared rename gave away is no field the first installation's checks read,
 * though they read a field of its name: each check that reads it runs again, Kept's, E's k the new u, among them, and
 * none that reads the renamed field. T is mutable in both installations (mutableT), so no re-check of a data step
 * checks Kept (physical/ddl/recheck.ts re-checks the rules over a closed relation alone), and the new u's ADD COLUMN
 * fills it with the reviewer's placeholder: Kept runs again because its check's form under the first installation's
 * names reads the new u marked new (ir/meaning-form.ts newName), no name of that installation, so its record is of
 * another check, which the draft reads as no record of Kept (deploy/diff/declared.ts recordedCheck), though Kept states
 * D's names alone and restates to the law the first installation states (laws/model/restate.ts restatedLaw), and its
 * check's digest under the target's own names is its record's. The oracle is a specification: the draft's violation
 * queries are exactly the target's checks whose queries read T's new u, by the stored columns they read
 * (checksReading), and Kept's is one. Its rotating stream runs 238 cases, its count when it was written; every case
 * declares u's rename, so its space reaches its one situation by construction (renameCases) and its steered phase is
 * one case, derived.
 */
export const aFieldTakingTheNameARenameGaveAwayIsCheckedAgainByEveryCheckThatReadsIt =
	property.explore(renameCases, {
		needs: {},
		budget: { floor: 4 },
		check: (_, c: Case<"renamed">) => (r) =>
			Effect.sync(() => {
				const drafted = nameTakenOver(r.pattern, r.bound, r.to)
				const reading = checksReading(drafted.installation, "u")
				assert.ok(reading.length > 0, "Kept's check reads the new u")
				unorderedEqual(
					Arr.filter(drafted.rowSteps, Str.startsWith("the violation query of ")),
					reading,
					`with u renamed to ${r.to} and a new u, the draft checks again exactly what reads the new u`
				)
				if (Arr.some(drafted.statements, (st) => st.kind === "renameColumn")) {
					c.note("renamed")
				}
			}),
		oracle: {
			kind: "specification",
			name: "a check reading a field new to the previous installation runs again"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\treturn this.#outside.field(relation, field) ?? newName(field)",
				replacement: "\t\treturn this.#outside.field(relation, field) ?? field",
				why: "A field new to the previous installation reads as its own name: the new u reads as the u the rename gave away, Kept's check is the check its record names, and the draft checks none of the new u's values, which the ADD COLUMN's placeholder fills."
			},
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original: "\t\t\t? [[law, { ...record, digest: check.digest }]]\n\t\t\t: []",
				replacement:
					"\t\t\t? [[law, { ...record, digest: check.digest }]]\n\t\t\t: [[law, record]]",
				why: "A record of a check the target's is not stands as the law's record: its digest, of the check over the u the rename gave away, is the target's own digest of Kept's check, which reads the new u under that name, so the diff holds Kept and checks none of the new u's values."
			}
		]
	})

type SpellingFeature =
	| "a language of four spellings"
	| "two languages"
	| "a language its history spells"
	| "spellings held in another order"

/**
 * An installation spells each language it installs by its history, else by the least of the spellings it holds, by code
 * unit, whatever order they are held in (ir/pattern.ts installedSpellings): over one or two drawn languages, each a
 * pattern and three respellings of its own language, held in two drawn orders, the two tables are one, each language
 * the held spellings spell, by its key, spelled by its history's spelling or the least of all its spellings, two drawn
 * languages that are one language (`$` and the empty pattern) among them, and each held spelling installs as its
 * language's. The order a schema holds its
 * patterns in is its owned statements' order, which no meaning fixes, so a first spelling met moved with it.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const anInstallationSpellsEachLanguageByItsHistoryElseItsLeastSpellingWhateverOrderItsSpellingsAreHeldIn =
	property.explore(heldSpellingsGen, {
		needs: {},
		situations: [
			"a language of four spellings",
			"two languages",
			"a language its history spells",
			"spellings held in another order"
		] satisfies ReadonlyArray<Reached<SpellingFeature>>,
		check: (_, k: Case<SpellingFeature>) => (drawn) =>
			Effect.sync(() => {
				const installed = installedSpellings(drawn.history, drawn.held)
				const reordered = installedSpellings(drawn.history, drawn.reordered)
				unorderedEqual(
					[...reordered.table],
					[...installed.table],
					"the spellings are one whatever order they are held in"
				)
				/** Each language the held spellings spell, by its key: two drawn languages may be one, as `$` and the
				 * empty pattern are, each spelling the empty text's language alone, so a language is its key's spellings. */
				const languages = Arr.groupBy(drawn.held, (p) => p.pattern)
				for (const [pattern, spellings] of Rec.toEntries(languages)) {
					const [one] = spellings
					const least = Arr.reduce(spellings, one.spelling, (min, p) =>
						compareStrings(p.spelling, min) < 0 ? p.spelling : min
					)
					const spelled = drawn.history.get(pattern) ?? least
					assert.equal(
						installed.table.get(pattern),
						spelled,
						`a language is spelled by its history, else by its least spelling, of ${spellings.length}`
					)
					for (const p of spellings) {
						assert.equal(
							installed.of(p.spelling),
							spelled,
							`${p.spelling} installs as its language's`
						)
					}
					if (drawn.history.has(pattern)) {
						k.note("a language its history spells")
					}
				}
				k.note("a language of four spellings")
				if (Rec.keys(languages).length > 1) {
					k.note("two languages")
				}
				if (Arr.some(drawn.held, (p, i) => drawn.reordered[i] !== p)) {
					k.note("spellings held in another order")
				}
			}),
		oracle: {
			kind: "specification",
			name: "each language's spelling its history's, else the least of its held spellings by code unit, in every order"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/pattern.ts",
				original: "compareStrings(p.spelling, spelled) < 0 ? p.spelling : spelled",
				replacement: "spelled",
				why: "Each language spelled by the first of its spellings met, so two orders of one schema's patterns install two spellings of a language: the order its statements stand in spells it."
			}
		]
	})

/** A frozen schema's patterns: the spellings of one language, or of two. */
type WalkBox = "one language" | "two languages"

/** Two spellings of a language, and with them one of another, each admitted afresh, so no walk before fixed it. */
const walkSpellings = (box: WalkBox): ReadonlyArray<PatternValue> => {
	const one = [spelled("a|b"), spelled("b|a")]
	switch (box) {
		case "one language":
			return one
		case "two languages":
			return [spelled("c+"), ...one, spelled("cc*")]
	}
}

/**
 * A frozen schema's patterns are walked once however many plans spell it (ir/pattern.ts installedSpellings,
 * fixedPatterns): a frozen schema two objects deep over the spellings of one language or two, spelled a second time, is
 * walked at its root alone, each object under it fixed by the first walk, and is spelled as the first walk spelled it,
 * each language in its order; each level's plan walked every object of the schema it shares with the levels above
 * (metis's suite generate: 5.2 s of CPU over its levels).
 *
 * The box, exhausted: a schema of one language's two spellings, and one of two languages' four.
 *
 * Oracle: specification, a second walk visits the root alone and spells what the first spelled.
 */
export const aFrozenSchemasPatternsAreWalkedOnceHoweverManyPlansSpellIt = property.exhaust(
	finite(map(boolean, (two): WalkBox => (two ? "two languages" : "one language"))),
	{
		needs: { calls: callCounting },
		situations: ["one language", "two languages"] satisfies ReadonlyArray<WalkBox>,
		check: (_, k: Case<WalkBox>) => (box) =>
			Effect.gen(function* () {
				k.note(box)
				const held = walkSpellings(box)
				const schema = Object.freeze({
					relations: Object.freeze([Object.freeze({ checks: Object.freeze(held.slice(0, 2)) })]),
					statements: Object.freeze(held.slice(2))
				})
				const site = { walked: { file: "packages/engine/src/ir/pattern.ts", name: "visit" } }
				const [first, once] = yield* callCounts(
					Effect.sync(() => installedSpellings(noSpellings, schema)),
					site
				)
				const [again, twice] = yield* callCounts(
					Effect.sync(() => installedSpellings(noSpellings, schema)),
					site
				)
				assert.deepEqual(
					Arr.map([...first.table], ([, spelling]): string => spelling),
					box === "one language" ? ["a|b"] : ["c+", "a|b"],
					"each language is spelled by its least spelling, in the order the walk meets it"
				)
				assert.deepEqual(
					[...again.table],
					[...first.table],
					"a schema walked again is spelled as its first walk spelled it, in its order"
				)
				assert.equal(
					once.walked,
					5 + held.length,
					"the first walk visits every object of the schema"
				)
				assert.equal(twice.walked, 1, "a schema walked again is walked at its root alone")
			}),
		oracle: {
			kind: "specification",
			name: "a second walk of a frozen schema visits its root alone and spells what the first walk spelled"
		},
		box: "a frozen schema of one language's two spellings, and one of two languages' four",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/pattern.ts",
				original:
					"\t\t\tconst patterns = holds.length === 0 ? noPatterns : [...new Set(holds)]\n\t\t\tfixedPatterns.set(x, patterns)\n",
				replacement:
					"\t\t\tconst patterns = holds.length === 0 ? noPatterns : [...new Set(holds)]\n",
				why: "No object holding patterns is fixed: each level's plan walks every object of the schema it shares with the levels above again, metis's suite generate paying 5.2 s of CPU for it."
			},
			{
				file: "packages/engine/src/ir/pattern.ts",
				original: "\t\tif (fixed !== undefined) {\n\t\t\temit(fixed)\n",
				replacement: "\t\tif (fixed !== undefined) {\n",
				why: "An object a walk fixed holds no pattern in the next walk: a level's plan spells none of the patterns the levels below share with it, and its SQL reads each as written."
			},
			{
				file: "packages/engine/src/ir/pattern.ts",
				original: "[...new Set(holds)]",
				replacement: "[...new Set(holds)].reverse()",
				why: "An object's fixed patterns stand in another order than its walk meets them, so a schema walked again lists its languages in another order than its first walk."
			}
		]
	}
)
