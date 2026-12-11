/**
 * What sealed-reference-laws.test.ts reads: a package's content under a sealed unit, a learner's snapshots and attempts
 * under the learner's unit, a derived relation pairing each snapshot of an item with its attempt beside the item's
 * content (Closed, qti-pie's ClosedSnapshot), and a law over it, compiled as generate compiles a login.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	derived,
	login,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin } from "#test/support/change-login.ts"

/** The change member a case reads the faults of: the content's founding write, or a learner's snapshot or attempt. */
export type Write = "the content's founding" | "a learner's snapshot" | "a learner's attempt"

/** The member of the login's workload that makes each write. */
export const memberOf = (write: Write): string => {
	switch (write) {
		case "the content's founding":
			return "founding"
		case "a learner's snapshot":
			return "snapshot"
		case "a learner's attempt":
			return "attempt"
	}
}

const writes = [
	"the content's founding",
	"a learner's snapshot",
	"a learner's attempt"
] as const satisfies ReadonlyArray<Write>

/** A case: the change member its login holds. */
export const writeGen: Gen<Write> = (source) => source.draw(element(writes))

/** The derived relation whose holding the property reads. */
export const closedName = "Closed"

/** A document of a package's content, written whole by the package's founding. */
const Doc = relation("Doc", { package: int4, path: int4 }, ["package", "path"])
/** An item of a package's test, written whole by the package's founding beside its documents. */
const Member = relation("Member", { package: int4, path: int4 }, ["package", "path"])
/** A learner's saved response to an item, at an instant. */
const Snapshot = relation("Snapshot", { child: int4, package: int4, path: int4, at: int4 }, [
	"child",
	"package",
	"path",
	"at"
])
/** A learner's one attempt at an item, at an instant. */
const Attempt = relation("Attempt", { child: int4, package: int4, path: int4, at: int4 }, [
	"child",
	"package",
	"path"
])

/**
 * The case's login: Doc and Member under the sealed unit of the package; Snapshot and Attempt under the learner's unit,
 * each held to a document of the content by a containment, never to Member, so no key of Member a learner's row names
 * is one a containment into it proves stood first; Closed, each snapshot of an item beside its attempt and the item,
 * reading Member by reference, at a package a learner's row reaches through Doc; the check that no snapshot follows its attempt, which no served read reaches; and one
 * role whose workload makes each write, so each is a write another call can make beside any one of them.
 */
export const sealedLogin = () => {
	const base = schema(
		"SealedReferenceLaws",
		[Doc, Member, Snapshot, Attempt],
		[
			unit.sealed("Package", { package: int4 }, "keyed"),
			unit("Learner", { child: int4 }, "keyed"),
			contained(on(Snapshot, "package", "path"), on(Doc, "package", "path")),
			contained(on(Attempt, "package", "path"), on(Doc, "package", "path"))
		]
	)
	const Closed = derived(
		closedName,
		query(base).rule((r) => {
			const { child, package: pkg, path, at } = v(Snapshot, "snapshot")
			const { at: attempted } = v(Attempt, "attempt")
			return r
				.match(Snapshot, { child, package: pkg, path, at })
				.match(Attempt, { child, package: pkg, path, at: attempted })
				.match(Member, { package: pkg, path })
				.find({ child, package: pkg, path, saved: at, attempted })
		})
	)
	const top = schema.extend(
		[base],
		"SealedReferenceLaws_1",
		[Closed],
		[check("NeverAfter", Closed, (c) => Logic.le(c.saved, c.attempted))]
	)
	const writer = role(
		top,
		"writer",
		{ Doc, Member, Snapshot, Attempt },
		{
			writes: { Doc: "insert", Member: "insert", Snapshot: "insert", Attempt: "insert" },
			contexts: [],
			scope: {}
		}
	)
	return changeLogin(
		login(top, "app", [writer], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [
				workload(writer, {
					documents: ChangeSet.empty(writer).insert(Doc, []),
					founding: ChangeSet.empty(writer).insert(Member, []),
					snapshot: ChangeSet.empty(writer).insert(Snapshot, []),
					attempt: ChangeSet.empty(writer).insert(Attempt, [])
				})
			]
		})
	)
}
