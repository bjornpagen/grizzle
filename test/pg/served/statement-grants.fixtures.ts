/** What statement-grants.test.ts reads: its cases, its installation and each case's run. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Formatter, Option, Result, String as Str } from "effect"
import { servedStatements } from "#compiler/program/statements.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	type AnyLogin,
	type AnyRole,
	closed,
	context,
	login,
	mutable,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import type { ServedMember, ServedVariants } from "#compiler/served/forms.ts"
import { servedFile } from "#compiler/served/json.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { installGenerated, type Version } from "#test/support/install-migrate.ts"
import { claimsOfNoFact, Substrate, worldSession } from "#test/support/substrate/substrate.ts"

/** What the role `identity` reads or writes: Account's rows read, or put; or Grant's rows read, which types a field by
 * the roster SessionRole. */
type Program = "Account read" | "Account put" | "Grant read"

/** A case: whether `identity`'s read of Account matches its claims context Session, whose `role` is a closed id of
 * SessionRole; what its one program does; and whether the login serves `staff` beside it, the writer of Grant. */
interface StatementGrantsCase {
	readonly claims: boolean
	readonly program: Program
	readonly staff: boolean
}

/** Every case: Session declared or not, each program, staff beside it or not. */
const allCases = Arr.flatMap([true, false], (claims) =>
	Arr.flatMap(["Account read", "Account put", "Grant read"] as const, (program) =>
		Arr.map([true, false], (staff): StatementGrantsCase => ({ claims, program, staff }))
	)
)

export const cases: Gen<StatementGrantsCase> = element([
	defined(allCases[0], "a first case"),
	...allCases.slice(1)
])

export type StatementGrantsFeature =
	| "a claim of a roster decoded by a role whose relations hold none"
	| "a roster's field read"
	| "a write"
	| "a second role writing the roster's field"

/**
 * The installation under `name`: the roster SessionRole; Account(id, n), no field of it a roster's; Grant(id, role),
 * `role` a closed id of SessionRole, both mutable inside the unit Org; the claims context Session(id, role), `role` a
 * closed id of SessionRole, as metis's Session claim holds its role; the role `identity`, holding Account and, for a
 * Grant read, Grant, declaring Session, and serving its program, a read of Account matching Session where the case says;
 * and, where the case says, `staff`, which puts Grant's rows. The login `sign_in` holds them.
 */
const buildOf =
	(c: StatementGrantsCase) =>
	(name: string): { readonly version: Version; readonly roles: ReadonlyArray<AnyRole> } => {
		const SessionRole = closed.ordered("SessionRole", ["Learner", "Staff"])
		const Account = relation("Account", { id: int4, n: int4 }, ["id"])
		const Grant = relation("Grant", { id: int4, role: closedId(SessionRole) }, ["id"])
		const base = schema(
			name,
			[SessionRole, Account, Grant],
			[unit("Org", { id: int4 }, "keyed"), mutable(Account), mutable(Grant)]
		)
		const Session = context.claims("Session", { id: int4, role: closedId(SessionRole) })
		const contexts = [Session]
		const staff = role(
			base,
			"staff",
			{ Grant },
			{ writes: { Grant: "write" }, contexts: [], scope: {} }
		)
		const grant = ChangeSet.empty(staff).put(
			Grant,
			query(staff).rule((q) => {
				const rows = q.relation("rows", { id: Grant.fields.id, role: Grant.fields.role })
				const { id, role: held } = v(Grant, "grant")
				return q.match(rows, { id, role: held }).find({ id, role: held })
			})
		)
		/** `identity` and its one program: holding Grant only where it reads Grant, so a claim of SessionRole is the only
		 * value of the roster its other programs' statements coerce. */
		const identityOf = (): { readonly identity: AnyRole; readonly signIn: AnyLogin } => {
			switch (c.program) {
				case "Account read": {
					const identity = role(base, "identity", { Account }, { writes: {}, contexts, scope: {} })
					const program = c.claims
						? query(identity).rule((q) => {
								const { id, n } = v(Account, "account")
								return q.match(Account, { id, n }).match(Session, { id }).find({ id, n })
							})
						: query(identity).rule((q) => {
								const { id, n } = v(Account, "account")
								return q.match(Account, { id, n }).find({ id, n })
							})
					return {
						identity,
						signIn: c.staff
							? login(base, "sign_in", [identity, staff], {
									connections: 1000,
									sla: { millis: 600_000 },
									workload: [workload(identity, { program }), workload(staff, { grant })]
								})
							: login(base, "sign_in", [identity], {
									connections: 1000,
									sla: { millis: 600_000 },
									workload: [workload(identity, { program })]
								})
					}
				}
				case "Account put": {
					const identity = role(
						base,
						"identity",
						{ Account },
						{ writes: { Account: "write" }, contexts, scope: {} }
					)
					const program = ChangeSet.empty(identity).put(
						Account,
						query(identity).rule((q) => {
							const rows = q.relation("rows", { id: Account.fields.id, n: Account.fields.n })
							const { id, n } = v(Account, "account")
							return q.match(rows, { id, n }).find({ id, n })
						})
					)
					return {
						identity,
						signIn: c.staff
							? login(base, "sign_in", [identity, staff], {
									connections: 1000,
									sla: { millis: 600_000 },
									workload: [workload(identity, { program }), workload(staff, { grant })]
								})
							: login(base, "sign_in", [identity], {
									connections: 1000,
									sla: { millis: 600_000 },
									workload: [workload(identity, { program })]
								})
					}
				}
				case "Grant read": {
					const identity = role(
						base,
						"identity",
						{ Account, Grant },
						{ writes: {}, contexts, scope: {} }
					)
					const program = query(identity).rule((q) => {
						const { id, role: held } = v(Grant, "grant")
						return q.match(Grant, { id, role: held }).find({ id, role: held })
					})
					return {
						identity,
						signIn: c.staff
							? login(base, "sign_in", [identity, staff], {
									connections: 1000,
									sla: { millis: 600_000 },
									workload: [workload(identity, { program }), workload(staff, { grant })]
								})
							: login(base, "sign_in", [identity], {
									connections: 1000,
									sla: { millis: 600_000 },
									workload: [workload(identity, { program })]
								})
					}
				}
			}
		}
		const { identity, signIn } = identityOf()
		return {
			version: { schema: base, logins: [signIn] },
			roles: c.staff ? [identity, staff] : [identity]
		}
	}

/** The statements setting what each variant of a ChangeSet member's flight sets for its later statements to its text
 * over nothing (runtime/write/flight.ts ServedWrite `nothingRecorded`), what an explain sends before them: none of a
 * read's. */
const nothingRecordedOf = (member: ServedMember): ReadonlyArray<string> => {
	const variants = (v: ServedVariants): ReadonlyArray<string> => {
		switch (v.kind) {
			case "change": {
				const set = v.change.program.nothingRecorded
				return set.kind === "set" ? [set.text] : []
			}
			case "split":
				return [...variants(v.holding), ...variants(v.lacking)]
		}
	}
	return member.kind === "change" ? variants(member.variants) : []
}

/** A placeholder of a statement's text, $n, its number captured. */
const placeholder = regex("\\$([0-9]+)", "gu")

/** A NULL for each placeholder $n of `sql`, up to its greatest: what the extended protocol binds to the EXPLAIN of it,
 * whose generic plan reads none of them. */
const placeholders = (sql: string): ReadonlyArray<null> =>
	Array.from(
		{
			length: Arr.reduce(Array.from(Str.matchAll(placeholder)(sql)), 0, (most, m) =>
				Math.max(most, Number(m[1]))
			)
		},
		() => null
	)

/**
 * A case: installs the case's schema and login as `grizzle generate` drafts and serves them; then, for each role of the
 * login, on a session of its own as the login that enters the role, a fresh backend whose type cache no other user
 * filled, asks PostgreSQL for the generic plan (EXPLAIN (GENERIC_PLAN)) of every statement its served file says a call
 * of each of its members may send (program/statements.ts servedStatements). PostgreSQL checks EXECUTE against the role
 * on every function the plan evaluates as it plans and starts it: each a domain the statement coerces into calls in its
 * CHECK, a constant it folds among them. Oracle: PostgreSQL's planner, which plans every statement as its role.
 */
export const statementGrantsCase = (c: StatementGrantsCase, k: Case<StatementGrantsFeature>) =>
	Effect.gen(function* () {
		const built: Array<ReturnType<ReturnType<typeof buildOf>>> = []
		const generated = yield* installGenerated(
			(name) => {
				const b = buildOf(c)(name)
				built.push(b)
				return b.version
			},
			{ label: "statement_grants", ambient: ordinarySession }
		)
		const at = defined(built[0], "the installation was built")
		const parsed = servedFile(
			defined(generated.served.get("sign_in"), "the served file of sign_in")
		)
		assert.ok(parsed.ok, "the served file of sign_in parses")
		const file = parsed.value
		const statements = servedStatements(file)
		const s = yield* Substrate
		for (const r of at.roles) {
			const members = defined(statements.get(r.name), `the served members of role ${r.name}`)
			const session = yield* s.session({
				...worldSession(generated.installed.world(r), claimsOfNoFact),
				label: r.name
			})
			const form = Option.getOrThrowWith(
				Arr.findFirst(file.roles, (f) => f.name === r.name),
				() => new Error(`the served form of role ${r.name}`)
			)
			yield* session.begin
			for (const text of Arr.flatMap(form.members, nothingRecordedOf)) {
				yield* session.values(text, [])
			}
			for (const [member, calls] of members) {
				for (const call of calls) {
					for (const statement of call.statements) {
						const planned = yield* Effect.result(
							session.values(`EXPLAIN (GENERIC_PLAN) ${statement.sql}`, placeholders(statement.sql))
						)
						assert.ok(
							Result.isSuccess(planned),
							`role ${r.name} plans its member ${member}'s ${statement.step} statement: ${Result.isFailure(planned) ? Formatter.format(planned.failure) : ""}\n${statement.sql}\n${Formatter.format(c)}`
						)
					}
				}
			}
			yield* session.rollback
		}
		if (c.claims && c.program === "Account read") {
			k.note("a claim of a roster decoded by a role whose relations hold none")
		}
		if (c.program === "Grant read") {
			k.note("a roster's field read")
		}
		if (c.program === "Account put") {
			k.note("a write")
		}
		if (c.staff) {
			k.note("a second role writing the roster's field")
		}
	})
