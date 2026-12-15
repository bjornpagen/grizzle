/**
 * The shop consumer's phases (test/e2e/consumer/v1, then v2 over the populated installation): one keyed relation, one
 * read, one write, one principal and its login, the intentional compile refusal, then version 2's new relation, its
 * inclusion, read and write, every stored row kept.
 */

import type { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import type { Json } from "@bjornpagen/grizzle-text/json"
import { Array as Arr, Effect, String as Str } from "effect"
import {
	answerOf,
	arrayOf,
	at,
	consumerCommand,
	type Consumer,
	consumerOf,
	copyInto,
	fail,
	freshDatabase,
	generate,
	generatedPair,
	grizzle,
	installConsumer,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
	member,
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
	member,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	member,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	member,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	migrate,
	migrationWritten,
	oneLine,
	type Phase,
	refusedWrite,
	rowsOf,
	type Run,
	type Services,
	stringMember,
	succeed,
	tableOf,
	templateOf,
	typecheck
} from "#test/e2e/harness.ts"

/** A product as the consumer's read answers it. */
interface Product {
	readonly sku: string
	readonly name: string
}

/** A review as the consumer's reviewsOf answers it. */
interface Review {
	readonly author: string
	readonly body: string
}

const productOf = (value: Json): Product | undefined => {
	const sku = stringMember(value, "sku")
	const name = stringMember(value, "name")
	return sku === undefined || name === undefined ? undefined : { sku, name }
}

const reviewOf = (value: Json): Review | undefined => {
	const author = stringMember(value, "author")
	const body = stringMember(value, "body")
	return author === undefined || body === undefined ? undefined : { author, body }
}

/** Rows by their text, so two reads compare as sets and their order as a claim of its own. */
const rowText = (row: { readonly sku: string; readonly name: string }): string =>
	`${row.sku}\u0000${row.name}`

/** Whether `rows` are strictly ascending by their key's bytes (C.UTF-8): the canonical result order. */
const ascending = (keys: ReadonlyArray<string>): boolean =>
	Arr.every(
		Arr.zip(keys, Arr.drop(keys, 1)),
		([a, b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)) < 0
	)

/** Reads every product through the consumer, holding the canonical order. */
const readProducts = (
	run: Run,
	phase: string,
	shop: Consumer
): Effect.Effect<ReadonlyArray<Product>, DevtoolFailure, Services> =>
	Effect.gen(function* () {
		const ran = yield* consumerCommand(run, phase, shop, ["read"])
		const answer = yield* answerOf(ran, "read")
		const products = yield* arrayOf(answer, "products' rows", productOf)
		if (!ascending(Arr.map(products, (p) => p.sku))) {
			return yield* fail(
				`products answered out of its result key's order (sku ascending): ${Arr.join(
					Arr.map(products, (p) => p.sku),
					", "
				)}`
			)
		}
		return products
	})

/** The products each version writes: the first before the read that must change, the rest to populate. */
const first: Product = { sku: "sku-001", name: "Lamp" }
const more = [
	{ sku: "sku-002", name: "Desk" },
	{ sku: "sku-003", name: "Chair" }
] as const
const firstReview = { sku: "sku-002", author: "ada", body: "sturdy" } as const

/** The shop consumer's phases, with the state they hand each other. */
export const shopPhases = (run: Run): ReadonlyArray<Phase> => {
	const shop = consumerOf(run, "shop")
	const state: {
		migrationsV1: ReadonlyArray<readonly [string, string]>
		populated: string
		productsBefore: ReadonlyArray<Product>
	} = { migrationsV1: [], populated: "", productsBefore: [] }
	return [
		{
			name: "install",
			setup: true,
			needs: ["pack"],
			body: installConsumer(run, "install", shop, [templateOf(run, "v1")])
		},
		{
			name: "cli",
			setup: false,
			needs: ["install"],
			body: Effect.gen(function* () {
				const ran = yield* succeed(run, "cli", at(shop), `${shop.dir}/node_modules/.bin/grizzle`, [
					"--help"
				])
				return Str.includes("grizzle generate")(ran.stdout)
					? "grizzle --help answers its usage"
					: yield* fail(`grizzle --help printed no usage: ${oneLine(ran.stdout)}`)
			})
		},
		{
			name: "compile-refusal",
			setup: false,
			needs: ["cli"],
			body: Effect.gen(function* () {
				const ran = yield* grizzle(run, "compile-refusal", shop, ["generate", "refused.config.ts"])
				if (ran.exit !== 1) {
					return yield* fail(
						`grizzle generate refused.config.ts ended with status ${ran.exit}, not 1 (refused): ${oneLine(ran.stderr)}`
					)
				}
				return Str.includes("wide.schema.ts:7")(ran.stderr)
					? `refused at wide.schema.ts:7: ${oneLine(ran.stderr)}`
					: yield* fail(
							`refused, but not at Note's line (wide.schema.ts:7): ${oneLine(ran.stderr)}`
						)
			})
		},
		{
			name: "generate",
			setup: false,
			needs: ["cli"],
			body: Effect.gen(function* () {
				state.migrationsV1 = []
				return yield* generate(run, "generate", shop)
			})
		},
		{
			name: "generated-pair",
			setup: false,
			needs: ["generate"],
			body: generatedPair(run, "generated-pair", shop, "shop", [
				"products",
				"addProducts",
				"clerk",
				"till"
			])
		},
		{
			name: "check",
			setup: false,
			needs: ["generated-pair"],
			body: Effect.as(
				succeed(run, "check", at(shop), `${shop.dir}/node_modules/.bin/grizzle`, [
					"check",
					"grizzle.config.ts"
				]),
				"grizzle check finds every generated file current"
			)
		},
		{
			name: "migration-written",
			setup: false,
			needs: ["generate"],
			body: Effect.gen(function* () {
				const written = yield* migrationWritten(run, "migration-written", shop, "init", [])
				state.migrationsV1 = written.files
				return written.detail
			})
		},
		{
			name: "database",
			setup: true,
			needs: [],
			body: freshDatabase(run, "database", shop)
		},
		{
			name: "migrate",
			setup: false,
			needs: ["migration-written", "database"],
			body: migrate(run, "migrate", shop)
		},
		{
			name: "installed",
			setup: false,
			needs: ["migrate"],
			body: Effect.map(
				tableOf(run, "installed", shop, "Product"),
				(t) => `Product installed as ${t}`
			)
		},
		{
			name: "typecheck",
			setup: false,
			needs: ["generated-pair"],
			body: typecheck(run, "typecheck", shop)
		},
		{
			name: "read",
			setup: false,
			needs: ["typecheck", "installed"],
			body: Effect.gen(function* () {
				const rows = yield* readProducts(run, "read", shop)
				state.productsBefore = rows
				return Arr.isReadonlyArrayNonEmpty(rows)
					? yield* fail(`a fresh installation answered ${rows.length} products, not none`)
					: "products answers no rows on the fresh installation"
			})
		},
		{
			name: "write",
			setup: false,
			needs: ["read"],
			body: Effect.map(
				consumerCommand(run, "write", shop, ["write", first.sku, first.name]),
				(ran) => `addProducts ${first.sku}: ${oneLine(ran.stdout)}`
			)
		},
		{
			name: "read-changed",
			setup: false,
			needs: ["write"],
			body: Effect.gen(function* () {
				const rows = yield* readProducts(run, "read-changed", shop)
				const got = Arr.map(rows, rowText)
				return got.length === 1 && got[0] === rowText(first)
					? `products answers the written row: ${first.sku} ${first.name}`
					: yield* fail(
							`products answered ${Arr.join(got, "; ")}, not exactly ${first.sku} ${first.name}`
						)
			})
		},
		{
			name: "write-refused",
			setup: false,
			needs: ["read-changed"],
			body: refusedWrite(run, "write-refused", shop, "refuse", [first.sku], "Product.key")
		},
		{
			name: "populate",
			setup: false,
			needs: ["write-refused"],
			body: Effect.gen(function* () {
				yield* Effect.forEach(more, (p) =>
					consumerCommand(run, "populate", shop, ["write", p.sku, p.name])
				)
				const table = yield* tableOf(run, "populate", shop, "Product")
				state.populated = yield* rowsOf(run, "populate", shop, table)
				state.productsBefore = yield* readProducts(run, "populate", shop)
				const lines = Arr.filter(Str.split("\n")(state.populated), (l) => l !== "")
				return lines.length === 1 + more.length
					? `${lines.length} products stored before version 2`
					: yield* fail(
							`${lines.length} rows stored, not ${1 + more.length}: ${oneLine(state.populated)}`
						)
			})
		},
		{
			name: "v2-generate",
			setup: false,
			needs: ["populate"],
			body: Effect.gen(function* () {
				yield* copyInto(templateOf(run, "v2"), shop.dir)
				yield* generate(run, "v2-generate", shop)
				return yield* generatedPair(run, "v2-generate", shop, "shop", [
					"products",
					"addProducts",
					"reviewsOf",
					"addReviews",
					"clerk",
					"till"
				])
			})
		},
		{
			name: "v2-migration-written",
			setup: false,
			needs: ["v2-generate"],
			body: Effect.map(
				migrationWritten(run, "v2-migration-written", shop, "reviews", state.migrationsV1),
				(written) => written.detail
			)
		},
		{
			name: "v2-migrate",
			setup: false,
			needs: ["v2-migration-written"],
			body: migrate(run, "v2-migrate", shop)
		},
		{
			name: "data-kept",
			setup: false,
			needs: ["v2-migrate"],
			body: Effect.gen(function* () {
				const table = yield* tableOf(run, "data-kept", shop, "Product")
				const after = yield* rowsOf(run, "data-kept", shop, table)
				yield* tableOf(run, "data-kept", shop, "Review")
				return after === state.populated
					? "every Product row is byte-identical after the version 2 migration; Review installed"
					: yield* fail(
							`Product's rows changed: before ${oneLine(state.populated)}; after ${oneLine(after)}`
						)
			})
		},
		{
			name: "v2-typecheck",
			setup: false,
			needs: ["v2-generate"],
			body: typecheck(run, "v2-typecheck", shop)
		},
		{
			name: "v2-read",
			setup: false,
			needs: ["v2-typecheck", "data-kept"],
			body: Effect.gen(function* () {
				const read = yield* readProducts(run, "v2-read", shop)
				const rows = Arr.map(read, rowText)
				const before = Arr.map(state.productsBefore, rowText)
				return Arr.join(rows, "\n") === Arr.join(before, "\n")
					? `products answers the same ${rows.length} rows through version 2's module`
					: yield* fail(
							`products answered ${Arr.join(rows, "; ")}; before the migration ${Arr.join(before, "; ")}`
						)
			})
		},
		{
			name: "v2-write",
			setup: false,
			needs: ["v2-read"],
			body: Effect.map(
				consumerCommand(run, "v2-write", shop, [
					"review",
					firstReview.sku,
					firstReview.author,
					firstReview.body
				]),
				(ran) => `addReviews ${firstReview.sku}/${firstReview.author}: ${oneLine(ran.stdout)}`
			)
		},
		{
			name: "v2-read-changed",
			setup: false,
			needs: ["v2-write"],
			body: Effect.gen(function* () {
				const ran = yield* consumerCommand(run, "v2-read-changed", shop, [
					"reviews",
					firstReview.sku
				])
				const answer = yield* answerOf(ran, "reviews")
				const reviews = yield* arrayOf(answer, "reviewsOf's rows", reviewOf)
				const got = Arr.map(reviews, (r) => `${r.author}: ${r.body}`)
				const want = `${firstReview.author}: ${firstReview.body}`
				return got.length === 1 && got[0] === want
					? `reviewsOf ${firstReview.sku} answers the written review`
					: yield* fail(
							`reviewsOf ${firstReview.sku} answered ${Arr.join(got, "; ")}, not exactly ${want}`
						)
			})
		},
		{
			name: "v2-write-refused",
			setup: false,
			needs: ["v2-read-changed"],
			body: refusedWrite(run, "v2-write-refused", shop, "orphan", ["sku-999"], "reviewedProduct")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		},
		{
			name: "v2-write-too-long",
			setup: false,
			needs: ["v2-write-refused"],
			body: Effect.gen(function* () {
				const ran = yield* consumerCommand(run, "v2-write-too-long", shop, [
					"long",
					firstReview.sku
				])
				const answer = yield* answerOf(ran, "long")
				const fault = stringMember(answer, "fault")
				return member(answer, "refused") === true &&
					fault !== undefined &&
					Str.startsWith("at most ")(fault)
					? `an author past its key's room is refused at admission (${fault}), never sent`
					: yield* fail(`a too-long author was not refused at admission: ${oneLine(ran.stdout)}`)
			})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}
	]
}
