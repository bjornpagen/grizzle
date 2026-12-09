/**
 * A key proof through a generation names what holds the field to its generation (ir/keys.ts GenerationSource): a key
 * generation, a generated field its relation's primary key holds, is a column grizzle writes that PostgreSQL holds to
 * its generation by the row CHECK its primary key's law installs (laws/model/plan.ts keyGenerationCheck), so a proof
 * resting on it names that law and holds immediately; a stored generated column PostgreSQL computes itself, so a proof
 * resting on it names no premise for it. The dependency of a generation's field on its reads stated no premise either
 * way, so a key through a key generation rested on an installed CHECK its proof did not name.
 *
 * Over R(a, d), d the SHA-256 of a, keyed by d as its primary key (a key generation) or by an id with d a candidate
 * key (a stored generated column): a scan of R is keyed by a, whose proof names the primary key's law (the theory's
 * own, theory.ts primaryKeys) exactly where d is a key generation, in the immediate context, and the key kernel
 * accepts every proof.
 *
 * Oracle: the rule restated, against the law the theory states for R's primary key. The box: both sources, exhausted.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { buildTheory } from "#compiler/analysis/theory/theory.ts"
import type { FieldDesc } from "#compiler/ir/desc.ts"
import { analyzeLogical, checkerEvidence, everyNode } from "#compiler/logical/annotate.ts"
import { succeeded } from "#test/support/assert.ts"
import { f, field, key, on, relation, type SchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { KeyKernel } from "#test/support/keys/kernel.ts"
import { checkAuthored, checkedIn, checkOptions } from "#test/support/policy.ts"
import {
	match,
	queryDesc,
	ref,
	relationSource,
	rule,
	varsAt
} from "#test/support/unit/check/dsl.ts"

/** What holds d to its generation: R's primary key over it, or PostgreSQL's stored column beside a key of id. */
type Source = "a key generation" | "a stored generated column"

/** Each source, by whether R's primary key holds d. */
const sourceGen = finite((source): Source =>
	source.draw(boolean) ? "a key generation" : "a stored generated column"
)

const digest: FieldDesc = { kind: "sha256" }

/** R(a, d) with d = sha256(a): keyed by d, or by id with d a candidate key. */
const schemaOf = (s: Source): SchemaDesc => {
	const d = f.generated(digest, { kind: "compute", fn: "sha256", args: [field("a")] })
	return s === "a key generation"
		? {
				name: "key_premise",
				relations: [relation("R", { a: f.wildcard, d }, ["d"])],
				statements: [],
				bases: []
			}
		: {
				name: "key_premise",
				relations: [relation("R", { id: f.integer, a: f.wildcard, d }, ["id"])],
				statements: [key(on("R", ["d"]))],
				bases: []
			}
}

/** A scan of every column of R. */
const scanOf = (s: Source) => {
	const columns = s === "a key generation" ? ["a", "d"] : ["id", "a", "d"]
	const each = Rec.fromEntries(Arr.map(columns, (c) => [c, ref("R", c)]))
	return queryDesc(
		rule({
			vars: varsAt("R", columns),
			matches: [match(relationSource("R"), each)],
			where: [],
			head: each,
			interiors: [],
			attach: []
		})
	)
}

/** A key proof through a key generation names its primary key's law and holds immediately; one through a stored generated column names none for it. */
export const aKeyProofThroughAKeyGenerationNamesItsPrimaryKeysLawAndOneThroughAStoredColumnNamesNone =
	property.exhaust(sourceGen, {
		box: "a key generation, or a stored generated column beside a key of id",
		needs: {},
		situations: ["a key generation", "a stored generated column"] satisfies ReadonlyArray<
			Reached<Source>
		>,
		check: (_, c: Case<Source>) => (s: Source) =>
			Effect.sync(() => {
				const checked = succeeded(checkedIn(schemaOf(s)), "the schema checks")
				const theory = succeeded(buildTheory(checked), "the theory builds")
				const pkLaw = Option.getOrThrow(
					Arr.findFirst(theory.primaryKeys, (p) => p.relation.name === "R")
				).law.id
				const query = succeeded(
					checkAuthored(checked, scanOf(s), checkOptions("scan")),
					"the scan checks"
				)
				const analysis = succeeded(
					analyzeLogical(query.dag, checkerEvidence, everyNode),
					"the scan analyzes"
				)
				const root = query.dag.roots[0]
				const props = defined(analysis.props.get(root), "the scan's properties")
				const proof = Option.getOrThrow(
					Arr.findFirst(props.keys, (k) => k.key.length === 1 && k.key[0] === "a")
				)
				const namesLaw = Arr.some(proof.premises, (p) => p.kind === "law" && p.law === pkLaw)
				if (s === "a key generation") {
					assert.ok(namesLaw, `the key of a names R's primary key's law ${pkLaw}`)
					assert.equal(proof.context, "immediate", "the key of a holds immediately")
				} else {
					assert.ok(
						!Arr.some(proof.premises, (p) => p.kind === "law"),
						"the key of a names no law: PostgreSQL computes d"
					)
				}
				const kernel = new KeyKernel(analysis.dag, { keyedViews: false })
				const node = analysis.of(root).node
				for (const k of props.keys) {
					assert.deepEqual(kernel.check(k, node), [], "the key kernel accepts each proof")
				}
				c.note(s)
			}),
		oracle: {
			kind: "specification",
			name: "ir/evidence.ts restated: a proof names the premises it rests on; a key generation rests on its primary key's law's row CHECK"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/keys.ts",
				original:
					'\t\t\treturn { premises: [{ kind: "law", law: source.law }], context: "immediate" }\n',
				replacement: '\t\t\treturn { premises: [], context: "queryLocal" }\n',
				why: "A key generation's dependency rests on no premise, so a key through it names no CHECK it rests on."
			}
		]
	})
