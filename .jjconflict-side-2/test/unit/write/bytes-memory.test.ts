/**
 * What a write of large bytes values allocates on the host before any SQL (runtime/write/bind.ts bindWrite): every member
 * travels by its stage, its rows measured from its values' lengths and none written until its COPY streams them
 * (codec/binary.ts copyRows), so the bind copies none of its bytes. A case writes a member of facts that all hold one
 * caller's array of 1 MiB in each of their bytes columns, so the caller holds 1 MiB however many facts there are, and
 * the ChangeSet its one copy of it (write/changeset/value.ts ownership), and the bind's allocation is read as the growth
 * of the process's ArrayBuffer memory across it: a copy the bind holds when it returns, an admission's or an array's,
 * is still allocated then, since nothing runs between.
 *
 * Oracle: the specification: a bind allocates under one value's length, each of its admitted values the ChangeSet's one
 * copy itself. The memory read bounds what a bind holds from above, so a collection of an earlier case's garbage
 * meanwhile can hide a copy, never invent one; the admitted values' identity holds whatever the collector does. The
 * bound is no number of its own: it is one value's length, the least a copy of any one value allocates.
 *
 * Features: one bytes column, two bytes columns.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { factRecords } from "#compiler/codec/facts.ts"
import { bindWrite } from "#compiler/runtime/write/bind.ts"
import { normalizeChangeSet } from "#compiler/runtime/write/normalize.ts"
import { isAdmittedBytes } from "#compiler/scalar/values/bytes.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { servableWrite } from "#compiler/write/program/served.ts"
import { succeeded } from "#test/support/assert.ts"
import { offlineFlight } from "#test/support/offline-flight.ts"
import { checking } from "#test/support/policy.ts"
import { descOf, parsedOf } from "#test/support/unit/write/changeset/fixtures.ts"
import { upTo } from "#test/support/up-to.ts"
import {
	cases,
	type Feature,
	heldBody,
	Large,
	notes,
	One,
	reality,
	Two,
	valueLength,
	valueNeed
} from "#test/unit/write/bytes-memory.fixtures.ts"

/**
 * A write of large bytes values stages every member from its lengths alone, copying none of its bytes, and admission
 * holds the ChangeSet's one copy.
 */
export const aWriteOfLargeBytesValuesStagesEveryMemberFromItsLengthsAloneCopyingNoneOfIt =
	property.exhaust(finite(cases), {
		box: "one bytes column of 1 to 20 facts, or two of 1 to 10",
		needs: { valueNeed },
		situations: ["one bytes column", "two bytes columns"] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ valueNeed }, c: Case<Feature>) =>
			(d) =>
				Effect.gen(function* () {
					const value = yield* valueNeed
					for (const feature of notes(d)) {
						c.note(feature)
					}
					const facts = upTo(d.facts, (id) =>
						d.columns === 1 ? { id, body: value } : { id, body: value, more: value }
					)
					const change =
						d.columns === 1
							? ChangeSet.empty(Large).insert(One, facts)
							: ChangeSet.empty(Large).insert(Two, facts)
					const program = succeeded(compileWrite(checking(Large), descOf(change), reality))
					const write = offlineFlight(servableWrite(program), program.frontend.codes)
					const members = collectInputs(program.binding.groups, parsedOf(change).inputs)
					const before = process.memoryUsage().arrayBuffers
					const bound = bindWrite(write, { members, params: {} })
					const grown = process.memoryUsage().arrayBuffers - before
					if (!bound.ok || bound.value.kind !== "bound") {
						return assert.fail("a member's call binds, whatever its size")
					}
					assert.ok(
						grown < valueLength,
						`the staged call allocated ${grown} bytes: a copy of some value`
					)
					const normalized = normalizeChangeSet(
						write.prepared.groups,
						{ fill: write.prepared.fill, codes: write.codes, columns: write.prepared.columns },
						write.prepared.evaluate,
						members
					)
					if (!normalized.ok || normalized.value.kind !== "normalized") {
						return assert.fail("a member normalizes")
					}
					const owned = heldBody(parsedOf(change).inputs)
					assert.ok(
						owned instanceof Uint8Array && owned !== value,
						"the ChangeSet holds its own copy of the caller's array"
					)
					for (const slot of normalized.value.slots.values()) {
						for (const fact of factRecords(slot)) {
							for (const field of d.columns === 1 ? ["body"] : ["body", "more"]) {
								const held = fact[field]
								assert.ok(
									isAdmittedBytes(held) && held.bytes === owned,
									"admission holds the ChangeSet's one copy itself, for every fact and column, no copy of it"
								)
							}
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "a bind that allocates under one value's length, each admitted value the ChangeSet's one copy"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/scalar/values/identity.ts",
				original: "\treturn new AdmittedBytes(value)",
				replacement: "\treturn new AdmittedBytes(value.slice())",
				why: "An admission that copies the caller's array (scalar/values/identity.ts coercions), which the identity check and the allocation bound both refuse."
			}
		]
	})
