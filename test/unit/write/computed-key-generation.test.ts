/**
 * An insert computing a field a key generation reads (ChangeSet.insertAllComputed; ir/law.ts FieldWriting
 * keyGenerated): a key generation over computed fields alone is the call's one value too, its generation over the
 * record's terms (ir/law.ts generationOver), which the record computes beside them (write/frontend/compile.ts
 * strataComputed), so the host rows, which state neither, are admitted at the fields they state and the statement fills
 * both; one over a field the rows state alone is the host's to fill, as any key generation; and one over both is
 * neither, refused as UnsupportedOperation where the write compiles, naming the key generation.
 *
 * The box, exhausted: R(b, p, x, y, h), h = sha256(p ‖ x), keyed by (b, h), (h, b) or (h); its rows alone, or each
 * nesting members of an ordered family that carry R's key, h among it; the insert computing y and both of h's reads, p
 * alone, or neither, its rows stating the rest, two of them at two b.
 *
 * Property, per case: the write compiles and binds, the call's record computing h exactly where it computes p and x; or
 * the bind refuses its two rows at R's primary key where that key is h alone, the call's one value, which the host
 * compares at the key's other fields, none (write/normalize/normalize.ts computedChecks); or the compile refuses h over
 * p computed and x stated.
 * Oracle: the rule over the case (computed-key-generation.fixtures.ts verdictOf). Its database half, the rows stored with
 * h the call's digest, is test/pg/write/computed.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { bindFrame } from "#adapter/wire/batch.ts"
import { bindWrite } from "#compiler/runtime/write/bind.ts"
import { inForce } from "#compiler/runtime/write/transport.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { flightOf, servableWrite } from "#compiler/write/program/served.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import { unitBracket } from "#test/support/bracket.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { descOf, parsedOf } from "#test/support/unit/write/changeset/fixtures.ts"
import {
	type KeyedFeature,
	keyedFeatures,
	keyedGen,
	keyedOf,
	verdictOf
} from "#test/unit/write/computed-key-generation.fixtures.ts"

/** An insert computing a field a key generation reads binds where the generation reads computed fields alone, the call computing it, and is refused where it compiles where it also reads a stated one. */
export const anInsertComputingAFieldAKeyGenerationReadsBindsWhereTheCallComputesTheGenerationAndIsRefusedAtCompileWhereItAlsoReadsAStatedField =
	property.exhaust(finite(keyedGen), {
		needs: {},
		situations: [
			"primary (b, h)",
			"primary (h, b)",
			"primary (h)",
			"h over computed fields",
			"h over stated fields",
			"h over a computed and a stated field",
			"members carrying h"
		] satisfies ReadonlyArray<Reached<KeyedFeature>>,
		check: (_, k: Case<KeyedFeature>) => (c) =>
			Effect.sync(() => {
				k.noteAll(keyedFeatures(c))
				const keyed = keyedOf(c)
				const artifacts = succeeded(testArtifacts(keyed.schema, testCompile), "the case's schema")
				const value = keyed.changeSet()
				const compiled = compileWrite(checking(keyed.schema), descOf(value), writeOver(artifacts))
				const verdict = verdictOf(c)
				if (verdict === "refused") {
					const { capability } = refused(
						compiled,
						"UnsupportedOperation",
						"h over p computed, x stated"
					).reason
					assert.ok(
						capability.kind === "prose" &&
							Str.includes(
								"computing p, read by its key generation h beside x, which its rows state"
							)(capability.sentence),
						"the refusal names the key generation, the field the insert computes and the one its rows state"
					)
					return
				}
				const program = succeeded(compiled, "the write compiles")
				assert.equal(
					Arr.some(
						Arr.flatMap(program.frontend.computed, (r) => r.record.fields),
						(f) => f.field.name === "h"
					),
					verdict !== "fills h",
					"the call's record computes h exactly where the insert computes every field h reads"
				)
				const bound = succeeded(
					bindWrite(
						flightOf(servableWrite(program, unitBracket), program.frontend.codes, noAdvice),
						{
							members: collectInputs(program.binding.groups, parsedOf(value).inputs),
							params: keyed.params,
							transport: inForce(bindFrame)
						}
					),
					"the write binds"
				)
				assert.equal(
					bound.kind,
					verdict === "two facts at the call's one h" ? "invariant-rejected" : "bound",
					"two rows at the call's one h are two facts of one key; every other call binds"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the rule over the case (computed-key-generation.fixtures.ts verdictOf): docs/reads-and-writes.md insertAllComputed"
		},
		box: "R keyed by (b, h), (h, b) or (h), h the SHA-256 of p and x, the insert computing both, p alone or neither, its rows alone or nesting members carrying its key, two rows a call",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/write/frontend/compile.ts",
				original: "fields: [first, ...rest, ...generated] }\n",
				replacement: "fields: [first, ...rest] }\n",
				why: "A key generation over the computed field is left to the host, whose rows hold no p: every call is refused as its member's encoding, factShape, before any SQL."
			},
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original: "\t\twritten.filter((f) => carries(f) || stamped(f))\n",
				replacement: "\t\twritten.filter(carries)\n",
				why: "The insert computes h over the fields its input carries, before the call's record stamps p, which it does not carry: the write dies where its statement is built."
			}
		]
	})
