import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { adviceUnder, type InstalledAdvice, type PlanAdvice } from "#compiler/core/advice.ts"
import { type DecoderForm, formRosters, type RowDecoder } from "#compiler/core/decoder.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { HeldName } from "#compiler/core/identity.ts"
import { isList } from "#compiler/core/record.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { PageFill } from "#compiler/ir/products.ts"
import { Roster } from "#compiler/ir/scalar.ts"
import type { Footprint } from "#compiler/logical/routes.ts"
import type {
	PageProgram,
	PageRequestProgram,
	PageTemplate
} from "#compiler/lower/shapes/page/compile.ts"
import { type PageVariant, pageVariants } from "#compiler/lower/shapes/page/seek.ts"
import { sentSpec } from "#compiler/lower/template.ts"
import type { QueryTemplate } from "#compiler/program/compile.ts"
import type { CompiledTemplate } from "#compiler/program/template.ts"
import { pageStatementSlotOf } from "#compiler/runtime/lower/slots.ts"
import type {
	ServedFootprint,
	ServedKey,
	ServedPage,
	ServedPageProgram,
	ServedPageRequest,
	ServedRead,
	ServedReadLive,
	ServedRoleForm
} from "#compiler/served/forms.ts"
import {
	type ServedSpine,
	servedHeading,
	servedProgram,
	servedSource
} from "#compiler/served/read.ts"
import { servedSpine } from "#compiler/served/spine.ts"
import { variantChanges } from "#compiler/served/variants.ts"
import { transactionAdvice } from "#compiler/sql/advice.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import type { PlanResolver } from "#compiler/sql/index-ref.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"

/**
 * A query compiled for a role's rows, `compiled`, served as one call reads it (served/forms.ts ServedRead): the declared
 * parameters a call supplies (QueryTemplate params), its template's artifact and its Description's delivered spine
 * (served/read.ts), each read off the one compiled template, its records' decoder, the key its rows are delivered under (`key`: its own, templateKey, or its
 * page's, pageKey), and how it is called (`live`): answered, or what wakes its watch, from its footprint, the workload
 * plan's (program/workload/compile.ts WorkloadFootprints), its tables named as installed (servedReadLive).
 */
export const servedRead = (
	{ template, desc }: CompiledTemplate,
	decoder: RowDecoder<unknown>,
	key: ServedKey,
	live: ServedReadLive,
	advice: InstalledAdvice
): ServedRead => ({
	params: template.params,
	source: servedSource(template.run, servedSpine(desc)),
	decoder: decoder.form,
	key,
	live,
	advice
})

/** The plan of the one statement a read of `template` sends (served/forms.ts ServedRead). */
export const readPlans = (template: QueryTemplate): ReadonlyArray<ReadPlan<AccessIndexRequest>> => [
	template.run.statement.spec.plan
]

/** The one statement a read of `template` sends, as it was bound (sql/ast.ts EmittedSql `bound`), what PostgreSQL
 * receives: its probes and the aliases its plan names its scans by (`readPlans`). */
export const readStatements = (template: QueryTemplate): NonEmptyReadonlyArray<SqlStatement> => [
	template.run.statement.sql.bound
]

/** The statements a page of `page` may send, every window variant's, a call sending one, each as it was bound
 * (`readStatements`, `pagePlans`). */
export const pageStatements = (page: PageTemplate): NonEmptyReadonlyArray<SqlStatement> =>
	mapNonEmpty(pageVariants, (v) => page.artifact.requests[v].program.statement.sql.bound)

/** The plans of the statements a page of `page` may send, every window variant's, one scope's (served/forms.ts
 * ServedPage). */
export const pagePlans = (page: PageTemplate): ReadonlyArray<ReadPlan<AccessIndexRequest>> => {
	const { requests } = page.artifact
	return [requests.first, requests.after, requests.last, requests.before, requests.at].map(
		(r) => r.program.statement.sql.plan
	)
}

/**
 * What a read of `template` is planned under (served/forms.ts ServedRead `advice`) by an installation under
 * `planAdvice` (core/advice.ts adviceUnder): its statement's plan (`readPlans`), each read resolved by the installation
 * that serves it (`resolve`), refused as UninstalledIndex where it holds no index a read reads through (sql/advice.ts
 * transactionAdvice) under either; none under `absent`.
 */
export const readAdvice = (
	template: QueryTemplate,
	resolve: PlanResolver,
	planAdvice: PlanAdvice
): Result.Result<InstalledAdvice, CompileError> =>
	Result.map(transactionAdvice(readPlans(template), resolve), adviceUnder[planAdvice])

/**
 * What a page of `page` is planned under (served/forms.ts ServedPage `advice`) by an installation under `planAdvice`
 * (core/advice.ts adviceUnder): every window variant's statement's plan (`pagePlans`), each read resolved by the
 * installation that serves it (`resolve`), refused as UninstalledIndex where it holds no index a read reads through
 * (sql/advice.ts transactionAdvice) under either; none under `absent`.
 */
export const pageAdvice = (
	page: PageTemplate,
	resolve: PlanResolver,
	planAdvice: PlanAdvice
): Result.Result<InstalledAdvice, CompileError> =>
	Result.map(transactionAdvice(pagePlans(page), resolve), adviceUnder[planAdvice])

/**
 * The key a template's rows are delivered under (served/forms.ts ServedKey): the fields of the completed orders of the
 * ordered result its optimized program's root is, which every served read's is (check/checker.ts rootOrder), each
 * once, the first heading group's in its order and each later group's own after them. A group's order is a key of its
 * rows, and rows of two groups differ on the run every group's order begins with (ir/rel.ts GroupOrders), so no two
 * rows share a key, a field a group lacks read as none (live/key.ts keyOf).
 */
export const templateKey = (template: QueryTemplate): ServedKey => {
	const root = template.programs.optimized.query.dag.root
	if (root.kind !== "OrderedResult") {
		defect("a served read's root is its ordered result (check/checker.ts rootOrder)")
	}
	return { fields: [...new Set(root.orders.flatMap((o) => o.keys.map((k) => k.column)))] }
}

/**
 * What wakes a read program's watch as its served read holds it (served/forms.ts ServedReadLive): constant where its
 * footprint holds no table, a read of closed relations alone; otherwise routed by its footprint (servedFootprint).
 */
export const servedReadLive = (footprint: Footprint, names: PhysicalNames): ServedReadLive =>
	footprint.tables.size === 0
		? { kind: "constant" }
		: { kind: "routed", footprint: servedFootprint(footprint, names) }

/**
 * A read program's footprint as its served read names it (served/forms.ts ServedFootprint): each stored relation's
 * table, an authored or a stored derived relation's, by its installed identifier, with each routed field's installed
 * column to its parameter's declared name, under the installation's names `names`, which the naming door derives.
 */
const servedFootprint = (footprint: Footprint, names: PhysicalNames): ServedFootprint =>
	Object.fromEntries(
		[...footprint.tables].map(
			([relation, routes]) =>
				[
					names.relation(relation).name,
					Object.fromEntries(
						[...routes].map(([field, param]) => [names.column(relation, field), param] as const)
					)
				] as const
		)
	)

/** The key a page's rows are delivered under: the fields of the completed order it pages by (served/forms.ts ServedPage). */
export const pageKey = (page: ServedPage): ServedKey => ({
	fields: page.order.keys.map((k) => k.column)
})

/**
 * A page's program as the runtime runs it: its statement's spec, emitted under the codes `codes`, and its parts, served
 * on its read's delivered spine `spine`.
 */
const servedPageProgram = <F extends PageFill>(
	program: PageProgram<F>,
	spine: ServedSpine,
	codes: Codebook
): ServedPageProgram<F> => {
	const { statement, parts, roots } = program
	return servedProgram(
		{
			statement: {
				params: statement.params,
				spec: sentSpec(statement, parts, roots, pageStatementSlotOf(codes))
			},
			parts,
			roots
		},
		spine
	)
}

/**
 * An ordered query's page, served (served/forms.ts ServedPage): its order, comparators and heading, and each window
 * variant's program with its statement's spec emitted now under the installation's codes `codes`, on its read's
 * delivered spine `spine`.
 */
export const servedPage = (
	page: PageTemplate,
	spine: ServedSpine,
	codes: Codebook,
	advice: InstalledAdvice
): ServedPage => {
	const { requests } = page.artifact
	const request = <V extends PageVariant>(
		program: PageRequestProgram<V>
	): ServedPageRequest<V> => ({
		...program,
		program: servedPageProgram(program.program, spine, codes)
	})
	return {
		order: page.order,
		comparators: page.comparators.map((c) => ({
			field: c.field,
			direction: c.direction,
			type: c.type
		})),
		heading: servedHeading(page.heading),
		requests: {
			first: request(requests.first),
			after: request(requests.after),
			last: request(requests.last),
			before: request(requests.before),
			at: request(requests.at)
		},
		advice
	}
}

/**
 * Every Roster a served value holds, a type's among them, each container read once however many hold it. The walk is
 * the file writer's own (served/json.ts ServedWriter), which writes each Roster it meets wherever a form holds it as a
 * reference to the file's rosters, and a load revives each from them: so the rosters a load needs are exactly the ones
 * this reaches, whichever form holds a type, and no form added later can hold one the file lacks.
 */
const heldRosters = (value: unknown, out: Set<HeldName>, seen: Set<object>): void => {
	if (typeof value !== "object" || value === null || seen.has(value)) {
		return
	}
	seen.add(value)
	if (value instanceof Roster) {
		out.add(value.closed)
		return
	}
	if (value instanceof Map) {
		for (const [k, v] of value) {
			heldRosters(k, out, seen)
			heldRosters(v, out, seen)
		}
		return
	}
	if (value instanceof Set || isList(value)) {
		for (const v of value) {
			heldRosters(v, out, seen)
		}
		return
	}
	for (const v of Object.values(value)) {
		heldRosters(v, out, seen)
	}
}

/**
 * The rosters a login's served roles read, by declared name: every Roster their forms hold (a closed id's or a set's
 * type), every roster their decoders' columns read (core/decoder.ts formRosters), and every roster a classifier names
 * a domain of, one typing a column its role's writes write (program/schema.ts raisableOf): the rosters whose codes the
 * file carries (served/forms.ts ServedFile rosters).
 */
export const servedRosters = (roles: ReadonlyArray<ServedRoleForm>): ReadonlySet<HeldName> => {
	const out = new Set<HeldName>()
	const seen = new Set<object>()
	const read = (form: DecoderForm): void => {
		for (const roster of formRosters(form)) {
			out.add(roster)
		}
	}
	for (const role of roles) {
		heldRosters(role, out, seen)
		for (const domain of role.refusals.laws.rosterDomains) {
			out.add(domain.roster)
		}
		for (const member of role.members) {
			switch (member.kind) {
				case "change":
					for (const change of variantChanges(member.variants)) {
						read(change.decoder)
					}
					break
				case "read":
				case "paged":
				case "key":
					read(member.read.decoder)
					break
			}
		}
	}
	return out
}
