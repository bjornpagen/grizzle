/**
 * The typed errors and failure classification Grizzle.Emit.Errors prints into a login module (lane T2-ERRORS), run
 * from the fixture login's golden (compiler/lower/test/golden/errors/web.errors.g.js, printed by
 * grizzle-lower-errors): every drawn failure of a read, a write and a refusable write is answered as run.ts answers it
 * (unclaimed, failedWrite, refusedFor and readRows, with ACCESS-REFUSALS' AccessRefused for a 42501 at the prologue or
 * the statement); every GZ801 of the lease as run.ts's bindingRefusalOf; the fence's diagnosis as run.ts's diagnose.
 *
 * Oracle: a model, run.ts's classification restated over the fixture's domains and refusal table.
 *
 * Features: a domain's CHECK, a refusal by its DETAIL, a refusal read after the rollback, a concurrent change, the
 * fence, a drift code, a deadline, a privilege at the prologue, a privilege at the statement, CommitUnknown, a lost
 * connection, a binding refusal, a defect.
 */

import {
	alignFailedOf,
	Deadline,
	diagnosisFailedOf,
	leaseFailedOf,
	readFailedOf,
	staleOfOf,
	writeFailedOf
} from "#golden/errors/web.errors.g.js"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Exit } from "effect"

type Feature =
	| "a domain's CHECK"
	| "a refusal by its DETAIL"
	| "a refusal read after the rollback"
	| "a concurrent change"
	| "the fence"
	| "a drift code"
	| "a deadline"
	| "a privilege at the prologue"
	| "a privilege at the statement"
	| "CommitUnknown"
	| "a lost connection"
	| "a binding refusal"
	| "a defect"

/** A failure as the host reports it (transport.g.d.ts PgFailure). */
type Failure =
	| {
			readonly tag: "Server"
			readonly code: string
			readonly constraint: string
			readonly detail: string
			readonly hint: string
			readonly message: string
			readonly fatal: boolean
	  }
	| { readonly tag: "Lost"; readonly message: string }

/** What a classifier answered: its error's fields, as plain data, or a defect. */
type Answer = Readonly<Record<string, unknown>> | "defect"

const domains: ReadonlyMap<string, string> = new Map([
	["ItemId_check", "ItemId"],
	["StandardId_check", "StandardId"]
])

/** The fixture's refusals, in order: SQLSTATE, constraint, id, how its violating rows are learned. */
const refusals = [
	{ code: "23505", constraint: "Alignment_pkey", id: "Alignment.key", violating: "Detail" },
	{ code: "23503", constraint: "Alignment_Item_fkey", id: "Alignment.item", violating: "Read" },
	{ code: "23514", constraint: "Alignment_window_check", id: "Alignment.window", violating: "Detail" },
	{ code: "23505", constraint: "Alignment_pkey", id: "Alignment.again", violating: "Detail" }
] as const

const driftCodes: ReadonlySet<string> = new Set(["0A000", "26000", "42P05", "42883", "42P01", "42703", "XX000"])
const timeoutCodes: ReadonlySet<string> = new Set(["57014", "55P03", "25P04"])

const session = { diagnosed: "Migrating" } as const
const who = { role: "editor", dbRole: "r_editor", claims: "{}" } as const

/** run.ts's unclaimed, the fence's diagnosis answering the session's reason. */
const unclaimed = (f: Failure): Answer => {
	if (f.tag === "Lost") {
		return { _tag: "Unavailable", retry: "safe", phase: "connection", detail: f.message }
	}
	const domain = f.code === "23514" ? domains.get(f.constraint) : undefined
	if (domain !== undefined) {
		return { _tag: "DomainRefused", domain }
	}
	if (
		(f.code === "GZ001" && f.constraint === "grizzle_fence") ||
		driftCodes.has(f.code) ||
		f.code.startsWith("23")
	) {
		return { _tag: "Stale", reason: session.diagnosed }
	}
	return {
		_tag: "Unavailable",
		retry: "safe",
		phase: timeoutCodes.has(f.code) ? "deadline" : "server",
		detail: `${f.code}: ${f.message}`
	}
}

/** readRows: a 42501 at the prologue (1) or the statement (2) is AccessRefused; anything else unclaimed. */
const readModel = (f: Failure, at: number): Answer =>
	f.tag === "Server" && f.code === "42501" && (at === 1 || at === 2)
		? {
				_tag: "AccessRefused",
				retry: "never",
				role: who.role,
				cause: { tag: "Privilege", at: at === 1 ? "role" : "statement", detail: f.message }
			}
		: unclaimed(f)

/** failedWrite with no refusal: a lost connection or a FATAL at COMMIT (3) is CommitUnknown. */
const writeModel = (f: Failure, at: number): Answer =>
	f.tag === "Lost" || (f.fatal && at === 3)
		? { _tag: "CommitUnknown", retry: "never", phase: "connection" }
		: readModel(f, at)

/** failedWrite with the fixture's refusals (findFirst), the violating read answering `violating`. */
const alignModel = (f: Failure, at: number, violating: ReadonlyArray<string>): Answer => {
	if (f.tag === "Lost" || (f.fatal && at === 3)) {
		return writeModel(f, at)
	}
	const refusal = refusals.find((r) => r.code === f.code && r.constraint === f.constraint)
	if (refusal === undefined) {
		return writeModel(f, at)
	}
	if (refusal.violating === "Detail") {
		return { _tag: "Refused", constraint: refusal.id, violating: { tag: "Confirmed", keys: ["(a)", "(b c)"] } }
	}
	return {
		_tag: "Refused",
		constraint: refusal.id,
		violating: violating.length === 0 ? { tag: "ConcurrentChange" } : { tag: "Confirmed", keys: violating }
	}
}

/** An Effect's failure as plain data, or `defect` when it died. */
const answered = (run: () => Effect.Effect<never, unknown, Deadline>): Answer => {
	const exit = Effect.runSyncExit(Effect.provideService(Effect.flip(run()), Deadline, {}))
	if (Exit.isFailure(exit)) {
		return "defect"
	}
	const error: unknown = exit.value
	if (typeof error !== "object" || error === null) {
		return "defect"
	}
	// Every own field, `cause` among them: an Error's cause is own but not enumerable, so a spread would drop it.
	return Object.fromEntries(
		Object.getOwnPropertyNames(error)
			.filter((key) => key !== "stack" && key !== "message")
			.map((key) => [key, Reflect.get(error, key)])
	)
}

interface Drawn {
	readonly lost: boolean
	readonly code: string
	readonly constraint: string
	readonly at: number
	readonly fatal: boolean
	readonly violating: ReadonlyArray<string>
}

const codes = ["23514", "23505", "23503", "23P01", "42501", "GZ001", "0A000", "42P01", "57014", "25P04", "53300"] as const
const constraints = [
	"ItemId_check",
	"Alignment_pkey",
	"Alignment_Item_fkey",
	"Alignment_window_check",
	"grizzle_fence",
	"other"
] as const

const drawnGen: Gen<Drawn> = (source) => ({
	lost: source.draw(boolean),
	code: source.draw(element(codes)),
	constraint: source.draw(element(constraints)),
	at: source.draw(element([0, 1, 2, 3] as const)),
	fatal: source.draw(boolean),
	violating: source.draw(element([[], ["(k)"]] as const))
})

const failureOf = (d: Drawn): Failure =>
	d.lost
		? { tag: "Lost", message: "gone" }
		: {
				tag: "Server",
				code: d.code,
				constraint: d.constraint,
				detail: '{(a),"(b c)"}',
				hint: "",
				message: "refused",
				fatal: d.fatal
			}

/** The features a classification reached. */
const noteOf = (c: Case<Feature>, answer: Answer, d: Drawn): void => {
	if (answer === "defect") {
		c.note("a defect")
		return
	}
	switch (answer["_tag"]) {
		case "DomainRefused":
			c.note("a domain's CHECK")
			break
		case "Refused":
			c.note(d.code === "23503" ? "a refusal read after the rollback" : "a refusal by its DETAIL")
			if (d.code === "23503" && d.violating.length === 0) {
				c.note("a concurrent change")
			}
			break
		case "Stale":
			c.note(d.code === "GZ001" ? "the fence" : "a drift code")
			break
		case "AccessRefused":
			c.note(d.at === 1 ? "a privilege at the prologue" : "a privilege at the statement")
			break
		case "CommitUnknown":
			c.note("CommitUnknown")
			break
		case "Unavailable":
			c.note(d.lost ? "a lost connection" : "a deadline")
			break
	}
}

/** Every failure of a read, a write and a refusable write is answered as run.ts answers it. */
export const everyFailureIsClassifiedAsRunTsClassifiesIt = property.exhaust(finite(drawnGen), {
	needs: {},
	situations: [
		"a domain's CHECK",
		"a refusal by its DETAIL",
		"a refusal read after the rollback",
		"a concurrent change",
		"the fence",
		"a drift code",
		"a privilege at the prologue",
		"a privilege at the statement",
		"CommitUnknown",
		"a lost connection",
		"a deadline"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check: (_, c: Case<Feature>) => (d) =>
		Effect.sync(() => {
			const f = failureOf(d)
			const read = answered(() => readFailedOf(session, who, f, d.at))
			assert.deepEqual(read, readModel(f, d.at), "the read's answer")
			const write = answered(() => writeFailedOf(session, who, f, d.at))
			assert.deepEqual(write, writeModel(f, d.at), "the write's answer")
			const align = answered(() => alignFailedOf(session, who, { violating: d.violating }, f, d.at))
			assert.deepEqual(align, alignModel(f, d.at, d.violating), "the refusable write's answer")
			noteOf(c, read, d)
			noteOf(c, align, d)
		}),
	oracle: { kind: "second-implementation", name: "run.ts's classification restated over the fixture" },
	box: "a lost or server failure of eleven SQLSTATEs, six constraints, four frame indexes, FATAL or not, and a violating read of no key or one",
	kept: [],
	kills: [
		{
			file: "compiler/lower/test/golden/errors/web.errors.g.js",
			original: 'failure.tag === "Lost" || failure.fatal && at === 3',
			replacement: 'failure.tag === "Lost"',
			why: "a FATAL answering COMMIT read as Unavailable, retry safe, where the write's fate is unknown"
		},
		{
			file: "compiler/lower/test/golden/errors/web.errors.g.js",
			original: "if (at === 1) {",
			replacement: "if (at === 0) {",
			why: "a 42501 at the prologue's SET ROLE read as the server's, not AccessRefused"
		},
		{
			file: "compiler/lower/test/golden/errors/web.errors.g.js",
			original: 'case "ItemId_check": {',
			replacement: 'case "ItemId_chk": {',
			why: "a domain's CHECK read as staleness, not DomainRefused"
		}
	]
})

interface Lease {
	readonly hint: string
	readonly detail: string
}

const kinds = ["unrecorded", "unverified", "not-live", "definition-differs", "wrong-owner", "not-released", "stale"] as const
const details = ["", "c_1", "{o,r}", '{"o w",r}', "{o,r,x}", "{o}"] as const

const leaseGen: Gen<Lease> = (source) => ({
	hint: source.draw(element(kinds)),
	detail: source.draw(element(details))
})

/** run.ts's bindingRefusalOf: the HINT one of six kinds, the DETAIL non-empty, `{owner,relation}` for four. */
const leaseModel = (l: Lease): Answer => {
	if (l.detail === "") {
		return "defect"
	}
	switch (l.hint) {
		case "unrecorded":
			return { _tag: "BindingRefused", retry: "never", refusal: { kind: "unrecorded", contract: l.detail } }
		case "unverified":
			return { _tag: "BindingRefused", retry: "never", refusal: { kind: "unverified", fingerprint: l.detail } }
		case "not-live":
		case "definition-differs":
		case "wrong-owner":
		case "not-released": {
			const pair = l.detail === "{o,r}" ? ["o", "r"] : l.detail === '{"o w",r}' ? ["o w", "r"] : []
			const [owner, relation] = pair
			return owner === undefined || relation === undefined
				? "defect"
				: { _tag: "BindingRefused", retry: "never", refusal: { kind: l.hint, owner, relation } }
		}
		default:
			return "defect"
	}
}

/** Every GZ801 of the lease is BindingRefused of its kind, or a defect for any other shape; others are Unavailable. */
export const everyBindingRefusalIsItsKindOrADefect = property.exhaust(finite(leaseGen), {
	needs: {},
	situations: ["a binding refusal", "a defect"] satisfies ReadonlyArray<Reached<Feature>>,
	check: (_, c: Case<Feature>) => (l) =>
		Effect.sync(() => {
			const failure: Failure = {
				tag: "Server",
				code: "GZ801",
				constraint: "",
				detail: l.detail,
				hint: l.hint,
				message: "refused",
				fatal: false
			}
			const answer = answered(() => leaseFailedOf(failure))
			assert.deepEqual(answer, leaseModel(l), "the lease's answer")
			c.note(answer === "defect" ? "a defect" : "a binding refusal")
			const other = answered(() => leaseFailedOf({ ...failure, code: "53300" }))
			assert.deepEqual(other, { _tag: "Unavailable", retry: "safe", phase: "server", detail: "refused" }, "another code")
		}),
	oracle: { kind: "second-implementation", name: "run.ts's bindingRefusalOf restated" },
	box: "seven HINTs (the six kinds and another) by six DETAILs (empty, a contract, a pair, a quoted pair, three, one)",
	kept: [],
	kills: []
})

/** The fence's diagnosis: a reason it names, Behind with no internals, a defect for any other text. */
export const theDiagnosisAnswersItsReason = property.exhaust(
	finite<string>((source) => source.draw(element(["Behind", "Migrating", "Migrated", "Incompatible", "Ahead"] as const))),
	{
		needs: {},
		situations: ["the fence", "a defect"] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (cell) =>
			Effect.sync(() => {
				const answer = answered(() => staleOfOf(cell))
				assert.deepEqual(answer, cell === "Ahead" ? "defect" : { _tag: "Stale", reason: cell }, "the reason")
				c.note(answer === "defect" ? "a defect" : "the fence")
				const missing: Failure = {
					tag: "Server",
					code: cell === "Behind" ? "3F000" : "42P01",
					constraint: "",
					detail: "",
					hint: "",
					message: "missing",
					fatal: false
				}
				assert.deepEqual(answered(() => diagnosisFailedOf(missing)), { _tag: "Stale", reason: "Behind" }, "no internals")
			}),
		oracle: { kind: "second-implementation", name: "run.ts's diagnose restated" },
		box: "the four reasons and one other text",
		kept: [],
		kills: []
	}
)
