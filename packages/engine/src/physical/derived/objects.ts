import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { DerivedRelationAnalysis } from "#compiler/analysis/derived/analyze.ts"
import { storedPrimaryKey, storedSecondaryKeys } from "#compiler/analysis/derived/storage.ts"
import type { CatalogKey } from "#compiler/analysis/physical/evidence.ts"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import { catchRefusal, unwrap } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import { compareIdentities, type Identity, identity } from "#compiler/core/identity.ts"
import type { ConstraintName, LawId } from "#compiler/core/ids.ts"
import type { Premise } from "#compiler/ir/evidence.ts"
import { keyFieldNames, type NativeOf, type StoredDerivedRelation } from "#compiler/ir/law.ts"
import { fieldColumnType } from "#compiler/ir/physical.ts"
import type { PhysicalReason } from "#compiler/ir/products.ts"
import { evidenceCatalog, noViewEvidence } from "#compiler/laws/model/catalog.ts"
import type { LawModel, NamedNative } from "#compiler/laws/model/model.ts"
import type { SharedAnalyses } from "#compiler/logical/annotate.ts"
import type { InstallBuilder, TargetField } from "#compiler/physical/ddl/context.ts"
import { revokedFromPublic } from "#compiler/physical/ddl/definer.ts"
import { columnDomains, emptyUse, usedNodes } from "#compiler/physical/ddl/domains.ts"
import { lowerRow } from "#compiler/physical/ddl/expr.ts"
import { definitionAnalyses, lowerDefinition } from "#compiler/physical/derived/definition.ts"
import {
	type InstallContribution,
	type InstallExtension,
	noCarriers,
	noCalls,
	noBorrows,
	noContribution,
	noWorldViews,
	servesNoParams
} from "#compiler/physical/install/extension.ts"

import { noLive } from "#compiler/live/notify.ts"
import { enforcement, lawReasons, type Node } from "#compiler/physical/obligations/graph.ts"
import type {
	AlterTable,
	CreateIndex,
	CreateStoredTable,
	FillStored,
	PrimaryKey,
	Revoke
} from "#compiler/sql/ast.ts"
import { columnKey } from "#compiler/sql/build.ts"

/**
 * What a derived key's proof is resolved against, each registered once where its key is: the laws each table constraint
 * of the law model discharges (LawModel.constraints), a stored relation's primary key and every UNIQUE among them, a
 * stored derived relation's declared one too; the premises each derived relation's inherited key rests on, by its unique
 * index, the first of the relations' keys to name it; and each law's identity, by which a proof's laws are ordered. A
 * proof's premises are then read by lookup, so the installation's proofs cost their premises, never their premises
 * times the theory's laws.
 */
interface ProofLaws {
	readonly constraints: ReadonlyMap<ConstraintName, ReadonlyArray<LawId>>
	readonly indexes: ReadonlyMap<ConstraintName, ReadonlyArray<Premise>>
	readonly named: ReadonlyMap<LawId, Identity<"law">>
}

/** The law model's constraints, the inherited keys of each stored derived relation `checked` analyzed and the theory's
 * laws, indexed (ProofLaws). */
const proofLaws = (model: LawModel, checked: CheckedSchema): ProofLaws => {
	const indexes = new Map<ConstraintName, ReadonlyArray<Premise>>()
	for (const r of checked.derived) {
		for (const k of r.keys) {
			if (!indexes.has(k.index)) {
				indexes.set(k.index, k.proof.premises)
			}
		}
	}
	return {
		constraints: new Map(
			model.constraints.flatMap((c) =>
				c.kind === "constraint" ? [[c.name, c.laws.map((l) => l.law)] as const] : []
			)
		),
		indexes,
		named: new Map(model.theory.laws.map((law) => [law.id, law.named] as const))
	}
}

/**
 * The laws a derived key's proof rests on, by their identities and each once: a law premise's own law; a stored
 * relation's key constraint's, the laws it discharges; a lower view's unique index's, the laws its own key's proof rests
 * on; and none of a premise of the query alone, a node or a parameter. A key resting on no law (a group key, the whole
 * heading of a set) rests on none. Every constraint a premise names is one the installation registers (ProofLaws): one it
 * does not is a defect, never a proof resting on nothing. The snapshot records them, so dropping a law names the proofs
 * it breaks.
 */
const premiseLaws = (index: ProofLaws, premises: ReadonlyArray<Premise>): ReadonlyArray<LawId> => {
	const laws = new Set<LawId>()
	const visit = (ps: ReadonlyArray<Premise>): void => {
		for (const p of ps) {
			switch (p.kind) {
				case "law":
					laws.add(p.law)
					break
				case "node":
				case "param":
					break
				case "constraint":
					if (p.constraintKind === "uniqueIndex") {
						visit(
							defined(
								index.indexes.get(p.constraint),
								`the inherited key ${p.constraint} a derived key's proof rests on, a derived relation's`
							)
						)
						break
					}
					for (const law of defined(
						index.constraints.get(p.constraint),
						`the key constraint ${p.constraint} a derived key's proof rests on, the law model's`
					)) {
						laws.add(law)
					}
					break
			}
		}
	}
	visit(premises)
	return [...laws]
		.map((law) => [law, defined(index.named.get(law), `law ${law}, the theory's`)] as const)
		.toSorted(([, a], [, b]) => compareIdentities(a, b))
		.map(([id]) => id)
}

/** A stored derived relation as the theory reads it (ir/law.ts StoredDerivedRelation), its primary key among it. */
const storedOf = (b: InstallBuilder, name: string): StoredDerivedRelation => {
	const r = b.model.theory.relations[name]
	if (r?.kind !== "stored") {
		defect(`the stored derived relation ${name}, a relation of the theory`)
	}
	return r
}

/** A native the law model planned on a stored derived relation (laws/model/plan.ts storedKey, a check over it): a
 * UNIQUE over its fields, its columns, or a CHECK, its predicate; each with its identity and the laws it discharges. */
type ConstraintNamed = Extract<NamedNative, { readonly namespace: "constraint" }>["named"]

type StoredNative =
	| {
			readonly kind: "unique"
			readonly named: ConstraintNamed
			readonly columns: NonEmptyReadonlyArray<FieldName>
			readonly laws: ReadonlyArray<LawId>
	  }
	| {
			readonly kind: "check"
			readonly named: ConstraintNamed
			readonly predicate: NativeOf<"TableCheck">["predicate"]
			readonly laws: ReadonlyArray<LawId>
	  }

/** A native of the law model as the stored derived relation `name` holds it: a UNIQUE or a CHECK on it, or none. */
const storedNative = (n: NamedNative, name: string): ReadonlyArray<StoredNative> => {
	if (n.namespace !== "constraint") {
		return []
	}
	const o = n.object
	switch (o.kind) {
		case "Unique":
			return o.relation.kind === "stored" && o.relation.name === name
				? [
						{
							kind: "unique",
							named: n.named,
							columns: mapNonEmpty(o.columns, (c) => {
								if (c.kind !== "field") {
									defect(
										`a key over the stored relation ${name} over its fields (laws/model/plan.ts storedKey)`
									)
								}
								return c.field.name
							}),
							laws: o.lawIds
						}
					]
				: []
		case "TableCheck":
			return o.relation.kind === "stored" && o.relation.name === name
				? [{ kind: "check", named: n.named, predicate: o.predicate, laws: o.lawIds }]
				: []
		case "PrimaryKey":
		case "WithoutOverlaps":
		case "ClosedCheck":
		case "ForeignKey":
		case "PeriodForeignKey":
			return []
	}
}

/** The natives the law model planned on the stored derived relation `name`, in its order. */
const storedNatives = (b: InstallBuilder, name: string): ReadonlyArray<StoredNative> =>
	b.natives.flatMap((n) => storedNative(n, name))

/**
 * One key of a stored derived relation's table, planned before any of its DDL: its index's name and columns, and the
 * reasons the object installing it carries: a proven key's proof, or a declared UNIQUE's laws. A declared UNIQUE is
 * never over a proven key, which is no law (analysis/theory/laws.ts `#key`), and is named by its own identity, a key's
 * (laws/model/model.ts), never a proven key's derivedKey, so no two plans name one index.
 */
interface KeyPlan {
	readonly constraint: ConstraintName
	readonly columns: NonEmptyReadonlyArray<FieldName>
	readonly reasons: ReadonlyArray<PhysicalReason>
}

/** A key a unique index of its own installs, beside the primary key: its plan, and the identity its index is named by. */
interface IndexPlan extends KeyPlan {
	readonly named: ConstraintNamed
}

/** The stored table, primary key and unique indexes of one derived relation, then the natives the law model planned on
 * it: a UNIQUE a unique index by its law's name, a CHECK its own ALTER TABLE ... ADD CONSTRAINT, each refusing at phase A's insert of a row that
 * breaks it, the table's one writer. `lowerKeys` are the inherited keys of the lower levels, each the unique index
 * already planned for it. */
const viewObjects = (
	b: InstallBuilder,
	proofs: ProofLaws,
	a: DerivedRelationAnalysis,
	lowerKeys: ReadonlyArray<CatalogKey>,
	analyses: SharedAnalyses
): ReadonlyArray<CatalogKey> => {
	const name = a.name
	b.name(b.names.relationNamed(name))
	const view = b.names.relation(name)
	const columns = mapNonEmpty(a.heading, (c) => b.name(identity.column(c.name)))
	/** Each field an index or statistics object on the view may name. */
	const fields: Array<readonly [string, TargetField]> = []
	for (const c of a.heading) {
		fields.push([c.name, { desc: c.desc, type: c.type }])
	}

	/** The schema's installed keys and containments, as every compilation sees them, with the
	 * lower levels' inherited keys, the definition's only views. The definition's transaction evidence context admits
	 * only the containments that hold at every statement: a deferred foreign key or a residual law proves nothing in
	 * it. */
	const catalog = evidenceCatalog({ laws: b.model, views: { ...noViewEvidence, keys: lowerKeys } })
	const lowered = unwrap(
		lowerDefinition(name, a.query, {
			names: b.names,
			catalog,
			/** Its upkeep runs in level order at COMMIT, so a lower level's table is current when it reads it, and it reads
			 * each stored relation it imports by its table, as its upkeep does (analysis/schema.ts CheckedSchema
			 * definitionRows): its fill, its record and its re-check's refill state its own definition alone. */
			rows: b.checked.definitionRows(name),
			analyses
		})
	)
	const create: CreateStoredTable = {
		kind: "createStoredTable",
		name: view,
		columns,
		query: lowered.query
	}
	const stored = storedOf(b, name)
	const natives = storedNatives(b, name)
	/** The reasons of a proven key's index: its proof. */
	const provenReasons = (premises: ReadonlyArray<Premise>): ReadonlyArray<PhysicalReason> => [
		{ kind: "proof", premises: premiseLaws(proofs, premises) }
	]
	/** Its primary key, led by its unit, as its holding chose it (analysis/derived/storage.ts storedPrimaryKey), and every
	 * other proven key, each a unique index of its own. */
	const primary = storedPrimaryKey(a.keys, stored.unit.kind === "unit" ? stored.unit.fields : [])
	const secondary = storedSecondaryKeys(a.keys, primary)
	const keyFields = keyFieldNames(stored.primary)
	/** The name the primary key is minted by at the naming door, whose index PostgreSQL names after it: a proven key's,
	 * the one name every evidence catalog gives that key's index (laws/model/catalog.ts derivedEvidence, its `index`), or the
	 * superkey's. */
	const primaryName = b.name(identity.derivedKey(name, a.table, primary.named))
	const primaryIndex = primary.kind === "proven" ? primary.key.index : primaryName
	const primaryPlan: KeyPlan = {
		constraint: primaryIndex,
		columns: keyFields,
		reasons: provenReasons((primary.kind === "proven" ? primary.key : primary.of).proof.premises)
	}
	/** Every other key, planned: each proven secondary key, named at the naming door as every evidence catalog names
	 * the view's key (laws/model/catalog.ts derivedEvidence), then each declared UNIQUE. */
	const provenPlans = secondary.map((k): IndexPlan => {
		const named = identity.derivedKey(name, a.table, k.fields)
		const constraint = b.name(named)
		return {
			named,
			constraint,
			columns: k.fields,
			reasons: provenReasons(k.proof.premises)
		}
	})
	const declaredPlans = natives.flatMap((n): ReadonlyArray<IndexPlan> =>
		n.kind === "unique"
			? [
					{
						named: n.named,
						constraint: b.name(n.named),
						columns: n.columns,
						reasons: lawReasons(n.laws)
					}
				]
			: []
	)

	const primaryKey: PrimaryKey = {
		kind: "primaryKey",
		name: primaryName,
		columns: mapNonEmpty(keyFields, (f) => ({
			column: b.names.column(name, f),
			withoutOverlaps: false
		}))
	}
	const keyed: AlterTable = {
		kind: "alterTable",
		table: view,
		actions: [
			{ kind: "addConstraint", constraint: primaryKey, notValid: false },
			...a.heading.flatMap((c) =>
				keyFields.includes(c.name)
					? []
					: [{ kind: "setNotNull", column: b.names.column(name, c.name) } as const]
			)
		]
	}
	const revoke: Revoke = revokedFromPublic(["ALL"], { kind: "TABLE", names: [view] })
	const use = emptyUse()
	columnDomains(b, a.heading, use)
	b.storedColumns(
		view,
		a.heading.map((c) => ({
			name: b.names.column(name, c.name),
			type: fieldColumnType(b.names, c.type).type
		}))
	)
	const viewObject = b.add(
		{
			kind: "storedTable",
			ident: b.qualifiedOf("table", name, b.names.relationNamed(name)),
			ddl: [create, keyed, revoke],
			reasons: [enforcement(`derived relation ${name}`), ...primaryPlan.reasons],
			phase: "structure"
		},
		[
			b.levelNode(name),
			...a.reads.flatMap((read) => {
				const from = b.readObject(read)
				return from === undefined ? [] : [from]
			}),
			...usedNodes(use)
		]
	)

	/** Each key with the object that installs its index. */
	const keys: ReadonlyArray<{ readonly plan: KeyPlan; readonly object: Node<"structure"> }> = [
		{ plan: primaryPlan, object: viewObject },
		...[...provenPlans, ...declaredPlans].map((plan) => {
			const statement: CreateIndex = {
				kind: "createIndex",
				name: plan.constraint,
				table: view,
				unique: true,
				method: "btree",
				keys: mapNonEmpty(plan.columns, (f) => columnKey(b.names.column(name, f))),
				concurrently: false,
				include: [],
				where: undefined
			}
			return {
				plan,
				object: b.add(
					{
						kind: "uniqueIndex",
						ident: b.qualifiedOf("index", name, plan.named),
						ddl: [statement],
						reasons: plan.reasons,
						phase: "structure"
					},
					[viewObject]
				)
			}
		})
	]
	for (const n of natives) {
		if (n.kind !== "check") {
			continue
		}
		const constraint = b.name(n.named)
		b.add(
			{
				kind: "check",
				ident: b.constraintOf(name, n.named),
				ddl: [
					{
						kind: "alterTable",
						table: view,
						actions: [
							{
								kind: "addConstraint",
								constraint: {
									kind: "check",
									name: constraint,
									predicate: lowerRow(b, stored, n.predicate, `check ${constraint}`)
								},
								notValid: false
							}
						]
					}
				],
				reasons: lawReasons(n.laws),
				phase: "structure"
			},
			[viewObject]
		)
	}
	b.addIndexedView({
		relation: name,
		object: viewObject,
		primaryKey: keyFields,
		fields: new Map(fields),
		uniqueIndexes: keys.map((k) => ({
			object: k.object,
			name: k.plan.constraint,
			columns: k.plan.columns
		}))
	})
	return keys.map((k): CatalogKey => ({
		relation: name,
		fields: k.plan.columns,
		ranges: [],
		kind: "uniqueIndex",
		constraint: k.plan.constraint
	}))
}

/** The installer extension every installation runs last, after its caller's (physical/install/compile.ts), which adds
 * every stored derived relation's table and unique indexes to the obligation graph: storage is the installation's
 * inference (analysis/derived/storage.ts), so no installation leaves a stored relation to an extension its caller may
 * not supply. Its table columns' patterns are among the installation's structural text domains
 * (physical/install/plan.ts artifactObjects).
 *
 * Each derived relation lowers to exactly these objects of the one obligation graph, through the installer's
 * extensions, so they share its install order, manifest and determinism with every native object:
 *
 * - the stored table `table:<schema>.<relation>`, in Structure: `CREATE TABLE <schema>.<relation> (<columns>)
 *   AS <definition> WITH NO DATA`, the definition being the compiler's ordinary lowering of the query
 *   (`lowerDefinition`), so each column has the type the definition delivers; then `ALTER TABLE <relation> ADD
 *   CONSTRAINT <key> PRIMARY KEY (<cols>)` over its narrowest inherited key, the full heading when no narrower key is
 *   proven, the fields carrying its declared unit first (analysis/derived/storage.ts storedPrimaryKey), which marks each of them NOT NULL,
 *   and `ALTER COLUMN <column> SET NOT NULL` of every other column, as no derived column is NULL, so the catalog holds
 *   every column NOT NULL as a base table's; then `REVOKE ALL ON TABLE <relation> FROM PUBLIC` at once, so PUBLIC never holds a
 *   privilege on it. It is created after the tables, roster domains, constants and lower stored relations its
 *   definition reads and after the domains its columns are typed by. WITH NO DATA makes creation cost nothing; the
 *   migration that creates the table fills it in Structure, once every row it reads is written (deploy/diff/diff.ts
 *   view, `fillStatement`), and the judge's upkeep keeps it equal to its definition at every COMMIT after
 *   (physical/ddl/rules.ts). Its primary key is the replica identity a live source decodes its changes by, as any
 *   table's is (physical/ddl/live.ts);
 * - one unique index per other inherited key, in Structure beside its table: `CREATE UNIQUE INDEX <key> ON
 *   <schema>.<relation> USING btree (<cols>)`, plain columns, no expression and no predicate. Every key, the primary
 *   one's included, is named at the naming door (identity.derivedKey), as every evidence catalog names the relation's
 *   key, and compares a key's ranges as values. The keys and their representability are the derived analysis's;
 * - the workload's indexes on the table, in Indexes like any relation's: the table registers its fields, its primary
 *   key and its unique indexes with the builder (addIndexedView), and the one index engine plans the workload requests on it with every
 *   other request, the upkeep's among them; its unique indexes serve a request as a table's key indexes do.
 *
 * A role reads a stored relation it holds whole through its own view of it, granted with the role's other privileges.
 * No role holds INSERT, UPDATE, DELETE or TRUNCATE on a stored table: only the judge's upkeep writes it, SECURITY
 * DEFINER, as its owner.
 *
 * Each object's reason is the enforcement of its declaration, the derived relation, the proof of the key its index
 * rests on, the stored table's its primary key's, a unique index's its own; a UNIQUE or CHECK a law states of its fields
 * (laws/model/plan.ts storedKey) carries the laws it discharges. */
export const storedTablesExtension: InstallExtension = {
	contribute: (b: InstallBuilder): Result.Result<InstallContribution, CompileError> =>
		catchRefusal(() => {
			const proofs = proofLaws(b.model, b.checked)
			const keys: Array<CatalogKey> = []
			/** The one store every definition is annotated through (definition.ts DefinitionOptions `analyses`). */
			const analyses = definitionAnalyses()
			for (const a of b.checked.derived) {
				appendAll(keys, viewObjects(b, proofs, a, keys, analyses))
			}
			return noContribution
		}),
	params: servesNoParams,
	borrows: noBorrows,
	carriers: noCarriers,
	calls: noCalls,
	live: noLive,
	worldViews: noWorldViews
}

/** A stored relation's fill: every row of its definition, into the table `create` makes (sql/ast.ts FillStored). */
export const fillStatement = (create: CreateStoredTable): FillStored => ({
	kind: "fillStored",
	table: create.name,
	columns: create.columns,
	query: create.query
})
