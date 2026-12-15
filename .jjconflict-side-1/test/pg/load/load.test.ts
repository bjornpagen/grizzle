/**
 * The set-based load on PostgreSQL 19 (lane LOAD-PROOF, N-SUMS2's LOAD-STAGE and LOAD-LAWS): a batch staged whole and
 * applied by addGraph's load function in one transaction (compiler/lower/test/golden/load/load.ddl.sql) answers what the
 * per-call write answers applying the same documents one by one in document order, each its own call in its own
 * transaction: each document Applied or Refused with the same witness (SQLSTATE, CONSTRAINT, DETAIL), and Node's and
 * Edge's final contents.
 *
 * Oracle: the per-call write, addGraph's w__ function called once per document in document order (load.fixtures.ts
 * perCall), itself held to sequential application by per-call.test.ts.
 *
 * Features: the shapes of cross-document dependence a batch holds (load.fixtures.ts shapes), each reached when its
 * documents answer the verdicts it states.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem } from "effect"
import {
	batches,
	contentsOf,
	type Drawn,
	goldenDdl,
	installed,
	loaded,
	loadFunctionOf,
	perCall,
	seeded,
	type Shape,
	superuser,
	writeFunctionOf
} from "#test/pg/load/load.fixtures.ts"

/** Its kills mutate addGraphLoad's apply function in the golden, each one law kind of it. */
export const theLoadAnswersThePerCallWrite = property.explore(batches, {
	needs: { oracle: Database.fresh(installed), load: Database.fresh(installed) },
	check:
		({ oracle, load }, c: Case<Shape>) =>
		(drawn: Drawn) =>
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem
					const ddl = yield* Effect.orDie(fs.readFileString(goldenDdl))
					const w = writeFunctionOf(ddl)
					const l = loadFunctionOf(ddl)
					const one = yield* oracle
					const called = yield* superuser(one.member, one.name)
					yield* seeded(called, w, drawn.batch.seed)
					const verdicts = yield* perCall(called, w, drawn.batch.docs)
					const contents = yield* contentsOf(called)
					const other = yield* load
					const staged = yield* superuser(other.member, other.name)
					yield* seeded(staged, w, drawn.batch.seed)
					const answered = yield* loaded(staged, l, drawn.batch.docs)
					const stored = yield* contentsOf(staged)
					assert.deepEqual(
						answered.verdicts,
						verdicts,
						"each document's verdict, the load's and the per-call write's"
					)
					assert.deepEqual(
						stored,
						contents,
						"Node's and Edge's contents after the load and after the calls"
					)
					for (const p of drawn.placed) {
						if (Arr.every(p.at, (k, i) => verdicts[k]?.kind === p.expect[i])) {
							c.note(p.shape)
						}
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "the per-call write, one call per document in document order (load.fixtures.ts perCall)"
	},
	kept: [],
	kills: [
		{
			file: "compiler/lower/test/golden/load/load.ddl.sql",
			original: "tfa).c__1)[1]).c__0 < 100::int8",
			replacement: "tfa).c__1)[1]).c__0 < 1000::int8",
			why: "A domain prepass that loosens an arm's check admits a cell the per-call bind refuses."
		},
		{
			file: "compiler/lower/test/golden/load/load.ddl.sql",
			original: 'NOT pg_catalog.octet_length(l__0."label") <= 8',
			replacement: 'NOT pg_catalog.octet_length(l__0."label") <= 80',
			why: "A domain prepass that loosens Label's byte bound admits a label the per-call bind refuses."
		},
		{
			file: "compiler/lower/test/golden/load/load.ddl.sql",
			original:
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				' WHERE NOT l__0.__settled AND l__0.__xact = pg_catalog.pg_current_xact_id() AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__301 WHERE l__301."id" = l__0."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__302 WHERE l__302.__xact = pg_catalog.pg_current_xact_id() AND l__302."id" = l__0."id" AND l__302.__document < l__0.__document AND l__302.__settled) AND EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__601 WHERE l__601.__xact = pg_catalog.pg_current_xact_id() AND l__601."slug" = l__0."slug" AND ROW(l__601."id") <> ROW(l__0."id") AND (l__601.__document < l__0.__document OR l__601.__document = l__0.__document AND ROW(l__601."id") < ROW(l__0."id")) AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__6011001 WHERE l__6011001."id" = l__601."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__6011002 WHERE l__6011002.__xact = pg_catalog.pg_current_xact_id() AND l__6011002."id" = l__601."id" AND l__6011002.__document < l__601.__document AND l__6011002.__settled)) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'JOIN_ORDER(l__0 l__201 l_',
			replacement:
				' WHERE false AND NOT l__0.__settled AND l__0.__xact = pg_catalog.pg_current_xact_id() AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__301 WHERE l__301."id" = l__0."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__302 WHERE l__302.__xact = pg_catalog.pg_current_xact_id() AND l__302."id" = l__0."id" AND l__302.__document < l__0.__document AND l__302.__settled) AND EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__601 WHERE l__601.__xact = pg_catalog.pg_current_xact_id() AND l__601."slug" = l__0."slug" AND ROW(l__601."id") <> ROW(l__0."id") AND (l__601.__document < l__0.__document OR l__601.__document = l__0.__document AND ROW(l__601."id") < ROW(l__0."id")) AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__6011001 WHERE l__6011001."id" = l__601."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__6011002 WHERE l__6011002.__xact = pg_catalog.pg_current_xact_id() AND l__6011002."id" = l__601."id" AND l__6011002.__document < l__601.__document AND l__6011002.__settled)) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'JOIN_ORDER(l__0 l__201 l_',
=======
				' WHERE NOT l__0.__settled AND l__0.__xact = pg_catalog.pg_current_xact_id() AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__301 WHERE l__301."id" = l__0."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__302 WHERE l__302.__xact = pg_catalog.pg_current_xact_id() AND l__302."id" = l__0."id" AND l__302.__document < l__0.__document AND l__302.__settled) AND EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__601 WHERE l__601.__xact = pg_catalog.pg_current_xact_id() AND l__601."slug" = l__0."slug" AND ROW(l__601."id") <> ROW(l__0."id") AND (l__601.__document < l__0.__document OR l__601.__document = l__0.__document AND ROW(l__601."id") < ROW(l__0."id")) AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__6011001 WHERE l__6011001."id" = l__601."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__6011002 WHERE l__6011002.__xact = pg_catalog.pg_current_xact_id() AND l__6011002."id" = l__601."id" AND l__6011002.__document < l__601.__document AND l__6011002.__settled)) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'\'\';\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'JOIN_ORDER(l__0 l__201 l_',
			replacement:
				' WHERE false AND NOT l__0.__settled AND l__0.__xact = pg_catalog.pg_current_xact_id() AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__301 WHERE l__301."id" = l__0."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__302 WHERE l__302.__xact = pg_catalog.pg_current_xact_id() AND l__302."id" = l__0."id" AND l__302.__document < l__0.__document AND l__302.__settled) AND EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__601 WHERE l__601.__xact = pg_catalog.pg_current_xact_id() AND l__601."slug" = l__0."slug" AND ROW(l__601."id") <> ROW(l__0."id") AND (l__601.__document < l__0.__document OR l__601.__document = l__0.__document AND ROW(l__601."id") < ROW(l__0."id")) AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__6011001 WHERE l__6011001."id" = l__601."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__6011002 WHERE l__6011002.__xact = pg_catalog.pg_current_xact_id() AND l__6011002."id" = l__601."id" AND l__6011002.__document < l__601.__document AND l__6011002.__settled)) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'\'\';\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'JOIN_ORDER(l__0 l__201 l_',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				' WHERE NOT l__0.__settled AND l__0.__xact = pg_catalog.pg_current_xact_id() AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__301 WHERE l__301."id" = l__0."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__302 WHERE l__302.__xact = pg_catalog.pg_current_xact_id() AND l__302."id" = l__0."id" AND l__302.__document < l__0.__document AND l__302.__settled) AND EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__601 WHERE l__601.__xact = pg_catalog.pg_current_xact_id() AND l__601."slug" = l__0."slug" AND ROW(l__601."id") <> ROW(l__0."id") AND (l__601.__document < l__0.__document OR l__601.__document = l__0.__document AND ROW(l__601."id") < ROW(l__0."id")) AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__6011001 WHERE l__6011001."id" = l__601."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__6011002 WHERE l__6011002.__xact = pg_catalog.pg_current_xact_id() AND l__6011002."id" = l__601."id" AND l__6011002.__document < l__601.__document AND l__6011002.__settled)) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'\'\';\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'JOIN_ORDER(l__0 l__201 l_',
			replacement:
				' WHERE false AND NOT l__0.__settled AND l__0.__xact = pg_catalog.pg_current_xact_id() AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__301 WHERE l__301."id" = l__0."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__302 WHERE l__302.__xact = pg_catalog.pg_current_xact_id() AND l__302."id" = l__0."id" AND l__302.__document < l__0.__document AND l__302.__settled) AND EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__601 WHERE l__601.__xact = pg_catalog.pg_current_xact_id() AND l__601."slug" = l__0."slug" AND ROW(l__601."id") <> ROW(l__0."id") AND (l__601.__document < l__0.__document OR l__601.__document = l__0.__document AND ROW(l__601."id") < ROW(l__0."id")) AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__6011001 WHERE l__6011001."id" = l__601."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__6011002 WHERE l__6011002.__xact = pg_catalog.pg_current_xact_id() AND l__6011002."id" = l__601."id" AND l__6011002.__document < l__601.__document AND l__6011002.__settled)) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'\'\';\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'JOIN_ORDER(l__0 l__201 l_',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				' WHERE NOT l__0.__settled AND l__0.__xact = pg_catalog.pg_current_xact_id() AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__301 WHERE l__301."id" = l__0."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__302 WHERE l__302.__xact = pg_catalog.pg_current_xact_id() AND l__302."id" = l__0."id" AND l__302.__document < l__0.__document AND l__302.__settled) AND EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__601 WHERE l__601.__xact = pg_catalog.pg_current_xact_id() AND l__601."slug" = l__0."slug" AND ROW(l__601."id") <> ROW(l__0."id") AND (l__601.__document < l__0.__document OR l__601.__document = l__0.__document AND ROW(l__601."id") < ROW(l__0."id")) AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__6011001 WHERE l__6011001."id" = l__601."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__6011002 WHERE l__6011002.__xact = pg_catalog.pg_current_xact_id() AND l__6011002."id" = l__601."id" AND l__6011002.__document < l__601.__document AND l__6011002.__settled)) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'\'\';\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'JOIN_ORDER(l__0 l__201 l_',
			replacement:
				' WHERE false AND NOT l__0.__settled AND l__0.__xact = pg_catalog.pg_current_xact_id() AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__301 WHERE l__301."id" = l__0."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__302 WHERE l__302.__xact = pg_catalog.pg_current_xact_id() AND l__302."id" = l__0."id" AND l__302.__document < l__0.__document AND l__302.__settled) AND EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__601 WHERE l__601.__xact = pg_catalog.pg_current_xact_id() AND l__601."slug" = l__0."slug" AND ROW(l__601."id") <> ROW(l__0."id") AND (l__601.__document < l__0.__document OR l__601.__document = l__0.__document AND ROW(l__601."id") < ROW(l__0."id")) AND NOT EXISTS (SELECT 1 FROM "Load"."Node" AS l__6011001 WHERE l__6011001."id" = l__601."id") AND NOT EXISTS (SELECT 1 FROM "__grizzle__Load".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__6011002 WHERE l__6011002.__xact = pg_catalog.pg_current_xact_id() AND l__6011002."id" = l__601."id" AND l__6011002.__document < l__601.__document AND l__6011002.__settled)) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'\'\';\\n\\t\\tSET LOCAL pg_plan_advice.advice = E\'\'JOIN_ORDER(l__0 l__201 l_',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			why: "A UNIQUE key law (nodeSlug) that never reads the earlier documents' staged rows settles a document whose slug an earlier one takes."
		},
		{
			file: "compiler/lower/test/golden/load/load.ddl.sql",
			original:
				"agg(7::int4), ''{}''::int4[]), l__89 || coalesce(array_agg(ROW(l__0.\"dst\", l__0.\"src\")::text), ''{}''::text[]), l__90 || coalesce(array_agg(true), ''{}''::bool[]) FROM \"__grizzle__Load\".st__sa2olfrdwou5ocmotuqcb4xvmqn6pcr5lzjgskniyf5ox4i6i46a AS l__0 WHERE NOT l__0.__settled",
			replacement:
				"agg(7::int4), ''{}''::int4[]), l__89 || coalesce(array_agg(ROW(l__0.\"dst\", l__0.\"src\")::text), ''{}''::text[]), l__90 || coalesce(array_agg(true), ''{}''::bool[]) FROM \"__grizzle__Load\".st__sa2olfrdwou5ocmotuqcb4xvmqn6pcr5lzjgskniyf5ox4i6i46a AS l__0 WHERE false AND NOT l__0.__settled",
			why: "A foreign key law (edgeSrc) that is never judged admits an edge whose source no Node holds."
		},
		{
			file: "compiler/lower/test/golden/load/load.ddl.sql",
			original:
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				"ettled) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(l__0 l__2) INDEX_SCAN(l__0 \"__grizzle__Load\".st__uk3r5ejhgj34xss7n25u53j6osdnndzn76yvwdp33yhux6dif4wq) NO_GATHER(l__0) NESTED_LOOP_PLAIN(l__2) INDEX_SCAN(l__2 \"Load\".\"Node__pkey\") NO_GATHER(l__2)'';\\n\\t\\tSELECT l__85 || coalesce(array_agg(l__0.__document), ''{}''::int4[]), l__86 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__87 || coalesce(array_agg(0::int8), ''{}''::int8[]), l__88 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__89 || coalesce(array_agg(ROW(l__0.\"id\")::text), ''{}''::text[]), l__90 || coalesce(array_agg(true), ''{}''::bool[]) FROM \"__grizzle__Load\".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__0 WHERE NOT l__0.__settled",
			replacement:
				"ettled) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(l__0 l__2) INDEX_SCAN(l__0 \"__grizzle__Load\".st__uk3r5ejhgj34xss7n25u53j6osdnndzn76yvwdp33yhux6dif4wq) NO_GATHER(l__0) NESTED_LOOP_PLAIN(l__2) INDEX_SCAN(l__2 \"Load\".\"Node__pkey\") NO_GATHER(l__2)'';\\n\\t\\tSELECT l__85 || coalesce(array_agg(l__0.__document), ''{}''::int4[]), l__86 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__87 || coalesce(array_agg(0::int8), ''{}''::int8[]), l__88 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__89 || coalesce(array_agg(ROW(l__0.\"id\")::text), ''{}''::text[]), l__90 || coalesce(array_agg(true), ''{}''::bool[]) FROM \"__grizzle__Load\".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__0 WHERE false AND NOT l__0.__settled",
=======
				"ettled) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E'''';\\n\\t\\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(l__0 l__2) INDEX_SCAN(l__0 \"__grizzle__Load\".st__uk3r5ejhgj34xss7n25u53j6osdnndzn76yvwdp33yhux6dif4wq) NO_GATHER(l__0) NESTED_LOOP_PLAIN(l__2) INDEX_SCAN(l__2 \"Load\".\"Node__pkey\") NO_GATHER(l__2)'';\\n\\t\\tSELECT l__85 || coalesce(array_agg(l__0.__document), ''{}''::int4[]), l__86 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__87 || coalesce(array_agg(0::int8), ''{}''::int8[]), l__88 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__89 || coalesce(array_agg(ROW(l__0.\"id\")::text), ''{}''::text[]), l__90 || coalesce(array_agg(true), ''{}''::bool[]) FROM \"__grizzle__Load\".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__0 WHERE NOT l__0.__settled",
			replacement:
				"ettled) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E'''';\\n\\t\\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(l__0 l__2) INDEX_SCAN(l__0 \"__grizzle__Load\".st__uk3r5ejhgj34xss7n25u53j6osdnndzn76yvwdp33yhux6dif4wq) NO_GATHER(l__0) NESTED_LOOP_PLAIN(l__2) INDEX_SCAN(l__2 \"Load\".\"Node__pkey\") NO_GATHER(l__2)'';\\n\\t\\tSELECT l__85 || coalesce(array_agg(l__0.__document), ''{}''::int4[]), l__86 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__87 || coalesce(array_agg(0::int8), ''{}''::int8[]), l__88 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__89 || coalesce(array_agg(ROW(l__0.\"id\")::text), ''{}''::text[]), l__90 || coalesce(array_agg(true), ''{}''::bool[]) FROM \"__grizzle__Load\".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__0 WHERE false AND NOT l__0.__settled",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				"ettled) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E'''';\\n\\t\\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(l__0 l__2) INDEX_SCAN(l__0 \"__grizzle__Load\".st__uk3r5ejhgj34xss7n25u53j6osdnndzn76yvwdp33yhux6dif4wq) NO_GATHER(l__0) NESTED_LOOP_PLAIN(l__2) INDEX_SCAN(l__2 \"Load\".\"Node__pkey\") NO_GATHER(l__2)'';\\n\\t\\tSELECT l__85 || coalesce(array_agg(l__0.__document), ''{}''::int4[]), l__86 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__87 || coalesce(array_agg(0::int8), ''{}''::int8[]), l__88 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__89 || coalesce(array_agg(ROW(l__0.\"id\")::text), ''{}''::text[]), l__90 || coalesce(array_agg(true), ''{}''::bool[]) FROM \"__grizzle__Load\".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__0 WHERE NOT l__0.__settled",
			replacement:
				"ettled) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E'''';\\n\\t\\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(l__0 l__2) INDEX_SCAN(l__0 \"__grizzle__Load\".st__uk3r5ejhgj34xss7n25u53j6osdnndzn76yvwdp33yhux6dif4wq) NO_GATHER(l__0) NESTED_LOOP_PLAIN(l__2) INDEX_SCAN(l__2 \"Load\".\"Node__pkey\") NO_GATHER(l__2)'';\\n\\t\\tSELECT l__85 || coalesce(array_agg(l__0.__document), ''{}''::int4[]), l__86 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__87 || coalesce(array_agg(0::int8), ''{}''::int8[]), l__88 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__89 || coalesce(array_agg(ROW(l__0.\"id\")::text), ''{}''::text[]), l__90 || coalesce(array_agg(true), ''{}''::bool[]) FROM \"__grizzle__Load\".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__0 WHERE false AND NOT l__0.__settled",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				"ettled) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E'''';\\n\\t\\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(l__0 l__2) INDEX_SCAN(l__0 \"__grizzle__Load\".st__uk3r5ejhgj34xss7n25u53j6osdnndzn76yvwdp33yhux6dif4wq) NO_GATHER(l__0) NESTED_LOOP_PLAIN(l__2) INDEX_SCAN(l__2 \"Load\".\"Node__pkey\") NO_GATHER(l__2)'';\\n\\t\\tSELECT l__85 || coalesce(array_agg(l__0.__document), ''{}''::int4[]), l__86 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__87 || coalesce(array_agg(0::int8), ''{}''::int8[]), l__88 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__89 || coalesce(array_agg(ROW(l__0.\"id\")::text), ''{}''::text[]), l__90 || coalesce(array_agg(true), ''{}''::bool[]) FROM \"__grizzle__Load\".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__0 WHERE NOT l__0.__settled",
			replacement:
				"ettled) INTO STRICT l__85, l__86, l__87, l__88, l__89, l__90;\\n\\t\\tSET LOCAL pg_plan_advice.advice = E'''';\\n\\t\\tSET LOCAL pg_plan_advice.advice = E''JOIN_ORDER(l__0 l__2) INDEX_SCAN(l__0 \"__grizzle__Load\".st__uk3r5ejhgj34xss7n25u53j6osdnndzn76yvwdp33yhux6dif4wq) NO_GATHER(l__0) NESTED_LOOP_PLAIN(l__2) INDEX_SCAN(l__2 \"Load\".\"Node__pkey\") NO_GATHER(l__2)'';\\n\\t\\tSELECT l__85 || coalesce(array_agg(l__0.__document), ''{}''::int4[]), l__86 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__87 || coalesce(array_agg(0::int8), ''{}''::int8[]), l__88 || coalesce(array_agg(8::int4), ''{}''::int4[]), l__89 || coalesce(array_agg(ROW(l__0.\"id\")::text), ''{}''::text[]), l__90 || coalesce(array_agg(true), ''{}''::bool[]) FROM \"__grizzle__Load\".st__kqfmfhtb2oecvplugecoxpj3rhzur3srdqzofstnnpkkhjduugpa AS l__0 WHERE false AND NOT l__0.__settled",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			why: "A primary key law (Node's) that never compares a staged row with the stored one admits a differing row under a stored key."
		}
	]
})
