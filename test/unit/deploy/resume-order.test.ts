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
		folder: "20260101000000_shop",
		source: snapshot,
		target: snapshot,
		meta: metaDigest,
		files: c.ran.length,
		completed: Arr.map(Arr.take(c.ran, c.completed), (f) => ({
			ordinal: f.ordinal,
			file: f.name,
			digest: Str.repeat(64)("2")
		}))
	}
})

const folderOf = (c: ResumeCase): FolderToApply => ({
	name: "20260101000000_shop",
	meta,
	metaDigest,
	files: Arr.map(c.now, (f) => ({
		...f,
		standing: { kind: "unrecorded", advice: "" } as const,
		noTransaction: false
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
