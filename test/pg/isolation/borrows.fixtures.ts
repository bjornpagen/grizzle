/** What the property of borrows.test.ts reads: its box of borrows, its races, and the run of a race against its model. */

import { defined } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	constant,
	element,
	type Gen,
	oneOf,
	shuffled,
	type Steered,
	weighted
} from "@bjornpagen/testing/gen"
import {
	Array as Arr,
	Effect,
	Exit,
	Fiber,
	Option,
	Order,
	Record as Rec,
	String as Str
} from "effect"
import {
	type BorrowLock,
	keyPrefix,
	type LockFact,
	lockDigestBits
} from "#compiler/core/certificate.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import { type ScalarType, capabilitiesOf, wildcardText } from "#compiler/ir/scalar.ts"
import { int4 } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { numericOwnLimits } from "#compiler/scalar/registry.ts"
import { cast, lit, provedSelect, targetAs, types } from "#compiler/sql/build.ts"
import { emitText, costChosen } from "#compiler/sql/emit.ts"
import { NameSupply } from "#compiler/sql/naming.ts"
import { transactionLocks } from "#compiler/write/borrow/function.ts"
import { type LockKey, lockId, lockKey } from "#compiler/write/borrow/lock.ts"
import { type BorrowArm, borrowQuery, type LockTerms } from "#compiler/write/borrow/statement.ts"
import { ownStatement } from "#compiler/write/insert/statement.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { float8Type, moneyType } from "#test/support/oracle/gen/domain.ts"
import { nonEmptyList } from "#test/support/oracle/pick.ts"
import { type DirectActor, openActors, textOfValue } from "#test/support/schedules/actors.ts"
import { exploreEnv } from "#test/support/schedules/interleave.ts"
import type { ScheduleOutcome } from "#test/support/schedules/types.ts"
import { lockWaitOf } from "#test/support/substrate/barrier.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { upTo } from "#test/support/up-to.ts"
import { fullWorld } from "#test/support/worlds.ts"

/** The lock of the kind of the lock id `id`, its class field alone (write/borrow/lock.ts kindOfId, as an int8). */
const kindLockOf = (id: bigint): bigint => BigInt.asIntN(64, id & -(2n ** BigInt(lockDigestBits)))

/** A relation for the installation to hold, whose role's sessions borrow; no case reads or writes it. */
const Mark = relation("Mark", { id: int4 }, ["id"])

const Borrows = schema("Borrows", [Mark], [])

/** Borrows' full world, whose role every session of a race takes on. */
export const world = fullWorld(Borrows, {}, [])

/** Borrows installed once per member with its full world's login: the installation and its borrow function. */
export const borrowsTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "borrows",
	fixture: Borrows,
	programs: {},
	contexts: [],
	label: "borrows",
	ambient: ordinarySession
})

/**
 * A key field of the box: its type, the SQL type its value's text is cast to, none for a text, and the model's reading
 * of a value's text under the type's equality.
 */
interface BoxField {
	readonly type: ScalarType
	readonly sqlType: TypeRef | undefined
	readonly value: (text: string) => string
}

/** A text field: every text its own value. */
const textField: BoxField = { type: wildcardText, sqlType: undefined, value: (t) => t }

/** A decimal's digits with no trailing zero after its point, nor the point where none is left after it. */
const unscaled = (t: string): string =>
	Str.endsWith("0")(t)
		? unscaled(Str.slice(0, -1)(t))
		: Str.endsWith(".")(t)
			? Str.slice(0, -1)(t)
			: t

/** A numeric field: a value's digits with no trailing zero after its point, so 1.0 and 1.00 are 1. */
const numericField: BoxField = {
	type: numericOwnLimits,
	sqlType: types.numeric,
	value: (t) => (Str.includes(".")(t) ? unscaled(t) : t)
}

/** A float field: its zero `0` whatever its sign, so -0 and 0 are one value. */
const floatField: BoxField = {
	type: float8Type,
	sqlType: types.double,
	value: (t) => (Number(t) === 0 ? "0" : t)
}

/** A date field, each value spelled year first, as every DateStyle reads it: every date its own value. */
const dateField: BoxField = {
	type: { carrier: "date", caps: capabilitiesOf("date"), domain: undefined },
	sqlType: types.date,
	value: (t) => t
}

/** A bytes field, each value spelled in hex: its digits of either case one value. */
const bytesField: BoxField = {
	type: { carrier: "bytes", caps: capabilitiesOf("bytes"), domain: undefined },
	sqlType: types.bytea,
	value: Str.toLowerCase
}

/** A money field: its cents, so 12.34 and 12.340 are one value. */
const moneyField: BoxField = {
	type: moneyType,
	sqlType: types.money,
	value: (t) => String(Math.round(Number(t) * 100))
}

/**
 * The lock kinds of the box, each its key fields and its keys, as the texts of their values: six units and the series
 * lock of no key. `pair`'s keys hold two texts, so the two whose texts run together alike ("a" "bc" and "ab" "c") must
 * take two locks; `amount`'s a numeric, whose 1.0 and 1.00 are one value, as 2.5 and 2.50 are; `level`'s a float, whose
 * -0 and 0 are one value, and whose 1.5 and 0.1 a session of few float digits prints as 2 and 0.1; `day`'s a date, which
 * a session of another DateStyle prints otherwise; `blob`'s a bytea, whose hex of either case is one value and which a
 * session of the escape bytea_output prints otherwise; `cash`'s a money, whose 12.34 and 12.340 are one value, printed
 * under the session's lc_monetary.
 */
const box = {
	pair: {
		fields: [textField, textField],
		keys: [
			["a", "bc"],
			["ab", "c"],
			["a", "b"]
		]
	},
	amount: { fields: [numericField], keys: [["1.0"], ["1.00"], ["2.5"], ["2.50"]] },
	level: { fields: [floatField], keys: [["0"], ["-0"], ["1.5"], ["0.1"]] },
	day: { fields: [dateField], keys: [["2024-03-05"], ["2024-05-03"]] },
	blob: { fields: [bytesField], keys: [["\\x0a0b"], ["\\x0A0B"], ["\\x41"]] },
	cash: { fields: [moneyField], keys: [["12.34"], ["12.340"], ["7"]] },
	series: { fields: [], keys: [[]] }
} as const satisfies Readonly<
	Record<
		string,
		{
			readonly fields: ReadonlyArray<BoxField>
			readonly keys: Arr.NonEmptyReadonlyArray<ReadonlyArray<string>>
		}
	>
>

type KindName = keyof typeof box

const kindNames: Arr.NonEmptyReadonlyArray<KindName> = [
	"pair",
	"amount",
	"level",
	"day",
	"blob",
	"cash",
	"series"
]

/**
 * The session settings a call's session runs under, each of those that move a value's output text (ir/scalar.ts
 * routable): the defaults a served session pins, or another, as a direct writer may set them. A lock's id reads none.
 */
interface Settings {
	readonly dateStyle: "ISO, MDY" | "SQL, DMY" | "German, DMY" | "Postgres, MDY"
	readonly byteaOutput: "hex" | "escape"
	readonly extraFloatDigits: 1 | 0 | -15
	readonly lcMonetary: "C" | "en_US.utf8"
}

/** The settings a served session pins (physical/ddl/roles.ts roleDefaultSettings), the defaults. */
const servedSettings: Settings = {
	dateStyle: "ISO, MDY",
	byteaOutput: "hex",
	extraFloatDigits: 1,
	lcMonetary: "C"
}

const settingsGen: Gen<Settings> = (s) => ({
	dateStyle: s.draw(element(["ISO, MDY", "SQL, DMY", "German, DMY", "Postgres, MDY"] as const)),
	byteaOutput: s.draw(element(["hex", "escape"] as const)),
	extraFloatDigits: s.draw(element([1, 0, -15] as const)),
	lcMonetary: s.draw(element(["C", "en_US.utf8"] as const))
})

/** Whether a call's session runs under settings other than a served one's. */
const unpinned = (settings: Settings): boolean =>
	settings.dateStyle !== servedSettings.dateStyle ||
	settings.byteaOutput !== servedSettings.byteaOutput ||
	settings.extraFloatDigits !== servedSettings.extraFloatDigits ||
	settings.lcMonetary !== servedSettings.lcMonetary

/** The statement that sets a call's session's settings for its transaction. */
const settingsSql = (settings: Settings): string =>
	`SELECT pg_catalog.set_config('DateStyle', '${settings.dateStyle}', true), pg_catalog.set_config('bytea_output', '${settings.byteaOutput}', true), pg_catalog.set_config('extra_float_digits', '${settings.extraFloatDigits}', true), pg_catalog.set_config('lc_monetary', '${settings.lcMonetary}', true)`

/** One borrow of a call: a kind, its key by its place in the kind's keys, and whether exclusive. */
interface DrawnBorrow {
	readonly kind: KindName
	readonly key: number
	readonly exclusive: boolean
}

/**
 * One call of a race: its borrows, one statement's, the settings its session runs under, and how its session ends once
 * it holds them.
 */
interface BorrowCall {
	readonly borrows: Arr.NonEmptyReadonlyArray<DrawnBorrow>
	readonly settings: Settings
	readonly ends: "commit" | "rollback"
}

/**
 * A race: the installation's lock order, `before` kinds ahead of the box's, each of the box's kinds' rank `before`
 * past its place in `order`; the installation's lock classes, which no order reads, each of the box's kinds' class
 * `firstClass` past its place in `classes`, drawn apart from `order`; two to four calls, the i-th in session
 * s_i, every session begun in index order; then each call's borrow statement sent in `starts`' order, each while every
 * call before it holds what it was granted and waits for what it was not; then the sessions ended in `ends`' order, each
 * as soon as its borrows are through, a session waiting on another taking its turn once that one ended.
 */
interface BorrowRace {
	/**
	 * Which pair the first call holds: `drawn`, its borrows as drawn; or `greatest`, of the pairs the second call borrows,
	 * the one of the greatest lock id, resolved once the ids are read (`heldResolved`), so the second call waits on it
	 * holding every other pair it borrows, below it.
	 */
	readonly held: "drawn" | "greatest"
	readonly before: number
	readonly order: Arr.NonEmptyReadonlyArray<KindName>
	readonly firstClass: number
	readonly classes: Arr.NonEmptyReadonlyArray<KindName>
	readonly calls: Arr.NonEmptyReadonlyArray<BorrowCall>
	readonly starts: ReadonlyArray<number>
	readonly ends: ReadonlyArray<number>
}

const borrowGen: Gen<DrawnBorrow> = (s) => {
	const kind = s.draw(element(kindNames))
	return {
		kind,
		key: s.draw(
			element(
				nonEmptyList(
					upTo(box[kind].keys.length, (i) => i),
					"a kind's keys"
				)
			)
		),
		exclusive: s.draw(boolean)
	}
}

const callGen: Gen<BorrowCall> = (s) => ({
	borrows: nonEmptyList(s.draw(array(borrowGen, { min: 1, max: 5 })), "a call's borrows"),
	settings: s.draw(
		weighted([
			[1, constant(servedSettings)],
			[2, settingsGen]
		])
	),
	ends: s.draw(
		weighted([
			[3, constant<BorrowCall["ends"]>("commit")],
			[1, constant<BorrowCall["ends"]>("rollback")]
		])
	)
})

/** Every element of a list of `n`, in some order. */
const whole = (n: number) => ({ min: n, max: n })

/**
 * The kinds of an installation's lock order ahead of the box's: none, a few, or many, past any class's number, which a
 * rank never reads.
 */
const beforeGen: Gen<number> = weighted([
	[2, constant(0)],
	[1, element([1, 3, 60] as const)],
	[1, element([1000, 70_000] as const)]
])

/**
 * The first class of the box's kinds (write/borrow/lock.ts classPrefix): 0, a few, astride 2^15, where a class field
 * sets an id's sign bit, or the last the class field holds, 2^16 − 7 to 2^16 − 1.
 */
const firstClassGen: Gen<number> = weighted([
	[2, constant(0)],
	[1, element([3, 60] as const)],
	[2, element([2 ** 15 - 3, 2 ** 16 - kindNames.length] as const)]
])

/** The box's kinds in a drawn order of their classes, apart from the lock order. */
const classesGen: Gen<Arr.NonEmptyReadonlyArray<KindName>> = (s) =>
	nonEmptyList(s.draw(shuffled(kindNames, whole(kindNames.length))), "the classes")

const borrowRaces: Gen<BorrowRace> = (s) => {
	const calls = nonEmptyList(s.draw(array(callGen, { min: 2, max: 4 })), "a race's calls")
	const sessions = nonEmptyList(
		upTo(calls.length, (i) => i),
		"a race's sessions"
	)
	return {
		held: "drawn",
		before: s.draw(beforeGen),
		order: nonEmptyList(s.draw(shuffled(kindNames, whole(kindNames.length))), "the lock order"),
		firstClass: s.draw(firstClassGen),
		classes: s.draw(classesGen),
		calls,
		starts: s.draw(shuffled(sessions, whole(sessions.length))),
		ends: s.draw(shuffled(sessions, whole(sessions.length)))
	}
}

const borrow = (kind: KindName, key: number, exclusive: boolean): DrawnBorrow => ({
	kind,
	key,
	exclusive
})

/**
 * A race that reaches a shared borrow queued behind a waiting exclusive one: a shared holder of an amount; an exclusive
 * borrower of it by another spelling, which holds the series' lock and a pair below it as it waits; and a shared
 * borrower of it queued behind that waiter. Its sessions end in a drawn order.
 */
const queuedRace: Gen<BorrowRace> = (s) => ({
	held: "drawn",
	before: s.draw(beforeGen),
	order: ["series", "pair", "amount", "level", "day", "blob", "cash"],
	firstClass: s.draw(firstClassGen),
	classes: s.draw(classesGen),
	calls: [
		{ borrows: [borrow("amount", 0, false)], settings: s.draw(settingsGen), ends: "commit" },
		{
			borrows: [borrow("amount", 1, true), borrow("series", 0, true), borrow("pair", 0, false)],
			settings: servedSettings,
			ends: "commit"
		},
		{
			borrows: [borrow("amount", 0, false), borrow("level", 2, false)],
			settings: s.draw(settingsGen),
			ends: "rollback"
		}
	],
	starts: [0, 1, 2],
	ends: s.draw(shuffled([0, 1, 2], whole(3)))
})

/**
 * A race that reaches a shared borrow beside a shared holder: a call that borrows one amount by two spellings, shared
 * and exclusive, and a level; another that borrows the two pairs whose texts run together alike and the level by its
 * other zero, shared, beside a third holding it shared, then waits on the first call's level. Its sessions end in a
 * drawn order.
 */
const besideRace: Gen<BorrowRace> = (s) => ({
	held: "drawn",
	before: s.draw(beforeGen),
	order: ["pair", "amount", "level", "day", "blob", "cash", "series"],
	firstClass: s.draw(firstClassGen),
	classes: s.draw(classesGen),
	calls: [
		{ borrows: [borrow("level", 0, false)], settings: servedSettings, ends: "commit" },
		{
			borrows: [borrow("level", 1, false), borrow("amount", 2, false)],
			settings: s.draw(settingsGen),
			ends: "commit"
		},
		{
			borrows: [borrow("amount", 0, false), borrow("amount", 1, true), borrow("level", 2, true)],
			settings: s.draw(settingsGen),
			ends: "rollback"
		},
		{
			borrows: [borrow("pair", 0, true), borrow("pair", 1, true), borrow("amount", 3, true)],
			settings: s.draw(settingsGen),
			ends: "commit"
		}
	],
	starts: [0, 1, 2, 3],
	ends: s.draw(shuffled([0, 1, 2, 3], whole(4)))
})

/**
 * A race that reaches a key a session of other settings prints otherwise: a served call holds a day, a bytea, a money
 * and a level exclusive, and a call whose session prints each otherwise borrows them by the same values, shared, so it
 * waits on the first of them; the box's classes straddle 2^15 or end the class field. Its sessions end in a drawn order.
 */
const settingsRace: Gen<BorrowRace> = (s) => ({
	held: "drawn",
	before: s.draw(beforeGen),
	order: nonEmptyList(s.draw(shuffled(kindNames, whole(kindNames.length))), "the lock order"),
	firstClass: s.draw(element([2 ** 15 - 3, 2 ** 16 - kindNames.length] as const)),
	classes: s.draw(classesGen),
	calls: [
		{
			borrows: [
				borrow("day", 0, true),
				borrow("blob", 0, true),
				borrow("cash", 0, true),
				borrow("level", 2, true)
			],
			settings: servedSettings,
			ends: "commit"
		},
		{
			borrows: [
				borrow("day", 0, false),
				borrow("blob", 1, false),
				borrow("cash", 1, false),
				borrow("level", 2, false)
			],
			settings: {
				dateStyle: "SQL, DMY",
				byteaOutput: "escape",
				extraFloatDigits: -15,
				lcMonetary: "en_US.utf8"
			},
			ends: "commit"
		}
	],
	starts: [0, 1],
	ends: s.draw(shuffled([0, 1], whole(2)))
})

/**
 * A race that reaches a waiter holding a lock of the kind it waits on: a call holds, of the three pairs another borrows,
 * the one of the greatest lock id, exclusive (`held` `greatest`), so the other waits on it holding both pairs of a lower
 * id, which an order of a
 * kind's locks other than by id would not hold. Its sessions end in a drawn order.
 */
const kindRace: Gen<BorrowRace> = (s) => ({
	held: "greatest",
	before: s.draw(beforeGen),
	order: nonEmptyList(s.draw(shuffled(kindNames, whole(kindNames.length))), "the lock order"),
	firstClass: s.draw(firstClassGen),
	classes: s.draw(classesGen),
	calls: [
		{
			borrows: [borrow("pair", 0, true)],
			settings: servedSettings,
			ends: "commit"
		},
		{
			borrows: [borrow("pair", 0, true), borrow("pair", 1, true), borrow("pair", 2, true)],
			settings: s.draw(settingsGen),
			ends: "commit"
		}
	],
	starts: [0, 1],
	ends: s.draw(shuffled([0, 1], whole(2)))
})

/**
 * The race a case runs, drawn under its steering: the race that reaches the situation it aims at where one does, else
 * a drawn one or either race, each alike, while a situation is pending; otherwise a drawn one.
 */
export const aimedBorrowRaces: Steered<BorrowRace, BorrowFeature>["under"] = (steering) =>
	Option.match(steering, {
		onNone: () => borrowRaces,
		onSome: (pending) =>
			pending.aimed("a shared borrow queued behind a waiting exclusive one")
				? queuedRace
				: pending.aimed("a shared borrow beside a shared holder")
					? besideRace
					: pending.aimed("a key borrowed from a session whose settings print it otherwise") ||
						  pending.aimed("a class whose field sets the id's sign bit")
						? settingsRace
						: pending.aimed("a call waiting while it holds a lock of the kind it waits on")
							? kindRace
							: oneOf([borrowRaces, queuedRace, besideRace, settingsRace, kindRace])
	})

export type BorrowFeature =
	| "a call waiting while it holds the locks below the one it waits on"
	| "a call waiting while it holds a lock of the kind it waits on"
	| "a shared borrow beside a shared holder"
	| "an exclusive borrow waiting on a shared holder"
	| "a shared borrow queued behind a waiting exclusive one"
	| "one key by two spellings in one call"
	| "two keys whose texts run together alike in one call"
	| "one lock borrowed shared and exclusive in one call"
	| "the series' lock"
	| "a key borrowed from a session whose settings print it otherwise"
	| "a class whose field sets the id's sign bit"
	| "two kinds of one call whose ranks and classes disagree"

/** A kind's rank: its place in the race's lock order, past the kinds ahead of the box's. */
const rankOf = (race: BorrowRace, kind: KindName): number =>
	race.before + Option.getOrThrow(Arr.findFirstIndex(race.order, (k) => k === kind))

/** A kind's class: its place among the race's classes, past the first class. */
const classOf = (race: BorrowRace, kind: KindName): number =>
	race.firstClass + Option.getOrThrow(Arr.findFirstIndex(race.classes, (k) => k === kind))

/** The lock kind a kind of the box is: its own unit, or the series lock, of its own name. */
const lockKindOf = (kind: KindName): BorrowLock =>
	kind === "series" ? { kind: "series", relation: kind } : { kind: "unit", unit: kind }

/** A borrow's key: its texts and its kind's fields, field by field. */
const keyOf = (
	b: DrawnBorrow
): ReadonlyArray<{ readonly text: string; readonly field: BoxField }> => {
	const kind = box[b.kind]
	const texts: ReadonlyArray<string> = defined(kind.keys[b.key], "a key of the box")
	return Arr.map(texts, (text, i) => ({ text, field: defined(kind.fields[i], "a key field") }))
}

/** A borrow's lock as the model reads it: its kind and its key's values under equality. */
const lockOf = (b: DrawnBorrow): string =>
	`${b.kind}(${Arr.join(
		Arr.map(keyOf(b), ({ text, field }) => field.value(text)),
		", "
	)})`

/** A borrow's key fields as a lock reads them: each value's text cast to its field's type. */
const lockKeys = (b: DrawnBorrow): ReadonlyArray<LockKey> =>
	Arr.map(keyOf(b), ({ text, field }) => {
		const literal = lit.text(text, types.text)
		return lockKey(
			field.sqlType === undefined ? literal : cast(literal, field.sqlType),
			field.type,
			emptyCodebook
		)
	})

/** A borrow's arm of its call's borrow statement, its key a row of no source. */
const armOf = (b: DrawnBorrow): BorrowArm => {
	if (b.kind === "series") {
		return { kind: "series", relation: b.kind, exclusive: b.exclusive }
	}
	return {
		kind: "keyed",
		lock: { kind: "unit", unit: b.kind },
		exclusive: b.exclusive,
		keys: { from: [], where: [], fields: nonEmptyList(lockKeys(b), "a unit's key") }
	}
}

/** A kind's facts in `race` (write/borrow/statement.ts LockTerms), as literals, by its lock kind: its class field
 * its key prefix (core/certificate.ts keyPrefix) and its rank. */
const lockTerms =
	(race: BorrowRace): LockTerms =>
	(lock, fact) => {
		const name = lock.kind === "unit" ? lock.unit : lock.relation
		const kind = Option.getOrThrow(Arr.findFirst(kindNames, (k) => k === name))
		const facts: { readonly [F in LockFact]: bigint } = {
			prefix: keyPrefix(classOf(race, kind)),
			rank: BigInt(rankOf(race, kind))
		}
		return lit.int(facts[fact], types.bigint)
	}

/** A call's borrow statement's text (write/borrow/statement.ts borrowQuery) in the installation's schema. */
const borrowSql = (race: BorrowRace, call: BorrowCall, installedSchema: string): string => {
	const supply = new NameSupply(ownStatement)
	const ast = borrowQuery(
		installedSchema,
		Arr.map(call.borrows, armOf),
		lockTerms(race),
		{ reserve: lit.int(transactionLocks, types.bigint) },
		supply
	)
	return emitText(ast, supply.map(), costChosen).text
}

/** One statement reading every borrow's lock id (write/borrow/lock.ts lockId) in the installation whose internals schema
 * is `schema`, in the race's calls' borrows' order. */
const idsSql = (race: BorrowRace, schema: string): string => {
	const supply = new NameSupply(ownStatement)
	const targets = Arr.flatMap(race.calls, (call) =>
		Arr.map(call.borrows, (b) =>
			targetAs(
				cast(
					lockId(lockTerms(race)(lockKindOf(b.kind), "prefix"), schema, b.kind, lockKeys(b)),
					types.text
				),
				supply.column({ kind: "internal", purpose: "lock id" })
			)
		)
	)
	return emitText(
		provedSelect("oneRow", nonEmptyList(targets, "the race's borrows"), [], []),
		supply.map(),
		costChosen
	).text
}

/** A lock as a session holds or waits for it: its id and whether exclusive. */
interface HeldLock {
	readonly id: bigint
	readonly exclusive: boolean
}

/** A session's advisory locks: those granted, in id order, and the one it waits for, if any. */
interface Locks {
	readonly granted: ReadonlyArray<HeldLock>
	readonly waiting: HeldLock | undefined
}

/** A backend's advisory locks as pg_locks shows them, each by its int8 key: a key's its high half classid and its low
 * objid, a kind's own two-key lock (write/borrow/lock.ts kindLockKey, objsubid 2) its class above 48 bits, its kind's id. */
const locksSql = `SELECT (CASE WHEN l.objsubid = 2 THEN l.objid::pg_catalog.int8 << 48 ELSE (l.classid::pg_catalog.int8 << 32) | l.objid::pg_catalog.int8 END)::pg_catalog.text, l.mode, l.granted::pg_catalog.text FROM pg_catalog.pg_locks AS l WHERE l.pid = $1::pg_catalog.int4 AND l.locktype = 'advisory' ORDER BY 1`

const lockText = (l: HeldLock): string => `${l.id} ${l.exclusive ? "exclusive" : "shared"}`

const locksText = (locks: Locks): string =>
	`${Arr.join(Arr.map(locks.granted, lockText), ", ") || "nothing"} granted${
		locks.waiting === undefined ? "" : `, waiting for ${lockText(locks.waiting)}`
	}`

const byId = Order.mapInput(Order.BigInt, (l: HeldLock) => l.id)

/** Whether two modes conflict: an exclusive lock with any other, a shared one with an exclusive one. */
const conflicts = (a: HeldLock, b: HeldLock): boolean =>
	a.id === b.id && (a.exclusive || b.exclusive)

/** What failed of a session's statement: its SQLSTATE or its tag, none where it succeeded. */
const failureOf = (o: ScheduleOutcome): string | undefined =>
	o._tag === "PgError"
		? o.fields.code
		: o._tag === "RolledBack" || o._tag === "Failed"
			? o._tag
			: undefined

/** What a race showed: the problems it met, and the features it reached. */
interface BorrowRun {
	readonly problems: ReadonlyArray<string>
	readonly features: ReadonlyArray<BorrowFeature>
}

/** The features a race's calls reach by their borrows alone. */
const drawnFeatures = (race: BorrowRace): ReadonlyArray<BorrowFeature> =>
	Arr.flatMap(race.calls, (call): ReadonlyArray<BorrowFeature> => {
		const spelled = Arr.map(call.borrows, (x) => `${x.kind}:${x.key}`)
		const locks = Arr.dedupe(Arr.map(call.borrows, lockOf))
		const both = Arr.some(locks, (l) => {
			const at = Arr.filter(call.borrows, (x) => lockOf(x) === l)
			return Arr.some(at, (x) => x.exclusive) && Arr.some(at, (x) => !x.exclusive)
		})
		return [
			...(locks.length < Arr.dedupe(spelled).length
				? ["one key by two spellings in one call" as const]
				: []),
			...(Arr.contains(spelled, "pair:0") && Arr.contains(spelled, "pair:1")
				? ["two keys whose texts run together alike in one call" as const]
				: []),
			...(both ? ["one lock borrowed shared and exclusive in one call" as const] : []),
			...(Arr.some(call.borrows, (x) => x.kind === "series") ? ["the series' lock" as const] : []),
			...(unpinned(call.settings) &&
			Arr.some(call.borrows, (x) => x.kind === "day" || x.kind === "blob" || x.kind === "level")
				? ["a key borrowed from a session whose settings print it otherwise" as const]
				: []),
			...(Arr.some(call.borrows, (x) => classOf(race, x.kind) >= 2 ** 15)
				? ["a class whose field sets the id's sign bit" as const]
				: []),
			...(Arr.some(call.borrows, (x) =>
				Arr.some(
					call.borrows,
					(y) =>
						rankOf(race, x.kind) < rankOf(race, y.kind) &&
						classOf(race, x.kind) > classOf(race, y.kind)
				)
			)
				? ["two kinds of one call whose ranks and classes disagree" as const]
				: [])
		]
	})

/**
 * The problems of a race's lock ids, `ids` each borrow's in the race's calls' borrows' order: two borrows take one lock
 * exactly where their kinds and their key values under equality are one, and every id's top 16 bits are its kind's
 * class, whatever its rank.
 */
const idProblems = (race: BorrowRace, ids: ReadonlyArray<bigint>): ReadonlyArray<string> => {
	const all = Arr.flatMap(race.calls, (call) => call.borrows)
	const pairs = Arr.flatMap(all, (a, i) =>
		Arr.map(all, (c, j) => ({ a, c, ia: defined(ids[i], "an id"), ic: defined(ids[j], "an id") }))
	)
	return Arr.flatMap(pairs, ({ a, c, ia, ic }) => [
		...((lockOf(a) === lockOf(c)) === (ia === ic)
			? []
			: [
					`${lockOf(a)} and ${lockOf(c)} take ${ia === ic ? "one lock" : "two locks"}, ${ia} and ${ic}`
				]),
		...(BigInt.asUintN(64, ia) >> 48n === BigInt(classOf(race, a.kind))
			? []
			: [`${lockOf(a)}'s id ${ia} is not of its class ${classOf(race, a.kind)}`])
	])
}

/**
 * `race` with its first call's pair resolved where it is `held` `greatest` (BorrowRace `held`): of the pairs its second
 * call borrows, the one whose lock id, `idOf` its place among them, is the greatest.
 */
const heldResolved = (race: BorrowRace, idOf: (at: number) => bigint): BorrowRace => {
	if (race.held === "drawn") {
		return race
	}
	const [first, second, ...rest] = race.calls
	const waiter = defined(second, "the second call of a race held at its greatest pair")
	const at = Arr.reduce(
		Array.from({ length: waiter.borrows.length }, (_, i) => i),
		0,
		(most, i) => (idOf(i) > idOf(most) ? i : most)
	)
	const greatest = defined(waiter.borrows[at], "a pair the waiter borrows")
	return {
		...race,
		calls: [{ ...first, borrows: [borrow(greatest.kind, greatest.key, true)] }, waiter, ...rest]
	}
}

/**
 * Runs `race` (BorrowRace) over `installed` and judges it against the model. Its ids first (idProblems). Then each call
 * in `starts`' order: it takes its locks ordered by their kinds' ranks, then their ids, each at the strongest mode its
 * borrows name it at,
 * so it holds exactly those of its locks below the first that conflicts with a lock another session holds or waits for
 * (PostgreSQL 19 lock.c: a request waits behind a waiter of a conflicting mode) and waits for that one, or holds them
 * all, each wait read by polling the backend's lock wait (substrate/barrier.ts lockWaitOf) against its fiber's end and
 * each lock read from pg_locks. Then the sessions end in `ends`' order, the first whose borrows are through, each then
 * holding every one of its locks, none refused, so none deadlocked (40P01).
 */
export const runRace = (installed: Installed, drawn: BorrowRace) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const env = yield* exploreEnv(substrate)
			/** The lock ids of `of`'s borrows, read from PostgreSQL, in its calls' borrows' order. */
			const idsOf = (of: BorrowRace) =>
				Effect.map(
					env.observer.queryValues(idsSql(of, installed.installation.names.schema), []),
					([row]) => Arr.map(defined(row, "the ids' row"), (v) => BigInt(String(textOfValue(v))))
				)
			const waiterIds =
				drawn.held === "drawn"
					? []
					: yield* idsOf({ ...drawn, calls: [defined(drawn.calls[1], "the race's second call")] })
			const race = heldResolved(drawn, (at) => defined(waiterIds[at], "a waiter's id"))
			const features = new Set<BorrowFeature>(drawnFeatures(race))
			const done = (problems: ReadonlyArray<string>): BorrowRun => ({
				problems,
				features: [...features]
			})
			const [idRow] = yield* env.observer.queryValues(
				idsSql(race, installed.installation.names.schema),
				[]
			)
			const ids = Arr.map(defined(idRow, "the ids' row"), (v) => BigInt(String(textOfValue(v))))
			const wrongIds = idProblems(race, ids)
			if (wrongIds.length > 0) {
				return done(wrongIds)
			}
			const calls = Arr.flatMap(race.calls, (call, i) => Arr.map(call.borrows, (b) => ({ i, b })))
			/** Each lock's rank, its kind's, by its id, and each kind's own lock's, by its own id (kindLockOf). */
			const rankOfId = new Map(
				Arr.flatMap(calls, ({ b }, at) => {
					const id = defined(ids[at], "an id")
					return [
						[id, rankOf(race, b.kind)],
						[kindLockOf(id), rankOf(race, b.kind)]
					] as const
				})
			)
			/** The order a call takes its locks in: by their kinds' ranks, then their ids. */
			const byRank = Order.combine(
				Order.mapInput(Order.Number, (l: HeldLock) => defined(rankOfId.get(l.id), "a rank")),
				byId
			)
			/**
			 * A call's locks in the order it takes them: each kind's own lock shared before its keys
			 * (write/borrow/function.ts), every call of a race within its budget, then each key at the strongest mode its
			 * borrows name.
			 */
			const locksOf = (i: number): ReadonlyArray<HeldLock> => {
				const own = new Map<bigint, boolean>()
				for (const [at, { i: of, b }] of calls.entries()) {
					if (of !== i) {
						continue
					}
					const id = defined(ids[at], "an id")
					own.set(id, (own.get(id) ?? false) || b.exclusive)
					own.set(kindLockOf(id), false)
				}
				return Arr.sort(
					Arr.map([...own], ([id, exclusive]) => ({ id, exclusive })),
					byRank
				)
			}
			const writer = installed.world(world.app)
			const actors = yield* openActors(
				substrate,
				Rec.fromEntries(
					Arr.map(race.calls, (_, i) => [`s${i}`, { kind: "raw" as const, as: writer }] as const)
				)
			)
			const actorOf = (i: number): DirectActor => defined(actors[`s${i}`], `session s${i}`)
			const readLocks = (i: number) =>
				Effect.map(env.observer.queryValues(locksSql, [actorOf(i).pid]), (rows): Locks => {
					const read = Arr.map(rows, (row) => ({
						lock: {
							id: BigInt(String(textOfValue(row[0]))),
							exclusive: textOfValue(row[1]) === "ExclusiveLock"
						},
						granted: textOfValue(row[2]) === "true"
					}))
					return {
						granted: Arr.sort(
							Arr.map(
								Arr.filter(read, (l) => l.granted),
								(l) => l.lock
							),
							byId
						),
						waiting: Arr.findFirst(read, (l) => !l.granted).pipe(
							Option.map((l) => l.lock),
							Option.getOrUndefined
						)
					}
				})
			for (const [i] of race.calls.entries()) {
				yield* actorOf(i).perform({ _tag: "Begin" })
				yield* actorOf(i).perform({
					_tag: "Sql",
					sql: "SET TRANSACTION ISOLATION LEVEL READ COMMITTED"
				})
				yield* actorOf(i).perform({
					_tag: "Sql",
					sql: settingsSql(defined(race.calls[i], `call ${i}`).settings)
				})
			}
			const model = new Map<number, Locks>()
			const fibers = new Map<number, Fiber.Fiber<ScheduleOutcome>>()
			const problems: Array<string> = []
			for (const i of race.starts) {
				if (problems.length > 0) {
					break
				}
				const own = locksOf(i)
				const others = [...model.values()]
				const blocked = Arr.findFirstIndex(own, (l) =>
					Arr.some(
						others,
						(held) =>
							Arr.some(held.granted, (h) => conflicts(h, l)) ||
							(held.waiting !== undefined && conflicts(held.waiting, l))
					)
				)
				const expected: Locks = Option.match(blocked, {
					onNone: () => ({ granted: Arr.sort(own, byId), waiting: undefined }),
					onSome: (at) => ({ granted: Arr.sort(Arr.take(own, at), byId), waiting: own[at] })
				})
				const sql = borrowSql(
					race,
					defined(race.calls[i], `call ${i}`),
					installed.installation.names.schema
				)
				const fiber = yield* Effect.forkChild(actorOf(i).perform({ _tag: "Sql", sql }))
				fibers.set(i, fiber)
				for (;;) {
					const through = fiber.pollUnsafe()
					if (through !== undefined) {
						break
					}
					if ((yield* lockWaitOf(env.observer, actorOf(i).pid)) !== undefined) {
						break
					}
					yield* Effect.yieldNow
				}
				const shown = yield* readLocks(i)
				if (locksText(shown) !== locksText(expected)) {
					problems.push(
						`s${i} holds ${locksText(shown)}, where taking its locks in rank, then id order behind the sessions before it holds ${locksText(expected)}`
					)
				}
				model.set(i, shown)
				const sharedHeld = (l: HeldLock) =>
					Arr.some(others, (held) => Arr.some(held.granted, (h) => h.id === l.id && !h.exclusive))
				if (
					Arr.some(
						expected.granted,
						(l) => !l.exclusive && l.id !== kindLockOf(l.id) && sharedHeld(l)
					)
				) {
					features.add("a shared borrow beside a shared holder")
				}
				const waited = expected.waiting
				if (waited !== undefined) {
					if (expected.granted.length > 0) {
						features.add("a call waiting while it holds the locks below the one it waits on")
					}
					if (
						Arr.some(
							expected.granted,
							(l) => l.id !== kindLockOf(l.id) && rankOfId.get(l.id) === rankOfId.get(waited.id)
						)
					) {
						features.add("a call waiting while it holds a lock of the kind it waits on")
					}
					if (waited.exclusive && sharedHeld(waited)) {
						features.add("an exclusive borrow waiting on a shared holder")
					}
					if (
						!waited.exclusive &&
						Arr.some(others, (held) => held.waiting?.id === waited.id && held.waiting.exclusive)
					) {
						features.add("a shared borrow queued behind a waiting exclusive one")
					}
				}
			}
			/**
			 * Every session ends, in `ends`' order, the first whose borrows are through or that never sent them: rolled back
			 * once a problem is met, so every session still waiting is let through and ends too.
			 */
			const ended = new Set<number>()
			const sent = Arr.filter(race.ends, (i) => fibers.has(i))
			const throughOf = (i: number) => Option.fromNullishOr(fibers.get(i)?.pollUnsafe())
			while (ended.size < race.calls.length) {
				const ready = Arr.findFirst(
					race.ends,
					(i) => !ended.has(i) && (!fibers.has(i) || Option.isSome(throughOf(i)))
				)
				if (Option.isNone(ready)) {
					yield* Effect.raceAll(
						Arr.flatMap(sent, (i) => {
							const fiber = fibers.get(i)
							return ended.has(i) || fiber === undefined ? [] : [Fiber.await(fiber)]
						})
					)
					continue
				}
				const through = ready.value
				const exit = throughOf(through)
				const failed = Option.match(exit, {
					onNone: () => undefined,
					onSome: (e) => (Exit.isSuccess(e) ? failureOf(e.value) : "died")
				})
				if (failed !== undefined) {
					problems.push(`s${through}'s borrow failed: ${failed}`)
				} else if (Option.isSome(exit) && problems.length === 0) {
					const shown = yield* readLocks(through)
					const expected: Locks = { granted: Arr.sort(locksOf(through), byId), waiting: undefined }
					if (locksText(shown) !== locksText(expected)) {
						problems.push(
							`s${through}, its borrows through, holds ${locksText(shown)}, where it holds ${locksText(expected)}`
						)
					}
				}
				const commits =
					problems.length === 0 &&
					failed === undefined &&
					defined(race.calls[through], `call ${through}`).ends === "commit"
				yield* actorOf(through).perform(commits ? { _tag: "Commit" } : { _tag: "Rollback" })
				ended.add(through)
			}
			return done(problems)
		})
	)
