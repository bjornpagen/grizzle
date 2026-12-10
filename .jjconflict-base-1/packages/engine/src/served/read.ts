import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { type PlaceholderTypes, type Prepared, prepared } from "#compiler/core/prepared.ts"
import { type Delivered, type Heading, asHeadingColumn } from "#compiler/ir/rel.ts"
import type { DeclaredParamSlot, ProgramDelivery } from "#compiler/lower/conservative/types.ts"
import type { PartDivision, TaggedPart } from "#compiler/lower/parts.ts"
import type { FusedLayout } from "#compiler/runtime/lower/fused.ts"
import type { StatementRole } from "#compiler/runtime/lower/tree.ts"
import type { EmittedText } from "#compiler/sql/ast.ts"

/**
 * A compiled read as the runtime runs it: its statement with the text it sends, its parts in their tree, and its
 * delivered spine, data alone, which a served file carries and a read, a page and a write's read-back are rebuilt
 * from. Every projection here copies, member by member, exactly what the runtime reads of a compiled structure, its
 * AST, IR nodes and encoders left behind, and names each statement's text (core/prepared.ts); a compiled structure is
 * assignable to its served type over the spec it emitted (EmittedSpec), so the compile path serves it too.
 *
 * What the runtime reads of an attachment, the Attach node of the compiled program it holds no more: its name, the
 * child columns its correlation equates with the parent's, each with whether the delivered child carries it (servedAttach),
 * and the delivery the analysis judged.
 */
export interface ServedAttach {
	readonly name: string
	readonly correlation: ReadonlyArray<ServedCorrelation>
	readonly judged: Delivered
}

/**
 * A child column an attachment's correlation equates with the parent's, and whether the delivered child carries it: a
 * correlation column a head key of the child delivers is carried, one no head key delivers equals the parent's value and
 * is not part of the delivered child (`carried`). A compiled attachment's correlation holds the child columns alone, so
 * it is no served one: only servedAttach builds one, from the read's delivered spine.
 */
export interface ServedCorrelation {
	readonly child: string
	readonly carried: boolean
}

/** An attachment as the compiler holds it: its name, its correlation's child columns and the delivery it judged. */
export interface CompiledAttach {
	readonly name: string
	readonly correlation: ReadonlyArray<{ readonly child: string }>
	readonly judged: Delivered
}

/** An attachment fused into its parent's statement, as the runtime splits its column into children. */
export interface ServedFused<A = ServedAttach> {
	readonly name: string
	readonly layout: FusedLayout
	readonly attach: A
}

/**
 * What the runtime reads of a statement's spec: the text it sends with the name it is prepared under
 * (core/prepared.ts), and the heading of its output columns.
 */
export interface ServedSpec {
	readonly text: Prepared<EmittedText>
	readonly heading: Heading
}

/** A statement's spec as the compiler emits it: its text, not yet named, and its output heading. */
export interface EmittedSpec {
	readonly sql: EmittedText
	readonly types: PlaceholderTypes
	readonly heading: Heading
}

/**
 * A delivered relation of a program as the runtime reads its rows (shapes/index.ts DeliveredPart), the lowered
 * statement's AST and IR left behind: its role (an attachment's with its parent key), the heading of the relation it
 * delivers, its fused attachments, and the position of its rows among the runs of the program's answer.
 */
export interface ServedPart<A = ServedAttach> {
	readonly role: StatementRole
	readonly heading: Heading
	readonly fused: ReadonlyArray<ServedFused<A>>
	readonly answer: number
}

/**
 * The statement a program sends as the runtime runs it, with the spec emitted from it, a served one's by default: its
 * placeholders and its spec.
 */
export interface ServedSentStatement<Slot, Spec = ServedSpec> {
	readonly params: ReadonlyArray<Slot>
	readonly spec: Spec
}

/**
 * A statement of a program and the attachment statements stitched onto its rows, in emission order, each attachment of
 * kind A: a served one by default, a compiled one (CompiledAttach) where the compiler holds the tree.
 */
export interface ServedTree<S, A = ServedAttach> {
	readonly statement: S
	readonly attachments: ReadonlyArray<ServedAttached<S, A>>
}

/** An attachment statement under its parent's rows. */
export interface ServedAttached<S, A = ServedAttach> extends ServedTree<S, A> {
	readonly attach: A
}

/** A program's delivered statements, its main statement or one per heading group, in group order. */
export type ServedRoots<S, A = ServedAttach> = NonEmptyReadonlyArray<ServedTree<S, A>>

/**
 * A program as the runtime runs it: the one statement it sends, how its rows divide into parts, and each part's
 * delivered relation, in their tree; over the specs and attachments the compiler made (EmittedSpec, CompiledAttach), the
 * compiled program servedProgram serves.
 */
export interface ServedProgram<Slot, Spec = ServedSpec, A = ServedAttach> {
	readonly statement: ServedSentStatement<Slot, Spec>
	readonly parts: PartDivision
	readonly roots: ServedRoots<ServedPart<A>, A>
}

/**
 * A read's artifact as the runtime runs it: its program, every placeholder a declared parameter's, and how its parts'
 * rows are delivered; over the specs and attachments the compiler made, the compiled artifact servedSource serves.
 */
export interface ServedSource<Spec = ServedSpec, A = ServedAttach> extends ServedProgram<
	DeclaredParamSlot,
	Spec,
	A
> {
	readonly delivery: ProgramDelivery
}

/**
 * One read-back of a compiled ChangeSet as the runtime runs it: its name in the ChangeSet's reads, and its statements
 * as they reach the server (`carried`), each attachment's carried columns read off its query's delivered spine.
 */
export interface ServedReadBack {
	readonly name: string
	readonly carried: ServedCarried
}

/**
 * How a read-back's statement reaches the server (write/program/artifact.ts ReadBackCarried): `sent`, its own statement
 * behind the writes, its program a read's served source; or `riding`, a part of the write statement at artifact
 * position `statement`, whose rows behind the part's tag `tag` are its statement's rows (TaggedPart `part`), its
 * program its parts as their rows are read, with no text (ServedRiddenSource).
 */
export type ServedCarried =
	| { readonly kind: "sent"; readonly source: ServedSource }
	| {
			readonly kind: "riding"
			readonly source: ServedRiddenSource
			readonly statement: number
			readonly tag: number
			readonly part: TaggedPart
	  }

/**
 * A riding read-back's program as the runtime reads its rows: how its statement's rows divide into parts, its parts in
 * their tree, and how their rows are delivered. The statement it rides sends its statement, so it has no text,
 * placeholder or form of its own.
 */
export interface ServedRiddenSource<A = ServedAttach> {
	readonly delivery: ProgramDelivery
	readonly parts: PartDivision
	readonly roots: ServedRoots<ServedPart<A>, A>
}

/**
 * The delivered spine of a read, from its root: each delivered attachment by name, its child's head keys, and the
 * delivered attachments under it, which say which correlation columns a child carries: what a compiled program is
 * served on (servedSource), each attachment's carried columns read off it once, none read at run time.
 */
export interface ServedSpine {
	readonly under: ReadonlyMap<string, ServedSpineAttachment>
}

/** A delivered attachment of a spine: its child's head keys, and the delivered attachments under it. */
export interface ServedSpineAttachment extends ServedSpine {
	readonly heads: ReadonlySet<string>
}

/** The spine of a statement off the delivered spine: it delivers no attachment, so none of its children carries one. */
const offSpine: ServedSpine = { under: new Map() }

/**
 * Whether an attachment's delivered child carries the child column `column`: every child column but the correlation
 * columns it does not carry (ServedCorrelation `carried`).
 */
export const carried = (attach: ServedAttach, column: string): boolean =>
	!attach.correlation.some((c) => c.child === column && !c.carried)

/** A heading as the runtime reads it: each column's name and type (ir/rel.ts asHeadingColumn). */
export const servedHeading = (heading: Heading): Heading => heading.map(asHeadingColumn)

/**
 * An attachment as the runtime reads it, at `scope`, where its parent is on the read's delivered spine (none off it):
 * its name, the delivery it judged, and its correlation's child columns, each carried where a head key of the
 * attachment's delivered child delivers it.
 *
 * An attachment delivers its child query's head: the checker adds a correlation column to the child for each parent
 * variable the child reads, delivered under a head key when one delivers that variable and under a fresh name clear of
 * every head key otherwise (check/checker.ts attach). A correlation column no head key delivers equals the parent's
 * value and is not part of the delivered child.
 */
const servedAttach = (attach: CompiledAttach, scope: ServedSpine): ServedAttach => {
	const heads = scope.under.get(attach.name)?.heads
	return {
		name: attach.name,
		correlation: attach.correlation.map((c) => ({
			child: c.child,
			carried: heads?.has(c.child) === true
		})),
		judged: attach.judged
	}
}

const servedFused = (fused: ServedFused<CompiledAttach>, scope: ServedSpine): ServedFused => ({
	name: fused.name,
	layout: {
		columns: fused.layout.columns.map((c) => ({
			column: asHeadingColumn(c.column),
			source: c.source
		}))
	},
	attach: servedAttach(fused.attach, scope)
})

const servedRole = (role: StatementRole): StatementRole => {
	switch (role.kind) {
		case "main":
			return { kind: "main" }
		case "headingGroup":
			return { kind: "headingGroup", group: role.group }
		case "attachment":
			return {
				kind: "attachment",
				parentKey: role.parentKey.map((k) => ({ name: k.name, type: k.type, at: k.at }))
			}
	}
}

/**
 * A statement's spec as the runtime reads it: the text it sends, named here (core/prepared.ts), and its output heading.
 */
const servedSpec = (spec: EmittedSpec): ServedSpec => ({
	text: prepared({ text: spec.sql, types: spec.types }),
	heading: servedHeading(spec.heading)
})

/** A delivered relation as the runtime reads its rows (ServedPart), its statement at `scope` on the delivered spine. */
const servedPart = (part: ServedPart<CompiledAttach>, scope: ServedSpine): ServedPart => ({
	role: servedRole(part.role),
	heading: servedHeading(part.heading),
	fused: part.fused.map((f) => servedFused(f, scope)),
	answer: part.answer
})

/** A program's statement with its spec served. */
const servedStatement = <Slot>(
	statement: ServedSentStatement<Slot, EmittedSpec>
): ServedSentStatement<Slot> => ({ params: statement.params, spec: servedSpec(statement.spec) })

/** How a statement's rows divide into parts, as the runtime reads them. */
const servedDivision = (parts: PartDivision): PartDivision =>
	parts.kind === "one"
		? { kind: "one" }
		: { kind: "tagged", parts: mapNonEmpty(parts.parts, (p) => ({ kind: p.kind, width: p.width })) }

/** A program's parts in their tree, each as the runtime reads it, on the delivered spine `spine`. */
const servedParts = (
	roots: ServedRoots<ServedPart<CompiledAttach>, CompiledAttach>,
	spine: ServedSpine
): ServedRoots<ServedPart> => mapNonEmpty(roots, (tree) => servedTree(tree, spine))

/**
 * A program as the runtime runs it (ServedProgram), over the specs and attachments the compiler made, on its read's
 * delivered spine `spine` (served/spine.ts servedSpine).
 */
export const servedProgram = <Slot>(
	program: ServedProgram<Slot, EmittedSpec, CompiledAttach>,
	spine: ServedSpine
): ServedProgram<Slot> => ({
	statement: servedStatement(program.statement),
	parts: servedDivision(program.parts),
	roots: servedParts(program.roots, spine)
})

/**
 * A statement tree at `scope` on the delivered spine (offSpine off it), each statement and each attachment as the runtime
 * reads it, an attachment's tree at its own place under the scope.
 */
const servedTree = (
	tree: ServedTree<ServedPart<CompiledAttach>, CompiledAttach>,
	scope: ServedSpine
): ServedTree<ServedPart> => ({
	statement: servedPart(tree.statement, scope),
	attachments: tree.attachments.map((attached): ServedAttached<ServedPart> => ({
		...servedTree(attached, scope.under.get(attached.attach.name) ?? offSpine),
		attach: servedAttach(attached.attach, scope)
	}))
})

/**
 * A read's artifact as the runtime runs it (ServedSource): a template's `run`, or a read-back's, served on its query's
 * delivered spine `spine`.
 */
export const servedSource = (
	run: ServedSource<EmittedSpec, CompiledAttach>,
	spine: ServedSpine
): ServedSource => ({
	...servedProgram(run, spine),
	delivery: run.delivery
})

/** A riding read-back's program as the runtime reads its rows (ServedRiddenSource), on its query's delivered spine. */
export const servedRiddenSource = (
	run: ServedRiddenSource<CompiledAttach>,
	spine: ServedSpine
): ServedRiddenSource => ({
	delivery: run.delivery,
	parts: servedDivision(run.parts),
	roots: servedParts(run.roots, spine)
})
