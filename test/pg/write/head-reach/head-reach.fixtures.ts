/**
 * What head-reach.test.ts installs: Claim(step, attempt, kind), keyed (step, attempt), `attempt` a place whose group is
 * the step, mutable inside the unit Steps; the role `clerk`, which writes the claims of kind 1 alone through a
 * filtered query entry (it inserts, deletes and stamps among them), and `filer`, which inserts any claim; and filer's
 * workload, `file`, the insert of claims with their attempts left out.
 */
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4, place } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { login, mutable, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

/** The installation under the schema name `name`. */
export const claimsAt = (name: string) => {
	const Claim = relation("Claim", { step: int4, attempt: place, kind: int4 }, ["step", "attempt"])
	const base = schema(name, [Claim], [unit("Steps", { step: int4 }), mutable(Claim)])
	const ones = query(base).rule((r) => {
		const { step, attempt, kind } = v(Claim, "c")
		return r
			.match(Claim, { step, attempt, kind })
			.where(Logic.eq(kind, 1))
			.find({ step, attempt, kind })
	})
	const clerk = role(
		base,
		"clerk",
		{ Ones: ones },
		{ writes: { Ones: "write" }, contexts: [], scope: {} }
	)
	const filer = role(
		base,
		"filer",
		{ Claim },
		{ writes: { Claim: "insert" }, contexts: [], scope: {} }
	)
	return {
		Claim,
		base,
		login: login(base, "claims", [clerk, filer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(filer, { file: ChangeSet.empty(filer).insert(filer.relations.Claim, []) })
			]
		})
	}
}

export const claimsTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "head reach",
	stored: [],
	live: [],
	options: {
		label: "claims",
		first: (name) => {
			const s = claimsAt(name)
			return { schema: s.base, logins: [s.login] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})
