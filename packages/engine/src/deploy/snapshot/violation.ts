import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { unwrap } from "#compiler/core/canonical.ts"
import type { LawId } from "#compiler/core/ids.ts"
import {
	type DagDigest,
	type MeaningIdentity,
	meaningIdentityWithin,
	rooted,
	StatedFacts,
	topoOrder
} from "#compiler/ir/dag.ts"
import { servedDag } from "#compiler/ir/derived.ts"
import type { OutsideNames } from "#compiler/ir/meaning-form.ts"
import { makePassContext } from "#compiler/ir/pass.ts"
import type { RelNode } from "#compiler/ir/rel.ts"
import { evidenceCatalog, noViewEvidence } from "#compiler/laws/model/catalog.ts"
import { type TheoryViolations, theoryViolations } from "#compiler/laws/model/violations.ts"
import { lowerConservative } from "#compiler/lower/conservative/index.ts"
import { type ConservativeInput, conservativeInput } from "#compiler/lower/conservative/types.ts"
import { lastPrune } from "#compiler/lower/optimize/prune/index.ts"
import type { EveryRowCheck } from "#compiler/physical/ddl/rules.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import type { InstallPlan } from "#compiler/physical/install/plan.ts"
import { nameKey, type Select, type StoredColumnKey, storedColumnKey } from "#compiler/sql/ast.ts"

/** What a law's violation query is read and lowered over: an installation's checked schema, law model and names, or a
 * role's artifacts', which hold the same. */
export type LawReading = Pick<InstallPlan, "checked" | "laws" | "names">

/**
 * The violation query of one law, its Forbid node `violation`, as it reads its relations: its own DAG pruned by the last
 * prune, which narrows the sources too, beside the DAG (lower/optimize/prune lastPrune), so it reads of each stored
 * relation the columns it binds and the relation's primary key, and a column it does not read, dropped or renamed,
 * leaves its reads, and so its check's identity, as they were. Each law's is pruned alone: one law's reads never widen
 * another's.
 */
const readsOf = (installation: LawReading, violation: RelNode): ConservativeInput => {
	const pruned = unwrap(
		lastPrune(
			{ query: { dag: rooted([violation]), params: [] }, held: "none", certificates: [] },
			makePassContext({
				evidenceContext: "transaction",
				catalog: evidenceCatalog({ laws: installation.laws, views: noViewEvidence })
			})
		)
	)
	return { ...conservativeInput(pruned.query), narrowing: pruned.narrowing }
}

/**
 * The full violation query of `law`, its violation DAG as it reads its relations (`reads`), lowered by the oracle
 * baseline over every row: one parameterless statement whose rows are the law's violations. A violation probe reads
 * stored values, which already satisfy their refinements, so a text refinement no stored column carries, such as a
 * domain's base pattern, is typed as text (`ConservativeSubject`).
 */
const violationQuery = (installation: LawReading, law: LawId, reads: ConservativeInput): Select => {
	const lowered = unwrap(
		lowerConservative(reads, {
			names: installation.names,
			params: [],
			subject: { kind: "violationProbe" }
		})
	)
	const [root, ...rest] = lowered.roots
	const main = root.statement
	if (
		rest.length > 0 ||
		root.attachments.length > 0 ||
		main.role.kind !== "main" ||
		main.params.length > 0
	) {
		defect(`the violation query of the law ${law} lowers to one parameterless statement`)
	}
	return main.ast
}

/**
 * A law that reads closed relations only, as the migration that installs them discharges it: once, by its violation
 * query over the rows the migration states, which must return nothing, and never again, since no write changes a
 * closed relation. `digest` is the check's identity, the law's own: the digest of what its violation DAG asks of the
 * rows it reads, every derived relation read through its definition (meaningOf, ir/dag.ts meaningIdentityWithin), the
 * closed rows it reads and the definitions of the derived relations it reads among them, never its SQL nor its own columns' names, so a change of the law, of the rows
 * it reads or of a definition it reads is a new check, and a change of how it lowers, rewrites or analyzes, or of the
 * names its builder gives its columns, is none. `digestUnder` is that digest as another installation names what the
 * check reads (ir/dag.ts MeaningIdentity under): the digest the previous snapshot recorded of this very check, where a
 * declaration only renamed a relation or a field it reads (deploy/diff/declared.ts restatedLaws).
 */
export interface MigrationCheck {
	readonly law: LawId
	readonly query: Select
	readonly digest: DagDigest
	readonly digestUnder: (names: OutsideNames) => DagDigest
	/** The stored columns its violation query reads, as installed (storedColumnsRead): the rows its proof was of. */
	readonly reads: ReadonlySet<StoredColumnKey>
}

/**
 * The stored columns a law's violation DAG `meaning` reads, each as `installation` installs it: of each stored relation
 * a Base of it reads, the columns of its heading as its statement reads it, which the last prune narrowed to those the
 * law binds and the relation's primary key (readsOf). `meaning` reads every derived relation by its definition, at any
 * depth (meaningOf), and a closed relation by its facts, so these are every stored value the law's verdict depends on,
 * a stored derived relation's base columns among them; a Base of a derived relation left in it is a defect. A world's
 * Base reads the session's claims, no stored value.
 */
const storedColumnsRead = (
	installation: Installation,
	meaning: ConservativeInput
): ReadonlySet<StoredColumnKey> => {
	/** The stored columns a node of the meaning reads itself: a Base's, by what it reads. */
	const columnsOf = (node: RelNode): ReadonlyArray<StoredColumnKey> => {
		if (node.kind !== "Base") {
			return []
		}
		switch (node.relationKind) {
			case "world":
				return []
			case "derived":
				return defect(
					`the meaning of a law reads the derived relation ${node.relation} by its definition`
				)
			case "relation": {
				const table = nameKey(installation.names.relation(node.relation))
				return meaning.narrowing
					.heading(node)
					.map((column) =>
						storedColumnKey(table, installation.names.column(node.relation, column.name))
					)
			}
		}
	}
	return new Set(topoOrder(meaning.dag).flatMap(columnsOf))
}

/** The violation DAG of `law` (Forbid), as the theory's violation queries read its relations: each stored relation's
 * table serving the read. */
const violationOf = (violations: TheoryViolations, law: LawId): RelNode => {
	const violation = violations.forbids.get(law)
	if (violation === undefined) {
		defect(`the violation queries hold the law ${law} of the theory`)
	}
	return violation
}

/**
 * What the law's violation `violation` asks of stored rows: its DAG with every derived relation it reads, at any depth,
 * a stored one's among them, read through its definition (analysis/schema.ts CheckedSchema expanded, ir/derived.ts
 * servedDag), as it reads its relations (`readsOf`). So a law over a stored derived relation reads the columns its
 * definition reads, and its identity digests the definition: a migration that rewrites a column below it, or changes
 * the definition, checks the law again (deploy/diff/diff.ts heldBefore), as it creates the stored relation's table
 * again, which no judge trigger sees.
 */
const meaningOf = (installation: LawReading, violation: RelNode): ConservativeInput =>
	readsOf(
		installation,
		servedDag(rooted([violation]), installation.checked.expanded()).of(violation)
	)

/** The stored columns a law's meaning reads (storedColumnsRead) and the identity of what it asks. */
const readsAndIdentity = (
	installation: Installation,
	stated: StatedFacts,
	violation: RelNode
): {
	readonly columns: ReadonlySet<StoredColumnKey>
	readonly identity: MeaningIdentity
} => {
	const meaning = meaningOf(installation, violation)
	const identity = unwrap(
		meaningIdentityWithin(meaning.dag, meaning.narrowing, [meaning.root], "law-check", stated)
	)
	return { columns: storedColumnsRead(installation, meaning), identity }
}

/** The check of a law over closed relations alone: its violation DAG as it reads them, lowered, and its identity. */
const checkOf = (
	installation: Installation,
	violations: TheoryViolations,
	stated: StatedFacts,
	law: LawId
): MigrationCheck => {
	const violation = violationOf(violations, law)
	const { columns, identity } = readsAndIdentity(installation, stated, violation)
	return {
		law,
		query: violationQuery(installation, law, readsOf(installation, violation)),
		digest: identity.digest,
		digestUnder: identity.under,
		reads: columns
	}
}

/**
 * The check of a law the rule judge holds (laws/model/model.ts RuleTrigger), with what a previous installation that
 * held the law by native objects proves of its rows (`meaning`): `stated`, for a containment the law model discharges
 * to the rule judge (laws/model/plan.ts ContainmentDischarge), whose statement, two sides of stored relations, is the
 * law whole, so the natives that held it at every write held this very law; `defined`, for a rule over a query, whose
 * identity names its sides and not the definitions they read, so the natives that held it held the definitions of then.
 */
export interface RuleCheck {
	readonly law: LawId
	/**
	 * The judge's statements over the transaction that writes every row (Installation ruleChecks), rows that may repeat,
	 * and what they start from: compiled where the migration first reads them, never where it runs no check.
	 */
	readonly check: EveryRowCheck
	/** Its identity, and that identity as another installation names what it reads (MigrationCheck). */
	readonly digest: DagDigest
	readonly digestUnder: (names: OutsideNames) => DagDigest
	/** The stored columns its violation query reads, as installed (MigrationCheck `reads`): the rows its proof was of. */
	readonly reads: ReadonlySet<StoredColumnKey>
	readonly meaning: "stated" | "defined"
}

/** An installation's checks (lawChecks): its migration-discharged laws' and the rule judge's laws'. */
export interface LawChecks {
	readonly migrations: ReadonlyArray<MigrationCheck>
	readonly rules: ReadonlyArray<RuleCheck>
}

/** The violation queries of an installation's theory, written for its checks (laws/model/violations.ts). */
const violationsOf = (installation: LawReading): TheoryViolations =>
	unwrap(theoryViolations(installation.laws.checked, installation.laws.theory))

/**
 * An installation's checks, from its theory's violation queries, written once for them (laws/model/violations.ts):
 * `migrations`, the laws that read closed relations alone, in the law model's order of its migration-discharged laws,
 * each its violation query lowered; `rules`, each rule over a query in law order, its check over every row
 * (Installation ruleChecks): the judge's own statements over the transaction that writes every row
 * (physical/ddl/rules.ts addRules), which the migration that adds the rule, or changes it or a definition it reads,
 * runs once its rows are written, before its triggers hold it at every COMMIT after (laws/model/model.ts
 * RuleTrigger). `digest` is the law's identity (MigrationCheck), its violation query's meaning, so a change of the law,
 * of the rows it reads or of a definition a rule reads is a new check, and a change of how the check reads, or a rename
 * of what it reads (`digestUnder`), is none.
 */
export const lawChecks = (installation: Installation): LawChecks => {
	const violations = violationsOf(installation)
	/** The closed facts every law's identity reads, each read once for all of them (ir/dag.ts StatedFacts). */
	const stated = new StatedFacts(installation.checked.closed)
	return {
		migrations: installation.laws.migrationLaws.map((law) =>
			checkOf(installation, violations, stated, law)
		),
		rules: installation.laws.rules.map((r): RuleCheck => {
			const { columns, identity } = readsAndIdentity(
				installation,
				stated,
				violationOf(violations, r.law.id)
			)
			return {
				law: r.law.id,
				check: defined(
					installation.ruleChecks.get(r.law.id),
					`the installation's check over every row of the rule ${r.law.id}`
				),
				digest: identity.digest,
				digestUnder: identity.under,
				reads: columns,
				meaning: r.law.detail.kind === "containment" ? "stated" : "defined"
			}
		})
	}
}

/**
 * Each rule over a query's violation query over every row, as it reads its relations, lowered by the oracle baseline
 * (lower/conservative): the reading of each law apart from the judge, whose statements both the triggers and the
 * migration's check over every row run (lawChecks). The judge's suites hold its verdicts to these.
 */
export const baselineRuleChecks = (installation: Installation): ReadonlyArray<MigrationCheck> => {
	const violations = violationsOf(installation)
	const stated = new StatedFacts(installation.checked.closed)
	return installation.laws.rules.map((r) => checkOf(installation, violations, stated, r.law.id))
}

/** A rule's violation query over every row as its definitions state it (`definedRuleChecks`). */
export interface DefinedCheck {
	readonly law: LawId
	readonly query: Select
}

/**
 * Each of `laws`' violation queries over every row, every derived relation it reads, at any depth, read through its
 * definition (analysis/schema.ts CheckedSchema expanded, ir/derived.ts servedDag), lowered by the oracle baseline: the
 * law's meaning over the state its statement reads, whatever holds it.
 */
const definedChecks = (
	installation: LawReading,
	laws: ReadonlyArray<LawId>
): ReadonlyArray<DefinedCheck> => {
	const violations = violationsOf(installation)
	return laws.map((law): DefinedCheck => ({
		law,
		query: violationQuery(installation, law, meaningOf(installation, violationOf(violations, law)))
	}))
}

/**
 * Each rule over a query's violation query over every row as its definitions state it (`definedChecks`): the state the
 * judge judges, which its upkeep makes every stored relation's table hold before any rule reads it
 * (physical/ddl/rules.ts, phase A), read at any point of a transaction, where baselineRuleChecks reads a stored
 * relation's table as the last COMMIT left it. The judge's suites hold its verdicts to these, and the migration's check
 * over every row (lawChecks), which reads the tables, to baselineRuleChecks; the two agree wherever no stored relation a
 * rule reads has a holder the transaction wrote.
 */
export const definedRuleChecks = (installation: Installation): ReadonlyArray<DefinedCheck> =>
	definedChecks(
		installation,
		installation.laws.rules.map((r) => r.law.id)
	)

/**
 * Every law's violation query over every row as its definitions state it (`definedChecks`), in law order: what the
 * refusal pass's laws are held to (test/pg/write/refusal-laws).
 */
export const definedLawChecks = (reading: LawReading): ReadonlyArray<DefinedCheck> =>
	definedChecks(
		reading,
		reading.laws.theory.laws.map((law) => law.id)
	)
