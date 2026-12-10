/**
 * A partial folder resumes at its first file the ledger has not recorded, only with its completed files its first
 * files, in the order they ran (deploy/ledger/decide.ts decideFolder): the runner runs a folder's files in their order
 * and records each as it completes, so a reviewer who renames an unfinished file to sort before a completed one asks
 * the folder to run in an order it did not. Such a folder resumed at the renamed file, and its transaction recorded it
 * with the folder's last ordinal past it, so the ledger read the folder complete while the head, which held the
 * ordinal recorded against the last, read it migrating: every Db refused at the snapshot guard after it, and no
 * migrate wrote the head again.
 *
 * Property: a partial folder of two to four files at skipping ordinals, its first `k` files completed, resumes at its
 * file `k`, running the rest in their order, as it ran; renamed to put an unfinished file before a completed one, it is
 * refused `reordered`, naming the completed file and the folder's file at its place.
 *
 * Oracle: a specification, the runner's order. The box, exhausted: every case.
 *
 * A partial folder resumes where nothing its rerun runs twice is unsafe to: a redraft exactly where the folder stopped
 * between two files (PartialFolder `stopped`), whatever the redraft's own file there runs in, and refused where the
 * started draft stopped within a no-transaction file, entered by the runner before its statements ran alone (ledger.ts
 * enterFile); under its own draft, between two files or within a file whose every statement is drafted, and refused
 * within one that holds a person's statement, which a rerun from the file's first statement would run again.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, String as Str } from "effect"
import { SchemaFingerprint } from "#compiler/core/ids.ts"
import { decideFolder, type FolderToApply } from "#compiler/deploy/ledger/decide.ts"
import type { LedgerState } from "#compiler/deploy/ledger/ledger.ts"
import type {
	FileMode,
	ReadMeta,
	RecordedStanding,
	StatementOrigin
} from "#compiler/deploy/render/folder.ts"
import { parsedOrdinal } from "#test/support/migrate/kit.ts"

/** A folder's file as the runner holds it: its ordinal and its name. */
interface File {
	readonly ordinal: number
	readonly name: string
}

/** A case: the folder's files as they ran, how many completed, and the files as the reviewer left them. */
interface ResumeCase {
	readonly ran: ReadonlyArray<File>
	readonly completed: number
	readonly now: ReadonlyArray<File>
}

/** The words of a folder's file at `at`: one letter of its own, so no two files share a name. */
const wordsAt = (at: number): string => String.fromCharCode(97 + at)

const file = (ordinal: number, words: string): File => ({
	ordinal,
	name: `${Str.padStart(2, "0")(String(ordinal))}-${words}.sql`
})

/** Whether the file `b` at a place is `a`, by ordinal and name. */
const sameFile = (a: File, b: File | undefined): boolean =>
	b !== undefined && a.ordinal === b.ordinal && a.name === b.name

/** The first place at which `now` does not hold the first `count` files of `ran`, if any. */
const misplacedAt = (
	ran: ReadonlyArray<File>,
	count: number,
	now: ReadonlyArray<File>
): Option.Option<number> => Arr.findFirstIndex(Arr.take(ran, count), (f, i) => !sameFile(f, now[i]))

/**
 * A folder of two to four files at even ordinals, which skip, stopped past at least one completed file, as it ran or with
 * an unfinished file renamed to the odd ordinal just before a completed one, so it sorts before it, its words kept.
 */
const caseGen: Gen<ResumeCase> = (source) => {
	const count = source.draw(int(2, 4))
	const ran = Array.from({ length: count }, (_, at) => file(2 * (at + 1), wordsAt(at)))
	const completed = source.draw(int(1, count - 1))
	if (!source.draw(boolean)) {
		return { ran, completed, now: ran }
	}
	const moved = source.draw(int(completed, count - 1))
	const before = source.draw(int(0, completed - 1))
	const now = Arr.map(ran, (f, at) => (at === moved ? file(2 * before + 1, wordsAt(at)) : f))
	return {
		ran,
		completed,
		now: Arr.sort(
			now,
			Order.mapInput(Order.Number, (f: File) => f.ordinal)
		)
	}
}

type Feature = "resumed in its order" | "renamed before a completed file, refused"

const snapshot = SchemaFingerprint(Str.repeat(64)("0"))

/** A custom folder's meta at the one snapshot every case starts from and reaches. */
const meta: ReadMeta = {
	kind: "custom",
	schemaName: "Shop",
	schema: "shop",
	laws: { schemas: ["shop"], constraintToLaw: { tables: {}, domains: {} } },
	snapshot
}

const metaDigest = Str.repeat(64)("1")

/** The ledger a failed apply of `c.ran` left: its first `c.completed` files recorded under the folder's meta. */
const stateOf = (c: ResumeCase): LedgerState => ({
	kind: "partial",
	latest: snapshot,
	complete: [],
	partial: {
		kind: "partial",
		folder: "1_shop",
		ordinal: parsedOrdinal("1"),
		source: snapshot,
		target: snapshot,
		meta: metaDigest,
		files: c.ran.length,
		stopped: "betweenFiles",
		completed: Arr.map(Arr.take(c.ran, c.completed), (f) => ({
			ordinal: f.ordinal,
			file: f.name,
			digest: Str.repeat(64)("2")
		}))
	}
})

const folderOf = (c: ResumeCase): FolderToApply => ({
	name: "1_shop",
	ordinal: parsedOrdinal("1"),
	meta,
	metaDigest,
	files: Arr.map(c.now, (f) => ({
		...f,
		standing: { kind: "unrecorded", mode: "transaction", advice: "" } as const
	}))
})

/** A partial folder resumes at its first unrecorded file in its order exactly when its completed files are its first files, and is refused reordered otherwise. */
export const aPartialFolderResumesInItsOrderAndIsRefusedWhereAFileRenamedBeforeACompletedOne =
	property.exhaust(finite(caseGen), {
		needs: {},
		situations: [
			"resumed in its order",
			"renamed before a completed file, refused"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: Case<Feature>) => (c) =>
			Effect.sync(() => {
				const decision = decideFolder(stateOf(c), folderOf(c))
				Option.match(misplacedAt(c.ran, c.ran.length, c.now), {
					onNone: () => {
						assert.deepEqual(
							decision,
							{ kind: "resume", run: Arr.map(Arr.drop(c.ran, c.completed), (f) => f.ordinal) },
							"the folder resumes at its first unrecorded file, the rest in their order"
						)
						k.note("resumed in its order")
					},
					onSome: () => {
						const at = Option.getOrThrow(misplacedAt(c.ran, c.completed, c.now))
						assert.deepEqual(
							decision,
							{
								kind: "refused",
								refusal: {
									kind: "reordered",
									completed: defined(c.ran[at], "the completed file").name,
									holds: defined(c.now[at], "the file at its place").name
								}
							},
							"a folder whose completed files are not its first is refused, naming the completed file and the file at its place"
						)
						k.note("renamed before a completed file, refused")
					}
				})
			}),
		oracle: {
			kind: "specification",
			name: "the runner's order: a folder's files run in their order, each recorded as it completes"
		},
		box: "partial folders of two to four files at even ordinals stopped past a completed file, as they ran or with each unfinished file renamed to the odd ordinal before each completed one",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/decide.ts",
				original: "\tif (misplaced !== -1) {",
				replacement: "\tif (misplaced !== -1 && false) {",
				why: "A folder whose unfinished file was renamed before a completed one resumes at it, and the head reads the folder migrating while the ledger reads it complete: every Db refused after it."
			}
		]
	})

/**
 * Who wrote the statements of the file a partial folder resumes at, as its standing says (RecordedStanding): a draft's
 * file as written, every statement its own; one a reviewer left a confirmed group out of, beside which they wrote each
 * of `origins`; or one no record stands in, a custom migration's.
 */
type NextStanding =
	| { readonly kind: "asWritten" }
	| { readonly kind: "advised"; readonly origins: ReadonlyArray<StatementOrigin> }
	| { readonly kind: "unrecorded" }

/** Under which draft a partial folder resumes, where its started draft stopped, and its file there as it stands now. */
interface StopCase {
	readonly draft: "started" | "redraft"
	readonly stopped: "betweenFiles" | "withinFile"
	readonly mode: FileMode
	readonly next: NextStanding
}

const origin: Gen<StatementOrigin> = (source) =>
	(["drafted", "slot", "reviewer"] as const)[source.draw(int(0, 2))] ?? "drafted"

const nextGen: Gen<NextStanding> = (source) => {
	switch (source.draw(int(0, 2))) {
		case 0:
			return { kind: "asWritten" }
		case 1:
			return { kind: "advised", origins: [source.draw(origin), source.draw(origin)] }
		default:
			return { kind: "unrecorded" }
	}
}

/** Every value the decision branches on and the one it must not: the draft, where it stopped, who wrote the file it
 * resumes at, and what that file runs in now. */
const stopGen: Gen<StopCase> = (source) => ({
	draft: source.draw(boolean) ? "redraft" : "started",
	stopped: source.draw(boolean) ? "withinFile" : "betweenFiles",
	mode: source.draw(boolean) ? "apart" : "transaction",
	next: source.draw(nextGen)
})

/** Whether the case's file names a statement a person wrote: a reviewer's anywhere, a custom migration's every one. */
const personWrote = (next: NextStanding): boolean => {
	switch (next.kind) {
		case "asWritten":
			return false
		case "advised":
			return Arr.some(next.origins, (o) => o !== "drafted")
		case "unrecorded":
			return true
	}
}

/** The case's file as `grizzle migrate` reads its standing. */
const standingOf = (c: StopCase): RecordedStanding => {
	switch (c.next.kind) {
		case "asWritten":
			return {
				kind: "asWritten",
				mode: c.mode,
				advice: "",
				locks: 1,
				rechecks: [],
				checkpointed: []
			}
		case "advised":
			return {
				kind: "advised",
				mode: c.mode,
				advice: "",
				origins: c.next.origins,
				checkpointed: []
			}
		case "unrecorded":
			return { kind: "unrecorded", mode: c.mode, advice: "" }
	}
}

type StopFeature =
	| "resumed under its draft"
	| "resumed under its draft within a drafted file"
	| "a person's file stopped within refused"
	| "a redraft resumed"
	| "a redraft of a folder stopped within a file refused"

/**
 * A partial folder resumes where its stop leaves nothing a rerun runs twice that is unsafe to: a folder stopped between
 * two files resumes, under its draft or a redraft; one stopped within a no-transaction file (PartialFolder `stopped`),
 * some of whose statements may have committed, reruns that file from its first statement, so it resumes under its own
 * draft exactly when the file holds no statement a person wrote, every statement a draft's (rerun-safe: a concurrent
 * build after its DROP INDEX IF EXISTS), and is refused `personStoppedWithin` otherwise; under a redraft it is refused
 * `redraftUnverifiable`, the statements that ran another draft's. What the file runs in now decides nothing: the
 * stop is the ledger's fact. At main, a custom migration's no-transaction file stopped within resumed, and its
 * committed statements, an INSERT among them, ran a second time.
 */
export const aPartialFolderResumesExactlyWhereARerunRunsNothingAPersonWroteTwice = property.exhaust(
	finite(stopGen),
	{
		needs: {},
		situations: [
			"resumed under its draft",
			"resumed under its draft within a drafted file",
			"a person's file stopped within refused",
			"a redraft resumed",
			"a redraft of a folder stopped within a file refused"
		] satisfies ReadonlyArray<Reached<StopFeature>>,
		check: (_, k: Case<StopFeature>) => (c) =>
			Effect.sync(() => {
				const ran = [file(1, "a"), file(2, "b")]
				const state = stateOf({ ran, completed: 1, now: ran })
				if (state.kind !== "partial") {
					return assert.fail("a partial ledger")
				}
				const stopped: LedgerState = { ...state, partial: { ...state.partial, stopped: c.stopped } }
				const folder: FolderToApply = {
					name: "1_shop",
					ordinal: parsedOrdinal("1"),
					meta,
					metaDigest: c.draft === "started" ? metaDigest : Str.repeat(64)("3"),
					files: Arr.map(ran, (f, i) => ({
						...f,
						standing:
							i === 1
								? standingOf(c)
								: ({
										kind: "asWritten",
										mode: "transaction",
										advice: "",
										locks: 1,
										rechecks: [],
										checkpointed: []
									} as const)
					}))
				}
				const decision = decideFolder(stopped, folder)
				if (c.draft === "started" && c.stopped === "betweenFiles") {
					assert.deepEqual(decision, { kind: "resume", run: [2] }, "resumed between two files")
					k.note("resumed under its draft")
				} else if (c.draft === "started" && !personWrote(c.next)) {
					assert.deepEqual(
						decision,
						{ kind: "resume", run: [2] },
						"a drafted file stopped within reruns safely"
					)
					k.note("resumed under its draft within a drafted file")
				} else if (c.draft === "started") {
					assert.deepEqual(
						decision,
						{ kind: "refused", refusal: { kind: "personStoppedWithin", file: "02-b.sql" } },
						"a file holding a person's statement stopped within is refused, naming it"
					)
					k.note("a person's file stopped within refused")
				} else if (c.stopped === "betweenFiles") {
					assert.deepEqual(
						decision,
						{ kind: "redraft", run: [2] },
						"a folder stopped between two files resumes under the redraft"
					)
					k.note("a redraft resumed")
				} else {
					assert.deepEqual(
						decision,
						{ kind: "refused", refusal: { kind: "redraftUnverifiable", file: "02-b.sql" } },
						"a folder stopped within a no-transaction file refuses the redraft, naming the file it would resume at"
					)
					k.note("a redraft of a folder stopped within a file refused")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the ledger's fact: a resume reruns nothing another draft ran in part, nor a person's statement that may have committed"
		},
		box: "a folder of two files stopped after its first, between files or within the second, under its draft or a redraft, its second as written, advised beside two statements of any origin, or a custom migration's, in a transaction or alone",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/decide.ts",
				original: '\t\t\treturn refused({ kind: "redraftUnverifiable", file: next.name })',
				replacement: '\t\t\treturn { kind: "redraft", run }',
				why: "A redraft resumes over a no-transaction file the folder stopped within, some of whose statements another draft committed."
			},
			{
				file: "packages/engine/src/deploy/ledger/decide.ts",
				original: "\t\t\t\treturn draftedWhole(next.standing)",
				replacement: "\t\t\t\treturn true || draftedWhole(next.standing)",
				why: "A custom migration's no-transaction file stopped within reruns from its first statement, and its committed INSERT runs twice."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: '\t\t\treturn standing.origins.every((o) => o === "drafted")',
				replacement: "\t\t\treturn true",
				why: "A reviewer's statement beside a drafted concurrent build reruns after a stop within its file."
			}
		]
	}
)
