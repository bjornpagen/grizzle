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
 * A redraft resumes exactly where the folder stopped between two files (PartialFolder `stopped`), whatever the
 * redraft's own file there runs in, and is refused where the started draft stopped within a no-transaction file,
 * entered by the runner before its statements ran alone (ledger.ts enterFile): the decision read the redraft's file,
 * refusing a redraft over a clean catalog and resuming one over another draft's committed statements.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, finite, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, String as Str } from "effect"
import { SchemaFingerprint } from "#compiler/core/ids.ts"
import { decideFolder, type FolderToApply } from "#compiler/deploy/ledger/decide.ts"
import type { LedgerState } from "#compiler/deploy/ledger/ledger.ts"
import type { ReadMeta } from "#compiler/deploy/render/folder.ts"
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

/** Where a started draft stopped, and whether the redraft's file it would resume at runs outside a transaction. */
interface RedraftCase {
	readonly stopped: "betweenFiles" | "withinFile"
	readonly nextAlone: boolean
}

/** Where the started draft stopped, between files or within the second, and whether the redraft's second runs alone:
 * every value the decision branches on and the one it must not. */
const redraftGen: Gen<RedraftCase> = (source) => ({
	stopped: source.draw(boolean) ? "withinFile" : "betweenFiles",
	nextAlone: source.draw(boolean)
})

type RedraftFeature = "a redraft resumed" | "a redraft of a folder stopped within a file refused"

/**
 * A redraft resumes exactly where its folder stopped between two files, whatever its own file there runs in, and is
 * refused where the started draft stopped within a no-transaction file (PartialFolder `stopped`), some of whose
 * statements may have committed: the hazard is what ran, the ledger's fact, never the redraft's file. Each case's
 * redraft file states whether it runs alone beside its standing, which the decision must not read.
 */
export const aRedraftResumesExactlyWhereItsFolderStoppedBetweenTwoFiles = property.exhaust(
	finite(redraftGen),
	{
		needs: {},
		situations: [
			"a redraft resumed",
			"a redraft of a folder stopped within a file refused"
		] satisfies ReadonlyArray<Reached<RedraftFeature>>,
		check: (_, k: Case<RedraftFeature>) => (c) =>
			Effect.sync(() => {
				const ran = [file(1, "a"), file(2, "b")]
				const state = stateOf({ ran, completed: 1, now: ran })
				if (state.kind !== "partial") {
					return assert.fail("a partial ledger")
				}
				const stopped: LedgerState = { ...state, partial: { ...state.partial, stopped: c.stopped } }
				const files = Arr.map(ran, (f, i) => ({
					...f,
					standing: {
						kind: "asWritten",
						mode: i === 1 && c.nextAlone ? "apart" : "transaction",
						advice: "",
						locks: 1,
						rechecks: []
					} as const
				}))
				const redraft: FolderToApply = {
					name: "1_shop",
					ordinal: parsedOrdinal("1"),
					meta,
					metaDigest: Str.repeat(64)("3"),
					files
				}
				const decision = decideFolder(stopped, redraft)
				switch (c.stopped) {
					case "betweenFiles":
						assert.deepEqual(
							decision,
							{ kind: "redraft", run: [2] },
							"a folder stopped between two files resumes under the redraft"
						)
						k.note("a redraft resumed")
						return
					case "withinFile":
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
			name: "the ledger's fact: a redraft resumes over nothing another draft ran in part"
		},
		box: "a folder of two files stopped after its first, between files or within the second, under a redraft whose second runs in a transaction or alone",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/ledger/decide.ts",
				original: '\t\tcase "withinFile":\n\t\t\treturn refused({',
				replacement:
					'\t\tcase "withinFile":\n\t\t\treturn { kind: "redraft", run }\n\t\t\treturn refused({',
				why: "A redraft resumes over a no-transaction file the folder stopped within, some of whose statements another draft committed."
			}
		]
	}
)
