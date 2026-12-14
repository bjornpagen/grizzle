/**
 * The GATE3 phases: Bjorn's GATE3 (gap 4 of the cutover's metis upstream gaps), six Analytics acceptance cases of metis
 * 3e6661a83d run end to end on one fresh installation, test/e2e/consumer/analytics-gate3, into its own PostgreSQL 19
 * database. Every row enters through analytics's own write and load programs ("only grizzle writes"); each case's
 * phase runs its calls and reads in order (fixture.ts `cases`) and holds every call to its outcome and every read to its
 * rows exactly: in the read's own order where it states one, else as a multiset.
 *
 * The cases, each its own phase and its reds' owners:
 * 1. retention's held generations and whether the newest published snapshot read each, one statement, before and after
 *    the publication, two generations and two snapshots tied at one timestamp;
 * 2. the refresh's identity reads: the newest publication of a tie, the answers' count 0 on none, an unpublished
 *    snapshot's publications none, and the America/Chicago local date of a fact on each side of a Chicago midnight
 *    across both 2026 daylight-saving dates;
 * 3. question occurrences by their issuer's question_result_id (two of identical values stay two), exact decimals a
 *    float would round, and an unattributed occurrence counted, never guessed;
 * 4. form and item SMALL_N constraints, each on its own relation, at 30 and at 29;
 * 5. answer and review notes joined on their fact's stamped timestamp, a second answer later, a review with no note
 *    refused; and, its own configuration, the staff's review whose author is a sum value made from the session;
 * 6. a ticket file read twice by one person, two read rows and two file sidecars, a non-file position writing nothing.
 */

import { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import {
	canonicalJson,
	isArray,
	isObject,
	type Json,
	jsonArray
} from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, Order, String as Str } from "effect"
import {
	type CaseName,
	cases,
	populate,
	type Act
} from "#test/e2e/consumer/analytics-gate3/fixture.ts"
import {
	answerOf,
	arrayOf,
	type Consumer,
	consumerCommand,
	consumerOf,
	fail,
	freshDatabase,
	generate,
	generatedPair,
	grizzle,
	installPackage,
	migrate,
	migrationWritten,
	oneLine,
	type Phase,
	type Run,
	type Services,
	stringMember,
	templateOf,
	typecheck
} from "#test/e2e/harness.ts"

/** What one call or read answered, as main.ts prints it. */
type Answered =
	| { readonly tag: "Written" }
	| { readonly tag: "Refused"; readonly constraint: string }
	| { readonly tag: "Failed"; readonly failed: string; readonly kind: string }
	| { readonly tag: "Rows"; readonly rows: ReadonlyArray<string> }

/** A row's text: its cells as one canonical JSON array of texts. */
const rowText = (cells: Json): string | undefined =>
	isArray(cells) && Arr.every(cells.items, (c) => typeof c === "string")
		? canonicalJson(cells)
		: undefined

/** One answer of a printed list, by its label. */
const answeredOf = (value: Json): Effect.Effect<readonly [string, Answered], DevtoolFailure> =>
	Effect.gen(function* () {
		const label = stringMember(value, "label")
		if (label === undefined) {
			return yield* fail("an answer names no call or read")
		}
		const rows = isObject(value) ? value.members.get("rows") : undefined
		const written = isObject(value) ? value.members.get("written") : undefined
		const refused = stringMember(value, "refused")
		const failed = stringMember(value, "failed")
		const kind = stringMember(value, "kind")
		if (rows !== undefined) {
			const read = yield* arrayOf(rows, `${label}'s rows`, rowText)
			return [label, { tag: "Rows", rows: read }] as const
		}
		if (written === true) {
			return [label, { tag: "Written" }] as const
		}
		if (refused !== undefined) {
			return [label, { tag: "Refused", constraint: refused }] as const
		}
		return failed !== undefined && kind !== undefined
			? ([label, { tag: "Failed", failed, kind }] as const)
			: yield* fail(`${label}'s answer is neither rows, written, refused nor a typed failure`)
	})

/** What an answer said, for a failure's message. */
const said = (answered: Answered): string => {
	switch (answered.tag) {
		case "Written":
			return "written"
		case "Refused":
			return `refused by ${answered.constraint}`
		case "Failed":
			return `failed ${answered.failed} (${answered.kind})`
		case "Rows":
			return `${answered.rows.length} rows`
	}
}

/** The rows a read must answer, each a canonical JSON array of texts. */
const wanted = (rows: ReadonlyArray<ReadonlyArray<string>>): ReadonlyArray<string> =>
	Arr.map(rows, (row) => canonicalJson(jsonArray(row)))

/** Holds one answer to its call's outcome or its read's rows. */
const holdOne = (
	act: Act,
	answers: ReadonlyMap<string, Answered>
): Effect.Effect<string, DevtoolFailure> => {
	const got = answers.get(act.label)
	if (got === undefined) {
		return fail(`no answer to ${act.label}`)
	}
	if (act.tag === "call") {
		const ends = act.ends
		const ok =
			ends.tag === "written"
				? got.tag === "Written"
				: got.tag === "Refused" && got.constraint === ends.constraint
		return ok
			? Effect.succeed(`${act.label}: ${said(got)}`)
			: fail(
					`${act.label}: ${said(got)}, not ${ends.tag === "written" ? "written" : `refused by ${ends.constraint}`}`
				)
	}
	if (got.tag !== "Rows") {
		return fail(`${act.label}: ${said(got)}, not rows`)
	}
	const want = wanted(act.rows)
	const ordered = act.order === "stated"
	const a = ordered ? got.rows : Arr.sort(got.rows, Order.String)
	const b = ordered ? want : Arr.sort(want, Order.String)
	return canonicalJson(jsonArray(a)) === canonicalJson(jsonArray(b))
		? Effect.succeed(`${act.label}: ${want.length} rows`)
		: fail(
				`${act.label}: answered ${Arr.join(got.rows, " ")}, expected ${Arr.join(want, " ")}${ordered ? " in this order" : ""}`
			)
}

/** Holds every answer of a printed list to its acts, or names the first that differs. */
const holdAll = (acts: ReadonlyArray<Act>, value: Json): Effect.Effect<string, DevtoolFailure> =>
	Effect.gen(function* () {
		if (!isArray(value)) {
			return yield* fail("the answers are no list")
		}
		const entries = yield* Effect.forEach(value.items, answeredOf)
		const answers: ReadonlyMap<string, Answered> = new Map(entries)
		const held = yield* Effect.forEach(acts, (act) => holdOne(act, answers))
		return Arr.join(held, "; ")
	})

/**
 * The lanes that own what a phase stands on, named in its failure, so each red names who closes it (CUTOVER-3
 * PARALLEL: the test lands before its features, its reds owned). One installation holds the six cases, so a construct
 * any case states that the compiler refuses refuses this installation's generate too.
 */
const owners = {
	generate:
		"C-MAIN add11e33fe818d259 (grizzle-compile's pipeline, today answering every module with its fixture pair) and NEXT-TOOLS ad0babe402e20f6ca (grizzle.config.ts `imports`), then every owner of a case below",
	migrateNew: "NEXT-TOOLS ad0babe402e20f6ca (`grizzle migrate new`)",
	migrate: "C-MAIN add11e33fe818d259 (`grizzle migrate`)",
	populate: "C-MAIN add11e33fe818d259 (the write and load programs, lowered and run)",
	case1:
		"C-LOGICAL-2 a3f03d2a8a7491323 (a semijoin as a projected term, compiler Logical/Build.idr:715) and C-PLAN a386ec58ddb536886 (an antijoin's dependent join, Plan/Rel.idr:391)",
	case2:
		"C-DATA ae0fcdf5d0946def7 with NEXT-API ab9cd4e947c21ccdb (a local date in a time zone: wall takes one timestamp, at UTC, Scalar/Registry.idr:421), C-LOGICAL-2 a3f03d2a8a7491323 (wall at two arguments is an internal error, Logical/Build.idr:664) and C-PLAN a386ec58ddb536886 (aggregation, Plan/Rel.idr:387)",
	case3:
		"C-PLAN a386ec58ddb536886 (an antijoin's dependent join, Plan/Rel.idr:391; aggregation, :387) and C-MAIN add11e33fe818d259 (denial constraints installed)",
	case4: "C-MAIN add11e33fe818d259 (tuple constraints installed and enforced)",
	case5:
		"C-PLAN a386ec58ddb536886 (an antijoin's dependent join, Plan/Rel.idr:391; aggregation, :387)",
	case6:
		"C-LOGICAL-2 a3f03d2a8a7491323 (an equality of a sum type, compiler Logical/Build.idr:529 and :551)",
	sumValue:
		"NEXT-API ab9cd4e947c21ccdb with C-DATA ae0fcdf5d0946def7 (a sum value made from its arm's attributes: Desc's sumMake has no schema API constructor) and C-LOGICAL-2 a3f03d2a8a7491323 (an equality of a sum type)"
} as const

/** `effect`, its failure naming the lanes that own what it stands on. */
const owned = <A, R>(
	owner: keyof typeof owners,
	effect: Effect.Effect<A, DevtoolFailure, R>
): Effect.Effect<A, DevtoolFailure, R> =>
	Effect.mapError(effect, (e) =>
		DevtoolFailure.make({ detail: `${e.detail} [owned by ${owners[owner]}]` })
	)

/** Every program, principal and login the GATE3 module must export. */
const exportedNames: ReadonlyArray<string> = [
	"retention",
	"newestGeneration",
	"answersVersion",
	"snapshotPublished",
	"newestFactDay",
	"sittingQuestions",
	"unattributedQuestions",
	"unattributedCount",
	"scoredQuestions",
	"unscoredQuestions",
	"questionScoreMaxes",
	"sittingScoreTotals",
	"forms",
	"items",
	"hidden",
	"answersNoted",
	"answersUnnoted",
	"reviewsWithNotes",
	"ticketReads",
	"ticketFileReads",
	"loadGenerations",
	"loadSittingQuestions",
	"writeSnapshots",
	"publishSnapshots",
	"writeForms",
	"writeItems",
	"writeHidden",
	"answer",
	"answerNoted",
	"seedReview",
	"seedTickets",
	"readFile",
	"Copy",
	"Keeper",
	"Flows",
	"Staff",
	"Seeder",
	"analytics_copy",
	"analytics_retention",
	"analytics_flows",
	"analytics_staff",
	"analytics_seeder"
]

/** The GATE3 phases. */
export const gate3Phases = (run: Run): ReadonlyArray<Phase> => {
	const gate3: Consumer = consumerOf(run, "gate3")

	/** `node main.ts <args>` in the consumer, its answers held to `acts`. */
	const answered = (
		phase: string,
		command: string,
		args: ReadonlyArray<string>,
		acts: ReadonlyArray<Act>
	): Effect.Effect<string, DevtoolFailure, Services> =>
		Effect.gen(function* () {
			const ran = yield* consumerCommand(run, phase, gate3, [command, ...args])
			const value = yield* answerOf(ran, command)
			return yield* holdAll(acts, value)
		})

	/** One case's phase: its calls and reads in order, each held. */
	const casePhase = (name: CaseName, needs: ReadonlyArray<string>): Phase => ({
		name: `gate3-${name}`,
		setup: false,
		needs,
		body: owned(name, answered(`gate3-${name}`, "case", [name], cases[name].acts))
	})

	return [
		{
			name: "gate3-install",
			setup: true,
			needs: ["pack"],
			body: installPackage(
				run,
				"gate3-install",
				gate3,
				[templateOf(run, "analytics-gate3")],
				"e2e-analytics-gate3",
				[]
			)
		},
		{
			name: "gate3-database",
			setup: true,
			needs: [],
			body: freshDatabase(run, "gate3-database", gate3)
		},
		{
			name: "gate3-generate",
			setup: false,
			needs: ["gate3-install"],
			body: owned(
				"generate",
				Effect.gen(function* () {
					const done = yield* generate(run, "gate3-generate", gate3)
					const pair = yield* generatedPair(
						run,
						"gate3-generate",
						gate3,
						"analytics-gate3",
						exportedNames
					)
					return `${done}; ${pair}`
				})
			)
		},
		{
			name: "gate3-migration-new",
			setup: false,
			needs: ["gate3-generate"],
			body: owned(
				"migrateNew",
				Effect.map(
					migrationWritten(run, "gate3-migration-new", gate3, "first", []),
					(w) => w.detail
				)
			)
		},
		{
			name: "gate3-migrate",
			setup: false,
			needs: ["gate3-migration-new", "gate3-database"],
			body: owned("migrate", migrate(run, "gate3-migrate", gate3))
		},
		{
			name: "gate3-typecheck",
			setup: false,
			needs: ["gate3-generate"],
			body: typecheck(run, "gate3-typecheck", gate3)
		},
		{
			name: "gate3-populate",
			setup: false,
			needs: ["gate3-migrate", "gate3-typecheck"],
			body: owned("populate", answered("gate3-populate", "populate", [], populate))
		},
		casePhase("case1", ["gate3-populate"]),
		casePhase("case2", ["gate3-case1"]),
		casePhase("case3", ["gate3-populate"]),
		casePhase("case4", ["gate3-populate"]),
		casePhase("case5", ["gate3-case2"]),
		casePhase("case6", ["gate3-populate"]),
		{
			name: "gate3-staff-review",
			setup: false,
			needs: ["gate3-install"],
			body: owned(
				"sumValue",
				Effect.gen(function* () {
					const ran = yield* grizzle(run, "gate3-staff-review", gate3, [
						"generate",
						"staff.config.ts"
					])
					if (ran.exit !== 0) {
						return yield* fail(
							`grizzle generate staff.config.ts ended with status ${ran.exit}: ${oneLine(`${ran.stderr}\n${ran.stdout}`)}`
						)
					}
					const pair = yield* generatedPair(
						run,
						"gate3-staff-review",
						gate3,
						"analytics-gate3-staff",
						["staffReview", "Reviewer", "analytics_reviewer"]
					)
					return Str.isNonEmpty(pair)
						? `grizzle generate staff.config.ts; ${pair}`
						: yield* fail("generate wrote no staff review module")
				})
			)
		}
	]
}
