/**
 * The GATE3 world and every answer analytics must give from it: each case a sequence of acts, a call of one of
 * analytics's own write programs ("only grizzle writes") and how it must end, or a read with the rows it must
 * answer, each row its heading's cells as texts. main.ts runs a case's acts in order and prints what each answered;
 * test/e2e/gate3.ts holds every answer to its label here.
 *
 * Cells are in the world's symbols (world.ts): a sha256 is the SHA-256 of its symbol's UTF-8 text, read back as the
 * symbol; a loaded timestamp is a symbol of `timestamps`; a timestamp a call stamps (g.transactionTime, cases 5 and 6)
 * is the symbol of the call that stamped it, the case's `stamped` calls taken in order against the distinct timestamps
 * its reads answer, ascending, so later calls are later; a sum value is `arm(attribute=value, ...)`, its attributes in
 * code point order; a float4 is its shortest text.
 */
import { Array as Arr, Order, Record as Rec } from "effect"

/** The timestamps the world sets, as PostgreSQL timestamptz input texts. */
export const timestamps = {
	P0: "2026-12-01 00:00:00+00",
	P1: "2026-12-02 00:00:00+00",
	P2: "2026-12-03 00:00:00+00",
	P3: "2026-12-04 00:00:00+00",
	R0: "2026-12-05 00:00:00+00",
	QA: "2026-12-06 00:00:00+00",
	QB: "2026-12-07 00:00:00+00",
	QC: "2026-12-08 00:00:00+00",
	F1: "2026-03-08 05:59:59.999999+00",
	F2: "2026-03-08 06:00:00+00",
	F3: "2026-11-01 05:00:00+00",
	F4: "2026-11-02 05:59:59.999999+00"
} as const
export type TimestampSymbol = keyof typeof timestamps

/** A sum value as a call writes it: its arm, and that arm's attributes. */
export type SumValue = Readonly<{ tag: string; attributes: Readonly<Record<string, string>> }>

/** A sum value's text in a row: `arm(attribute=value, ...)`, its attributes in code point order. */
export const sumText = (value: SumValue): string =>
	`${value.tag}(${Arr.join(
		Arr.map(
			Arr.sort(
				Rec.toEntries(value.attributes),
				Order.mapInput(Order.String, ([k]: readonly [string, string]) => k)
			),
			([k, v]) => `${k}=${v}`
		),
		", "
	)})`

const person = (sub: string): SumValue => ({ tag: "person", attributes: { person: sub } })
const agent = (name: string): SumValue => ({ tag: "agent", attributes: { agent: name } })
const model = (name: string, rubric: string): SumValue => ({
	tag: "model",
	attributes: { model: name, rubric }
})

/** A read's argument: a sha256 by its symbol, an integer, or a text. */
export type Arg =
	| Readonly<{ kind: "digest"; name: string; symbol: string }>
	| Readonly<{ kind: "integer"; name: string; value: bigint }>
	| Readonly<{ kind: "text"; name: string; value: string }>

/** Who a call or a read runs as: a principal of no claims, or Staff as a signed-in person. */
export type Who =
	| Readonly<{ principal: "Copy" | "Keeper" | "Flows" | "Seeder" }>
	| Readonly<{ principal: "Staff"; sub: string }>

/** The reads of the generated module the acts ask, by name. */
export type ReadName =
	| "retention"
	| "newestGeneration"
	| "answersVersion"
	| "snapshotPublished"
	| "newestFactDay"
	| "sittingQuestions"
	| "unattributedQuestions"
	| "unattributedCount"
	| "scoredQuestions"
	| "unscoredQuestions"
	| "questionScoreMaxes"
	| "sittingScoreTotals"
	| "forms"
	| "items"
	| "hidden"
	| "answersNoted"
	| "answersUnnoted"
	| "reviewsWithNotes"
	| "ticketReads"
	| "ticketFileReads"

/** One occurrence as the copy loads it; every sidecar a list of its one row or of none (rows.ts:557-570). */
export type Occurrence = Readonly<{
	child: string
	result: string
	question: string
	questionOutcome: "correct" | "partial" | "incorrect" | "unscored"
	day: string
	position: ReadonlyArray<bigint>
	score: ReadonlyArray<string>
	scoreMax: ReadonlyArray<string>
	attribution:
		| Readonly<{
				tag: "sitting"
				sitting: string
				binding: "attemptMatch" | "reviewSitting" | "sessionSitting"
		  }>
		| Readonly<{ tag: "unattributed"; reason: "clockOrder" | "sessionGroup" | "noSitting" }>
		| Readonly<{ tag: "both"; sitting: string; reason: "clockOrder" }>
}>

/** A call's input, by its program. */
export type Input =
	| Readonly<{
			program: "loadGenerations"
			published: ReadonlyArray<readonly [bigint, TimestampSymbol, string]>
			retired: ReadonlyArray<readonly [bigint, TimestampSymbol]>
			newestFacts: ReadonlyArray<readonly [bigint, TimestampSymbol]>
	  }>
	| Readonly<{
			program: "loadSittingQuestions"
			generation: bigint
			occurrences: ReadonlyArray<Occurrence>
	  }>
	| Readonly<{
			program: "writeSnapshots"
			snapshots: ReadonlyArray<readonly [string, bigint, string, bigint, string]>
	  }>
	| Readonly<{
			program: "publishSnapshots"
			published: ReadonlyArray<readonly [string, TimestampSymbol]>
	  }>
	| Readonly<{
			program: "writeForms"
			snapshot: string
			form: string
			window: "recent" | "year"
			students: bigint
	  }>
	| Readonly<{
			program: "writeItems"
			snapshot: string
			form: string
			question: string
			window: "recent" | "year"
			students: bigint
	  }>
	| Readonly<{
			program: "writeHidden"
			snapshot: string
			entity: "form" | "item"
			window: "recent" | "year"
			count: bigint
	  }>
	| Readonly<{ program: "answer"; app: string; question: string; value: string }>
	| Readonly<{ program: "answerNoted"; app: string; question: string; value: string; note: string }>
	| Readonly<{
			program: "seedReview"
			target: string
			author: SumValue
			verdict: "flag" | "good" | "note"
			note: ReadonlyArray<string>
	  }>
	| Readonly<{
			program: "seedTickets"
			tickets: ReadonlyArray<readonly [bigint, "student", "signal" | "filed"]>
			files: ReadonlyArray<readonly [bigint, bigint, string, string, bigint]>
			acting: ReadonlyArray<readonly [string, SumValue]>
	  }>
	| Readonly<{ program: "readFile"; ticket: bigint; file: bigint }>

/**
 * How a call must end: written, or refused by the constraint it names, writing nothing.
 */
export type Ends = Readonly<{ tag: "written" }> | Readonly<{ tag: "refused"; constraint: string }>
const written: Ends = { tag: "written" }
const refused = (constraint: string): Ends => ({ tag: "refused", constraint })

/**
 * One act: a call and how it must end, or a
 * read and its rows, in the read's order (`stated`) or as a multiset (`set`).
 */
export type Act =
	| Readonly<{ tag: "call"; label: string; who: Who; input: Input; ends: Ends }>
	| Readonly<{
			tag: "read"
			label: string
			who: Who
			read: ReadName
			args: ReadonlyArray<Arg>
			order: "stated" | "set"
			heading: ReadonlyArray<string>
			rows: ReadonlyArray<ReadonlyArray<string>>
	  }>

/** A case: its acts, and the calls whose stamped timestamps its reads answer, in call order. */
export type Case = Readonly<{ acts: ReadonlyArray<Act>; stamped: ReadonlyArray<string> }>

const copy: Who = { principal: "Copy" }
const keeper: Who = { principal: "Keeper" }
const flows: Who = { principal: "Flows" }
const seeder: Who = { principal: "Seeder" }
const staff = (sub: string): Who => ({ principal: "Staff", sub })

const digest = (name: string, symbol: string): Arg => ({ kind: "digest", name, symbol })
const integer = (name: string, value: bigint): Arg => ({ kind: "integer", name, value })
const text = (name: string, value: string): Arg => ({ kind: "text", name, value })

const retentionHeading: ReadonlyArray<string> = ["generation", "at", "read"]
const occurrenceHeading: ReadonlyArray<string> = ["user", "question", "source", "result"]

/** The question occurrences of generation 1. */
export const occurrences: ReadonlyArray<Occurrence> = [
	{
		child: "L1",
		result: "r-101",
		question: "Q1",
		questionOutcome: "correct",
		day: "2026-11-02",
		position: [1n],
		score: ["0.1"],
		scoreMax: ["0.1"],
		attribution: { tag: "sitting", sitting: "S1", binding: "attemptMatch" }
	},
	{
		child: "L1",
		result: "r-102",
		question: "Q1",
		questionOutcome: "correct",
		day: "2026-11-02",
		position: [1n],
		score: ["0.2"],
		scoreMax: ["0.1"],
		attribution: { tag: "sitting", sitting: "S1", binding: "attemptMatch" }
	},
	{
		child: "L1",
		result: "r-103",
		question: "Q2",
		questionOutcome: "partial",
		day: "2026-11-02",
		position: [2n],
		score: ["1.10"],
		scoreMax: ["2.5"],
		attribution: { tag: "sitting", sitting: "S1", binding: "reviewSitting" }
	},
	{
		child: "L1",
		result: "r-104",
		question: "Q3",
		questionOutcome: "unscored",
		day: "2026-11-02",
		position: [],
		score: [],
		scoreMax: [],
		attribution: { tag: "sitting", sitting: "S1", binding: "attemptMatch" }
	},
	{
		child: "L1",
		result: "r-105a",
		question: "Q4",
		questionOutcome: "incorrect",
		day: "2026-11-02",
		position: [4n],
		score: ["0.5"],
		scoreMax: ["1"],
		attribution: { tag: "sitting", sitting: "S1", binding: "attemptMatch" }
	},
	{
		child: "L1",
		result: "r-105b",
		question: "Q4",
		questionOutcome: "incorrect",
		day: "2026-11-02",
		position: [4n],
		score: ["0.5"],
		scoreMax: ["1"],
		attribution: { tag: "sitting", sitting: "S1", binding: "attemptMatch" }
	},
	{
		child: "L1",
		result: "r-201",
		question: "Q1",
		questionOutcome: "correct",
		day: "2026-11-03",
		position: [1n],
		score: ["123456789012345678.123456789"],
		scoreMax: ["0.1"],
		attribution: { tag: "sitting", sitting: "S2", binding: "sessionSitting" }
	},
	{
		child: "L1",
		result: "r-109",
		question: "Q5",
		questionOutcome: "partial",
		day: "2026-11-03",
		position: [5n],
		score: ["0.7"],
		scoreMax: ["1"],
		attribution: { tag: "unattributed", reason: "clockOrder" }
	},
	{
		child: "L2",
		result: "r-301",
		question: "Q1",
		questionOutcome: "correct",
		day: "2026-11-03",
		position: [1n],
		score: ["1"],
		scoreMax: ["1"],
		attribution: { tag: "sitting", sitting: "S3", binding: "attemptMatch" }
	}
]

/** The world every case reads, written before any case's acts. */
export const populate: ReadonlyArray<Act> = [
	{
		tag: "call",
		label: "generations",
		who: copy,
		input: {
			program: "loadGenerations",
			published: [
				[0n, "P0", "standing-0"],
				[1n, "P1", "standing-1"],
				[2n, "P2", "standing-2"],
				[3n, "P3", "standing-3"],
				[4n, "P3", "standing-4"]
			],
			retired: [[0n, "R0"]],
			newestFacts: [
				[1n, "F1"],
				[2n, "F2"],
				[3n, "F3"],
				[4n, "F4"]
			]
		},
		ends: written
	},
	{
		tag: "call",
		label: "snapshots",
		who: flows,
		input: {
			program: "writeSnapshots",
			snapshots: [
				["sA", 1n, "rules-1", 0n, "2026-12-01"],
				["sB", 1n, "rules-1", 1n, "2026-12-01"],
				["sC", 2n, "rules-1", 1n, "2026-12-02"],
				["sD", 1n, "rules-2", 1n, "2026-12-01"],
				["sU", 4n, "rules-2", 1n, "2026-12-03"]
			]
		},
		ends: written
	},
	{
		tag: "call",
		label: "occurrences",
		who: copy,
		input: { program: "loadSittingQuestions", generation: 1n, occurrences },
		ends: written
	},
	{
		tag: "call",
		label: "tickets",
		who: seeder,
		input: {
			program: "seedTickets",
			tickets: [[0n, "student", "signal"]],
			files: [
				[0n, 3n, "D1", "image/png", 1024n],
				[0n, 5n, "D2", "application/pdf", 2048n]
			],
			acting: [
				["user_A", person("user_A")],
				["user_T", agent("triage-bot")]
			]
		},
		ends: written
	}
]

/** Case 1: retention, before any snapshot is published and after; g3 and g4 tie at P3, sC and sD at QC. */
const case1: Case = {
	stamped: [],
	acts: [
		{
			tag: "read",
			label: "retention before any publication",
			who: keeper,
			read: "retention",
			args: [],
			order: "stated",
			heading: retentionHeading,
			rows: [
				["4", "P3", "false"],
				["3", "P3", "false"],
				["2", "P2", "false"],
				["1", "P1", "false"]
			]
		},
		{
			tag: "call",
			label: "publish",
			who: flows,
			input: {
				program: "publishSnapshots",
				published: [
					["sA", "QA"],
					["sB", "QB"],
					["sC", "QC"],
					["sD", "QC"]
				]
			},
			ends: written
		},
		{
			tag: "read",
			label: "retention",
			who: keeper,
			read: "retention",
			args: [],
			order: "stated",
			heading: retentionHeading,
			rows: [
				["4", "P3", "false"],
				["3", "P3", "false"],
				["2", "P2", "true"],
				["1", "P1", "true"]
			]
		}
	]
}

/**
 * Case 2: the refresh's identity reads. g1 and g4 are the days the UTC date gets wrong (it answers 2026-03-08 and
 * 2026-11-02); g2 and g3 are exactly a Chicago midnight, on its 23-hour and its 25-hour day.
 */
const factDay = (generation: bigint, rows: ReadonlyArray<ReadonlyArray<string>>): Act => ({
	tag: "read",
	label: `newestFactDay of g${generation}`,
	who: flows,
	read: "newestFactDay",
	args: [integer("generation", generation)],
	order: "set",
	heading: ["generation", "day"],
	rows
})
const case2: Case = {
	stamped: [],
	acts: [
		{
			tag: "read",
			label: "newestGeneration",
			who: flows,
			read: "newestGeneration",
			args: [],
			order: "set",
			heading: ["generation", "at"],
			rows: [["4", "P3"]]
		},
		{
			tag: "read",
			label: "answersVersion before any answer",
			who: flows,
			read: "answersVersion",
			args: [],
			order: "set",
			heading: ["answers"],
			rows: [["0"]]
		},
		{
			tag: "read",
			label: "snapshotPublished of sC",
			who: flows,
			read: "snapshotPublished",
			args: [digest("snapshot", "sC")],
			order: "set",
			heading: ["snapshot", "at"],
			rows: [["sC", "QC"]]
		},
		{
			tag: "read",
			label: "snapshotPublished of sU",
			who: flows,
			read: "snapshotPublished",
			args: [digest("snapshot", "sU")],
			order: "set",
			heading: ["snapshot", "at"],
			rows: []
		},
		factDay(0n, []),
		factDay(1n, [["1", "2026-03-07"]]),
		factDay(2n, [["2", "2026-03-08"]]),
		factDay(3n, [["3", "2026-11-01"]]),
		factDay(4n, [["4", "2026-11-01"]])
	]
}

const ofL1: ReadonlyArray<Arg> = [digest("child", "L1"), integer("generation", 1n)]
/**
 * Case 3: r-105a and r-105b are one question's two results of identical values, two rows by their issuer's ids; r-109
 * is an occurrence no issuer binds to a sitting, counted and in no sitting's total. A float8 sum of S1 would read
 * 2.4000000000000004 and of S2 123456789012345680.
 */
const case3: Case = {
	stamped: [],
	acts: [
		{
			tag: "read",
			label: "sittingQuestions of L1",
			who: copy,
			read: "sittingQuestions",
			args: ofL1,
			order: "set",
			heading: ["user", "sitting", "binding", "question", "source", "result", "outcome", "day"],
			rows: [
				["L1", "S1", "attemptMatch", "Q1", "timeback", "r-101", "correct", "2026-11-02"],
				["L1", "S1", "attemptMatch", "Q1", "timeback", "r-102", "correct", "2026-11-02"],
				["L1", "S1", "reviewSitting", "Q2", "timeback", "r-103", "partial", "2026-11-02"],
				["L1", "S1", "attemptMatch", "Q3", "timeback", "r-104", "unscored", "2026-11-02"],
				["L1", "S1", "attemptMatch", "Q4", "timeback", "r-105a", "incorrect", "2026-11-02"],
				["L1", "S1", "attemptMatch", "Q4", "timeback", "r-105b", "incorrect", "2026-11-02"],
				["L1", "S2", "sessionSitting", "Q1", "timeback", "r-201", "correct", "2026-11-03"]
			]
		},
		{
			tag: "read",
			label: "unattributedQuestions of L1",
			who: copy,
			read: "unattributedQuestions",
			args: ofL1,
			order: "set",
			heading: ["user", "question", "source", "result", "reason"],
			rows: [["L1", "Q5", "timeback", "r-109", "clockOrder"]]
		},
		{
			tag: "read",
			label: "unattributedCount of L1",
			who: copy,
			read: "unattributedCount",
			args: ofL1,
			order: "set",
			heading: ["unattributed"],
			rows: [["1"]]
		},
		{
			tag: "read",
			label: "unattributedCount of L2",
			who: copy,
			read: "unattributedCount",
			args: [digest("child", "L2"), integer("generation", 1n)],
			order: "set",
			heading: ["unattributed"],
			rows: [["0"]]
		},
		{
			tag: "read",
			label: "scoredQuestions of L1",
			who: copy,
			read: "scoredQuestions",
			args: ofL1,
			order: "set",
			heading: [...occurrenceHeading, "score"],
			rows: [
				["L1", "Q1", "timeback", "r-101", "0.1"],
				["L1", "Q1", "timeback", "r-102", "0.2"],
				["L1", "Q2", "timeback", "r-103", "1.10"],
				["L1", "Q4", "timeback", "r-105a", "0.5"],
				["L1", "Q4", "timeback", "r-105b", "0.5"],
				["L1", "Q1", "timeback", "r-201", "123456789012345678.123456789"],
				["L1", "Q5", "timeback", "r-109", "0.7"]
			]
		},
		{
			tag: "read",
			label: "unscoredQuestions of L1",
			who: copy,
			read: "unscoredQuestions",
			args: ofL1,
			order: "set",
			heading: occurrenceHeading,
			rows: [["L1", "Q3", "timeback", "r-104"]]
		},
		{
			tag: "read",
			label: "questionScoreMaxes of L1",
			who: copy,
			read: "questionScoreMaxes",
			args: ofL1,
			order: "set",
			heading: [...occurrenceHeading, "scoreMax"],
			rows: [
				["L1", "Q1", "timeback", "r-101", "0.1"],
				["L1", "Q1", "timeback", "r-102", "0.1"],
				["L1", "Q2", "timeback", "r-103", "2.5"],
				["L1", "Q4", "timeback", "r-105a", "1"],
				["L1", "Q4", "timeback", "r-105b", "1"],
				["L1", "Q1", "timeback", "r-201", "0.1"],
				["L1", "Q5", "timeback", "r-109", "1"]
			]
		},
		{
			tag: "read",
			label: "sittingScoreTotals of L1",
			who: copy,
			read: "sittingScoreTotals",
			args: ofL1,
			order: "set",
			heading: ["user", "sitting", "total", "occurrences"],
			rows: [
				["L1", "S1", "2.40", "5"],
				["L1", "S2", "123456789012345678.123456789", "1"]
			]
		},
		{
			tag: "call",
			label: "an occurrence both attributed and unattributed",
			who: copy,
			input: {
				program: "loadSittingQuestions",
				generation: 1n,
				occurrences: [
					{
						child: "L1",
						result: "r-110",
						question: "Q6",
						questionOutcome: "correct",
						day: "2026-11-03",
						position: [6n],
						score: ["1"],
						scoreMax: ["1"],
						attribution: { tag: "both", sitting: "S2", reason: "clockOrder" }
					}
				]
			},
			ends: refused("Attributed or unattributed")
		}
	]
}

const formCall = (
	label: string,
	form: string,
	window: "recent" | "year",
	students: bigint,
	ends: Ends
): Act => ({
	tag: "call",
	label,
	who: flows,
	input: { program: "writeForms", snapshot: "sC", form, window, students },
	ends
})
const itemCall = (
	label: string,
	form: string,
	question: string,
	students: bigint,
	ends: Ends
): Act => ({
	tag: "call",
	label,
	who: flows,
	input: { program: "writeItems", snapshot: "sC", form, question, window: "recent", students },
	ends
})
/** Case 4: SMALL_N (30) exactly and one below, for forms and items apart; an item stands without its form's row. */
const case4: Case = {
	stamped: [],
	acts: [
		formCall("form F1 recent of 30", "F1", "recent", 30n, written),
		formCall("form F2 recent of 29", "F2", "recent", 29n, refused("FormStudentsCounted")),
		formCall("form F1 year of 31", "F1", "year", 31n, written),
		itemCall("item F1 Q1 of 30", "F1", "Q1", 30n, written),
		itemCall("item F1 Q2 of 29", "F1", "Q2", 29n, refused("ItemStudentsCounted")),
		itemCall("item F2 Q1 of 30, its form unshown", "F2", "Q1", 30n, written),
		{
			tag: "call",
			label: "hidden forms, recent",
			who: flows,
			input: {
				program: "writeHidden",
				snapshot: "sC",
				entity: "form",
				window: "recent",
				count: 1n
			},
			ends: written
		},
		{
			tag: "call",
			label: "hidden items, recent",
			who: flows,
			input: {
				program: "writeHidden",
				snapshot: "sC",
				entity: "item",
				window: "recent",
				count: 1n
			},
			ends: written
		},
		{
			tag: "call",
			label: "hidden items, year, none",
			who: flows,
			input: { program: "writeHidden", snapshot: "sC", entity: "item", window: "year", count: 0n },
			ends: refused("HiddenCountsSome")
		},
		{
			tag: "read",
			label: "forms of sC",
			who: flows,
			read: "forms",
			args: [digest("snapshot", "sC")],
			order: "set",
			heading: ["form", "window", "students"],
			rows: [
				["F1", "recent", "30"],
				["F1", "year", "31"]
			]
		},
		{
			tag: "read",
			label: "items of sC",
			who: flows,
			read: "items",
			args: [digest("snapshot", "sC")],
			order: "set",
			heading: ["form", "question", "window", "students"],
			rows: [
				["F1", "Q1", "recent", "30"],
				["F2", "Q1", "recent", "30"]
			]
		},
		{
			tag: "read",
			label: "hidden of sC",
			who: flows,
			read: "hidden",
			args: [digest("snapshot", "sC")],
			order: "set",
			heading: ["entity", "window", "count"],
			rows: [
				["form", "recent", "1"],
				["item", "recent", "1"]
			]
		}
	]
}

const noteA = "Aligned to the CCSS grade 3 standards."
const noteC = "Pacing jumps after lesson 12."
const reviewNote1 = "Item 4 is miskeyed."
const reviewNote2 = "No issue found."
/**
 * Case 5: C2 answers C1's question again, later and with no note; a review with no note is refused. A note's
 * timestamp is its fact's, stamped by the one call that writes both.
 */
const case5: Case = {
	stamped: ["C1", "C2", "C3", "C5", "C6"],
	acts: [
		{
			tag: "call",
			label: "C1",
			who: staff("user_A"),
			input: {
				program: "answerNoted",
				app: "alphamath",
				question: "aligned",
				value: "yes",
				note: noteA
			},
			ends: written
		},
		{
			tag: "call",
			label: "C2",
			who: staff("user_B"),
			input: { program: "answer", app: "alphamath", question: "aligned", value: "partly" },
			ends: written
		},
		{
			tag: "call",
			label: "C3",
			who: staff("user_A"),
			input: {
				program: "answerNoted",
				app: "alphamath",
				question: "pacing",
				value: "no",
				note: noteC
			},
			ends: written
		},
		{
			tag: "call",
			label: "C5",
			who: seeder,
			input: {
				program: "seedReview",
				target: "T1",
				author: person("user_A"),
				verdict: "flag",
				note: [reviewNote1]
			},
			ends: written
		},
		{
			tag: "call",
			label: "C6",
			who: seeder,
			input: {
				program: "seedReview",
				target: "T1",
				author: model("claude-review", "v3"),
				verdict: "good",
				note: [reviewNote2]
			},
			ends: written
		},
		{
			tag: "call",
			label: "C7",
			who: seeder,
			input: {
				program: "seedReview",
				target: "T2",
				author: person("user_B"),
				verdict: "note",
				note: []
			},
			ends: refused("Review has its note")
		},
		{
			tag: "read",
			label: "answersNoted of alphamath",
			who: staff("user_A"),
			read: "answersNoted",
			args: [text("app", "alphamath")],
			order: "set",
			heading: ["app", "question", "at", "value", "by", "note"],
			rows: [
				["alphamath", "aligned", "C1", "yes", "user_A", noteA],
				["alphamath", "pacing", "C3", "no", "user_A", noteC]
			]
		},
		{
			tag: "read",
			label: "answersUnnoted of alphamath",
			who: staff("user_A"),
			read: "answersUnnoted",
			args: [text("app", "alphamath")],
			order: "set",
			heading: ["app", "question", "at", "value", "by"],
			rows: [["alphamath", "aligned", "C2", "partly", "user_B"]]
		},
		{
			tag: "read",
			label: "reviewsWithNotes of T1",
			who: staff("user_A"),
			read: "reviewsWithNotes",
			args: [digest("target", "T1")],
			order: "set",
			heading: ["target", "at", "author", "verdict", "note"],
			rows: [
				["T1", "C5", sumText(person("user_A")), "flag", reviewNote1],
				["T1", "C6", sumText(model("claude-review", "v3")), "good", reviewNote2]
			]
		},
		{
			tag: "read",
			label: "answersVersion after the answers",
			who: flows,
			read: "answersVersion",
			args: [],
			order: "set",
			heading: ["answers"],
			rows: [["3"]]
		}
	]
}

const readCall = (label: string, sub: string, file: bigint): Act => ({
	tag: "call",
	label,
	who: staff(sub),
	input: { program: "readFile", ticket: 0n, file },
	ends: written
})
/** Case 6: D1 read twice by one person, two rows; position 4 is no file of the ticket and writes nothing. */
const case6: Case = {
	stamped: ["R1", "R2", "R3", "R4"],
	acts: [
		readCall("R1", "user_A", 3n),
		readCall("R2", "user_A", 3n),
		readCall("R3", "user_A", 5n),
		readCall("R4", "user_T", 3n),
		readCall("R5", "user_A", 4n),
		{
			tag: "read",
			label: "ticketReads of ticket 0",
			who: staff("user_A"),
			read: "ticketReads",
			args: [integer("ticket", 0n)],
			order: "set",
			heading: ["ticket", "actor", "at"],
			rows: [
				["0", sumText(person("user_A")), "R1"],
				["0", sumText(person("user_A")), "R2"],
				["0", sumText(person("user_A")), "R3"],
				["0", sumText(agent("triage-bot")), "R4"]
			]
		},
		{
			tag: "read",
			label: "ticketFileReads of ticket 0",
			who: staff("user_A"),
			read: "ticketFileReads",
			args: [integer("ticket", 0n)],
			order: "set",
			heading: ["ticket", "actor", "at", "file", "digest", "mediaType", "bytes"],
			rows: [
				["0", sumText(person("user_A")), "R1", "3", "D1", "image/png", "1024"],
				["0", sumText(person("user_A")), "R2", "3", "D1", "image/png", "1024"],
				["0", sumText(person("user_A")), "R3", "5", "D2", "application/pdf", "2048"],
				["0", sumText(agent("triage-bot")), "R4", "3", "D1", "image/png", "1024"]
			]
		}
	]
}

/** The six cases, by name. */
export const cases = { case1, case2, case3, case4, case5, case6 } as const
export type CaseName = keyof typeof cases
export const caseNames: ReadonlyArray<CaseName> = Rec.keys(cases)

/** Every symbol a sha256 of the world names, so a read's digest is read back as its symbol. */
export const digestSymbols: ReadonlyArray<string> = [
	"standing-0",
	"standing-1",
	"standing-2",
	"standing-3",
	"standing-4",
	"sA",
	"sB",
	"sC",
	"sD",
	"sU",
	"rules-1",
	"rules-2",
	"L1",
	"L2",
	"S1",
	"S2",
	"S3",
	"Q1",
	"Q2",
	"Q3",
	"Q4",
	"Q5",
	"Q6",
	"F1",
	"F2",
	"T1",
	"T2",
	"D1",
	"D2"
]
