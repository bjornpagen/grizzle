import type { Requirement } from "#oracle/matrix/types.ts"

/**
 * qti-pie's database suites, case by case, as QTI's requirements of grizzle next (item 209's hand-off, G209: 187
 * cases of 77 suites at qti-pie a6ce9a4f, each judged against grizzle 5b29a12d). Bjorn ruled the suites deleted at the
 * move into metis once grizzle holds each invariant they guard as a law, a property or a kept case. Of the 187, the 83
 * G209 groups as domain (QTI, TimeBack or ledger semantics judged in qti-pie's host code) stay qti-pie's and are no
 * requirement here; the other 104 are, one row each, cited where metis carries the case (vendor/qti-pie at hub main
 * 3e6661a83d), or at qti-pie's tip 59868524 for the three suites metis does not carry (closed-key, live-count,
 * media-supersede).
 *
 * None is held on next: the four G209 found held are held on main (5b29a12d) by tests next does not have, and the 100
 * others by none. Each row's status names its missing route, by its G209 group.
 */

/** A G209 group of a case grizzle must carry, its accountable lane and the route it lacks on next. */
const groups = {
	"plan-bound": {
		owner: "C-PLAN",
		route:
			"a measured descent, row, range, scan or lock bound of a named qti-pie statement: no next property bounds a read's plan by construction, and no kept case carries the statement"
	},
	"schema-law": {
		owner: "C-CHECK",
		route:
			"a law of a qti-pie schema grizzle enforces by mechanism: no next kept case states the schema and its law"
	},
	oracle: {
		owner: "NEXT-ORACLE",
		route:
			"PostgreSQL (or upstream run by PostgreSQL) as the reference for a qti-pie read: no next agreement property draws it"
	},
	concurrency: {
		owner: "C-LOCKS",
		route:
			"two sessions, a stale claim, one commits and the other is refused: no next PostgreSQL schedule runs it"
	},
	harness: {
		owner: "NEXT-TOOLS",
		route:
			"qti-pie's test harness, CLI or scripts: no next test of grizzle's own CLI holds the behaviour it leans on"
	},
	sla: {
		owner: "C-PLAN",
		route: "a wall-clock deadline on a loaded installation: no next test runs a loaded installation"
	}
} as const

/** A case of a G209 group: open, its status the group's missing route. */
const suiteCase = (
	id: string,
	group: keyof typeof groups,
	need: string,
	caller: string
): Requirement => ({
	id,
	consumer: "qti",
	need,
	caller,
	owner: groups[group].owner,
	coverage: { kind: "open", status: `missing route (G209 ${group}): ${groups[group].route}` }
})

/** A case G209 found held on main: open on next, which has no such test. */
const mainOnly = (
	id: string,
	need: string,
	caller: string,
	owner: string,
	held: string
): Requirement => ({
	id,
	consumer: "qti",
	need,
	caller,
	owner,
	coverage: {
		kind: "open",
		status: `held on main 5b29a12d by ${held} (G209); missing route on next: no such test`
	}
})

/** qti-pie's database suites' requirements of grizzle next (see types.ts Requirement). */
export const qtiSuiteRequirements: ReadonlyArray<Requirement> = [
	suiteCase(
		"QTI-038",
		"concurrency",
		"A CAT submission whose registration was retired after its step's read is refused as stale, and its retry ends the session's section without calling the engine.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/cat-sessions.db.test.ts:1537 CAT 1.0's candidate sessions > refuses as stale a submission whose registration is retired after its step's read, and its retry ends the session section, calling nothing"
	),
	suiteCase(
		"QTI-039",
		"concurrency",
		"An answer whose submission another answer of the same item already made is refused as stale, and its retry finds the item session closed without calling the engine.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/cat-sessions.db.test.ts:2006 CAT 1.0's candidate sessions > refuses as stale an answer whose submission another answer of the same item made first, and its retry finds the item's session closed, calling nothing"
	),
	suiteCase(
		"QTI-040",
		"schema-law",
		"The law Test ends with its last section refuses a write that ends the last section's session while leaving its part unended.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/cat-sessions.db.test.ts:2070 CAT 1.0's candidate sessions > refuses by Test ends with its last section a write that ends the session of the section nothing follows and leaves its part unended"
	),
	suiteCase(
		"QTI-041",
		"schema-law",
		"A test whose pool holds an item whose processing can await an evaluation is not delivered, and its take is refused by the law Delivered shape.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/cat-sessions.db.test.ts:2291 CAT 1.0's candidate sessions > delivers no test whose pool holds an item whose processing can await an evaluation, and refuses its take by Delivered shape"
	),
	suiteCase(
		"QTI-042",
		"concurrency",
		"Each engine call's read of its registration's end is held under the registration's bulk unit borrow, which the registration's write also borrows, so a retirement cannot slip between them.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/cat-sessions.db.test.ts:2336 CAT 1.0's candidate sessions > holds each engine call's read of its registration's end under its registration's bulk unit, which the registration's write borrows too"
	),
	suiteCase(
		"QTI-043",
		"schema-law",
		"Each write that breaks one of the part clock's or its limit's laws is refused, every such ledger law witnessed by a refusal.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/results.db.test.ts:10320 an AI-graded essay's result relations, a templated item's take and an adaptive item's attempts, on the runner's database > refuses each write that breaks one law of the part clock or its limit, so no law stands unwitnessed"
	),
	suiteCase(
		"QTI-044",
		"schema-law",
		"The laws Unfinal ended, Final has its run and Final at its run each refuse alone their own broken end or run, and a graded end's test outcome run is stored.",
		'metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/results.db.test.ts:10775 an AI-graded essay\'s result relations, a templated item\'s take and an adaptive item\'s attempts, on the runner\'s database > refuses an end that leaves its sitting settled with no SittingFinal row, naming "Unfinal ended" alone, and one that turns it final with no test outcome run, naming "Final has its run" alone, stores the graded end\'s, and refuses a run after it, naming "Final at its run" alone'
	),
	suiteCase(
		"QTI-045",
		"concurrency",
		"A test sitting whose taken sittings the application guards is taken with every write of it under the guard, read once.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/results.db.test.ts:11167 an AI-graded essay's result relations, a templated item's take and an adaptive item's attempts, on the runner's database > takes a test's sitting whose taken sittings the application guards, every write of it under the guard read once"
	),
	suiteCase(
		"QTI-046",
		"concurrency",
		"A save whose session took an attempt since its admission read is refused as stale and never admitted again, and a save that skips the stale check is killed.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/results.db.test.ts:11205 an AI-graded essay's result relations, a templated item's take and an adaptive item's attempts, on the runner's database > refuses a save whose session took an attempt since its admission read it, answered as stale and never admitted again; the save that skips the stale check is killed"
	),
	suiteCase(
		"QTI-047",
		"plan-bound",
		"Signing, rolling and resuming the part clock read every relation by key with the same statements and plans regardless of the sitting's history, other children or earlier sittings.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/results.db.test.ts:11483 the part clock's budget, on a copy of the result database of its own > signs, rolls and resumes reading every relation by key, by the same statements and plans however long the sitting's history, however many other children and earlier sittings"
	),
	suiteCase(
		"QTI-048",
		"plan-bound",
		"Ending a part of a test with min-times reads every relation by key regardless of its history or earlier sittings.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/results.db.test.ts:11492 the part clock's budget, on a copy of the result database of its own > ends a part of a test with min-times reading every relation by key, however long its history, however many earlier sittings"
	),
	suiteCase(
		"QTI-049",
		"plan-bound",
		"All fourteen clock guards of the result installation, the insert guard and move guard of each of its seven clocked relations, are installed under plan advice of their own.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/results.db.test.ts:11501 the part clock's budget, on a copy of the result database of its own > installs each of its fourteen clock guards, every insert's and move's of a clocked relation, under advice of its own"
	),
	suiteCase(
		"QTI-050",
		"schema-law",
		"A registration's writes out of turn or after its end are refused by the ledger's laws.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/cat/registrations.db.test.ts:1053 CAT 1.0's registrations > refuses a registration's writes out of turn or after its end, by construction"
	),
	suiteCase(
		"QTI-051",
		"schema-law",
		"Each write breaking one of the registration relations' declared laws is refused naming that law.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/cat/registrations.db.test.ts:1121 CAT 1.0's registrations > refuses each write that breaks a registration's law, by its name"
	),
	suiteCase(
		"QTI-052",
		"schema-law",
		"The test runtime's start, whose child is learned from the seat's row and passed through multi-rule queries, compiles under grizzle's borrow check.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/learned-child.db.test.ts:51 a sitting's child learned from a stored row > compiles under grizzle's borrow check in the start, its reads past a query of more than one rule bound by the seat's key, as the suspension it learns alike compiles"
	),
	suiteCase(
		"QTI-053",
		"plan-bound",
		"Reading a session of a 210-member drill reads no more rows than one of a 20-member drill.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/member-reads.db.test.ts:161 a sitting's reads, by key > reads a session of a 210-member drill in no more rows than one of 20"
	),
	suiteCase(
		"QTI-054",
		"plan-bound",
		"Reading a child's ended sitting, its review, session state and awaiting-evaluation status reads no more rows as other sittings end.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/member-reads.db.test.ts:186 a sitting's reads, by key > reads a child's ended sitting, its review, its sessions' state and whether it awaits evaluation, in no more rows as others end"
	),
	suiteCase(
		"QTI-055",
		"schema-law",
		"A rubric version is published beside the package carrying it, again unchanged beside another package, and refused when carried again with other content.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/publisher.db.test.ts:211 the publisher's login, the one door > publishes a rubric version beside the package that carries it, a retired model among any, again unchanged beside another package, and refuses it carried again with other content"
	),
	suiteCase(
		"QTI-056",
		"schema-law",
		"A rubric family's versions are numbered from 1 with no gap, each its own content, read with their digests, and every text is stored exactly.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/publisher.db.test.ts:279 the publisher's login, the one door > numbers a rubric family's versions from 1 without a gap, each a content of its own, reads them with their digests, and stores every text exactly"
	),
	suiteCase(
		"QTI-057",
		"schema-law",
		"The uploader's insertPackageWrite alone is refused by the ledger's Compiled at publication law as a refusal of kind above, storing nothing.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/publisher.db.test.ts:392 the publisher's login, the one door > refuses UploaderApp's insertPackageWrite alone under the ledger's Compiled at publication, of kind above"
	),
	suiteCase(
		"QTI-058",
		"schema-law",
		"The publisher's role and login hold no UPDATE, DELETE or TRUNCATE privilege on any table or view of the installation.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/publisher.db.test.ts:436 the publisher's login, the one door > holds no UPDATE, DELETE or TRUNCATE on any table or view, as the server reports"
	),
	suiteCase(
		"QTI-059",
		"sla",
		"Starting, answering and ending sittings of a CAT section over the whole pool finish within their deadlines.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/sla-cat.db.test.ts:303 the result suite's CAT steps at a synthetic worst section > starts, answers and ends sittings of a section of the whole pool"
	),
	suiteCase(
		"QTI-060",
		"sla",
		"Publishing, sitting, ending and seating at the largest real test's size finish within the logins' deadlines.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/sla.db.test.ts:154 ledger's result logins at their worst calls > publishes, sits, ends and seats at the largest real test's size"
	),
	mainOnly(
		"QTI-061",
		"A login may execute a stamp function only where it may insert into a relation the stamp's unit clocks, PUBLIC executes none, no login is a member of the owner, and a stamp returns no head row or stamper.",
		"metis@3e6661a83d:vendor/qti-pie/packages/ledger/src/stamp-grants.db.test.ts:114 the result composition's installation > lets a login execute a stamp only where it inserts into a relation the stamp's unit clocks, and no head function",
		"ACCESS",
		"law NC-HEAD-GRANT (packages/engine/src/physical/ddl/roles.ts:2304), held by no test of its own"
	),
	suiteCase(
		"QTI-062",
		"schema-law",
		"Checks: a record kept apart carries its identifier, digest and the database's reason, stays current with its reading, and a test repeated across a pull's pages is refused under its named law.",
		"metis@3e6661a83d:vendor/qti-pie/packages/checks/src/load.db.test.ts:279 the Checks level, pull after pull > keeps a record apart by its identifier, its digest and reason the database's, current with its reading, and names a test repeated across pages"
	),
	suiteCase(
		"QTI-063",
		"schema-law",
		"Checks: once a subject is sealed, a later run, refusal or gate, and a seal of a subject with no check, are refused by the law naming the count, and the verdict is unchanged.",
		"metis@3e6661a83d:vendor/qti-pie/packages/checks/src/load.db.test.ts:366 the Checks level, pull after pull > seals a subject: a run, a refusal or a gate written after it, and a subject that ran no check, are refused by the count it states, and its verdict stands"
	),
	suiteCase(
		"QTI-064",
		"sla",
		"Checks: one ChangeSet page of 5,000 records, each with a refusal, loads and closes within the test deadline.",
		"metis@3e6661a83d:vendor/qti-pie/packages/checks/src/load.db.test.ts:428 the Checks level, pull after pull > the 5k page loads: one ChangeSet page of 5,000 records with a refusal each"
	),
	suiteCase(
		"QTI-065",
		"schema-law",
		"Checks: a pull's close is held to its pages: an empty pull closes with 0, a miscounted close is refused, and a page after the close is refused.",
		"metis@3e6661a83d:vendor/qti-pie/packages/checks/src/load.db.test.ts:440 the Checks level, pull after pull > holds a close to the pull's pages: an empty pull closes with 0, a miscounted close is refused, and a page after the close is refused"
	),
	suiteCase(
		"QTI-066",
		"oracle",
		"Each 1EdTech corpus package gets, through the importer, the verdict the committed verdict file records for it.",
		`metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli.corpus.db.test.ts:325 cli.corpus.db.test.ts, on the run's database > \`\${entry.name} through the importer\``
	),
	suiteCase(
		"QTI-067",
		"harness",
		"Each corpus package lands through the pantry CLI exactly as it does through the importer.",
		`metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli.corpus.db.test.ts:330 cli.corpus.db.test.ts, on the run's database > \`\${entry.name} lands through the CLI as it does through the importer\``
	),
	suiteCase(
		"QTI-068",
		"oracle",
		"The tally of accepted and refused corpus packages matches the committed verdict file.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli.corpus.db.test.ts:335 cli.corpus.db.test.ts, on the run's database > the tally of accepted and refused packages"
	),
	suiteCase(
		"QTI-069",
		"harness",
		"pantry export --dry-run writes nothing and lists the files a real export would write.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/export.db.test.ts:173 cli/export.db.test.ts, on the run's database > --dry-run writes nothing and lists the files a real export writes"
	),
	suiteCase(
		"QTI-070",
		"harness",
		"pantry --json export --dry-run prints the decoded envelope saying the target would be created.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/export.db.test.ts:209 cli/export.db.test.ts, on the run's database > --json --dry-run decodes with the envelope and says the target would be created"
	),
	suiteCase(
		"QTI-071",
		"harness",
		"pantry export --dry-run onto a non-empty folder without --yes is refused and writes nothing.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/export.db.test.ts:240 cli/export.db.test.ts, on the run's database > --dry-run onto a non-empty folder without --yes refuses and writes nothing"
	),
	suiteCase(
		"QTI-072",
		"harness",
		"pantry export --yes --dry-run onto a non-empty folder reports a replace and writes nothing.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/export.db.test.ts:260 cli/export.db.test.ts, on the run's database > --yes --dry-run onto a non-empty folder reports replace and writes nothing"
	),
	suiteCase(
		"QTI-073",
		"harness",
		"pantry export --yes onto a symlink replaces the link and leaves its target untouched.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/export.db.test.ts:285 cli/export.db.test.ts, on the run's database > --yes onto a symlink replaces the link and leaves what it pointed to"
	),
	suiteCase(
		"QTI-074",
		"harness",
		"pantry export writes a zip only under --zip, adding .zip where the path lacks it, across every form case.",
		`metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/export.db.test.ts:308 cli/export.db.test.ts, on the run's database > \`an export is a zip file under --zip alone, .zip added where its path lacks it: \${String(FORM_CASES)} cases\``
	),
	suiteCase(
		"QTI-075",
		"harness",
		"An export, real or dry, of a package name no package has fails as not-found with exit 1, naming it.",
		`metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/export.db.test.ts:388 cli/export.db.test.ts, on the run's database > \`export, real or dry, of a name no package has fails as not-found, exit 1, naming it: \${String(EXPORT_MODES)} modes\``
	),
	suiteCase(
		"QTI-076",
		"harness",
		"pantry export --yes of an unknown package name onto a folder holding a file keeps that file.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/export.db.test.ts:436 cli/export.db.test.ts, on the run's database > --yes onto a folder holding a file, of a name no package has, keeps it"
	),
	suiteCase(
		"QTI-077",
		"harness",
		"An export of an unknown package name onto a path under missing folders creates none of them.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/export.db.test.ts:462 cli/export.db.test.ts, on the run's database > an export of a name no package has, onto a target under folders that do not exist, creates none of them"
	),
	suiteCase(
		"QTI-078",
		"harness",
		"pantry --json export --dry-run of an unknown package name prints exactly one error object.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/export.db.test.ts:481 cli/export.db.test.ts, on the run's database > --json export --dry-run of a name no package has prints one error object"
	),
	suiteCase(
		"QTI-079",
		"harness",
		"pantry --json import prints one envelope line with the package name and content digest, and re-importing the same package reports unchanged.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/output.db.test.ts:103 output.db.test.ts, on the run's database > --json import prints one line, the envelope with the package's name, its content's digest, and the same package again is unchanged under it"
	),
	suiteCase(
		"QTI-080",
		"harness",
		"pantry --json roundtrip prints the exporter's report of the stored package with nothing differing.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/output.db.test.ts:167 output.db.test.ts, on the run's database > --json roundtrip prints the exporter's report of the stored package, no differing"
	),
	suiteCase(
		"QTI-081",
		"harness",
		"pantry --output jsonl roundtrip prints one object per entry then the summary, with the debug log on stderr only.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/output.db.test.ts:197 output.db.test.ts, on the run's database > --output jsonl roundtrip prints one object per entry, then the summary, and its debug log to stderr alone"
	),
	suiteCase(
		"QTI-082",
		"oracle",
		"A QTI 3.0 package (schemaversion 3.0.0) is refused under text-copy naming the manifest, element path, value and the 3.0.1 value, worded as the law oracle words it.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/cli/refusal.oracle.db.test.ts:41 refusal.oracle.db.test.ts, on the run's database > --json import of a QTI 3.0 package, schemaversion 3.0.0, is refused under text-copy naming the manifest, the element's path, its value and the value the 3.0.1 profile admits, as the law oracle words the breach"
	),
	suiteCase(
		"QTI-083",
		"harness",
		"scripts/db.sh reset recreates through the one creation path a database made without the preloaded libraries, and migrates it.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/db/reset.db.test.ts:123 scripts/db.sh reset, on the run's database > makes a database made without the preloaded libraries afresh through the one creation, and migrates it"
	),
	suiteCase(
		"QTI-084",
		"schema-law",
		"pantry's host fact-law judge (lawBreachesOf over the generated factLaws table) refuses a package's facts exactly where the database refuses their write, by the same named law, over every fixture and every deliberately broken key and containment.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/import/fact-laws.db.test.ts:422 import/fact-laws.ts against the database > refuse every fixture's facts alike, by the laws the database names, and each law admission judges when it is broken"
	),
	suiteCase(
		"QTI-085",
		"schema-law",
		"A test is stored with the items it names by qti-package: in one batch, each member's traits stated as its item's, and a batch with one broken package is refused naming it and storing none.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/import/package.db.test.ts:283 import/package.db.test.ts, on a copy of the run's database > stores a test with the items it names by qti-package: in one batch, stating each member's traits as its item's, and refuses a batch with one broken package, naming it and storing none"
	),
	suiteCase(
		"QTI-086",
		"schema-law",
		"A custom operator of two operands ranked 1 and 2 is stored with no misfit of pantry's operand laws.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/import/package.db.test.ts:392 import/package.db.test.ts, on a copy of the run's database > stores a custom operator of two operands, ranked 1 and 2, with no misfit of the operand laws"
	),
	suiteCase(
		"QTI-087",
		"plan-bound",
		"An item's stored rows and index entries fit the byte ratchet, and its facts stored again under another name fit the marginal ratchet.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/import/package.db.test.ts:425 import/package.db.test.ts, on a copy of the run's database > stores an item in at most the bytes the ratchet allows, its rows and index entries, and its facts again under another name in at most the marginal ratchet's"
	),
	suiteCase(
		"QTI-088",
		"oracle",
		"Each drawn packaging fixture gets the law oracle's verdict from the importer.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/import/package.packaging.test.ts:35 import/package.packaging.test.ts, on the run's database > gives each drawn packaging fixture the law oracle's verdict"
	),
	suiteCase(
		"QTI-089",
		"schema-law",
		"A test reading i.SCORE that its qti-package: item declares is stored, and one reading the undeclared i.SCORX is refused under Variable declared.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/qti/member-reads.db.test.ts:40 qti/member-reads.db.test.ts, on a copy of the run's database > stores a test reading i.SCORE, which its qti-package: item declares, and refuses one reading i.SCORX under Variable declared"
	),
	suiteCase(
		"QTI-090",
		"plan-bound",
		"An item publish holds only fast-path relation locks, on a session's first call and a warm one, and documentTextOf reads a document's text in at most three index searches.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/qti/publish-budget.db.test.ts:298 qti/publish-budget.db.test.ts, on a copy of the run's database > holds every relation lock of an item publish in the fast path, a session's first and a warm one, and reads a document's text in at most three index searches"
	),
	suiteCase(
		"QTI-091",
		"schema-law",
		"A test of one part counted 1 is stored; counted 0, a second part its count does not reach, or a member sharing its part's identifier are refused.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/qti/test-parts.db.test.ts:49 qti/test-parts.db.test.ts, on a copy of the run's database > stores a test of one part counted 1, and refuses one counted 0, one whose second part its count of 1 does not reach, and one whose member shares its part's identifier"
	),
	suiteCase(
		"QTI-092",
		"plan-bound",
		"Admission admits the stated number of forms of items within the stated heap size.",
		`metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/test/admission.db.test.ts:246 \`admits \${String(packages)} forms of \${String(documents)} items in a \${String(heapMegabytes)} MiB heap\``
	),
	suiteCase(
		"QTI-093",
		"plan-bound",
		"Admission admits four times as many forms within the same heap, so its memory does not grow with the count.",
		`metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/test/admission.db.test.ts:249 \`admits four times as many, \${String(packages * 4)}, in the same heap\``
	),
	suiteCase(
		"QTI-094",
		"harness",
		"The test-file database harness signs the migration identity in directly on the shared server, the session's user being the role itself.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/test/file-database.db.test.ts:300 A test file's database, on the run's database > signs the migration identity in on the shared server under QTI_PIE_PG_ROUTING direct, its startup user the role itself, which the server signs the session in as"
	),
	mainOnly(
		"QTI-095",
		"A copied database preloads pg_plan_advice in every fresh session by a setting on the copy itself, which CREATE DATABASE TEMPLATE does not copy.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/test/file-database.db.test.ts:324 A test file's database, on the run's database > preloads pg_plan_advice in every fresh session, set on the copy itself, which CREATE DATABASE … TEMPLATE never copies",
		"NEXT-TOOLS",
		"property test/pg/cli/database.test.ts#aDeploymentsDatabaseIsMadeCopiedAndDroppedItsRolesWithTheLastDatabaseThatHoldsThem"
	),
	suiteCase(
		"QTI-096",
		"harness",
		"A test file's database is dropped while a login's session is still open in it, the drop ending that session, the owner holding every login's privileges.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/test/file-database.db.test.ts:361 A test file's database, on the run's database > is dropped with a login's session still open in it: the drop ends the session, the owner holding every login's privileges"
	),
	suiteCase(
		"QTI-097",
		"harness",
		"A test file's database is dropped while a session of a role the owner made after the reset is open, the owner holding it from its making, and the drop ends the session.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/test/file-database.db.test.ts:396 A test file's database, on the run's database > is dropped with a session open of a role the owner made after the reset: the owner holds it from its making, and the drop ends the session"
	),
	suiteCase(
		"QTI-098",
		"harness",
		"Copying a test file's database is refused while another session holds its template.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/test/file-database.db.test.ts:452 A test file's database, on the run's database > is refused while a session holds its template, by grizzle's copy"
	),
	mainOnly(
		"QTI-099",
		"A database is dropped while an autovacuum worker stands in it by an identity without pg_signal_backend, PostgreSQL ending the worker, where WITH (FORCE) would be refused.",
		"metis@3e6661a83d:vendor/qti-pie/packages/pantry/src/test/file-database.db.test.ts:492 A test file's database, on the run's database > is dropped while an autovacuum worker stands in it, a backend of no role the owner may not terminate: PostgreSQL ends it at the drop, where WITH (FORCE) is refused",
		"NEXT-TOOLS",
		"kept case of test/pg/cli/database.test.ts#aDeploymentsDatabaseIsMadeCopiedAndDroppedItsRolesWithTheLastDatabaseThatHoldsThem (database.fixtures.ts:36)"
	),
	suiteCase(
		"QTI-100",
		"plan-bound",
		"Timeback's calls per ref and per key hold their index descents at the counts this pin measured.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/budget.db.test.ts:529 Timeback's calls per ref and per key > hold their index descents at this pin's counts a ref and a key"
	),
	suiteCase(
		"QTI-101",
		"plan-bound",
		"itemsMetadataWrite holds its target count of index descents a key.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/budget.db.test.ts:589 Timeback's calls per ref and per key > holds itemsMetadataWrite at its target descents a key"
	),
	suiteCase(
		"QTI-102",
		"plan-bound",
		"A facet value's keys and a range of its sort field are listed by one index range, and a filter tested by one pass a rule.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/facets.db.test.ts:251 a list of one index range a page > lists a facet value's keys and a range of its sort field by one range, and a filter by one pass a rule"
	),
	suiteCase(
		"QTI-103",
		"plan-bound",
		"The exporter's updatedAt window walks in identifier order from the page's anchor, returning exactly the oracle's rows, one descent and at most k*n/m + k entries a page, no sort.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/facets.db.test.ts:423 a list of one index range a page > walks the exporter's updatedAt window in identifier order from the page's anchor (grizzle's PAGED-WALK fence): rows the oracle's, wide and narrow; analysed, a limit over the window's filter over one index walk, no sort; one descent and at most k·n/m + k entries a page"
	),
	suiteCase(
		"QTI-104",
		"plan-bound",
		"A page of a narrow updatedAt window reads at most k entries and two of a day's stream, whatever the kind's size.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/facets.db.test.ts:504 a list of one index range a page > walks at most k entries and 2 a day's stream a page of a narrow window, whatever the kind's size (known red: the fence walks about n entries a page of a narrow window until the bounded per-day merge on (kind, updated_day, identifier) lands after Sunday, QTI-service's ruling 2026-12-12)"
	),
	suiteCase(
		"QTI-105",
		"plan-bound",
		"A kind's live count reads one range of LiveEntry's kind-led index in every statistics state: no scan, one descent, a row a live key.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/facets.db.test.ts:538 a list of one index range a page > counts a kind's live keys by one range of LiveEntry's kind-led index in every statistics state, analysed with no page all-visible and vacuumed, over kinds in skew (grizzle NO-ADVICE-LAW-2's kind-count fence): no scan, one descent, a row each"
	),
	suiteCase(
		"QTI-106",
		"plan-bound",
		"An owner= filter lists and counts the owner's keys by one range of LiveOwner and never reads the kind's keys.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filter-drivers.db.test.ts:363 a filter driven by its owner= clause > lists and counts the owner's keys by one range of LiveOwner, never the kind"
	),
	suiteCase(
		"QTI-107",
		"plan-bound",
		"An owner= filter beside count= keeps no key when an item counts no items as a test does, its arm one probe a key.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filter-drivers.db.test.ts:622 an owner= filter with a clause of another family > count: keeps no key, an item counting no items as a test does, its arm a probe a key (red: VersionItemCount is read by a sequential scan a key under the generic plan; grizzle NO-ADVICE-LAW-2's filter rule)"
	),
	suiteCase(
		"QTI-108",
		"plan-bound",
		"A filter of identifier= clauses lists and counts exactly the live keys it names, one probe a name, never reading the kind.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filter-identifiers.db.test.ts:140 a filter of identifier= clauses > lists and counts the live keys it names, a probe a name, never the kind"
	),
	suiteCase(
		"QTI-109",
		"plan-bound",
		"Each metadata.<path>~ clause row is driven by one range of MetadataString at (kind, depth, path), of items as of tests, scanning no table.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filter-meta-pattern.db.test.ts:517 a filter of a metadata.<path>~ clause > drives each clause row by one range of MetadataString at the row's (kind, depth, path), of items as of tests, and scans no table"
	),
	suiteCase(
		"QTI-110",
		"plan-bound",
		"A metadata pattern filter reads one MetadataString range a clause row, descents equal to rows, and probes LiveEntry once a match, no scan.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filter-meta-pattern.db.test.ts:615 a filter of a metadata.<path>~ clause > reads one range of MetadataString a clause row, its descents the rows, and probes LiveEntry a match, no scan"
	),
	suiteCase(
		"QTI-111",
		"plan-bound",
		"A metadata.<path>= filter lists and counts the keys whose current metadata holds the value by one range, never the kind.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filter-metadata.db.test.ts:182 a filter of a metadata.<path>= clause > lists and counts the keys whose current metadata holds it, one range, never the kind"
	),
	suiteCase(
		"QTI-112",
		"plan-bound",
		"A metadata= filter tests each driven key once and never re-reads the driven set a key.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filter-metadata.db.test.ts:447 a filter of a metadata.<path>= clause > tests each driven key once, never the driven set again a key (grizzle e832127c: a per-key test reads at the key, linear in the keys)"
	),
	suiteCase(
		"QTI-113",
		"plan-bound",
		"The owner and since filter counts by one range of LiveOwner's updatedAt index from the instant and one LiveEntry probe a key, never the owner's earlier keys, no scan.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filter-owner-since.db.test.ts:417 a filter driven by its owner= and updatedAt>= clauses > counts by one range of LiveOwner's updatedAt index from the instant and a LiveEntry probe a key in it, never the owner's earlier keys, no scan"
	),
	suiteCase(
		"QTI-114",
		"plan-bound",
		"An items' search= filter lists and counts the live items whose folded prompt holds the term in one pass, never a walk.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filter-prompt.db.test.ts:179 a filter of an items' search= clause > lists and counts the live items whose folded prompt holds the term, one pass, never a walk"
	),
	suiteCase(
		"QTI-115",
		"plan-bound",
		"A time-range page reads in the range's order by the field's index and stops at its window, no sort, no scan.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filter-time-range.db.test.ts:336 a filter driven by a time range > reads a page in the range's own order by the field's index and stops at its window, no sort, no scan"
	),
	suiteCase(
		"QTI-116",
		"plan-bound",
		"An updatedAt window swept by keyset pages in identifier order yields every key once, each page reading the window once.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filter-time-range.db.test.ts:447 a filter driven by a time range > sweeps an updatedAt window by keyset pages in identifier order, every key once, each page reading the window once"
	),
	suiteCase(
		"QTI-117",
		"plan-bound",
		"A title= filter lists and counts the live keys of the title's bytes by one range, never the kind.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filter-titled.db.test.ts:145 a filter of a title= clause > lists and counts the live keys of the title's bytes, one range, never the kind"
	),
	suiteCase(
		"QTI-118",
		"oracle",
		"A filtered list lists and counts exactly the live keys upstream's WHERE clause keeps, under each junction and facet.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filters.db.test.ts:1064 a filtered list > lists and counts exactly the live keys upstream's WHERE clause keeps, under each junction and facet"
	),
	suiteCase(
		"QTI-119",
		"plan-bound",
		"A filter with owner~ and metadata~ clauses reads LiveEntry once a key and once a clause, no scan.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filters.db.test.ts:1931 a filtered list > reads LiveEntry once a key and once a clause beside an owner ~ and a metadata ~ clause, no scan (known red: grizzle e09f6a89's per-key ~ test re-reads the key's own LiveEntry row, 386 reads against 385; grizzle PERKEY-BOUND part 2, ~19:00Z 12-12, car P its witness, turns it green)"
	),
	suiteCase(
		"QTI-120",
		"plan-bound",
		"An item's subject= beside type= is driven from the item facet's tests, type= tested a key, never reading the type's keys.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filters.db.test.ts:1999 a filtered list > drives an item's subject= beside type= from the item facet's tests, type= tested a key, never the type's keys"
	),
	suiteCase(
		"QTI-121",
		"plan-bound",
		"A facet-driven filter's title~ and query= are tested on the walked facet row, never by a probe of LiveEntry.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/filters.db.test.ts:2144 a filtered list > tests a facet-driven filter's title~ and query= on the walked facet row, never a probe of LiveEntry"
	),
	suiteCase(
		"QTI-122",
		"plan-bound",
		"keysOfKind lists every key of a kind once in key order, withdrawn and history-only keys included, one descent a page.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/keys-of-kind.db.test.ts:29 keysOfKind > lists every key of a kind once in key order, withdrawn and history-only included, a page one descent"
	),
	suiteCase(
		"QTI-123",
		"oracle",
		"metadataFactsOf finds a string at a path exactly where PostgreSQL's jsonb_path_exists does.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/metadata.db.test.ts:132 metadataFactsOf > finds a string at a path exactly where PostgreSQL's jsonb_path_exists does"
	),
	suiteCase(
		"QTI-124",
		"oracle",
		"metadataFactsOf refuses U+0000 and an unpaired surrogate exactly as PostgreSQL's jsonb does.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/metadata.db.test.ts:195 metadataFactsOf > refuses U+0000 and an unpaired surrogate as PostgreSQL's jsonb does"
	),
	suiteCase(
		"QTI-125",
		"oracle",
		"A pattern search of live tests lists, orders and counts exactly what upstream's ~* keeps, refuses what grizzle's grammar refuses, and reads only the kind's live keys.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/pattern-search.db.test.ts:248 a pattern search of live tests > lists, orders and counts the live tests upstream's ~* keeps, refuses what grizzle's grammar refuses, and reads only the kind's live keys"
	),
	suiteCase(
		"QTI-126",
		"oracle",
		"rawXml~ over the bytes each version's writer sent matches exactly what upstream's ~* over raw_xml matched, media addresses as written, unfilled versions read from their source.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/raw-xml-sent.db.test.ts:324 a list filter's rawXml~ over the bytes each version's writer sent > lists and counts the live items upstream's ~* over raw_xml matched, each media address as written, a version the raw pass has not reached read in its source until the pass fills it"
	),
	suiteCase(
		"QTI-127",
		"oracle",
		"rawXml~ lists and counts exactly the live items whose stored source upstream's ~* matches, each clause its own pattern, under AND, OR and beside other clauses.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/raw-xml.db.test.ts:294 a list filter's rawXml~ > lists and counts the live items whose stored source upstream's ~* matches, each clause its own pattern, under AND and OR and beside other clauses"
	),
	suiteCase(
		"QTI-128",
		"plan-bound",
		"rawXmlAll and rawXmlAny read one source a key a page walks and stop at the window, and a count beside an identifier range reads only that range's sources.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/raw-xml.db.test.ts:526 a list filter's rawXml~ > reads a source a key a page walks under rawXmlAll or rawXmlAny, stopping at its window, and a count beside an identifier range reads the range's sources alone"
	),
	suiteCase(
		"QTI-129",
		"plan-bound",
		"A TimeBack GET is one statement of at most one index descent per relation it reads, with no sequential scan.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/reply.db.test.ts:809 a TimeBack GET > is one statement of at most one index descent per relation it reads, and no sequential scan"
	),
	suiteCase(
		"QTI-130",
		"plan-bound",
		"A bulk metadata write holds a fixed count of heavyweight locks plus one per item.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/reply.db.test.ts:1212 a bulk metadata write > holds a fixed count of heavyweight locks and one more per item"
	),
	suiteCase(
		"QTI-131",
		"plan-bound",
		"The items' search lists and counts the keys whose title or identifier holds the term in one walk.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/search-once.db.test.ts:70 the items' search > lists and counts the keys whose title or identifier holds the term, one walk"
	),
	suiteCase(
		"QTI-132",
		"plan-bound",
		"versionDigestsOf answers each stored version's digest and nothing for an unstored one, one key probe a key.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/version-digests.db.test.ts:41 versionDigestsOf > answers each stored version's digest and nothing for one not stored, one key probe a key"
	),
	suiteCase(
		"QTI-133",
		"harness",
		"versionDigestsOf refuses a call past its key bound before sending any SQL, and accepts one at the bound.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/version-digests.db.test.ts:116 versionDigestsOf > refuses a call past its bound before any SQL, and takes one at it"
	),
	suiteCase(
		"QTI-134",
		"concurrency",
		"Once a key is closed every live entry of it is its current change, an open key's revision-less history stays legal, openKeysOf lists exactly the unclosed keys, closing a key with a revision-less latest live change is refused, a revision-less live change at a closed key is refused at COMMIT, a history call and its key's close raced on two sessions never both commit, and a list's count reads LiveEntry alone.",
		"qti-pie@59868524:packages/timeback/src/closed-key.db.test.ts:138 Closed key current > holds a closed key's live entry to its current change, leaves an open key's history legal, and races a history call against the close"
	),
	suiteCase(
		"QTI-135",
		"plan-bound",
		"The migration's full violation query of Closed key current walks KeyClosed first, O(closed keys), never every live entry, and each installed judge of the law reads a write's delta first.",
		"qti-pie@59868524:packages/timeback/src/closed-key.db.test.ts:366 Closed key current > the law's validation walks the closed keys, never the live entries"
	),
	suiteCase(
		"QTI-136",
		"schema-law",
		"The census's domain judgement of a TimeBack change refuses exactly where the load's write of it is refused, naming the same field, at and past each declared bound, NUL, and the folded-prompt shape.",
		`metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/domains.db.test.ts:211 domains.ts against the load's write > \`refuses a version's change exactly where its load is refused, by the field the write names: \${String(cases.length)} cases\``
	),
	suiteCase(
		"QTI-137",
		"schema-law",
		"The stored LiveEntry holds exactly one row per live key and its declared key (identifier, kind) refuses a second row of a key with 23505.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/live-entry.db.test.ts:30 Entry live once > holds one LiveEntry row a live key and refuses a second"
	),
	suiteCase(
		"QTI-138",
		"plan-bound",
		"The loader's served lock reserve and bulk units cover grizzle's measured peak of a loader call at 100 documents, and the batch guard admits the most documents the lock table holds at max_locks_per_transaction 1024 and refuses one more.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/sla/limits.db.test.ts:37 sla/limits.ts, on the run's database > bounds a loader call by its served reserve and bulk units, which cover PEAK-LOCKS' measured peak, and holds a batch to the lock table at max_locks_per_transaction 1024"
	),
	suiteCase(
		"QTI-139",
		"sla",
		"The census's largest test loads and publishes inside the loader's and the writer's SLA.",
		`metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/sla/publish-test.db.test.ts:176 Timeback's largest test inside the loader's and the writer's sla > \`loads and publishes the census's largest test, \${String(censusTestItemRefs)} refs\``
	),
	suiteCase(
		"QTI-140",
		"sla",
		"The contract's largest test loads and publishes inside the loader's and the writer's SLA.",
		`metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/sla/publish-test.db.test.ts:180 Timeback's largest test inside the loader's and the writer's sla > \`loads and publishes the contract's largest test, \${String(testItemRefsMax)} refs\``
	),
	mainOnly(
		"QTI-141",
		"SourceBytes.bytes' bytea.utf8 CHECK refuses an owner's direct insert with 23514 exactly where the bytes are not UTF-8 or exceed sourceBytesMax, and never otherwise, the bound included.",
		"metis@3e6661a83d:vendor/qti-pie/packages/timeback/src/source-bytes.db.test.ts:60 a stored source's CHECK > refuses an insert exactly where the bytes are no UTF-8 or more than the bound",
		"C-DDL",
		"property test/pg/fields/utf8-bytea.test.ts#utf8BytesAreOneSetToTheHostTheColumnsCheckAndConvertFromAndAWriteIsRefusedExactlyOutsideIt"
	)
]
