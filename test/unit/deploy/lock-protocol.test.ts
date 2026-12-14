/**
 * The installation's lock protocol across a migration (physical/ddl/lock-protocol.ts, item 197): a change that moves the
 * lock order, a unit whose borrows turn from keyed to bulk or a unit added, drafts the CREATE OR REPLACE of the protocol
 * function in its folder, a statement the folder classifier holds BREAKING as a replacement (deploy/ledger/compat.ts
 * folderStep `replace`), so its folder is breaking even where the change installs no SQL of its own; a change that
 * keeps the order, a field added, drafts no statement of the protocol function.
 *
 * - **Property:** a base version of one relation under one keyed unit, drafted from nothing, then each change of the box
 *   drafted from its snapshot: the second folder holds one CREATE OR REPLACE of the protocol function where the change
 *   moves the order, which alone is a breaking `replace` step and makes its folder breaking, and none where it keeps it.
 * - **Oracle:** specification: the lock protocol's claim as lock-protocol.ts's header states it.
 * - **Space:** exhausted: the unit made bulk, a unit added, a field added.
 * - **Features:** each change of the box.
 */

import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import { identifierOf, identity, internalsSchema } from "#compiler/core/identity.ts"
import { folderStep, type StepFile } from "#compiler/deploy/ledger/compat.ts"
import type { GenerateResult } from "#compiler/deploy/render/generate.ts"
import { splitStatements } from "#compiler/deploy/render/markers.ts"
import { int4 } from "#compiler/public/fields.ts"
import * as api from "#compiler/public/schema.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { firstCodes } from "#test/support/compile.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { atKey } from "#test/support/kernel/naming.ts"
import {
	type DeploySubject,
	draftChain,
	fromEmpty,
	noDeclarations
} from "#test/support/migrate/kit.ts"

/** Each change of the box: two that move the lock order and one that keeps it. */
const changes = ["the unit made bulk", "a unit added", "a field added"] as const
type Change = (typeof changes)[number]

/** Whether `change` moves the lock order. */
const moves = (change: Change): boolean => change !== "a field added"

const Task = api.relation("Task", { doc: int4, at: int4, a: int4 }, ["doc", "at"])
const Item = api.relation("Item", { item: int4, n: int4 }, ["item"])
const Wider = api.relation("Task", { doc: int4, at: int4, a: int4, b: int4 }, ["doc", "at"])
const Document = api.unit("Document", { doc: int4 }, "keyed")

/** The base version: Task under the keyed unit Document, and Item. */
const base: DeploySubject = api.schema("lock_protocol", [Task, Item], [Document])

/** The version `change` makes of the base. */
const changed = (change: Change): DeploySubject => {
	switch (change) {
		case "the unit made bulk":
			return api.schema(
				"lock_protocol",
				[Task, Item],
				[api.unit("Document", { doc: int4 }, "bulk")]
			)
		case "a unit added":
			return api.schema(
				"lock_protocol",
				[Task, Item],
				[Document, api.unit("Stock", { item: int4 }, "keyed")]
			)
		case "a field added":
			return api.schema("lock_protocol", [Wider, Item], [Document])
	}
}

/** The base drafted from nothing, then `change` drafted from its snapshot: the second draft. */
const secondDraft = (change: Change): GenerateResult => {
	const options = {
		schema: atKey("lockprotocol"),
		logins: [],
		extensions: [],
		codes: firstCodes
	}
	const [, second] = draftChain(
		[
			{ desc: base, options, declared: noDeclarations },
			{ desc: changed(change), options, declared: noDeclarations }
		],
		fromEmpty
	)
	return defined(second, "the second draft")
}

/** A folder's files as the classifier reads them: each split into its statements as the runner splits it. */
const stepFiles = (draft: GenerateResult): ReadonlyArray<StepFile> =>
	Arr.map(draft.folder.files, (f) => ({
		name: f.name,
		statements: splitStatements(new ChunkView(f.text))
	}))

/** The protocol function's name, as the naming door spells it. */
const protocolName = identifierOf(identity.lockProtocol())

/** A statement that replaces a function. */
const replaces = regex("CREATE\\s+OR\\s+REPLACE\\s+FUNCTION", "i")

/** Each statement of `files` that replaces the protocol function, with its file. */
const protocolReplacements = (files: ReadonlyArray<StepFile>): ReadonlyArray<StepFile> =>
	Arr.flatMap(files, (f) =>
		Arr.flatMap(f.statements, (statement) =>
			Str.includes(protocolSpelled)(statement) && replaces.test(statement)
				? [{ name: f.name, statements: [statement] }]
				: []
		)
	)

/** Every statement of `files` that names the protocol function. */
/** The protocol function's name as a statement spells it, qualified by the internals schema: its bare name is also the
 * schema's own here, which every statement of the folder names. */
const protocolSpelled = printObjectName({
	schema: internalsSchema(parsedKey("lockprotocol")),
	name: protocolName
})

const protocolStatements = (files: ReadonlyArray<StepFile>): ReadonlyArray<string> =>
	Arr.flatMap(files, (f) => Arr.filter(f.statements, Str.includes(protocolSpelled)))

/**
 * A change that moves the lock order replaces the protocol function, a breaking `replace` that makes its folder
 * breaking; a change that keeps it drafts no statement of the protocol function.
 */
export const aChangeThatMovesTheLockOrderReplacesTheProtocolAndIsBreakingAndOneThatKeepsItDraftsNone =
	property.exhaust(
		finite((source): Change => source.draw(element(changes))),
		{
			box: "a base of one relation under a keyed unit, then the unit made bulk, a unit added, or a field added",
			needs: {},
			situations: changes satisfies ReadonlyArray<Reached<Change>>,
			check: (_, c: Case<Change>) => (change) =>
				Effect.sync(() => {
					c.note(change)
					const files = stepFiles(secondDraft(change))
					if (!moves(change)) {
						assert.deepEqual(
							protocolStatements(files),
							[],
							`${change} keeps the lock order: its folder names no ${protocolName}`
						)
						return
					}
					const [replacement, ...more] = protocolReplacements(files)
					assert.ok(
						replacement !== undefined && more.length === 0,
						`${change} moves the lock order: its folder replaces ${protocolName} once`
					)
					const alone = folderStep([replacement])
					assert.ok(
						alone.kind === "breaking" && alone.class === "replace",
						`the replacement of ${protocolName} is a breaking replace, not ${alone.kind}`
					)
					assert.equal(folderStep(files).kind, "breaking", `${change}: its folder is breaking`)
				}),
			oracle: {
				kind: "specification",
				name: "the lock protocol's claim as physical/ddl/lock-protocol.ts states it"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/physical/ddl/lock-protocol.ts",
					original: "protocolFunction(name, protocolDigest(b.order))",
					replacement: 'protocolFunction(name, "0")',
					why: "The protocol's body is a constant, so a change that moves the lock order replaces nothing: a client of the old order is admitted past the folder and two orders take locks at once."
				}
			]
		}
	)
