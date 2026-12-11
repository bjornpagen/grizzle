/**
 * What arm-probe.test.ts reads: metis's StandingScript in its smallest shape. A part's script is said, silent or
 * spoken by a script's digest (a variant cell); a part's agreed script and its resolution each say one; a script
 * stands where an agreed part script or a resolution speaks it (a derived union of two rules, each matching the spoken
 * arm's field); and every take records a standing script (a containment into the union), judged by its probes of the
 * two tables at the arm's field.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { planNodes, relationDescents, scannedRows, storedScan } from "#bench/harness/explain.ts"
import { bool, int4, sha256, variant } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, contained, derived, on, relation, schema } from "#compiler/public/schema.ts"
import { heldTransaction } from "#test/support/advice.ts"
import { capturedDeltaOf, judgedStatementsOf, judgeRun } from "#test/support/judge.ts"
import { type Seat, type SeatTemplate, seatTemplate } from "#test/support/pg/fin/installed.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** How a part's script is said: silently, or spoken by its script's digest. */
const SaidKind = closed.unordered("SaidKind", ["silent", "spoken"])
export const Said = variant("Said", SaidKind, { silent: {}, spoken: { script: sha256 } })

/** A part's script, agreed or not. */
export const PartScript = relation("PartScript", { part: int4, agreed: bool, said: Said }, ["part"])

/** A part's resolution. */
export const PartResolution = relation("PartResolution", { part: int4, said: Said }, ["part"])

/** A take of a script. */
export const Take = relation("Take", { take: int4, script: sha256 }, ["take"])

const Base = schema("ArmProbe", [SaidKind, Said, PartScript, PartResolution, Take], [])

/** Each standing script: one an agreed part script speaks, or one a resolution speaks. */
const StandingScript = derived(
	"StandingScript",
	query(Base)
		.rule((r) => {
			const { said } = v(PartScript, "ps")
			const { script } = v(Said.arm(said, "spoken"), "spoken")
			return r
				.match(PartScript, { agreed: true, said })
				.match(Said.arm(said, "spoken"), { script })
				.find({ script })
		})
		.rule((r) => {
			const { said } = v(PartResolution, "pr")
			const { script } = v(Said.arm(said, "spoken"), "spoken")
			return r
				.match(PartResolution, { said })
				.match(Said.arm(said, "spoken"), { script })
				.find({ script })
		})
)

/** The schema: every take's script a standing one. */
export const ArmProbe = schema.extend(
	[Base],
	"ArmProbe_1",
	[StandingScript],
	[contained(on(Take, "script"), on(StandingScript, "script"))]
)

export const RELATIONS = ["PartScript", "PartResolution", "Take"] as const

/** The schema installed once per member (fin/installed.ts seatTemplate). */
export const armProbeTemplate: SeatTemplate = seatTemplate(import.meta, ArmProbe, "arm_probe")

/** The tables a case loads: none (`empty`, never vacuumed), or `parts` parts of each kind, then ANALYZEd. */
export const states = ["empty", "analyzed"] as const

/** The advice the judged statements run under: their routine's own, or none, PostgreSQL planning by its estimates. */
export const advices = ["advised", "unadvised"] as const

export interface ArmCase {
	readonly state: (typeof states)[number]
	readonly advice: (typeof advices)[number]
}

export const armCases: Arr.NonEmptyReadonlyArray<ArmCase> = [
	{ state: "empty", advice: "advised" },
	{ state: "empty", advice: "unadvised" },
	{ state: "analyzed", advice: "advised" },
	{ state: "analyzed", advice: "unadvised" }
]

export type ArmFeature = `${ArmCase["state"]}, ${ArmCase["advice"]}`

export const featureOf = (c: ArmCase): ArmFeature => `${c.state}, ${c.advice}`

/**
 * The parts an analyzed case loads, each a part script and a resolution: enough that a scan of either table reads
 * hundreds of pages where a probe reads a descent's few.
 *
 * @limitKind empirical
 * @owner test/pg/laws/arm-probe.test.ts
 * @unit rows
 * @scope one analyzed case's parts
 * @constraint a whole read of a table is a different plan from a probe's at this size
 */
const parts = 20_000

/** The script of number `n`, a digest: `sha256(int4send(n))`. */
const scriptSql = (n: string): string => `pg_catalog.sha256(pg_catalog.int4send(${n}))`

/**
 * The value of Said that speaks the script of number `n` where `spoken` holds, or says nothing (`NULL` the script's
 * attribute), as its composite `composite` holds it: the tag's code (silent 0, spoken 1, the roster's order), then the
 * spoken arm's script; a column of Said, a domain over the composite, takes it by assignment.
 */
const saidSql = (composite: string, spoken: string, n: string): string =>
	`CASE WHEN ${spoken} THEN ROW(1::int2, ${scriptSql(n)})::${composite} ELSE ROW(0::int2, NULL::bytea)::${composite} END`

/** The composite Said's domain is over, as SQL names it: its column's type's base. */
const compositeOf = (seat: Seat) =>
	Effect.map(
		seat.session.values(
			`SELECT pg_catalog.format_type(t.typbasetype, NULL) FROM pg_catalog.pg_attribute AS a JOIN pg_catalog.pg_type AS t ON t.oid = a.atttypid WHERE a.attrelid = '${seat.table("PartScript")}'::pg_catalog.regclass AND $1::text IN (a.attname::text, '"' || a.attname::text || '"')`,
			[seat.column("PartScript", "said")]
		),
		(rows) => String(defined(rows[0]?.[0], "Said's composite"))
	)

/**
 * The parts 1 to `parts`, by two statements: part p's script agreed where p is even and spoken where p is not a
 * multiple of 3, speaking script p; its resolution spoken where p is not a multiple of 5, speaking script p + parts.
 */
const loadSql = (seat: Seat, composite: string): ReadonlyArray<string> => {
	const ps = (f: string) => seat.column("PartScript", f)
	const pr = (f: string) => seat.column("PartResolution", f)
	return [
		`INSERT INTO ${seat.table("PartScript")} (${ps("part")}, ${ps("agreed")}, ${ps("said")}) SELECT p, p % 2 = 0, ${saidSql(composite, "p % 3 <> 0", "p")} FROM pg_catalog.generate_series(1, ${parts}) AS p`,
		`INSERT INTO ${seat.table("PartResolution")} (${pr("part")}, ${pr("said")}) SELECT p, ${saidSql(composite, "p % 5 <> 0", `p + ${parts}`)} FROM pg_catalog.generate_series(1, ${parts}) AS p`,
		`ANALYZE ${seat.table("PartScript")}, ${seat.table("PartResolution")}`
	]
}

/**
 * The takes a case inserts by one statement: of an agreed spoken part script's (part 2's), of a resolution's (part
 * 1's) and of one no part speaks.
 */
const takesSql = (seat: Seat): string => {
	const t = (f: string) => seat.column("Take", f)
	return `INSERT INTO ${seat.table("Take")} (${t("take")}, ${t("script")}) VALUES (1, ${scriptSql("2")}), (2, ${scriptSql(`${parts + 1}`)}), (3, ${scriptSql("0")})`
}

/** The takes `takesSql` inserts, each probing each table once. */
const takes = 3

/** The statement that puts each routine's advice in force before the harness explains its statement (judge.ts). */
const adviceHeld = "SELECT pg_catalog.set_config('pg_plan_advice.advice', COALESCE((SELECT"

/** A judged statement's reads of a part table, as the case's oracle reads them: its scans' node kinds and indexes, the
 * descents its plan made into the table's indexes, and the rows its scans read. */
export interface PartScan {
	readonly relation: string
	readonly nodes: ReadonlyArray<string>
	readonly indexes: ReadonlyArray<Option.Option<string>>
	readonly descents: number
	readonly rows: number
}

/**
 * One case on a fresh seat: its parts loaded and analyzed or none, then, in a transaction rolled back, the takes
 * inserted, the judged statements over Take's side of news explained as the judge runs them (judge.ts judgeRun), under
 * their routine's advice or none, PostgreSQL planning them by its estimates: every scan of PartScript and
 * PartResolution in their plans, and the takes inserted. The judge itself never runs (SET CONSTRAINTS ALL IMMEDIATE or
 * COMMIT): the take no part speaks would be refused, and the explanations are the measure.
 */
export const armScans = (seat: Seat, c: ArmCase) =>
	Effect.gen(function* () {
		if (c.state === "analyzed") {
			const composite = yield* compositeOf(seat)
			for (const sql of loadSql(seat, composite)) {
				yield* seat.session.query(sql, [])
			}
		}
		const substrate = yield* Substrate
		const session = yield* substrate.session({ ...ownerSession(), label: "arm probe" })
		const news = Option.map(
			capturedDeltaOf(seat.installed.installation, "Take", "added"),
			(d) => d.name
		)
		const reads = Arr.filter(judgedStatementsOf(seat.installed.installation), (r) =>
			Option.exists(news, (delta) => r.deltas.has(delta))
		)
		assert.ok(reads.length > 0, "a judged statement reads Take's side of news")
		const tables = new Map<string, string>([
			[seat.installed.names.relation("PartScript").name, "PartScript"],
			[seat.installed.names.relation("PartResolution").name, "PartResolution"]
		])
		return yield* heldTransaction(session, (held) =>
			Effect.gen(function* () {
				yield* held.values(takesSql(seat), [])
				/** The routines' advice the harness put in force, each cleared where the case runs unadvised. */
				let cleared = 0
				const values: typeof held.values =
					c.advice === "advised"
						? held.values
						: (sql, params) => {
								const advising = Str.startsWith(adviceHeld)(sql)
								cleared += advising ? 1 : 0
								return held.values(
									advising
										? "SELECT pg_catalog.set_config('pg_plan_advice.advice', '', true)"
										: sql,
									params
								)
							}
				const plans = yield* judgeRun(values, seat.installed.installation, reads)
				const judged = Arr.filter(plans, (p) => p.statement.kind === "rule").length
				assert.ok(
					c.advice === "advised" || (judged > 0 && cleared >= judged),
					`an unadvised case clears its routine's advice before each of the ${judged} judged statements it explains, cleared ${cleared}`
				)
				const scans = Arr.flatMap(plans, ({ plan }) =>
					Arr.flatMap([...tables], ([installed, relation]): ReadonlyArray<PartScan> => {
						const read = Arr.filter(
							[...planNodes(plan)],
							(n) => storedScan(n) && Option.contains(n.relation, installed)
						)
						return Arr.isReadonlyArrayNonEmpty(read)
							? [
									{
										relation,
										nodes: Arr.map(read, (n) => n.nodeType),
										indexes: Arr.map(read, (n) => n.index),
										descents: relationDescents(plan, installed),
										rows: Arr.reduce(read, 0, (sum, n) => sum + scannedRows(n))
									}
								]
							: []
					})
				)
				return { scans, takes }
			})
		)
	})
