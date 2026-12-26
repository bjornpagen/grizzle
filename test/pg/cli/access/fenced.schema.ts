/**
 * A join past the planner's cap, reading part of a relation (test/pg/cli/access.test.ts). `past` joins Member and
 * Section and reads Section's `test` and `section`, never its `engine`. `unplaced` (a read) and `place` (a write) reach
 * a member by seven Steps and keep the members `past` does not hold: seven Steps, the member and the two relations
 * inside the antijoin are ten relations in one join, over the planner's cap of eight, so the planner fences the
 * antijoin's inner side. `placer`'s roles hold SELECT on the columns its programs read, `engine` not among them, so
 * each statement must name no other column of Section.
 */

import * as g from "@bjornpagen/grizzle/schema"

const Member = g.relation("Member", { test: g.int8, start: g.int8 }, (m) => [m.test, m.start])
const Section = g.relation("Section", { test: g.int8, section: g.int8, engine: g.int8 }, (s) => [
	s.test,
	s.section
])
const Step = g.relation("Step", { from: g.int8, to: g.int8 }, (s) => [s.from, s.to])
const Placed = g.relation("Placed", { test: g.int8, start: g.int8 }, (p) => [p.test, p.start])

export const Catalog = g.schema("Catalog", [Member, Section, Step, Placed], [])

/** Each member with a section before its start. */
export const past = g.query("past", Catalog).rule((r) => {
	const { m, s } = r.vars({ m: Member, s: Section })
	return r
		.atom(Member, { test: m.test, start: m.start })
		.atom(Section, { test: m.test, section: s.section })
		.select(g.lt(s.section, m.start))
		.project({ test: m.test, start: m.start })
})

/** The members seven Steps from `test` with no section before their start. */
export const unplaced = g
	.query("unplaced", Catalog)
	.params({ test: g.int8 })
	.rule((r, p) => {
		const { a, b, c, d, e, f, h, m } = r.vars({
			a: Step,
			b: Step,
			c: Step,
			d: Step,
			e: Step,
			f: Step,
			h: Step,
			m: Member
		})
		return r
			.atom(Step, { from: p.test, to: a.to })
			.atom(Step, { from: a.to, to: b.to })
			.atom(Step, { from: b.to, to: c.to })
			.atom(Step, { from: c.to, to: d.to })
			.atom(Step, { from: d.to, to: e.to })
			.atom(Step, { from: e.to, to: f.to })
			.atom(Step, { from: f.to, to: h.to })
			.atom(Member, { test: h.to, start: m.start })
			.select(r.antijoin(past.bind({}), { test: h.to, start: m.start }))
			.project({ test: h.to, start: m.start })
	})

/** Places the members seven Steps from `test` with no section before their start. */
export const place = g.updateProgram(
	"place",
	Catalog,
	g.call,
	g
		.transition(Catalog)
		.params({ test: g.int8 })
		.changes((u, p) => [
			u.insert(Placed, (r) => {
				const { a, b, c, d, e, f, h, m } = r.vars({
					a: Step,
					b: Step,
					c: Step,
					d: Step,
					e: Step,
					f: Step,
					h: Step,
					m: Member
				})
				return r
					.atom(Step, { from: p.test, to: a.to })
					.atom(Step, { from: a.to, to: b.to })
					.atom(Step, { from: b.to, to: c.to })
					.atom(Step, { from: c.to, to: d.to })
					.atom(Step, { from: d.to, to: e.to })
					.atom(Step, { from: e.to, to: f.to })
					.atom(Step, { from: f.to, to: h.to })
					.atom(Member, { test: h.to, start: m.start })
					.select(r.antijoin(past.bind({}), { test: h.to, start: m.start }))
					.project({ test: h.to, start: m.start })
			})
		]),
	[],
	[],
	() => []
)

export const placer = g.principal(
	"placer",
	Catalog,
	[],
	[unplaced],
	[place],
	[],
	[],
	[],
	[],
	[Catalog]
)
export const app = g.loginRole("app", Catalog, [placer], 4, 2_000)
