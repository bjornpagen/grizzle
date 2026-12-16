/**
 * pgvector `vector(dimensions)` wire lowering (`Lower.Program` + `Emit.{Contract,Runtime,Codecs,Dts,Http,Js}` +
 * `Sql.{Ast,Print}` + `Scalar.Sql` + `Lower.LoadLaws`) live on PostgreSQL 19 + pgvector 0.8.7 over
 * `compiler/test/lower/golden/vector`:
 * - `g.load` (`loadEmbeddings`, `vector(1536)`) streams binary COPY (`vector_recv`) for both `Float32Array` and
 *   `ReadonlyArray<number>` inputs;
 * - `g.call` (`addEmbeddings`, `addSmall`) binds ROW-ABI composite arrays holding `[x1,x2,...]` text literals;
 * - identical and conflicting replays exercise `OPERATOR(__grizzle__shared__extensions.<>)` in both `w__` and
 *   `LoadLaws` `a__` under `SET search_path = pg_catalog`;
 * - `g.query` (`getEmbedding`, `distanceEmbeddings`, `distanceSmall`, `echoSmall`) decodes `R.wire.vector` into
 *   exact IEEE-754 binary32 `ReadonlyArray<number>` values and computes pgvector `<=>` cosine distances;
 * - `NonZeroVectors` refuses all-zero vectors (`[0,0,0]`, 1536 zeros) and dimension mismatches with `InputRefused`
 *   before any I/O on reads, writes, loads, and HTTP JSON endpoints (`appEndpoints`).
 *
 * @unit the generated vector codecs (`vector.schema.g.ts`) against PostgreSQL 19 + pgvector 0.8.7
 * @scope one database of the test cluster, the vector golden's `app` login
 */
import { Deadline, load, NodeDb, principal, read, write } from "@bjornpagen/grizzle-run"
import { readJson } from "@bjornpagen/grizzle-text/json"
import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Duration,
	Effect,
	FileSystem,
	Layer,
	Number as Num,
	Redacted,
	String as Str
} from "effect"
import * as Pg from "pg"
import {
	addEmbeddings,
	addSmall,
	app,
	appEndpoints,
	distanceEmbeddings,
	distanceSmall,
	echoSmall,
	getEmbedding,
	loadEmbeddings,
	loadSmall
} from "#lower-golden/vector/vector.schema.g.ts"
import { memberCa, reachOf } from "#test/pg/run/reach.fixtures.ts"

/**
 * The CPU a worker may spend building the template: pgvector extension + vector golden installed.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of the vector golden
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 30_000

const ddlFile = new URL(
	"../../../compiler/test/lower/golden/vector/vector.ddl.sql",
	import.meta.url
).pathname

/** The golden's DDL after installing pgvector in `__grizzle__shared__extensions`, each role created once per cluster. */
const installSql = (ddl: string): string => {
	const roles = Arr.join(
		Arr.map(Str.split(ddl, "\n"), (line) =>
			Str.startsWith("CREATE ROLE ")(line)
				? `DO $$ BEGIN ${line} EXCEPTION WHEN duplicate_object THEN NULL; END $$;`
				: line
		),
		"\n"
	)
	const contract = `decode('${app.contractId}', 'hex')`
	return `CREATE SCHEMA IF NOT EXISTS __grizzle__shared__extensions;
GRANT USAGE ON SCHEMA __grizzle__shared__extensions TO PUBLIC;
CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA __grizzle__shared__extensions;
CREATE EXTENSION IF NOT EXISTS vector SCHEMA __grizzle__shared__extensions;
ALTER EXTENSION vector SET SCHEMA __grizzle__shared__extensions;
${roles}
INSERT INTO "__grizzle__Vecs".installation VALUES (true, 'ready', 'Off');
INSERT INTO "__grizzle__Vecs".contract VALUES (${contract});
INSERT INTO "__grizzle__Vecs".accepted_contract VALUES (${contract});
INSERT INTO "__grizzle__Vecs".contract_member VALUES (${contract}, '${app.name}', ${contract});
INSERT INTO "__grizzle__Vecs".cache_probe VALUES (true, 0);
ALTER ROLE "${app.name}" PASSWORD 'vecs';
`
}

const installed = Template.database({
	declaredIn: import.meta,
	name: "vector-wire-lowering",
	content: "compiler/test/lower/golden/vector/vector.ddl.sql with pgvector 0.8.7 installed",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const ddl = yield* Effect.orDie(fs.readFileString(ddlFile))
			const client = new Pg.Client({
				host: target.member.socket,
				port: target.member.port,
				user: bootstrapSuperuser(),
				database: target.name
			})
			yield* Effect.acquireUseRelease(
				Effect.promise(() => client.connect()),
				() => Effect.promise(() => client.query(installSql(ddl))),
				() => Effect.promise(() => client.end())
			)
		})
})

const within = Deadline.within(Duration.seconds(20))

/** Builds a 1536-dimensional basis vector as a `Float32Array`. */
const vec1536 = (hotIndex: number, scale: number): Float32Array => {
	const arr = new Float32Array(1536)
	arr[hotIndex] = scale
	return arr
}

export const pgvectorRoundTripsAcrossLoadWriteReadAndHttpOnPg19 = property.exhaust(
	finite(() => "pgvector 3d and 1536d round-trip" as const),
	{
		needs: { db: Database.fresh(installed) },
		situations: [],
		check:
			({ db }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const clone = yield* db
						const adminClient = new Pg.Client({
							host: clone.member.socket,
							port: clone.member.port,
							user: bootstrapSuperuser(),
							database: clone.name
						})
						const extPrivs = yield* Effect.acquireUseRelease(
							Effect.promise(() => adminClient.connect()),
							() =>
								Effect.promise(() =>
									adminClient.query<{
										readonly role: string
										readonly usage: boolean
										readonly create: boolean
									}>(
										`SELECT r AS role,
										        pg_catalog.has_schema_privilege(r, '__grizzle__shared__extensions', 'USAGE') AS usage,
										        pg_catalog.has_schema_privilege(r, '__grizzle__shared__extensions', 'CREATE') AS create
										   FROM unnest(ARRAY['l__Vecs__app', 'r__Vecs__reader', 'w__Vecs__reader']) AS r`
									)
								),
							() => Effect.promise(() => adminClient.end())
						)
						assert.deepEqual(
							extPrivs.rows,
							[
								{ role: "l__Vecs__app", usage: true, create: false },
								{ role: "r__Vecs__reader", usage: true, create: false },
								{ role: "w__Vecs__reader", usage: true, create: false }
							],
							"InstallExtensions grants USAGE (never CREATE) on __grizzle__shared__extensions to non-superuser roles"
						)
						const services = yield* Layer.build(
							NodeDb.layer({
								login: app,
								reach: reachOf(clone.member, clone.name, { tag: "Direct" }, memberCa),
								credential: {
									tag: "Password",
									secret: () => Effect.succeed(Redacted.make("vecs"))
								},
								host: { tag: "LongLived" },
								deploymentId: "d_vector_wire"
							})
						)
						const who = principal(app.roles.reader, {})
						const scenario = Effect.gen(function* () {
							const e0 = vec1536(0, 1)
							const e1 = Array.from(vec1536(1, 1))
							const loaded1536 = yield* load(
								loadEmbeddings,
								{},
								[{ rows: [{ id: "e0", embedding: e0 }] }, { rows: [{ id: "e1", embedding: e1 }] }],
								who
							).pipe(within)
							assert.equal(loaded1536.tag, "committed", "loadEmbeddings commits")
							assert.deepEqual(
								Arr.map(loaded1536.documents, (d) => d.tag),
								["Applied", "Applied"],
								"both 1536-dim documents applied via binary COPY"
							)

							const e2 = vec1536(0, -1)
							yield* write(addEmbeddings, { rows: [{ id: "e2", embedding: e2 }] }, who).pipe(within)
							yield* write(addEmbeddings, { rows: [{ id: "e2", embedding: e2 }] }, who).pipe(within)
							const conflictWrite = yield* Effect.flip(
								write(addEmbeddings, { rows: [{ id: "e2", embedding: e0 }] }, who).pipe(within)
							)
							assert.equal(
								conflictWrite._tag,
								"Refused",
								"conflicting 1536-dim vector replay is Refused (23505)"
							)

							const replayLoad = yield* load(
								loadEmbeddings,
								{},
								[{ rows: [{ id: "e0", embedding: e0 }] }, { rows: [{ id: "e1", embedding: e0 }] }],
								who
							).pipe(within)
							assert.equal(
								replayLoad.tag,
								"committed",
								"mixed identical + conflicting load settles"
							)
							assert.deepEqual(
								Arr.map(replayLoad.documents, (d) => d.tag),
								["Applied", "Refused"],
								"identical vector doc applied, conflicting vector doc refused"
							)

							const got = yield* read(getEmbedding, { id: "e0" }, who).pipe(within)
							assert.equal(got.length, 1, "getEmbedding finds e0")
							const [gotFirst] = got
							assert.ok(gotFirst !== undefined, "getEmbedding row present")
							assert.deepEqual(gotFirst.embedding, Array.from(e0), "1536-dim round-trip exact")

							const dists = yield* read(distanceEmbeddings, { query: e0 }, who).pipe(within)
							assert.deepEqual(
								Arr.map(dists, (r) => [r.id, Num.round(r.distance, 6)]),
								[
									["e0", 0],
									["e1", 1],
									["e2", 2]
								],
								"1536-dim cosine distances ordered identically (0, 1, 2)"
							)

							const loadedSmall = yield* load(
								loadSmall,
								{},
								[{ rows: [{ id: "s1", embedding: new Float32Array([1, -0, 0]) }] }],
								who
							).pipe(within)
							assert.equal(loadedSmall.tag, "committed", "loadSmall commits")
							yield* write(addSmall, { rows: [{ id: "s2", embedding: [0, 1, 0] }] }, who).pipe(
								within
							)

							const smallDists = yield* read(distanceSmall, { query: [1, 0, 0] }, who).pipe(within)
							assert.deepEqual(
								Arr.map(smallDists, (r) => [r.id, r.embedding, r.distance]),
								[
									["s1", [1, 0, 0], 0],
									["s2", [0, 1, 0], 1]
								],
								"3-dim cosine distances and canonical -0 -> 0 round-trip"
							)

							const echoed = yield* read(
								echoSmall,
								{ id: "s1", probe: new Float32Array([0.5, -0.25, 1]) },
								who
							).pipe(within)
							assert.deepEqual(
								echoed,
								[{ id: "s1", embedding: [1, 0, 0], probe: [0.5, -0.25, 1] }],
								"echoSmall passes and decodes 3-dim vector"
							)

							const zeroRead = yield* Effect.flip(
								read(distanceEmbeddings, { query: new Float32Array(1536) }, who).pipe(within)
							)
							assert.equal(zeroRead._tag, "InputRefused", "all-zero 1536-dim query refused")

							const zeroWrite = yield* Effect.flip(
								write(addSmall, { rows: [{ id: "z", embedding: [0, -0, 0] }] }, who).pipe(within)
							)
							assert.equal(zeroWrite._tag, "InputRefused", "all-zero write refused")

							const zeroLoad = yield* Effect.flip(
								load(loadSmall, {}, [{ rows: [{ id: "z", embedding: [0, 0, 0] }] }], who).pipe(
									within
								)
							)
							assert.equal(zeroLoad._tag, "InputRefused", "all-zero load refused")

							const wrongDims = yield* Effect.flip(
								read(distanceSmall, { query: [1, 2] }, who).pipe(within)
							)
							assert.equal(wrongDims._tag, "InputRefused", "dimension mismatch refused")

							const [route] = appEndpoints.http
							assert.ok(route !== undefined, "distance-small route present")
							const auth = route.authorize({
								tag: "JsonObject",
								members: new Map([
									["token", { tag: "JsonObject", members: new Map() }],
									["attested", { tag: "JsonObject", members: new Map() }]
								])
							})
							assert.equal(auth.tag, "Encoded", "reader authorized")
							if (auth.tag !== "Encoded") {
								return
							}
							const badZeroJson = readJson('{"query":[0,0,0]}')
							assert.equal(badZeroJson.tag, "Read", "valid zero json parsed")
							if (badZeroJson.tag === "Read") {
								const decodedBad = auth.value.input(badZeroJson.value)
								assert.equal(
									decodedBad.tag,
									"InputRefused",
									"HTTP endpoint refuses all-zero vector JSON"
								)
							}
							const goodJson = readJson('{"query":[1,0,0]}')
							assert.equal(goodJson.tag, "Read", "valid vector json parsed")
							if (goodJson.tag === "Read") {
								const decodedGood = auth.value.input(goodJson.value)
								assert.equal(
									decodedGood.tag,
									"Encoded",
									"HTTP endpoint accepts non-zero vector JSON"
								)
							}

							assert.ok(app.verifier.cases.length > 0, "verifier cases emitted")
							for (const vc of app.verifier.cases) {
								assert.ok(
									!Str.includes("E'[0,0")(vc.explain.Off) && !Str.includes("E'[0,0")(vc.explain.On),
									"verifier dummy vector is non-zero"
								)
							}
						})
						yield* Effect.provide(scenario, services)
					})
				),
		oracle: {
			kind: "specification",
			name: "Lower.Program + Emit.{Contract,Runtime,Codecs,Dts,Http,Js} + Sql.{Ast,Print} + Scalar.Sql + Lower.LoadLaws WVector lockstep with packages/run on PostgreSQL 19 + pgvector 0.8.7"
		},
		box: "3d and 1536d pgvector load, write, replay, query, cosineDistance, NonZeroVectors and HTTP JSON codecs",
		kept: [],
		kills: [
			{
				file: "compiler/test/lower/golden/vector/vector.schema.g.ts",
				original: 'c.vectorNonZero(i.query, 1536, ["query"])',
				replacement: 'c.vector(i.query, 1536, ["query"])',
				why: "Replacing vectorNonZero with vector lets an all-zero 1536-dim query bypass input validation instead of failing InputRefused."
			},
			{
				file: "compiler/test/lower/golden/vector/vector.schema.g.ts",
				original:
					'R.kit.copy(documents, (i) => i.rows, ["rows"], 1073741823, (e, c, q) => [c.vectorNonZero(e.embedding, 1536, q.concat(["embedding"]))',
				replacement:
					'R.kit.copy(documents, (i) => i.rows, ["rows"], 1073741823, (e, c, q) => [c.vectorNonZero(e.embedding, 3, q.concat(["embedding"]))',
				why: "Checking the wrong dimension count refuses valid 1536-dim embeddings in loadEmbeddings."
			},
			{
				file: "compiler/test/lower/golden/vector/vector.schema.g.ts",
				original:
					"EXPLAIN (COSTS OFF, FORMAT JSON) EXECUTE v__qt63hgku5xvfnzlffgpcvwvlxmengszudnqeilogwi7gndwbl62q(E'[1,0,0]'::__grizzle__shared__extensions.vector(3))",
				replacement:
					"EXPLAIN (COSTS OFF, FORMAT JSON) EXECUTE v__qt63hgku5xvfnzlffgpcvwvlxmengszudnqeilogwi7gndwbl62q(E'[0,0,0]'::__grizzle__shared__extensions.vector(3))",
				why: "Regressing the verifier dummy vector literal to [0,0,0] violates NonZeroVectors."
			}
		]
	}
)
