/**
 * Advice: the plan a bound statement carries, printed as PostgreSQL 19's pg_plan_advice reads it, items separated by
 * one space, each one atom (sql/advice.ts, which alone mints one: printAdvice and transactionAdvice from a plan, and
 * noAdvice). Its brand stands here, below every zone that holds or ships one, a flight's served record, a routine's SET
 * clause and the runtime's facade (plan/runtime.ts), so none of them loads the planner to name it.
 */
declare const adviceBrand: unique symbol

/** A pg_plan_advice string (see the header). */
export type Advice = string & { readonly [adviceBrand]: true }

/**
 * Whether the database an installation is deployed to has pg_plan_advice, as its configuration states it (the shell's
 * adapter/types/config.ts GrizzleConfig `planAdvice`), the one switch of advice grizzle has:
 *
 * - `pinned`: the database loads pg_plan_advice, and every statement grizzle sends is planned under the advice its
 *   compiler proved: each routine sets its own (sql/print.ts adviceClause), every Db transaction's prologue sets the
 *   transaction's (deploy/ledger/ledger.ts enterQuery), every migration file's transaction its file's, the snapshot
 *   guard refuses a session that did not load the library (physical/ddl/ledger.ts snapshotGuardDdl), and migrate
 *   refuses a migration session that did not, or a database that does not preload it;
 * - `absent`: the database has no pg_plan_advice (a host that offers no such library), so grizzle names it nowhere: no
 *   routine sets its advice, which CREATE FUNCTION would refuse a role that is not a superuser on a setting no loaded
 *   library defines (42501), no transaction sets advice, and nothing refuses a session that did not load it. PostgreSQL
 *   then plans every statement by its own costs. Advice is speed, never correctness: every check, law and refusal stands
 *   alike under both.
 *
 * grizzle assumes pg_plan_advice; `absent` is the switch a deployment turns while its host does not offer it, and turns
 * back to `pinned` once it does, which `grizzle generate` drafts as the migration that sets every routine's advice again.
 */
export type PlanAdvice = (typeof planAdvices)[number]

/** Every PlanAdvice (see PlanAdvice), the roster a configuration's `planAdvice` is read against. */
export const planAdvices = ["pinned", "absent"] as const

/** `value` read as a PlanAdvice: a configuration's `planAdvice` or a snapshot.json's, or undefined for any other value. */
export const parsePlanAdvice = (value: unknown): PlanAdvice | undefined =>
	planAdvices.find((m) => m === value)

/**
 * The PlanAdvice a compile that serves no installation states its statements under: a program lowered to be read
 * (program/describe.ts lowerQuery), never sent, as the installation grizzle assumes, one that loads pg_plan_advice.
 */
export const assumedAdvice: PlanAdvice = "pinned"

/**
 * What an installation whose advice is `absent` (PlanAdvice) plans a routine or a served program under: no advice, so a
 * routine states no SET clause of it and a transaction's prologue sets none.
 */
export interface Unadvised {
	readonly kind: "unadvised"
}

/** The one Unadvised. */
const unadvised: Unadvised = { kind: "unadvised" }

/**
 * The plan advice an installation plans a routine or a served program under: the advice its statements are planned
 * under (Advice), which a routine's SET clause and a transaction's prologue set, under an installation whose advice is
 * `pinned`; or none (Unadvised), under one whose advice is `absent`, so a served file under `absent` holds no advice.
 */
export type InstalledAdvice = Advice | Unadvised

/**
 * The advice a routine or a served program is installed under, by its installation's PlanAdvice (physical/ddl/context.ts
 * InstallSettings `planAdvice`, deploy/snapshot/types.ts SnapshotDerived `planAdvice`), the one place it is decided,
 * from the advice its plans give: that advice under `pinned`; none (Unadvised) under `absent`, so no CREATE FUNCTION
 * states a SET clause of a library the database lacks and no served file carries an advice no transaction sets.
 */
export const adviceUnder: { readonly [M in PlanAdvice]: (advice: Advice) => InstalledAdvice } = {
	pinned: (advice) => advice,
	absent: () => unadvised
}

/**
 * What carries the index a read bound at a walked row reads (sql/bind.ts Binder `#walkedKey`): a stored read some of whose
 * equalities bind it at a column of another stored read's row (the walked key a per-key test reads at, Timeback's
 * MetadataString at its LiveEntry's identifier) beside equalities at the rows of a list its call passes (a clause row's
 * column), the per-key test of the list an index of the list's values (one a read the list drives asks) competes with:
 *
 * - `advice`: the advice the installation plans every statement under pins the read's index, so its every equality is
 *   one condition of its scan, the read's one descent;
 * - `shape`: nothing pins it, and PostgreSQL ranks the indexes its conditions reach by their costs alone. A generic plan
 *   clamps each index's rows to one wherever its equalities' selectivities multiply below a row (selfuncs.c
 *   genericcostestimate `numIndexTuples`), and past the clamp an index pays a cpu_operator_cost for each condition it
 *   binds and a descent for each level of its tree (btcostestimate), so the index that binds fewest of them wins: one
 *   led by the call's values, the walked key a filter, read at every row of those values for each walked row
 *   (Timeback's metaAll at e09f6a89: 2,455 keys, 4.2M buffers, 10 s). So the statement's shape carries it: the walked
 *   equalities alone inside the read's fence, every other its level's filter of the rows the fence delivers, and only
 *   an index the walked key's columns are in has a condition to plan on: the read reads the walked key's rows, never
 *   another's. It reads every row at the walked columns, of every value of the columns the call's values bind (every
 *   kind and change of a Timeback key's strings: 915 at most, 32 at p99, 4 at the median over its 3.64M identifiers on
 *   2026-12-12), where the advice's one descent reads the matching rows alone;
 * - `costs`: nothing pins it and its text stays as the advice's binding states it: an installed statement of an
 *   installation of no advice (a routine's, a view's, a judge's), whose text is the installation's DDL, which only a
 *   migration replaces, so its shape changes with the migration that carries every installed statement to it
 *   (KEY-CARRIER-INSTALLED in docs/open-work.md).
 */
export type KeyCarrier = "advice" | "shape" | "costs"

/**
 * The KeyCarrier of a served statement, under each PlanAdvice: the advice where it is `pinned`, the statement's shape
 * where it is `absent`.
 */
export const servedCarrierUnder: { readonly [M in PlanAdvice]: KeyCarrier } = {
	pinned: "advice",
	absent: "shape"
}

/**
 * The KeyCarrier of an installed statement, under each PlanAdvice: the advice where it is `pinned`, PostgreSQL's costs
 * where it is `absent`.
 */
export const installedCarrierUnder: { readonly [M in PlanAdvice]: KeyCarrier } = {
	pinned: "advice",
	absent: "costs"
}
