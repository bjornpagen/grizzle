/** What the properties of step.test.ts read: its spaces, models and helpers. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, map, oneOf } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, Record as Rec, Result } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { sameValues } from "#test/support/laws/model.ts"
import { asDrafted, compile, noDeclarations } from "#test/support/migrate/kit.ts"
import { baseBuild, buildInstall } from "#test/support/worlds/execute/build.ts"
import { draftRefusal, plannedVersion } from "#test/support/worlds/execute/catalog.ts"
import { installedNames } from "#test/support/worlds/execute/names.ts"
import { actionGen } from "#test/support/worlds/generate/action.ts"
import { knownNonEmpty, sameDomain } from "#test/support/worlds/generate/domain.ts"
import { defaultScope, enumerateInstalls } from "#test/support/worlds/generate/enumerate.ts"
import {
	drawnInstallGen,
	installGen,
	plantedInstallGen
} from "#test/support/worlds/generate/install.ts"
import { realityGen } from "#test/support/worlds/generate/reality.ts"
import {
	actionKinds,
	type Aims,
	everyActionWorth,
	weightsGen
} from "#test/support/worlds/generate/weights.ts"
import { takenIdentity, withLawOf } from "#test/support/worlds/invalid/migrations.ts"
import {
	docsBase,
	docsBases,
	docsInstall,
	docsWorlds
} from "#test/support/worlds/model/bases/docs.ts"
import { roomsBase } from "#test/support/worlds/model/bases/rooms.ts"
import { hostSchemaOf } from "#test/support/worlds/model/host.ts"
import { type FolderFile } from "#test/support/worlds/model/session/migrate.ts"
import type { BorrowSite, OutsideLookup } from "#test/support/worlds/model/session/writes.ts"
import {
	initialState,
	observedNext,
	sameBorrowReads,
	settle,
	step
} from "#test/support/worlds/model/step.ts"
import {
	type Action,
	type ActionKind,
	type ActionOutcome,
	type BaseSpec,
	type Branch,
	type EntrySpec,
	type HostFact,
	type HostState,
	type InstallSpec,
	installSpec,
	type LawSpec,
	type Occurrence,
	type RelationSpec,
	type RoleSpec,
	type Term
} from "#test/support/worlds/model/types.ts"

export type StepFeature =
	| `step:${ActionKind}`
	| "rows compared as keyed sets"
	| "read-backs compared as keyed sets"

export const stepFeatures: Arr.NonEmptyReadonlyArray<StepFeature> = [
	...Arr.map(actionKinds, (k): StepFeature => `step:${k}`),
	"rows compared as keyed sets",
	"read-backs compared as keyed sets"
]

/** The longest walk a case takes. */
const depth = 16

export const names = installedNames(docsInstall)

const host = hostSchemaOf(docsBase, names)

/** Facts with their first fact repeated after them: what a delivery that repeats a row shows. */
const repeatingFirst = (facts: ReadonlyArray<HostFact>): ReadonlyArray<HostFact> =>
	facts.concat(facts.slice(0, 1))

/**
 * Rows as keyed sets, as the real system shows them: the branch agrees with its rows reordered, and not with a
 * row repeated or a row gone.
 */
export const checkRowsAsKeyedSets = (
	b: Branch,
	shown: Extract<ActionOutcome, { readonly kind: "rows" }>
): void => {
	assert.ok(
		observedNext(b, { kind: "rows", rows: Arr.reverse([...shown.rows]) }) !== undefined,
		"rows reordered agree"
	)
	const [gone, ...kept] = shown.rows
	if (gone === undefined) {
		return
	}
	assert.ok(
		observedNext(b, { kind: "rows", rows: repeatingFirst(Arr.reverse([...shown.rows])) }) ===
			undefined,
		"rows repeating a row do not agree"
	)
	if (!Arr.some(kept, (r) => sameValues(r, gone))) {
		assert.ok(
			observedNext(b, { kind: "rows", rows: kept }) === undefined,
			"rows missing a fact do not agree"
		)
	}
}

/** Whether an outcome is an applied call reading back a row: one of its read-backs holds rows or a delta. */
const readsBackARow = (shown: ActionOutcome): boolean =>
	shown.kind === "applied" &&
	Arr.some(
		shown.reads,
		(r) => r.rows.length > 0 || r.delta.inserted.length > 0 || r.delta.deleted.length > 0
	)

/**
 * Half a walk's draws aimed at a call whose read-backs hold a row (readsBackARow), wherever the box offers one
 * (generate/weights.ts Aims). A call reads back only through an open Db of a writing role, once its write is admitted
 * and each relation it reads back has a delta the change determines; a walk of drawn actions, its read-backs drawn among
 * none to two of the role's relations, reached none in 38 cases at the budget's floor (lane RED-C). The other half keep
 * the walk's own draws, which reach every action kind.
 */
const readBacksAimed: Aims = {
	kind: "half",
	features: ["read-backs compared as keyed sets"],
	read: () => (outcome) =>
		readsBackARow(outcome.observation) ? ["read-backs compared as keyed sets"] : [],
	worth: everyActionWorth,
	scope: defaultScope
}

/**
 * Read-backs as keyed sets, as the real system shows them: the branch agrees with no read-back that repeats a
 * row of its rows, of its inserted delta or of its deleted delta. Whether any was checked.
 */
export const checkReadBacksAsKeyedSets = (
	b: Branch,
	shown: Extract<ActionOutcome, { readonly kind: "applied" }>
): boolean => {
	const sites = Arr.flatMap(shown.reads, (r, i) =>
		Arr.map(
			[
				...(r.rows.length > 0 ? [{ ...r, rows: repeatingFirst(r.rows) }] : []),
				...(r.delta.inserted.length > 0
					? [{ ...r, delta: { ...r.delta, inserted: repeatingFirst(r.delta.inserted) } }]
					: []),
				...(r.delta.deleted.length > 0
					? [{ ...r, delta: { ...r.delta, deleted: repeatingFirst(r.delta.deleted) } }]
					: [])
			],
			(repeated) => Arr.map(shown.reads, (other, j) => (j === i ? repeated : other))
		)
	)
	for (const reads of sites) {
		assert.ok(
			observedNext(b, { ...shown, reads }) === undefined,
			"a read-back repeating a row does not agree"
		)
	}
	return sites.length > 0
}

/** One step of a walk: the action drawn at its state, and every branch `step` allows it, settled. */
interface WalkStep {
	readonly action: Action
	readonly branches: Arr.NonEmptyReadonlyArray<Branch>
}

/**
 * A walk: a reality of the docs base, and its `depth` steps from the initial state over that reality, each action drawn
 * under the walk's swarm weights, half of them aimed at a read-back of a row (readBacksAimed), and continued along a
 * drawn one of its branches.
 */
interface Walk {
	readonly reality: HostState
	readonly steps: ReadonlyArray<WalkStep>
}

/**
 * A walk: its reality, its weights, aimed at read-backs that hold a row (`readBacksAimed`), then at each step its action
 * and the branch it continues along, in that order.
 */
export const walkGen: Gen<Walk> = (source) => {
	const reality = source.draw(realityGen(docsBase, host))
	const weights = { ...source.draw(weightsGen), aims: readBacksAimed }
	const steps: Array<WalkStep> = []
	let state = initialState(docsInstall, names, reality)
	for (let i = 0; i < depth; i++) {
		const action = source.draw(actionGen(state, weights))
		const branches = Arr.map(step(state, action), (s) => settle(s, installedNames))
		steps.push({ action, branches })
		state = source.draw(element(branches)).next
	}
	return { reality, steps }
}

/**
 * The laws a migration may add to a base, each one PostgreSQL enforces itself: a key over a field outside a one-field
 * primary key, a check that an integer field is not negative, a containment of a field in another relation's one-field
 * key of its domain; the draw keeps those of an identity the base does not hold (takenIdentity).
 */
const nativeLaws = (base: BaseSpec): ReadonlyArray<LawSpec> => [
	...Arr.flatMap(base.relations, (r) =>
		Arr.map(
			Arr.filter(r.fields, (f) => !r.key.includes(f.name) || r.key.length > 1),
			(f): LawSpec => ({ kind: "key", relation: r.name, fields: [f.name] })
		)
	),
	...Arr.flatMap(base.relations, (r) =>
		Arr.flatMap(r.fields, (f): ReadonlyArray<LawSpec> =>
			f.domain.kind === "integer"
				? [
						{
							kind: "check",
							name: `Counted${r.name}${f.name}`,
							relation: r.name,
							predicate: { kind: "compare", field: f.name, op: ">=", value: 0 }
						}
					]
				: []
		)
	),
	...Arr.flatMap(base.relations, (s) =>
		Arr.flatMap(s.fields, (f) =>
			Arr.flatMap(base.relations, (t: RelationSpec): ReadonlyArray<LawSpec> => {
				const [key, ...more] = t.key
				const target = Arr.findFirst(t.fields, (g) => g.name === key)
				return t.name === s.name ||
					more.length > 0 ||
					Option.isNone(target) ||
					!sameDomain(target.value.domain, f.domain)
					? []
					: [
							{
								kind: "contained",
								source: { relation: s.name, fields: [f.name], where: {} },
								target: { relation: t.name, fields: [target.value.name], where: {} }
							}
						]
			})
		)
	)
]

/** The phase a folder file's name carries (`NN-<phase>.sql`): Setup's setup, the concurrent indexes' indexes, and so on. */
export const phaseOf = (file: FolderFile): string => {
	switch (file) {
		case "setup":
			return "setup"
		case "structure":
			return "structure"
		case "indexes":
		case "concurrent":
			return "indexes"
		case "validate":
			return "validate"
		case "publish":
			return "publish"
	}
}

export type FolderFeature =
	| "worlds change"
	| "no worlds change"
	| "a new law"
	| "a world object created again and no Publish file"
	| "the stranger holds another relation"
	| "a world object kept whose record alone changed"

/** alpha's query view of Doc's org, its document matched by `doc`, under a session or not. */
const alphaOver = (doc: Term, session: boolean): InstallSpec =>
	installSpec({
		base: docsInstall.base,
		roles: [
			{
				name: "alpha",
				entries: {
					View0: {
						kind: "query",
						rules: [
							{
								matches: [
									{
										source: { kind: "ordinary", name: "Doc" },
										fields: { org: { kind: "var", name: "v_org" }, doc }
									},
									...(session
										? [{ source: { kind: "context", name: "Session" }, fields: {} } as const]
										: [])
								],
								negations: [],
								comparisons: [],
								head: { org: { kind: "var", name: "v_org" } }
							}
						]
					}
				},
				write: []
			}
		],
		logins: [{ name: "web", roles: ["alpha"] }]
	})

/**
 * A migration that creates a role's query view again and changes nothing else it grants: alpha's view of Doc reads one
 * literal document where it read any under a session, its columns and its grants the same, so Structure drops the view,
 * creates it again and grants it right there, and no Publish file follows (the kept case over the derived OrgDocs it
 * replaces, which the worlds model no longer has).
 */
export const viewCreatedAgain: { readonly from: InstallSpec; readonly to: InstallSpec } = {
	from: alphaOver({ kind: "var", name: "v_doc" }, true),
	to: alphaOver({ kind: "literal", value: "5eeda101-7c3e-4a1b-9d2f-0e5c7a9b3d1f" }, false)
}

/**
 * A migration that moves the stranger's one entry (model/types.ts installSpec, whole over its base's first relation): the
 * documents base's README-shaped worlds to the same worlds over the base with Doc listed first, so the stranger, an
 * ordinary role of both, holds Doc whole where it held Org, and nothing else changes; folderFiles predicts its folder from
 * the stranger's world objects and grants as from any role's.
 */
export const strangerMoved: { readonly from: InstallSpec; readonly to: InstallSpec } = {
	from: docsInstall,
	to: installSpec({
		...docsWorlds,
		base: {
			...docsBase,
			relations: [
				Option.getOrThrowWith(
					Arr.findFirst(docsBase.relations, (r) => r.name === "Doc"),
					() => new Error("the documents base declares Doc")
				),
				...Arr.filter(docsBase.relations, (r) => r.name !== "Doc")
			]
		}
	})
}

/** alpha's query view of the documents no note names: Doc by its doc, beside a negation of Note matched by its doc. */
const unnoted: InstallSpec = installSpec({
	base: docsBase,
	roles: [
		{
			name: "alpha",
			entries: {
				View0: {
					kind: "query",
					rules: [
						{
							matches: [
								{
									source: { kind: "ordinary", name: "Doc" },
									fields: { doc: { kind: "var", name: "v_doc" } }
								}
							],
							negations: [
								[
									{
										source: { kind: "ordinary", name: "Note" },
										fields: { doc: { kind: "var", name: "v_doc" } }
									}
								]
							],
							comparisons: [],
							head: { doc: { kind: "var", name: "v_doc" } }
						}
					]
				}
			},
			write: []
		}
	],
	logins: [{ name: "web", roles: ["alpha"] }]
})

/**
 * A migration that keeps a world object whose record alone changes (compiled.ts keepsRecordOnlyChange): alpha's view of
 * the documents no note names (unnoted), once a key on Note's doc is added, which proves its negation's probe one row
 * by a proof that prints nothing. Its statement prints alike, so the draft keeps the view (deploy/diff/diff.ts sameRead)
 * and builds the key's index alone, no Structure, as folderFiles reads the printed statements (found among drawn
 * installations of the documents bases by its scan, lane STRANGER).
 */
export const recordOnlyChange: { readonly from: InstallSpec; readonly to: InstallSpec } = {
	from: unnoted,
	to: {
		...unnoted,
		base: {
			...docsBase,
			laws: [...docsBase.laws, { kind: "key", relation: "Note", fields: ["doc"] }]
		}
	}
}

/**
 * The laws the docs base does not hold that the law model discharges natively once added, read off the compiled schema:
 * a containment the rule judge holds (laws/model/plan.ts containmentDischarge: immutable relations joined within one
 * unit, into a target with a field the key does not reference), Share's document into Org's id, is a rule, which the
 * worlds model, every law of it native, does not model. The base's installs keep its relations' mutability, so the laws
 * native over the base are native over each.
 */
const addedNative: ReadonlyArray<LawSpec> = await Effect.runPromise(
	Effect.orDie(
		Effect.map(
			Effect.forEach(
				Arr.filter(nativeLaws(docsBase), (law) => !takenIdentity(docsBase, law)),
				(law) =>
					Effect.map(
						baseBuild({ ...docsInstall, base: { ...docsBase, laws: [...docsBase.laws, law] } }),
						(built) => [law, built.base] as const
					)
			),
			(built) =>
				Arr.flatMap(built, ([law, base]) =>
					Arr.some(compile(base, asDrafted).laws.rules, (r) => r.rule.kind === "whole") ? [] : [law]
				)
		)
	)
)

/** A migration from one installation over the docs base: to another of its installations, or with one native law added. */
export const migrationGen: Gen<{ readonly from: InstallSpec; readonly to: InstallSpec }> = (
	source
) => {
	const from = source.draw(installGen(docsBase))
	const to = source.draw(
		oneOf([
			installGen(docsBase),
			map(
				element(knownNonEmpty(addedNative, "the native laws the docs base does not hold")),
				(law): InstallSpec => ({ ...from, base: { ...from.base, laws: [...from.base.laws, law] } })
			)
		])
	)
	return { from, to }
}

/** Every base the worlds suites draw an installation over: the documents bases and the rooms base. */
const drawnBases: Arr.NonEmptyReadonlyArray<BaseSpec> = [...docsBases, roomsBase]

/** The role a write whose borrow statement may look up outside its role is planted in (lookouts), and its entry. */
const lookout = { role: "lookout", entry: "Lookout" } as const

/** A lookout's variable for a field, spelled apart from the drawn rules' own. */
const lookoutVariable = (field: string): Term => ({ kind: "var", name: `v_${field}` })

/** Each field of a relation bound to a lookout's variable for it. */
const everyField = (relation: RelationSpec): Readonly<Record<string, Term>> =>
	Rec.fromEntries(Arr.map(relation.fields, (f) => [f.name, lookoutVariable(f.name)] as const))

/** A lookout's entry: a query over every field of `target`, beside `beside`. */
const lookoutEntry = (target: RelationSpec, beside: ReadonlyArray<Occurrence>): EntrySpec => ({
	kind: "query",
	rules: [
		{
			matches: [
				{ source: { kind: "ordinary", name: target.name }, fields: everyField(target) },
				...beside
			],
			negations: [],
			comparisons: [],
			head: everyField(target)
		}
	]
})

/** A write planted over a base in a role of its own (lookouts), with the law it is planted under, if any. */
interface Lookout {
	readonly law: LawSpec | undefined
	readonly role: RoleSpec
}

/**
 * The writes over a base that read beside their target at another relation's lock key, or probe it at a key a
 * migration adds, each in a role of its own (`lookout`), through a query entry over a relation `target`, its every
 * field in its head, the role holding nothing else of the target:
 *
 * - a put of an open target beside a match of another open relation at the first field of its primary key, its unit's,
 *   bound to a field of the target's of its domain, that relation written whole beside it: at the row the put
 *   replaces, which the call finds at the target's primary key, it holds a field outside that key by a lookup of the
 *   target, and at the row a key law of the target's finds, a field outside the law's key by none, where that key
 *   leaves out the target's unit's (over the documents bases a document beside a share or a note of its org, held by a
 *   lookup of the document, or of its own, unheld at the row its (org, words) key finds);
 * - an insert into an immutable target under a key added over one of its fields but the first of its primary key, as a
 *   migration may add one (nativeLaws), under which every insert into the target probes it, through its entry, at its
 *   primary key and at the key, reading the entry's rule at the rows they meet: at the row the primary key finds, where
 *   the target sits in a declared unit, a field outside that key by a lookup of the target under the unit's lock, and
 *   at the row the added key finds, which leaves out that unit's key, by none; and the insert leaves the added key
 *   across units to PostgreSQL's unique check, looking the target up for it nowhere (borrows.ts memberBorrows
 *   looksUpWritten), so its borrow looks nothing up (over the rooms base a room by its seats, a label by its kind, a
 *   room adjoining by the next).
 *
 * The model judges each (model/session/writes.ts): drafted, refused its borrows where a read is unheld at some row
 * (unborrowedSites), or refused a lookup outside its role (outsideLookups), OutsideRole.
 */
const lookouts = (base: BaseSpec): ReadonlyArray<Lookout> => {
	const open = Arr.filter(base.relations, (r) => r.mutability === "mutable")
	const puts = Arr.flatMap(open, (target) => {
		const others = Arr.filter(open, (r) => r.name !== target.name)
		return Arr.flatMap(target.fields, (field) =>
			Arr.flatMap(others, (read): ReadonlyArray<Lookout> => {
				const [leading] = read.key
				const domain = Arr.findFirst(read.fields, (g) => g.name === leading)
				return Option.isSome(domain) && sameDomain(domain.value.domain, field.domain)
					? [
							{
								law: undefined,
								role: {
									name: lookout.role,
									entries: {
										[read.name]: { kind: "whole", relation: read.name },
										[lookout.entry]: lookoutEntry(target, [
											{
												source: { kind: "ordinary", name: read.name },
												fields: { [leading]: lookoutVariable(field.name) }
											}
										])
									},
									write: [read.name, lookout.entry],
									reads: []
								}
							}
						]
					: []
			})
		)
	})
	const shut = Arr.filter(base.relations, (r) => r.mutability === "immutable")
	const inserts = Arr.flatMap(shut, (target) => {
		const after = Arr.filter(target.fields, (f) => f.name !== target.key[0])
		return Arr.flatMap(after, (field): ReadonlyArray<Lookout> => {
			const law: LawSpec = { kind: "key", relation: target.name, fields: [field.name] }
			return takenIdentity(base, law)
				? []
				: [
						{
							law,
							role: {
								name: lookout.role,
								entries: { [lookout.entry]: lookoutEntry(target, []) },
								write: [lookout.entry],
								reads: []
							}
						}
					]
		})
	})
	return [...puts, ...inserts]
}

/**
 * A lawful installation over a base the worlds suites draw over (installGen), with a lookout (lookouts) in its first
 * login, under the law it is planted under: grizzle refuses it, OutsideRole, where the model finds the lookout's borrow
 * statement, or another role's, looks up outside its role, the lookout's whole writes making another's reads need a
 * borrow.
 */
const lookoutGen: Gen<InstallSpec> = (source) => {
	const base = source.draw(element(drawnBases))
	const install = source.draw(installGen(base))
	const { law, role } = source.draw(element(knownNonEmpty(lookouts(base), "a base's lookouts")))
	const [first, ...rest] = install.logins
	const planted: InstallSpec = {
		...install,
		roles: [...install.roles, role],
		logins: [{ ...first, roles: [...first.roles, role.name] }, ...rest]
	}
	return law === undefined ? planted : withLawOf(planted, law)
}

/**
 * An installation over a base the worlds suites draw over: as its worlds are drawn (generate/install.ts
 * drawnInstallGen), before installGen leaves out each write grizzle refuses as it compiles it; one of its box's
 * (generate/enumerate.ts enumerateInstalls), the installations a walk migrates to, a few with a write grizzle refuses
 * (6 of the 54 over the four bases); a lawful one with a write whose reads it cannot borrow planted (plantedInstallGen,
 * install:unborrowable-write); or one with a lookout planted (lookoutGen). The model's three verdicts on its writes:
 * drafted, refused their borrows, rare as drawn (2 of 1,200 drawn installations over the four bases), and refused a
 * lookup outside its role, rarer still (none of another 1,200, though compile.test.ts's run drew one, kept), and none
 * of the box.
 */
export const borrowGen: Gen<InstallSpec> = oneOf([
	(source) => {
		const base = source.draw(element(drawnBases))
		return source.draw(
			oneOf([
				map(drawnInstallGen(base), installSpec),
				element(knownNonEmpty(enumerateInstalls(base, defaultScope), "a base's box")),
				plantedInstallGen(base, "install:unborrowable-write")
			])
		)
	},
	lookoutGen
])

/**
 * What a case of the borrows property reaches: grizzle drafting its installation, refusing its borrows, or refusing a
 * lookup its borrow statement makes outside its role.
 */
export type BorrowFeature =
	| "grizzle drafts it"
	| "grizzle refuses its borrows"
	| "grizzle refuses a lookup outside its role"

/** The schema an installation's borrows are drafted under. */
const borrowsSchema = "worlds_borrows"

/**
 * What grizzle's generate makes of an installation's first version (execute/catalog.ts plannedVersion), built through
 * the public builders and drafted from the empty snapshot: the error it refuses to compile it by, none where it drafts
 * it.
 */
export const draftedRefusal = (install: InstallSpec): Effect.Effect<Option.Option<CompileError>> =>
	Effect.map(
		Effect.result(
			Effect.gen(function* () {
				const built = yield* buildInstall(install, borrowsSchema)
				return yield* plannedVersion(
					built.base,
					built.drafting,
					borrowsSchema,
					emptySnapshot({ schemaName: borrowsSchema, schema: borrowsSchema }),
					{ step: 0, declarations: noDeclarations }
				)
			})
		),
		(drafted) => (Result.isFailure(drafted) ? Option.some(drafted.failure.refusal) : Option.none())
	)

/**
 * Whether grizzle refuses an installation for a lookup a write's borrow statement makes outside its role
 * (core/errors.ts OutsideRole, RoleAccess `lookup`), one the model finds (model/session/writes.ts outsideLookups): the
 * same relation looked up by the same role.
 */
export const refusedOutside = (
	refusal: CompileError,
	outside: ReadonlyArray<OutsideLookup>
): boolean => {
	const { reason } = refusal
	if (reason._tag !== "OutsideRole" || reason.access.kind !== "lookup") {
		return false
	}
	const { role } = reason
	const { relation } = reason.access
	return Arr.some(outside, (o) => o.role === role && o.relation === relation)
}

/**
 * Whether grizzle refuses an installation for its writes' borrows, BorrowRefused, at the reads the model holds at no
 * lock key (model/session/writes.ts unborrowedSites) and no others (model/step.ts sameBorrowReads), as the refusal a
 * migration to it meets names them (execute/catalog.ts draftRefusal).
 */
export const refusedBorrows = (
	refusal: CompileError,
	unheld: ReadonlyArray<BorrowSite>
): boolean => {
	const shown = draftRefusal(refusal)
	return shown.kind === "borrow-refused" && sameBorrowReads(unheld, shown.reads)
}

/** Where a polarity case's read of Org stands in its entry's rule: matched beside the target, or negated. */
type OrgPolarity = "matched" | "negated"

/**
 * One installation of the polarity box (polarityInstalls): alpha writes Org whole and View, a query entry over every
 * field of `target`, Doc or Share, beside Org at `org`, matched or negated, under the key law `law` over the target
 * (none for no law), the documents base's own over Doc replaced.
 */
export interface PolarityCase {
	readonly target: "Doc" | "Share"
	readonly org: "v_doc" | "v_org" | "Tenant.org"
	readonly polarity: OrgPolarity
	readonly law: Arr.NonEmptyReadonlyArray<string> | "none"
	readonly install: InstallSpec
}

/**
 * What a polarity case reaches: its read of Org, matched or negated, and grizzle's verdict on its installation
 * (BorrowFeature): drafted, its borrows refused, or a lookup outside its role refused.
 */
export type PolarityFeature = `a ${OrgPolarity} read of Org where ${BorrowFeature}`

/** The installation of a polarity case over the documents base (PolarityCase). */
const polarityInstall = (
	target: RelationSpec,
	org: Term,
	polarity: OrgPolarity,
	law: Arr.NonEmptyReadonlyArray<string> | "none"
): InstallSpec => {
	const read: Occurrence = { source: { kind: "ordinary", name: "Org" }, fields: { id: org } }
	const own: Occurrence = {
		source: { kind: "ordinary", name: target.name },
		fields: everyField(target)
	}
	const entry: EntrySpec = {
		kind: "query",
		rules: [
			{
				matches: polarity === "matched" ? [own, read] : [own],
				negations: polarity === "negated" ? [[read]] : [],
				comparisons: [],
				head: everyField(target)
			}
		]
	}
	const base: BaseSpec = {
		...docsBase,
		laws: [
			...Arr.filter(docsBase.laws, (l) => l.kind !== "key" || l.relation !== "Doc"),
			...(law === "none" ? [] : [{ kind: "key", relation: target.name, fields: law } as const])
		]
	}
	return installSpec({
		base,
		roles: [
			{
				name: "alpha",
				entries: { Org: { kind: "whole", relation: "Org" }, View: entry },
				write: ["Org", "View"]
			}
		],
		logins: [{ name: "web", roles: ["alpha"] }]
	})
}

/** A relation of the documents base, by name. */
const docsRelation = (name: string): RelationSpec =>
	Option.getOrThrowWith(
		Arr.findFirst(docsBase.relations, (r) => r.name === name),
		() => new Error(`the documents base holds no relation ${name}`)
	)

/** The term each polarity case binds Org's id to (PolarityCase `org`). */
const orgTerms: Readonly<Record<PolarityCase["org"], Term>> = {
	v_doc: lookoutVariable("doc"),
	v_org: lookoutVariable("org"),
	"Tenant.org": { kind: "context", context: "Tenant", field: "org" }
}

/**
 * The polarity box: every polarity case (PolarityCase) whose entry binds Org's id to its target's document (v_doc), to
 * Doc's org (v_org), or to the Tenant claim's org, read matched or negated, under each key law of Doc's ((org, words),
 * (doc, words), none) or of Share's ((doc), (user), none). Under a key law the insert's probe reads the rule at the row
 * its primary key finds and at the row the law's key finds, Org's read negated in its NOT EXISTS
 * (insert/unique.ts buildProbe), so the box reads Org negated at a bound key and at an unbound one, as the rule negates
 * it and as it matches it.
 */
const polarityCases: Arr.NonEmptyReadonlyArray<PolarityCase> = knownNonEmpty(
	Arr.flatMap(
		[
			{
				target: "Doc",
				orgs: ["v_doc", "v_org", "Tenant.org"],
				laws: [["org", "words"], ["doc", "words"], "none"]
			},
			{ target: "Share", orgs: ["v_doc", "Tenant.org"], laws: [["doc"], ["user"], "none"] }
		] as const,
		({ target, orgs, laws }) =>
			Arr.flatMap(orgs, (org) =>
				Arr.flatMap(["matched", "negated"] as const, (polarity) =>
					Arr.map(laws, (law): PolarityCase => ({
						target,
						org,
						polarity,
						law,
						install: polarityInstall(docsRelation(target), orgTerms[org], polarity, law)
					}))
				)
			)
	),
	"the polarity box"
)

export const polarityGen: Gen<PolarityCase> = element(polarityCases)
