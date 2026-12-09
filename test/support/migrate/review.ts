import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { ChunkView, type TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { Array as Arr, Data, pipe, String as Str } from "effect"
import {
	type Action,
	actionOf,
	alterationStatement,
	type Confirm,
	type Draft,
	type LossDecision,
	type MigrationPlan,
	type SetAside
} from "#compiler/deploy/diff/plan.ts"
import { type DraftFile, planFiles } from "#compiler/deploy/phases/files.ts"
import {
	type DraftedFolder,
	type LossDecided,
	lossDecisions,
	type ReadMeta,
	readMeta,
	type RecordedStanding,
	recordedStanding
} from "#compiler/deploy/render/folder.ts"
import type { ChangedDraft, GenerateResult } from "#compiler/deploy/render/generate.ts"
import {
	confirmMarker,
	findMarkers,
	isNoTransaction,
	lossMarker,
	placeholderMarker,
	splitStatements
} from "#compiler/deploy/render/markers.ts"
import type { AlterTableAction, ObjectName, SqlStatement } from "#compiler/sql/ast.ts"
import { placeholderToken, printStatement } from "#compiler/sql/print.ts"
import { chunked, joined } from "#test/support/chunked.ts"

/**
 * A drafted action that needs a value from the reviewer.
 *
 * The reviewer of a drafted migration folder: the one implementation of what a person does with grizzle generate's
 * draft, for every test that reviews a folder before checking or applying it.
 *
 * Rule: a review decides each marked step on its own (`Decisions.decide`): a loss of stored data, its statement written
 * in or left commented, and a confirmed group, confirmed or left marked; and it gives every placeholder a value. A rename is declared before the draft (`--rename`, `--drop`), so a draft
 * offers no candidate to choose. It is done twice, and the two must spell the same statements (`renderReviewed` prints
 * the first for the comparison):
 *
 * - On the plan (`reviewPlan`): each loss becomes its statement or nothing, each confirmed group its statements, and
 *   every other drafted action stays. This is the reviewed migration as the draft means it.
 * - On the files' text (`review`), exactly as the markers instruct a person: each file's marked steps, in the draft's
 *   order (a loss, a confirmed group), are met one by one in the text, each in its place. A confirm marker taken is
 *   confirmed: its two lines go and its statements stay; one left keeps its lines, so `grizzle migrate` refuses it. A
 *   loss taken is written in: it loses its two lines and its statement, which must end at a terminated line, is
 *   uncommented; one left keeps its lines, so `grizzle check` refuses it as unresolved. Each is decided as its own
 *   step, never looked up by its text. Then each placeholder marker line goes and the token below it takes the value of
 *   the placeholder, the placeholders of the SQL being met in the plan's order.
 *
 * A text that disagrees with meta.json or with the plan is a defect of the draft, thrown as DraftTextDefect.
 */
export type Placeholder =
	| (Extract<AlterTableAction, { readonly kind: "addColumnPlaceholder" }> & {
			readonly table: ObjectName
	  })
	| (SetAside & { readonly kind: "placeholderRetype"; readonly table: ObjectName })

/** The placeholder of a fill's set-aside field `field` of `table`: the value its set-aside column `aside` takes. */
export const fillPlaceholder = (table: ObjectName, field: SetAside): Placeholder => ({
	kind: "placeholderRetype",
	table,
	...field
})

/** A drafted step the text marks: a loss, a confirmed group. */
type Marked = LossDecision | Confirm

/**
 * How a review decides one marked step: `taken`, a loss's statement written in (the data is lost) or a group
 * confirmed; or `left`, its marker kept, so the folder stays unresolved.
 */
type Decided = "taken" | "left"

/** What a review decides: each marked step on its own, and the SQL text it writes for each placeholder. */
export interface Decisions {
	readonly decide: (step: Marked) => Decided
	readonly value: (placeholder: Placeholder) => string
}

/** Every marked step taken: each loss written in, each group confirmed. */
export const takeEvery: Decisions["decide"] = () => "taken"

/** One file of the reviewed plan: the drafted file and its reviewed actions. */
interface ReviewedFile {
	readonly draft: DraftFile
	readonly actions: ReadonlyArray<Action>
}

/** The defect of a draft whose text the reviewer cannot follow: the text, meta.json and the plan disagree. */
class DraftTextDefect extends Data.TaggedError("DraftTextDefect")<{ readonly defect: string }> {}

/** The placeholders of an action, in the order its text holds them, each with its table: an alteration's placeholder
 * columns, and a fill's set-aside fields, each the value its set-aside column takes (deploy/diff/plan.ts SetAside). */
export const actionPlaceholders = (a: Action): ReadonlyArray<Placeholder> => {
	switch (a.kind) {
		case "alteration":
			return Arr.flatMap(a.actions, (sub): ReadonlyArray<Placeholder> =>
				sub.kind === "addColumnPlaceholder" ? [{ ...sub, table: a.table }] : []
			)
		case "fill":
			return Arr.map(a.fields, (f) => fillPlaceholder(a.table, f))
		case "statement":
		case "violation":
		case "reviewerRecheck":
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
		case "reviewerRecheck":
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
		case "reviewerRecheck":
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

/** The plan of a generated folder reviewed as `decide` decides each marked step, file by file: a loss left is no
 * statement, and a group, confirmed or left, keeps its statements in the text. */
/** A draft that changes the schema: the only kind with a folder to review (render/generate.ts ChangedDraft). */
type Drafted = ChangedDraft<DraftedFolder>

const reviewPlan = (g: Drafted, decide: Decisions["decide"]): ReadonlyArray<ReviewedFile> =>
	Arr.map(planFiles(g.plan), (draft) => ({
		draft,
		actions: Arr.flatMap(draft.drafts, (d): ReadonlyArray<Action> => {
			switch (d.kind) {
				case "loss":
					return decide(d) === "taken" ? draftActions(d) : []
				case "confirm":
				case "statement":
				case "alteration":
				case "fill":
				case "violation":
				case "reviewerRecheck":
				case "zones":
					return draftActions(d)
			}
		})
	}))

/** The reviewed plan of a folder, each marked step taken. */
export const plainPlan = (g: Drafted): ReadonlyArray<ReviewedFile> => reviewPlan(g, takeEvery)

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

/** The marked steps of a file's drafts, in draft order. */
const markedIn = (drafts: ReadonlyArray<Draft>): ReadonlyArray<Marked> =>
	Arr.filter(drafts, (d): d is Marked => d.kind === "loss" || d.kind === "confirm")

/**
 * One file's text with its marked steps met in order, each decided as `decide` decides it. A loss marker is the next
 * marked step's loss: its marker, its instruction, and its statement commented line by line to its terminated line,
 * which must stand before the file ends or an uncommented line. A confirm marker is the next marked step's group: taken,
 * the marker and its instruction go and the statements below stay; left, all of it stays.
 */
const decideLines = (
	file: string,
	lines: ReadonlyArray<string>,
	marked: ReadonlyArray<Marked>,
	decide: Decisions["decide"]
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
			if (!(pipe(at(end), Str.startsWith("-- ")) && pipe(at(end), Str.endsWith(";")))) {
				throw new DraftTextDefect({
					defect: `${file}: the loss marked at line ${i + 1} has no terminated statement line`
				})
			}
			switch (decide(loss)) {
				case "taken":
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
			switch (decide(group)) {
				case "taken":
					break
				case "left":
					decided.push(line, at(i + 1))
					break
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
export const review = (g: Drafted, decisions: Decisions): Reviewed => {
	const plan = reviewPlan(g, decisions.decide)
	const drafted = g.folder.files
	if (drafted.length !== plan.length) {
		throw new DraftTextDefect({
			defect: `the folder holds ${drafted.length} files, the plan ${plan.length}`
		})
	}
	const files = Arr.map(drafted, (f, n) => {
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
			decisions.decide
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

/** How a review fails to read back as the decision made: its meta.json unread, a loss left undecided, or a file still
 * holding a confirm or a placeholder (render/markers.ts findMarkers). */
type ReadBackFault =
	| { readonly kind: "unread"; readonly reason: string }
	| { readonly kind: "undecided"; readonly loss: LossDecided }
	| {
			readonly kind: "marked"
			readonly file: string
			readonly marker: ReturnType<typeof findMarkers>[number]
	  }

/**
 * The read-back oracle (CONTRIBUTING, the decision read back is the decision made): a folder reviewed with every
 * marked step taken and every placeholder given a value is read by `grizzle check` from its meta.json as written
 * (render/folder.ts readMeta) with no loss left undecided, and `grizzle migrate` finds no confirm or placeholder in
 * any of its files (findMarkers). Every fault found, none when it reads back.
 */
export const readsBack = (
	g: Drafted,
	files: ReadonlyArray<{ readonly name: string; readonly text: TextChunks }>
): ReadonlyArray<ReadBackFault> => {
	const meta = readMeta(g.folder.metaText)
	if (!meta.ok) {
		return [{ kind: "unread", reason: meta.error.message }]
	}
	if (meta.value.kind !== "drafted") {
		return [
			{ kind: "unread", reason: "a generated folder's meta.json reads as a custom migration's" }
		]
	}
	return [
		...Arr.flatMap(lossDecisions(meta.value.record, files), (loss): ReadonlyArray<ReadBackFault> =>
			loss.kind === "unresolved" ? [{ kind: "undecided", loss }] : []
		),
		...Arr.flatMap(files, (f) =>
			Arr.map(findMarkers(new ChunkView(f.text)), (marker): ReadBackFault => ({
				kind: "marked",
				file: f.name,
				marker
			}))
		)
	]
}

/**
 * How `file` stands against its folder's meta as `grizzle migrate` reads it (deploy/render/folder.ts recordedStanding),
 * its statements split from its text and its mode read off its first line as the runner's parse reads them
 * (adapter/migrate/input.ts parseTarget); a file the runner refuses as written is the case's defect.
 */
export const standingOfText = (
	meta: ReadMeta,
	file: { readonly name: string; readonly text: TextChunks }
): RecordedStanding => {
	const view = new ChunkView(file.text)
	const standing = recordedStanding(
		meta,
		file.name,
		splitStatements(view),
		isNoTransaction(view) ? "apart" : "transaction"
	)
	return standing.ok
		? standing.value
		: defect(`${file.name} stands as no file runs: ${standing.error.kind}`)
}

/**
 * Where a reviewer writes a draft's data steps: right after Structure's SET CONSTRAINTS ALL IMMEDIATE as the draft prints
 * it (deploy/diff/diff.ts checkedAtOnce), which holds for every data step after it.
 */
export const dataStepSlot = `${printStatement({ kind: "setConstraintsImmediate", constraints: "all" })};`

/**
 * The data-step slot as a statement of the file's own, a line of it alone: never the text of a statement a drafted
 * function's body holds, indented within it, as the re-check's checkpoint after a refill (physical/ddl/recheck.ts
 * recheckBlock): the number of such lines `text` holds.
 */
const slotsIn = (text: string): number =>
	Arr.filter(Str.split(text, "\n"), (l) => l === dataStepSlot).length

/** Whether a drafted file holds the data-step slot (dataStepSlot). */
export const holdsDataStepSlot = (file: { readonly text: TextChunks }): boolean =>
	slotsIn(joined(file.text)) > 0

/**
 * `folder` with `statements`, at least one, written at its data-step slot (dataStepSlot), in order, as a reviewer
 * writes them: the folder's one slot, a defect of the draft where it holds none or more than one, since a reviewer then has no one
 * place to write a step.
 */
export const writtenAtDataStepSlot = <
	D extends { readonly files: ReadonlyArray<{ readonly text: TextChunks }> }
>(
	folder: D,
	statements: Arr.NonEmptyReadonlyArray<string>
): Omit<D, "files"> & { readonly files: ReadonlyArray<D["files"][number]> } => {
	const texts = Arr.map(folder.files, (f) => joined(f.text))
	const slots = Arr.reduce(texts, 0, (n, text) => n + slotsIn(text))
	if (slots !== 1) {
		throw new DraftTextDefect({
			defect: `a data step written at the folder's data-step slot, of which it holds ${slots}`
		})
	}
	return {
		...folder,
		files: Arr.map(folder.files, (f, n): D["files"][number] => {
			const text = texts[n] ?? ""
			return slotsIn(text) > 0
				? {
						...f,
						text: chunked(
							Arr.join(
								Arr.map(Str.split(text, "\n"), (l) =>
									l === dataStepSlot ? Arr.join([dataStepSlot, ...statements], "\n") : l
								),
								"\n"
							)
						)
					}
				: f
		})
	}
}

/** A statement's text without its surrounding blanks and its closing semicolon, as a file's split gives it. */
export const unterminated = (statement: string): string => {
	const text = Str.trim(statement)
	return Str.endsWith(";")(text) ? Str.trim(Str.slice(0, -1)(text)) : text
}
