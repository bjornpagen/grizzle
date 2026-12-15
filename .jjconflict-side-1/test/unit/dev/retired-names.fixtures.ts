/**
 * What retired-names.test.ts reads: the retired terms of docs/names.md, every file of the tree they are refused in, and
 * the uses of a retired word that are ordinary English rather than the retired concept.
 *
 * The terms are generated from the table's first column: each `;`-separated term, its parenthesized qualifier and its
 * backticked code spellings set apart, and each code spelling on its own. A term is a sequence of words, a text's words
 * read as an identifier's parts are (camelCase, snake_case, kebab-case and paths split apart, lowercased), so `borrow`
 * refuses `Borrow`, `borrowChecker` and `borrow_set` alike; a code spelling of several words is refused written as
 * one word too (`ChangeSet`, `changeset`). A term's last word stands in its inflections: a plural (`s`, `es`, `ies`) and
 * a past or a present participle (`sealed`, `staged`, `stepping`); a plural the table writes is not read back to its
 * singular, which is another word (`records` and Effect's `Record`, `contexts` and its `Context`). A
 * file is read as one stream of words, so a term a line break splits is still the term. A term whose words stand
 * together in any row's other columns, a semantic or a PostgreSQL name, is a name kept, never refused (`relation` of
 * base relation, `check` of CHECK constraint, `carrier` of an aggregate's carrier).
 *
 * A retired word in ordinary English (a UTF-16 code unit, git's working tree, an Effect Scope) stands only where an
 * allowance names its file, its phrase and why it is not the retired concept; an allowance that admits no use the law
 * would refuse without it, of a file the law reads, is itself refused, so the list never outlives the uses it admits.
 */
import { regex } from "arkregex"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import {
	directoryEntries,
	directoryNames,
	fileText,
	isDirectory,
	joinPath,
	repoRoot
} from "#test/support/files.ts"

/** A retired term: its spellings' words, as read off a text, and the names each row the term retires it in gives. */
interface RetiredTerm {
	readonly spelled: string
	readonly words: ReadonlyArray<string>
	readonly replacements: ReadonlyArray<string>
}

/** The words of a text, as an identifier's parts: split at case changes and at every non-letter, lowercased. */
const wordsOf = (text: string): ReadonlyArray<string> => Arr.map(wordsAt(text), (w) => w.word)

/** The words of a text, each with its 1-based line. */
const wordsAt = (text: string): ReadonlyArray<{ readonly word: string; readonly line: number }> =>
	Arr.flatMap(Str.split(text, "\n"), (line, index) =>
		Arr.map(
			Arr.fromIterable(
				Str.matchAll(regex("[A-Za-z]+", "g"))(
					Str.replace(
						regex("([A-Z]+)([A-Z][a-z]{2,})", "g"),
						"$1 $2"
					)(Str.replace(regex("([a-z0-9])([A-Z])", "g"), "$1 $2")(line))
				)
			),
			(match) => ({ word: Str.toLowerCase(match[0]), line: index + 1 })
		)
	)

/** The forms a term's last word stands in: itself, its plurals and its participles. */
const formsOf = (word: string): ReadonlyArray<string> => {
	const stem = Str.endsWith("e")(word) ? Str.slice(0, -1)(word) : word
	const last = Str.slice(-1)(word)
	const doubled = regex("[^aeiou][aeiou][bdgmnprt]$").test(word) ? `${word}${last}` : word
	return Arr.dedupe([
		word,
		`${word}s`,
		`${word}es`,
		...(Str.endsWith("y")(word) ? [`${Str.slice(0, -1)(word)}ies`] : []),
		`${stem}ed`,
		`${doubled}ed`,
		`${stem}ing`,
		`${doubled}ing`
	])
}

/** A term's word sequences: its words, each inflection of the last, and, for several words, the words written as one. */
const sequencesOf = (words: ReadonlyArray<string>): ReadonlyArray<ReadonlyArray<string>> => {
	const head = Arr.take(words, words.length - 1)
	const last = words[words.length - 1] ?? ""
	const inflected = Arr.map(formsOf(last), (form) => [...head, form])
	return words.length > 1
		? [...inflected, ...Arr.map(formsOf(Arr.join(words, "")), (form) => [form])]
		: inflected
}

/** The indexes in `text` at which the words `words` stand together, exactly. */
const exactly = (
	text: ReadonlyArray<string>,
	words: ReadonlyArray<string>
): ReadonlyArray<number> =>
	Arr.filter(
		Array.from({ length: Math.max(0, text.length - words.length + 1) }, (_, i) => i),
		(i) => Arr.every(words, (word, j) => text[i + j] === word)
	)

/** The cells of a row of a markdown table, an escaped `\|` kept inside its cell. */
const cellsOf = (row: string): ReadonlyArray<string> =>
	Arr.map(Str.split(Str.slice(1, -1)(Str.trim(row)), regex("(?<!\\\\)\\|")), (cell) =>
		Str.replaceAll("\\|", "|")(Str.trim(cell))
	)

/** The table's rows: every line of docs/names.md that is a row of its table, its header and separator apart. */
const tableRows = (names: string): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.map(
		Arr.filter(
			Str.split(names, "\n"),
			(line) => Str.startsWith("| ")(line) && !Str.startsWith("| Old grizzle term")(line)
		),
		cellsOf
	)

/**
 * The terms a first-column cell retires: each prose term, its qualifier and code apart, and each code spelling, a code
 * spelling of alternatives (`array | one`) each alternative.
 */
const spellingsOf = (cell: string): ReadonlyArray<string> => [
	...Arr.map(Str.split(cell, ";"), (part) =>
		Str.trim(
			Str.replace(regex("\\([^)]*\\)", "g"), "")(Str.replace(regex("`[^`]*`", "g"), "")(part))
		)
	),
	...Arr.flatMap(Arr.fromIterable(Str.matchAll(regex("`([^`]*)`", "g"))(cell)), (m) =>
		Arr.map(Str.split(m[1] ?? "", "|"), Str.trim)
	)
]

/** A cell of the table as plain text: its bold marks dropped. */
const plain = (cell: string): string => Str.replaceAll("**", "")(cell)

/**
 * The retired terms of docs/names.md's table, each once with the names of every row that retires it, a term the
 * other columns name kept apart.
 */
const retiredTermsOf = (names: string): ReadonlyArray<RetiredTerm> => {
	const rows = tableRows(names)
	const kept = Arr.map(rows, (cells) => wordsOf(`${cells[1] ?? ""} ${cells[2] ?? ""}`))
	const found = Arr.flatMap(rows, (cells) =>
		Arr.flatMap(spellingsOf(cells[0] ?? ""), (spelled) => {
			const words = wordsOf(spelled)
			return words.length === 0 || Arr.some(kept, (text) => exactly(text, words).length > 0)
				? []
				: [
						{
							spelled,
							words,
							replacement: `${plain(cells[1] ?? "")} (semantic) and ${plain(cells[2] ?? "")} (PostgreSQL)`
						}
					]
		})
	)
	const keyOf = (words: ReadonlyArray<string>): string => Arr.join(words, " ")
	return Arr.map(
		Arr.dedupeWith(found, (a, b) => keyOf(a.words) === keyOf(b.words)),
		(term) => ({
			spelled: term.spelled,
			words: term.words,
			replacements: Arr.dedupe(
				Arr.map(
					Arr.filter(found, (other) => keyOf(other.words) === keyOf(term.words)),
					(other) => other.replacement
				)
			)
		})
	)
}

/**
 * The retired terms that are the verbs of every language and library, which the law cannot read as the concept: the
 * table retires them as the rule builder's members (`r.match`, `r.find`), which went with v1's API, while `String.match`
 * and `Array.find` are JavaScript's.
 */
export const ordinaryVerbs: ReadonlyArray<string> = ["match", "find"]

/** docs/names.md, read from the checkout once. */
const namesText: string = await Effect.runPromise(fileText(joinPath(repoRoot, "docs/names.md")))

/** Every term the table retires. */
const tableTerms: ReadonlyArray<RetiredTerm> = retiredTermsOf(namesText)

/**
 * The names of several words the table gives: every bold or backticked name of its semantic and PostgreSQL columns,
 * a name of alternatives (`a / b`, `a | b`) each alternative. Such a name is never a retired use, whatever retired word
 * it holds (the staging table, whose `staging` the law would otherwise read as `stage`). A one-word name needs no
 * entry: a retired term the table's columns name is no retired term at all (retiredTermsOf).
 */
const namesOf = (names: string): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.filter(
		Arr.flatMap(tableRows(names), (cells) =>
			Arr.flatMap(
				Arr.fromIterable(
					Str.matchAll(regex("\\*\\*([^*]+)\\*\\*|`([^`]+)`", "g"))(
						`${cells[1] ?? ""} ${cells[2] ?? ""}`
					)
				),
				(m) => Arr.map(Str.split(m[1] ?? m[2] ?? "", regex("\\s*[/|]\\s*")), wordsOf)
			)
		),
		(words) => words.length > 1
	)

/** The names the table gives, read from the checkout's docs/names.md once. */
const tableNames: ReadonlyArray<ReadonlyArray<string>> = namesOf(namesText)

/** The retired terms the law refuses: the table's, its ordinary verbs apart. */
const retiredTerms: ReadonlyArray<RetiredTerm> = Arr.filter(
	tableTerms,
	(term) => !Arr.contains(ordinaryVerbs, Arr.join(term.words, " "))
)

/**
 * A retired word's ordinary use in one file: the phrase it stands in (its words read as a term's are), and why that
 * phrase is not the retired concept.
 */
interface Allowance {
	readonly file: string
	readonly phrase: string
	readonly why: string
}

const gitToplevel = "git's --show-toplevel flag (the checkout's root), never a claims source"
/** A metis caller in the requirement matrix: its file path and declaration, quoted as metis writes them. */
const metisCaller =
	"metis's own file path or declaration name, quoted verbatim as the requirement's caller"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
const unitWord =
	"a UTF-16 code unit, a systemd unit or the unit test tier (test/unit), never a lock group"
const gitTree = "git's tree, a checkout's working tree or a build's tree, never a hierarchy"
const placeWord = "English's place (in place, its place), never a position"
const scopeWord =
	"Effect's Scope, a lexical or async scope, a test's scope or a bound's @scope tag, never a policy"
const recordsWord =
	"English's verb, or the plain records of a run, never a materialized nested result"
const toolchainDoor =
	"the toolchain's import-doors rule and its dictionary doors, the testing library's words"
const evidenceTag =
	"the @evidence tag of a bound's JSDoc (the indefensible-numbers skill), never a proof term"
const killWitness =
	"a kill's witnesses, the testing library's word for the properties that catch it"
const drawnCase = "a value a property draws from its generator"
const raceWord = "English's race, a landing that loses to another, never a first-writer-wins key"
const stepWord =
	"English's step (a numbered part of the work, step by step, a reader stepping over bytes), never a transition"
const inFlight = "English's in-flight, work under way, never a transaction"
const mesonStage = "meson's install staging directory (--destdir), never a staging table"
const levelWord = "English's block-level, a statement's nesting, never a schema layer"
const rowSecurity =
	"PostgreSQL's command ALTER TABLE ... ENABLE ROW LEVEL SECURITY, never a schema layer"
const pgLockLevel =
	"PostgreSQL's function AlterTableGetLockLevel (commands/tablecmds.c), cited by name, never a schema layer"
const generateSeries = "PostgreSQL's set-returning function generate_series, never a dense sequence"
const effectDiagnostic =
	"the Effect language service's diagnostic names (promiseRaceInEffect, raceFirstWithSleepToTimeout)"
const lintRule = "a lint rule's name (unicorn/consistent-function-scoping), never a policy"
const testingWords =
	"the testing library's own vocabulary (its assert door, its rosters and dictionaries, cases drawn and judged, a kill's witnesses)"
const bTree = "a B-tree, git's tree or a checkout's working tree, never a hierarchy"
const typeRecords = "TypeScript's records, a type's members, never a materialized nested result"
const moduleLevel =
	"English's module-level, a declaration's place in its module, never a schema layer"
const oauthScope =
	"an OAuth 2.0 scope (RFC 6749 §3.3), a token a grant holds and an MCP endpoint's protected resource requires, never a policy"
const boundTag =
	"the @unit and @scope tags of a bound's JSDoc (the indefensible-numbers skill), never a lock group or a policy"
const provenance =
	"a bound's measured provenance, which names the v1 test files it was measured on (test/pg/laws)"

const boundTags =
	"the @unit and @scope tags of a bound's JSDoc (the indefensible-numbers skill), Effect's Scope, or a systemd unit, never a lock group or a policy"
const v1Api =
	"v1's public API and file layout (servedLogin, served/, levelOrder, g.relation, ChangeSet, contexts, scope), which the oracle's reference side and its generated programs call as main's frozen compiler spells them"
const sweepNames =
	"the names of v1's records the oracle's improvements register cites (item 192's test names, NEON-SWEEP's verdict files)"
const effectRace = "Effect's raceFirst combinator, never a first-writer-wins key"
const v1Desc =
	"v1's description vocabulary (its node kinds and members: stage, variant, roster, closed relation, unit, sealed, borrows, place, instant, series, attachment, tree, scope, contexts, topLevel, ChangeSet), which the importer reads to translate a v1 description into v2's"

const metisNames =
	"metis's own constraint names, quoted verbatim as its schema declares them (PersonEmailFolded: an e-mail lowered to ASCII; UserSeriesWithinPlaces), never the retired concepts"

const metisCallers =
	"metis's own code quoted as a requirement's caller (its paths, levels, declarations and v1 API calls: packages/*/src/level.ts, qti-pie's Ledger and Delivery, g.series, g.place, g.race, g.mirrors, g.contained, g.derived, change sets, drawn seeds) and the oracle importer's gap labels (an interior stage, a take stage), verbatim"

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const provenance =
	"a bound's measured provenance, which names the v1 test files it was measured on (test/pg/laws)"

const v1Api =
	"v1's public API and file layout (servedLogin, served/, levelOrder, g.relation, ChangeSet, contexts, scope), which the oracle's reference side and its generated programs call as main's frozen compiler spells them"
const v1Desc =
	"v1's description vocabulary (its node kinds and members: stage, variant, roster, closed relation, unit, sealed, borrows, place, instant, series, attachment, tree, scope, contexts, topLevel, ChangeSet), which the importer reads to translate a v1 description into v2's"

const metisCallers =
	"metis's own code quoted as a requirement's caller (its paths, levels, declarations and v1 API calls: packages/*/src/level.ts, qti-pie's Ledger and Delivery, g.series, g.place, g.race, g.mirrors, g.contained, g.derived, change sets, drawn seeds) and the oracle importer's gap labels (an interior stage, a take stage), verbatim"

/** The v1-to-Next codemod (scripts/codemod) and its fixtures: v1's API and description vocabulary (ChangeSet, g.contained, borrows, closed relation, topLevel), which it reads and rewrites, and the v1 author's comments it carries into the Next module. */
const v1Codemod =
	"the v1-to-Next codemod's input: v1's API and description vocabulary, which it reads and rewrites, and the v1 author's comments it carries"
const v1Session =
	"v1's session functions and its borrow lock (__borrow, __borrow_escalating), which the format migration drops by name and the lock table's history names"
const topLevelWord =
	"English's and PostgreSQL's top level (a top-level transaction, a list's top-level items, a plan's outermost read), never a claims source"
const apiCredits = "a speech service's API credits, never a per-document row tally"
const adjacentNames =
	"two names standing side by side (constructors, a name ending a line beside one starting the next), never the retired concept"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** Every ordinary use of a retired word in the tree, by file and phrase. */
const allowances: ReadonlyArray<Allowance> = [
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "ChangeSet", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "closed relation", why: metisCallers },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "delivery", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "drawn", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "fold", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "g.contained", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "ledger", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "level", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "mirrors", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "place", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "race", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "series", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "transitions", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "variant", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "scope", why: metisCallers },
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "stage", why: metisCallers },
	{ file: "compiler/ddl/test/tuple/tuple.sh", phrase: "fold", why: metisNames },
	{ file: "compiler/ddl/test/tuple/tuple.sh", phrase: "series", why: metisNames },
	{ file: "compiler/ddl/test/tuple/tuple.sh", phrase: "place", why: metisNames },
	{
		file: "compiler/ir/test/src/CheckRun.idr",
		phrase: "unit",
		why: "metis's own pattern text, quoted verbatim (its path segment unit:<sha256 hex>), never a lock group"
	},
	{ file: "test/unit/oracle/compare.test.ts", phrase: "drawn", why: drawnCase },
	{ file: "test/unit/oracle/journal.test.ts", phrase: "drawn", why: drawnCase },
	{
		file: "packages/oracle/src/matrix/den.ts",
		phrase: "fragment",
		why: "a requirement's caller cites den's own file at the revision traced (den@5ca065c:packages/den/src/lower/fragment.ts)"
	},
	{
		file: "packages/oracle/src/matrix/den.ts",
		phrase: "step",
		why: "a requirement's caller cites den's own declaration at the revision traced (den@5ca065c print.ts spawnedStepsOf)"
	},
	{ file: "packages/oracle/src/import/desc.ts", phrase: "attachment", why: v1Desc },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "borrow", why: v1Desc },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "drawn", why: v1Desc },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "closed relation", why: v1Desc },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "instant", why: v1Desc },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "place", why: v1Desc },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "seal", why: v1Desc },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "series", why: v1Desc },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "stage", why: v1Desc },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "unit", why: v1Desc },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "variant", why: v1Desc },
	{ file: "packages/oracle/src/import/expr.ts", phrase: "closed relation", why: v1Desc },
	{ file: "packages/oracle/src/import/expr.ts", phrase: "roster", why: v1Desc },
	{ file: "packages/oracle/src/import/expr.ts", phrase: "variant", why: v1Desc },
	{ file: "test/unit/oracle/import.test.ts", phrase: "stage", why: v1Desc },
	{ file: "test/unit/oracle/import.test.ts", phrase: "ChangeSet", why: v1Desc },
	{ file: "test/unit/oracle/import.test.ts", phrase: "contexts", why: v1Desc },
	{ file: "test/unit/oracle/import.test.ts", phrase: "scope", why: v1Desc },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "tree", why: v1Desc },
	{ file: "packages/oracle/src/import/logins.ts", phrase: "scope", why: v1Desc },
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	{ file: "packages/oracle/src/matrix/metis.ts", phrase: "g.contained", why: metisCallers },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "borrow", why: v1Desc },
	{ file: "packages/oracle/src/import/desc.ts", phrase: "closed relation", why: v1Desc },
	{ file: "packages/oracle/src/import/expr.ts", phrase: "closed relation", why: v1Desc },
	{ file: "test/unit/oracle/import.test.ts", phrase: "ChangeSet", why: v1Desc },
	{ file: "test/unit/oracle/import.test.ts", phrase: "contexts", why: v1Desc },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	{ file: "packages/oracle/src/import/logins.ts", phrase: "contexts", why: v1Desc },
	{ file: "packages/oracle/src/import/logins.ts", phrase: "topLevel", why: v1Desc },
	{ file: "packages/oracle/src/import/logins.ts", phrase: "ChangeSet", why: v1Desc },
	{ file: "packages/oracle/src/import/dump.ts", phrase: "ChangeSet", why: v1Desc },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	{ file: "test/unit/oracle/import.test.ts", phrase: "drawn", why: drawnCase },
	{ file: "test/unit/oracle/matrix.test.ts", phrase: "drawn", why: drawnCase },
	{ file: "test/unit/oracle/report.test.ts", phrase: "drawn", why: drawnCase },
	{ file: "test/unit/oracle/workload.test.ts", phrase: "drawn", why: drawnCase },
	{ file: "test/unit/oracle/workload.test.ts", phrase: "roster", why: testingWords },
	{ file: "test/unit/cli/qti.test.ts", phrase: "variant", why: testingWords },
	{ file: "test/unit/run/qti.test.ts", phrase: "variant", why: testingWords },
	{ file: "test/unit/oracle/workload.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/pg/run/runtime.test.ts", phrase: "drawn", why: drawnCase },
	{ file: "test/pg/run/runtime.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/pg/run/runtime.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/run/replication-fence.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/pg/run/replication-fence.test.ts", phrase: "scope", why: scopeWord },
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
	{ file: "test/pg/admin/admin.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/pg/admin/admin.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/cli/apply.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/pg/cli/apply.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/cli/gate-one.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/pg/cli/gate-one.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/cli/cli.fixtures.ts", phrase: "scope", why: scopeWord },
	{
		file: "test/fixtures/next-gate/golden.json",
		phrase: "law",
		why: "Bjorn's golden of QTI's v1 media write, as qti-pie's generated v1 states each failure's kind, verbatim"
	},
	{
		file: "test/pg/cli/gate-one.test.ts",
		phrase: "law",
		why: "the golden's own name for each failure's kind, which the test reads as the golden states it"
	},
	{ file: "test/pg/axioms/pg-axioms.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/pg/axioms/pg-axioms.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/migrate/lock-probes.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/pg/migrate/lock-probes.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/claims/claims.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/pg/claims/claims.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/reader/psql-reader.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/pg/reader/psql-reader.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/reader/psql-reader.test.ts", phrase: "level", why: rowSecurity },
=======
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
	{ file: "packages/oracle/src/matrix/qti.ts", phrase: "unit", why: unitWord },
	{
		file: "packages/oracle/src/matrix/qti.ts",
		phrase: "roster",
		why: "qti-pie's file rosters.ts, in a caller's path, never an enumerated type"
	},
	{
		file: "packages/oracle/src/matrix/qti.ts",
		phrase: "ledger",
		why: "qti-pie's package named ledger, in a caller's path, never a migration history"
	},
	{ file: "test/unit/schema/qti.test.ts", phrase: "unit", why: unitWord },
	{ file: "packages/text/src/json.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/run/kit.test.ts", phrase: "drawn", why: drawnCase },
	{ file: "packages/run/src/layers.ts", phrase: "scope", why: scopeWord },
	{ file: "compiler/lower/test/golden/host/transport.g.d.ts", phrase: "scope", why: scopeWord },
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
	{ file: "packages/cli/src/apply.ts", phrase: "scoped", why: scopeWord },
	{ file: "packages/cli/src/engine.ts", phrase: "scoped", why: scopeWord },
	{ file: ".fallowrc.json", phrase: "unit", why: unitWord },
	{ file: "test/unit/cli/generate.fixtures.ts", phrase: "scope", why: scopeWord },
	{ file: "test/unit/run/roles.fixtures.ts", phrase: "scope", why: scopeWord },
	{ file: "test/unit/run/roles.test.ts", phrase: "unit", why: unitWord },
	{
		file: "packages/run/src/run.ts",
		phrase: "level",
		why: "PostgreSQL's BEGIN ISOLATION LEVEL clause, quoted as the statement it sends, never a schema layer"
	},
	{
		file: "test/unit/run/protocol.test.ts",
		phrase: "level",
		why: "PostgreSQL's BEGIN ISOLATION LEVEL clause, quoted as the statement it sends, never a schema layer"
	},
	{ file: "test/pg/watch/round.test.ts", phrase: "scope", why: scopeWord },
	{
		file: "test/pg/watch/round.test.ts",
		phrase: "level",
		why: "PostgreSQL's BEGIN ISOLATION LEVEL clause, quoted as the statement it sends, never a schema layer"
	},
	{ file: "test/pg/watch/append.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/watch/budget.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/watch/budget.test.ts", phrase: "tree", why: bTree },
	{ file: "test/pg/watch/budget.test.ts", phrase: "series", why: generateSeries },
	{
		file: "test/pg/watch/budget.test.ts",
		phrase: "level",
		why: "pageinspect's bt_metap level, a B-tree's depth, never a schema layer"
	},
	{ file: "test/pg/watch/hub.test.ts", phrase: "scope", why: scopeWord },
	{
		file: "test/pg/watch/hub.test.ts",
		phrase: "level",
		why: "PostgreSQL's BEGIN ISOLATION LEVEL clause, quoted as the statement it sends, never a schema layer"
	},
	{ file: "test/pg/run/watch.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/watch/hub.fixtures.ts", phrase: "scope", why: scopeWord },
	{ file: "packages/run/src/hub.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/run/hub.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/admin/module.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/admin/module.test.ts", phrase: "unit", why: unitWord },
	{ file: "packages/run/src/calendar.ts", phrase: "scope", why: scopeWord },
	{ file: "packages/run/src/calendar.ts", phrase: "unit", why: unitWord },
	{ file: "test/pg/run/calendar.test.ts", phrase: "scope", why: scopeWord },
	{ file: "test/pg/run/calendar.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/pg/run/calendar.test.ts", phrase: "series", why: generateSeries },
=======
	{ file: "packages/cli/src/engine.ts", phrase: "scoped", why: scopeWord },
	{ file: ".fallowrc.json", phrase: "unit", why: unitWord },
	{ file: "test/unit/cli/generate.fixtures.ts", phrase: "scope", why: scopeWord },
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
	{ file: "test/unit/cli/engine.fixtures.ts", phrase: "scoped", why: scopeWord },
	{ file: "test/e2e/harness.ts", phrase: "unit", why: boundTag },
	{ file: "test/e2e/harness.ts", phrase: "scope", why: boundTags },
	{ file: "test/unit/cli/generate.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/cli/generate.fixtures.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/cli/engine.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/cli/e2e.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/cli/migrate.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/cli/migrate.fixtures.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/run/protocol.fixtures.ts", phrase: "drawn", why: drawnCase },
	{ file: "test/unit/run/protocol.test.ts", phrase: "drawn", why: drawnCase },
	{ file: "test/unit/run/protocol.fixtures.ts", phrase: "scope", why: scopeWord },
	{ file: "test/unit/run/protocol.test.ts", phrase: "unit", why: unitWord },
	{ file: "AGENTS.md", phrase: "tree", why: bTree },
	{ file: "AGENTS.md", phrase: "unit", why: unitWord },
	{ file: "CONTRIBUTING.md", phrase: "door", why: testingWords },
	{ file: "CONTRIBUTING.md", phrase: "drawn", why: testingWords },
	{ file: "CONTRIBUTING.md", phrase: "judged", why: testingWords },
	{ file: "CONTRIBUTING.md", phrase: "roster", why: testingWords },
	{ file: "CONTRIBUTING.md", phrase: "witness", why: testingWords },
	{ file: "CONTRIBUTING.md", phrase: "evidence", why: evidenceTag },
	{ file: "CONTRIBUTING.md", phrase: "module level", why: moduleLevel },
	{ file: "CONTRIBUTING.md", phrase: "total records", why: typeRecords },
	{ file: "CONTRIBUTING.md", phrase: "scope", why: scopeWord },
	{ file: "CONTRIBUTING.md", phrase: "step", why: stepWord },
	{ file: "CONTRIBUTING.md", phrase: "tree", why: bTree },
	{ file: "CONTRIBUTING.md", phrase: "unit", why: unitWord },
	{ file: ".fallowrc.json", phrase: "records", why: recordsWord },
	{ file: ".fallowrc.json", phrase: "tree", why: gitTree },
	{ file: "compiler/README.md", phrase: "tree", why: gitTree },
	{ file: "compiler/core/src/Grizzle/PgAxiom.idr", phrase: "row level security", why: rowSecurity },
	{
		file: "compiler/ddl/src/Grizzle/Ddl/Print.idr",
		phrase: "row level security",
		why: rowSecurity
	},
	{
		file: "compiler/ddl/src/Grizzle/Ddl/Drop.idr",
		phrase: "row level security",
		why: rowSecurity
	},
	{
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
		file: "compiler/lower/test/golden/lock-pair/shelves.ddl.sql",
		phrase: "row level security",
		why: rowSecurity
	},
	{
		file: "compiler/lower/test/golden/pantry-packageof/pantry.ddl.sql",
		phrase: "row level security",
		why: rowSecurity
	},
	{
		file: "compiler/lower/test/golden/qti-media/timeback.ddl.sql",
		phrase: "row level security",
		why: rowSecurity
	},
	{
		file: "compiler/lower/test/golden/qti-modulepaths/timeback.ddl.sql",
		phrase: "row level security",
		why: rowSecurity
	},
	{
		file: "compiler/lower/test/golden/qti-media-whole/timeback.ddl.sql",
		phrase: "row level security",
		why: rowSecurity
	},
	{
		file: "compiler/lower/test/golden/qti-media-given/timeback.ddl.sql",
		phrase: "row level security",
		why: rowSecurity
	},
	{
		file: "compiler/lower/test/golden/shop/shop.ddl.sql",
		phrase: "row level security",
		why: rowSecurity
	},
	{
		file: "compiler/lower/test/golden/helper/timeback.ddl.sql",
		phrase: "row level security",
		why: rowSecurity
	},
	{
		file: "compiler/lower/test/golden/guard/guard.ddl.sql",
		phrase: "row level security",
		why: rowSecurity
	},
	{
		file: "compiler/lower/test/golden/put/guard.ddl.sql",
		phrase: "row level security",
		why: rowSecurity
	},
	{
		file: "compiler/lower/test/golden/put/guard.ddl.sql",
		phrase: "step",
		why: "the put fixture's declared tuple constraint RevisionStep (QTI's CurrentDocument), its own name, never a transition constraint"
	},
	{
		file: "compiler/lower/test/golden/put/guard.schema.g.ts",
		phrase: "step",
		why: "the put fixture's declared tuple constraint RevisionStep (QTI's CurrentDocument), its own name, never a transition constraint"
	},
	{
=======
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
		file: "compiler/ddl/src/Grizzle/Migrate/Axioms.idr",
		phrase: "AlterTableGetLockLevel",
		why: pgLockLevel
	},
	{
		file: "compiler/ddl/test/src/MigrateProbes.idr",
		phrase: "row level security",
		why: rowSecurity
	},
	{
		file: "compiler/ddl/test/src/MigrateProbes.idr",
		phrase: "generate_series",
		why: generateSeries
	},
	{
<<<<<<< b2530a9e67db7efe8ee29c834ee5ea9a8d0bee79
		file: "compiler/ddl/test/golden/migrate.probes.json",
		phrase: "generate_series",
		why: generateSeries
	},
	{
		file: "compiler/ddl/test/golden/migrate.probes.json",
		phrase: "row level security",
		why: rowSecurity
	},
	{ file: "test/fixtures/apply/a/snapshot.json", phrase: "row level security", why: rowSecurity },
	{ file: "test/fixtures/apply/a/sql/194.sql", phrase: "row level security", why: rowSecurity },
	{ file: "test/fixtures/apply/a/sql/195.sql", phrase: "row level security", why: rowSecurity },
	{ file: "test/fixtures/apply/a/sql/196.sql", phrase: "row level security", why: rowSecurity },
	{ file: "test/fixtures/apply/a/sql/197.sql", phrase: "row level security", why: rowSecurity },
	{ file: "test/fixtures/apply/a/sql/198.sql", phrase: "row level security", why: rowSecurity },
	{ file: "test/fixtures/apply/a/sql/199.sql", phrase: "row level security", why: rowSecurity },
	{ file: "test/fixtures/apply/b/snapshot.json", phrase: "row level security", why: rowSecurity },
	{
=======
>>>>>>> 2767f5df7ada45c5318a690459a87c70343cfa4a
		file: "compiler/ir/src/Grizzle/Sql/Print.idr",
		phrase: "isolation level",
		why: "PostgreSQL's BEGIN ISOLATION LEVEL clause, which the printer writes, never a schema layer"
	},
	{ file: "oxlint.config.ts", phrase: "door", why: toolchainDoor },
	{ file: "oxlint.config.ts", phrase: "place", why: placeWord },
	{ file: "oxlint.config.ts", phrase: "scope", why: scopeWord },
	{ file: "oxlint.config.ts", phrase: "unit", why: unitWord },
	{ file: "package.json", phrase: "unit", why: unitWord },
	{ file: "packages/oracle/src/agent.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/agent.ts", phrase: "served", why: v1Api },
	{ file: "packages/oracle/src/chain.ts", phrase: "race", why: effectRace },
	{ file: "packages/oracle/src/chain.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/chain.ts", phrase: "unit", why: boundTags },
	{ file: "packages/oracle/src/concurrency.ts", phrase: "race", why: effectRace },
	{ file: "packages/oracle/src/concurrency.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/concurrency.ts", phrase: "unit", why: boundTags },
	{ file: "packages/oracle/src/corpus/fixture.ts", phrase: "level", why: v1Api },
	{ file: "packages/oracle/src/databases.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/databases.ts", phrase: "unit", why: boundTags },
	{ file: "packages/oracle/src/corpus/generated.ts", phrase: "ChangeSet", why: v1Api },
	{ file: "packages/oracle/src/corpus/generated.ts", phrase: "contexts", why: v1Api },
	{ file: "packages/oracle/src/corpus/generated.ts", phrase: "drawn", why: drawnCase },
	{ file: "packages/oracle/src/corpus/generated.ts", phrase: "g.relation", why: v1Api },
	{ file: "packages/oracle/src/corpus/generated.ts", phrase: "scope", why: v1Api },
	{ file: "packages/oracle/src/corpus/generated.ts", phrase: "unit", why: boundTags },
	{ file: "packages/oracle/src/db.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/main.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/process.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/process.ts", phrase: "unit", why: boundTags },
	{ file: "packages/oracle/src/register.ts", phrase: "served", why: sweepNames },
	{ file: "packages/oracle/src/register.ts", phrase: "variant", why: sweepNames },
	{ file: "packages/oracle/src/serve.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/sql.ts", phrase: "drawn", why: drawnCase },
	{ file: "packages/oracle/src/sql.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/sql.ts", phrase: "unit", why: boundTags },
	{ file: "packages/oracle/src/tier2.ts", phrase: "drawn", why: drawnCase },
	{ file: "packages/oracle/src/tier2.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/workload/draw.ts", phrase: "drawn", why: drawnCase },
	{ file: "packages/oracle/src/workload/draw.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/workload/draw.ts", phrase: "unit", why: boundTags },
	{ file: "packages/oracle/src/workload/pattern.ts", phrase: "drawn", why: drawnCase },
	{ file: "packages/oracle/src/workload/pattern.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/workload/pattern.ts", phrase: "unit", why: boundTags },
	{ file: "packages/oracle/src/workload/run.ts", phrase: "drawn", why: drawnCase },
	{ file: "packages/oracle/src/workload/run.ts", phrase: "scope", why: boundTags },
	{ file: "packages/oracle/src/workload/run.ts", phrase: "unit", why: boundTags },
	{ file: "packages/pg/bin/grizzle-pg.sh", phrase: "tree", why: gitTree },
	{ file: "packages/pg/src/foreign-postmasters.ts", phrase: "tree", why: gitTree },
	{ file: "packages/edge/src/clerk.ts", phrase: "scope", why: boundTag },
	{ file: "packages/edge/src/errors.ts", phrase: "scope", why: oauthScope },
	{ file: "packages/edge/src/mcp.ts", phrase: "scope", why: oauthScope },
	{ file: "packages/edge/src/oauth/grant.ts", phrase: "scope", why: oauthScope },
	{ file: "packages/edge/src/oauth/resource.ts", phrase: "scope", why: oauthScope },
	{ file: "packages/edge/test/oauth.test.ts", phrase: "scope", why: oauthScope },
	{ file: "packages/edge/src/clerk.ts", phrase: "unit", why: boundTag },
	{ file: "packages/edge/src/mount.ts", phrase: "scope", why: scopeWord },
	{ file: "packages/edge/src/node.ts", phrase: "scope", why: scopeWord },
	{ file: "packages/edge/src/oracle.ts", phrase: "scope", why: scopeWord },
	{ file: "packages/edge/test/edge.fixtures.ts", phrase: "scope", why: scopeWord },
	{ file: "packages/pg/src/pin.ts", phrase: "tree", why: gitTree },
	{ file: "packages/pg/src/postmasters.ts", phrase: "records", why: recordsWord },
	{ file: "packages/pg/src/postmasters.ts", phrase: "tree", why: gitTree },
	{ file: "packages/pg/src/postmasters.ts", phrase: "unit", why: unitWord },
	{ file: "packages/text/src/decode.ts", phrase: "door", why: toolchainDoor },
	{ file: "packages/text/src/text.ts", phrase: "unit", why: unitWord },
	{ file: "packages/text/src/utf8.ts", phrase: "place", why: placeWord },
	{ file: "packages/text/src/utf8.ts", phrase: "unit", why: unitWord },
	{ file: "pg.config.ts", phrase: "evidence", why: evidenceTag },
	{ file: "pg.config.ts", phrase: "mirrors", why: provenance },
	{ file: "pg.config.ts", phrase: "outcomes witness", why: provenance },
	{ file: "pg.config.ts", phrase: "pg laws", why: provenance },
	{ file: "pg.config.ts", phrase: "plan laws", why: provenance },
	{ file: "pg.config.ts", phrase: "scope", why: scopeWord },
	{ file: "pg.config.ts", phrase: "tree", why: gitTree },
	{ file: "pg.config.ts", phrase: "unit", why: unitWord },
	{ file: "pnpm-workspace.yaml", phrase: "tree", why: gitTree },
	{ file: "scripts/dev/shared/native-syntax.ts", phrase: "place", why: placeWord },
	{ file: "scripts/dev/shared/native-syntax.ts", phrase: "tree", why: gitTree },
	{ file: "scripts/dev/toolchain-imports.ts", phrase: "flight", why: inFlight },
	{ file: "scripts/dev/toolchain-imports.ts", phrase: "place", why: placeWord },
	{ file: "scripts/dev/toolchain-imports.ts", phrase: "scope", why: scopeWord },
	{ file: "scripts/dev/shared/native-syntax.ts", phrase: "scope", why: scopeWord },
	{ file: "scripts/gate.sh", phrase: "tree", why: gitTree },
	{ file: "scripts/gate.sh", phrase: "unit", why: unitWord },
	{ file: "scripts/gen/unicode/generate.ts", phrase: "place", why: placeWord },
	{ file: "scripts/gen/unicode/generate.ts", phrase: "unit", why: unitWord },
	{ file: "scripts/gen/unicode/main.ts", phrase: "unit", why: unitWord },
	{ file: "scripts/kills.sh", phrase: "tree", why: gitTree },
	{ file: "scripts/kills.sh", phrase: "unit", why: unitWord },
	{ file: "scripts/kills.sh", phrase: "witness", why: killWitness },
	{ file: "scripts/land-push.sh", phrase: "place", why: placeWord },
	{ file: "scripts/land-push.sh", phrase: "race", why: raceWord },
	{ file: "scripts/land-push.sh", phrase: "records", why: recordsWord },
	{ file: "scripts/land-push.sh", phrase: "step", why: stepWord },
	{ file: "scripts/land-push.sh", phrase: "tree", why: gitTree },
	{ file: "scripts/land-push.sh", phrase: "unit", why: unitWord },
	{ file: "scripts/land-push.sh", phrase: "toplevel", why: gitToplevel },
	{ file: "scripts/pg/build.sh", phrase: "records", why: recordsWord },
	{ file: "scripts/pg/build.sh", phrase: "stage", why: mesonStage },
	{ file: "scripts/pg/build.sh", phrase: "tree", why: gitTree },
	{ file: "scripts/release.sh", phrase: "unit", why: unitWord },
	{ file: "scripts/tiers.sh", phrase: "unit", why: unitWord },
	{ file: "scripts/tree.sh", phrase: "tree", why: gitTree },
	{ file: "scripts/tree.sh", phrase: "unit", why: unitWord },
	{ file: "scripts/tree.sh", phrase: "toplevel", why: gitToplevel },
	{ file: "test.config.ts", phrase: "evidence", why: evidenceTag },
	{ file: "test.config.ts", phrase: "scope", why: scopeWord },
	{ file: "test.config.ts", phrase: "tree", why: gitTree },
	{ file: "test.config.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/edsl/counterparts.fixtures.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/edsl/counterparts.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/core/utf8-writer.fixtures.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/schema/desc.fixtures.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/schema/desc.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/schema/e2e.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/schema/blueprint.test.ts", phrase: "unit", why: unitWord },
	{ file: "packages/oracle/src/matrix/blueprint.ts", phrase: "contexts", why: metisCaller },
	{ file: "packages/oracle/src/matrix/blueprint.ts", phrase: "door", why: metisCaller },
	{ file: "packages/oracle/src/matrix/blueprint.ts", phrase: "level", why: metisCaller },
	{ file: "packages/oracle/src/matrix/blueprint.ts", phrase: "mirrors", why: metisCaller },
	{ file: "packages/oracle/src/matrix/blueprint.ts", phrase: "tree", why: metisCaller },
	{ file: "packages/oracle/src/matrix/blueprint.ts", phrase: "unit", why: metisCaller },
	{ file: "test/unit/schema/fixtures/import.schema.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/core/utf8-writer.test.ts", phrase: "place", why: placeWord },
	{ file: "test/unit/core/utf8-writer.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/core/utf8.fixtures.ts", phrase: "drawn", why: drawnCase },
	{ file: "test/unit/core/utf8.fixtures.ts", phrase: "place", why: placeWord },
	{ file: "test/unit/core/utf8.test.ts", phrase: "drawn", why: drawnCase },
	{ file: "test/unit/core/utf8.test.ts", phrase: "place", why: placeWord },
	{ file: "test/unit/core/utf8.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/dev/optional-members.dictionary.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/dev/optional-members.fixtures.ts", phrase: "door", why: toolchainDoor },
	{ file: "test/unit/dev/optional-members.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/dev/references.dictionary.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/dev/references.fixtures.ts", phrase: "door", why: toolchainDoor },
	{ file: "test/unit/dev/references.fixtures.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/dev/references.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/substrate/postmasters.fixtures.ts", phrase: "records", why: recordsWord },
	{ file: "test/unit/substrate/postmasters.fixtures.ts", phrase: "tree", why: gitTree },
	{ file: "test/unit/substrate/postmasters.test.ts", phrase: "tree", why: gitTree },
	{ file: "test/unit/substrate/postmasters.test.ts", phrase: "unit", why: unitWord },
	{ file: "test/unit/text/nfc-boundaries.test.ts", phrase: "drawn", why: drawnCase },
	{ file: "test/unit/text/sha256.test.ts", phrase: "drawn", why: drawnCase },
	{ file: "test/unit/text/sha256.test.ts", phrase: "place", why: placeWord },
	{ file: "test/unit/substrate/postmasters.test.ts", phrase: "scoped", why: scopeWord },
	{ file: "toolchain.config.ts", phrase: "function scoping", why: lintRule },
	{ file: "toolchain.config.ts", phrase: "level", why: levelWord },
	{ file: "tsconfig.json", phrase: "promise race", why: effectDiagnostic },
	{ file: "tsconfig.json", phrase: "race first", why: effectDiagnostic },
	{ file: "tsconfig.json", phrase: "scope", why: scopeWord },
	{ file: "turbo.json", phrase: "tree", why: gitTree }
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	{ file: "packages/oracle/src/corpus/generated.ts", phrase: "ChangeSet", why: v1Api },
	{ file: "packages/oracle/src/corpus/generated.ts", phrase: "contexts", why: v1Api },
	{ file: "pg.config.ts", phrase: "plan laws", why: provenance },
	{ file: "scripts/land-push.sh", phrase: "toplevel", why: gitToplevel },
	{ file: "scripts/tree.sh", phrase: "toplevel", why: gitToplevel },
	{ file: "packages/oracle/src/matrix/blueprint.ts", phrase: "contexts", why: metisCaller },
	{ file: "compiler/core/src/Grizzle/LockTable.idr", phrase: "borrow", why: v1Session },
	{ file: "compiler/core/test/src/LockTableTest.idr", phrase: "borrow", why: v1Session },
	{ file: "compiler/ddl/src/Grizzle/Migrate/Crossing.idr", phrase: "borrow", why: v1Session },
	{ file: "compiler/den/src/Den/Lower/Names.idr", phrase: "open relation", why: adjacentNames },
	{ file: "compiler/ir/src/Grizzle/Check/Claims.idr", phrase: "topLevel", why: topLevelWord },
	{ file: "compiler/lower/src/Grizzle/Lower/Founding.idr", phrase: "topLevel", why: topLevelWord },
	{ file: "compiler/lower/src/Grizzle/Lower/LoadLaws.idr", phrase: "topLevel", why: topLevelWord },
	{ file: "compiler/plan/src/Grizzle/Plan/Dml.idr", phrase: "ChangeSet", why: adjacentNames },
	{ file: "compiler/plan/src/Grizzle/Plan/Rel.idr", phrase: "topLevel", why: topLevelWord },
	{ file: "packages/schema/src/surface.ts", phrase: "topLevel", why: topLevelWord },
	{ file: "scripts/codemod/project.ts", phrase: "ChangeSet", why: v1Codemod },
	{ file: "scripts/codemod/project.ts", phrase: "borrow", why: v1Codemod },
	{ file: "scripts/codemod/project.ts", phrase: "closed relation", why: v1Codemod },
	{ file: "scripts/codemod/project.ts", phrase: "generated field", why: v1Codemod },
	{ file: "scripts/codemod/project.ts", phrase: "topLevel", why: v1Codemod },
	{ file: "scripts/codemod/rewrite.ts", phrase: "ChangeSet", why: v1Codemod },
	{ file: "scripts/codemod/rewrite.ts", phrase: "closed relation", why: v1Codemod },
	{ file: "scripts/codemod/rewrite.ts", phrase: "g.contained", why: v1Codemod },
	{ file: "scripts/codemod/rewrite.ts", phrase: "topLevel", why: v1Codemod },
	{ file: "scripts/codemod/schema-split.ts", phrase: "topLevel", why: v1Codemod },
	{ file: "scripts/codemod/specialize.ts", phrase: "topLevel", why: v1Codemod },
	{ file: "test/pg/adopt/crossing.test.ts", phrase: "advice-absent", why: v1Api },
	{ file: "test/pg/adopt/offline-adoption.test.ts", phrase: "advice-absent", why: v1Api },
	{ file: "test/pg/cli/engine-scale.test.ts", phrase: "contexts", why: v1Desc },
	{ file: "test/pg/cli/partial-key.test.ts", phrase: "ChangeSet", why: v1Desc },
	{ file: "test/pg/cli/partial-key.test.ts", phrase: "contexts", why: v1Desc },
	{ file: "test/pg/cli/stamp.test.ts", phrase: "ChangeSet", why: v1Desc },
	{ file: "test/pg/cli/stamp.test.ts", phrase: "contexts", why: v1Desc },
	{ file: "test/pg/load/load.fixtures.ts", phrase: "topLevel", why: topLevelWord },
	{ file: "test/unit/codemod/fixtures/gaps.v1.txt", phrase: "ChangeSet", why: v1Codemod },
	{ file: "test/unit/codemod/fixtures/login.v1.txt", phrase: "contexts", why: v1Codemod },
	{ file: "test/unit/codemod/fixtures/shop.next.ts", phrase: "ChangeSet", why: v1Codemod },
	{ file: "test/unit/codemod/fixtures/shop.v1.txt", phrase: "ChangeSet", why: v1Codemod },
	{ file: "test/unit/codemod/fixtures/shop.v1.txt", phrase: "g.contained", why: v1Codemod },
	{ file: "test/unit/schema/fixtures/speech.schema.ts", phrase: "credit", why: apiCredits },
	{ file: "scripts/codemod/rewrite.ts", phrase: "borrow", why: v1Codemod },
	{ file: "test/pg/cli/stamp.test.ts", phrase: "borrow", why: v1Desc },
	{ file: "test/unit/oracle/import.test.ts", phrase: "borrow", why: v1Desc }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
]

/** Where a scan of a markdown text's lines stands: in a fence or not, in a verbatim quotation or not. */
interface QuoteScan {
	readonly fenced: boolean
	readonly quoting: boolean
}

/**
 * A markdown text with its verbatim quotations blanked, each line kept so the lines after it keep their numbers. A
 * verbatim quotation is a block quote that follows, past blank lines, an attribution line naming it verbatim and ending
 * in a colon (`Bjorn, verbatim, 2026-12-09:`): a person's words quoted byte for byte, which no rename may touch. Any
 * other block quote is prose the law reads, and a fenced code block is code it reads, whatever its lines begin with.
 */
const unquoted = (text: string): string => {
	const lines = Str.split(text, "\n")
	const fenceAt = (i: number): boolean => regex("^\\s*(```|~~~)").test(lines[i] ?? "")
	const isQuote = (line: string): boolean => regex("^\\s{0,5}>").test(line)
	const attribution = (line: string): boolean => regex("\\bverbatim\\b.*:\\s*$").test(line)
	const start: QuoteScan = { fenced: false, quoting: false }
	const [, kept] = Arr.mapAccum(lines, start, (state: QuoteScan, line, i): [QuoteScan, string] => {
		const fenced = fenceAt(i) ? !state.fenced : state.fenced
		const blank = Str.isEmpty(Str.trim(line))
		const quoting =
			!state.fenced && !fenceAt(i) && isQuote(line)
				? state.quoting
				: blank
					? state.quoting
					: !state.fenced && attribution(line)
		const blanked = !state.fenced && isQuote(line) && state.quoting
		return [{ fenced, quoting }, blanked ? "" : line]
	})
	return Arr.join(kept, "\n")
}

/**
 * A sequence of words the scan looks for: a retired term's (each of its sequences, sequencesOf), whose occurrence is a
 * hit, or a mask's (a name the table gives, an allowance's phrase), whose occurrence admits the words it covers.
 */
type Pattern =
	| { readonly kind: "term"; readonly sequence: ReadonlyArray<string>; readonly term: RetiredTerm }
	| { readonly kind: "mask"; readonly sequence: ReadonlyArray<string> }

/** Patterns by their first word, so a scan looks each word of a text up once and checks only what starts with it. */
type PatternIndex = ReadonlyMap<string, ReadonlyArray<Pattern>>

/** The index of `patterns`, by first word, built in one pass. */
const indexOf = (patterns: ReadonlyArray<Pattern>): PatternIndex =>
	new Map(Rec.toEntries(Arr.groupBy(patterns, (p) => p.sequence[0] ?? "")))

/** The masks of a phrase: each of its sequences, inflections included. */
const masksOf = (words: ReadonlyArray<string>): ReadonlyArray<Pattern> =>
	Arr.map(sequencesOf(words), (sequence): Pattern => ({ kind: "mask", sequence }))

/** Every retired term's sequences and every name the table gives, in one index: the scan's fixed dictionary. */
const tableIndex: PatternIndex = indexOf([
	...Arr.flatMap(retiredTerms, (term) =>
		Arr.map(sequencesOf(term.words), (sequence): Pattern => ({ kind: "term", sequence, term }))
	),
	...Arr.flatMap(tableNames, masksOf)
])

/** A pattern found in a text: where its first word stands. */
interface Found {
	readonly at: number
	readonly pattern: Pattern
}

/**
 * Every pattern of `indexes` in `words`, in one pass: each word is looked up in each index once, and only the
 * patterns that start with it are checked against the words after it, so the work is the text's words times the few
 * patterns one word starts.
 */
const scan = (
	words: ReadonlyArray<string>,
	indexes: ReadonlyArray<PatternIndex>
): ReadonlyArray<Found> =>
	Arr.flatMap(words, (word, at) =>
		Arr.flatMap(indexes, (index) => {
			const starting = index.get(word)
			return starting === undefined
				? []
				: Arr.flatMap(starting, (pattern): ReadonlyArray<Found> =>
						Arr.every(pattern.sequence, (expected, j) => j === 0 || words[at + j] === expected)
							? [{ at, pattern }]
							: []
					)
		})
	)

/** The word positions `found` spans, from its first word. */
const spanOf = ({ at, pattern }: Found): ReadonlyArray<number> =>
	Array.from({ length: pattern.sequence.length }, (_, i) => at + i)

/**
 * Each retired term `text` holds outside the allowances of `admitted`, by its line: the file is one stream of words,
 * scanned once against the table's index and the file's allowances, a name the table gives and an allowed phrase
 * masking the words they cover, and a term is admitted only where every word of it is masked.
 */
const hitsIn = (
	file: string,
	text: string,
	admitted: ReadonlyArray<Allowance>
): ReadonlyArray<string> => {
	const stream = wordsAt(Str.endsWith(".md")(file) ? unquoted(text) : text)
	const words = Arr.map(stream, (w) => w.word)
	const allowed = indexOf(
		Arr.flatMap(
			Arr.filter(admitted, (a) => a.file === file),
			(a: Allowance) => masksOf(wordsOf(a.phrase))
		)
	)
	const found = scan(words, [tableIndex, allowed])
	const masked: ReadonlySet<number> = new Set(
		Arr.flatMap(found, (f) => (f.pattern.kind === "mask" ? spanOf(f) : []))
	)
	return Arr.flatMap(found, (f) =>
		f.pattern.kind === "term" && !Arr.every(spanOf(f), (i) => masked.has(i))
			? [
					`${file}:${stream[f.at]?.line ?? 0}: "${f.pattern.term.spelled}" is retired; its names are ${Arr.join(f.pattern.term.replacements, "; or ")}`
				]
			: []
	)
}

/** Each retired term in the file at `file` of the checkout at `checkout`, by its line, outside the allowances. */
export const retiredUsesOf = (checkout: string, file: string) =>
	Effect.map(fileText(joinPath(checkout, file)), (text) => hitsIn(file, text, allowances))

/** Whether the table still retires `verb`: a verb it no longer retires would be kept from the law for nothing. */
export const tableRetires = (verb: string): boolean =>
	Arr.some(tableTerms, (term) => Arr.join(term.words, " ") === verb)

/** An allowance by its key, `file: phrase`, as the allowances' box names it. */
const allowanceKey = (a: Allowance): string => `${a.file}: ${a.phrase}`

/** The cells of allowanceKeys, minted as a dictionary in its door (retired-names.dictionary.ts). */
export const allowanceKeysItems: ReadonlyArray<string> = Arr.map(allowances, allowanceKey)

/**
 * What is stale of the allowance keyed `key` in the checkout at `checkout`: a file the law does not read, a why that
 * says nothing, or no use the law would refuse in its file without it.
 */
export const staleAllowanceOf = (checkout: string, key: string) =>
	Effect.forEach(
		Arr.filter(allowances, (a) => allowanceKey(a) === key),
		(a) =>
			Effect.map(fileText(joinPath(checkout, a.file)), (text) => {
				const others = Arr.filter(allowances, (other) => allowanceKey(other) !== key)
				const admits = hitsIn(a.file, text, others).length > hitsIn(a.file, text, allowances).length
				return [
					...(Arr.contains(treeFilesItems, a.file) ? [] : [`${key}: the law reads no such file`]),
					...(Str.isNonEmpty(Str.trim(a.why)) ? [] : [`${key}: its why is empty`]),
					...(admits ? [] : [`${key}: it admits no use the law would refuse without it`])
				]
			})
	).pipe(Effect.map(Arr.flatten))

/** Whether a path lies apart from the law: vendored and recorded texts, build outputs, and the law's own files. */
const isApart = (path: string): boolean =>
	regex(
		"(^|/)(node_modules|\\.turbo|\\.git|\\.jj)(/|$)|^packages/[^/]+/types(/|$)|^(vendor|research|upstream|handoff|patches)(/|$)|^docs/review(/|$)|^docs/names\\.md$|^docs/next-cut\\.md$|^test/unit/dev/retired-names\\.|^\\.(agents|claude|cursor)(/|$)|^pnpm-lock\\.yaml$"
	).test(path)

/** A file of the tree the law reads: a text of grizzle's own, by its kind, and none apart. */
const isRead = (file: string): boolean =>
	!isApart(file) &&
	regex("\\.(ts|mts|cts|tsx|js|mjs|cjs|md|json|jsonc|sh|yaml|yml|toml|txt|ipkg|idr|sql)$").test(
		file
	)

/** The cells of treeFiles, minted as a dictionary in its door (retired-names.dictionary.ts). */
export const treeFilesItems: ReadonlyArray<string> = await Effect.flatMap(
	directoryNames(repoRoot),
	(names) =>
		Effect.map(
			Effect.forEach(names, (name) =>
				Effect.flatMap(isDirectory(`${repoRoot}${name}`), (directory) =>
					directory && !isApart(name)
						? Effect.map(directoryEntries(`${repoRoot}${name}`), (entries) =>
								Arr.map(entries, (entry) => `${name}/${entry}`)
							)
						: Effect.succeed([name])
				)
			),
			(listed) => Arr.sort(Arr.filter(Arr.flatten(listed), isRead), Str.Order)
		)
).pipe(Effect.runPromise)
