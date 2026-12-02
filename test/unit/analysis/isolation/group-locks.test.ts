/**
 * A read of a relation's rows at a group no unit key or family owner holds, at a foreign key into the whole key of the
 * referenced row's place, is held under that place shared at the group, where the installation's served writes of the
 * relation borrow it exclusively there (analysis/isolation/borrows.ts groupPlaces, parentPlace, groupOf,
 * core/certificate.ts WrittenBy `grouped`): the referenced relation's declared unit, or, where it sits in none, its
 * derived unit, the referenced row's own tuple lock (BorrowLock `rows`); and only there: a write of a relation no member
 * reads a group of takes no lock of the row it references.
 *
 * The box, the brief's seats (derived-units-brief.md "The FK-parent group lock"): Team(team) under unit Squad(team) or
 * in no unit, Seat(id, team) outside every unit, its team a foreign key into Team's key. Five members: `seat`,
 * counting Seat at :team and inserting a Seat there ("at most 2 seats per team"); `enrol`, inserting a Seat at its
 * input's team, reading no group; `badge`, inserting a Badge(id), which references nothing; `clear`, deleting every
 * Seat at :team, a delete at the group and at no whole key of Seat's own; and `move`, updating every Seat at :team to
 * :to, which takes rows out of the group. Seat's writes grouped at team or not, as the installation's pre-pass would
 * find them: 5 × 2 × 2 = 20 cases.
 *
 * Oracle: the specification. `seat` reads the group Seat(team) -> Team(team) whether or not the installation groups
 * it; it is held, borrowing Team's place (Squad, or Team's own rows) exclusively at :team, exactly where it does, and
 * faults on its count's absence otherwise. `enrol` reads no group; it borrows Team's place exclusively at its input's
 * team exactly where the installation groups Seat, and takes no borrow otherwise. `badge` reads no group and takes no
 * borrow either way. `clear` and `move` read the group; where it is grouped, `clear`'s delete is held by the group's
 * lock it borrows exclusively at :team, and `move`, which sets the group's field, faults on its update, the rows it
 * makes at :to held by no lock it borrows; where it is not, each faults on its change and its read.
 */

import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case as PropertyCase, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { borrowInstallation, memberBorrows } from "#compiler/analysis/isolation/borrows.ts"
import type {
	MemberFacts,
	ReadBinding,
	ReadFact,
	RelationFacts
} from "#compiler/analysis/isolation/facts.ts"
import { inputField, type KeyField } from "#compiler/core/certificate.ts"
import { ParamId } from "#compiler/core/ids.ts"
import type { TablePrivilege } from "#compiler/core/privilege.ts"

interface Case {
	readonly judged: "seat" | "enrol" | "badge" | "clear" | "move"
	readonly grouped: boolean
	readonly squad: boolean
}

type Feature =
	| "seat judged"
	| "enrol judged"
	| "badge judged"
	| "clear judged"
	| "move judged"
	| "Seat grouped at team"
	| "Team under Squad"
	| "Team in no unit"

const caseGen: Gen<Case> = (s) => ({
	judged: s.draw(element(["seat", "enrol", "badge", "clear", "move"] as const)),
	grouped: s.draw(element([false, true] as const)),
	squad: s.draw(element([false, true] as const))
})

const facts = (
	keys: ReadonlyArray<ReadonlyArray<string>>,
	references: RelationFacts["references"]
): RelationFacts => ({
	triggerLaws: [],
	keys,
	primary: keys[0] ?? [],
	exclusions: [],
	generated: [],
	countedGroups: [],
	families: [],
	references,
	containments: [],
	inserts: { kind: "repeatable" },
	upkept: []
})

const relations = ["Badge", "Seat", "Team"] as const

/** The installation: Team under Squad(team) or in no unit, Seat and Badge outside every unit, every relation inserted
 * by served writes alone; Seat's writes grouped at team as drawn. */
const installationOf = (c: Case) =>
	borrowInstallation(
		new Map([
			["Team", facts([["team"]], [])],
			[
				"Seat",
				facts(
					[["id"]],
					[{ relation: "Team", fields: ["team"], columns: ["team"], checked: "immediate" }]
				)
			],
			["Badge", facts([["id"]], [])]
		]),
		[
			new Map(
				Arr.map(
					relations,
					(r) =>
						[
							r,
							new Set<TablePrivilege>(
								r === "Seat" && (c.judged === "clear" || c.judged === "move")
									? ["SELECT", "INSERT", c.judged === "clear" ? "DELETE" : "UPDATE"]
									: ["SELECT", "INSERT"]
							)
						] as const
				)
			)
		],
		new Map(c.squad ? [["Team", { unit: "Squad", fields: [{ key: "team", field: "team" }] }]] : []),
		new Set(),
		new Set(),
		new Set(),
		new Map(
			Arr.map(
				relations,
				(r) =>
					[
						r,
						{
							kind: "served",
							inserts: true,
							updates: false,
							deletes: [],
							grouped:
								r === "Seat" && c.grouped
									? [{ relation: "Team", fields: ["team"], columns: ["team"] }]
									: []
						}
					] as const
			)
		)
	)

const input = (slot: string, field: string): ReadBinding =>
	inputField(ParamId(slot), { kind: "parameter" }, field)

const read = (
	relation: string,
	mode: ReadFact["mode"],
	bound: ReadonlyArray<readonly [string, ReadBinding]>
): ReadFact => {
	const [first, ...rest] = Arr.map(bound, ([field, by]) => ({ field, by }))
	return {
		relation,
		mode,
		base: mode,
		probes: [],
		own: false,
		group: first === undefined ? undefined : { bound: [first, ...rest] }
	}
}

/** The judged member: `seat`'s count of Seat at :team gating its insert there, `enrol`'s insert of a Seat at its
 * input's team, `badge`'s insert of a Badge, `clear`'s delete of every Seat at :team, or `move`'s update of every Seat
 * at :team to :to. */
const memberOf = (c: Case): MemberFacts => {
	if (c.judged === "clear" || c.judged === "move") {
		return {
			name: c.judged,
			statements: [
				{
					writes: [
						{
							relation: "Seat",
							op: c.judged === "clear" ? "delete" : "update",
							keyedBy: "reads",
							sets:
								c.judged === "clear"
									? []
									: [{ field: "team", by: { kind: "bound", binding: { kind: "param", name: "to" } } }],
							from: [],
							carriers: []
						}
					],
					reads: [read("Seat", "positive", [["team", { kind: "param", name: "team" }]])],
					probes: [],
					cores: [],
					uses: [],
					ctes: [],
					stashes: false,
					fills: []
				}
			]
		}
	}
	const relation = c.judged === "badge" ? "Badge" : "Seat"
	const arbiter = read(relation, "arbiter", [
		["id", input("row", "id")],
		...(relation === "Seat" ? [["team", input("row", "team")] as const] : [])
	])
	return {
		name: c.judged,
		statements: [
			{
				writes: [{ relation, op: "insert", keyedBy: "arbiter", sets: [], from: [], carriers: [] }],
				reads: [
					arbiter,
					...(c.judged === "seat"
						? [read("Seat", "counted", [["team", { kind: "param", name: "team" }]])]
						: [])
				],
				probes: [],
				cores: [],
				uses: [],
				ctes: [],
				stashes: false,
				fills: []
			}
		]
	}
}

/** The judged member's borrows, each as `place mode field=source` texts, a unit's by its name, a derived unit's by its
 * relation's, and its fault kinds, as the oracle states them. */
const expected = (
	c: Case
): {
	readonly borrows: ReadonlyArray<string>
	readonly faults: ReadonlyArray<string>
	readonly groups: ReadonlyArray<string>
} => {
	if (c.judged === "badge") {
		return { borrows: [], faults: [], groups: [] }
	}
	const reads = c.judged === "enrol" ? [] : ["Seat(team) -> Team(team)"]
	const changes = c.judged === "clear" ? ["delete"] : c.judged === "move" ? ["update"] : []
	if (!c.grouped) {
		return {
			borrows: [],
			faults: c.judged === "seat" ? ["absence"] : isNonEmpty(changes) ? [...changes, "borrow"] : [],
			groups: reads
		}
	}
	return {
		borrows: [
			`${c.squad ? "Squad" : "Team"} exclusive ${
				c.judged === "seat"
					? "team=param team; team=input row.team"
					: c.judged === "enrol"
						? "team=input row.team"
						: "team=param team"
			}`
		],
		faults: c.judged === "move" ? changes : [],
		groups: reads
	}
}

const sourceText = (s: KeyField["source"]): string =>
	s.kind === "param"
		? `param ${s.name}`
		: s.kind === "input"
			? `input ${s.parameter}.${s.field}`
			: s.kind

/** A group read is held under the referenced row's unit exactly where the installation's writes of its rows borrow it. */
export const aGroupReadAtAForeignKeyIsHeldUnderTheReferencedRowsUnitExactlyWhereEveryWriteOfItsRowsBorrowsIt =
	property.exhaust(finite(caseGen), {
		box: "the brief's seats: Team(team) under Squad(team) or in no unit, Seat(id, team) outside every unit referencing it, Badge(id); seat counting Seat at :team and inserting one, enrol inserting a Seat, badge inserting a Badge; Seat's writes grouped at team or not",
		needs: {},
		situations: [
			"seat judged",
			"enrol judged",
			"badge judged",
			"clear judged",
			"move judged",
			"Seat grouped at team",
			"Team under Squad",
			"Team in no unit"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: PropertyCase<Feature>) => (c: Case) =>
			Effect.sync(() => {
				k.note(`${c.judged} judged`)
				if (c.grouped) {
					k.note("Seat grouped at team")
				}
				k.note(c.squad ? "Team under Squad" : "Team in no unit")
				const proof = memberBorrows(memberOf(c), installationOf(c))
				const shown: ReturnType<typeof expected> = {
					borrows: Arr.map(
						proof.borrows,
						(b) =>
							`${b.lock.kind === "unit" ? b.lock.unit : b.lock.relation} ${b.mode} ${Arr.join(
								Arr.map(b.keys, (key) =>
									key.kind === "bound"
										? Arr.join(
												Arr.map(key.fields, (f) => `${f.field}=${sourceText(f.source)}`),
												","
											)
										: key.kind
								),
								"; "
							)}`
					),
					faults: Arr.map(proof.faults, (f): string => f.kind),
					groups: Arr.map(
						proof.groups,
						(g) =>
							`${g.child}(${Arr.join(g.fields, ",")}) -> ${g.relation}(${Arr.join(g.columns, ",")})`
					)
				}
				assert.deepEqual(
					shown,
					expected(c),
					`${c.judged} judged, Seat ${c.grouped ? "" : "not "}grouped at team, Team ${c.squad ? "under Squad" : "in no unit"}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a read of a group at a foreign key into a unit's relation is held under that unit shared exactly where every served write of the group's rows borrows it exclusively; a write of a group no member reads borrows nothing for it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\tif ((rows === undefined || !isNonEmpty(sites)) && atGroup) {\n",
				replacement: "\t\t\t\tif (rows === undefined && atGroup) {\n",
				why: "A delete of a group's rows at no whole key of their own refused though the group's lock it borrows exclusively holds every row it changes: clear faults on its delete with Seat grouped at team."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\t\t\tisNonEmpty(stated) && !w.sets.some((set) => heldBy(grouped).includes(set.field))\n",
				replacement: "\t\t\t\t\tisNonEmpty(stated)\n",
				why: "An update that moves a group's rows to another group taken as held by the lock of the group it reads alone: move's rows at :to change under no lock another write of that group borrows, a count there racing it, and move is admitted."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\tconst place = unit === undefined ? rowsPlace(at, stated.relation) : unitKey(unit)\n",
				replacement: "\tconst place = unit === undefined ? undefined : unitKey(unit)\n",
				why: "A group whose referenced row sits in no declared unit has no lock that holds it: seat's count of Seat at a Team in no unit is refused on its absence though every write of Seat could lock the Team row there, and enrol locks nothing where Seat is grouped."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t? by.grouped.flatMap((g): ReadonlyArray<KeyPlace> => {\n",
				replacement:
					"\t\t? (at.relations.get(relation)?.references ?? []).flatMap((g): ReadonlyArray<KeyPlace> => {\n",
				why: "Every write of a relation locking the row each of its foreign keys references, whether or not any member reads a group there, serializes writes no proof needs: enrol borrows Squad at its team though Seat is grouped nowhere (metis's Learner rows would serialize per Package)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tconst owner = family ?? (p.read.own ? undefined : grouped())\n",
				replacement: "\t\tconst owner = family\n",
				why: "A count of a group outside every unit refused on its absence though every write of the group's rows borrows the referenced row's unit there: seat faults with Seat grouped at team."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\tgroups.set(groupReadText(groupRead), groupRead)\n",
				replacement: "",
				why: "A member's group read the pre-pass never gathers leaves the installation's writes ungrouped, so its count is refused for ever: seat reads Seat(team) -> Team(team) and names none."
			}
		]
	})
