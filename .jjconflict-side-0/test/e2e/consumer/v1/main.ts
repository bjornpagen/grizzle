/**
 * The end-to-end consumer's program, as an application would write it: the generated module's programs run through
 * grizzle's runtime on the database the environment names. One command per run, its outcome one JSON line on standard
 * output:
 *
 *   node main.ts read                 every product
 *   node main.ts write <sku> <name>   adds one product
 *   node main.ts refuse <sku>         adds a product whose sku is taken, which Product's key refuses
 */

import { Deadline, NodeDb, principal, type QueryDb, read, write } from "@bjornpagen/grizzle/run"
import { Duration, Effect } from "effect"
import { addProducts, clerk, products, till } from "./shop.schema.g.js"

const env = (name: string): string => {
	const value = process.env[name]
	if (value === undefined || value === "") {
		throw new Error(`the environment names no ${name}`)
	}
	return value
}

const db = NodeDb.layer({
	login: till,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
	connection: {
		host: env("PGHOST"),
		port: Number(env("PGPORT")),
		database: env("PGDATABASE"),
		user: env("PGUSER")
	},
=======
	reach: { tag: "Socket", directory: env("PGHOST"), port: Number(env("PGPORT")), database: env("PGDATABASE") },
	credential: { tag: "Peer" },
	host: { tag: "LongLived" },
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	reach: {
		tag: "Socket",
		directory: env("PGHOST"),
		port: Number(env("PGPORT")),
		database: env("PGDATABASE")
	},
	credential: { tag: "Peer" },
	host: { tag: "LongLived" },
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
	default:
		throw new Error(`no command ${String(command)}: read, write or refuse`)
}
