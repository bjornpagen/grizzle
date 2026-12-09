import { ChunkView, type TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { Array as Arr, Data, pipe, Result, String as Str } from "effect"
import { readMeta } from "#adapter/boundary/meta.ts"
import {
	type Action,
	actionOf,
	alterationStatement,
	type Confirm,
	type Draft,
	type LossDecision,
	type MigrationPlan,
	type RetypeReason
} from "#compiler/deploy/diff/plan.ts"
import { type DraftFile, planFiles } from "#compiler/deploy/phases/files.ts"
import {
	type LossDecided,
	lossDecisions,
	type ReadMeta,
	type RecordedStanding,
	recordedStanding
} from "#compiler/deploy/render/folder.ts"
import type { GenerateResult } from "#compiler/deploy/render/generate.ts"
import {
	confirmMarker,
	isNoTransaction,
	lossMarker,
	placeholderMarker,
	splitStatements
} from "#compiler/deploy/render/markers.ts"
import type { AlterTableAction, ColumnDef, ObjectName, SqlStatement } from "#compiler/sql/ast.ts"
import { placeholderToken, printStatement } from "#compiler/sql/print.ts"
import { chunked, joined } from "#test/support/chunked.ts"

/**
 * A drafted action that needs a value from the reviewer.
 *
 * The reviewer of a drafted migration folder: the one implementation of what a person does with grizzle generate's
 * draft, for every test that reviews a folder before checking or applying it.
 *
 * Rule: a review decides each loss of stored data, its statement written in or left commented, confirms each confirmed
 * group, and gives every placeholder a value. A rename is declared before the draft (`--rename`, `--drop`), so a draft
 * offers no candidate to choose. It is done twice, and the two must spell the same statements (`renderReviewed` prints
 * the first for the comparison):
 *
 * - On the plan (`reviewPlan`): each loss becomes its statement or nothing, each confirmed group its statements, and
 *   every other drafted action stays. This is the reviewed migration as the draft means it.
 * - On the files' text (`review`), exactly as the markers instruct a person: each file's marked steps, in the draft's
 *   order (a loss, a confirmed group), are met one by one in the text, each in its place. A confirm marker is
 *   confirmed: its two lines go and its statements stay. A loss written in loses its two lines and its statement is
 *   uncommented; one left keeps its lines, so `grizzle check` refuses it as unresolved. Each is decided as its own step
 *   says, never looked up by its text. Then each placeholder marker line goes and the token below it takes the value of
 *   the placeholder, the placeholders of the SQL being met in the plan's order.
 *
 * A text that disagrees with meta.json or with the plan is a defect of the draft, thrown as DraftTextDefect.
 */
export type Placeholder =
	| (Extract<AlterTableAction, { readonly kind: "addColumnPlaceholder" }> & {
			readonly table: ObjectName
	  })
	| {
			readonly kind: "placeholderRetype"
			readonly table: ObjectName
			readonly column: ColumnDef
			readonly reason: RetypeReason
	  }

/**
 * How a review decides each loss of stored data: its statement written in, so the data is lost, or left commented, so
 * the loss stays unresolved.
 */
type LossReview = "written" | "left"

/** What a review decides: how it decides each loss, and the SQL text it writes for each placeholder. */
export interface Decisions {
	readonly losses: LossReview
	readonly value: (placeholder: Placeholder) => string
}

/** One file of the reviewed plan: the drafted file and its reviewed actions. */
interface ReviewedFile {
	readonly draft: DraftFile
	readonly actions: ReadonlyArray<Action>
}

/** The defect of a draft whose text the reviewer cannot follow: the text, meta.json and the plan disagree. */
class DraftTextDefect extends Data.TaggedError("DraftTextDefect")<{ readonly defect: string }> {}

/** The placeholders of an action, in the order its text holds them, each with its table: an alteration's placeholder
 * columns, and a fill's set-aside fields, each the value its set-aside column takes (deploy/diff/plan.ts SetAside). */
const actionPlaceholders = (a: Action): ReadonlyArray<Placeholder> => {
	switch (a.kind) {
		case "alteration":
			return Arr.flatMap(a.actions, (sub): ReadonlyArray<Placeholder> =>
				sub.kind === "addColumnPlaceholder" ? [{ ...sub, table: a.table }] : []
			)
		case "fill":
			return Arr.map(a.fields, (f): Placeholder => ({
				kind: "placeholderRetype",
				table: a.table,
				column: f.column,
				reason: f.reason
			}))
		case "statement":
		case "violation":
		case "zones":
			return []
	}
}

/** Every action a draft holds, a loss's statement and a confirmed group's among them. */
export const draftActions = (d: Draft): ReadonlyArray<Action> => {
	switch (d.kind) {
		case "confirm":
			return Arr.map(d.keep, (statement) => actionOf(statement))
		case "loss":
			return [actionOf(d.statement)]
		case "statement":
		case "alteration":
		case "fill":
		case "violation":
		case "zones":
			return [d]
	}
}

/** The statements an action drafts as the reviewer leaves them: a statement's own, and a table alteration's one ALTER
 * TABLE when it holds no placeholder; one that holds a placeholder is the reviewer's to complete, and any other action
 * is reviewer-facing template text. */
export const reviewedStatements = (a: Action): ReadonlyArray<SqlStatement> => {
	switch (a.kind) {
		case "statement":
			return [a.statement]
		case "alteration":
			return actionPlaceholders(a).length === 0 ? [alterationStatement(a.table, a.actions)] : []
		case "fill":
		case "violation":
		case "zones":
			return []
	}
}

/** Every statement a plan drafts as the reviewer leaves it (reviewedStatements), a loss's among them. */
export const planStatements = (plan: MigrationPlan): ReadonlyArray<SqlStatement> =>
	Arr.flatMap(plan.steps, (step) => Arr.flatMap(draftActions(step.draft), reviewedStatements))

/** The drafted files of a generated folder, in the folder's order: none when nothing changed. */
export const draftFiles = (g: GenerateResult): ReadonlyArray<DraftFile> =>
	g.change === "none" ? [] : planFiles(g.plan)

/** The plan of a generated folder reviewed as `losses` decides each loss, file by file. */
const reviewPlan = (g: GenerateResult, losses: LossReview): ReadonlyArray<ReviewedFile> =>
	Arr.map(draftFiles(g), (draft) => ({
		draft,
		actions: Arr.flatMap(draft.drafts, (d): ReadonlyArray<Action> => {
			switch (d.kind) {
				case "loss":
					return losses === "written" ? draftActions(d) : []
				case "confirm":
				case "statement":
				case "alteration":
				case "fill":
				case "violation":
				case "zones":
					return draftActions(d)
			}
		})
	}))

/** The reviewed plan of a folder, each loss written in. */
export const plainPlan = (g: GenerateResult): ReadonlyArray<ReviewedFile> =>
	reviewPlan(g, "written")

/** The placeholders of a reviewed file, in order. */
const placeholdersOf = (file: ReviewedFile): ReadonlyArray<Placeholder> =>
	Arr.flatMap(file.actions, actionPlaceholders)

/**
 * A text with each placeholder marker line deleted and each placeholder token of its SQL replaced by its value, in
 * order. A drafted file comments a line out whole, so a line of SQL is one that does not start a comment.
 */
const resolvePlaceholders = (
	where: string,
	lines: ReadonlyArray<string>,
	values: ReadonlyArray<string>
): string => {
	const out: Array<string> = []
	let next = 0
	for (const line of lines) {
		if (pipe(Str.trimStart(line), Str.startsWith(placeholderMarker))) {
			continue
		}
		if (!Str.includes(placeholderToken)(line) || pipe(Str.trimStart(line), Str.startsWith("--"))) {
			out.push(line)
			continue
		}
		const value = values[next++]
		if (value === undefined) {
			throw new DraftTextDefect({
				defect: `${where}: more placeholders than the reviewed plan holds`
			})
		}
		out.push(Str.replace(placeholderToken, value)(line))
	}
	if (next !== values.length) {
		throw new DraftTextDefect({
			defect: `${where}: ${values.length} placeholders in the reviewed plan, ${next} in the text`
		})
	}
	return Arr.join(out, "\n")
}

/** A drafted step the text marks: a loss, a confirmed group. */
type Marked = LossDecision | Confirm

/** The marked steps of a file's drafts, in draft order. */
const markedIn = (drafts: ReadonlyArray<Draft>): ReadonlyArray<Marked> =>
	Arr.filter(drafts, (d): d is Marked => d.kind === "loss" || d.kind === "confirm")

/**
 * One file's text with its marked steps met in order and decided as `losses` decides each loss. A loss marker is the
 * next marked step's loss: its marker, its instruction, and its statement commented line by line to its terminator. A
 * confirm marker is the next marked step's group: the marker and its instruction go, the statements below stay.
 */
const decideLines = (
	file: string,
	lines: ReadonlyArray<string>,
	marked: ReadonlyArray<Marked>,
	losses: LossReview
): ReadonlyArray<string> => {
	const at = (k: number): string => lines[k] ?? ""
	const decided: Array<string> = []
	let next = 0
	const nextMarked = (what: string): Marked => {
		const step = marked[next]
		if (step === undefined) {
			throw new DraftTextDefect({
				defect: `${file}: ${what} past the ${marked.length} marked steps the draft holds here`
			})
		}
		next++
		return step
	}
	let i = 0
	while (i < lines.length) {
		const line = at(i)
		if (Str.startsWith(lossMarker)(line)) {
			const loss = nextMarked("a loss marker")
			if (loss.kind !== "loss") {
				throw new DraftTextDefect({
					defect: `${file}: a loss marker where the draft holds a ${loss.kind}`
				})
			}
			const start = i + 2
			let end = start
			while (
				end < lines.length &&
				pipe(at(end), Str.startsWith("-- ")) &&
				!pipe(at(end), Str.endsWith(";"))
			) {
				end++
			}
			switch (losses) {
				case "written":
					decided.push(
						Arr.join(
							Arr.map(lines.slice(start, end + 1), (l) => Str.slice("-- ".length)(l)),
							"\n"
						)
					)
					break
				case "left":
					for (const kept of lines.slice(i, end + 1)) {
						decided.push(kept)
					}
					break
			}
			i = end + 1
			continue
		}
		if (Str.startsWith(confirmMarker)(line)) {
			const group = nextMarked("a confirm marker")
			if (group.kind !== "confirm") {
				throw new DraftTextDefect({
					defect: `${file}: a confirm marker where the draft holds a ${group.kind}`
				})
			}
			i += 2
			continue
		}
		decided.push(line)
		i++
	}
	if (next !== marked.length) {
		throw new DraftTextDefect({
			defect: `${file}: the draft holds ${marked.length} marked steps here, the text ${next}`
		})
	}
	return decided
}

/** A reviewed folder: its files' text as the reviewer leaves them, and the reviewed plan they must spell. */
interface Reviewed {
	readonly files: ReadonlyArray<{ readonly name: string; readonly text: TextChunks }>
	readonly plan: ReadonlyArray<ReviewedFile>
}

/**
 * The review of a generated folder: its text decided step by step as the draft marks it, its placeholders given the
 * values `decisions` gives the placeholders of the statements it writes; its plan, the decided one.
 */
export const review = (g: GenerateResult, decisions: Decisions): Reviewed => {
	const plan = reviewPlan(g, decisions.losses)
	if (g.folder.files.length !== plan.length) {
		throw new DraftTextDefect({
			defect: `the folder holds ${g.folder.files.length} files, the plan ${plan.length}`
		})
	}
	const files = Arr.map(g.folder.files, (f, n) => {
		const reviewed = plan[n]
		if (reviewed === undefined || reviewed.draft.name !== f.name) {
			throw new DraftTextDefect({ defect: `${f.name}: the folder's files are not the plan's` })
		}
		if (isNoTransaction(new ChunkView(f.text)) === reviewed.draft.transaction) {
			throw new DraftTextDefect({ defect: `${f.name}: its transaction mode is not the plan's` })
		}
		const text = decideLines(
			f.name,
			Str.split(joined(f.text), "\n"),
			markedIn(reviewed.draft.drafts),
			decisions.losses
		)
		return {
			name: f.name,
			text: chunked(
				resolvePlaceholders(f.name, text, Arr.map(placeholdersOf(reviewed), decisions.value))
			)
		}
	})
	return { files, plan }
}

/** How a review fails to read back as the decision made: its meta.json unread, or a loss left undecided. */
type ReadBackFault =
	| { readonly kind: "unread"; readonly reason: string }
	| { readonly kind: "undecided"; readonly loss: LossDecided }

/**
 * The read-back oracle (CONTRIBUTING, the decision read back is the decision made): a folder reviewed with every loss
 * written in is read by `grizzle check` from its meta.json as written (the shell's readMeta) with no loss left
 * undecided. Every fault found, none when it reads back.
 */
export const readsBack = (
	g: GenerateResult,
	files: ReadonlyArray<{ readonly name: string; readonly text: TextChunks }>
): ReadonlyArray<ReadBackFault> => {
	const meta = readMeta(g.folder.metaText)
	if (Result.isFailure(meta)) {
		return [{ kind: "unread", reason: meta.failure.message }]
	}
	if (meta.success.kind !== "drafted") {
		return [
			{ kind: "unread", reason: "a generated folder's meta.json reads as a custom migration's" }
		]
	}
	return Arr.flatMap(
		lossDecisions(meta.success.record, files),
		(loss): ReadonlyArray<ReadBackFault> =>
			loss.kind === "unresolved" ? [{ kind: "undecided", loss }] : []
	)
}

/**
 * How `file` stands against its folder's meta as `grizzle migrate` reads it (deploy/render/folder.ts recordedStanding),
 * its statements split from its text as the runner's parse splits them (adapter/migrate/input.ts folderSource).
 */
export const standingOfText = (
	meta: ReadMeta,
	file: { readonly name: string; readonly text: TextChunks }
): RecordedStanding => recordedStanding(meta, file.name, splitStatements(new ChunkView(file.text)))

/**
 * Where a reviewer writes a draft's data steps: right after Structure's SET CONSTRAINTS ALL IMMEDIATE as the draft prints
 * it (deploy/diff/diff.ts checkedAtOnce), which holds for every data step after it.
 */
export const dataStepSlot = `${printStatement({ kind: "setConstraintsImmediate", constraints: "all" })};`

/** Whether a drafted file holds the data-step slot (dataStepSlot). */
export const holdsDataStepSlot = (file: { readonly text: TextChunks }): boolean =>
	Str.includes(dataStepSlot)(joined(file.text))

/** `folder` with `statements` written at its data-step slot (dataStepSlot), in order, as a reviewer writes them. */
export const writtenAtDataStepSlot = <
	D extends { readonly files: ReadonlyArray<{ readonly text: TextChunks }> }
>(
	folder: D,
	statements: ReadonlyArray<string>
): Omit<D, "files"> & { readonly files: ReadonlyArray<D["files"][number]> } => ({
	...folder,
	files: Arr.map(folder.files, (f): D["files"][number] =>
		holdsDataStepSlot(f)
			? {
					...f,
					text: chunked(
						Str.replace(dataStepSlot, Arr.join([dataStepSlot, ...statements], "\n"))(joined(f.text))
					)
				}
			: f
	)
})

/** A statement's text without its surrounding blanks and its closing semicolon, as a file's split gives it. */
export const unterminated = (statement: string): string => {
	const text = Str.trim(statement)
	return Str.endsWith(";")(text) ? Str.trim(Str.slice(0, -1)(text)) : text
}
