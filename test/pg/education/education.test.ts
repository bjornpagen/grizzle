/**
 * The school system's laws hold for every writer, whatever it is handed. Programs over the education installation first
 * write once through every role that writes (support.ts everyWriterApplies), then draw every action kind with live,
 * stale and wild inputs: Dbs of every role opened with live, stale and wild tokens,
 * applies of lawful and law-breaking facts, direct SQL writers that take on roles, hand-set claims and write
 * at every isolation level, interruptions, migrations, catalog changes and wild JavaScript values. After every action
 * the stored facts are the model's, whose reality keeps every law of the base (the driver's laws-hold invariant), and
 * a witness a law shows a world names only values its caller submitted or holds whole.
 */
import { ReplayToken } from "@bjornpagen/testing/property"
import { educationTests, everyWriterApplies } from "#test/pg/education/support.ts"
import { everyAction } from "#test/support/worlds/drive/suite.ts"
import { everyRole } from "#test/support/worlds/generate/weights.ts"

const required = [
	"invariant:laws-hold",
	"a witness was shown",
	"teacher apply applied",
	"teacher apply invariant-rejected",
	"school_admin apply applied",
	"school_admin apply invariant-rejected",
	"importer apply applied",
	"student apply applied"
] as const

/**
 * Education: laws, a property for each suite:
 * - laws: every educational law holds for every writer under every invalid input.
 */
export const educationSuites = educationTests([
	{
		key: "laws",
		roles: everyRole,
		lead: everyWriterApplies(required),
		focus: everyAction,
		steps: 16,
		cases: 24,
		realization: "per-case",
		required,
		properties: [{ kind: "witnesses" }, { kind: "reach" }],
		kept: [
			{
				token: ReplayToken(
					"test/pg/education/education.test.ts#educationSuites/laws:-:0.0.0.0.0.0.1.0.0.0.0.0.1.1.1.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.3.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					'a migration whose roster AttendanceStatus leaves out "Present": the next installation\'s declared reads of the student\'s Attendance were drawn at "Present", which its own field still listed, and grizzle refused the read as MalformedDescription, where the model wanted the migration applied (STRANGER\'s red on 2978c439; invalid/migrations.ts withMembers)',
				since: "2026-11-30"
			}
		],
		kills: [
			{
				file: "test/support/worlds/model/rosters.ts",
				original: "\trosterIn(base, closed).members\n",
				replacement:
					"\tstaleCopies.getOrInsertComputed(closed, () => rosterIn(base, closed).members)\nconst staleCopies = new Map<string, Arr.NonEmptyReadonlyArray<string>>()\n",
				why: "A roster's members are read from a copy kept by the roster's name, the first version's, as each field of its handles carried one (model/rosters.ts rosterMembers): after a migration whose AttendanceStatus leaves out \"Present\", the next installation's declared get read of the student's Attendance is drawn at \"Present\", which grizzle refuses as MalformedDescription, and the migration dies realizing the student's reads."
			},
			{
				file: "test/support/worlds/model/session/writes.ts",
				original:
					"\t\t\t\t\t\trow.key === undefined && !containedAt(base, supply, target, o, relation, row.held)\n",
				replacement: "\t\t\t\t\t\trow.key === undefined\n",
				why: "A read a containment seals is held only at a lock key (model/session/writes.ts containedAt): the teacher's AttendanceBook, an entry over the immutable Attendance under its key over (enrollment, day), reads Enrollment at the row Attendance's INSERT probes at its id, whose enrollment the probed row carries into Enrollment's id through the containment of Attendance's enrollment in it, a read grizzle seals (analysis/isolation/borrows.ts containedSeal), and the model refuses the kept case's migration at action 12, BorrowRefused at the teacher's read of Enrollment, where grizzle drafts it."
			}
		]
	}
])
