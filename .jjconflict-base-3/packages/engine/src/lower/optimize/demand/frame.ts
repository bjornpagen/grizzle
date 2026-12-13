import { invariant } from "@bjornpagen/grizzle-text/base/invariant"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { DemandAnalysis } from "#compiler/analysis/demand/demand.ts"
import { type PropsUnder, propsUnder, unplaced } from "#compiler/analysis/physical/analyze.ts"
import type { PhysicalProps } from "#compiler/analysis/physical/props.ts"
import { catchRefusal } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId } from "#compiler/core/ids.ts"
import {
	type Certificate,
	type CertificateRule,
	localCertificate
} from "#compiler/ir/certificate.ts"
import { type FinishedCells, mapRooted } from "#compiler/ir/dag.ts"
import type { Pass, PassContext } from "#compiler/ir/pass.ts"
import type { LogicalQuery } from "#compiler/ir/products.ts"
import type { Cell, Heading, VarDecl } from "#compiler/ir/rel.ts"
import { type CellState, DagEditor } from "#compiler/lower/optimize/demand/editor.ts"
import { QuietCells } from "#compiler/lower/optimize/demand/quiet.ts"

/**
 * Demand analysis (analysis/demand) of one snapshot of the editor, read cell by cell: each cell is read as its node in
 * that snapshot, so a reading taken before a rewrite still reads the DAG it analyzed after it. Pruning reads it; a
 * rewrite asks only how a cell is read (CellState structure), which needs no demand.
 */
export interface CellDemand {
	readonly analysis: DemandAnalysis
	readonly demanded: (cell: Cell) => ReadonlySet<FieldName>
	readonly liveVars: (cell: Cell) => ReadonlySet<VarDecl>
}

/** The demand analysis of a snapshot, read cell by cell. */
export const cellDemand = (snapshot: FinishedCells, analysis: DemandAnalysis): CellDemand => ({
	analysis,
	demanded: (cell) => analysis.demanded(snapshot.node(cell)),
	liveVars: (cell) => analysis.liveVars(snapshot.node(cell))
})

/** The physical properties (analysis/physical) of one snapshot of the editor's cells, read cell by cell: each cell's
 * node's, computed when a decision first reads them and once for the pass (PropsUnder). */
export interface CellPhysical {
	readonly props: (cell: Cell) => PhysicalProps
}

/** What a rule sees while it decides and rewrites, at one state of the edited DAG. */
export interface RewriteCx {
	readonly editor: DagEditor
	readonly ctx: PassContext
	/** The editor's cells at that state (CellState), which the driver computed once for every reader of the state. */
	readonly cells: CellState
	/** Records a rewrite's certificate among the pass's (Framed `certificates`); a refused certificate fails the pass. */
	readonly certify: (input: Certificate) => void
}

/**
 * Records a rewrite's local certificate (ir/certificate.ts localCertificate): `rule` read `inputs`, the nodes it
 * replaced, and wrote `outputs`, keeping `heading`.
 */
export const certifyLocal = (
	cx: Pick<RewriteCx, "certify">,
	rule: CertificateRule,
	inputs: ReadonlyArray<NodeId>,
	heading: Heading,
	outputs: ReadonlyArray<NodeId>
): void => {
	cx.certify(
		localCertificate(
			rule,
			inputs,
			outputs,
			inputs,
			heading.map((c) => c.name)
		)
	)
}

/** What a decision reads of the DAG as its driver found it: the DAG finished, each cell's node in it. */
export interface FinishedAnalyses {
	readonly dag: FinishedCells
}

/** The finished DAG, and its physical analysis in the artifact's evidence context. */
export interface PhysicalAnalyses extends FinishedAnalyses {
	readonly physical: CellPhysical
}

/**
 * A rule's decision at a cell whose shape admits it, over the analyses of the current DAG it reads: the driver computes
 * them once per state of the DAG, for every decision that reads them, and hands them to it. It rewrites and returns
 * true, changes nothing and returns false, or asks for more (a decision over the physical analyses).
 */
export type Decision =
	| { readonly reads: "finished"; readonly decide: (analyses: FinishedAnalyses) => Verdict }
	| { readonly reads: "physical"; readonly decide: (analyses: PhysicalAnalyses) => Verdict }

/** What a rule answers: true where it rewrote, false where it changed nothing, or the decision the analyses settle. */
export type Verdict = boolean | Decision

/** A decision over the finished DAG. */
export const overFinished = (decide: (analyses: FinishedAnalyses) => Verdict): Decision => ({
	reads: "finished",
	decide
})

/** A decision over the physical analyses, the finished DAG with them. */
export const overPhysical = (decide: (analyses: PhysicalAnalyses) => Verdict): Decision => ({
	reads: "physical",
	decide
})

export interface Rule {
	readonly name: string
	/**
	 * At `cell`: false where it changes nothing, true where it rewrote, or the decision that settles it over the analyses
	 * it reads (Decision), where the cells alone admit a rewrite. It decides by nothing but what it reads at the cell
	 * (affectedBy), those analyses and the compilation's catalog.
	 */
	readonly at: (cell: Cell, cx: RewriteCx) => Verdict
}

/** A potential's value as the cells alone give it, or the value the finished DAG settles. */
export type Measure =
	| number
	| { readonly reads: "finished"; readonly of: (analyses: FinishedAnalyses) => number }

/** A potential's value over the finished DAG. */
export const measureOverFinished = (of: (analyses: FinishedAnalyses) => number): Measure => ({
	reads: "finished",
	of
})

/**
 * A pass's potential: a natural number of the DAG that every rewrite of the pass strictly lowers. It is polynomial in
 * the size of the DAG the pass starts from, so the pass takes at most its first value in steps, which is the pass's
 * whole bound: no step budget beside it. Where the cells alone give its value, it reads no analysis.
 */
export type Potential = (cx: RewriteCx) => Measure

interface RewritePassSpec {
	readonly name: string
	readonly rules: ReadonlyArray<Rule>
	/** The pass's potential, chosen once from the DAG the pass starts from. */
	readonly potential: (start: RewriteCx) => Potential
}

/**
 * A query between the passes of a run of them (sequence), and the editor the last of them left over its DAG as it found
 * it: a frame that changed nothing delivers the DAG it was given and hands its editor on with it, so the next frame over
 * that DAG reopens it (DagEditor reopened), where it built the editor's cells, their readers and reach, and the labels
 * they take again, every bit the DAG's alone (metis's suite generate at main 501bb32f: 28.4 s of its 876 s in DagEditor
 * constructions, most of them over a DAG the last frame delivered as it was given). None after a pass that changed the
 * DAG ("none"), whose next frame builds an editor over the DAG it delivered.
 */
export interface Framed {
	readonly query: LogicalQuery
	readonly held: DagEditor | "none"
	/** The certificates of every rewrite the run's passes made so far, in the order they made them. */
	readonly certificates: ReadonlyArray<Certificate>
}

/**
 * A pass in a run of passes that hand a held editor on (Framed): run alone, as any pass, or within a run (sequence),
 * reopening the editor the pass before left over its DAG where there is one.
 */
export interface FramePass extends Pass<LogicalQuery, LogicalQuery> {
	readonly framed: (input: Framed, ctx: PassContext) => Result.Result<Framed, CompileError>
}

/** A frame pass of `framed`, its run alone a run that holds no editor before it and hands none on. */
export const framePass = (
	name: string,
	framed: (input: Framed, ctx: PassContext) => Result.Result<Framed, CompileError>
): FramePass => ({
	name,
	framed,
	run: (query, ctx) =>
		Result.map(framed({ query, held: "none", certificates: [] }, ctx), (out) => ({
			value: out.query,
			certificates: out.certificates
		}))
})

/**
 * A pass that edits no DAG through a frame's editor, in a run of frames: what it delivers, the editor held over its
 * input's DAG handed on where it delivers that very DAG, which no edit of this pass touched.
 */
export const unframed = (pass: Pass<LogicalQuery, LogicalQuery>): FramePass =>
	framePass(pass.name, (input, ctx) =>
		Result.map(pass.run(input.query, ctx), (out) => ({
			query: out.value,
			held: out.value.dag === input.query.dag ? input.held : "none",
			certificates: [...input.certificates, ...out.certificates]
		}))
	)

/**
 * Passes run in order over one context, the first failure ending the run, each frame reopening the editor the pass
 * before it left over the DAG it delivered (Framed).
 */
export const sequence = (name: string, passes: ReadonlyArray<FramePass>): FramePass =>
	framePass(name, (input, ctx) => {
		let current: Result.Result<Framed, CompileError> = Result.ok(input)
		for (const pass of passes) {
			current = Result.flatMap(current, (framed) => pass.framed(framed, ctx))
		}
		return current
	})

/** The editor a frame edits its input's DAG through: the one the pass before held over it, reopened, else one made now. */
const editorOf = (input: Framed): DagEditor =>
	input.held === "none" ? new DagEditor(input.query.dag) : input.held.reopened()

/**
 * The frame's end: the edited DAG finished. A frame that changed nothing delivers the DAG it started from, which is
 * what finishing it would build again: every node of a DAG is final when it is built, and hands its editor on with it.
 */
const settle = (
	input: Framed,
	editor: DagEditor,
	certified: ReadonlyArray<Certificate>
): Framed => {
	const certificates = [...input.certificates, ...certified]
	return editor.version === 0
		? { query: input.query, held: editor, certificates }
		: { query: finishedQuery(input.query, editor), held: "none", certificates }
}

/** The query a frame that changed its DAG delivers: its editor's cells finished, its root mapped there (mapRooted). */
const finishedQuery = (query: LogicalQuery, editor: DagEditor): LogicalQuery => ({
	...query,
	dag: mapRooted(query.dag, editor.finished().root)
})

/** Each compile's physical properties under no placement (compileProps), made once for as long as its context lives. */
const propsOfCompile = new WeakMap<PassContext, PropsUnder>()

/**
 * The physical properties a compile's passes read its DAGs' physical analyses through, in its pass context's evidence
 * context, under its catalog, under no placement: one for every state of every DAG its passes edit, so a node an edit
 * or a pass kept is computed once for the compile, and its deduplication placement carries them into its first
 * analysis wherever the placement's realization is theirs (lower/optimize/dedup/pass.ts).
 */
export const compileProps = (ctx: PassContext): PropsUnder =>
	propsOfCompile.getOrInsertComputed(ctx, () =>
		propsUnder({
			context: ctx.evidenceContext,
			catalog: ctx.catalog,
			realization: unplaced,
			roots: "result"
		})
	)

/**
 * The DAG the editor holds now, finished: what the driver hands a decision, and what a rule that rewrites and then
 * decides again over its own edit computes for itself.
 */
export const finishedAnalyses = (editor: DagEditor): FinishedAnalyses => ({
	dag: editor.finished()
})

/**
 * The finished DAG `finished`, each cell's physical properties read off the compile's properties `props` at the cell's node
 * there, when a decision first reads them: a decision reads the properties of the cells it weighs and of nothing else,
 * where each state computed the analysis of its whole DAG (analysis/physical analysisOver: every node's edges classified
 * and every observed input's properties computed, its observed nodes and its obligations), the spine above every edit
 * among them, which no decision read (qti's write compile at hub 7a0902e41: 64.5 s of 961 s of its readback lowering).
 */
const physicalAnalyses = (finished: FinishedAnalyses, props: PropsUnder): PhysicalAnalyses => ({
	...finished,
	physical: { props: (cell) => props.of(finished.dag.node(cell)) }
})

/**
 * The analyses of one state of the edited DAG its driver has computed, each once: none yet, the demand analyses, or the
 * physical ones too. An edit makes them another state's, so the driver starts each state from none.
 */
type Computed =
	| { readonly kind: "none" }
	| { readonly kind: "finished"; readonly analyses: FinishedAnalyses }
	| { readonly kind: "physical"; readonly analyses: PhysicalAnalyses }

const noneComputed: Computed = { kind: "none" }

/** The editor's DAG finished, `computed`'s or finished now, and what is computed then. */
const withFinished = (
	editor: DagEditor,
	computed: Computed
): { readonly analyses: FinishedAnalyses; readonly computed: Computed } => {
	if (computed.kind !== "none") {
		return { analyses: computed.analyses, computed }
	}
	const analyses = finishedAnalyses(editor)
	return { analyses, computed: { kind: "finished", analyses } }
}

/** The physical analyses of the editor's DAG, `computed`'s or computed now, and what is computed then. */
const withPhysical = (
	editor: DagEditor,
	props: PropsUnder,
	computed: Computed
): { readonly analyses: PhysicalAnalyses; readonly computed: Computed } => {
	if (computed.kind === "physical") {
		return { analyses: computed.analyses, computed }
	}
	const analyses = physicalAnalyses(withFinished(editor, computed).analyses, props)
	return { analyses, computed: { kind: "physical", analyses } }
}

/**
 * The rewrite cx over one editor's cells `cells`, under the compilation's catalog, each certificate it is given made
 * and kept among the pass's own, `certified`, which the pass delivers in its frame (settle).
 */
const rewriteCx = (
	editor: DagEditor,
	ctx: PassContext,
	cells: CellState,
	certified: Array<Certificate>
): RewriteCx => ({
	editor,
	ctx,
	cells,
	certify: (cert) => {
		certified.push(cert)
	}
})

/**
 * The rewrite cx at the next state of a pass's cells (DagEditor drivenState), its quiet cells told what the edits since
 * the last state moved (QuietCells taken).
 */
const drivenCx = (
	editor: DagEditor,
	ctx: PassContext,
	quiet: QuietCells,
	certified: Array<Certificate>
): RewriteCx => {
	const { cells, moved } = editor.drivenState()
	quiet.taken(cells, moved, editor.drainMoves())
	return rewriteCx(editor, ctx, cells, certified)
}

/** A potential's value over the editor's DAG, with the analyses computed for it. */
const measured = (
	potential: Potential,
	cx: RewriteCx
): { readonly value: number; readonly computed: Computed } => {
	const measure = potential(cx)
	if (typeof measure === "number") {
		return { value: measure, computed: noneComputed }
	}
	const known = withFinished(cx.editor, noneComputed)
	return { value: measure.of(known.analyses), computed: known.computed }
}

/**
 * The pass over a checked query: rules applied to a fixed point, each step strictly lowering the pass's potential.
 *
 * The driver every relational rewrite pass runs under.
 *
 * A rewrite pass is a set of rules, each recognizing one pattern at one node and replacing it by an equivalent form
 * through the editor. The driver applies the first rule that matches at the first node, inputs first, where one does,
 * and stops when no rule matches anywhere. Its termination is the pass's potential (Potential): a natural number of
 * the DAG, polynomial in the size of the DAG the pass starts from, that every applied rewrite strictly lowers, so a
 * pass takes at most its first value in steps and needs no step budget. A step that does not lower it is a defect of
 * the rule, grizzle's and never the query's, so it breaks an internal invariant (core/invariant.ts).
 *
 * A rule reads how each cell is read, its references and whether a scope expression reads it, off the state's cells
 * (CellState structure), which the editor keeps with their order as the edits move them (editor.ts Reach, order.ts
 * KeptOrder): whether a rewrite may change a cell's set is what it asks, and no demand of the DAG's columns answers
 * that, so no state's demand is computed. A rule whose shape matches at a cell may answer a decision over the finished
 * DAG or its physical analysis (Decision). The driver computes each of a state of the DAG once, the first time a
 * decision or the potential reads it, and hands it to every later one until an edit, so an analysis no decision reads
 * is never computed. A state's scan judges again only the cells an edit could have changed the verdict of (quiet.ts
 * QuietCells), in order, so a firing costs what its edits reach, never the DAG.
 *
 * Every applied rewrite records a certificate: its rule, the nodes it read and wrote, the premises
 * its proof used, the evidence context it requires, the heading it preserves, and through its constraint premises the
 * installed constraints it rests on. Rewrites run only in the optimized lowering, the one that
 * runs passes; the conservative one uses no certificate.
 *
 * The feedback region of a recursion is the recursive lowering's.
 */
export const rewritePass = (spec: RewritePassSpec): FramePass =>
	framePass(spec.name, (input, ctx) =>
		catchRefusal(() => {
			const editor = editorOf(input)
			const props = compileProps(ctx)
			const quiet = new QuietCells(editor)
			const certified: Array<Certificate> = []
			let cx = drivenCx(editor, ctx, quiet, certified)
			const potential = spec.potential(cx)
			let start = measured(potential, cx)
			for (
				let fired = fireNext(spec.rules, cx, props, start.computed, quiet);
				fired !== undefined;
				fired = fireNext(spec.rules, cx, props, start.computed, quiet)
			) {
				cx = drivenCx(editor, ctx, quiet, certified)
				const after = measured(potential, cx)
				invariant(
					Number.isInteger(after.value) && after.value >= 0 && after.value < start.value,
					`the ${spec.name} rewrite ${fired.rule.name} at node ${fired.cell.id} strictly lowers its pass's potential, a natural; ${start.value} became ${after.value}`
				)
				start = after
			}
			return settle(input, editor, certified)
		})
	)

/** A rule that fired, and the cell it fired at. */
interface Fired {
	readonly cell: Cell
	readonly rule: Rule
}

/**
 * Applies the first rule that fires at the first cell in topological order where one does, over the analyses of the
 * current DAG `computed` holds and those its decisions read, each computed once, the physical ones through the compile's
 * properties `props` (rewritePass). No rule is applied at a cell that reads a recursion's feedback. The cells are judged
 * in order from the first one the pass's quiet cells (QuietCells) hold to judge, a quiet cell passed over: every rule
 * would settle false there again, drawing nothing, so the first rule that fires at the first cell is the one a scan of
 * every cell finds, and every identifier is drawn as that scan draws it.
 */
const fireNext = (
	rules: ReadonlyArray<Rule>,
	cx: RewriteCx,
	props: PropsUnder,
	computed: Computed,
	quiet: QuietCells
): Fired | undefined => {
	const editor = cx.editor
	let known = computed
	const settled = (verdict: Verdict): boolean => {
		for (let at = verdict; ;) {
			if (typeof at === "boolean") {
				return at
			}
			switch (at.reads) {
				case "finished": {
					const read = withFinished(editor, known)
					known = read.computed
					at = at.decide(read.analyses)
					break
				}
				case "physical": {
					const read = withPhysical(editor, props, known)
					known = read.computed
					at = at.decide(read.analyses)
					break
				}
			}
		}
	}
	for (
		let cell = quiet.next(cx.cells.feedback);
		cell !== undefined;
		cell = quiet.next(cx.cells.feedback)
	) {
		const hearing = quiet.hear(cell)
		let asked = false
		for (const rule of rules) {
			const verdict = rule.at(cell, cx)
			asked ||= typeof verdict !== "boolean"
			if (settled(verdict)) {
				quiet.ended()
				return { cell, rule }
			}
		}
		quiet.settledFalse(hearing, asked)
	}
	quiet.ended()
	return undefined
}

/**
 * One traversal of `input`'s DAG through the editor its frame holds (Framed): `step` edits the DAG once, and what it
 * finds beside its edits, `A`, is delivered with the frame it leaves.
 */
export const traversed = <A>(
	input: Framed,
	ctx: PassContext,
	step: (cx: RewriteCx) => A
): Result.Result<{ readonly framed: Framed; readonly found: A }, CompileError> =>
	catchRefusal(() => {
		const editor = editorOf(input)
		const certified: Array<Certificate> = []
		const found = step(rewriteCx(editor, ctx, editor.cellState(), certified))
		return { framed: settle(input, editor, certified), found }
	})

/** A pass of one traversal: `step` edits the DAG once, so the pass terminates with it. */
export const traversalPass = (spec: {
	readonly name: string
	readonly step: (cx: RewriteCx) => void
}): FramePass =>
	framePass(spec.name, (input, ctx) =>
		Result.map(traversed(input, ctx, spec.step), (out) => out.framed)
	)
