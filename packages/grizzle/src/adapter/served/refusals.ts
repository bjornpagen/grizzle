import { Array as Arr, Record as Rec } from "effect"
import { type InstallationWitness, servedWitness } from "#adapter/witness/index.ts"
import type { LawsAbove } from "#adapter/witness/keylaw.ts"
import { type InstallNames, paramDomainsOf } from "#compiler/plan/catalog.ts"
import {
	claimsKeyOf,
	entryKeyOf,
	generatedFieldLaws,
	headingColumns,
	type TheoryTable
} from "#compiler/plan/change.ts"
import {
	identifierOf,
	type ParamDecl,
	type Raisable,
	type SchemaArtifacts,
	unmatchedOf
} from "#compiler/plan/common.ts"
import type { ServedKeyLaws, ServedRefusals } from "#compiler/plan/serve.ts"

/**
 * The refusals of a role's installation as data, what a served file holds of them, drawn from the role's artifacts at
 * compile time: a layer rebuilds its classifier from them through the one constructor the compile's runs through
 * (witness/index.ts servedWitness), over the cut its role's writes can raise. Compile time only.
 *
 * What the key-law tables are drawn from: the installation's names (its schemas, each relation's table, each roster's
 * two domains, with the codes the installation holds), the installed constraints with their owners and laws, the laws
 * of the theory, the stored relations, whose generated fields a NOT NULL violation names, and the rosters whose
 * domains a violation can report.
 */
interface KeyLawInput {
	readonly names: Pick<
		InstallNames,
		"levels" | "relation" | "codes" | "rosterDomain" | "bitsDomain"
	>
	readonly constraintLaws: SchemaArtifacts["constraintLaws"]
	readonly theoryLaws: SchemaArtifacts["theoryLaws"]
	readonly relations: ReadonlyArray<TheoryTable>
	readonly rosters: Raisable["rosters"]
	readonly generatedEntries: Raisable["generatedEntries"]
}

/**
 * The key-law tables of an installation (served/forms.ts ServedKeyLaws, which witness/keylaw.ts keyLawsOf reads), drawn
 * from its compile: each of `rosters` with its two domains, in the codebook's order.
 */
export const keyLawsData = (input: KeyLawInput): ServedKeyLaws => ({
	schemas: Arr.map(input.names.levels, identifierOf),
	constraintLaws: input.constraintLaws,
	theoryLaws: input.theoryLaws,
	tables: new Map(
		Arr.map(input.relations, (r) => [r.name, input.names.relation(r.name).name] as const)
	),
	rosterDomains: Arr.flatMap([...input.names.codes.rosters.values()], (codec) =>
		input.rosters.has(codec.roster)
			? [
					{
						roster: codec.roster,
						code: input.names.rosterDomain(codec.roster).name,
						bits: input.names.bitsDomain(codec.roster).name
					}
				]
			: []
	),
	generated: Arr.flatMap(input.relations, (r) =>
		Arr.map(generatedFieldLaws([r], input.generatedEntries), (g) => ({
			table: r.ident,
			column: g.field.column,
			law: g.law,
			id: g.id
		}))
	)
})

/**
 * The query entries a role's artifacts write through whose targets are among `written`, and the relations among them
 * it writes whole held to its claims, by their targets, each under the name its refusals name: none for reality, and
 * none for a whole write of a relation every row of which the role's world holds, which no precheck refuses.
 */
const writtenEntries = (
	artifacts: Pick<SchemaArtifacts, "world">,
	written: ReadonlySet<string>
): ServedRefusals["entries"] => {
	const world = artifacts.world
	switch (world.kind) {
		case "reality":
			return new Map()
		case "role": {
			const checked = world.checked
			return new Map(
				Arr.flatMap([...checked.world.writes.values()], (e) => {
					if (!written.has(e.target.name)) {
						return []
					}
					switch (e.kind) {
						case "rows":
							return [[e.target.name, entryKeyOf(e.writable)] as const]
						case "whole": {
							const membership = checked.world.claims.get(e.target.name)
							return membership === undefined
								? []
								: [[e.target.name, claimsKeyOf(membership)] as const]
						}
					}
				})
			)
		}
	}
}

/**
 * The refusals of a role's artifacts as data (served ServedRefusals), cut to `raisable`, what its writes can raise
 * (program/schema.ts raisableOf): the key-law tables of those constraints, laws and rosters, each of those stored
 * relations' heading, which a refusal's key text decodes through, each column its name and type (ir/law.ts
 * headingColumns), never the field's handle, position, description or writing, which no decoding reads and the served
 * file would hold whole, the query entries the role writes through into them
 * and the relations it writes held to its claims (analysis/schema.ts RoleWorld `claims`), each precheck's refusal naming its
 * entry or relation, the pattern domains its members' parameters `params` are cast to (physical/ddl/domains.ts
 * paramDomainsOf), and `guarded`, the relations its writes' guards read held (write/borrow/plan.ts guardedRelations),
 * each a moved lookup's refusal names.
 */
export const refusalsOf = (
	artifacts: Pick<SchemaArtifacts, "names" | "world">,
	raisable: Raisable,
	params: ReadonlyArray<ParamDecl>,
	guarded: ReadonlySet<string>
): ServedRefusals => {
	const relations = raisable.relations
	return {
		laws: keyLawsData({
			names: artifacts.names,
			constraintLaws: raisable.constraintLaws,
			theoryLaws: raisable.theoryLaws,
			relations,
			rosters: raisable.rosters,
			generatedEntries: raisable.generatedEntries
		}),
		relations: new Map(Arr.map(relations, (r) => [r.name, headingColumns(r.heading)] as const)),
		entries: writtenEntries(artifacts, new Set(Arr.map(relations, (r) => r.name))),
		params: paramDomainsOf(params),
		unmatched: raisable.unmatched,
		guarded
	}
}

/**
 * Every refusal a compiled installation's artifacts state, drawn as data (refusalsOf), cut to none: every roster of
 * their names' codes among them, the rosters their schema declares, its level's and those below it
 * (physical/ddl/names.ts levelCodes); and every relation a guard can read held, each relation of its theory but a closed
 * one, its ordinary and stored derived relations, the only relations a unit or a row lock holds
 * (analysis/isolation/borrows.ts BorrowInstallation).
 */
export const installationRefusals = (
	artifacts: Pick<
		SchemaArtifacts,
		"names" | "constraintLaws" | "theoryLaws" | "world" | "checked" | "laws"
	>
): ServedRefusals =>
	refusalsOf(
		artifacts,
		{
			constraintLaws: artifacts.constraintLaws,
			theoryLaws: artifacts.theoryLaws,
			relations: [...artifacts.checked.relations.values()],
			unmatched: unmatchedOf(artifacts, () => true),
			rosters: new Set(artifacts.names.codes.rosters.keys()),
			generatedEntries: artifacts.laws.owned.declared.generated
		},
		[],
		new Set(
			Arr.flatMap(Rec.values(artifacts.laws.theory.relations), (r) => {
				switch (r.kind) {
					case "relation":
					case "stored":
						return [r.name]
					case "closed":
						return []
				}
			})
		)
	)

/**
 * The witness decoding of a compiled installation: its every refusal drawn as data (installationRefusals), rebuilt as a
 * layer rebuilds a served file's (witness/index.ts servedWitness), under the laws of the levels above `above`.
 */
export const installationWitness = (
	artifacts: Pick<
		SchemaArtifacts,
		"names" | "constraintLaws" | "theoryLaws" | "world" | "checked" | "laws"
	>,
	above: LawsAbove
): InstallationWitness =>
	servedWitness(installationRefusals(artifacts), above, artifacts.names.codes)
