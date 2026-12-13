#!/usr/bin/env -S node

/**
 * Writes the pg tier's witnesses module (test/support/witnesses/search.ts writeModules; test/unit/witnesses/write.child.ts
 * writes the unit tier's): the optimized populations' strata, each situation's witness the shortest case of the
 * search's deterministic stream reaching it, then the module formatted by oxfmt. The module is its output alone, so a
 * change of the space, the check or a situation is a rerun, `node test/pg/witnesses/write.child.ts` from the checkout's
 * root, never an edit; a rerun over an unchanged tree writes it byte for byte.
 */

import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Effect } from "effect"
import {
	judgeStratum,
	strataSearched,
	strataSketchGen
} from "#test/pg/oracle/optimized/strata.fixtures.ts"
import { witnessTable, writeModules } from "#test/support/witnesses/search.ts"

/** This writer, as its module's doc names it. */
const writer = "test/pg/witnesses/write.child.ts"

const strataModule = "test/pg/oracle/optimized/strata-witnesses.fixtures.ts"

NodeRuntime.runMain(
	writeModules(
		[
			{
				path: strataModule,
				doc: "the optimized populations' strata whose reaching only the optimized lowering's certificates decide (strata.fixtures.ts)",
				imports: ['import type { Json } from "#compiler/core/canonical.ts"'],
				tables: [
					witnessTable("strataWitnesses", "Json", {
						label: `${strataModule} strataWitnesses`,
						space: strataSketchGen,
						situations: strataSearched,
						judge: judgeStratum
					})
				]
			}
		],
		writer
	).pipe(Effect.provide(NodeServices.layer))
)
