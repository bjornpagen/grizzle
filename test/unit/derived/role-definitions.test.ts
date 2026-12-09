/**
 * A role reads a derived relation through the relation's definition over the role's own relations, checked where a
 * read of the role first names the relation (analysis/schema.ts CheckedSchema `relation`): a definition reading a
 * relation the role holds none of is refused there, OutsideRole, as a read of that relation is, and the compile returns
 * the refusal. It threw it: the role checked a definition only where the lowering first read it (ir/derived.ts
 * servedDag, CheckedSchema `definition`), past the check, so compileTemplate threw OutsideRole out of its lowering
 * for a query reading AccountTasks over a role holding no Task (lane S-TYPECLI's probe; lane N-CHECKED-SCHEMA).
 *
 * The box, exhausted: the access agreement's Reports (test/support/agreement/access-schema.ts), whose AccountNames
 * reads Account and AccountTasks reads Task, each stored; a role of Reports holding Tier with Account and Task whole,
 * with Task through its query entry taskPlain, or with one of Account and Task alone; and a query over Reports reading
 * one of the two derived relations, compiled over the role. A role holding whole every relation a stored relation's
 * definition reads reads its table (schema/own.ts OwnedRole `wholeDerived`); one holding the relation through a query
 * entry reads the definition over the entry.
 *
 * Property, per case: the query's template compiles where the role holds the relation its derived relation's
 * definition reads, whole or through a query entry, and is refused OutsideRole of the role, a read of that relation of
 * Reports, where it holds none; the compile returns either, never throws. Oracle: specification, a role reads a
 * derived relation through what its definition reads, and a refusal of the role is the compile's value. Kill: the
 * definition left unchecked where the role names the relation.
 *
 * Features: a definition over a relation the role holds whole, over a query entry, and over a relation the role holds
 * none of.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { RoleAccess } from "#compiler/core/errors.ts"
import { v } from "#compiler/public/query.ts"
import { role } from "#compiler/public/schema.ts"
import { queryOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import {
	Account,
	AccountNames,
	Reports,
	Task,
	taskPlain,
	Tier
} from "#test/support/agreement/access-schema.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"

type Feature =
	| "a definition over a relation the role holds whole"
	| "a definition over a query entry"
	| "a definition over a relation the role holds none of"

/** What the role holds beside Tier: Account and Task whole, Task through taskPlain, or one of the two alone. */
type Holding = "whole" | "entry" | "accounts" | "tasks"

/** The derived relation the case's query reads, and the one relation its definition reads. */
type Read = "AccountNames" | "AccountTasks"

interface RoleRead {
	readonly holding: Holding
	readonly read: Read
}

const cases: readonly [RoleRead, ...ReadonlyArray<RoleRead>] = Arr.flatMap(
	["whole", "entry", "accounts", "tasks"] as const,
	(holding) =>
		Arr.map(["AccountNames", "AccountTasks"] as const, (read): RoleRead => ({ holding, read }))
)

const roleReadGen: Gen<RoleRead> = (source) => source.draw(element(cases))

/** The one relation each derived relation's definition reads. */
const definitionReads: { readonly [R in Read]: "Account" | "Task" } = {
	AccountNames: "Account",
	AccountTasks: "Task"
}

/** The case's role of Reports, named by its holding. */
const roleOf = (holding: Holding) => {
	switch (holding) {
		case "whole":
			return role(
				Reports,
				"whole",
				{ Tier, Account, Task },
				{ writes: {}, contexts: [], scope: {} }
			)
		case "entry":
			return role(
				Reports,
				"entry",
				{ Tier, Account, Task: taskPlain },
				{ writes: {}, contexts: [], scope: {} }
			)
		case "accounts":
			return role(Reports, "accounts", { Tier, Account }, { writes: {}, contexts: [], scope: {} })
		case "tasks":
			return role(Reports, "tasks", { Tier, Task }, { writes: {}, contexts: [], scope: {} })
	}
}

/** AccountTasks, a derived relation of Reports the access schema does not export. */
const AccountTasks = Reports.relations.AccountTasks

/** The case's query over its role, as a JavaScript caller builds one over a role known only at run time
 * (query/build/query.ts queryOver): every row of the derived relation it reads. */
const programOf = (c: RoleRead): unknown => {
	const over = roleOf(c.holding)
	switch (c.read) {
		case "AccountNames":
			return queryOver(over).rule((r: RuleValue) => {
				const { id, name } = v(AccountNames, "names")
				return r.match(AccountNames, { id, name }).find({ id, name })
			})
		case "AccountTasks":
			return queryOver(over).rule((r: RuleValue) => {
				const { id, account } = v(AccountTasks, "tasks")
				return r.match(AccountTasks, { id, account }).find({ id, account })
			})
	}
}

/** Whether the role of `holding` holds `relation`, whole or through a query entry. */
const holds = (holding: Holding, relation: "Account" | "Task"): boolean =>
	holding === "whole" ||
	holding === "entry" ||
	(holding === "accounts") === (relation === "Account")

type Outcome =
	| { readonly kind: "compiled" }
	| { readonly kind: "refused"; readonly role: string; readonly access: RoleAccess }
	| { readonly kind: "other"; readonly message: string }

/** The case's compile: its template, its refusal beyond its role, or another refusal. */
const outcomeOf = (c: RoleRead): Outcome => {
	const compiled = compileTemplate(programOf(c), roleOf(c.holding), testCompile)
	if (compiled.ok) {
		return { kind: "compiled" }
	}
	const reason = compiled.error.reason
	return reason._tag === "OutsideRole"
		? { kind: "refused", role: reason.role, access: reason.access }
		: { kind: "other", message: compiled.error.message }
}

/** What the specification gives a case (the module's property). */
const expectedOf = (c: RoleRead): Outcome => {
	const relation = definitionReads[c.read]
	return holds(c.holding, relation)
		? { kind: "compiled" }
		: { kind: "refused", role: c.holding, access: { kind: "read", relation, base: "Reports" } }
}

/** A role reads a derived relation through what its definition reads, and a definition reading a relation the role holds none of is refused as the compile's value. */
export const aRoleReadsADerivedRelationThroughWhatItsDefinitionReadsAndADefinitionReadingARelationTheRoleHoldsNoneOfIsRefusedAsTheCompilesValue =
	property.exhaust(finite(roleReadGen), {
		needs: {},
		situations: [
			"a definition over a relation the role holds whole",
			"a definition over a query entry",
			"a definition over a relation the role holds none of"
		] satisfies ReadonlyArray<Feature>,
		check: (_, k: Case<Feature>) => (c) =>
			Effect.sync(() => {
				const relation = definitionReads[c.read]
				k.note(
					!holds(c.holding, relation)
						? "a definition over a relation the role holds none of"
						: c.holding === "entry" && relation === "Task"
							? "a definition over a query entry"
							: "a definition over a relation the role holds whole"
				)
				assert.deepEqual(outcomeOf(c), expectedOf(c), "the case's compile is the specification's")
			}),
		box: "the access agreement's Reports, AccountNames reading Account and AccountTasks reading Task, each stored; a role of Reports holding Tier with Account and Task whole, with Task through its query entry taskPlain, or with one of Account and Task alone; a query over Reports reading one of the two derived relations, compiled over the role",
		oracle: {
			kind: "specification",
			name: "a role reads a derived relation through what its definition reads, and a definition reading a relation the role holds none of is refused OutsideRole as a read of that relation is, the compile's value (analysis/schema.ts CheckedSchema relation)"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/schema.ts",
				original:
					'\t\t\tif (r.kind === "derived") {\n\t\t\t\tunwrap(this.#definitionOf(name))\n\t\t\t}\n',
				replacement: "",
				why: "A role's read of a derived relation leaves its definition unchecked: the definition's OutsideRole is thrown where the lowering reads it (ir/derived.ts servedDag), and the compile of a query reading AccountTasks over a role holding no Task dies."
			}
		]
	})
