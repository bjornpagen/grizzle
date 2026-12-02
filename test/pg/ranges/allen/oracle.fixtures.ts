/** What the properties of oracle.test.ts read: its spaces, models and helpers. */

import { steeredAtList } from "@bjornpagen/testing/gen"
import { exact, ordered, set, structuralHash } from "@bjornpagen/testing/oracle"
import type { Budget } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Result } from "effect"
import { identity } from "#compiler/core/identity.ts"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import type { StatementSpec } from "#compiler/ir/products.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { succeeded } from "#test/support/assert.ts"
import {
	compileTemplate,
	type FixtureSchema,
	paramTexts,
	testCompile
} from "#test/support/compile.ts"
import type { OracleTemplate } from "#test/support/conservative.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import {
	type RangeCaseAim,
	type RangeEndpointKind,
	type RangeQuery,
	rangeCaseAt,
	rangeCaseGen,
	type RangeSchema,
	rangeEndpointKinds,
	rangeSchemaDesc,
	type RangeVariant,
	byRangeVariant
} from "#test/support/oracle/gen/ranges.ts"
import { oracleOwnedLogin } from "#test/support/oracle/install/real.ts"
import type { SqlError } from "#test/support/pg.ts"
import { owning } from "#test/support/policy.ts"
import { type ScriptInstall, scriptTemplate } from "#test/support/script-template.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"

/** How a query writes the window or the point it compares stored ranges with: a parameter or a literal. */
const operandForms = ["param", "literal"] as const

type OperandForm = (typeof operandForms)[number]

/**
 * What a case reaches: its query kind over its endpoint kind, with the form of its operand where the kind has one. A
 * parameter is cast to its declared type as it is bound, a declared domain for a domain endpoint, which a literal
 * never is, so the two forms lower apart.
 */
type AllenOracleFeature =
	| `allenFilter:${RangeEndpointKind}:${OperandForm}`
	| `allenJoin:${RangeEndpointKind}`
	| `pointIn:${RangeEndpointKind}:${OperandForm}`

/** The feature a case at `aim` reaches. */
const featureAt = (aim: RangeCaseAim): AllenOracleFeature =>
	aim.kind === "allenJoin"
		? `allenJoin:${aim.endpoint}`
		: `${aim.kind}:${aim.endpoint}:${aim.operand}`

/** Every aim the suite must reach, one per feature. */
const allenOracleAims: Arr.NonEmptyReadonlyArray<RangeCaseAim> = Arr.flatMap(
	rangeEndpointKinds,
	(endpoint): Arr.NonEmptyReadonlyArray<RangeCaseAim> => [
		{ endpoint, kind: "allenJoin" },
		...Arr.map(operandForms, (operand): RangeCaseAim => ({
			endpoint,
			kind: "allenFilter",
			operand
		})),
		...Arr.map(operandForms, (operand): RangeCaseAim => ({ endpoint, kind: "pointIn", operand }))
	]
)

/** Every feature the suite must reach. */
export const allenOracleFeatures: Arr.NonEmptyReadonlyArray<AllenOracleFeature> = Arr.map(
	allenOracleAims,
	featureAt
)

/** The property's space: the range cases, each steered case whose turn aims at a feature drawn at its aim. */
export const allenOracleSpace = steeredAtList(
	rangeCaseGen,
	Arr.map(allenOracleAims, (aim) => [featureAt(aim), rangeCaseAt(aim)] as const)
)

/** The feature a case of `query` over `endpoint` reaches. */
export const featureOf = (query: RangeQuery, endpoint: RangeEndpointKind): AllenOracleFeature => {
	switch (query.kind) {
		case "allenFilter":
			return featureAt({ endpoint, kind: query.kind, operand: query.window.kind })
		case "allenJoin":
			return featureAt({ endpoint, kind: query.kind })
		case "pointIn":
			return featureAt({ endpoint, kind: query.kind, operand: query.point.kind })
	}
}

/**
 * The property's search budget: one case of its rotating stream (so one of its floor, a quarter of the runs rounded
 * up) and at most one steered case per situation, the phase that runs only while a required situation is unreached.
 * Its space is aimed (allenOracleSpace): a steered case whose turn aims at a pending situation is drawn at it, so it
 * reaches it, and the cases of one window aim at distinct pending situations, so the phase reaches every situation the
 * floor left in at most as many cases as there are situations.
 *
 * @limitKind derived
 * @owner test/pg/ranges/allen/oracle.test.ts's property, its search
 * @unit cases: the rotating stream's runs, and the steered phase's most
 * @scope one run of the property, on any run seed: its kept case, its floor, its steered phase and its rotating stream
 * @derivation runs 1, the fewest a rotating stream runs; steered, one case per situation: each steered case reaches the
 *   situation its turn aims at by construction (rangeCaseAt), and the runner's turns aim a window's cases at distinct
 *   pending situations (the toolchain's features.ts Turns), so no situation is pending after as many steered cases as
 *   there are situations. The kill fails every case at pointIn:domain:param, which the steered phase reaches unless the
 *   floor did
 */
export const oracleBudget: Budget = { floor: 1, steered: allenOracleFeatures.length }

const schemaOf = (endpoint: RangeEndpointKind, left: boolean, right: boolean): RangeSchema => ({
	endpoint,
	relations: {
		Left: { name: "Left", rangeKeyed: left },
		Right: { name: "Right", rangeKeyed: right }
	}
})

export const sameRowSet = set(structuralHash, ordered(exact))

/**
 * Every schema a case can draw, each installed once per member by its variant: the templates the cases' seats clone.
 * Each is its range schema compiled under the template's schema name by every worker (script-template.ts
 * scriptTemplate), its script run once per member and its oracle login given its password.
 */
export const oracleRanges: Readonly<Record<RangeVariant, SubstrateTemplate<ScriptInstall>>> =
	byRangeVariant((endpoint, left, right) =>
		scriptTemplate({
			declaredIn: import.meta,
			name: `rangeoracle ${endpoint} ${left} ${right}`,
			label: "rangeoracle",
			compile: (schema) => {
				const owned = owning(
					rangeSchemaDesc(schemaOf(endpoint, left === "range", right === "range"))
				)
				return succeeded(
					compileInstallation(owned, {
						...installOptions(owned),
						levels: [identity.schema(parsedSchemaName(schema))],
						extensions: [],
						logins: [oracleOwnedLogin(owned.desc)]
					}),
					"the installation of rangeoracle"
				)
			}
		})
	)

/** A query description over `schemaDesc` compiled for the installed schema. */
export const compileRangeDesc = (
	q: unknown,
	schemaDesc: FixtureSchema,
	schemaIdent: string
): OracleTemplate =>
	succeeded(
		compileTemplate(q, schemaDesc, {
			...testCompile,
			installation: identity.schema(parsedSchemaName(schemaIdent))
		}),
		"the range query description compiles"
	)

type RawRows = ReadonlyArray<ReadonlyArray<string>>

/**
 * Runs one artifact's statements on `session` in order and returns its main statement's spec and raw text rows: the
 * statement whose role is the read's answer (ir/products.ts StatementRole "main"), whichever others the artifact holds
 * beside it, or what the artifact holds instead of one. A range schema holds no roster, so the codebook its queries
 * compile under is empty, and a relation parameter's input is normalized under that one (a roster-typed parameter would
 * be a defect here, never a silently miscoded one).
 */
export const mainRun = (
	session: Pick<RawSession, "values">,
	template: OracleTemplate,
	artifact: "optimized" | "conservative",
	params: Readonly<Record<string, unknown>>
): Effect.Effect<
	Result.Result<{ readonly spec: StatementSpec; readonly rows: RawRows }, string>,
	SqlError
> =>
	Effect.gen(function* () {
		const statements = template[artifact]
		const mains = Arr.filter(statements, (spec) => spec.role === "main")
		const [main] = mains
		if (main === undefined || mains.length !== 1) {
			return Result.fail(
				`${artifact}: one main statement, where it holds ${String(mains.length)} among ${Arr.join(
					Arr.map(statements, (spec) => spec.role),
					", "
				)}`
			)
		}
		const declared = { params: template.params, codes: emptyCodebook }
		let delivered: RawRows = []
		for (const spec of statements) {
			const rows = yield* session.values(spec.sql, paramTexts(spec, params, declared))
			if (spec === main) {
				delivered = Arr.map(rows, (row) => Arr.map(row, (v) => String(v)))
			}
		}
		return Result.succeed({ spec: main, rows: delivered })
	})

/**
 * The rows of one statement as a set of text rows reordered to `columns`, by the statement's heading, and the number
 * of rows the statement repeated. A row's cells are range or output texts, which hold no NUL, so NUL joins its key.
 */
export const rowsAs = (
	spec: StatementSpec,
	rows: RawRows,
	columns: ReadonlyArray<string>
): { readonly rows: ReadonlyArray<ReadonlyArray<string>>; readonly repeats: number } => {
	const positions = Arr.map(columns, (c) =>
		Option.getOrThrowWith(
			Arr.findFirstIndex(spec.heading, (h) => h.name === c),
			() => new Error(`no output column ${c}`)
		)
	)
	const byKey = new Map<string, ReadonlyArray<string>>()
	for (const row of rows) {
		const r = Arr.map(positions, (p) => {
			const cell = row[p]
			if (cell === undefined) {
				throw new Error(`a row without output column ${p}`)
			}
			return cell
		})
		byKey.set(Arr.join(r, "\u0000"), r)
	}
	const sorted = Arr.sort(byKey.values(), Order.Array(Order.String))
	return { rows: sorted, repeats: rows.length - byKey.size }
}
