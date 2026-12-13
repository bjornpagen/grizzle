import * as Result from "@bjornpagen/grizzle-text/base/result"
import { Array as Arr, Formatter, Option, Record as Rec } from "effect"
import { checkedReality, unservedReading } from "#compiler/analysis/schema.ts"
import {
	buildTheory,
	type EvidencedTheory,
	type Theory,
	theoryEvidence
} from "#compiler/analysis/theory/theory.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { nodeScopes, topoOrder } from "#compiler/ir/dag.ts"
import { literalDescShape } from "#compiler/ir/desc.ts"
import { classMembers, type KeyProof, keyWith } from "#compiler/ir/keys.ts"
import { keyFieldNames } from "#compiler/ir/law.ts"
import { type TheoryViolations, theoryViolations } from "#compiler/laws/model/violations.ts"

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Case } from "@bjornpagen/testing/property"
import type { Heading, KeySet, NodeOf, RelDag, RelKind, RelNode } from "#compiler/ir/rel.ts"
import * as S from "#compiler/ir/shape.ts"
import {
	checkerEvidence,
	type LogicalAnalysis,
	type LogicalEnv
} from "#compiler/logical/annotate.ts"
import { irLiteral } from "#compiler/scalar/compute/literal.ts"
import { succeeded } from "#test/support/assert.ts"
import type { SchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { Identities, type Interned } from "#test/support/kernel/identity.ts"
import { type KernelEnv, KeyKernel } from "#test/support/keys/kernel.ts"
import { canonicallySpelled } from "#test/support/oracle/gen/domain.ts"
import type { GenFacts, StoredRow } from "#test/support/oracle/gen/facts.ts"
import {
	type GenRelation,
	type GenSchema,
	rangeCoverage,
	relationNamed
} from "#test/support/oracle/gen/schema.ts"
import {
	noBindings,
	outerReadsOf,
	Reference,
	type ReferenceInput,
	unobserved
} from "#test/support/oracle/reference/evaluate.ts"
import { RecordingReference } from "#test/support/oracle/reference/evaluations.ts"
import { noFunctions } from "#test/support/oracle/reference/functions.ts"
import { equal, literalOf, type Row, valueIdentity } from "#test/support/oracle/reference/values.ts"
import { ownedInput } from "#test/support/policy.ts"
import type { HostFacts } from "#test/support/unit/analysis/theory/support.ts"

/** No containment into an open relation proved immediate: every one holds in lawful committed snapshots. */
export const noImmediate: ReadonlySet<LawId> = new Set()

/** A theory as the logical tests read it: its laws' evidence, and their violation queries, by which the reference
 * evaluator reads each law's meaning. */
export interface EvidencedTestTheory extends EvidencedTheory {
	readonly violations: TheoryViolations
}

/** The theory of a schema with its laws' evidence, a containment into an open relation immediate exactly when the test
 * names it among `immediate`, as law specialization would prove it, and its laws' violation queries. */
export const theoryUnder = (
	desc: SchemaDesc,
	immediate: ReadonlySet<LawId>
): EvidencedTestTheory => {
	const checked = succeeded(
		Result.flatMap(ownedInput(desc), (owned) => checkedReality(owned, unservedReading))
	)
	const t = succeeded(buildTheory(checked))
	return Object.freeze({
		...t,
		evidence: theoryEvidence(t.laws, immediate),
		violations: succeeded(theoryViolations(checked, t))
	})
}

/** The theory of a schema, or its first refusal. */
export const theoryResultOf = (desc: SchemaDesc): Result.Result<Theory, CompileError> =>
	Result.flatMap(
		Result.flatMap(ownedInput(desc), (owned) => checkedReality(owned, unservedReading)),
		buildTheory
	)

/** The schema as the reference evaluator reads it. */
const genSchemaOf = (t: Theory): GenSchema => ({
	name: t.name,
	relations: Arr.map(
		Arr.filter(Rec.values(t.relations), (r) => r.kind === "relation"),
		(r) => ({
			name: r.name,
			columns: Arr.map(r.heading, (c) => ({ name: c.name, type: c.type })),
			primaryKey: keyFieldNames(r.primary),
			keys: Arr.map(r.candidates, keyFieldNames),
			mutable: r.mutable
		})
	),
	closed: [],
	containments: []
})

/**
 * Host facts as typed rows in heading order, every stored relation present. Each host value is admitted as the
 * Description literal it is (ir/desc.ts literalDescShape), then typed at its column.
 */
const genFactsOf = (t: Theory, facts: HostFacts): GenFacts => {
	const out: Record<string, ReadonlyArray<StoredRow>> = {}
	for (const r of Rec.values(t.relations)) {
		if (r.kind !== "relation") {
			continue
		}
		out[r.name] = Arr.map(facts[r.name] ?? [], (fact) =>
			Arr.map(r.heading, (c) => {
				const literal = succeeded(
					S.decodeWith(literalDescShape, fact[c.name], `${r.name}.${c.name}`),
					`${r.name}.${c.name} holds a Description literal`
				)
				return canonicallySpelled(
					succeeded(irLiteral(literal, c.type), `${r.name}.${c.name} holds a literal of its type`)
				)
			})
		)
	}
	return out
}

/** The violating witnesses of every law over `facts`, by law id, as JSON-ish rows. */
const violations = (
	t: EvidencedTestTheory,
	facts: HostFacts
): ReadonlyMap<LawId, ReadonlyArray<ReadonlyArray<unknown>>> => {
	const ref = Reference.of(t.violations.dag, {
		schema: genSchemaOf(t),
		facts: genFactsOf(t, facts),
		params: {},
		functions: noFunctions,
		observer: unobserved
	})
	return new Map(
		Arr.map(t.laws, (law) => {
			const forbid = defined(t.violations.forbids.get(law.id), `${law.id}'s violation query`)
			assert.ok(forbid.kind === "Forbid", `${law.id} names a Forbid node`)
			const rows = ref.eval(forbid.violation, noBindings).rows
			return [
				law.id,
				Arr.map(rows, (row) =>
					Arr.map(row, (v) => (typeof v === "object" ? Formatter.format(v) : v))
				)
			]
		})
	)
}

/** The nonempty violations only. */
export const violated = (
	t: EvidencedTestTheory,
	facts: HostFacts
): ReadonlyMap<LawId, ReadonlyArray<ReadonlyArray<unknown>>> =>
	new Map(Arr.filter([...violations(t, facts)], ([, rows]) => rows.length > 0))

/**
 * The logical environment a theory gives a query.
 *
 * Shared helpers for the logical analysis tests: owning a fixture schema, building its theory, and evaluating violation
 * queries and query DAGs with the brute-force reference evaluator (test/support/oracle/reference).
 */
export const logicalEnv = (t: EvidencedTheory): LogicalEnv => ({
	...checkerEvidence,
	containments: t.evidence.containments
})

/** A row's identity on `key`'s columns, interned in `identities`, so rows equal on the key share it. */
const keyOf = (identities: Identities, heading: Heading, row: Row, key: KeySet): Interned =>
	identities.of(
		Arr.flatMap(key, (name) => {
			const i = Option.getOrThrowWith(
				Arr.findFirstIndex(heading, (h) => h.name === name),
				() => new Error("a column the case's own heading holds")
			)
			return valueIdentity(defined(row[i]), defined(heading[i]).type)
		})
	)

const columnAt = (heading: Heading, row: Row, name: string) => {
	const i = Option.getOrThrowWith(
		Arr.findFirstIndex(heading, (h) => h.name === name),
		() => new Error("a column the case's own heading holds")
	)
	return { value: defined(row[i]), type: defined(heading[i]).type }
}

/**
 * Whether the logical claims of one analyzed DAG hold on the facts, and why not when they fail. Every closed node but an
 * attachment's child is evaluated, and with it every correlated node beneath, once per outer tuple: on every relation a
 * node denoted, its claimed cardinality bounds its rows and no two rows agree on a claimed key; and the children each
 * parent row of an attachment receives respect the
 * child's claims relative to the parent and the delivered type. Every key the metadata claims is a proof the key kernel
 * (test/support/keys/kernel.ts) accepts under `env`, the environment the DAG was analyzed under. `note` receives the
 * features the evaluation reached.
 */
export type LogicalFeature =
	| "claimed at most one row"
	| "claimed one row"
	| `a correlated ${RelKind} evaluated per outer tuple`
	| "a filter over one row"
	| "an approximate search"
	| `delivered ${NodeOf<"Attach">["delivered"]}`

type Soundness = { readonly kind: "sound" } | { readonly kind: "unsound"; readonly why: string }

const unsound = (why: string): Soundness => ({ kind: "unsound", why })

/**
 * Every name the analysis gives a fixed column of a node of `dag`, the DAG it analyzed, names one of the node's values,
 * one per evaluation of it: a literal, a parameter, a column of another node the node reads from outside it (ir/dag.ts
 * nodeScopes, read apart from the analysis), or, for an attachment's child relative to its parent, a parent column the
 * attachment pairs with one of the child's. A column the node binds, a region's occurrence source's, holds one value per
 * row of the node, so it names none of the node's values; a parent region that binds the same source would read the
 * name as its own variable's.
 */
export const fixedNamesUnscoped = (dag: RelDag, kept: LogicalAnalysis["props"]): Soundness => {
	const scopes = nodeScopes()
	for (const node of topoOrder(dag)) {
		const props = defined(kept.get(node), "every node's properties, kept")
		const relative = props.relative
		for (const [column, names] of props.fixed) {
			for (const { name } of names) {
				if (
					name.kind === "outer" &&
					scopes.of(node).outer.get(name.node)?.has(name.column) !== true &&
					!(
						relative.kind === "attachment" &&
						relative.attach.parent.id === name.node &&
						Arr.some(relative.attach.correlation, (pair) => pair.parent === name.column)
					)
				) {
					return unsound(
						`${node.id} (${node.kind}) fixes ${column} to ${name.node}.${name.column}, a column it binds`
					)
				}
			}
		}
	}
	return { kind: "sound" }
}

/**
 * The keys a proof states one step from its columns: its columns, each of its members put in place of the column it
 * stands for, which is a key of the same class, and each alternative of a factor put in place of that factor's
 * columns. Every other key it states is such steps taken together, each sound when every step is, which the key
 * kernel checks of each.
 */
export const claimedVariants = (k: KeyProof): ReadonlyArray<KeySet> => {
	const swapped = (columns: KeySet) =>
		Arr.flatMap(classMembers(k), (m) =>
			columns.includes(m.of) ? [Arr.map(columns, (c) => (c === m.of ? m.column : c))] : []
		)
	const alternatives = Arr.flatMap(k.factors, (f) =>
		Arr.map(f.alternatives, (a) => keyWith(k, f, a))
	)
	return [k.key, ...swapped(k.key), ...alternatives, ...Arr.flatMap(alternatives, swapped)]
}

/** The place of `field` among a relation's columns. */
const fieldIndex = (relation: GenRelation, field: string): number =>
	Option.getOrThrowWith(
		Arr.findFirstIndex(relation.columns, (c) => c.name === field),
		() => new Error(`${relation.name} has no field ${field}`)
	)

/** A stored fact's value of `field`, with its type: what a containment compares. */
const factCell = (relation: GenRelation, row: StoredRow, field: string) => {
	const i = fieldIndex(relation, field)
	const column = defined(relation.columns[i])
	return { value: literalOf(defined(row[i]).literal, column.type), type: column.type }
}

/** A half-open range [lo, hi) of a stored fact. */
interface Range {
	readonly lo: bigint
	readonly hi: bigint
}

/** A stored fact's range of `field`, half-open: what a range coverage covers. */
const factRange = (relation: GenRelation, row: StoredRow, field: string): Range => {
	const literal = defined(row[fieldIndex(relation, field)]).literal
	if (literal.kind !== "range") {
		throw new Error(`${relation.name}.${field} holds a ${literal.kind}, no range`)
	}
	return { lo: literal.start, hi: literal.end }
}

/**
 * What a COMMIT makes of the facts a read sees: a state that keeps every declared law commits; one that breaks a
 * containment is a transaction's before the COMMIT that judges a law checked there, which refuses it. A delivery is
 * decoded only over committed facts (logical/attach.ts containmentOne), so no reader receives a "one" delivery in a
 * refused state, and a parent there with no child breaks no claim.
 */
type CommitOf = "commits" | "refusedAtCommit"

/** What a COMMIT makes of the facts, by every declared containment of their schema. */
export const commitOf = (input: ReferenceInput): CommitOf =>
	containmentsHold(input) ? "commits" : "refusedAtCommit"

/**
 * Whether the union of `ranges` covers `range`: swept by their starts, each reaching on from where the union so far
 * ends, the union reaches past the range's end before a gap opens.
 */
const covered = (range: Range, ranges: ReadonlyArray<Range>): boolean => {
	let reach = range.lo
	for (const s of Arr.sort(ranges, (a: Range, b: Range) =>
		a.lo < b.lo ? -1 : a.lo > b.lo ? 1 : 0
	)) {
		if (s.lo > reach) {
			break
		}
		reach = s.hi > reach ? s.hi : reach
	}
	return reach >= range.hi
}

/**
 * Whether the facts keep every declared containment of their schema, as PostgreSQL's foreign key judges it: a plain
 * containment's target fact agreeing field by field; a range coverage's (a PERIOD foreign key, rangeCoverage) target
 * facts agreeing at its scalar fields, the union of their ranges covering the source's range.
 */
const containmentsHold = (input: ReferenceInput): boolean =>
	Arr.every(input.schema.containments, (k) => {
		const from = relationNamed(input.schema, k.from.relation)
		const to = relationNamed(input.schema, k.to.relation)
		const period = rangeCoverage(input.schema, k)
		const scalars = period ? k.from.fields.length - 1 : k.from.fields.length
		return Arr.every(input.facts[k.from.relation] ?? [], (row) => {
			const targets = Arr.filter(input.facts[k.to.relation] ?? [], (target) =>
				Arr.every(k.from.fields.slice(0, scalars), (field, i) => {
					const source = factCell(from, row, field)
					return equal(
						source.value,
						factCell(to, target, defined(k.to.fields[i])).value,
						source.type
					)
				})
			)
			if (!period) {
				return targets.length > 0
			}
			return covered(
				factRange(from, row, defined(k.from.fields[scalars])),
				Arr.map(targets, (t) => factRange(to, t, defined(k.to.fields[scalars])))
			)
		})
	})

/**
 * Every closed node but an attachment's child, whose claims are relative to its parent; with them, every correlated
 * node beneath them, once per outer tuple.
 *
 * Every attachment, an array's included: the children each parent row receives respect the child's evidence,
 * recorded relative to the parent's variables, and the delivered type, a "one" parent with no child excepted where
 * `commit` says the COMMIT refuses the facts, as no delivery is decoded over them.
 */
export const logicalUnsound = (
	dag: RelDag,
	input: ReferenceInput,
	note: Case<LogicalFeature>["note"],
	env: KernelEnv,
	commit: CommitOf
): Soundness => {
	/** Every proof the analysis emits passes the key kernel, independent of the search that found it. */
	const kernel = new KeyKernel(dag, env)
	const nodes = topoOrder(dag)
	for (const node of nodes) {
		for (const { proof } of node.meta.logicalKeys) {
			const [fault] = kernel.check(proof, node)
			if (fault !== undefined) {
				return unsound(
					`${node.id} (${node.kind}) proves [${Arr.join(proof.key, ", ")}], which the kernel refuses: ${fault}`
				)
			}
		}
	}
	const ref = RecordingReference.recording(dag, input)
	const attachments = Arr.filter(nodes, (n): n is NodeOf<"Attach"> => n.kind === "Attach")
	const children = new Set<RelNode>(Arr.map(attachments, (a) => a.child))
	for (const node of nodes) {
		if (!children.has(node) && ref.closed(node)) {
			ref.eval(node, noBindings)
		}
	}
	for (const node of Arr.filter(nodes, (n) => ref.evaluations.of(n).length > 0)) {
		const card = node.meta.card
		if (card !== "many") {
			note("claimed at most one row")
		}
		if (card === "one") {
			note("claimed one row")
		}
		if (ref.evaluations.correlated(node)) {
			if (!Arr.isReadonlyArrayNonEmpty(outerReadsOf(node))) {
				return unsound(
					`${node.id} (${node.kind}) is labelled correlated, evaluated under more than one outer tuple, though it reads no column of one`
				)
			}
			note(`a correlated ${node.kind} evaluated per outer tuple`)
		}
		if (node.kind === "Filter" && node.input.meta.card === "one") {
			note("a filter over one row")
		}
		if (node.kind === "ApproximateNearest") {
			note("an approximate search")
		}
		const logicalKeys = Arr.flatMap(node.meta.logicalKeys, (claim) => claimedVariants(claim.proof))
		for (const { heading, rows } of ref.evaluations.of(node)) {
			if (card !== "many" && rows.length > 1) {
				return unsound(`${node.id} (${node.kind}) claims ${card} and has ${rows.length} rows`)
			}
			if (card === "one" && rows.length !== 1) {
				return unsound(`${node.id} (${node.kind}) claims one and has ${rows.length} rows`)
			}
			for (const key of logicalKeys) {
				const identities = new Identities()
				if (
					new Set(Arr.map(rows, (row) => keyOf(identities, heading, row, key))).size !== rows.length
				) {
					return unsound(`${node.id} (${node.kind}) claims the key [${Arr.join(key, ", ")}]`)
				}
			}
		}
	}
	const committable = commit === "commits"
	for (const a of attachments) {
		if (!ref.closed(a.parent) || !ref.closed(a.child)) {
			continue
		}
		const parent = ref.eval(a.parent, noBindings)
		const child = ref.eval(a.child, noBindings)
		const meta = a.child.meta
		const childKeys = Arr.flatMap(meta.logicalKeys, (claim) => claimedVariants(claim.proof))
		note(`delivered ${a.delivered}`)
		for (const prow of parent.rows) {
			const matched = Arr.filter(child.rows, (crow) =>
				Arr.every(a.correlation, (pair) => {
					const p = columnAt(parent.heading, prow, pair.parent)
					return equal(p.value, columnAt(child.heading, crow, pair.child).value, p.type)
				})
			)
			if (a.delivered !== "array" && matched.length > 1) {
				return unsound(
					`${a.id} (${a.name}) delivers ${a.delivered} and a parent has ${matched.length}`
				)
			}
			if (a.delivered === "one" && matched.length === 0 && committable) {
				return unsound(`${a.id} (${a.name}) delivers one and a parent has none`)
			}
			if (meta.card !== "many" && matched.length > 1) {
				return unsound(
					`${a.child.id}, the child of ${a.name}, claims ${meta.card} per parent and a parent has ${matched.length}`
				)
			}
			if (meta.card === "one" && matched.length !== 1 && (matched.length > 1 || committable)) {
				return unsound(
					`${a.child.id}, the child of ${a.name}, claims one per parent and a parent has ${matched.length}`
				)
			}
			for (const key of childKeys) {
				const identities = new Identities()
				if (
					new Set(Arr.map(matched, (row) => keyOf(identities, child.heading, row, key))).size !==
					matched.length
				) {
					return unsound(
						`${a.child.id}, the child of ${a.name}, claims the key [${Arr.join(key, ", ")}] per parent`
					)
				}
			}
		}
	}
	return { kind: "sound" }
}

/**
 * Whether the key kernel refuses every corruption of the proofs the analysis emits: a derivation missing its last step,
 * a proof stripped of its premises, and a proof held at another node, one whose heading lacks a column of its key. A
 * kernel that accepted everything would pass logicalUnsound; this is its other half. A proof the corruption leaves valid
 * (no step, no premise, no node lacking a key column) is passed over for that corruption.
 */
export const kernelRefusesCorruptions = (dag: RelDag, env: KernelEnv): Soundness => {
	const kernel = new KeyKernel(dag, env)
	const nodes = topoOrder(dag)
	for (const node of nodes) {
		for (const { proof } of node.meta.logicalKeys) {
			const basis = proof.basis
			if (basis.kind !== "rows") {
				continue
			}
			const steps = basis.implication.steps
			/** A node whose heading lacks a column of the key, where the proof cannot hold. */
			const other = Arr.findFirst(nodes, (n) =>
				Arr.some(proof.key, (k) => !Arr.some(n.heading, (c) => c.name === k))
			)
			const corrupted: ReadonlyArray<{
				readonly what: string
				readonly bad: KeyProof
				readonly held: RelNode
			}> = [
				...(steps.length > 0
					? [
							{
								what: "a derivation missing its last step",
								bad: {
									...proof,
									basis: {
										...basis,
										implication: { ...basis.implication, steps: steps.slice(0, -1) }
									}
								},
								held: node
							}
						]
					: []),
				...(proof.premises.length > 0
					? [
							{
								what: "a proof stripped of its premises",
								bad: { ...proof, premises: [] },
								held: node
							}
						]
					: []),
				...(Option.isSome(other)
					? [{ what: "a proof moved to another node", bad: proof, held: other.value }]
					: [])
			]
			for (const { what, bad, held } of corrupted) {
				if (kernel.check(bad, held).length === 0) {
					return unsound(
						`the kernel accepts ${what}: ${node.id} (${node.kind}) [${Arr.join(proof.key, ", ")}]`
					)
				}
			}
		}
	}
	return { kind: "sound" }
}
