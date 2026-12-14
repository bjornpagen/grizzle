import { sameContent } from "#compiler/core/canonical.ts"
import { CompileError, ruleRefused } from "#compiler/core/errors.ts"
import { captureLoc } from "#compiler/core/loc.ts"
import type { QueryDesc, RelationDesc } from "#compiler/ir/desc.ts"
import type { VarRef } from "#compiler/ir/open.ts"
import type { ScalarEnv } from "#compiler/scalar/registry.ts"
import {
	isLevelOver,
	type Level,
	refuseCrossing,
	relationsOfLevel
} from "#compiler/schema/level.ts"

/**
 * Refuses a query written over `written` that a rule or query over `over` reads, `by` a match's or a negation's source
 * (rule.ts, `match`) or an attachment's child (attach.ts runAttach, `attachment`), where it is no level of `over`'s
 * schema: CrossInstallation where the two are of two installations (schema/level.ts refuseCrossing), ForeignLevel
 * otherwise.
 */
export const requireLevel = (
	written: Level,
	over: Level,
	label: string,
	by: "match" | "attachment"
): void => {
	if (isLevelOver(written, over)) {
		return
	}
	const at = captureLoc(label, [])
	refuseCrossing([over, written], at, by)
	throw CompileError.make({
		_tag: "ForeignLevel",
		at,
		written: written.desc.name,
		over: over.desc.name
	})
}

/**
 * Refuses a derived relation, the relation `name` of the definition `query`, that a rule over `over` matches or negates
 * where `over`'s schema declares no such relation: a live one is read through its definition, whose relations the
 * schema may hold though the derived relation stands at a level above it, so whether a rule may read it is decided by
 * its declaration alone, never by the storage the installation infers.
 */
export const requireDeclared = (
	name: string,
	query: QueryDesc,
	over: Level,
	label: string
): void => {
	const held = relationsOfLevel(over).get(name)
	if (held?.kind !== "derived" || held.query !== query) {
		throw ruleRefused(captureLoc(label, []), "the relation is not in this query's schema")
	}
}

/**
 * Refuses a relation, `desc`, that a rule over `over` matches or negates where `over` declares another relation under
 * its name: a relation is read by its name in its reader's schema, so a value that only shares the name, another
 * schema's or another installation's relation, would be read as the reader's own. A relation the schema holds under no
 * such name is the check's to refuse (analysis/schema.ts relation), with the same rule.
 */
export const requireRelation = (desc: RelationDesc, over: Level, label: string): void => {
	const held = relationsOfLevel(over).get(desc.name)
	if (held !== undefined && held !== desc && !sameContent(held, desc)) {
		throw ruleRefused(captureLoc(label, []), "the relation is not in this query's schema")
	}
}

/**
 * What a query knows about the schema it is written over: its level (schema/level.ts Level), the schema or role value
 * it is built over with that value's Description, which a rule that matches the query must be over a level above, and
 * the field environment that resolves a closed reference's roster by name.
 */
export interface SchemaInfo {
	readonly over: Level
	readonly env: ScalarEnv
}

/**
 * Hygiene for the query builder.
 *
 * A rule's variables, its interior stages and an attachment's parent variables are scoped, and the Description names
 * them only by spelling. While a rule is being built, the expressions of its clauses name each by a reference object
 * instead (ir/open.ts Open), which records the scope it belongs to:
 *
 * - a variable v minted records the build and the rule callback it was minted in, or that it was minted in an
 *   attachment child outside its rules, whose rules adopt it; the call to v that minted it, its scope, which carries
 *   the name v was given; and its field, origin and call site. The object is its identity, so each call to v mints
 *   fresh variables, however the calls are made;
 * - an interior stage records the rule callback that describes it, and its id "i<n>" in that rule, in creation order;
 * - a parent variable records its attachment child, and the parent's column it reads.
 *
 * Builders run synchronously, so each scope (a build, a rule callback, an attachment child) knows whether it is
 * running. `find` spells every reference of its rule (rule.ts finishRule): each variable by its scope's name and its
 * field, `<name>.<field>`, unique within the rule since a rule holds one scope of each name (two are
 * DuplicateIdentity), and listed in RuleDesc.vars with their origins in order of first use, so building one query
 * twice gives one Description; an interior stage by its id; a parent variable by its bare column, its attachment kept
 * among the rule's pending ones, which the attachment checks are its own when its child returns (attach.ts runAttach).
 * No reference reaches a Description.
 *
 * Spelling is where capture is refused. A variable of an enclosing rule callback still running that reaches an inner
 * rule (an interior stage, an imported query, an attachment child built inside the callback) would otherwise be read by
 * the inner rule as a variable of its own, silently decorrelating it; correlation goes through `Q.bind` or an
 * attachment's parent variables, never through capture, so such a use is refused. So is a variable both rules would
 * adopt, one minted in an attachment child outside its rules or in a rule that has finished, when one rule encloses the
 * other: each rule records the variables it uses, and a rule refuses one that an enclosing or nested rule also uses
 * (`sharedVariable`). Sibling rules may each adopt a variable minted outside them. A variable belongs to the build that
 * minted it, the run of the outermost callback the builder starts while none is running with every callback that runs
 * inside it: carried out of its build into another, it is refused, never adopted. v outside every rule callback is
 * refused (query.ts varsOver): no schema would type its variables. An interior stage is spelled only in the rule that
 * describes it, and a parent variable only in the top-level rules of its attachment's own child while that child runs:
 * one used outside it, or in an interior stage, an imported query or a nested attachment's child, is refused.
 *
 * The running build is this module's one piece of state: the dynamic scope a call to the free function `v`, and a
 * nested rule callback, read the innermost running rule from. It lives only for the dynamic extent of its outermost
 * callback: every frame is left, and the build ended, however a callback exits, so a throwing callback leaves nothing
 * behind, and nothing here is a cache.
 *
 * One invocation of a rule callback: a builder arm, a recursive arm, an interior stage.
 */
export interface RuleContext {
	/**
	 * The rule callbacks running when this one started, innermost first: the rule whose callback builds this rule, as an
	 * interior stage, an imported query, a recursive arm or an attachment child, then the rules enclosing it. Rules nested
	 * this way must not share a variable (see `sharedVariable`).
	 */
	readonly enclosing: ReadonlyArray<RuleContext>
	readonly schema: SchemaInfo
	readonly arm: RuleArm
	/** The variables this rule's finished clauses use. */
	readonly used: Set<VarRef>
	/** The variables the finished rules nested in this one use, at any depth. */
	readonly usedBelow: Set<VarRef>
	/** Whether this rule's callback is running now. */
	active: boolean
}

/** One attachment child being built: whether its callback is running now. */
export interface AttachScope {
	active: boolean
}

/** A callback running now: a rule callback or an attachment child. */
type Frame = { readonly rule: RuleContext } | { readonly attach: AttachScope }

/**
 * A build: the callbacks running now, innermost last, rule callbacks and attachment children interleaved as they nest;
 * and whether it is running, which it is from its outermost callback's start to its end.
 */
interface Build {
	readonly frames: Array<Frame>
	active: boolean
}

/**
 * The build running now, none between builds. A callback the builder runs while none is running starts a build, which
 * ends when that callback returns, however it exits.
 */
let running: Build | undefined

/** The callbacks running now, innermost last: none between builds. */
const runningFrames = (): ReadonlyArray<Frame> => (running === undefined ? [] : running.frames)

/** A build started now and ended, with its running, when `scope` is disposed. */
const startBuild = (scope: DisposableStack): Build => {
	const build: Build = { frames: [], active: true }
	running = build
	scope.defer(() => {
		build.active = false
		running = undefined
	})
	return build
}

/**
 * Runs `body` with `frame` as the innermost running callback, its scope active, in the running build or, between
 * builds, in a build it starts; the frame is left, its scope inactive and a build it started ended, however body exits.
 */
const withFrame = <A>(frame: Frame, body: () => A): A => {
	using scope = new DisposableStack()
	const build = running ?? startBuild(scope)
	const entered = "rule" in frame ? frame.rule : frame.attach
	build.frames.push(frame)
	entered.active = true
	scope.defer(() => {
		entered.active = false
		build.frames.pop()
	})
	return body()
}

/**
 * What a rule's callback is an arm of: a plain rule, or a recursive definition's arm, which may match its definition's
 * `self`, the definition known by its token.
 */
export type RuleArm =
	| { readonly kind: "plain" }
	| { readonly kind: "recursive"; readonly token: object }

/** A plain rule's arm: of no recursive definition. */
export const plainArm: RuleArm = { kind: "plain" }

export const newRuleContext = (schema: SchemaInfo, arm: RuleArm): RuleContext => {
	const parent = innermostRule(runningFrames())
	return {
		enclosing: parent === undefined ? [] : [parent, ...parent.enclosing],
		schema,
		arm,
		used: new Set(),
		usedBelow: new Set(),
		active: false
	}
}

/** Runs `body` with `ctx` as the innermost active rule callback; the frame is left however body exits. */
export const withRule = <A>(ctx: RuleContext, body: () => A): A => withFrame({ rule: ctx }, body)

export const newAttachScope = (): AttachScope => ({ active: false })

/** Runs `body` with `scope` as the innermost running callback; the frame is left however body exits. */
export const withAttach = <A>(scope: AttachScope, body: () => A): A =>
	withFrame({ attach: scope }, body)

/** The innermost running rule callback among `frames`, wherever it is: the schema a source's fields are typed under. */
const innermostRule = (frames: ReadonlyArray<Frame>): RuleContext | undefined => {
	for (let i = frames.length - 1; i >= 0; i--) {
		const frame = frames[i]
		if (frame !== undefined && "rule" in frame) {
			return frame.rule
		}
	}
	return undefined
}

/**
 * Where a call to v mints: the running build its variables belong to; the schema of the innermost running rule
 * callback, which types them; and their owner (ir/open.ts VarRef): the innermost running callback when it is a rule
 * callback, or "adopted" inside an attachment child but outside any of its rules, where a variable belongs to no rule
 * yet and the child's rules adopt it, not the rule whose Finished the child is attached to. None outside every rule
 * callback, where no schema would type them.
 */
interface MintSite {
	readonly build: Build
	readonly schema: SchemaInfo
	readonly owner: RuleContext | "adopted"
}

export const mintSite = (): MintSite | undefined => {
	if (running === undefined) {
		return undefined
	}
	const frames = running.frames
	const enclosing = innermostRule(frames)
	if (enclosing === undefined) {
		return undefined
	}
	const top = frames[frames.length - 1]
	return {
		build: running,
		schema: enclosing.schema,
		owner: top !== undefined && "rule" in top ? top.rule : "adopted"
	}
}

/**
 * A variable a finished rule uses is shared with a nested rule when a rule it encloses, or a rule enclosing it, uses
 * the same variable: one that neither minted (a variable minted in an attachment child outside its rules, or in a
 * rule that has since finished), or one the other rule minted. In the Description each rule would spell it as a variable of its own, two
 * unrelated variables, so the inner rule would be silently decorrelated. Sibling rules (two arms, two
 * interior stages of one rule) enclose neither each other and may each adopt one variable minted outside them.
 */
export const sharedVariable = (ctx: RuleContext, ref: VarRef): boolean => {
	if (ctx.usedBelow.has(ref)) {
		return true
	}
	for (const up of ctx.enclosing) {
		if (up.used.has(ref)) {
			return true
		}
	}
	return false
}

/** Records the variables a finished rule uses, against it and every rule enclosing it. */
export const recordVariables = (ctx: RuleContext, refs: Iterable<VarRef>): void => {
	for (const ref of refs) {
		ctx.used.add(ref)
		for (const up of ctx.enclosing) {
			up.usedBelow.add(ref)
		}
	}
}

/**
 * Checks the builder makes of what a JavaScript caller passes. Each narrows by the check it performs:
 * any function may be called with any arguments and returns some value; an array's elements and an object's string
 * keys are values of unknown type.
 */
type Callback = (...args: ReadonlyArray<unknown>) => unknown
export const isCallback = (value: unknown): value is Callback => typeof value === "function"

/**
 * The relation variables over a source come from, which their origin names in the Description: a relation's, a closed
 * or derived relation's; none for every other source.
 */
export type SourceOrigin =
	| { readonly kind: "relation"; readonly relation: string }
	| { readonly kind: "none" }

export const noOrigin: SourceOrigin = Object.freeze({ kind: "none" })

export const relationOrigin = (relation: string): SourceOrigin =>
	Object.freeze({ kind: "relation", relation })
