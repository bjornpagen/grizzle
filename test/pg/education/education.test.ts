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
					"test/pg/education/education.test.ts#educationSuites/laws:-:0.0.0.0.0.0.1.0.0.0.0.0.1.1.1.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.3.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					'a migration whose roster AttendanceStatus leaves out "Present": the next installation\'s declared reads of the student\'s Attendance were drawn at "Present", which its own field still listed, and grizzle refused the read as MalformedDescription, where the model wanted the migration applied (STRANGER\'s red on 2978c439; invalid/migrations.ts withMembers)',
				since: "2026-11-30"
			},
			{
				token: ReplayToken(
					"test/pg/education/education.test.ts#educationSuites/laws:-:0.0.1.1.0.2.9.0.0.0.0.0.0.0.0.0.0.0.0.0.6.0.1.1.c.3.2.0.2.0.0.0.1.0.3.0.1.0.2.0.0.0.2.0.3.0.3.0.0.0.0.0.3.0.2.0.0.0.0.0.2.0.3.0.0.0.0.0.3.0.2.0.2.0.e.0.1.0.2.0.3.0.4.0.0.0.2.0.3.0.2.0.1.0.0.0.0.0.3.0.1.0.d.0.0.0.0.0.0.0.3.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.3.0.1.0.1.0.2.0.1.0.0.0.1.0.3.0.2.0.3.0.3.0.0.0.2.0.1.0.3.0.3.0.0.0.0.0.0.0.0.0.3.0.1.0.3.0.0.0.1.0.4.0.3.0.3.0.0.0.0.0.0.0.3.0.0.0.0.0.1.0.0.0.2.0.0.0.0.0.1.0.0.0.1.0.3.0.0.0.2.0.0.0.2.0.2.0.1.0.0.0.0.0.1.0.0.0.1.0.1.0.0.0.0.0.1.0.1.0.2.0.1.0.0.0.2.0.1.0.2.0.1.0.1.0.2.0.3.0.1.0.3.0.0.0.2.0.0.0.0.0.0.0.2.0.0.0.1.0.3.0.3.0.0.0.0.0.2.0.0.0.0.0.1.0.3.0.3.0.0.0.0.0.1.0.0.0.1.0.0.0.2.0.1.0.1.0.0.0.2.0.2.0.0.0.2.0.2.0.d.0.1.0.0.0.0.0.2.0.2.0.d.0.1.0.0.0.3.0.1.0.2.0.d.0.0.0.0.0.3.0.0.0.0.0.3.0.0.0.0.0.2.0.0.0.0.0.0.0.1.0.0.0.3.0.1.0.0.0.0.0.2.0.3.0.1.0.7.0.2.0.1.0.0.0.1.0.0.0.2.0.7.0.2.0.0.0.0.0.0.0.2.0.3.0.4.0.0.0.1.0.0.0.0.0.4.0.2.0.1.0.1.0.0.0.1.0.2.0.3.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.1.0.1.0.1.0.1.0.0.0.0.0.1.0.r.0.0.0.0.0.0.0.1.0.0.0.4.0.2.0.15.0.1g.0.0.0.0.0.x.0.0.0.0.0.1.0.3.0.0.0.1.0.2.0.0.0.0.0.2.0.1.0.1.0.7.0.1.0.3.0.0.0.0.0.0.0.1e.0.0.0.0.0.1.0.2.0.1k.0.2.0.p.0.10.0.0.0.2.0.t.0.0.0.1.0.0.0.2.0.14.0.1.0.s.0.0.0.0.0.1.0.9.0.1.0.0.0.0.0.2.0.1.0.1.0.1d.0.0.0.1.0.0.0.0.0.0.0.0.0.1.0.1r.0.2.0.7.0.1p.0.1.0.0.0.k.0.p.0.4.0.2.0.1.0.1.0.q.0.0.0.4.0.1.0.k.0.2.0.3.0.5.0.0.0.2.0.0.0.0.0.1.0.1.0.4.0.1.0.2.0.1.0.0.0.3.0.5.0.0.0.6.0.0.0.0.0.4.0.1.0.p.0.0.0.0.0.3.0.1.0.1.0.0.0.1.0.0.0.3.0.1.0.o.0.0.0.1.0.2.0.5.0.1.0.0.0.0.0.2.0.0.0.2.0.2.0.1.0.0.0.0.0.4.0.0.0.2.0.2.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"action 18's migration adds a key over Assignment's teacher: the teacher's AttendanceBook, over the immutable Attendance beside its Enrollment and the teacher's Assignment and Teacher of the enrollment's section, reads Enrollment at the row Attendance's INSERT probes at its id, whose enrollment the probed row carries into Enrollment's id through the containment of Attendance's enrollment in it, so grizzle seals the read (analysis/isolation/borrows.ts containedSeal), no point there, and drafts the migration, refused at drift; the model sealed a read only where no lock key held it, held Enrollment at its section's group by lookups of Teacher and of Assignment at its new key, outside the role, and wanted the migration refused, OutsideRole (lane S-MODEL)",
				since: "2026-12-07"
			},
			{
				token: ReplayToken(
					"test/pg/education/education.test.ts#educationSuites/laws:-:0.0.0.0.0.0.0.2.2.2.1.1.0.3.3.3.3.2.2.3.8.1.3.0.9.3.0.0.3.0.3.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.1.0.2.0.8.0.1.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.2.0.0.0.0.0.2.0.0.0.0.0.0.0.1.0.2.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.7.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.2.0.0.0.0.0.0.0.0.0.1.0.2.0.2.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.12.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1i.0.0.0.0.0.2.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4.0.0.0.5.0.0.0.3.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"action 13's migration, which grizzle drafts and applies, where the model wanted it refused when it compiles: its next installation's writes read an immutable relation a containment seals, which the model's borrow rules judged by a ladder of their own, apart from grizzle's (the class of the token above; the full suite's red at ff54af38, replayed by S-MODEL; model/session/writes.ts readHold)",
				since: "2026-12-07"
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
				original: "\t\tcontainedAt(base, supply, target, o, relation, row.held) &&\n",
				replacement: "\t\tfalse &&\n",
				why: "A read a containment seals is held only at a lock key (model/session/writes.ts containedAt, readHold): the teacher's AttendanceBook, an entry over the immutable Attendance under its key over (enrollment, day), reads Enrollment at the row Attendance's INSERT probes at its id, whose enrollment the probed row carries into Enrollment's id through the containment of Attendance's enrollment in it, a read grizzle seals (analysis/isolation/borrows.ts containedSeal), and the model refuses the kept cases' migrations, where grizzle drafts them."
			}
		]
	}
])
