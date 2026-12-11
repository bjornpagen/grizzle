/**
 * What borrow-sites.test.ts reads: its logins, compiled as generate compiles them, and each named member's proof under
 * the borrow rules over the installation of its login's writes (program/isolation/borrows.ts installedBorrows).
 */

import { boolean, element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { type MemberBorrows, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type { Borrow, BorrowFault } from "#compiler/core/certificate.ts"
import {
	borrowFacts,
	installationWrites,
	installedBorrows
} from "#compiler/program/isolation/borrows.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { natural, int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	contained,
	context,
	login,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { succeeded } from "#test/support/assert.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

/**
 * A case: a learner's answer in a sitting, its session a row of the learner's unit (keyed by child first) or a fact
 * outside every unit (keyed by stage first); the answer in the learner's current stage (`current`), its session read at
 * the stage another row of the learner's unit holds, a chain of two lookups; the answer in any of the learner's
 * sessions (`anySession`), the package read at each session the learner's child holds, a set of the learner's rows;
 * a learner's answer at its buddy's score (`buddy`), the score read at the child another row of the learner's unit
 * holds; or metis's operator permission (MR-OPS-GAPS G5), a grant read at the person the signed-in clerk's account
 * holds.
 */
export type Case =
	| { readonly kind: "sitting"; readonly session: (typeof SESSIONS)[number] }
	| { readonly kind: "current" }
	| { readonly kind: "anySession" }
	| { readonly kind: "buddy" }
	| { readonly kind: "grant" }

/** Where a sitting's session sits: under the learner's unit, keyed by child first, or outside every unit. */
const SESSIONS = ["under Learner", "outside every unit"] as const

export const caseGen: Gen<Case> = (s) =>
	s.draw(boolean)
		? s.draw(
				element([
					{ kind: "grant" },
					{ kind: "current" },
					{ kind: "anySession" },
					{ kind: "buddy" }
				] as const)
			)
		: { kind: "sitting", session: s.draw(element(SESSIONS)) }

/** A child's unit, and a package's. */
const Learner = unit("Learner", { child: int4 }, "keyed")
const Package = unit("Package", { package: int4 }, "keyed")

/**
 * A sitting's login: TestSession (child, stage, package), the package a learner's stage delivers, keyed by child first
 * under Learner or by stage first outside every unit, which an enrolment inserts; Node (package, path), a package's
 * documents under Package, which an author inserts; and Attempt (child, stage, path) under Learner, which the learner's
 * `answer` inserts from its parameters where its stage's package holds the document: a read of Node at the package the
 * read of TestSession at (child, stage) finds. Each other role writes through a ChangeSet of its own, as every login of
 * this file's does: a role that runs none writes nothing (program/isolation/borrows.ts installationWrites), so the
 * relations it declares writes of would be unwritten, and every read of them sealed without a borrow.
 */
const sittingValue = (session: (typeof SESSIONS)[number]) => {
	const TestSession = relation(
		"TestSession",
		{ child: int4, stage: int4, package: int4 },
		session === "under Learner" ? ["child", "stage"] : ["stage", "child"]
	)
	const Node = relation("Node", { package: int4, path: int4 }, ["package", "path"])
	const Attempt = relation("Attempt", { child: int4, stage: int4, path: int4 }, [
		"child",
		"stage",
		"path"
	])
	const Sitting = schema("Sitting", [TestSession, Node, Attempt], [Learner, Package])
	const author = role(
		Sitting,
		"author",
		{ Node },
		{ writes: { Node: "insert" }, contexts: [], scope: {} }
	)
	const enrolment = role(
		Sitting,
		"enrolment",
		{ TestSession },
		{ writes: { TestSession: "insert" }, contexts: [], scope: {} }
	)
	const learner = role(
		Sitting,
		"learner",
		{ TestSession, Node, Attempt },
		{ writes: { Attempt: "insert" }, contexts: [], scope: {} }
	)
	const l = learner.relations
	const answer = ChangeSet.empty(learner).insert(
		l.Attempt,
		query(learner).rule((r) => {
			const child = param("child", int4)
			const stage = param("stage", int4)
			const path = param("path", int4)
			const { package: pkg } = v(l.TestSession, "s")
			return r
				.match(l.TestSession, { child, stage, package: pkg })
				.match(l.Node, { package: pkg, path })
				.find({ child, stage, path })
		})
	)
	return login(Sitting, "app", [author, enrolment, learner], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [
			workload(learner, { answer }),
			workload(author, { publish: ChangeSet.empty(author).insert(author.relations.Node, []) }),
			workload(enrolment, {
			TestSession: ChangeSet.empty(enrolment).insert(enrolment.relations.TestSession, [])
			})
		]
	})
}

/**
 * The current stage's login: TestSession (child, stage, package) under Learner, keyed by child first, and Current
 * (child, stage), the stage a learner is in, under Learner, keyed by child, both inserted by an enrolment; Node and
 * Attempt as a sitting's. The learner's `answer` inserts Attempt at its child, its current stage and its path, where
 * that stage's package holds the document: a read of Node at the package the read of TestSession at (child, the stage
 * the read of Current at child finds) finds, qti-pie's ledger's Package content read at a package learned through a
 * chain of the learner's rows.
 */
const currentValue = () => {
	const TestSession = relation("TestSession", { child: int4, stage: int4, package: int4 }, [
		"child",
		"stage"
	])
	const Current = relation("Current", { child: int4, stage: int4 }, ["child"])
	const Node = relation("Node", { package: int4, path: int4 }, ["package", "path"])
	const Attempt = relation("Attempt", { child: int4, stage: int4, path: int4 }, [
		"child",
		"stage",
		"path"
	])
	const Sitting = schema("Current", [TestSession, Current, Node, Attempt], [Learner, Package])
	const author = role(
		Sitting,
		"author",
		{ Node },
		{ writes: { Node: "insert" }, contexts: [], scope: {} }
	)
	const enrolment = role(
		Sitting,
		"enrolment",
		{ TestSession, Current },
		{ writes: { TestSession: "insert", Current: "insert" }, contexts: [], scope: {} }
	)
	const learner = role(
		Sitting,
		"learner",
		{ TestSession, Current, Node, Attempt },
		{ writes: { Attempt: "insert" }, contexts: [], scope: {} }
	)
	const l = learner.relations
	const answer = ChangeSet.empty(learner).insert(
		l.Attempt,
		query(learner).rule((r) => {
			const child = param("child", int4)
			const path = param("path", int4)
			const { stage } = v(l.Current, "c")
			const { package: pkg } = v(l.TestSession, "s")
			return r
				.match(l.Current, { child, stage })
				.match(l.TestSession, { child, stage, package: pkg })
				.match(l.Node, { package: pkg, path })
				.find({ child, stage, path })
		})
	)
	return login(Sitting, "app", [author, enrolment, learner], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [
			workload(learner, { answer }),
			workload(author, { publish: ChangeSet.empty(author).insert(author.relations.Node, []) }),
			workload(enrolment, {
			TestSession: ChangeSet.empty(enrolment).insert(enrolment.relations.TestSession, []),
			Current: ChangeSet.empty(enrolment).insert(enrolment.relations.Current, [])
			})
		]
	})
}

/**
 * The any-session login: a sitting's, its TestSession under Learner. The learner's `answer` inserts Attempt at its child,
 * a stage and a path, where a package of any of its sessions holds the document: a read of Node at the package each row
 * of TestSession at the learner's child holds, no whole declared key, a set of the learner's rows the call holds while
 * it borrows Learner at the child (qti-pie's ledger reads Package content at the packages of a learner's item sessions
 * so).
 */
const anySessionValue = () => {
	const TestSession = relation("TestSession", { child: int4, stage: int4, package: int4 }, [
		"child",
		"stage"
	])
	const Node = relation("Node", { package: int4, path: int4 }, ["package", "path"])
	const Attempt = relation("Attempt", { child: int4, stage: int4, path: int4 }, [
		"child",
		"stage",
		"path"
	])
	const Sitting = schema("AnySession", [TestSession, Node, Attempt], [Learner, Package])
	const author = role(
		Sitting,
		"author",
		{ Node },
		{ writes: { Node: "insert" }, contexts: [], scope: {} }
	)
	const enrolment = role(
		Sitting,
		"enrolment",
		{ TestSession },
		{ writes: { TestSession: "insert" }, contexts: [], scope: {} }
	)
	const learner = role(
		Sitting,
		"learner",
		{ TestSession, Node, Attempt },
		{ writes: { Attempt: "insert" }, contexts: [], scope: {} }
	)
	const l = learner.relations
	const answer = ChangeSet.empty(learner).insert(
		l.Attempt,
		query(learner).rule((r) => {
			const child = param("child", int4)
			const path = param("path", int4)
			const { package: pkg } = v(l.TestSession, "s")
			return r
				.match(l.TestSession, { child, package: pkg })
				.match(l.Node, { package: pkg, path })
				.find({ child, stage: param("stage", int4), path })
		})
	)
	return login(Sitting, "app", [author, enrolment, learner], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [
			workload(learner, { answer }),
			workload(author, { publish: ChangeSet.empty(author).insert(author.relations.Node, []) }),
			workload(enrolment, {
			TestSession: ChangeSet.empty(enrolment).insert(enrolment.relations.TestSession, [])
			})
		]
	})
}

/**
 * The buddy's login: Buddy (child, buddy), the learner each learner is paired with, and Score (child, score), each under
 * Learner keyed by child, inserted by an enrolment; Attempt as a sitting's. The learner's `answer` inserts Attempt at its
 * child, stage and path where its buddy holds a score: a read of Score at the child the read of Buddy at the learner's
 * child finds, a Learner row keying Learner at another key.
 */
const buddyValue = () => {
	const Buddy = relation("Buddy", { child: int4, buddy: int4 }, ["child"])
	const Score = relation("Score", { child: int4, score: int4 }, ["child"])
	const Attempt = relation("Attempt", { child: int4, stage: int4, path: int4 }, [
		"child",
		"stage",
		"path"
	])
	const Pairs = schema("Buddy", [Buddy, Score, Attempt], [Learner])
	const enrolment = role(
		Pairs,
		"enrolment",
		{ Buddy, Score },
		{ writes: { Buddy: "insert", Score: "insert" }, contexts: [], scope: {} }
	)
	const learner = role(
		Pairs,
		"learner",
		{ Buddy, Score, Attempt },
		{ writes: { Attempt: "insert" }, contexts: [], scope: {} }
	)
	const l = learner.relations
	const answer = ChangeSet.empty(learner).insert(
		l.Attempt,
		query(learner).rule((r) => {
			const child = param("child", int4)
			const { buddy } = v(l.Buddy, "b")
			const { score } = v(l.Score, "s")
			return r
				.match(l.Buddy, { child, buddy })
				.match(l.Score, { child: buddy, score })
				.find({ child, stage: score, path: param("path", int4) })
		})
	)
	return login(Pairs, "app", [enrolment, learner], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [
			workload(learner, { answer }),
			workload(enrolment, {
				Buddy: ChangeSet.empty(enrolment).insert(enrolment.relations.Buddy, []),
				Score: ChangeSet.empty(enrolment).insert(enrolment.relations.Score, [])
			})
		]
	})
}

/**
 * metis's operator permission as MR-OPS-GAPS's mini repro states it: Account (clerk → person) and Grant (person,
 * program), which an admin inserts; Origin (number, origin) contained in Item (number); and `plain`'s `assignPlain`,
 * inserting Origin from its parameters where the signed-in clerk's account's person holds the grant "assign": a read of
 * Grant at the person the read of Account at the session's clerk finds and the constant program.
 */
const grantValue = () => {
	const Clerk = str.regex("^user_[0-9A-Za-z]{1,64}$")
	const Program = str.regex("^[a-z]{1,16}$")
	const Session = context.claims("Session", { sub: Clerk })
	const Account = relation("Account", { clerk: Clerk, person: natural }, ["clerk"])
	const Grant = relation("Grant", { person: natural, program: Program }, ["person", "program"])
	const Item = relation("Item", { number: natural }, ["number"])
	const Origin = relation("Origin", { number: natural, origin: natural }, ["number"])
	const relations = { Account, Grant, Item, Origin } as const
	const Probe = schema(
		"PolicedProbe",
		[Account, Grant, Item, Origin],
		[contained(on(Origin, "number"), on(Item, "number"))]
	)
	const admin = role(Probe, "admin", relations, {
		writes: { Account: "insert", Grant: "insert", Item: "insert" },
		contexts: [],
		scope: {}
	})
	const plain = role(Probe, "plain", relations, {
		writes: { Origin: "insert" },
		contexts: [Session],
		scope: {}
	})
	const p = plain.relations
	const assignPlain = ChangeSet.empty(plain).insert(
		p.Origin,
		query(plain).rule((r) => {
			const { sub } = v(Session, "s")
			const { person } = v(p.Account, "a")
			return r
				.match(Session, { sub })
				.match(p.Account, { clerk: sub, person })
				.match(p.Grant, { person, program: "assign" })
				.find({ number: param("number", natural), origin: param("origin", natural) })
		})
	)
	return login(Probe, "probe_app", [admin, plain], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [
			workload(plain, { assignPlain }),
			workload(admin, {
				Account: ChangeSet.empty(admin).insert(admin.relations.Account, []),
				Grant: ChangeSet.empty(admin).insert(admin.relations.Grant, []),
				Item: ChangeSet.empty(admin).insert(admin.relations.Item, [])
			})
		]
	})
}

/** The role and member each case proves. */
const provedOf = (c: Case) => {
	switch (c.kind) {
		case "sitting":
			return { value: sittingValue(c.session), role: "learner", member: "answer" }
		case "current":
			return { value: currentValue(), role: "learner", member: "answer" }
		case "anySession":
			return { value: anySessionValue(), role: "learner", member: "answer" }
		case "buddy":
			return { value: buddyValue(), role: "learner", member: "answer" }
		case "grant":
			return { value: grantValue(), role: "plain", member: "assignPlain" }
	}
}

/**
 * The case's member's proof under the borrow rules, one for each variant its flight sends, over the installation its
 * login's writes give: its login compiled as generate compiles it (changeLogin, compiledMembers), and the facts each
 * variant's compile extracted.
 */
export const proofsOf = (c: Case): ReadonlyArray<MemberBorrows> => {
	const proved = provedOf(c)
	const compiled = changeLogin(proved.value)
	const installation = installedBorrows(
		borrowFacts(compiled.artifacts),
		succeeded(installationWrites(compiled.artifacts, [compiled]), "the login's writes")
	)
	return Arr.flatMap(compiledMembers(compiled), (m) =>
		m.role === proved.role && m.member === proved.member
			? Arr.map(m.facts, (facts) => memberBorrows(facts, installation))
			: []
	)
}

const childAt = { field: "child", source: { kind: "param", name: "child" } } as const
const stageAt = { field: "stage", source: { kind: "param", name: "stage" } } as const

/** A fault by its kind, relation and the key fields it leaves, as the test names a fault it finds. */
export const faultText = (f: BorrowFault): string =>
	`${f.kind} ${f.relation}${f.kind === "key" ? ` ${Arr.join(f.missing, ",")}` : ""}`

/** The learner's current stage, read at its child under Learner: a held lookup whose stage keys its session. */
const currentStageAt = {
	field: "stage",
	source: {
		kind: "found",
		site: {
			kind: "held",
			relation: "Current",
			keys: [[childAt]],
			columns: ["stage"],
			under: { kind: "unit", unit: "Learner" }
		},
		column: "stage"
	}
} as const

/**
 * The borrows the rules prove of a case's member (the oracle), restated apart from the code: the learner's answer
 * borrows Learner exclusively at its child and Package shared at the package its session holds, the session's row read
 * at (child, stage), held under Learner where the session sits in it, learned where it is a fact outside every unit,
 * its stage the call's or, in its current stage, the stage the learner's Current row holds, itself held under Learner
 * at the child, so the session is read at a found key; at its buddy's score, Learner at its child and at the buddy its
 * Buddy row holds there, held under Learner itself, one borrow taking the unit at both, its shared read of the score
 * within the exclusive borrow; the operator's permission read borrows nothing, every relation it reads an immutable
 * fact outside every unit.
 */
export const expectedOf = (c: Case): ReadonlyArray<Borrow> =>
	c.kind === "grant"
		? []
		: c.kind === "buddy"
			? [
					{
						lock: { kind: "unit", unit: "Learner" },
						mode: "exclusive",
						at: "flight",
						keys: [
							{ kind: "bound", keys: [[childAt]] },
							{
								kind: "held",
								relation: "Buddy",
								keys: [[childAt]],
								columns: ["buddy"],
								under: { kind: "unit", unit: "Learner" }
							}
						]
					}
				]
			: [
					{
						lock: { kind: "unit", unit: "Learner" },
						mode: "exclusive",
						at: "flight",
						keys: [{ kind: "bound", keys: [[childAt]] }]
					},
					{
						lock: { kind: "unit", unit: "Package" },
						mode: "shared",
						at: "flight",
						keys: [
							c.kind === "anySession"
								? {
										kind: "held",
										relation: "TestSession",
										keys: [[childAt]],
										columns: ["package"],
										under: { kind: "unit", unit: "Learner" }
									}
								: c.kind === "current"
									? {
											kind: "held",
											relation: "TestSession",
											keys: [[childAt, currentStageAt]],
											columns: ["package"],
											under: { kind: "unit", unit: "Learner" }
										}
									: c.session === "under Learner"
										? {
												kind: "held",
												relation: "TestSession",
												keys: [[childAt, stageAt]],
												columns: ["package"],
												under: { kind: "unit", unit: "Learner" }
											}
										: {
												kind: "learned",
												relation: "TestSession",
												keys: [[stageAt, childAt]],
												columns: ["package"]
											}
						]
					}
				]
