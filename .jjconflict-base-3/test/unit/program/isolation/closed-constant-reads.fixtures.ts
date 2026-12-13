/** What closed-constant-reads.test.ts reads: its drawn login, compiled for READ COMMITTED as generate compiles it. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, natural } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { closed, context, login, relation, role, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin } from "#test/support/change-login.ts"

/**
 * What the write's rule matches: Compiled itself (`relation`); Compiled and the closed relation Weight at its policy
 * (`closed`, a filter reading `Weight.at` at its policy); the reviewer's query entry ReviewedCompile over Compiled, every compile (`entry`); or that entry where the
 * session's user holds the power `review` (`gated`, metis's holds("review")).
 */
export type Drawn = "relation" | "closed" | "entry" | "gated"

const drawns = ["relation", "closed", "entry", "gated"] as const satisfies ReadonlyArray<Drawn>

export const drawnGen: Gen<Drawn> = (source) => source.draw(element(drawns))

const Clerk = str.regex("^user_[0-9A-Za-z]{1,64}$")
const Session = context.claims("Session", { sub: Clerk })
const Power = closed.ordered("Power", ["review", "edit"])
const Policy = closed.ordered("Policy", ["strict", "loose"])
const Weight = closed.relation(
	"Weight",
	{ policy: closedId(Policy), note: natural },
	["policy"],
	[
		{ policy: "strict", note: 2n },
		{ policy: "loose", note: 1n }
	]
)

/**
 * The login of a case, metis's reviewer_app in small (blueprint logins.ts ReviewedCompile, review login.ts judgeTask):
 * Grant (clerk, power), Compiled (package, policy), its policy a closed id of the roster Policy, and Judgment (package,
 * note), and the closed relation Weight (policy, note), read from its installed constants; the reviewer's query entry ReviewedCompile, every compile where the case is `gated` and the session's user
 * holds the power `review` (a query over Session and Grant bound at the power, as metis's holds), else every compile;
 * and one ChangeSet inserting Judgment through a rule that matches Compiled where the case is `relation`, Compiled
 * filtered by Weight's note at its policy (`Weight.at`) where it is `closed`, else ReviewedCompile, at the package its parameter names. The entry's view decodes policy by the roster's names constant (physical/ddl/
 * constants.ts addRosters), which the rule reads wherever it matches the entry, compiled with no database over the
 * artifacts its served file compiles over.
 */
export const reviewLoginOf = (drawn: Drawn) => {
	const Grant = relation("Grant", { clerk: Clerk, power: closedId(Power) }, ["clerk", "power"])
	const Compiled = relation("Compiled", { package: natural, policy: closedId(Policy) }, ["package"])
	const Judgment = relation("Judgment", { package: natural, note: natural }, ["package", "note"])
	const Review = schema(
		"ClosedConstantReads",
		[Power, Policy, Weight, Grant, Compiled, Judgment],
		[]
	)
	const holding = query(Review).rule((r) => {
		const { sub } = v(Session, "session")
		return r
			.match(Session, { sub })
			.match(Grant, { clerk: sub, power: param("power", closedId(Power)) })
			.find({})
	})
	const reviewed = query(Review).rule((r) => {
		const { package: pkg, policy } = v(Compiled, "reviewedCompile")
		return (drawn === "gated" ? r.match(holding.bind({ power: "review" }), {}) : r)
			.match(Compiled, { package: pkg, policy })
			.find({ package: pkg, policy })
	})
	const reviewer = role(
		Review,
		"reviewer",
		{ Grant, Compiled, Judgment, ReviewedCompile: reviewed },
		{ writes: { Judgment: "insert" }, contexts: [Session], scope: {} }
	)
	const judge = ChangeSet.empty(reviewer).insert(
		reviewer.relations.Judgment,
		query(reviewer).rule((r) => {
			const pkg = param("package", natural)
			const { policy: chosen } = v(Compiled, "chosen")
			const found =
				drawn === "relation"
					? r.match(Compiled, { package: pkg })
					: drawn === "closed"
						? r
								.match(Compiled, { package: pkg, policy: chosen })
								.where(Logic.ge(Weight.at("note", chosen), 1n))
						: r.match(reviewer.relations.ReviewedCompile, { package: pkg })
			return found.find({ package: pkg, note: param("note", natural) })
		})
	)
	const value = login(Review, "reviewer_app", [reviewer], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(reviewer, { judge })]
	})
	return changeLogin(value)
}
