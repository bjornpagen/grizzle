import { Array as Arr, Effect } from "effect"
import { preludeAt, preludeFrom, preludeModule } from "#test/support/prelude.ts"
import { batchOwned, caseOwned, type Entry, type Program } from "#test/support/types/batch/batch.ts"

/**
 * The domain-host programs: a domain's values are its consumer's. A domain's host type is its base's host type
 * under its consumer's key, `Marked<Infer<base>, typeof key>` (core/brand.ts), which only the key's mint makes
 * (mintOf), so a write of the domain takes that type alone and a read delivers it.
 *
 * The host box is every kind of base a domain is over, each its own carrier (a base the engine refuses, a set over a
 * roster, bytes or a digest, is none): each pg type, numeric at scale 0 and at another, uuid, natural, date, a pattern
 * of infinite language, of finite language and of a fixed prefix, a pattern held to its bytes, two patterns intersected,
 * a closed id of an ordered roster, of an unordered one and of a subset, a range, a vector, another domain, and a
 * domain that checks its values and proves a fact of them. Each cell declares its domain under a key of its own and
 * a second domain over the same base under another key, then states:
 *
 * - the domain's host type is the base's under the key;
 * - a fact's field takes a value of the host type, and the key's mint of a plain base value, and refuses a plain base
 *   value and the other domain's value, as no fact of the relation;
 * - a program parameter's argument takes a value of the host type and refuses a plain base value and the other
 *   domain's;
 * - a read delivers the host type: the relation's fact and a query's head.
 *
 * The value box is every position a JavaScript value stands at a domain's term, by every kind of value: a typed
 * constant (Type.literal) and a conditional's other arm, where the value becomes one of the domain, take the key's
 * mint of a value alone; a comparison and a match's binding, where it is only compared, take a value of the base, the
 * mint's or the other domain's among them.
 *
 * The mint box is every position the database makes a domain's values at, by every target and key. A cast
 * (Type.cast), a drawn field and an accumulated field, into a consumer's domain, a domain over another, natural and
 * bigint (drawn takes no bigint), and an accumulated field of a variant whose arm holds a consumer's domain: a consumer's
 * domain takes its keys, its own then its base's down its chain, as the host mints a value of it only through each of
 * their mints, and a variant the keys of the domains its arms hold, and each refuses none, another's, or one of a
 * chain's alone; every other target takes none. A clock bound to a parameter of bigint or natural takes no key, of a consumer's
 * domain its key by the parameter's name, and of a domain over another none it could take. A declared function's
 * result of its base takes no mints, and of a consumer's domain or a domain over another, as a value, rows, one row
 * and a variant's arm, each domain's key by its name. A domain over another is under a key apart from its base's.
 *
 * The oracle: the rule of who makes a domain's values, a specification: the holder of its key, by its mint.
 */

/** Each base of the host box: the base, and what follows it in the domain's call (its check and its facts), or nothing. */
const bases = {
	int2: ["int2", ""],
	int4: ["int4", ""],
	int8: ["int8", ""],
	"numeric at scale 0": ["numeric(9, 0)", ""],
	"numeric at scale 2": ["numeric(9, 2)", ""],
	float4: ["float4", ""],
	float8: ["float8", ""],
	money: ["money", ""],
	bool: ["bool", ""],
	uuid: ["uuid", ""],
	natural: ["natural", ""],
	date: ["date", ""],
	"a pattern of infinite language": ['str.regex("^[a-z]{1,8}$")', ""],
	"a pattern of finite language": ['str.regex("^(yes|no)$")', ""],
	"a pattern of a fixed prefix": ['str.regex("^user_[0-9a-z]{1,8}$")', ""],
	"a pattern held to its bytes": ['str.and(str.bytes(8), str.regex("^[a-z]{1,8}$"))', ""],
	"two patterns intersected": ['str.and(str.regex("^[a-z]{1,8}$"), str.regex("^a"))', ""],
	"a closed id of an ordered roster": ["closedId(Ordered)", ""],
	"a closed id of an unordered roster": ["closedId(Unordered)", ""],
	"a closed id of a subset": ['closedId(Ordered, { only: ["low"] })', ""],
	"a range": ["range(int4)", ""],
	"a vector": ["vector(3)", ""],
	"another domain": ["Cents", ""],
	"a domain that checks and proves": ["int8", ', (v) => Logic.ne(v, 0n), { proves: ["nonzero"] }']
} as const

type Base = keyof typeof bases

/** The cells of domainHostBox, minted as a dictionary in its door (test/types/api/domain-host.dictionary.ts). */
export const domainHostBoxItems: Arr.NonEmptyReadonlyArray<Base> = [
	"int2",
	"int4",
	"int8",
	"numeric at scale 0",
	"numeric at scale 2",
	"float4",
	"float8",
	"money",
	"bool",
	"uuid",
	"natural",
	"date",
	"a pattern of infinite language",
	"a pattern of finite language",
	"a pattern of a fixed prefix",
	"a pattern held to its bytes",
	"two patterns intersected",
	"a closed id of an ordered roster",
	"a closed id of an unordered roster",
	"a closed id of a subset",
	"a range",
	"a vector",
	"another domain",
	"a domain that checks and proves"
]

/** The programs' prelude (test/support/programs/domain-host.ts). */
const prelude = await Effect.runPromise(preludeAt("test/support/programs/domain-host.ts"))

/** What every cell reads: the type equality the cells state, the two rosters the closed ids are of, and the domain another domain is over. */
const header: ReadonlyArray<string> = [
	"export type Equals<A, B> = (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false",
	"export type Expect<T extends true> = T",
	'export const Ordered = closed.ordered("Ordered", ["low", "high"])',
	'export const Unordered = closed.unordered("Unordered", ["a", "b"])',
	'export const centsKey = Symbol("Cents")',
	'export const Cents = domain(centsKey, "Cents", int8)',
	""
]

/** The refusal a fact of a value its domain's key's mint did not make meets. */
const factRefusal = "a member fact is not a fact of the relation"

/**
 * A host cell's lines: its domain and the other domain over its base, each under its key; its host type; a fact's
 * field, a parameter's argument and a read, each of the host type and none other.
 */
const hostLines = (base: Base, at: number): ReadonlyArray<string> => {
	const [field, rest] = bases[base]
	const write = (value: string) =>
		`ChangeSet.empty(S${at}).insert(R${at}, [{ id: 1, value: ${value} }])`
	return [
		`// ${base}`,
		`export const base${at} = ${field}`,
		`export const key${at} = Symbol("C${at}")`,
		`export const otherKey${at} = Symbol("O${at}")`,
		`export const C${at} = domain(key${at}, "C${at}", base${at}${rest})`,
		`export const O${at} = domain(otherKey${at}, "O${at}", base${at})`,
		`export const to${at} = mintOf(key${at})`,
		`export type host${at} = Expect<Equals<Infer<typeof C${at}>, Marked<Infer<typeof base${at}>, typeof key${at}>>>`,
		`export declare const held${at}: Infer<typeof C${at}>`,
		`export declare const plain${at}: Infer<typeof base${at}>`,
		`export declare const other${at}: Infer<typeof O${at}>`,
		`export const R${at} = relation("R${at}", { id: int4, value: C${at} }, ["id"])`,
		`export const S${at} = schema("S${at}", [Ordered, Unordered, R${at}], [])`,
		`export const written${at} = ${write(`held${at}`)}`,
		`export const minted${at} = ${write(`to${at}(plain${at})`)}`,
		`// @ts-expect-error -- refusal: ${factRefusal}`,
		`export const plainWritten${at} = ${write(`plain${at}`)}`,
		`// @ts-expect-error -- refusal: ${factRefusal}`,
		`export const otherWritten${at} = ${write(`other${at}`)}`,
		`export const read${at} = query(S${at}).rule((r) => { const { id, value } = v(R${at}, "r"); return r.match(R${at}, { id, value }).find({ id, value, x: param("x", C${at}) }) })`,
		`export type argument${at} = ParamArg<ParamsOf<typeof read${at}>>`,
		`export const passed${at}: argument${at} = { x: held${at} }`,
		`// @ts-expect-error -- refused: a parameter of a domain takes only its host type's values`,
		`export const plainPassed${at}: argument${at} = { x: plain${at} }`,
		`// @ts-expect-error -- refused: a parameter of a domain takes only its host type's values`,
		`export const otherPassed${at}: argument${at} = { x: other${at} }`,
		`export type fact${at} = Expect<Equals<Fact<typeof R${at}>["value"], Infer<typeof C${at}>>>`,
		`export type head${at} = Expect<Equals<HeadOf<typeof read${at}>["value"], Infer<typeof C${at}>>>`,
		""
	]
}

/** The program over a batch of the host box's cells, its imports read through its prelude as `entry` reaches it. */
export const domainHostProgram = (
	cells: Arr.NonEmptyReadonlyArray<Base>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/api/domain-host.ts: a domain's values are its key's mint's.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: header },
			...Arr.map(cells, (base, at) => ({ owner: caseOwned(at), lines: hostLines(base, at) }))
		]
	)
]

/**
 * The positions a JavaScript value stands at opposite a term of a domain: those where it becomes a value of the
 * domain, a typed constant and a conditional's other arm, and those where it is only compared, a comparison and a
 * match's binding.
 */
const positions = {
	"a typed constant": { makes: true },
	"a conditional's other arm": { makes: true },
	"a comparison": { makes: false },
	"a match's binding": { makes: false }
} as const

type Position = keyof typeof positions

/** The values a cell writes at its position: a plain bigint, the key's mint of one, and another domain's value. */
const values = {
	"a plain bigint": "5n",
	"the key's mint of a bigint": "toAmount(5n)",
	"another domain's value": "toOther(5n)"
} as const

type Value = keyof typeof values

/** A cell of the value box: a position and a value. */
interface ValueCell {
	readonly position: Position
	readonly value: Value
}

/** The cells of domainValueBox, every position by every value, minted as a dictionary in its door. */
export const domainValueBoxItems: Arr.NonEmptyReadonlyArray<ValueCell> = Arr.flatMap(
	["a typed constant", "a conditional's other arm", "a comparison", "a match's binding"] as const,
	(position) =>
		Arr.map(
			["a plain bigint", "the key's mint of a bigint", "another domain's value"] as const,
			(value) => ({ position, value })
		)
)

/** What every value cell reads: the domain, another over its base, their mints, and a relation of the domain. */
const valueHeader: ReadonlyArray<string> = [
	'export const amountKey = Symbol("Amount")',
	'export const otherKey = Symbol("Other")',
	'export const Amount = domain(amountKey, "Amount", int8)',
	'export const Other = domain(otherKey, "Other", int8)',
	"export const toAmount = mintOf(amountKey)",
	"export const toOther = mintOf(otherKey)",
	'export const Ledger = relation("Ledger", { id: int4, amount: Amount }, ["id"])',
	'export const Books = schema("Books", [Ledger], [])',
	""
]

/** A value cell's statement: its value at its position. */
const statementOf = (cell: ValueCell, at: number): string => {
	const value = values[cell.value]
	const over = (body: string) =>
		`export const q${at} = query(Books).rule((r) => { const { id, amount } = v(Ledger, "l"); return ${body} })`
	switch (cell.position) {
		case "a typed constant":
			return `export const q${at} = query(Books).rule((r) => r.find({ c: Type.literal(Amount, ${value}) }))`
		case "a conditional's other arm":
			return over(
				`r.match(Ledger, { id, amount }).find({ c: Logic.cond(Logic.gt(id, 0), amount, ${value}) })`
			)
		case "a comparison":
			return over(`r.match(Ledger, { id, amount }).where(Logic.ge(amount, ${value})).find({ id })`)
		case "a match's binding":
			return `export const q${at} = query(Books).rule((r) => { const { id } = v(Ledger, "l"); return r.match(Ledger, { id, amount: ${value} }).find({ id }) })`
	}
}

/**
 * Whether the rule admits a value cell: a position that makes a value of the domain takes the key's mint's alone, and
 * one that only compares takes any value of the base.
 */
const admitsValue = (cell: ValueCell): boolean =>
	!positions[cell.position].makes || cell.value === "the key's mint of a bigint"

/** A value cell's lines: its statement, under the directive its refusal raises where the rule refuses it. */
const valueLines = (cell: ValueCell, at: number): ReadonlyArray<string> => [
	`// ${cell.value} at ${cell.position}`,
	...(admitsValue(cell)
		? []
		: [
				"// @ts-expect-error -- refused: a value that becomes a domain's is one its key's mint made"
			]),
	statementOf(cell, at),
	""
]

/** The program over a batch of the value box's cells, its imports read through its prelude as `entry` reaches it. */
export const domainValueProgram = (
	cells: Arr.NonEmptyReadonlyArray<ValueCell>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/api/domain-host.ts: a value that becomes a domain's is its key's mint's.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: valueHeader },
			...Arr.map(cells, (cell, at) => ({ owner: caseOwned(at), lines: valueLines(cell, at) }))
		]
	)
]

/** The refusal of a key of type `symbol`, which any module holds. */
const keyRefusal =
	"a host's key is a unique symbol: its module's own Symbol(name), never a registered one, which any module reads"

/** The refusal of a key of a union of unique symbols, whose mint would mint under every member, another module's among them. */
const unionKeyRefusal =
	"a host's key is one unique symbol: a union of keys mints under each of them, another module's among them, with one alone held"

/**
 * The keys a domain and a mint are over, each its declaration at a cell and the refusals it meets: a unique symbol, its
 * module's own; a value of type `symbol`, which any symbol is, a registered one passed through a binding of its type
 * among them; and a value of a union of two unique symbols, its module's own and another's, a call's result, which no
 * assignment narrows to one, which would mint the
 * other's brand with one key held. A registered symbol held by a const is a unique symbol to TypeScript, which tells
 * no registry apart; a domain and mintOf refuse it when they run (core/brand.ts admitHostKey).
 */
const keys = {
	"a unique symbol": {
		declare: (at: number) => [`export const k${at} = Symbol("K")`],
		refusals: []
	},
	"a value of type symbol": {
		declare: (at: number) => [`export const k${at}: symbol = Symbol.for("K")`],
		refusals: [keyRefusal]
	},
	"a value of a union of unique symbols": {
		declare: (at: number) => [
			`const mine${at} = Symbol("Mine")`,
			`const theirs${at} = Symbol("Theirs")`,
			`const either${at} = (): typeof mine${at} | typeof theirs${at} => mine${at}`,
			`export const k${at} = either${at}()`
		],
		refusals: [unionKeyRefusal]
	}
} as const

type KeyKind = keyof typeof keys

/**
 * Where a key stands: a domain's first argument, and mintOf's; and its type alone at a domain, as a module that holds
 * no key, only a domain under it, names it (types/fields OwnKeyOf), which no domain takes.
 */
type KeyPosition = "a domain" | "its type alone at a domain" | "mintOf"

/** A cell of the key box: a key's kind at a position. */
interface KeyCell {
	readonly key: KeyKind
	readonly position: KeyPosition
}

/** The cells of domainKeyBox, every kind of key at every position, minted as a dictionary in its door. */
export const domainKeyBoxItems: Arr.NonEmptyReadonlyArray<KeyCell> = Arr.flatMap(
	["a domain", "its type alone at a domain", "mintOf"] as const,
	(position) =>
		Arr.map(
			[
				"a unique symbol",
				"a value of type symbol",
				"a value of a union of unique symbols"
			] as const,
			(key) => ({ key, position })
		)
)

/**
 * A key cell's lines: its key, then its domain or its mint over it, refused where the key is no unique symbol, and a
 * domain over its type alone refused whatever the key: a domain takes its key's value, as mintOf does.
 */
const keyLines = (cell: KeyCell, at: number): ReadonlyArray<string> => {
	switch (cell.position) {
		case "a domain":
		case "mintOf":
			return [
				`// ${cell.key} at ${cell.position}`,
				...keys[cell.key].declare(at),
				...Arr.map(
					keys[cell.key].refusals,
					(refusal) => `// @ts-expect-error -- refusal: ${refusal}`
				),
				cell.position === "a domain"
					? `export const C${at} = domain(k${at}, "C${at}", int8)`
					: `export const to${at} = mintOf(k${at})`,
				""
			]
		case "its type alone at a domain":
			return [
				`// ${cell.key} at ${cell.position}`,
				...keys[cell.key].declare(at),
				"// @ts-expect-error -- refused: a domain takes its key's value, never its type alone, which a module holding no key names",
				`export const C${at} = domain<typeof k${at}>()("C${at}", int8)`,
				""
			]
	}
}

/** The program over a batch of the key box's cells, its imports read through its prelude as `entry` reaches it. */
export const domainKeyProgram = (
	cells: Arr.NonEmptyReadonlyArray<KeyCell>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/api/domain-host.ts: a domain's key is its module's own unique symbol.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: [] },
			...Arr.map(cells, (cell, at) => ({ owner: caseOwned(at), lines: keyLines(cell, at) }))
		]
	)
]

/** Where the database makes a value from values of other types. */
type MintPosition = "a cast" | "a drawn field" | "an accumulated field"

/** What a mint makes: a consumer's domain, a domain over another, or a type no consumer owns. */
type MintTarget =
	| "a consumer's domain"
	| "a domain over another"
	| "a variant holding one"
	| "natural"
	| "bigint"

/** What a mint is handed after its own arguments. */
type MintKeyKind =
	| "its keys"
	| "no key"
	| "another domain's key"
	| "its own key alone"
	| "its base's key alone"

/** A declared function's result shape. */
type ResultShape = "a value" | "rows" | "one row" | "a variant"

/** What a declared function's result is of. */
type ResultType = "its base" | "a consumer's domain" | "a domain over another"

/** What a declared function is handed after its definition. */
type MintsKind = "its keys" | "no mints" | "another domain's key" | "its own key alone"

/** A clock's parameter, and the keys its binding's entry lists beside its unit. */
type ClockCase =
	| Readonly<{ param: "bigint" | "natural"; keys: "no key" | "a key" }>
	| Readonly<{
			param: "a consumer's domain"
			keys: "its key" | "no key" | "another domain's key" | "its key and another's"
	  }>
	| Readonly<{
			param: "a domain over another"
			keys: "its chain's keys" | "its own key alone" | "its base's key alone"
	  }>

/** A cell of the mint box: a mint, a clock, a declared function's result, or a domain over another's key. */
type MintCell =
	| Readonly<{ kind: "mint"; position: MintPosition; target: MintTarget; key: MintKeyKind }>
	| Readonly<{ kind: "clock"; clock: ClockCase }>
	| Readonly<{ kind: "result"; shape: ResultShape; type: ResultType; mints: MintsKind }>
	| Readonly<{ kind: "apart"; key: "a key of its own" | "its base's key" }>

/**
 * The targets of each position: drawn draws natural and a domain over an integer alone, no bigint, and an accumulated
 * field is also of a variant, whose arm holds a consumer's domain.
 */
const targetsOf = (position: MintPosition): Arr.NonEmptyReadonlyArray<MintTarget> => {
	switch (position) {
		case "a drawn field":
			return ["a consumer's domain", "a domain over another", "natural"]
		case "a cast":
			return ["a consumer's domain", "a domain over another", "natural", "bigint"]
		case "an accumulated field":
			return [
				"a consumer's domain",
				"a domain over another",
				"a variant holding one",
				"natural",
				"bigint"
			]
	}
}

/** The keys a target is handed. */
const keysOf = (target: MintTarget): Arr.NonEmptyReadonlyArray<MintKeyKind> => {
	switch (target) {
		case "a consumer's domain":
		case "a variant holding one":
			return ["its keys", "no key", "another domain's key"]
		case "a domain over another":
			return ["its keys", "no key", "its own key alone", "its base's key alone"]
		case "natural":
		case "bigint":
			return ["no key", "another domain's key"]
	}
}

/** The mints a result of a type is handed. */
const mintsOf = (type: ResultType): Arr.NonEmptyReadonlyArray<MintsKind> => {
	switch (type) {
		case "its base":
			return ["no mints", "another domain's key"]
		case "a consumer's domain":
			return ["its keys", "no mints", "another domain's key"]
		case "a domain over another":
			return ["its keys", "its own key alone"]
	}
}

/** Every clock's parameter with every keys it is handed. */
const clockCases: Arr.NonEmptyReadonlyArray<ClockCase> = [
	{ param: "bigint", keys: "no key" },
	{ param: "bigint", keys: "a key" },
	{ param: "natural", keys: "no key" },
	{ param: "natural", keys: "a key" },
	{ param: "a consumer's domain", keys: "its key" },
	{ param: "a consumer's domain", keys: "no key" },
	{ param: "a consumer's domain", keys: "another domain's key" },
	{ param: "a consumer's domain", keys: "its key and another's" },
	{ param: "a domain over another", keys: "its chain's keys" },
	{ param: "a domain over another", keys: "its own key alone" },
	{ param: "a domain over another", keys: "its base's key alone" }
]

/**
 * The cells of domainMintBox, minted as a dictionary in its door: every position at every target under every key,
 * every clock, every result shape of every type under every mints, and a domain over another under each key.
 */
export const domainMintBoxItems: Arr.NonEmptyReadonlyArray<MintCell> = [
	...Arr.flatMap(["a cast", "a drawn field", "an accumulated field"] as const, (position) =>
		Arr.flatMap(targetsOf(position), (target) =>
			Arr.map(keysOf(target), (key): MintCell => ({ kind: "mint", position, target, key }))
		)
	),
	...Arr.map(clockCases, (clock): MintCell => ({ kind: "clock", clock })),
	...Arr.flatMap(["a value", "rows", "one row", "a variant"] as const, (shape) =>
		Arr.flatMap(["its base", "a consumer's domain", "a domain over another"] as const, (type) =>
			Arr.map(mintsOf(type), (mints): MintCell => ({ kind: "result", shape, type, mints }))
		)
	),
	{ kind: "apart", key: "a key of its own" },
	{ kind: "apart", key: "its base's key" }
]

/**
 * The mint box's declarations: two domains, one over the other, each with its key and mint, a roster, a variant whose
 * arm holds the first, and T.
 */
const mintHeader: ReadonlyArray<string> = [
	'export const centsKey = Symbol("Cents")',
	'export const Cents = domain(centsKey, "Cents", int8, (x) => Logic.ge(x, 0n))',
	"export const toCents = mintOf(centsKey)",
	'export const outerKey = Symbol("Outer")',
	'export const Outer = domain(outerKey, "Outer", Cents)',
	"export const toOuter = mintOf(outerKey)",
	'export const Arm = closed.unordered("Arm", ["a", "b"])',
	'export const Priced = variant("Priced", Arm, { a: { x: Cents }, b: {} })',
	'export const T = relation("T", { id: int4, n: int8 }, ["id"])',
	'export const S = schema("S", [T], [])',
	""
]

/** Each target as the program spells it, and its value at 0, an accumulated field's start. */
const targetText: { readonly [T in MintTarget]: readonly [string, string] } = {
	"a consumer's domain": ["Cents", "toCents(0n)"],
	"a domain over another": ["Outer", "toOuter(toCents(0n))"],
	"a variant holding one": ["Priced", '{ tag: "b" }'],
	natural: ["natural", "0n"],
	bigint: ["int8", "0n"]
}

/** What follows a mint's own arguments, as the program spells it. */
const keyText = (target: MintTarget, key: MintKeyKind): string => {
	switch (key) {
		case "no key":
			return ""
		case "its keys":
			return target === "a domain over another" ? ", outerKey, centsKey" : ", centsKey"
		case "another domain's key":
			return target === "a consumer's domain" || target === "a variant holding one"
				? ", outerKey"
				: ", centsKey"
		case "its own key alone":
			return ", outerKey"
		case "its base's key alone":
			return ", centsKey"
	}
}

/** Whether a mint is admitted: a consumer's domain under its keys, any other target under none. */
const minted = (target: MintTarget, key: MintKeyKind): boolean =>
	target === "natural" || target === "bigint" ? key === "no key" : key === "its keys"

/** A mint cell's statement, one line, so a directive above it covers its call. */
const mintStatement = (cell: Extract<MintCell, { readonly kind: "mint" }>, at: number): string => {
	const [target, start] = targetText[cell.target]
	const key = keyText(cell.target, cell.key)
	switch (cell.position) {
		case "a cast":
			return `export const q${at} = query(S).rule((r) => { const { id, n } = v(T, "t"); return r.match(T, { id, n }).find({ id, x: Type.cast(n, ${target}${key}) }) })`
		case "a drawn field":
			return `export const R${at} = relation("R${at}", { id: int4, n: drawn(${target}${key}) }, ["id"])`
		case "an accumulated field":
			return `export const R${at} = relation("R${at}", { id: int4, total: accumulated(${target}, ${start}${key}) }, ["id"])`
	}
}

/** Each clock parameter's type as the program spells it. */
const paramText = {
	bigint: "int8",
	natural: "natural",
	"a consumer's domain": "Cents",
	"a domain over another": "Outer"
} as const

/** A clocked member's binding of its parameter, as the program spells it: its unit, beside the keys its entry lists. */
const clockEntryText = (clock: ClockCase): string => {
	switch (clock.keys) {
		case "no key":
			return '"millis"'
		case "a key":
		case "its key":
		case "its base's key alone":
			return '{ unit: "millis", keys: [centsKey] }'
		case "another domain's key":
		case "its own key alone":
			return '{ unit: "millis", keys: [outerKey] }'
		case "its chain's keys":
		case "its key and another's":
			return '{ unit: "millis", keys: [outerKey, centsKey] }'
	}
}

/**
 * Whether a clock's binding is admitted: a unit alone for natural and bigint, and for a domain a unit beside every key
 * of its chain, each and no other.
 */
const clockAdmitted = (clock: ClockCase): boolean => {
	switch (clock.param) {
		case "bigint":
		case "natural":
			return clock.keys === "no key"
		case "a consumer's domain":
			return clock.keys === "its key"
		case "a domain over another":
			return clock.keys === "its chain's keys"
	}
}

/** The refusal of a clock's binding its parameter's type does not take. */
const clockRefusal =
	"clocked binds only parameters of the program whose values are bigints: int8 or natural to its unit, one consumer's domain over either to { unit, keys }, every key of its chain"

/** Each result shape over a type as the program spells it, a variant's declared on a line before the function. */
const resultText = (shape: ResultShape, type: string, at: number): string => {
	switch (shape) {
		case "a value":
			return type
		case "rows":
			return `rows({ x: ${type} })`
		case "one row":
			return `row(rows({ x: ${type} }))`
		case "a variant":
			return `V${at}`
	}
}

/** Each result type as the program spells it. */
const resultTypeText = {
	"its base": "int8",
	"a consumer's domain": "Cents",
	"a domain over another": "Outer"
} as const

/** The mints a declared function is handed after its definition, as the program spells them. */
const mintsText = (type: ResultType, mints: MintsKind): string => {
	switch (mints) {
		case "no mints":
			return ""
		case "its keys":
			return type === "a domain over another"
				? ", { Cents: centsKey, Outer: outerKey }"
				: ", { Cents: centsKey }"
		case "another domain's key":
			return type === "its base" ? ", { Cents: centsKey }" : ", { Cents: outerKey }"
		case "its own key alone":
			return ", { Outer: outerKey }"
	}
}

/** The refusal of a domain over another under its base's key. */
const apartRefusal = "a domain over another is under a key of its own, apart from its base's"

/** A directive refusing the next line, where the rule refuses it. */
const refusedUnless = (admitted: boolean): ReadonlyArray<string> =>
	admitted
		? []
		: [
				"// @ts-expect-error -- refused: a domain's values are made under its keys alone, any other type's under none"
			]

/** A mint box cell's lines: its statement, refused where the rule refuses it. */
const mintLines = (cell: MintCell, at: number): ReadonlyArray<string> => {
	switch (cell.kind) {
		case "mint":
			return [
				`// ${cell.position} into ${cell.target} under ${cell.key}`,
				...refusedUnless(minted(cell.target, cell.key)),
				mintStatement(cell, at),
				""
			]
		case "clock":
			return [
				`// a clock of ${cell.clock.param} under ${cell.clock.keys}`,
				`export const q${at} = query(S).rule((r) => r.find({ now: param("now", ${paramText[cell.clock.param]}) }))`,
				...(clockAdmitted(cell.clock) ? [] : [`// @ts-expect-error -- refusal: ${clockRefusal}`]),
				`export const m${at} = clocked(q${at}, { now: ${clockEntryText(cell.clock)} })`,
				""
			]
		case "result": {
			const type = resultTypeText[cell.type]
			return [
				`// a declared function's result of ${cell.type} as ${cell.shape} under ${cell.mints}`,
				...(cell.shape === "a variant"
					? [`export const V${at} = variant("V${at}", Arm, { a: { x: ${type} }, b: {} })`]
					: []),
				...refusedUnless(
					cell.type === "its base" ? cell.mints === "no mints" : cell.mints === "its keys"
				),
				`export const f${at} = fn("f${at}", { calls: [], args: {}, returns: ${resultText(cell.shape, type, at)}, volatility: "immutable", nullInput: "called", language: "sql", body: fn.body\`SELECT NULL\` }${mintsText(cell.type, cell.mints)})`,
				""
			]
		}
		case "apart":
			return [
				`// a domain over another under ${cell.key}`,
				...(cell.key === "a key of its own" ? [`export const k${at} = Symbol("K${at}")`] : []),
				...(cell.key === "its base's key"
					? [`// @ts-expect-error -- refusal: ${apartRefusal}`]
					: []),
				`export const C${at} = domain(${cell.key === "a key of its own" ? `k${at}` : "centsKey"}, "C${at}", Cents)`,
				""
			]
	}
}

/** The program over a batch of the mint box's cells, its imports read through its prelude as `entry` reaches it. */
export const domainMintProgram = (
	cells: Arr.NonEmptyReadonlyArray<MintCell>,
	entry: Entry
): Program => [
	preludeModule(
		"index.ts",
		"// Generated by test/types/api/domain-host.ts: a consumer's domain's values are made under its keys alone.",
		preludeFrom(prelude, entry),
		[
			{ owner: batchOwned, lines: mintHeader },
			...Arr.map(cells, (cell, at) => ({ owner: caseOwned(at), lines: mintLines(cell, at) }))
		]
	)
]
