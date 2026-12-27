/**
 * pgvector `vector(dimensions)` wire lowering (`Lower.Program` + `Emit.{Contract,Runtime,Codecs,Dts,Http,Js}` +
 * `Sql.{Ast,Print}` + `Scalar.Sql` + `Lower.LoadLaws`) live on PostgreSQL 19 + pgvector 0.8.7 over
 * `compiler/test/lower/golden/vector`:
 * - Generated 3D float32 vectors (varying signs, fractions, `-0` canonicalization, `Float32Array` vs
 *   `ReadonlyArray<number>`) round-trip through `loadSmall`, `addSmall`, `distanceSmall` (verified against an
 *   independent cosine-distance oracle, exact `0`/`1`/`2` checks on identical/orthogonal/opposite unit-axis vectors,
 *   and exact `(distance, embedding, id)` tie-break ordering), and `echoSmall`;
 * - Generated 1536D sparse float32 vectors round-trip through `loadEmbeddings` (binary COPY), `addEmbeddings`,
 *   identical and conflicting replays, `getEmbedding`, and `distanceEmbeddings` cosine ordering;
 * - `NonZeroVectors` refuses all-zero vectors (both 3D with `±0` and 1536D) and generated dimension mismatches with
 *   `InputRefused` before any I/O on reads, writes, loads, and HTTP JSON endpoints (`appEndpoints`), and verifier dummy
 *   vectors remain non-zero.
 *
 * @unit the generated vector codecs (`vector.schema.g.ts`) against PostgreSQL 19 + pgvector 0.8.7
 * @scope one worker-scoped database clone of the test cluster reset via rowsEmptied (SmallVec, StandardEmbedding, and
 *   bookkeeping tables) between cases, connected over TLS with password authentication as the vector golden's `app`
 *   login. Carried state between cases: dead tuples and planner statistics on `"Vecs"."SmallVec"` and
 *   `"Vecs"."StandardEmbedding"`, pooled connections with their prepared statements, and the runtime's in-process
 *   `Known` session (whose `binding_lease` row is cleared on reset and not re-registered by `withLeasedFacts`). No
 *   assertion in this file reads `binding_lease`, planner statistics, or prepared-statement caches; assertions verify
 *   only live row round-trips, cosine-distance ordering, and input refusal errors.
 */
import {
	type CopyDb,
	Deadline,
	load,
	NodeDb,
	principal,
	type QueryDb,
	read,
	type VectorInput,
	write
} from "@bjornpagen/grizzle-run"
import { readJson } from "@bjornpagen/grizzle-text/json"
import { assert, defined } from "@bjornpagen/testing/assert"
import { aimed, boolean, element, type Gen, int, weighted } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, NeedFailed, property } from "@bjornpagen/testing/property"
import {
	type DatabaseNeed,
	rowsEmptied,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	type Context,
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
INSERT INTO "__grizzle__Vecs".installation VALUES (true, 'Off', ROW('ready', '{}', '{}')::"__grizzle__Vecs".installation_lifecycle, 2);
INSERT INTO "__grizzle__Vecs".contract VALUES (${contract});
INSERT INTO "__grizzle__Vecs".accepted_contract VALUES (${contract});
INSERT INTO "__grizzle__Vecs".contract_member VALUES (${contract}, '${app.name}', ${contract});
INSERT INTO "__grizzle__Vecs".cache_probe VALUES (true, 0);
ALTER ROLE "${app.name}" PASSWORD 'vecs';
`
}

const installed = Template.database({
	declaredIn: import.meta,
	name: "vector-wire-lowering-explore",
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

interface VectorSession {
	readonly admin: Pg.Client
	readonly services: Context.Context<QueryDb<typeof app.name> | CopyDb<typeof app.name>>
}

const resetSql = Arr.join(
	rowsEmptied([
		'"Vecs"."SmallVec"',
		'"Vecs"."StandardEmbedding"',
		'"__grizzle__Vecs".plan_verdict',
		'"__grizzle__Vecs".binding_lease'
	]),
	";\n"
)

const sessionKey = `test/pg/run/vector.test.ts#session ${installed.key}`

/**
 * One clone of `installed`, one superuser connection, and one TLS + password `NodeDb.layer` per worker: each case
 * empties `"Vecs"."SmallVec"`, `"Vecs"."StandardEmbedding"`, and grizzle bookkeeping tables via `rowsEmptied` before
 * running.
 */
const workerSession: DatabaseNeed<VectorSession> = {
	key: sessionKey,
	template: installed,
	budget: templateBudgetMillis,
	runNeeds: [],
	open: Effect.map(
		Effect.gen(function* () {
			const opened = yield* installed.open
			const clone = yield* opened.clone
			const admin = yield* Effect.acquireRelease(
				Effect.tryPromise({
					try: () => {
						const client = new Pg.Client({
							host: clone.member.socket,
							port: clone.member.port,
							user: bootstrapSuperuser(),
							database: clone.name
						})
						return client.connect().then(() => client)
					},
					catch: (cause) =>
						NeedFailed.make({ need: sessionKey, message: `admin connect failed: ${String(cause)}` })
				}),
				(client) => Effect.ignore(Effect.promise(() => client.end()))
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
			const reset = Effect.tryPromise({
				try: () => admin.query(resetSql),
				catch: (cause) =>
					NeedFailed.make({ need: sessionKey, message: `reset failed: ${String(cause)}` })
			}).pipe(
				Effect.onError(() => Effect.ignore(Effect.promise(() => admin.query("ROLLBACK")))),
				Effect.asVoid
			)
			return { session: { admin, services }, reset }
		}),
		({ session, reset }) => Effect.as(reset, session)
	)
}

const within = Deadline.within(Duration.seconds(20))

type Vec3 = readonly [number, number, number]

interface SmallRow {
	readonly id: string
	readonly embedding: Vec3
}

interface VectorCase {
	readonly rows: ReadonlyArray<SmallRow>
	readonly query: Vec3
	readonly probe: Vec3
	readonly asTypedArray: boolean
	readonly wrongDims: number
	readonly zeroSigns: readonly [boolean, boolean, boolean]
	readonly hotIndexA: number
	readonly hotIndexB: number
	readonly scaleA: number
	readonly scaleB: number
	readonly run1536: boolean
	readonly checkPrivileges: boolean
}

type VectorSituation =
	| "Float32Array input"
	| "ReadonlyArray input"
	| "negative zero canonicalized"
	| "tied cosine distance tie-break"
	| "exact unit vector distances (0 and 1)"
	| "1536-dim load, write, replay, cosine distance"
	| "extension privileges verified"
	| "dimension mismatch refused"

const nonZeroPool = [-2, -1, -0.75, -0.5, -0.25, 0.25, 0.5, 0.75, 1, 2] as const
const componentPool = [-2, -1, -0.5, -0.25, -0, 0, 0.25, 0.5, 1, 2] as const

const unitAxes: ReadonlyArray<Vec3> = [
	[1, 0, 0],
	[0, 1, 0],
	[0, 0, 1]
]

const nonZeroVec3Gen =
	(forceNegZero: boolean): Gen<Vec3> =>
	(source) => {
		const c0 = source.draw(element(componentPool))
		const c1 = source.draw(element(componentPool))
		const c2 = source.draw(element(componentPool))
		const vals: [number, number, number] = [c0, c1, c2]
		const hot = source.draw(int(0, 2))
		if (vals[0] === 0 && vals[1] === 0 && vals[2] === 0) {
			vals[hot] = source.draw(element(nonZeroPool))
		}
		if (forceNegZero) {
			const zeroSlot = (hot + 1) % 3
			vals[zeroSlot] = -0
			if (vals[hot] === 0) {
				vals[hot] = source.draw(element(nonZeroPool))
			}
		}
		return [vals[0], vals[1], vals[2]]
	}

const vectorCaseOf =
	(
		asTypedGen: Gen<boolean>,
		forceNegZero: boolean,
		run1536Gen: Gen<boolean>,
		checkPrivsGen: Gen<boolean>
	): Gen<VectorCase> =>
	(source) => {
		const rowCount = source.draw(int(2, 4))
		const rows: Array<SmallRow> = []
		for (let i = 0; i < rowCount; i += 1) {
			rows.push({
				id: `s${String(i)}`,
				embedding: source.draw(nonZeroVec3Gen(forceNegZero && i === 0))
			})
		}
		const hotIndexA = source.draw(int(0, 1535))
		const hotOffset = source.draw(int(1, 1535))
		const hotIndexB = (hotIndexA + hotOffset) % 1536
		return {
			rows,
			query: source.draw(nonZeroVec3Gen(false)),
			probe: source.draw(nonZeroVec3Gen(false)),
			asTypedArray: source.draw(asTypedGen),
			wrongDims: source.draw(element([0, 1, 2, 4, 5] as const)),
			zeroSigns: [source.draw(boolean), source.draw(boolean), source.draw(boolean)],
			hotIndexA,
			hotIndexB,
			scaleA: source.draw(element(nonZeroPool)),
			scaleB: source.draw(element(nonZeroPool)),
			run1536: source.draw(run1536Gen),
			checkPrivileges: source.draw(checkPrivsGen)
		}
	}

/** Generates tied cosine-distance and unit-axis rows inserted out of `id` order so `(distance, embedding, id)` sorting is tested. */
const tiedUnitCaseGen: Gen<VectorCase> = (source) => {
	const axisIdx = source.draw(int(0, 2))
	const axisA = defined(unitAxes[axisIdx], "primary unit axis")
	const axisB = defined(unitAxes[(axisIdx + 1) % 3], "first orthogonal unit axis")
	const axisC = defined(unitAxes[(axisIdx + 2) % 3], "second orthogonal unit axis")
	const negA: Vec3 = [-axisA[0], -axisA[1], -axisA[2]]
	const hotIndexA = source.draw(int(0, 1535))
	const hotOffset = source.draw(int(1, 1535))
	const hotIndexB = (hotIndexA + hotOffset) % 1536
	return {
		rows: [
			{ id: "s_z", embedding: axisA },
			{ id: "s_o1", embedding: axisB },
			{ id: "s_o2", embedding: axisC },
			{ id: "s_a", embedding: axisA },
			{ id: "s_neg", embedding: negA }
		],
		query: axisA,
		probe: axisB,
		asTypedArray: source.draw(boolean),
		wrongDims: source.draw(element([0, 1, 2, 4, 5] as const)),
		zeroSigns: [source.draw(boolean), source.draw(boolean), source.draw(boolean)],
		hotIndexA,
		hotIndexB,
		scaleA: source.draw(element(nonZeroPool)),
		scaleB: source.draw(element(nonZeroPool)),
		run1536: false,
		checkPrivileges: false
	}
}

const some1536 = weighted<boolean>([
	[1, () => true],
	[4, () => false]
])

const rarePrivs = weighted<boolean>([
	[1, () => true],
	[19, () => false]
])

const vectorSpace = aimed<VectorCase, VectorSituation>(
	vectorCaseOf(boolean, false, some1536, rarePrivs),
	{
		"Float32Array input": vectorCaseOf(
			() => true,
			false,
			() => false,
			() => false
		),
		"ReadonlyArray input": vectorCaseOf(
			() => false,
			false,
			() => false,
			() => false
		),
		"negative zero canonicalized": vectorCaseOf(
			boolean,
			true,
			() => false,
			() => false
		),
		"tied cosine distance tie-break": tiedUnitCaseGen,
		"exact unit vector distances (0 and 1)": tiedUnitCaseGen,
		"1536-dim load, write, replay, cosine distance": vectorCaseOf(
			boolean,
			false,
			() => true,
			() => false
		),
		"extension privileges verified": vectorCaseOf(
			boolean,
			false,
			() => false,
			() => true
		),
		"dimension mismatch refused": vectorCaseOf(
			boolean,
			false,
			() => false,
			() => false
		)
	}
)

/** Canonical binary32 representation matching pgvector (`-0` -> `0`). */
const canonical3 = (v: Vec3): readonly [number, number, number] => {
	const f = (x: number): number => {
		const r = Math.fround(x)
		return r === 0 ? 0 : r
	}
	return [f(v[0]), f(v[1]), f(v[2])]
}

/** Lexicographic vector comparison matching pgvector's `vector_cmp`. */
const compareVec = (a: ReadonlyArray<number>, b: ReadonlyArray<number>): -1 | 0 | 1 => {
	for (let i = 0; i < a.length; i += 1) {
		const x = a[i] ?? 0
		const y = b[i] ?? 0
		if (x < y) {
			return -1
		}
		if (x > y) {
			return 1
		}
	}
	return 0
}

/** Whether `v` is a signed coordinate unit vector (`(±1, 0, 0)` or permutation). */
const isUnitAxis = (v: readonly [number, number, number]): boolean => {
	const zeros = (v[0] === 0 ? 1 : 0) + (v[1] === 0 ? 1 : 0) + (v[2] === 0 ? 1 : 0)
	const ones =
		(Math.abs(v[0]) === 1 ? 1 : 0) + (Math.abs(v[1]) === 1 ? 1 : 0) + (Math.abs(v[2]) === 1 ? 1 : 0)
	return zeros === 2 && ones === 1
}

/** Independent dot product over canonical binary32 vectors. */
const dotProduct = (a: ReadonlyArray<number>, b: ReadonlyArray<number>): number => {
	let dot = 0
	for (let i = 0; i < a.length; i += 1) {
		dot += (a[i] ?? 0) * (b[i] ?? 0)
	}
	return dot
}

/** Independent cosine distance `1 - (a·b) / (||a|| ||b||)` over canonical binary32 vectors. */
const cosineDistance = (a: ReadonlyArray<number>, b: ReadonlyArray<number>): number => {
	let dot = 0
	let na = 0
	let nb = 0
	for (let i = 0; i < a.length; i += 1) {
		const x = a[i] ?? 0
		const y = b[i] ?? 0
		dot += x * y
		na += x * x
		nb += y * y
	}
	return 1 - dot / Math.sqrt(na * nb)
}

/** Builds a 1536-dimensional basis vector as a `Float32Array`. */
const vec1536 = (hotIndex: number, scale: number): Float32Array => {
	const arr = new Float32Array(1536)
	arr[hotIndex] = scale
	return arr
}

const asInput = (v: Vec3, typed: boolean): VectorInput => (typed ? Float32Array.from(v) : v)

const conflictFor = (v: Vec3): Vec3 => {
	const c = canonical3(v)
	return [c[0] === 0 ? 1 : -c[0], c[1] === 0 ? 1 : c[1] + 1, c[2]]
}

const who = principal(app.roles.reader, {})

export const pgvectorRoundTripsAcrossLoadWriteReadAndHttpOnPg19 = property.explore(vectorSpace, {
	needs: { session: workerSession },
	check:
		({ session }, c: Case<VectorSituation>) =>
		(sample: VectorCase) =>
			Effect.gen(function* () {
				const { admin, services } = yield* session
				if (sample.checkPrivileges) {
					const extPrivs = yield* Effect.promise(() =>
						admin.query<{
							readonly role: string
							readonly usage: boolean
							readonly create: boolean
						}>(
							`SELECT r AS role,
							        pg_catalog.has_schema_privilege(r, '__grizzle__shared__extensions', 'USAGE') AS usage,
							        pg_catalog.has_schema_privilege(r, '__grizzle__shared__extensions', 'CREATE') AS create
							   FROM unnest(ARRAY['l__Vecs__app', 'r__Vecs__reader', 'w__Vecs__reader']) AS r`
						)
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
					c.note("extension privileges verified")
				}

				const scenario = Effect.gen(function* () {
					const [firstCandidate, ...restRows] = sample.rows
					const firstRow = defined(firstCandidate, "at least one small row generated")

					const loadedSmall = yield* load(
						loadSmall,
						{},
						[
							{
								rows: [
									{ id: firstRow.id, embedding: asInput(firstRow.embedding, sample.asTypedArray) }
								]
							}
						],
						who
					).pipe(within)
					assert.equal(loadedSmall.tag, "committed", "loadSmall commits")
					assert.deepEqual(
						Arr.map(loadedSmall.documents, (d) => d.tag),
						["Applied"],
						"first 3-dim doc applied via binary COPY"
					)

					yield* write(
						addSmall,
						{
							rows: Arr.map(restRows, (row) => ({
								id: row.id,
								embedding: asInput(row.embedding, !sample.asTypedArray)
							}))
						},
						who
					).pipe(within)

					yield* write(
						addSmall,
						{
							rows: [
								{ id: firstRow.id, embedding: asInput(firstRow.embedding, !sample.asTypedArray) }
							]
						},
						who
					).pipe(within)

					const smallConflict = yield* Effect.flip(
						write(
							addSmall,
							{ rows: [{ id: firstRow.id, embedding: conflictFor(firstRow.embedding) }] },
							who
						).pipe(within)
					)
					assert.equal(
						smallConflict._tag,
						"Refused",
						"conflicting 3-dim vector replay is Refused (23505)"
					)

					const smallDists = yield* read(
						distanceSmall,
						{ query: asInput(sample.query, sample.asTypedArray) },
						who
					).pipe(within)
					assert.equal(smallDists.length, sample.rows.length, "distanceSmall returns all rows")
					const expectedById = new Map(
						Arr.map(sample.rows, (r) => [r.id, canonical3(r.embedding)] as const)
					)
					const queryCanon = canonical3(sample.query)
					const queryIsUnitAxis = isUnitAxis(queryCanon)
					let seenExactZeroUnit = false
					let seenExactOneOrtho = false
					let seenIdTieBreak = false
					let prevRow:
						| {
								readonly distance: number
								readonly embedding: ReadonlyArray<number>
								readonly id: string
						  }
						| undefined = undefined
					for (const row of smallDists) {
						const expectedVec = defined(
							expectedById.get(row.id),
							`returned row ${row.id} was inserted`
						)
						assert.deepEqual(
							row.embedding,
							expectedVec,
							`3-dim canonical float32 round-trip for ${row.id}`
						)
						const refDist = cosineDistance(expectedVec, queryCanon)
						assert.ok(
							Math.abs(row.distance - refDist) < 1e-5,
							`cosine distance ${String(row.distance)} matches oracle ${String(refDist)}`
						)
						if (queryIsUnitAxis && isUnitAxis(expectedVec)) {
							if (compareVec(expectedVec, queryCanon) === 0) {
								assert.equal(
									row.distance,
									0,
									`identical unit-axis vector ${row.id} has exact cosine distance 0`
								)
								seenExactZeroUnit = true
							} else if (dotProduct(expectedVec, queryCanon) === 0) {
								assert.equal(
									row.distance,
									1,
									`orthogonal unit-axis vector ${row.id} has exact cosine distance 1`
								)
								seenExactOneOrtho = true
							} else if (
								expectedVec[0] === -queryCanon[0] &&
								expectedVec[1] === -queryCanon[1] &&
								expectedVec[2] === -queryCanon[2]
							) {
								assert.equal(
									row.distance,
									2,
									`opposite unit-axis vector ${row.id} has exact cosine distance 2`
								)
							}
						}
						if (prevRow !== undefined) {
							if (row.distance === prevRow.distance) {
								const vecOrder = compareVec(prevRow.embedding, row.embedding)
								assert.ok(
									vecOrder <= 0,
									`tied distance ${String(row.distance)} ordered by embedding ASC: ${JSON.stringify(prevRow.embedding)} <= ${JSON.stringify(row.embedding)}`
								)
								if (vecOrder === 0) {
									assert.ok(
										prevRow.id < row.id,
										`tied distance and embedding ordered by id ASC: ${prevRow.id} < ${row.id}`
									)
									seenIdTieBreak = true
								}
							} else {
								assert.ok(
									row.distance > prevRow.distance,
									`distanceSmall rows ordered by non-decreasing cosine distance`
								)
							}
						}
						prevRow = row
					}
					if (seenIdTieBreak) {
						c.note("tied cosine distance tie-break")
					}
					if (seenExactZeroUnit && seenExactOneOrtho) {
						c.note("exact unit vector distances (0 and 1)")
					}

					const echoed = yield* read(
						echoSmall,
						{ id: firstRow.id, probe: asInput(sample.probe, sample.asTypedArray) },
						who
					).pipe(within)
					assert.deepEqual(
						echoed,
						[
							{
								id: firstRow.id,
								embedding: canonical3(firstRow.embedding),
								probe: canonical3(sample.probe)
							}
						],
						"echoSmall passes and decodes 3-dim vectors"
					)

					if (sample.run1536) {
						const e0 = vec1536(sample.hotIndexA, sample.scaleA)
						const e1 = Array.from(vec1536(sample.hotIndexB, sample.scaleB))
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

						const e2 = vec1536(sample.hotIndexA, -sample.scaleA)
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
						assert.equal(replayLoad.tag, "committed", "mixed identical + conflicting load settles")
						assert.deepEqual(
							Arr.map(replayLoad.documents, (d) => d.tag),
							["Applied", "Refused"],
							"identical vector doc applied, conflicting vector doc refused"
						)

						const got = yield* read(getEmbedding, { id: "e0" }, who).pipe(within)
						assert.equal(got.length, 1, "getEmbedding finds e0")
						const gotFirst = defined(got[0], "getEmbedding row present")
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
						c.note("1536-dim load, write, replay, cosine distance")
					}

					const zeroRead = yield* Effect.flip(
						read(distanceEmbeddings, { query: new Float32Array(1536) }, who).pipe(within)
					)
					assert.equal(zeroRead._tag, "InputRefused", "all-zero 1536-dim query refused")

					const zeroVec: Vec3 = [
						sample.zeroSigns[0] ? -0 : 0,
						sample.zeroSigns[1] ? -0 : 0,
						sample.zeroSigns[2] ? -0 : 0
					]
					const zeroWrite = yield* Effect.flip(
						write(addSmall, { rows: [{ id: "z", embedding: zeroVec }] }, who).pipe(within)
					)
					assert.equal(zeroWrite._tag, "InputRefused", "all-zero write refused")

					const zeroLoad = yield* Effect.flip(
						load(loadSmall, {}, [{ rows: [{ id: "z", embedding: zeroVec }] }], who).pipe(within)
					)
					assert.equal(zeroLoad._tag, "InputRefused", "all-zero load refused")

					const wrongVec = Array.from({ length: sample.wrongDims }, (_, i) => i + 1)
					const wrongDims = yield* Effect.flip(
						read(distanceSmall, { query: wrongVec }, who).pipe(within)
					)
					assert.equal(wrongDims._tag, "InputRefused", "dimension mismatch refused")
					c.note("dimension mismatch refused")

					const route = defined(appEndpoints.http[0], "distance-small route present")
					const auth = route.authorize({
						tag: "JsonObject",
						members: new Map([
							["token", { tag: "JsonObject", members: new Map() }],
							["attested", { tag: "JsonObject", members: new Map() }]
						])
					})
					assert.equal(auth.tag, "Encoded", "reader authorized")
					if (auth.tag === "Encoded") {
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
						const goodJson = readJson(`{"query":${JSON.stringify(queryCanon)}}`)
						assert.equal(goodJson.tag, "Read", "valid vector json parsed")
						if (goodJson.tag === "Read") {
							const decodedGood = auth.value.input(goodJson.value)
							assert.equal(decodedGood.tag, "Encoded", "HTTP endpoint accepts non-zero vector JSON")
						}
					}

					assert.ok(app.verifier.cases.length > 0, "verifier cases emitted")
					for (const vc of app.verifier.cases) {
						assert.ok(
							!Str.includes("E'[0,0")(vc.explain.Off) && !Str.includes("E'[0,0")(vc.explain.On),
							"verifier dummy vector is non-zero"
						)
					}

					c.note(sample.asTypedArray ? "Float32Array input" : "ReadonlyArray input")
					if (Arr.some(sample.rows, (r) => Arr.some(r.embedding, (x) => Object.is(x, -0)))) {
						c.note("negative zero canonicalized")
					}
				})
				yield* Effect.provide(scenario, services)
			}),
	oracle: {
		kind: "second-implementation",
		name: "Independent IEEE-754 binary32 canonicalization and cosine distance ordering against PostgreSQL 19 + pgvector 0.8.7"
	},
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
})
