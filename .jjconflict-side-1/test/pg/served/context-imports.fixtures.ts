/** What the property of context-imports.test.ts reads: its schema, its role and login, its space and its model. */
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { closedId } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	closed,
	context,
	login,
	relation,
	role,
	schema,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { migratedOnceTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

/**
 * A query that matches a context reads the session's claims, so an import of it under an empty bind map is no relation
 * of the schema's alone, however closed the relations beside the context: it is read in the session that runs it,
 * never frozen at the installation.
 *
 * The schema is metis's `powers` gate (@metis/schema/gates), cut to its shape: the closed truth table Holds of which
 * Clerk user holds which Power, and `powers`, the powers of the call's session, which matches the context Session and
 * Holds at its `sub`. The program `mine` imports `powers` under an empty bind map, as every metis gate does
 * (`r.match(powers, { power: "operate" })`), and finds each power. Its every relation is closed, so a reading of its
 * import's reads that leaves the context out takes it for a closed derivation, stores it as a table filled at
 * migration from the migrating session's claims (none: refused, 22P02), and, filled, answers every session with the
 * installation's rows.
 *
 * A case opens two Dbs at once, each with a drawn subject's token (ann's, bob's or cat's, who holds no power), and each
 * reads `mine`: each answers exactly the powers Holds gives its own subject.
 */
/** The Clerk users a token may sign in as. */
const Who = closed.ordered("Who", ["u_ann", "u_bob", "u_cat"])

const Power = closed.ordered("Power", ["edit", "review", "operate"])

/** Which Clerk user holds which power: ann edits and reviews, bob operates, cat holds none. */
const held = [
	{ sub: "u_ann", power: "edit" },
	{ sub: "u_ann", power: "review" },
	{ sub: "u_bob", power: "operate" }
] as const

const Holds = closed.relation(
	"Holds",
	{ sub: closedId(Who), power: closedId(Power) },
	["sub", "power"],
	held
)

/** An ordinary relation, so the installation holds a table a program could write. */
const Note = relation("Note", { sub: closedId(Who) }, ["sub"])

/** The signed-in Clerk user: the `sub` of the verified token's top level. */
const Session = context.claims("Session", { sub: closedId(Who) })

export const gatesAt = (name: string) => {
	const base = schema(name, [Who, Power, Holds, Note], [])
	/** The powers of the call's session: each one Holds gives its signed-in Clerk user. */
	const powers = query(base).rule((r) => {
		const { sub } = v(Session, "session")
		const { power } = v(Holds, "held")
		return r.match(Session, { sub }).match(Holds, { sub, power }).find({ power })
	})
	/** The session's powers, read through `powers` imported under an empty bind map. */
	const mine = query(base).rule((r) => {
		const { power } = v(powers, "mine")
		return r.match(powers, { power }).find({ power })
	})
	const staff = role(base, "staff", wholeEntriesOf(base), {
		writes: {},
		contexts: [Session],
		scope: {}
	})
	return {
		base,
		staff,
		desk: login(base, "desk", [staff], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(staff, { mine })]
		})
	}
}

/** The installation migrated once per member (support/installed.ts migratedOnceTemplate). */
export const gatesTemplate = migratedOnceTemplate({
	declaredIn: import.meta,
	name: "context imports",
	stored: [],
	live: [],
	options: {
		label: "gates",
		first: (name) => {
			const gates = gatesAt(name)
			return { schema: gates.base, logins: [gates.desk] }
		},
		later: [],
		apply: { kind: "noPlaceholders" },
		declared: () => noDeclarations
	}
})

const subjects = ["u_ann", "u_bob", "u_cat"] as const
export type Subject = (typeof subjects)[number]

/** Two sessions open at once, each its own subject's. */
interface GatesCase {
	readonly first: Subject
	readonly second: Subject
}

export const gatesCase: Gen<GatesCase> = (source) => ({
	first: source.draw(element(subjects)),
	second: source.draw(element(subjects))
})

/** The powers `subject`'s session reads through `mine`, by the specification: Holds's at its sub, by name. */
export const powersOf = (subject: Subject): ReadonlyArray<string> =>
	Arr.sort(
		Arr.map(
			Arr.filter(held, (h) => h.sub === subject),
			(h): string => h.power
		),
		Str.Order
	)

export type GatesFeature =
	| "two sessions of one subject"
	| "two sessions of distinct subjects"
	| "a session holding powers"
	| "a session holding none"

/** What a case reaches. */
export const featuresOf = (c: GatesCase): ReadonlyArray<GatesFeature> => [
	c.first === c.second ? "two sessions of one subject" : "two sessions of distinct subjects",
	...Arr.map([c.first, c.second], (s): GatesFeature =>
		powersOf(s).length > 0 ? "a session holding powers" : "a session holding none"
	)
]
