/**
 * A login value (public/schema.ts login) as its change members compile (program/workload/change.ts ChangeLogin), with
 * no database, over the artifacts its served file compiles over, as `grizzle generate` builds it: its base owned and
 * installed under its first codebook over every slice, its workloads planned over the base's artifacts, and its roles
 * named over the artifacts that plan's parameter types serve.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, String as Str } from "effect"
import { artifactsOver, builtLogin, loginPrograms, ownLoginOver } from "#adapter/served/login.ts"
import type { MemberFacts } from "#compiler/analysis/isolation/facts.ts"
import { nominal } from "#compiler/core/brand.ts"
import type { BorrowFault } from "#compiler/core/certificate.ts"
import type { Built, Unstated } from "#compiler/core/phantom.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { transactionClock } from "#compiler/ir/clock.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { namedLogin } from "#compiler/physical/ddl/names.ts"
import { installBasis, unserved } from "#compiler/physical/install/plan.ts"
import {
	installationWrites,
	borrowFacts,
	installedBorrows,
	regroupedChanges
} from "#compiler/program/isolation/borrows.ts"
import { compiledFacts, extractNames } from "#compiler/program/isolation/member-facts.ts"
import {
	type ChangeEntry,
	type ChangeLogin,
	type ChangeRefused,
	compilingLogin,
	loginChanges,
	type RoleChanges,
	RoleViews,
	variantsEntries
} from "#compiler/program/workload/change.ts"
import { planWorkload, type WorkloadPlanRefused } from "#compiler/program/workload/compile.ts"
import { RoleReaders } from "#compiler/program/workload/reads.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { servedReachOf } from "#compiler/schema/reach.ts"
import { succeeded } from "#test/support/assert.ts"

/**
 * `value`, a login, as its change members compile (ChangeLogin), or its workload plan's refusal of a role or a program
 * (program/workload/compile.ts WorkloadPlanRefused), which `grizzle generate` reports as a workload that does not
 * compile.
 */
export const changeLoginOrRefused = (
	value: unknown
): Result.Result<ChangeLogin, WorkloadPlanRefused> => {
	const built = defined(builtLogin(value), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the login's base")
	const ownedLogin = succeeded(ownLoginOver(built, owned), "the login over its base")
	const basis = succeeded(
		installBasis(
			owned,
			firstCodebook(rostersOf(owned)),
			servedReachOf(owned, loginPrograms({ login: built, owned: ownedLogin }))
		),
		"the base's basis"
	)
	const checking = succeeded(artifactsOver(basis, unserved, "pinned"), "the base's artifacts")
	return Result.map(
		planWorkload(
			[{ login: ownedLogin, roles: built.roles, workloads: built.workload, artifacts: checking }],
			built.base,
			{ artifacts: checking },
			new RoleReaders(),
			silentPhases
		),
		(planned) => {
			const artifacts = succeeded(
				artifactsOver(basis, { kind: "planned", types: planned.plan.params }, "pinned"),
				"the login's artifacts"
			)
			return compilingLogin(
				{
					roles: built.roles,
					workload: built.workload,
					named: succeeded(namedLogin(ownedLogin, artifacts.names.levelSchemas), "the login named"),
					artifacts,
					clock: transactionClock,
					planned: planned.frontends
				},
				new RoleViews(artifacts)
			)
		}
	)
}

/** `value`, a login, as its change members compile (ChangeLogin), its workload plan refusing none of them. */
export const changeLogin = (value: unknown): ChangeLogin =>
	succeeded(changeLoginOrRefused(value), "the login's workload plan")

/** A change member of a login compiled (compiledMembers): its role's and its member's name, its entry and its facts. */
interface CompiledMember {
	readonly role: string
	readonly member: string
	readonly entry: ChangeEntry
	readonly facts: ReadonlyArray<MemberFacts>
}

/**
 * Every change member of `login` compiled as generate compiles it, as compiledMembers gives them, or the refusal of
 * the role or program that does not compile (program/workload/change.ts ChangeRefused).
 */
export const membersOrRefused = (
	login: ChangeLogin
): Result.Result<ReadonlyArray<CompiledMember>, ChangeRefused> =>
	membersOver(login, login.artifacts)

/**
 * Every change member of `login` compiled as generate compiles it in an installation of artifacts `installation`, the
 * schema the configuration installs, of which the login's base is a level: its flight proved over what its roles may
 * write and the borrow facts of the installation's every level (program/isolation/borrows.ts BorrowFacts), as generate
 * proves a login below the installation's top; or the refusal of the role or program that does not compile.
 */
export const membersOver = (
	login: ChangeLogin,
	installation: ChangeLogin["artifacts"]
): Result.Result<ReadonlyArray<CompiledMember>, ChangeRefused> => {
	const name = login.named.owned.name
	const regrouped = regroupedChanges<ChangeEntry, RoleChanges, ChangeRefused>(
		succeeded(installationWrites(installation, [login]), "the login's writes"),
		(w) => installedBorrows(borrowFacts(installation), w),
		(installation, kept) =>
			Result.map(
				loginChanges(login, installation, silentPhases, (role, program) =>
					kept(name, role, program)
				),
				(changes) => new Map([[name, changes] as const])
			)
	)
	return Result.map(regrouped, ({ changes }) => {
		const roles = defined(changes.get(name), "the login's roles, by its name")
		return Arr.flatMap([...roles], ([role, compiled]) => {
			const names = succeeded(extractNames(compiled.artifacts), `the names of role ${role}`)
			return Arr.flatMap([...compiled.members], ([member, variants]) =>
				Arr.map(variantsEntries(variants), (entry) => ({
					role,
					member,
					entry,
					facts: compiledFacts(member, entry.compiled.artifact, names)
				}))
			)
		})
	})
}

/**
 * Every change member of `login` compiled as generate compiles it, its flight proved over the installation of the
 * login's roles' writes regrouped by the groups its reads read (program/isolation/borrows.ts installationWrites,
 * regroupedChanges), each entry with its role's
 * and its member's name and the facts the borrow rules read of it (member-facts.ts compiledFacts), in the login's
 * order.
 */
export const compiledMembers = (login: ChangeLogin): ReadonlyArray<CompiledMember> =>
	succeeded(membersOrRefused(login), "the login's compile")

/**
 * The faults of `members` the borrow rules give a relation they read no fact of: one the installation states none of
 * (BorrowFault `facts`), or a name grizzle left unresolved (`?"schema"."name"`, `?function:...`, `?statement:...`).
 */
export const factlessFaults = (
	members: ReturnType<typeof compiledMembers>
): ReadonlyArray<BorrowFault> =>
	Arr.flatMap(members, ({ entry }) =>
		Arr.filter(
			entry.compiled.locks.faults,
			(f) => f.kind === "facts" || Str.startsWith("?")(f.relation)
		)
	)

/**
 * A value a builder made as a JavaScript caller passes it on, stating no phantom (core/phantom.ts Unstated): a ChangeSet
 * changeSetOver built over a world known only at run time, which a typed workload takes as the program it is, as the
 * runtime admits it by what it holds.
 */
export const unstated = <V extends Built>(value: V): V & Unstated =>
	nominal<V, V & Unstated>()(value)
