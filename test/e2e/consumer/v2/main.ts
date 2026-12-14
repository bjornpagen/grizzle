/**
 * The end-to-end consumer's program over schema version 2, as an application would write it: the generated module's programs run through
 * grizzle's runtime on the database the environment names. One command per run, its outcome one JSON line on standard
 * output:
 *
 *   node main.ts read                 every product
 *   node main.ts write <sku> <name>   adds one product
 *   node main.ts refuse <sku>         adds a product whose sku is taken, which Product's key refuses
 *   node main.ts review <sku> <author> <body>   adds one review
 *   node main.ts reviews <sku>        the reviews of one product
 *   node main.ts orphan <sku>         adds a review of no product, which reviewedProduct refuses
 */

import { Deadline, NodeDb, PoolShare, principal, type QueryDb, read, write } from "@bjornpagen/grizzle/run"
import { Duration, Effect, Result } from "effect"
import { addProducts, addReviews, clerk, products, reviewsOf, till } from "./shop.schema.g.js"

const env = (name: string): string => {
	const value = process.env[name]
	if (value === undefined || value === "") {
		throw new Error(`the environment names no ${name}`)
	}
	return value
}

const db = NodeDb.layer({
	login: till,
	reach: { tag: "Socket", directory: env("PGHOST"), port: Number(env("PGPORT")), database: env("PGDATABASE") },
	credential: { tag: "Peer" },
	pool: Result.getOrThrow(PoolShare.of(till, 1)),
	deploymentId: "e2e"
})

const who = principal(clerk, {})

const run = <A, E>(effect: Effect.Effect<A, E, QueryDb | Deadline>): Promise<A> =>
	Effect.runPromise(effect.pipe(Deadline.within(Duration.seconds(30)), Effect.provide(db)))

const print = (outcome: unknown): void => {
	process.stdout.write(
		`${JSON.stringify(outcome, (_, v) => (typeof v === "bigint" ? v.toString() : v))}\n`
	)
}

const [command, ...args] = process.argv.slice(2)
switch (command) {
	case "read": {
		print({ command, value: await run(read(products, {}, who)) })
		break
	}
	case "write": {
		const [sku = "", name = ""] = args
		print({ command, value: await run(write(addProducts, { products: [{ sku, name }] }, who)) })
		break
	}
	case "refuse": {
		const [sku = ""] = args
		const outcome = await run(
			write(addProducts, { products: [{ sku, name: "a second product of this sku" }] }, who).pipe(
				Effect.as({ refused: false as const }),
				Effect.catchTag("Refused", (e) =>
					Effect.succeed({ refused: true as const, constraint: e.constraint })
				)
			)
		)
		print({ command, value: outcome })
		break
	}
	case "review": {
		const [sku = "", author = "", body = ""] = args
		print({
			command,
			value: await run(write(addReviews, { reviews: [{ sku, author, body }] }, who))
		})
		break
	}
	case "reviews": {
		const [sku = ""] = args
		print({ command, value: await run(read(reviewsOf, { sku }, who)) })
		break
	}
	case "orphan": {
		const [sku = ""] = args
		const outcome = await run(
			write(addReviews, { reviews: [{ sku, author: "nobody", body: "of no product" }] }, who).pipe(
				Effect.as({ refused: false as const }),
				Effect.catchTag("Refused", (e) =>
					Effect.succeed({ refused: true as const, constraint: e.constraint })
				)
			)
		)
		print({ command, value: outcome })
		break
	}
	default:
		throw new Error(`no command ${String(command)}: read, write, refuse, review, reviews or orphan`)
}
