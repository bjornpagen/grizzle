/**
 * The world of the analytics end-to-end case (CONTRACT-1 join 1a) and every answer analytics must read from it, written
 * from ~/.cache/qti-service/analytics-now/HEADINGS-1A.md (sha256 662fdf67…182e46), its CONTRACT OWNER RULINGS R1–R9
 * governing. Every row enters metis through grizzle programs (metis/main.ts): packages by publisher_app's `publish`, or
 * `publishUnrecorded` for Old (pre-M1); the sittings by `load`'s `loadSittings`. analytics writes nothing; it reads each
 * read once per child, as analytics_rollup, and the union of a read's answers must be exactly its rows below.
 *
 * Package names are never literals: world.ts names each by the SHA-256 of its canonical bytes, which include its source
 * revision and objectives, so the same item bytes under distinct provenance get distinct names.
 *
 * Cases, each a row set below:
 * - D: A and B hold byte-identical q1 (source versions 1 and 2), issued at repeated places across sittings; each sitting
 *   gets exactly its issued revision's objectives.
 * - D': E and F hold the same (q5, version 1), revisions 50 and 51, objectives o5 and o6: never merged by (identifier,
 *   version).
 * - R4's four objective outcomes of a credited attempt (unreadable is R2's refusal, not a row): stated (B mixes two
 *   resolved objectives with one unresolved, reported as its rows AND its count), stated none (Z, 0/0), stated but
 *   unresolved (U, 0/1), provenance missing (Old). S states an alignment standard: its guid in ObjectiveStandard, its code in ObjectiveStandardCode (R8's split form,
 *   right whichever way the census lands).
 * - R1/R3 completeness: every issued item has exactly one head class, and issued = Σ classes: c7's three sittings hold a
 *   pending latest attempt beside an earlier credit, an unscored head and a scoreless head; Old's q2 is notAttempted.
 * - D2: C (q1 version 3, revision 30, objective o3) is founded after every read above; the same binaries answer the
 *   same rows.
 */

import { Array as Arr, Record as Rec } from "effect"

const Q1 = '<qti-assessment-item identifier="q1">…</qti-assessment-item>'
const Q2 = '<qti-assessment-item identifier="q2">…</qti-assessment-item>'
const Q5 = '<qti-assessment-item identifier="q5">…</qti-assessment-item>'
const Q7 = '<qti-assessment-item identifier="q7">…</qti-assessment-item>'
const Q8 = '<qti-assessment-item identifier="q8">…</qti-assessment-item>'
const Q9 = '<qti-assessment-item identifier="q9">…</qti-assessment-item>'

const guidS = "6f1c1c3e-0b4e-4d7a-9a51-2f3c7d1e8a01"

/** The packages: a recorded source revision and its objectives, or "unrecorded" (founded before M1). */
export const packages = {
	A: {
		files: { "items/q1.xml": Q1 },
		source: { identifier: "q1", version: 1n, revision: 11n },
		objectives: [{ id: "o1" }],
		unresolved: []
	},
	B: {
		files: { "items/q1.xml": Q1 },
		source: { identifier: "q1", version: 2n, revision: 20n },
		objectives: [{ id: "o1" }, { id: "o2" }],
		unresolved: ["undeclared-source"]
	},
	Z: {
		files: { "items/q9.xml": Q9 },
		source: { identifier: "q9", version: 4n, revision: 40n },
		objectives: [],
		unresolved: []
	},
	E: {
		files: { "items/q5.xml": Q5 },
		source: { identifier: "q5", version: 1n, revision: 50n },
		objectives: [{ id: "o5" }],
		unresolved: []
	},
	F: {
		files: { "items/q5.xml": Q5 },
		source: { identifier: "q5", version: 1n, revision: 51n },
		objectives: [{ id: "o6" }],
		unresolved: []
	},
	U: {
		files: { "items/q7.xml": Q7 },
		source: { identifier: "q7", version: 1n, revision: 70n },
		objectives: [],
		unresolved: ["standard-code-no-source"]
	},
	S: {
		files: { "items/q8.xml": Q8 },
		source: { identifier: "q8", version: 1n, revision: 80n },
		objectives: [{ guid: guidS, code: "L.3.1.A" }],
		unresolved: []
	},
	Old: {
		files: { "items/q1.xml": Q1, "items/q2.xml": Q2 },
		source: "unrecorded",
		objectives: [],
		unresolved: []
	},
	C: {
		files: { "items/q1.xml": Q1 },
		source: { identifier: "q1", version: 3n, revision: 30n },
		objectives: [{ id: "o3" }],
		unresolved: []
	}
} as const

export type PackageLetter = keyof typeof packages

/** Every objective's stated source spelling in this world (R6: the closed list is the census's; O3 stays open). */
export const objectiveSource = "case"

/** Founded before the sittings, in this order; then C, after every first read. */
export const foundedBefore: ReadonlyArray<PackageLetter> = [
	"A",
	"B",
	"Z",
	"E",
	"F",
	"U",
	"S",
	"Old"
]
export const foundedAfter: ReadonlyArray<PackageLetter> = ["C"]

/** IssuedItem: (child, stage, package, path, place). */
export const issued = [
	["c1", 1n, "A", "items/q1.xml", 1n],
	["c2", 2n, "A", "items/q1.xml", 3n],
	["c2", 3n, "B", "items/q1.xml", 1n],
	["c3", 4n, "B", "items/q1.xml", 2n],
	["c3", 5n, "Z", "items/q9.xml", 1n],
	["c4", 6n, "Old", "items/q1.xml", 1n],
	["c4", 6n, "Old", "items/q2.xml", 2n],
	["c5", 8n, "E", "items/q5.xml", 1n],
	["c5", 9n, "F", "items/q5.xml", 2n],
	["c6", 10n, "U", "items/q7.xml", 1n],
	["c6", 11n, "S", "items/q8.xml", 1n],
	["c7", 12n, "A", "items/q1.xml", 1n],
	["c7", 13n, "B", "items/q1.xml", 1n],
	["c7", 14n, "Z", "items/q9.xml", 1n]
] as const

/** AttemptGraded: (child, stage, package, path, at, gradedAt), gradedAt >= at; R5: this world loads gradedAt. */
export const graded = [
	["c1", 1n, "A", "items/q1.xml", "T1", "G1"],
	["c2", 2n, "A", "items/q1.xml", "T2", "G2"],
	["c2", 3n, "B", "items/q1.xml", "T3", "G3"],
	["c3", 4n, "B", "items/q1.xml", "T4", "G4"],
	["c3", 4n, "B", "items/q1.xml", "T5", "G5"],
	["c3", 5n, "Z", "items/q9.xml", "T6", "G6"],
	["c4", 6n, "Old", "items/q1.xml", "T7", "G7"],
	["c5", 8n, "E", "items/q5.xml", "T8", "G8"],
	["c5", 9n, "F", "items/q5.xml", "T9", "G9"],
	["c6", 10n, "U", "items/q7.xml", "T10", "G10"],
	["c6", 11n, "S", "items/q8.xml", "T11", "G11"],
	["c7", 12n, "A", "items/q1.xml", "T12", "G12"],
	["c7", 13n, "B", "items/q1.xml", "T14", "G14"],
	["c7", 14n, "Z", "items/q9.xml", "T15", "G15"]
] as const

/** AttemptCredit: (child, stage, package, path, at, earned, maximum), each of a graded attempt. */
export const credits = [
	["c1", 1n, "A", "items/q1.xml", "T1", "1", "1"],
	["c2", 2n, "A", "items/q1.xml", "T2", "0", "1"],
	["c2", 3n, "B", "items/q1.xml", "T3", "1", "1"],
	["c3", 4n, "B", "items/q1.xml", "T4", "1", "1"],
	["c3", 4n, "B", "items/q1.xml", "T5", "0.5", "1"],
	["c3", 5n, "Z", "items/q9.xml", "T6", "1", "1"],
	["c4", 6n, "Old", "items/q1.xml", "T7", "1", "1"],
	["c5", 8n, "E", "items/q5.xml", "T8", "1", "1"],
	["c5", 9n, "F", "items/q5.xml", "T9", "0", "1"],
	["c6", 10n, "U", "items/q7.xml", "T10", "1", "1"],
	["c6", 11n, "S", "items/q8.xml", "T11", "1", "1"],
	["c7", 12n, "A", "items/q1.xml", "T12", "1", "1"]
] as const

/** HeadAttempt: (child, stage, package, path, class), total over IssuedItem (R1, R7(3)). */
export const heads = [
	["c1", 1n, "A", "items/q1.xml", "credited"],
	["c2", 2n, "A", "items/q1.xml", "credited"],
	["c2", 3n, "B", "items/q1.xml", "credited"],
	["c3", 4n, "B", "items/q1.xml", "credited"],
	["c3", 5n, "Z", "items/q9.xml", "credited"],
	["c4", 6n, "Old", "items/q1.xml", "credited"],
	["c4", 6n, "Old", "items/q2.xml", "notAttempted"],
	["c5", 8n, "E", "items/q5.xml", "credited"],
	["c5", 9n, "F", "items/q5.xml", "credited"],
	["c6", 10n, "U", "items/q7.xml", "credited"],
	["c6", 11n, "S", "items/q8.xml", "credited"],
	["c7", 12n, "A", "items/q1.xml", "pending"],
	["c7", 13n, "B", "items/q1.xml", "unscored"],
	["c7", 14n, "Z", "items/q9.xml", "scoreless"]
] as const

/** The times, in order: each T<i> (an attempt) before its G<i> (its grade), and before T<i+1>. */
export const times = Array.from({ length: 15 }, (_, i) => i + 1)

/** Every child the reads are asked for, and the one EXPLAIN plans for. */
export const children = ["c1", "c2", "c3", "c4", "c5", "c6", "c7"] as const
export const explainChild = "c3"

/** metis's exports for 1a (R3, R9 and the pantry's), each released to analytics's Rollup alone. */
export const exportNames = [
	"IssuedItem",
	"HeadAttempt",
	"CreditedAttempt",
	"ItemProvenance",
	"ObjectivesStated",
	"ItemObjective",
	"ObjectiveId",
	"ObjectiveStandard",
	"ObjectiveStandardCode",
	"ItemObjectiveUnresolved"
] as const

/** analytics's reads, each its heading in order; every read takes `child`. */
export const headings = {
	issuedItems: ["child", "stage", "package", "path", "place"],
	headClasses: ["child", "stage", "package", "path", "class"],
	credited: ["child", "stage", "package", "path", "at"],
	objectivesStated: [
		"child",
		"stage",
		"place",
		"package",
		"path",
		"at",
		"gradedAt",
		"earned",
		"maximum",
		"identifier",
		"version",
		"revision",
		"unresolved",
		"objectivePlace",
		"source",
		"id"
	],
	standardsStated: [
		"child",
		"stage",
		"place",
		"package",
		"path",
		"at",
		"gradedAt",
		"earned",
		"maximum",
		"identifier",
		"version",
		"revision",
		"unresolved",
		"objectivePlace",
		"source",
		"guid"
	],
	standardCodes: ["child", "stage", "package", "path", "at", "objectivePlace", "code"],
	statedNone: [
		"child",
		"stage",
		"place",
		"package",
		"path",
		"at",
		"identifier",
		"version",
		"revision"
	],
	statedUnresolved: [
		"child",
		"stage",
		"place",
		"package",
		"path",
		"at",
		"identifier",
		"version",
		"revision",
		"unresolved"
	],
	provenanceMissing: ["child", "stage", "place", "package", "path", "at"]
} as const

export type ReadName = keyof typeof headings
export const readNames: ReadonlyArray<ReadName> = Rec.keys(headings)

/** The four objective outcomes of a credited attempt (R4): they partition `credited`, exactly. */
export const outcomeReads: ReadonlyArray<ReadName> = [
	"objectivesStated",
	"standardsStated",
	"statedNone",
	"statedUnresolved",
	"provenanceMissing"
]

/** Every read's rows, its heading's order, every cell as its text. */
export const rows: Readonly<Record<ReadName, ReadonlyArray<ReadonlyArray<string | bigint>>>> = {
	issuedItems: issued,
	headClasses: heads,
	credited: Arr.map(credits, ([child, stage, p, path, at]) => [child, stage, p, path, at]),
	objectivesStated: [
		["c1", 1n, 1n, "A", "items/q1.xml", "T1", "G1", "1", "1", "q1", 1n, 11n, 0n, 0n, "case", "o1"],
		["c2", 2n, 3n, "A", "items/q1.xml", "T2", "G2", "0", "1", "q1", 1n, 11n, 0n, 0n, "case", "o1"],
		["c2", 3n, 1n, "B", "items/q1.xml", "T3", "G3", "1", "1", "q1", 2n, 20n, 1n, 0n, "case", "o1"],
		["c2", 3n, 1n, "B", "items/q1.xml", "T3", "G3", "1", "1", "q1", 2n, 20n, 1n, 1n, "case", "o2"],
		["c3", 4n, 2n, "B", "items/q1.xml", "T4", "G4", "1", "1", "q1", 2n, 20n, 1n, 0n, "case", "o1"],
		["c3", 4n, 2n, "B", "items/q1.xml", "T4", "G4", "1", "1", "q1", 2n, 20n, 1n, 1n, "case", "o2"],
		[
			"c3",
			4n,
			2n,
			"B",
			"items/q1.xml",
			"T5",
			"G5",
			"0.5",
			"1",
			"q1",
			2n,
			20n,
			1n,
			0n,
			"case",
			"o1"
		],
		[
			"c3",
			4n,
			2n,
			"B",
			"items/q1.xml",
			"T5",
			"G5",
			"0.5",
			"1",
			"q1",
			2n,
			20n,
			1n,
			1n,
			"case",
			"o2"
		],
		["c5", 8n, 1n, "E", "items/q5.xml", "T8", "G8", "1", "1", "q5", 1n, 50n, 0n, 0n, "case", "o5"],
		["c5", 9n, 2n, "F", "items/q5.xml", "T9", "G9", "0", "1", "q5", 1n, 51n, 0n, 0n, "case", "o6"],
		[
			"c7",
			12n,
			1n,
			"A",
			"items/q1.xml",
			"T12",
			"G12",
			"1",
			"1",
			"q1",
			1n,
			11n,
			0n,
			0n,
			"case",
			"o1"
		]
	],
	standardsStated: [
		[
			"c6",
			11n,
			1n,
			"S",
			"items/q8.xml",
			"T11",
			"G11",
			"1",
			"1",
			"q8",
			1n,
			80n,
			0n,
			0n,
			"case",
			guidS
		]
	],
	standardCodes: [["c6", 11n, "S", "items/q8.xml", "T11", 0n, "L.3.1.A"]],
	statedNone: [["c3", 5n, 1n, "Z", "items/q9.xml", "T6", "q9", 4n, 40n]],
	statedUnresolved: [["c6", 10n, 1n, "U", "items/q7.xml", "T10", "q7", 1n, 70n, 1n]],
	provenanceMissing: [["c4", 6n, 1n, "Old", "items/q1.xml", "T7"]]
}

/** The head classes' counts (R3: issued = Σ classes, exactly): 10 + 1 + 1 + 1 + 1 = 14 issued items. */
export const classCounts = {
	credited: 10,
	pending: 1,
	unscored: 1,
	scoreless: 1,
	notAttempted: 1
} as const
