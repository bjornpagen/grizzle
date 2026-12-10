/**
 * A read of a sealed unit's rows at no key of it is admitted where no member that founds the unit reads a relation the
 * reading member writes (analysis/isolation/borrows.ts memberBorrows `sweeps`, sweepFaults; program/isolation/
 * certification.ts refusedMembers): each unit at a key is founded whole by one transaction and then closed, so one
 * statement sees each founding whole or not at all, and a founding it misses follows the reader in a serial order unless
 * the founder reads what the reader writes, an edge back that closes a cycle. edullm's list reads Lesson, under the
 * sealed unit Package, at a catalog's entries across every package, and writes Listed under Catalog; its publisher
 * founds packages and reads no Listed.
 *
 * The box: Lesson(package, entry) under unit Package, sealed or not; Listed(catalog, entry) under unit Catalog. The
 * lister reads Lesson at entry = :entry alone and puts Listed at catalog = :catalog. Lesson is founded by a publisher
 * member inserting it at :package that reads Lesson alone or Listed too, or by a role of no change member writing it by
 * direct SQL: 6 cases.
 *
 * Oracle: the specification: with Package unsealed, or founded by direct SQL, whose reads no fact states, the lister is
 * refused `key` at Package, missing package; with a publisher reading Listed, refused `sweep` at Package naming the
 * publisher and Listed; else the installation is proved, the lister borrowing Catalog alone.
 */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	FieldBinding,
	MemberFacts,
	ReadFact,
	RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import type { MemberName, ReadMode, WrittenBy } from "#compiler/core/certificate.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"
import { refusedMembers } from "#compiler/program/isolation/certification.ts"

interface Case {
	/** Whether Package is sealed. */
	readonly sealed: boolean
	/** Who founds Package: a publisher member reading Lesson alone, one reading Listed too, or direct SQL. */
	readonly founder: "quiet" | "reading" | "direct"
}

/** A case's member's name: every member of a case is a workload's. */
const workloadName = (member: MemberName): string =>
	member.kind === "workload" ? member.name : assert.fail("a member of the case's workload")

const caseGen: Gen<Case> = (s) => ({
	sealed: s.draw(boolean),
	founder: s.draw(element(["quiet", "reading", "direct"]))
})

const facts = (keys: ReadonlyArray<ReadonlyArray<string>>): RelationFacts => ({
	triggerLaws: [],
	keys,
	primary: keys[0] ?? [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references: [],
	containments: [],
	inserts: { kind: "repeatable" },
	upkept: []
})

type UnitPlace =
	Parameters<typeof borrowInstallation>[2] extends ReadonlyMap<string, infer P> ? P : never

const WRITABLE: ReadonlySet<TablePrivilege> = new Set(["SELECT", "INSERT", "UPDATE", "DELETE"])

const served: WrittenBy = {
	kind: "served",
	inserts: true,
	updates: false,
	deletes: [],
	grouped: []
}

const installationOf = (c: Case) =>
	borrowInstallation(
		new Map([
			["Lesson", facts([["package", "entry"]])],
			["Listed", facts([["catalog", "entry"]])]
		]),
		[
			new Map<string, ReadonlySet<TablePrivilege>>([
				["Lesson", WRITABLE],
				["Listed", WRITABLE]
			])
		],
		new Map<string, UnitPlace>([
			["Lesson", { unit: "Package", fields: [{ key: "package", field: "package" }] }],
			["Listed", { unit: "Catalog", fields: [{ key: "catalog", field: "catalog" }] }]
		]),
		new Map(),
		new Set(c.sealed ? ["Package"] : []),
		new Set(),
		new Map<string, WrittenBy>([
			["Lesson", c.founder === "direct" ? { kind: "direct", roles: ["founder"] } : served],
			["Listed", { kind: "served", inserts: true, updates: true, deletes: [], grouped: [] }]
		]),
		new Map()
	)

const read = (
	relation: string,
	mode: ReadMode,
	bound: NonEmptyReadonlyArray<FieldBinding>
): ReadFact => ({
	relation,
	mode,
	base: mode,
	probes: [],
	group: { bound },
	columns: []
})

const param = (field: string): FieldBinding => ({
	field,
	by: { kind: "param", name: field }
})

const statementOf = (
	writes: MemberFacts["statements"][number]["writes"],
	reads: ReadonlyArray<ReadFact>
): MemberFacts["statements"][number] => ({
	writes,
	reads,
	probes: [],
	cores: [],
	uses: [],
	ctes: [],
	stashes: false,
	fills: []
})

/** The lister: Lesson at :entry across every package, and its put of Listed at :catalog. */
const lister: MemberFacts = {
	name: "list",
	statements: [
		statementOf(
			[
				{
					relation: "Listed",
					op: "insert",
					keyedBy: "arbiter",
					joined: [],
					sets: [],
					certain: true
				}
			],
			[
				read("Lesson", "positive", [param("entry")]),
				read("Listed", "arbiter", [param("catalog"), param("entry")])
			]
		)
	]
}

/** The publisher: its insert of Lesson at :package, reading Listed at :catalog too where it is `reading`. */
const publisherOf = (reading: boolean): MemberFacts => ({
	name: "publish",
	statements: [
		statementOf(
			[
				{
					relation: "Lesson",
					op: "insert",
					keyedBy: "arbiter",
					joined: [],
					sets: [],
					certain: true
				}
			],
			[
				read("Lesson", "arbiter", [param("package"), param("entry")]),
				...(reading ? [read("Listed", "positive", [param("catalog"), param("entry")])] : [])
			]
		)
	]
})

/** A member's proof as its compile records it: its borrows' proof and every relation it writes (LockProof `written`). */
const proofOf = (member: MemberFacts, at: ReturnType<typeof installationOf>) => ({
	...memberBorrows(member, at),
	written: Arr.dedupe(Arr.flatMap(member.statements, (s) => Arr.map(s.writes, (w) => w.relation)))
})

/** What the lister is refused by, each fault by its kind, its relation, its unit and what it names; none if proved. */
const refusalOf = (c: Case): ReadonlyArray<string> | undefined => {
	const at = installationOf(c)
	const members: Parameters<typeof refusedMembers>[0] = [
		{
			at: { login: "app", role: "lister", member: { kind: "workload", name: "list" } },
			facts: proofOf(lister, at)
		},
		...(c.founder === "direct"
			? []
			: [
					{
						at: {
							login: "app",
							role: "publisher",
							member: { kind: "workload" as const, name: "publish" }
						},
						facts: proofOf(publisherOf(c.founder === "reading"), at)
					}
				])
	]
	const refused = refusedMembers(members)
	return Arr.isReadonlyArrayNonEmpty(refused)
		? Arr.flatMap(refused, ({ member, faults }) =>
				Arr.map(faults, (f) =>
					f.kind === "key"
						? `${workloadName(member.member)}: key ${f.relation} at ${f.unit}, missing ${Arr.join(f.missing, ",")}`
						: f.kind === "sweep"
							? `${workloadName(member.member)}: sweep ${f.relation} at ${f.unit}, ${workloadName(f.founder.member)} reads ${f.edge}`
							: `${workloadName(member.member)}: ${f.kind} ${f.relation}`
				)
			)
		: undefined
}

export const aReadOfSealedUnitsAtNoKeyIsAdmittedWhereNoFounderReadsWhatItWrites = property.exhaust(
	finite(caseGen),
	{
		box: "Lesson under Package (sealed or not), Listed under Catalog; the lister reads Lesson at :entry and puts Listed; Package founded by a publisher reading Lesson alone, Listed too, or by direct SQL",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				assert.deepEqual(
					refusalOf(c),
					!c.sealed || c.founder === "direct"
						? ["list: key Lesson at Package, missing package"]
						: c.founder === "reading"
							? ["list: sweep Lesson at Package, publish reads Listed"]
							: undefined,
					`${c.sealed ? "sealed" : "unsealed"} Package founded ${c.founder}: the lister's refusal`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a read of sealed units at no key is admitted unless a member founding the unit reads what the reader writes, or a role founds it by direct SQL"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\tconst edge = read === undefined ? undefined : m.facts.written.find((w) => read.has(w))\n",
				replacement: "\t\t\tconst edge = undefined\n",
				why: "A sweep is admitted whatever its unit's founders read: the publisher reading Listed, which the lister writes, leaves the lister proved; the property fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t\tif (!at.sealed.has(place.unit) || at.foundedDirectly.has(place.unit)) {\n",
				replacement: "\t\t\t\tif (true) {\n",
				why: "A read of a sealed unit at no key is a key fault as any unit's is: the lister is refused at Package though its publisher reads nothing it writes; the property fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\t\tby.get(relation)?.kind !== "served"\n',
				replacement: "\t\t\tfalse\n",
				why: "A unit a role founds by direct SQL is judged by its members' founders alone, who are none: the lister is proved though no fact says what the direct founding reads; the property fails."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\treturn unit !== undefined && at.sealed.has(unit) ? [unit] : []\n",
				replacement: "\t\t\t\treturn []\n",
				why: "No member founds a unit: the publisher reading Listed founds nothing, and the lister is proved; the property fails."
			}
		]
	}
)
