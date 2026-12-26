/**
 * The door's installation (door.install.sql) as a template database, and a superuser's client on a clone of it: what
 * the edge's PostgreSQL tests (packages/edge/test/pg) mount their modules over and read PostgreSQL's own facts with.
 */

import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type PgMember, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { Effect, FileSystem } from "effect"
import * as Pg from "pg"

/**
 * The CPU one build of the door's installation may take: a few dozen statements.
 *
 * @limitKind provisional
 * @owner the edge's PostgreSQL tests (packages/edge/test/pg)
 * @unit milliseconds of CPU
 * @scope one template build of door.install.sql on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const installFile = new URL("door.install.sql", import.meta.url).pathname

export const installed = Template.database({
	declaredIn: import.meta,
	name: "edge-door",
	content: "packages/edge/test/pg/door.install.sql",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const sql = yield* Effect.orDie(fs.readFileString(installFile))
			yield* Effect.acquireUseRelease(
				Effect.promise(() => superuserClient(target.member, target.name)),
				(client) => Effect.promise(() => client.query(sql)),
				(client) => Effect.promise(() => client.end())
			)
		})
})

export const superuserClient = (member: PgMember, database: string): Promise<Pg.Client> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database
	})
	return client.connect().then(() => client)
}
