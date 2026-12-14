/** What page-first.test.ts reads: its schema, its template, its space and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Order, String as Str } from "effect"
import { planNodes } from "#bench/harness/explain.ts"
import { outline } from "#bench/query/support/plans.ts"
import type { Anchor } from "#compiler/live/index.ts"
import { RowKey } from "#compiler/live/key.ts"
import { closedId } from "#compiler/public/fields.ts"
import { type InputOrigin, query, type TermOf, v } from "#compiler/public/query.ts"
import { closed, context, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { answered, paged } from "#compiler/public/workload.ts"
import { runWindow } from "#test/pg/lower-shapes/page-keys.fixtures.ts"
import {
	advisedExplain,
	caseTransaction,
	fullWorldRole,
	lawsHold,
	servedPageRead,
	unadvisedExplain,
	unadvisedPageRead
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { sealedEntrySql } from "#test/support/session-seal.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"
import { paramInputText } from "#test/support/wire.ts"

const Key = str.and(str.bytes(64), str.regex("^.+$", "su"))
const Clerk = str.regex("^user_[a-z]{1,16}$")

/** metis's StaffRole: the directory is the admin's. */
const StaffRole = closed.ordered("StaffRole", ["admin", "teacher"])

/** metis's Session: the signed-in Clerk user. */
const Session = context.claims("Session", { sub: Clerk })

/** metis's ClerkRole: the caller's staff role, a claim of one row where the token states it. */
const ClerkRole = context.claim("ClerkRole", "staff", { role: closedId(StaffRole) })

/** metis's Learner, LearnerStudentOrg and LearnerFullName. */
const Learner = relation("Learner", { learner: Key }, ["learner"])
const StudentOrg = relation("StudentOrg", { learner: Key, org: Key }, ["learner", "org"])
const FullName = relation("FullName", { learner: Key, fullName: Key }, ["learner"])

const Directory = schema("PageFirst", [StaffRole, Learner, StudentOrg, FullName], [])

/** metis's `admin`: the admin session, which every read of the directory matches, a guard of constants alone. */
const admin = query(Directory).rule((r) =>
	r.match(Session, {}).match(ClerkRole, { role: "admin" }).find({})
)

/** metis's `listedName`: a listed student's full name, where it has one. */
const listedName = (student: Readonly<{ learner: TermOf<typeof Key, unknown, InputOrigin> }>) =>
	query(Directory).rule((r) => {
		const { fullName } = v(FullName, "listedName")
		return r.match(FullName, { learner: student.learner, fullName }).find({ fullName })
	})

/**
 * metis's analytics_students.directory (analytics-installation students.ts `directoryStudents`): every learner holding
 * a student role, by learner, each with its full name, under the admin guard. Its window is no driven one (its
 * existence test reads the learner, lower/shapes/page/driver.ts (ii)): D under the window's ORDER BY and LIMIT, a level
 * whose FROM states the guard's claims first and Learner after them.
 */
const directory = query(Directory)
	.rule((r) => {
		const { learner } = v(Learner, "listed")
		return r
			.match(admin, {})
			.match(Learner, { learner })
			.where(r.exists(StudentOrg, { learner }))
			.find({ learner })
	})
	.attach("fullName", listedName, "array")
	.orderBy(["learner", "asc"])

/** The schema installed through its first migration, its reader paging the directory. */
export const firstTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "page first",
	fixture: Directory,
	programs: { directory: answered(paged(directory)) },
	contexts: [Session, ClerkRole],
	label: "page_first",
	ambient: ordinarySession
})

/**
 * Learners stored, numbered 1 to `learners`: learner g keyed `l` and g in six digits, a student but where g mod 10 is 3,
 * named but where g mod 4 is 1.
 *
 * @limitKind derived
 * @owner the page-first witness (page-first.test.ts)
 * @unit rows of Learner
 * @scope one case's load
 * @derivation an entry of Learner's key index is some 16 bytes, so a leaf holds some 400: 3,000 learners are some 8
 *   leaves under a root, so a walk of a window's entries and a read of every learner read different pages
 */
const learners = 3000

/**
 * The rows a window takes.
 *
 * @limitKind derived
 * @owner the page-first witness (page-first.test.ts)
 * @unit rows of a window
 * @scope one window
 * @derivation metis's directory pages twenty students at a time
 */
const size = 20

/** The learner an anchored window is anchored at: a student halfway through the learners. */
const anchorAt = 1500

const keyOf = (g: number): string => `l${Str.padStart(6, "0")(String(g))}`

const isStudent = (g: number): boolean => g % 10 !== 3

/** A window of the page: from the first row, past an anchor, from the last row, or before an anchor. */
type Window = "first" | "after" | "last" | "before"

/** How the installation plans its statements: under the advice its served record ships, or under none (PlanetScale's). */
type Advice = "advised" | "unadvised"

export interface FirstCase {
	readonly window: Window
	readonly advice: Advice
}

export const firstGen: Gen<FirstCase> = (s) => ({
	window: s.draw(element<Window>(["first", "after", "last", "before"])),
	advice: s.draw(element<Advice>(["advised", "unadvised"]))
})

export type FirstFeature = `the ${Window} window` | Advice

const anchorOf: { readonly [W in Window]: Anchor } = {
	first: { kind: "start" },
	after: { kind: "after", key: RowKey([keyOf(anchorAt)]) },
	last: { kind: "end" },
	before: { kind: "before", key: RowKey([keyOf(anchorAt)]) }
}

/**
 * The model of a window: its students in learner order, and the learners a walk of Learner's key from the window's
 * start passes to reach the window's last student in the walk's direction, its own among them: from the first learner,
 * past the anchor, from the last learner, or before the anchor.
 */
const modelOf = (
	window: Window
): { readonly keys: ReadonlyArray<string>; readonly walked: number } => {
	const all = Array.from({ length: learners }, (_, i) => i + 1)
	const walk = {
		first: all,
		after: Arr.filter(all, (g) => g > anchorAt),
		last: Arr.reverse(all),
		before: Arr.reverse(Arr.filter(all, (g) => g < anchorAt))
	}[window]
	const taken = Arr.take(Arr.filter(walk, isStudent), size)
	return {
		keys: Arr.map(Arr.sort(taken, Order.Number), keyOf),
		walked: Option.match(Arr.last(taken), { onNone: () => 0, onSome: (g) => walk.indexOf(g) + 1 })
	}
}

/**
 * One case in its one transaction on `clone`, rolled back at its end: the learners stored and ANALYZEd, the admin's
 * claims entered, and the case's window read as a served Db reads it, under the advice its served record ships or, where
 * the installation's advice is absent, the window's statement whose shape alone carries its plan. The window holds its
 * students in learner order (`modelOf`); under advice the plan laws hold over every window's statement; and its plan
 * reads Learner by a walk of its key's index alone, never whole, the entries it reads at most those the walk from the
 * window's start passes to the window's last student: O(k log n) for every window, from an edge or an anchor alike.
 */
export const runFirst = (
	installed: Installed,
	clone: RolledBack<unknown>,
	c: FirstCase,
	k: Case<FirstFeature>
) =>
	Effect.gen(function* () {
		const { connection } = clone
		const names = namesOf(installed)
		const session = caseTransaction(connection)
		const learner = names.table(Learner)
		const keyed = `'l' || lpad(g::text, 6, '0')`
		const rows = `FROM generate_series(1, ${String(learners)}) AS s(g)`
		for (const sql of [
			sealedEntrySql(installed.installation.names.schema, {
				Session: { sub: "user_admin" },
				ClerkRole: { role: String(names.code(StaffRole, "admin")) }
			}),
			`INSERT INTO ${learner} SELECT ${keyed} ${rows}`,
			`INSERT INTO ${names.table(StudentOrg)} SELECT ${keyed}, 'o' || (g % 7)::text ${rows} WHERE g % 10 <> 3`,
			`INSERT INTO ${names.table(FullName)} SELECT ${keyed}, 'name ' || g::text ${rows} WHERE g % 4 <> 1`,
			`ANALYZE ${learner}, ${names.table(StudentOrg)}, ${names.table(FullName)}`
		]) {
			yield* connection.query(sql, [])
		}
		const role = fullWorldRole(installed, Directory, [Session, ClerkRole])
		const page = yield* (c.advice === "advised" ? servedPageRead : unadvisedPageRead)(
			installed,
			role,
			directory,
			"the directory"
		)
		if (c.advice === "advised") {
			yield* lawsHold(session, page.scope)
		}
		const run = yield* runWindow(
			page.runtime,
			connection,
			{},
			names.installation.names.codes,
			anchorOf[c.window],
			size
		)
		const model = modelOf(c.window)
		assert.deepEqual(
			Arr.sort(
				Arr.map(run.keys, (key) => String(key[0])),
				Order.String
			),
			[...model.keys],
			`${Formatter.format(c)}: the window holds its students in learner order`
		)
		const params = Arr.map(run.params, paramInputText)
		const plan = yield* c.advice === "advised"
			? advisedExplain(session, run.sql, params)
			: unadvisedExplain(session, run.sql, params)
		const table = Str.replaceAll('"', "")(Arr.lastNonEmpty(Str.split(".")(learner)))
		const scans = Arr.filter([...planNodes(plan)], (n) => Option.contains(n.relation, table))
		const read = Arr.reduce(scans, 0, (sum, n) => sum + n.returned.most)
		assert.ok(
			Arr.isArrayNonEmpty(scans) &&
				Arr.every(scans, (n) => n.nodeType === "Index Only Scan") &&
				read <= model.walked,
			`${Formatter.format(c)}: Learner is walked by its key's index alone, ${String(read)} entries read where the walk to the window's last student passes ${String(model.walked)}\n${run.sql}\n${outline(plan, 0)}`
		)
		k.note(`the ${c.window} window`)
		k.note(c.advice)
	})
