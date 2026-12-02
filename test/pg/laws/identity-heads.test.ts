/**
 * A rule's head that states its key through an identity of integer arithmetic, `Type.cast(Num.add(k, 0), int4)` and
 * its kin, reads the relation it finds the key in by that key's own index (lower/conservative/expr/total.ts
 * integerValue): the identity lowers as `k`, in the judge's every statement and every persistent expression alike, so
 * a probe of the derived relation at a value reads T at k, an index condition of T's key, and the installation plans no
 * index over an expression of k. On PostgreSQL 19, over identity-heads.fixtures.ts: D finds T's k through the form,
 * cast back to the key's type, and S's j is contained in D's k; an S row written probes D at its j.
 *
 * Property: for each form over each key type, every scan of T in every statement the judge runs over the S row,
 * explained with ANALYZE as PL/pgSQL plans it under its advice (test/support/judge.ts judgedPlans), is an index scan
 * whose condition reads k, and T holds no index over an expression. The oracle is the plan contract: the index and its
 * condition, read off PostgreSQL's own plan.
 *
 * The box, exhausted: `k + 0`, `k - 0`, `k * 1` and `(k + 0) * 1`, over an int4 key, whose identity
 * computes in bigint, and an int8 key, whose identity computes in numeric.
 *
 * Features: an identity computed in bigint; an identity computed in numeric.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type IdentityFeature,
	identityFeatures,
	identityGen,
	identityTemplates,
	runIdentity,
	templateKey
} from "#test/pg/laws/identity-heads.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A head's identity of its key reads T by its key's index, and no index over an expression is planned. */
export const aHeadsIdentityOfItsKeyReadsTheRelationByTheKeysOwnIndexAndPlansNoExpressionIndex =
	property.exhaust(finite(identityGen), {
		needs: Substrate.oneOf(identityTemplates, Substrate.rolledBack),
		situations: identityFeatures satisfies ReadonlyArray<Reached<IdentityFeature>>,
		check: (templates, c) => (drawn) =>
			Effect.gen(function* () {
				const template = templates[templateKey(drawn)]
				if (template === undefined) {
					return yield* Effect.die(`no template for ${templateKey(drawn)}`)
				}
				const { connection, value } = yield* template
				yield* runIdentity(value, connection, drawn, c)
			}),
		oracle: {
			kind: "specification",
			name: "the plan contract: every scan of T the judge runs over an S row is an index scan whose condition reads k, and T holds no index over an expression"
		},
		box: "four identities of integer arithmetic over T's k (k + 0, k - 0, k * 1, (k + 0) * 1), over an int4 key and an int8 key",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/expr/total.ts",
				original: "\tconst term = valueOf(expr)\n\tif (term === expr) {",
				replacement: "\tconst term = valueOf(expr)\n\tif (true) {",
				why: "D's head lowers as its own nodes, `(k::bigint + 0::bigint)::integer`, an expression no index of k serves: the probe of D at S's j reads T whole, the missed-index internal compiler error, or by an expression index planned for it; the property fails."
			},
			{
				file: "packages/engine/src/lower/conservative/expr/total.ts",
				original: "\t\treturn isIntegerType(arg.type) ? valueOf(arg) : expr",
				replacement: "\t\treturn expr",
				why: "A cast between integer types is read as a node of its own: the head's cast back to the key's type lowers as `(k::bigint)::integer`, which no index of k serves; the property fails."
			}
		]
	})
