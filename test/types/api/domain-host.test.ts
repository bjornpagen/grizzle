/**
 * A domain's values are its consumer's (test/types/api/domain-host.ts). Over every kind of base a domain is over,
 * its host type is the base's under its consumer's key; a fact's field and a program parameter's argument take that
 * type, the key's mint's, and refuse a plain base value and another domain's value over the same base; a read, the
 * relation's fact and a query's head, delivers it. Over every position a value stands at opposite a domain's term, a
 * typed constant and a conditional's other arm, where it becomes the domain's, take the key's mint's alone, and a
 * comparison and a match's binding take any value of the base. Over every position the database makes a value at, a
 * cast, a drawn field and an accumulated field, a consumer's domain takes its own key alone and every other target
 * none, and a clock bound to a domain's parameter and a declared function's result holding one are refused. Each is
 * a cell of its box; a batch's cells are one program, checked disarmed. Oracle: the rule of who makes a domain's
 * values, its key's holder by its mint.
 */
import { word } from "@bjornpagen/testing/dictionary"
import { finite } from "@bjornpagen/testing/gen"
import { boxAgreement } from "#test/support/types/batch/agreement.ts"
import {
	domainHostBox,
	domainKeyBox,
	domainMintBox,
	domainValueBox
} from "#test/types/api/domain-host.dictionary.ts"
import {
	domainHostProgram,
	domainKeyProgram,
	domainMintProgram,
	domainValueProgram
} from "#test/types/api/domain-host.ts"

/**
 * A write of a domain, a fact's field or a parameter's argument, takes its host type alone, its key's mint's, and a
 * read delivers it, over every kind of base.
 */
export const domainHost = boxAgreement(finite(word(domainHostBox)), {
	box: "every kind of base a domain is over: each pg type, numeric at scale 0 and at another, uuid, natural, date, a pattern of infinite language, of finite language and of a fixed prefix, a pattern held to its bytes, two patterns intersected, a closed id of an ordered roster, of an unordered one and of a subset, a range, a vector, another domain, and a domain that checks and proves",
	situations: [],
	notes: () => [],
	program: domainHostProgram,
	oracle: {
		kind: "specification",
		name: "a domain's values are its key's mint's: its host type is its base's under the key, which every write takes alone and every read delivers"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/fields/field.ts",
			original: '> extends Field<\n\tMarked<Infer<B>, K>,\n\tB["sql"],',
			replacement: '> extends Field<\n\tInfer<B>,\n\tB["sql"],',
			why: "A domain's host type is its base's, unmarked: a plain base value and another domain's value are written into its field and passed for its parameter, the directives are unused, and its host type is no longer the key's; the program fails at every cell."
		},
		{
			file: "packages/engine/src/types/fields/field.ts",
			original:
				"\tK extends symbol,\n\tProved extends ReadonlyArray<keyof Facts> = readonly []\n> extends Field<\n\tMarked<Infer<B>, K>,",
			replacement:
				"\tK extends symbol,\n\tProved extends ReadonlyArray<keyof Facts> = readonly []\n> extends Field<\n\tMarked<Infer<B>, symbol>,",
			why: "Every domain's host type is its base's under one key of every symbol, so two domains over one base share their values: the other domain's value is written and passed where this one's belongs, its directives are unused, and the program fails."
		}
	]
})

/**
 * A value that becomes a domain's, a typed constant or a conditional's other arm, is its key's mint's alone, and a
 * value only compared with a domain's term is any value of its base.
 */
export const domainValue = boxAgreement(finite(word(domainValueBox)), {
	box: "every position a value stands at opposite a domain's term, a typed constant, a conditional's other arm, a comparison and a match's binding, by every kind of value, a plain bigint, the key's mint of one and another domain's value",
	situations: [],
	notes: () => [],
	program: domainValueProgram,
	oracle: {
		kind: "specification",
		name: "a value that becomes a domain's is its key's mint's; a value only compared is the base's"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/fields/field.ts",
			original:
				"export type ValueLiteralOf<T> = [HostKeysOf<T>] extends [never]\n\t? LiteralOf<T>\n\t: Marked<LiteralOf<T>, Extract<HostKeysOf<T>, symbol>>",
			replacement: "export type ValueLiteralOf<T> = LiteralOf<T>",
			why: "A value that becomes a domain's is its base's literal, unmarked: a plain bigint and another domain's value become a typed constant and a conditional's arm of the domain, which no mint made, the directives are unused, and the program fails."
		},
		{
			file: "packages/engine/src/types/core/phantom.ts",
			original: "\tE extends HostMark<symbol> ? Unbranded<Unmarked<E>> : Unbranded<E>",
			replacement: "\tUnbranded<E>",
			why: "A domain's base keeps its host's marks, so a value only compared with a domain's term must be its key's mint's: a comparison and a match's binding of a plain bigint are refused where the rule admits them, and the program fails."
		}
	]
})

/**
 * A domain's key and a mint's are one unique symbol, its module's own, passed as a value: a value of type `symbol`, which
 * any symbol is, a registered one among them, and a value of a union of unique symbols, which would mint under another
 * module's key, are refused at both, and a domain over its key's type alone, which a
 * module holding no key names, is refused whatever the key.
 */
export const domainKey = boxAgreement(finite(word(domainKeyBox)), {
	box: "every kind of key, a unique symbol, a value of type symbol and a value of a union of unique symbols, at a domain's first argument, as its type alone at a domain, and at mintOf",
	situations: [],
	notes: () => [],
	program: domainKeyProgram,
	oracle: {
		kind: "specification",
		name: "a key is its module's own unique symbol, the capability a mint needs"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/fields/constructors.ts",
			original: "export type UniqueKey<K extends symbol> = symbol extends K",
			replacement: "export type UniqueKey<K extends symbol> = never extends K",
			why: "Every key is refused as no unique symbol, a module's own among them, so a domain and a mint over one are refused where the rule admits them; the program fails."
		},
		{
			file: "packages/engine/src/types/fields/constructors.ts",
			original:
				"\t\tUniqueKey<NoInfer<K>> &\n\t\tKeyApart<NoInfer<K>, B> &\n\t\tOneDomainName<NoInfer<Name>>,\n\tpredicate?",
			replacement: "\t\tKeyApart<NoInfer<K>, B> &\n\t\tOneDomainName<NoInfer<Name>>,\n\tpredicate?",
			why: "A domain takes a key of type symbol, which any symbol is, a registered one among them, so its directive is unused; the program fails."
		},
		{
			file: "packages/engine/src/types/fields/constructors.ts",
			original: "\t: [K] extends [UnionToIntersection<K>]\n\t\t? unknown",
			replacement: "\t: [K] extends [K]\n\t\t? unknown",
			why: "A key of a union of unique symbols is taken, so a module holding one of them mints values marked under the other, another module's brand; the directives at the union's domain and mint are unused, and the program fails."
		}
	]
})

/**
 * The database makes a consumer's domain's values under its keys alone: a cast, a drawn field and an accumulated field
 * into one take its keys, its own then its base's, never another's or one of them alone, an accumulated field into a
 * variant whose arm holds one the domain's key, and into any other type none; a
 * clock bound to a domain's parameter takes its key by the parameter's name, and a declared function whose result
 * holds a domain takes each domain's key by its name; a domain over another is under a key of its own.
 */
export const domainMint = boxAgreement(finite(word(domainMintBox)), {
	box: "every position the database makes a domain's values at: a cast, a drawn field and an accumulated field, into a consumer's domain, a domain over another, natural and bigint, and an accumulated field into a variant whose arm holds a consumer's domain, under its keys, none, another domain's, or one of a chain's alone; a clock of bigint, natural, a domain and a domain over another, under its key, none or another's; a declared function's result of its base, a domain and a domain over another, as a value, rows, one row and a variant's arm, under its keys, none, another's or one of a chain's alone; and a domain over another under a key of its own and under its base's",
	situations: [],
	notes: () => [],
	program: domainMintProgram,
	oracle: {
		kind: "specification",
		name: "a consumer's domain's values are made under its keys alone: on the host by its mints, in the database by a cast, a drawn field, an accumulated field, a clock and a declared function's result that take them"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/types/fields/field.ts",
			original: "\t\t\t: readonly []\n\t\t: MintKeys<F>",
			replacement: "\t\t\t: readonly []\n\t\t: ReadonlyArray<symbol>",
			why: "A mint into a consumer's domain takes any keys or none, so a cast, a drawn field and an accumulated field under no key, another domain's or one of a chain's alone are made, their directives unused; the program fails."
		},
		{
			file: "packages/engine/src/types/fields/field.ts",
			original: "\t\t: readonly [key: OwnKeyOf<F>, ...MintKeys<B>]",
			replacement: "\t\t: readonly [key: OwnKeyOf<F>]",
			why: "A mint into a domain over another takes its own key alone, so the holder of Outer's key makes values that are Cents's too: the cells under Outer's key alone are made and those under both keys refused; the program fails."
		},
		{
			file: "packages/engine/src/types/fields/field.ts",
			original:
				"\t: [HeldKeys<F>] extends [never]\n\t\t? readonly []\n\t\t: readonly [key: HeldKeys<F>, ...keys: ReadonlyArray<HeldKeys<F>>]",
			replacement: "\t: readonly []",
			why: "A mint into a variant whose arm holds a consumer's domain takes no key, so an accumulated field of it makes the domain's values with none: the cell under no key is admitted and the one under the domain's key refused; the program fails."
		},
		{
			file: "packages/engine/src/types/compute/compute.ts",
			original: "\t\tto: T & Field<H, F, D> & NotInstant<D>,\n\t\t...key: MintKey<T>",
			replacement: "\t\tto: T & Field<H, F, D> & NotInstant<D>,\n\t\t...key: ReadonlyArray<symbol>",
			why: "A cast takes any keys or none whatever its target, so a cast into a consumer's domain under no key or another's is made and a key handed a cast into natural or bigint is taken; the cast cells' directives are unused, and the program fails."
		},
		{
			file: "packages/engine/src/types/db/workload.ts",
			original:
				"\t: readonly [keys: { readonly [N in KeyedOf<X, B>]: HostKeysOf<LanguageOf<X, N>> }]",
			replacement: "\t: readonly []",
			why: "A clock bound to a consumer's domain's parameter takes no key, so the clock makes the domain's values with none: the cell under no key is admitted and the one under its key refused; the program fails."
		},
		{
			file: "packages/engine/src/types/db/workload.ts",
			original: "\t\t? [ManyKeys<HostKeysOf<L>>] extends [true]\n\t\t\t? never\n\t\t\t: N",
			replacement: "\t\t? N",
			why: "A clock binds a domain over another's parameter under one key, so it makes Cents's values under Outer's key: its directive is unused; the program fails."
		},
		{
			file: "packages/engine/src/types/schema/function.ts",
			original: "\t: readonly [mints: { readonly [P in OwnedIn<T> as P[0]]: P[1] }]",
			replacement: "\t: readonly []",
			why: "A declared function whose result holds a consumer's domain takes no mints, so its body makes the domain's values with no key: the result cells under no mints are admitted and those under the keys refused; the program fails."
		},
		{
			file: "packages/engine/src/types/schema/function.ts",
			original: "\tT extends Rows<infer Fields>\n\t\t? OwnedInFields<Fields>",
			replacement: "\tT extends Rows<infer Fields>\n\t\t? never",
			why: "A declared function's rows of a consumer's domain take no mints, the domain nested in a heading unseen, so its body makes the domain's values with no key: the rows and one-row cells' directives are unused; the program fails."
		},
		{
			file: "packages/engine/src/types/fields/constructors.ts",
			original:
				'export type KeyApart<K extends symbol, B> = [K] extends [HostKeysOf<Infer<B>>]\n\t? Refusal<"a domain over another is under a key of its own, apart from its base\'s">\n\t: unknown',
			replacement: "export type KeyApart<K extends symbol, B> = unknown",
			why: "A domain over another is declared under its base's key, so its values are its base's on the host and one key mints both: the cell under the base's key is admitted, its directive unused; the program fails."
		}
	]
})
