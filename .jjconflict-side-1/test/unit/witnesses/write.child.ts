#!/usr/bin/env -S node

/**
 * Writes the unit tier's witnesses modules (test/support/witnesses/search.ts writeModules; test/pg/witnesses/write.child.ts writes the pg tier's): each table's deterministic search of its property's
 * own space under its own check, each situation's witness the shortest reaching case, then the modules formatted by
 * oxfmt. The modules are its output alone, so a change of a space, a check or a situation is a rerun, `node
 * test/unit/witnesses/write.child.ts` from the checkout's root, never an edit; a rerun over an unchanged tree writes
 * them byte for byte.
 */

import type { Case } from "@bjornpagen/testing/property"
import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { type Array as Arr, Effect } from "effect"
import { exploredGen, pairGen } from "#test/support/native/generate.ts"
import { unitLocalSketchGen } from "#test/support/pg/derived/oracle/gen.ts"
import {
	type WitnessModule,
	witnessedOf,
	witnessTable,
	writeModules
} from "#test/support/witnesses/search.ts"
import {
	joinSituations,
	joinSketchGen,
	judgeJoin,
	judgeProduct,
	judgeStorable,
	judgeUnitLocal,
	productSituations,
	productSketchGen,
	storableCaseGen,
	storableSituations
} from "#test/unit/derived/keys.fixtures.ts"
import {
	exploredSituations,
	familiesInstalled,
	type FamilyFeature,
	familySituations,
	type FinFeature,
	finInstallation,
	finSituations,
	type ExploredFeature,
	judgeExplored,
	judgeFamilyProgram,
	judgeFinProgram,
	judgePairEffect,
	leastPutCase,
	pairSituations,
	programs
} from "#test/unit/laws/native.fixtures.ts"

/** This writer, as each module's doc names it. */
const writer = "test/unit/witnesses/write.child.ts"

const nativeModule = "test/unit/laws/native-witnesses.fixtures.ts"
const keysModule = "test/unit/derived/keys-witnesses.fixtures.ts"
const fin = finInstallation()
const families = familiesInstalled()

const modules: Arr.NonEmptyReadonlyArray<WitnessModule> = [
	{
		path: nativeModule,
		doc: "native.test.ts's explored properties: what each case reaches, a state's acceptance by the native model, a statement or commit refusal and the constraint that refuses it, a NULL a reference skips, a count update, is the native model's to decide over the installed constraints",
		imports: [
			'import type { Program } from "#test/support/families/mutate.ts"',
			'import type { Explored, Pair } from "#test/support/native/generate.ts"'
		],
		tables: [
			witnessTable("exploredWitnesses", "Explored", {
				label: `${nativeModule} exploredWitnesses`,
				space: exploredGen,
				situations: exploredSituations,
				judge: (e, c: Case<ExploredFeature>) => judgeExplored(leastPutCase(e), c)
			}),
			witnessTable("finWitnesses", "Program", {
				label: `${nativeModule} finWitnesses`,
				space: programs,
				situations: finSituations,
				judge: (p, c: Case<FinFeature>) => judgeFinProgram(fin, p, c)
			}),
			witnessTable("familyWitnesses", "Program", {
				label: `${nativeModule} familyWitnesses`,
				space: programs,
				situations: familySituations,
				judge: (p, c: Case<FamilyFeature>) => judgeFamilyProgram(families, p, c)
			}),
			witnessTable("pairWitnesses", "Pair", {
				label: `${nativeModule} pairWitnesses`,
				space: pairGen,
				situations: pairSituations,
				judge: judgePairEffect
			})
		]
	},
	{
		path: keysModule,
		doc: "keys.test.ts's explored properties where the analysis's proven keys decide the situation, each read by the property's own model (keys.fixtures.ts)",
		imports: [
			'import type { CaseSketch } from "#test/support/pg/derived/oracle/gen.ts"',
			'import type { JoinSketch, ProductSketch, StorableCase } from "#test/unit/derived/keys.fixtures.ts"'
		],
		tables: [
			witnessTable("unitLocalWitnesses", "CaseSketch", {
				label: `${keysModule} unitLocalWitnesses`,
				space: unitLocalSketchGen,
				situations: ["the whole heading", "at most one fact"],
				judge: judgeUnitLocal
			}),
			witnessTable("joinWitnesses", "JoinSketch", {
				label: `${keysModule} joinWitnesses`,
				space: joinSketchGen,
				situations: witnessedOf(joinSituations, ["a key of two factors, each with an alternative"]),
				judge: judgeJoin
			}),
			witnessTable("productWitnesses", "ProductSketch", {
				label: `${keysModule} productWitnesses`,
				space: productSketchGen,
				situations: witnessedOf(productSituations, [
					"a key no rule's keys hold alone",
					"four factors of two minimal keys each",
					"several rules of four factors of two minimal keys each",
					["four factors of two minimal keys each", "a level reading the view whole"]
				]),
				judge: judgeProduct
			}),
			witnessTable("storableWitnesses", "StorableCase", {
				label: `${keysModule} storableWitnesses`,
				space: storableCaseGen,
				situations: witnessedOf(storableSituations, ["one fact keyed past its first column"]),
				judge: judgeStorable
			})
		]
	}
]

NodeRuntime.runMain(writeModules(modules, writer).pipe(Effect.provide(NodeServices.layer)))
