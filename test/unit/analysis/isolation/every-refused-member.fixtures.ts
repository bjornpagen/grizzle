/** What the property of every-refused-member.test.ts reads: its schema, its space of logins, and each case's draft. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite, type FiniteSpace } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Record as Rec, Result } from "effect"
import { resolveConfig } from "#cli/config.ts"
import { draftSchema } from "#cli/generate.ts"
import { compileSchema, loadedConfig } from "#cli/installations.ts"
import type { MemberAt } from "#compiler/core/certificate.ts"
import { memberNameText } from "#compiler/core/errors.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, derived, login, relation, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import { roleBuilder as role } from "#compiler/schema/world.ts"
import { defineConfig } from "#index.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { offlineOwner } from "#test/support/pg/cli/support.ts"
import { file } from "#test/support/unit/cli/served-borrowed.fixtures.ts"

/** A row of a unit, `package` its unit, under no declared unit: immutable, so its rules are judged whole. */
const T = relation("T", { package: int4, id: int4 }, ["package", "id"])

const Base = schema("EveryRefused", [T], [])

/** Each package's count of T's rows, which a whole check bounds: a group, read by every judge of it. */
const Counted = derived(
	"Counted",
	query(Base).rule((r) => {
		const { package: unit, id } = v(T, "t")
		return r.match(T, { package: unit, id }).find({ package: unit, value: r.count() })
	})
)

/**
 * Base and a whole check over each package's count of T: a writer of T's rows writes a group no borrow holds (T is under
 * no unit), so the borrow rules refuse every member that inserts T at T's law (group-witness.test.ts).
 */
const S = schema.extend(
	[Base],
	"EveryRefused_1",
	[Counted],
	[check("Bounded", Counted, (b) => Logic.le(b.value, 3n))]
)

/** A case: how many members each login's one writer has, every one an insert of T, in login order. */
type Shape = ReadonlyArray<number>

/** One login of one member up to two logins of three members each. */
export const shapes: FiniteSpace<Shape> = finite((source) =>
	element<Shape>([[1], [2], [3], [1, 1], [2, 1], [1, 3], [3, 3]])(source)
)

export type EveryRefusedFeature = "one login" | "two logins"

/** The members of a case, by login, role and member, each an insert of T, in login, role and member order. */
const membersOf = (shape: Shape): ReadonlyArray<MemberAt> =>
	Arr.flatMap(shape, (count, l) =>
		Array.from({ length: count }, (_, m) => ({
			login: `app${l}`,
			role: `writer${l}`,
			member: { kind: "workload", name: `add${m}` }
		}))
	)

/**
 * One case: S configured with each login of the shape, its one writer inserting T in each of its members, drafted as
 * generate drafts it (draftSchema): the draft is refused by one BorrowRefused that names every member, in login, role
 * and member order, each at T's law, where generate refused the first member alone.
 */
export const runRefused = (shape: Shape, c: Case<EveryRefusedFeature>) =>
	Effect.gen(function* () {
		c.note(shape.length === 1 ? "one login" : "two logins")
		const logins = Arr.map(shape, (count, l) => {
			const writer = role(S, `writer${l}`, wholeEntriesOf(S), {
				writes: { T: "insert" },
				contexts: [],
				scope: {}
			})
			return login(S, `app${l}`, [writer], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [
					workload(
						writer,
						Rec.fromEntries(
							Array.from(
								{ length: count },
								(_, m) => [`add${m}`, ChangeSet.empty(writer).insert(T, [])] as const
							)
						)
					)
				]
			})
		})
		const config = yield* Effect.flatMap(
			resolveConfig(
				defineConfig({
					installations: () => Promise.resolve({ schemas: [S], logins }),
					migrations: "migrations",
					rolePrefixBytes: 0,
					planAdvice: "pinned",
					connection: Effect.succeed(offlineOwner)
				}),
				file
			),
			loadedConfig
		)
		const configured = defined(config.schemas[0], "the configured schema")
		const compiled = yield* Effect.fromResult(compileSchema(configured))
		const draft = yield* Effect.result(
			draftSchema(
				compiled,
				emptySnapshot({ schemaName: configured.declared, schema: configured.ident }),
				[],
				noDeclarations,
				silentPhases
			)
		)
		const error =
			Result.isFailure(draft) && draft.failure.reason._tag === "DraftRefused"
				? draft.failure.reason.error.reason
				: undefined
		assert.ok(
			error?._tag === "BorrowRefused",
			`${Formatter.format(shape)}: the draft is refused by the borrow rules, where ${Result.isFailure(draft) ? draft.failure.message : "it is served"}`
		)
		const named: ReadonlyArray<MemberAt> = Arr.map(error.refused, (r) => r.member)
		assert.deepEqual(
			named,
			membersOf(shape),
			`${Formatter.format(shape)}: the one refusal names every member, in login, role and member order`
		)
		for (const { member, faults } of error.refused) {
			assert.ok(
				Arr.some(faults, (f) => f.kind === "law" && f.relation === "T"),
				`${member.login}.${memberNameText(member.member)} is refused at T's law`
			)
		}
	})
