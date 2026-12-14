/** What the properties of file.test.ts read: its spaces, models and helpers. */

import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined } from "@bjornpagen/testing/assert"
import {
	type Aimed,
	aimed,
	array,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf
} from "@bjornpagen/testing/gen"
import { agree, exact, set } from "@bjornpagen/testing/oracle"
import type { ScratchDir } from "@bjornpagen/testing/resources"
import { float, uuid } from "@bjornpagen/testing/values"
import {
	Array as Arr,
	Effect,
	Exit,
	FileSystem,
	Formatter,
	Layer,
	Option,
	Record as Rec,
	Result as Answered,
	String as Str
} from "effect"
import { served } from "#adapter/served/served.ts"
import { roleNameOf } from "#adapter/served/served.ts"
import { type Json, writeCanonicalJson } from "#compiler/core/canonical.ts"
import { formatOf } from "#compiler/core/format-version.ts"
import { type RecordedFormat } from "#compiler/core/format.ts"
import { isList, isRecord } from "#compiler/core/record.ts"
import { trusted, trustedJson } from "#compiler/core/trusted.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { login, role, wholeEntriesOf, wholeWritesOf } from "#compiler/public/schema.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { servedDifference } from "#compiler/served/difference.ts"
import type { ServedFile } from "#compiler/served/forms.ts"
import { servedFile, servedText } from "#compiler/served/json.ts"
import type { UnservedMember } from "#compiler/served/unserved.ts"
import { changeSetOver } from "#compiler/write/changeset/value.ts"
import { failed, refused } from "#test/support/assert.ts"
import { joined, jsonOf } from "#test/support/chunked.ts"
import { documentDimensions, Search, scoredDocuments } from "#test/support/fixtures/api/search.ts"
import { offlineDecoders, servedSourcedLayer } from "#test/support/live-layer.ts"
import {
	type CaseSketch,
	caseSketchGen,
	orderedCaseSketchGen,
	resolveCase
} from "#test/support/oracle/public/generate.ts"
import { type LawLevel, lawLevelGen } from "#test/support/oracle/public/laws.ts"
import { printCase } from "#test/support/oracle/public/print.ts"
import type { ProgramCase } from "#test/support/oracle/public/program.ts"
import {
	buildChangeSet,
	changeSetSketchGen,
	type PlantedArm,
	plantedChangeSet,
	printChangeSet,
	resolveChangeSet,
	type WChangeSet
} from "#test/support/oracle/write/changeset.ts"
import { factsSketchGen, resolveFacts } from "#test/support/oracle/write/facts.ts"
import {
	buildWSchema,
	printGroup,
	resolveSchema,
	type SchemaSketch,
	schemaSketchGen,
	type WGroup,
	type WSchema
} from "#test/support/oracle/write/schema.ts"
import { offlineConnection } from "#test/support/pg/cli/support.ts"
import { pickFrom, pickGen } from "#test/support/pick.ts"
import {
	compiledLogin,
	type DrawnSchema,
	drawnLogin,
	drawnSchema,
	loginGen,
	pagedLoginGen,
	type RoleShape
} from "#test/support/served-login.ts"
import { undeclaredMembers } from "#test/support/served-members.ts"
import {
	editedAt,
	firstSql,
	memberPaths,
	runtimeDifference,
	without
} from "#test/support/served.ts"
import { servedConfigOf } from "#test/support/worlds.ts"

export type Feature =
	| "a shape shared"
	| "a file without its table refused"
	| "a table cut short refused"
	| "a read"
	| "a paged read"
	| "an attachment"
	| "a change"
	| "a roster with a hole"
	| "an unordered roster served"
	| "a dropped member that does not read back"
	| "a file a host reads that loads"
	| "a stale program named"
	| "a list holding a Map"

export type ChangeFeature =
	| "a shape shared"
	| "a file without its table refused"
	| "a table cut short refused"
	| "a served write"
	| "an array member"
	| "a query member"
	| "a read-back"
	| "more than one stratum"
	| "a dropped member that does not read back"
	| "a file a host reads that loads"
	| "a stale program named"

export type BoundFeature =
	| "a vector served bit for bit"
	| "a vector component of -0"
	| "a vector written after it was bound"
	| "a vector that is not finite refused"
	| "a vector not finite when bound and finite after"
	| "a dropped member that does not read back"
	| "a file a host reads that loads"

const ok = <A, E extends { readonly message: string }>(
	r: Result.Result<A, E>,
	what: string,
	printed: () => string
): A => {
	if (!r.ok) {
		throw new Error(`${what}: ${r.error.message}\n${printed()}`)
	}
	return r.value
}

/** A JSON value's canonical text. */
const canonicalText = (value: unknown): string => {
	const text = writeCanonicalJson(trusted<Json>(value))
	if (!text.ok) {
		throw new Error(`a served file's value with a canonical text: ${text.error.message}`)
	}
	return text.value
}

/**
 * Every record, array, Map and Set at and under a value of a served file's JSON form, as the file's grammar reads its
 * values (served/json.ts): a record's members but its `~` marker list, a revived array's items, a Map's keys and values
 * (its entry pairs are the format's), a Set's members.
 */
const servedValues = (value: unknown): ReadonlyArray<unknown> => {
	if (isList(value)) {
		return [value, ...Arr.flatMap(value, servedValues)]
	}
	if (!isRecord(value)) {
		return []
	}
	const entries = value["~map"]
	if (isList(entries)) {
		return [
			value,
			...Arr.flatMap(entries, (entry) => (isList(entry) ? Arr.flatMap(entry, servedValues) : []))
		]
	}
	const members = value["~set"] ?? value["~a"]
	if (isList(members)) {
		return [value, ...Arr.flatMap(members, servedValues)]
	}
	return [
		value,
		...Arr.flatMap(Rec.toEntries(value), ([key, member]) =>
			key === "~" ? [] : servedValues(member)
		)
	]
}

/**
 * The canonical texts, cut short, of the values a served file's JSON form holds at two places or more that are longer
 * than a reference to its table's next entry: every value of its members but its rosters, its table and its table of
 * texts (served/texts.ts, which writes each text once by its own rule), and of each entry of its table.
 */
const repeatedShapes = (json: unknown): ReadonlyArray<string> => {
	if (!isRecord(json)) {
		return ["a served file's JSON form is a record"]
	}
	const table = json["shared"]
	const entries = isList(table) ? table : []
	const bound = `"~s:${entries.length}"`.length
	const counts = new Map<string, number>()
	const values = [
		...Arr.flatMap(Rec.toEntries(json), ([key, member]) =>
			key === "rosters" || key === "shared" || key === "texts" || key === "~"
				? []
				: servedValues(member)
		),
		...Arr.flatMap(entries, servedValues)
	]
	for (const value of values) {
		const text = canonicalText(value)
		counts.set(text, (counts.get(text) ?? 0) + 1)
	}
	return Arr.map(
		Arr.filter(Arr.fromIterable(counts), ([text, count]) => count > 1 && text.length > bound),
		([text]) => Str.slice(0, 200)(text)
	)
}

/**
 * `json`, a served file's JSON value, with its first role standing again after its last, as its writer would list it
 * (a list as it is, or a revived list listing the item's index where it lists the first's), and the index it stands at.
 */
const withFirstRoleTwice = (json: unknown): { readonly json: unknown; readonly at: number } => {
	const roles = isRecord(json) ? json["roles"] : undefined
	if (isList(roles)) {
		return { json: { ...trustedRecord(json), roles: [...roles, roles[0]] }, at: roles.length }
	}
	const items = isRecord(roles) ? roles["~a"] : undefined
	const at = isRecord(roles) ? roles["~"] : undefined
	if (!isList(items) || !isList(at)) {
		return assert.fail("a served file's roles, a list or a revived list")
	}
	return {
		json: {
			...trustedRecord(json),
			roles: { "~a": [...items, items[0]], "~": at.includes(0) ? [...at, items.length] : at }
		},
		at: items.length
	}
}

/** A record's members, as a spread reads them. */
const trustedRecord = (json: unknown): Readonly<Record<string, unknown>> =>
	isRecord(json) ? json : assert.fail("a served file's JSON value, a record")

/** The file `json` reads back as, or none where the reader refuses it: a file missing a member its reader needs. */
const readsBack = (json: unknown): ServedFile | undefined => {
	const read = servedFile(json)
	return read.ok ? read.value : undefined
}

/**
 * The reader's refusal of `json` (servedFile), as an application serving it meets it (served, servedLogin's builder):
 * the same CompileError, a failed Result, never a throw.
 */
const servedRefusalOf = (json: unknown, what: string, printed: () => string) => {
	const read = servedFile(json)
	const login = served(json, "refused", "transaction")
	if (read.ok || Answered.isSuccess(login)) {
		return assert.fail(`${what} is refused by the reader and by served alike\n${printed()}`)
	}
	assert.deepEqual(
		login.failure,
		read.error,
		`${what} is served's refusal as the reader's\n${printed()}`
	)
	return read
}

/**
 * The reader's refusal of `json`, a served file's JSON value it must not read (see the header), as a malformed served
 * file: where in the file it refused.
 */
const unreadAt = (
	json: unknown,
	what: string,
	printed: () => string
): ReadonlyArray<string | number> => {
	const refusal = refused(
		servedRefusalOf(json, what, printed),
		"MalformedArtifact",
		`${what} does not read back\n${printed()}`
	).reason
	assert.equal(
		refusal.artifact,
		"served",
		`${what} is refused as a malformed served file\n${printed()}`
	)
	return refusal.at
}

/**
 * The format a served file's refusal names, as servedFile refuses a file of another format than this grizzle's: the
 * format it records against this grizzle's (ArtifactFormat), at its format member; the case fails for any other refusal.
 */
const formatRefusalOf = (
	json: unknown,
	what: string,
	printed: () => string
): Readonly<{
	at: ReadonlyArray<string | number>
	recorded: RecordedFormat
	expected: string
}> => {
	const reason = failed(
		servedRefusalOf(json, what, printed),
		`${what} does not read back\n${printed()}`
	).reason
	if (reason._tag !== "ArtifactFormat" || reason.artifact !== "served") {
		return assert.fail(
			`${what} is refused as a served file of another format, not ${reason._tag}\n${printed()}`
		)
	}
	return { at: reason.at, recorded: reason.recorded, expected: reason.expected }
}

/** Whether a served value holds a Map at some depth: a value a load rebuilds, not one it reads as it is. */
const holdsMap = (value: unknown): boolean => {
	const pending: Array<unknown> = [value]
	for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
		if (next instanceof Map) {
			return true
		}
		if (isList(next)) {
			appendAll(pending, next)
		} else if (isRecord(next)) {
			appendAll(pending, Rec.values(next))
		}
	}
	return false
}

/**
 * `text`, the file `file` was written as, read as a host reads it (see the header): written to disk in `dir`, the
 * case's own directory, and its bytes read and parsed; served, its roles named and its login's role read, and the layer
 * over it built with no database, which loads it.
 */
const hostReads = (dir: ScratchDir, file: ServedFile, text: TextChunks, printed: () => string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = `${dir}/${file.login}.json`
		yield* fs.writeFileString(path, joined(text))
		const bytes = yield* fs.readFileString(path)
		const login = Answered.getOrThrow(
			served(trustedJson<unknown>(bytes), file.login, "transaction")
		)
		yield* agree(
			[
				["the file's roles", Arr.map(file.roles, (role) => role.name)],
				["the roles served names", Rec.keys(login.roles)]
			],
			set(exact)
		)
		assert.equal(
			roleNameOf(login, file.key, { kind: "stems" }),
			file.role,
			`roleNameOf reads the file's role\n${printed()}`
		)
		const built = yield* servedSourcedLayer(
			offlineDecoders,
			servedConfigOf(offlineConnection, login)
		).pipe(Layer.build, Effect.scoped, Effect.exit)
		assert.ok(
			Exit.isSuccess(built),
			`the layer over the file a host reads builds and loads it: ${Formatter.format(built)}\n${printed()}`
		)
	})

/**
 * A stale copy of `file`, written as `text`: the first SQL text of the program at `pick` among those stating one edited,
 * and the file written as generate writes one, which check's difference finder names at that program. Whether `file`
 * holds a program to edit.
 */
const staleNamed = (
	file: ServedFile,
	text: TextChunks,
	pick: number,
	printed: () => string
): boolean => {
	const programs = Arr.flatMap(file.roles, (role, i) =>
		Arr.flatMap(role.members, (member, j) => {
			const sql = firstSql(member, ["roles", i, "members", j])
			return sql === undefined ? [] : [{ role: role.name, program: member.name, sql }]
		})
	)
	const target = programs[pick % Math.max(programs.length, 1)]
	if (target === undefined) {
		return false
	}
	const stale = trusted<ServedFile>(editedAt(file, target.sql, (sql) => `${sql} `))
	const staleText = ok(servedText(stale), "the stale file's text", printed)
	assert.deepEqual(
		servedDifference(text, staleText),
		{ kind: "program", role: target.role, program: target.program },
		`check names the stale program ${target.program}\n${printed()}`
	)
	return true
}

/**
 * `file` written and read back as the runtime reads it (see the header): the forms read back are the forms written, each
 * record holding only members its type declares at its place; the
 * file without the member of its JSON value at `pick`, among all of them, reads back otherwise or not at all; a host's
 * read, in `dir`, loads it; and a stale copy is named at its program. The file read back, whether a member was left out
 * and whether a program was made stale.
 */
const readsBackWhole = (dir: ScratchDir, file: ServedFile, pick: number, printed: () => string) =>
	Effect.gen(function* () {
		const text = ok(servedText(file), "the served file's text", printed)
		const json = jsonOf(text)
		const back = ok(servedFile(json), "the served file read back", printed)
		const differs = runtimeDifference(file, back)
		assert.equal(differs, undefined, `the file reads back otherwise at ${differs}\n${printed()}`)
		assert.deepEqual(
			undeclaredMembers(back),
			[],
			`every record the file holds holds only members its type declares at its place (served/forms.ts ServedFile)\n${printed()}`
		)
		assert.deepEqual(
			repeatedShapes(json),
			[],
			`no shape longer than a reference into the file's table stands at two places\n${printed()}`
		)
		const table = isRecord(json) ? json["shared"] : undefined
		assert.deepEqual(
			formatRefusalOf(without(json, ["format"]), "the file without its format", printed),
			{ at: ["format"], recorded: { kind: "none" }, expected: formatOf.served },
			`the file without its format is refused at its format, recording none\n${printed()}`
		)
		assert.deepEqual(
			formatRefusalOf(
				isRecord(json) ? { ...json, format: 0 } : json,
				"the file of another format",
				printed
			),
			{ at: ["format"], recorded: { kind: "recorded", text: "0" }, expected: formatOf.served },
			`the file of another format is refused at its format, recording it\n${printed()}`
		)
		assert.deepEqual(
			unreadAt(without(json, ["shared"]), "the file without its table", printed),
			["shared"],
			`the file without its table is refused at its table\n${printed()}`
		)
		const cut = isList(table) && table.length > 0
		if (cut) {
			unreadAt(
				without(json, ["shared", table.length - 1]),
				"the file with its table cut short",
				printed
			)
		}
		assert.deepEqual(
			unreadAt(isRecord(json) ? { ...json, roles: [] } : json, "the file of no role", printed),
			["roles"],
			`the file of no role is refused at its roles\n${printed()}`
		)
		const revivedRoot = isRecord(json) && isList(json["~"]) ? json["~"] : []
		assert.deepEqual(
			unreadAt(
				isRecord(json) ? { ...json, "~": [...revivedRoot, "toString"] } : json,
				"the file listing a member it does not hold among its revived ones",
				printed
			),
			[],
			`the file listing toString, a member of no record's own, among its revived members is refused at its members\n${printed()}`
		)
		const twice = withFirstRoleTwice(json)
		assert.deepEqual(
			unreadAt(twice.json, "the file holding its first role twice", printed),
			["roles", twice.at],
			`the file holding its first role twice is refused at the second\n${printed()}`
		)
		const paths = memberPaths(json, [])
		const dropped = paths[pick % paths.length]
		if (dropped !== undefined) {
			const planted = readsBack(without(json, dropped))
			assert.ok(
				planted === undefined || runtimeDifference(file, planted) !== undefined,
				`the file without ${Arr.join(Arr.map(dropped, String), ".")} reads back as the file\n${printed()}`
			)
		}
		yield* hostReads(dir, file, text, printed)
		return {
			back,
			dropped: dropped !== undefined,
			stale: staleNamed(back, text, pick, printed),
			shared: cut
		}
	})

/**
 * `c` as a served call supplies it: every array member's facts the call's, none written in the ChangeSet, every other
 * member a query, and its parameters the call's.
 */
const servedShape = (c: WChangeSet): WChangeSet => ({
	...c,
	strata: Arr.map(c.strata, (stratum) =>
		Arr.map(stratum, (m): WChangeSet["strata"][number][number] =>
			m.source.kind === "array" ? { ...m, source: { kind: "array", facts: [] } } : m
		)
	),
	binding: "passed"
})

/** The largest finite 32-bit float. */
const float32Max = 3.4028234663852886e38

/** A vector's component: a 32-bit float of any scale, -0, or one that is not finite. */
const component = oneOf<number>([
	float(-float32Max, float32Max),
	constant(-0),
	element([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])
])

/** The value the first change member of `file`'s first role binds under `name`, as the file holds it. */
const boundOf = (file: ServedFile, name: string): unknown => {
	const member = file.roles[0].members[0]
	return member?.kind === "change" && member.variants.kind === "change"
		? member.variants.change.bound.get(name)
		: undefined
}

/**
 * A case's login over its schema extended by its law level, compiled under the level's codes, its file read back whole
 * in `dir` (readsBackWhole); a login the served compile refuses is no case of this property.
 */
export const loginTrip = (
	dir: ScratchDir,
	{ c, level, shapes, pick }: LoginCase,
	note: (feature: Feature) => void
) =>
	Effect.gen(function* () {
		const schema = drawnSchema(c, level)
		const printed = () => `${printCase(c)}\n${Formatter.format(level)}\n${Formatter.format(shapes)}`
		const compiled = yield* Effect.result(
			compiledLogin(drawnLogin(schema, shapes), schema.laws.codes)
		)
		if (Answered.isFailure(compiled)) {
			return
		}
		const file = compiled.success.back
		for (const member of Arr.flatMap(file.roles, (r) => r.members)) {
			note(
				member.kind === "paged" ? "a paged read" : member.kind === "change" ? "a change" : "a read"
			)
		}
		if (Arr.some(shapes, (s) => Arr.some(s.reads, (r) => r.query.attachments.length > 0))) {
			note("an attachment")
		}
		if (
			Arr.some([...file.rosters.values()], (codes) =>
				Arr.some(codes, (slot) => slot.kind === "hole")
			)
		) {
			note("a roster with a hole")
		}
		const text = servedText(file)
		if (text.ok && Str.includes("~unorderedroster:")(joined(text.value))) {
			note("an unordered roster served")
		}
		const reached = yield* readsBackWhole(dir, file, pick, printed)
		note("a file without its table refused")
		if (reached.shared) {
			note("a shape shared")
			note("a table cut short refused")
		}
		if (reached.dropped) {
			note("a dropped member that does not read back")
		}
		if (holdsMap(reached.back.roles)) {
			note("a list holding a Map")
		}
		note("a file a host reads that loads")
		if (reached.stale) {
			note("a stale program named")
		}
	})

/** A fresh installation's codes: each roster's first. */
const firstCodes = (owned: Parameters<typeof rostersOf>[0]) => firstCodebook(rostersOf(owned))

/**
 * A drawn ChangeSet over a drawn group, as a served call supplies it (servedShape), served by the full writer of its
 * schema in a login of its own and compiled as generate compiles it, its file read back whole in `dir`
 * (readsBackWhole); a ChangeSet that does not compile, or that no served file holds, is no case of this property.
 */
export const changeTrip = (
	dir: ScratchDir,
	group: WGroup,
	schema: WSchema,
	c: WChangeSet,
	pick: number,
	note: (feature: ChangeFeature) => void
) =>
	Effect.gen(function* () {
		const printed = () => `${printGroup(group)}\n${printChangeSet(c)}`
		const built = buildWSchema(schema, "Wo")
		const { changes } = buildChangeSet(built.value, built.relations, group, c)
		const writer = role(built.value, "writer", wholeEntriesOf(built.value), {
			writes: wholeWritesOf(built.value),
			contexts: [],
			scope: {}
		})
		const compiled = yield* Effect.result(
			compiledLogin(
				login(built.value, "server", [writer], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: [workload(built.value, { w: changes })]
				}),
				firstCodes
			)
		)
		if (Answered.isFailure(compiled)) {
			return
		}
		const file = compiled.success.back
		const change = Arr.flatMap(file.roles, (r) =>
			Arr.flatMap(r.members, (m) =>
				m.kind === "change" && m.variants.kind === "change" ? [m.variants.change] : []
			)
		)
		note("a served write")
		if (Arr.some(change, (ch) => ch.members.length > 0)) {
			note("an array member")
		}
		if (Arr.some(Arr.flatten(c.strata), (m) => m.source.kind !== "array")) {
			note("a query member")
		}
		if (Arr.some(change, (ch) => ch.readBacks.length > 0)) {
			note("a read-back")
		}
		if (c.strata.length > 1) {
			note("more than one stratum")
		}
		const reached = yield* readsBackWhole(dir, file, pick, printed)
		note("a file without its table refused")
		if (reached.shared) {
			note("a shape shared")
			note("a table cut short refused")
		}
		if (reached.dropped) {
			note("a dropped member that does not read back")
		}
		note("a file a host reads that loads")
		if (reached.stale) {
			note("a stale program named")
		}
	})

/**
 * The scoring read-back bound to `components` and `account`, the caller's buffer written at `at` with `later` after the
 * bind, served by Search's writer in a login of its own and compiled as generate compiles it: read back whole in `dir`
 * (readsBackWhole), its bound vector the vector bound, bit for bit, -0 as 0; or, where a component is not finite, the
 * compile's refusal of it by name.
 */
export const boundTrip = (
	dir: ScratchDir,
	components: ReadonlyArray<number>,
	at: number,
	later: number,
	pick: number,
	account: string,
	note: (feature: BoundFeature) => void
) =>
	Effect.gen(function* () {
		const printed = () => Formatter.format({ components, at, later, account })
		const buffer = Float32Array.from(components)
		const bound = Float32Array.from(components, (x) => (x === 0 ? 0 : x))
		const changes = changeSetOver
			.empty(Search)
			.read("scored", () => scoredDocuments)
			.bind({ account, vector: buffer })
		buffer[at % buffer.length] = later
		if (Arr.some(components, (x) => Object.is(x, -0))) {
			note("a vector component of -0")
		}
		if (!Arr.every(Arr.fromIterable(buffer), (x, i) => Object.is(x, bound[i]))) {
			note("a vector written after it was bound")
		}
		const writer = role(Search, "writer", wholeEntriesOf(Search), {
			writes: wholeWritesOf(Search),
			contexts: [],
			scope: {}
		})
		const compiled = yield* Effect.result(
			compiledLogin(
				login(Search, "server", [writer], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: [workload(Search, { scored: changes })]
				}),
				firstCodes
			)
		)
		if (!Arr.every(components, Number.isFinite)) {
			if (Arr.every(Arr.fromIterable(buffer), Number.isFinite)) {
				note("a vector not finite when bound and finite after")
			}
			const refusal: UnservedMember = {
				_tag: "UnservedMember",
				reasons: [{ kind: "opaqueBinding", name: "vector" }]
			}
			assert.ok(
				Answered.isFailure(compiled),
				`a vector that is not finite is refused\n${printed()}`
			)
			assert.deepEqual<unknown>(
				Answered.isFailure(compiled) ? compiled.failure.error : undefined,
				refusal,
				`a vector that is not finite is refused by name\n${printed()}`
			)
			note("a vector that is not finite refused")
			return
		}
		if (Answered.isFailure(compiled)) {
			return assert.fail(`the bound vector's read-back serves\n${printed()}`)
		}
		const reached = yield* readsBackWhole(dir, compiled.success.back, pick, printed)
		assert.deepEqual<unknown>(
			boundOf(reached.back, "vector"),
			bound,
			`the bound vector reads back as bound, bit for bit\n${printed()}`
		)
		note("a vector served bit for bit")
		if (reached.dropped) {
			note("a dropped member that does not read back")
		}
		note("a file a host reads that loads")
	})

/**
 * A login case, drawn whole before it runs: its schema's case, its law level, the place of the member its file drops,
 * and its login's roles, drawn over the case's schema extended by the level, in that order, as the case's decisions
 * always ran.
 */
interface LoginCase {
	readonly c: ProgramCase
	readonly level: LawLevel
	readonly pick: number
	readonly shapes: Arr.NonEmptyReadonlyArray<RoleShape>
}

/** Login cases of sketches `sketches` and levels `levels`, each login's roles as `roles` draws them over its schema. */
const loginCasesOf =
	(
		sketches: Gen<CaseSketch>,
		levels: Gen<LawLevel>,
		roles: (schema: DrawnSchema) => Gen<Arr.NonEmptyReadonlyArray<RoleShape>>
	): Gen<LoginCase> =>
	(source) => {
		const sketch = source.draw(sketches)
		const level = source.draw(levels)
		const pick = source.draw(int(0, 1_000_000))
		const c = source.draw(resolveCase(sketch))
		return { c, level, pick, shapes: source.draw(roles(drawnSchema(c, level))) }
	}

/** A law level with a retired handle's hole before its first live one, under the unordered roster's order. */
const holedLevel: Gen<LawLevel> = (source) => {
	const level = source.draw(lawLevelGen)
	return { ...level, order: "unordered", holes: [1, ...Arr.tailNonEmpty(level.holes)] }
}

/**
 * Every member a login serves, in its first role: it reads every ordered query of the case paged beside its other
 * reads (pagedLoginGen), its clocked read, the law level's view, whose code column the level's roster types, and writes
 * the first relation its query entry does not write through a change, a relation having one writable entry in a role;
 * every other role as loginGen draws it.
 */
const servingEvery =
	(schema: DrawnSchema): Gen<Arr.NonEmptyReadonlyArray<RoleShape>> =>
	(source) => {
		const [first, ...rest] = source.draw(pagedLoginGen(schema))
		const written = defined(
			Option.getOrUndefined(
				Arr.findFirst(
					schema.relations,
					(r) => !Option.exists(first.entry, (entry) => entry.target === r.name)
				)
			),
			"a relation the role's query entry does not write"
		).name
		return [
			{
				...first,
				writes: Arr.dedupe([...first.writes, written]),
				changes: Arr.some(
					first.changes,
					(ch) => ch.target.kind === "whole" && ch.target.relation === written
				)
					? first.changes
					: [...first.changes, { target: { kind: "whole", relation: written } }],
				worldReads: ["view"],
				clocked: true
			},
			...rest
		]
	}

/**
 * Login cases: drawn ones; and where a witness's turn aims at a pending situation, a login serving every member over a
 * case whose reads are delivered in order, attaching what they can (orderedCaseSketchGen), under a law level with a
 * hole before its first live handle in an unordered roster, which reaches every situation at once (servingEvery).
 */
export const loginSpace: Aimed<LoginCase, Feature> = aimed(
	loginCasesOf(caseSketchGen, lawLevelGen, loginGen),
	{
		"a shape shared": loginCasesOf(orderedCaseSketchGen, holedLevel, servingEvery),
		"a file without its table refused": loginCasesOf(
			orderedCaseSketchGen,
			holedLevel,
			servingEvery
		),
		"a table cut short refused": loginCasesOf(orderedCaseSketchGen, holedLevel, servingEvery),
		"a read": loginCasesOf(orderedCaseSketchGen, holedLevel, servingEvery),
		"a paged read": loginCasesOf(orderedCaseSketchGen, holedLevel, servingEvery),
		"an attachment": loginCasesOf(orderedCaseSketchGen, holedLevel, servingEvery),
		"a change": loginCasesOf(orderedCaseSketchGen, holedLevel, servingEvery),
		"a roster with a hole": loginCasesOf(orderedCaseSketchGen, holedLevel, servingEvery),
		"an unordered roster served": loginCasesOf(orderedCaseSketchGen, holedLevel, servingEvery),
		"a dropped member that does not read back": loginCasesOf(
			orderedCaseSketchGen,
			holedLevel,
			servingEvery
		),
		"a file a host reads that loads": loginCasesOf(orderedCaseSketchGen, holedLevel, servingEvery),
		"a stale program named": loginCasesOf(orderedCaseSketchGen, holedLevel, servingEvery),
		"a list holding a Map": loginCasesOf(orderedCaseSketchGen, holedLevel, servingEvery)
	}
)

/**
 * A ChangeSet case, drawn whole before it runs: its schema, the group it picks, and its ChangeSet as a served call
 * supplies it (servedShape), with the place of the member its file drops; none for a schema of no drawn group.
 */
type ChangeCase =
	| Readonly<{ kind: "none" }>
	| Readonly<{ kind: "change"; schema: WSchema; group: WGroup; c: WChangeSet; pick: number }>

/** A ChangeSet case of the schemas `schemas` draws, its ChangeSet drawn over a drawn group, or planted as `arm`. */
const changeCasesOf =
	(schemas: Gen<SchemaSketch>, arm: Option.Option<PlantedArm>): Gen<ChangeCase> =>
	(source) => {
		const schemaSketch = source.draw(schemas)
		const groupPick = source.draw(pickGen)
		const factsSketch = source.draw(factsSketchGen(5))
		const changesSketch = source.draw(changeSetSketchGen)
		const pick = source.draw(int(0, 1_000_000))
		const schema = source.draw(resolveSchema(schemaSketch))
		if (Option.isSome(arm)) {
			const group = defined(
				Option.getOrUndefined(Arr.findFirst(schema.groups, (g) => g.role === "planted")),
				"the planted group"
			)
			return {
				kind: "change",
				schema,
				group,
				c: servedShape(plantedChangeSet(group, arm.value)),
				pick
			}
		}
		const [first, ...rest] = Arr.filter(schema.groups, (g) => g.role === "drawn")
		if (first === undefined) {
			return { kind: "none" }
		}
		const group = pickFrom([first, ...rest], groupPick)
		const c = source.draw(resolveChangeSet(group, resolveFacts(group, factsSketch), changesSketch))
		return { kind: "change", schema, group, c: servedShape(c), pick }
	}

/**
 * The planted arm (changeset.ts plantedChangeSet) that reaches each situation, on the planted group a schema holding
 * it offers: an insert of an array of parents, then of their children, two strata ("parent present"); a put of the
 * mutable relation's own facts at a parameter, a described member ("described put"); a child naming no parent, read
 * back attaching its parent ("parent violated").
 */
const changeArmOf: Readonly<Record<ChangeFeature, PlantedArm>> = {
	"a shape shared": "parent present",
	"a file without its table refused": "parent present",
	"a table cut short refused": "parent present",
	"a served write": "parent present",
	"an array member": "parent present",
	"a query member": "described put",
	"a read-back": "parent violated",
	"more than one stratum": "parent present",
	"a dropped member that does not read back": "parent present",
	"a file a host reads that loads": "parent present",
	"a stale program named": "parent present"
}

/** A schema sketch holding the planted group. */
const plantedSchemas: Gen<SchemaSketch> = map(schemaSketchGen, (sketch) => ({
	...sketch,
	planted: true
}))

/** ChangeSet cases: drawn ones; and where a witness's turn aims at a pending situation, the planted arm reaching it. */
export const changeSpace: Aimed<ChangeCase, ChangeFeature> = aimed(
	changeCasesOf(schemaSketchGen, Option.none()),
	{
		"a shape shared": changeCasesOf(plantedSchemas, Option.some(changeArmOf["a shape shared"])),
		"a file without its table refused": changeCasesOf(
			plantedSchemas,
			Option.some(changeArmOf["a file without its table refused"])
		),
		"a table cut short refused": changeCasesOf(
			plantedSchemas,
			Option.some(changeArmOf["a table cut short refused"])
		),
		"a served write": changeCasesOf(plantedSchemas, Option.some(changeArmOf["a served write"])),
		"an array member": changeCasesOf(plantedSchemas, Option.some(changeArmOf["an array member"])),
		"a query member": changeCasesOf(plantedSchemas, Option.some(changeArmOf["a query member"])),
		"a read-back": changeCasesOf(plantedSchemas, Option.some(changeArmOf["a read-back"])),
		"more than one stratum": changeCasesOf(
			plantedSchemas,
			Option.some(changeArmOf["more than one stratum"])
		),
		"a dropped member that does not read back": changeCasesOf(
			plantedSchemas,
			Option.some(changeArmOf["a dropped member that does not read back"])
		),
		"a file a host reads that loads": changeCasesOf(
			plantedSchemas,
			Option.some(changeArmOf["a file a host reads that loads"])
		),
		"a stale program named": changeCasesOf(
			plantedSchemas,
			Option.some(changeArmOf["a stale program named"])
		)
	}
)

/** A drawn vector's components, the place the caller writes after the bind and what, the member dropped, the account. */
type BoundCase = readonly [
	components: ReadonlyArray<number>,
	at: number,
	later: number,
	pick: number,
	account: string
]

/** A finite component: a 32-bit float of any scale, or -0. */
const finiteComponent = oneOf<number>([float(-float32Max, float32Max), constant(-0)])

/** A component that is not finite. */
const unfinite = element([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])

/**
 * Bound cases whose components `components` draws, written after the bind at a drawn place with what `later` draws of
 * the component bound there.
 */
const boundCasesOf =
	(
		components: (at: number) => Gen<ReadonlyArray<number>>,
		later: (bound: number) => Gen<number>
	): Gen<BoundCase> =>
	(source) => {
		const at = source.draw(int(0, documentDimensions - 1))
		const drawn = source.draw(components(at))
		return [
			drawn,
			at,
			source.draw(later(defined(drawn[at], "the component written after the bind"))),
			source.draw(int(0, 1_000_000)),
			source.draw(uuid(4))
		]
	}

/** `documentDimensions` components of `component`, with `atAt` drawing the one at `at`. */
const vectorOf =
	(component: Gen<number>, atAt: Gen<number>) =>
	(at: number): Gen<ReadonlyArray<number>> =>
	(source) =>
		Array.from({ length: documentDimensions }, (_, i) => source.draw(i === at ? atAt : component))

/** Any later write: a 32-bit float of any scale. */
const anyLater = (): Gen<number> => float(-float32Max, float32Max)

/** A later write that differs from the component bound, as a 32-bit float holds both. */
const otherLater =
	(bound: number): Gen<number> =>
	(source) => {
		const later = source.draw(float(-float32Max, float32Max))
		return Object.is(Math.fround(later), Math.fround(bound === 0 ? 0 : bound)) ? later + 1 : later
	}

/**
 * The bound cases that reach each situation on every draw: finite components (served bit for bit, a member dropped, a
 * host's read), one of them -0, one rewritten after the bind to another value, one that is not finite, and that one
 * rewritten finite after the bind.
 */
const boundAt = (situation: BoundFeature): Gen<BoundCase> => {
	switch (situation) {
		case "a vector served bit for bit":
		case "a dropped member that does not read back":
		case "a file a host reads that loads":
			return boundCasesOf(vectorOf(finiteComponent, finiteComponent), anyLater)
		case "a vector component of -0":
			return boundCasesOf(vectorOf(finiteComponent, constant(-0)), anyLater)
		case "a vector written after it was bound":
			return boundCasesOf(vectorOf(finiteComponent, finiteComponent), otherLater)
		case "a vector that is not finite refused":
			return boundCasesOf(vectorOf(component, unfinite), anyLater)
		case "a vector not finite when bound and finite after":
			return boundCasesOf(vectorOf(finiteComponent, unfinite), anyLater)
	}
}

/** Bound cases: drawn ones; and where a witness's turn aims at a pending situation, one constructed to reach it. */
export const boundSpace: Aimed<BoundCase, BoundFeature> = aimed(
	(source) => [
		source.draw(array(component, { min: documentDimensions, max: documentDimensions })),
		source.draw(int(0, documentDimensions - 1)),
		source.draw(float(-float32Max, float32Max)),
		source.draw(int(0, 1_000_000)),
		source.draw(uuid(4))
	],
	{
		"a vector served bit for bit": boundAt("a vector served bit for bit"),
		"a vector component of -0": boundAt("a vector component of -0"),
		"a vector written after it was bound": boundAt("a vector written after it was bound"),
		"a vector that is not finite refused": boundAt("a vector that is not finite refused"),
		"a vector not finite when bound and finite after": boundAt(
			"a vector not finite when bound and finite after"
		),
		"a dropped member that does not read back": boundAt("a dropped member that does not read back"),
		"a file a host reads that loads": boundAt("a file a host reads that loads")
	}
)
