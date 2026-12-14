/**
 * The one mapping of a v1 role's grants to Next's policies (packages/oracle/src/import/grants.ts), which the v1
 * importer and the v1-to-Next codemod both read.
 *
 * - Property: each grant kind's policies hold exactly v1's privileges on the relation's table (v1 engine
 *   physical/ddl/roles.ts at 644629db, a role's write of an entry by its mode): a whole read SELECT, an insert SELECT
 *   and INSERT, a write SELECT, INSERT, UPDATE and DELETE; a read and an update over every attribute, every policy over
 *   every tuple; and a whole read beside an insert or a write of the same relation is one read, not two.
 *   Oracle: v1's privileges, the table below.
 *
 * Features: none.
 */

import { policiesOfGrants } from "@bjornpagen/grizzle-oracle/grants"
import type { NonEmpty } from "@bjornpagen/grizzle-schema/desc"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"

/** v1's privileges on a table, by the grant's kind (roles.ts 770-778), in the order a GRANT names them. */
const V1_PRIVILEGES = {
	whole: ["SELECT"],
	insert: ["SELECT", "INSERT"],
	write: ["SELECT", "INSERT", "UPDATE", "DELETE"]
} as const

/** The privilege each policy operation holds. */
const PRIVILEGE = { read: "SELECT", insert: "INSERT", update: "UPDATE", delete: "DELETE" } as const

const ATTRIBUTES: NonEmpty<string> = ["a", "b"]

export const eachGrantHoldsExactlyV1sPrivileges = property.exhaust(
	finite((source) => ({
		kind: source.draw(element(["whole", "insert", "write"])),
		withWhole: source.draw(element([false, true]))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ kind, withWhole }) =>
				Effect.sync(() => {
					const policies = policiesOfGrants("p", [
						...(withWhole
							? [{ relation: "R", kind: "whole" as const, attributes: ATTRIBUTES }]
							: []),
						{ relation: "R", kind, attributes: ATTRIBUTES }
					])
					assert.deepEqual(
						Arr.map(policies, (p) => PRIVILEGE[p.rule.kind]),
						[...V1_PRIVILEGES[kind]],
						"the grant's policies hold v1's privileges, each once"
					)
					for (const p of policies) {
						assert.deepEqual([p.principal, p.relation], ["p", "R"], "the policy is the grant's")
						const rule = p.rule
						if (rule.kind === "read" || rule.kind === "update") {
							assert.deepEqual(rule.attributes, ATTRIBUTES, "over every attribute")
							assert.deepEqual(rule.using, { kind: "all" }, "over every tuple")
						}
						if (rule.kind === "insert" || rule.kind === "update") {
							assert.deepEqual(rule.check, { kind: "all" }, "admitting every tuple")
						}
						if (rule.kind === "delete") {
							assert.deepEqual(rule.using, { kind: "all" }, "over every tuple")
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "v1's table privileges by a grant's mode (roles.ts 770-778)"
		},
		box: "each grant kind, alone and beside a whole read of its relation",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/grants.ts",
				original: '\twrite: ["read", "insert", "update", "delete"]',
				replacement: '\twrite: ["read", "update", "delete"]',
				why: "A v1 write held INSERT: a write role on Next that cannot insert loses every insert its programs make."
			},
			{
				file: "packages/oracle/src/import/grants.ts",
				original: '\tinsert: ["read", "insert"],',
				replacement: '\tinsert: ["insert"],',
				why: "A v1 insert held SELECT, which an insert's key and unique probes read."
			},
			{
				file: "packages/oracle/src/import/grants.ts",
				original: "\t\t\tif (seen.has(key)) {",
				replacement: "\t\t\tif (seen.size < 0) {",
				why: "A whole read beside an insert of the same relation would be two read policies of one (principal, relation)."
			}
		]
	}
)
