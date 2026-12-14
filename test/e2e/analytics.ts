/**
 * The analytics phases: Bjorn's ANALYTICS-NOW first query (QTI-service's CONTRACT-1 join 1a, with its REVIEW 00:35Z
 * cases), two installations of one PostgreSQL 19 database, each generated and migrated on its own migration history.
 *
 * metis (test/e2e/consumer/analytics-metis, the package e2e-metis) owns the facts and exports them to analytics's
 * principal Rollup alone. analytics (test/e2e/consumer/analytics) imports them by
 * `imports: [{ package: "e2e-metis", key: "metis" }]`, which generate resolves to metis's committed
 * migrations/metis/interface.json, and reads them as analytics_rollup, each read one plain SELECT over metis's export
 * views. The world and its expected answers are analytics-metis/fixture.ts, its values mapped by its world.ts; the analytics
 * program prints every read's rows as texts in its heading's order, so a row here is one canonical JSON array.
 *
 * What the phases hold, each its own verdict:
 * - the exporter's interface is written by `grizzle migrate new` (never by hand), and each installation migrates its own
 *   migration history into the one database;
 * - three refusals at compile: an import by a principal the exports are not released to, an import of an export its
 *   named owner does not have (the wrong owner), and a write program reading an import;
 * - every read's rows exactly the world's (the outcome partition, case D, case D'), read per child, as the real
 *   per-learner rollup reads;
 * - a role the exports are not released to (Titles) is refused by the database (42501) on metis's view, which grants
 *   SELECT to Rollup's role alone;
 * - a later revision of an issued item (C) changes no row, read by the same binaries (D2);
 * - revoking the release: the running client's next read fails Unreadable, a fresh process of the same binary fails
 *   BindingRefused not-released at its first lease, and restoring it returns the same rows (R2);
 * - the reads' plans and times on this data (EXPLAIN ANALYZE, as the reader's role).
 */

import { DevtoolFailure } from "@bjornpagen/devtools/devtool"
import {
	canonicalJson,
	isArray,
	isObject,
	type Json,
	jsonArray,
	readJson
} from "@bjornpagen/grizzle-text/json"
import {
	Array as Arr,
	Effect,
	Fiber,
	FileSystem,
	Order,
	Record as Rec,
	Stream,
	String as Str
} from "effect"
import {
	classCounts,
	explainChild,
	exportNames,
	foundedAfter,
	foundedBefore,
	headings,
	outcomeReads,
	type ReadName,
	readNames,
	rows as expected
} from "#test/e2e/consumer/analytics-metis/fixture.ts"
import {
	answerOf,
	arrayOf,
	at,
	type Consumer,
	consumerOf,
	exec,
	fail,
	freshDatabase,
	generate,
	grizzle,
	installPackage,
	migrate,
	migrationWritten,
	oneLine,
	type Phase,
	type Run,
	type Services,
	sql,
	stringMember,
	succeed,
	templateOf,
	typecheck
} from "#test/e2e/harness.ts"

/** One read's answer: its rows, each a canonical JSON array of texts, or the typed failure a call answered. */
type ReadAnswer =
	| { readonly tag: "Rows"; readonly rows: ReadonlyArray<string> }
	| { readonly tag: "Refused"; readonly refused: string; readonly kind: string }

/** Every read's answer, by read: answerFrom holds that it names every read. */
type Answer = ReadonlyMap<ReadName, ReadAnswer>

/** The answer of `read` in an answer. */
const answerTo = (answer: Answer, read: ReadName): Effect.Effect<ReadAnswer, DevtoolFailure> => {
	const got = answer.get(read)
	return got === undefined ? fail(`the answer holds no ${read}`) : Effect.succeed(got)
}

const rowText = (cells: Json): string | undefined =>
	isArray(cells) && Arr.every(cells.items, (c) => typeof c === "string")
		? canonicalJson(cells)
		: undefined

/** One read's answer as the analytics program prints it: `{"rows": [[…]]}` or `{"refused": tag, "kind": kind}`. */
const readAnswerOf = (value: Json, read: ReadName): Effect.Effect<ReadAnswer, DevtoolFailure> =>
	Effect.gen(function* () {
		const rows = isObject(value) ? value.members.get("rows") : undefined
		if (rows !== undefined) {
			const read_ = yield* arrayOf(rows, `${read}'s rows`, rowText)
			return { tag: "Rows", rows: Arr.sort(read_, Order.String) } as const
		}
		const refused = stringMember(value, "refused")
		const kind = stringMember(value, "kind")
		return refused !== undefined && kind !== undefined
			? ({ tag: "Refused", refused, kind } as const)
			: yield* fail(`${read}'s answer is neither rows nor a typed refusal`)
	})

/** The answer of every read, from a `{"command", "value": {read: answer}}` line's value. */
const answerFrom = (value: Json): Effect.Effect<Answer, DevtoolFailure> =>
	Effect.map(
		Effect.forEach(readNames, (read) => {
			const member = isObject(value) ? value.members.get(read) : undefined
			return member === undefined
				? fail(`the answer holds no ${read}`)
				: Effect.map(readAnswerOf(member, read), (a) => [read, a] as const)
		}),
		(entries): Answer => new Map(entries)
	)

/** The world's expected rows of `read`, sorted canonical lines. */
const expectedRows = (read: ReadName): ReadonlyArray<string> =>
	Arr.sort(
		Arr.map(expected[read], (tuple) =>
			canonicalJson(jsonArray(Arr.map(tuple, (cell) => `${cell}`)))
		),
		Order.String
	)

/** Holds an answer to the world's rows exactly, as multisets, or names the first read that differs and how. */
const holdRows = (answer: Answer, what: string): Effect.Effect<string, DevtoolFailure> =>
	Effect.map(
		Effect.forEach(readNames, (read) =>
			Effect.flatMap(answerTo(answer, read), (got) => {
				if (got.tag === "Refused") {
					return fail(`${what}: ${read} was refused ${got.refused} (${got.kind})`)
				}
				const want = expectedRows(read)
				const missing = Arr.difference(want, got.rows)
				const extra = Arr.difference(got.rows, want)
				return got.rows.length === want.length &&
					!Arr.isArrayNonEmpty(missing) &&
					!Arr.isArrayNonEmpty(extra)
					? Effect.succeed(`${read} ${want.length}`)
					: fail(
							`${what}: ${read} answered ${got.rows.length} rows, expected ${want.length}; missing ${Arr.join(missing, " ")}; extra ${Arr.join(extra, " ")}`
						)
			})
		),
		(counts) => Arr.join(counts, ", ")
	)

/** A row's cells, read back from its canonical text. */
const cellsOf = (row: string): ReadonlyArray<string> => {
	const read = readJson(row)
	return read.tag === "Read" && isArray(read.value)
		? Arr.filter(read.value.items, (c): c is string => typeof c === "string")
		: []
}

/** The cells of a read's rows at the columns `columns`, each row's projection one canonical text; a refused read fails. */
const projected = (
	answer: Answer,
	read: ReadName,
	columns: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<string>, DevtoolFailure> =>
	Effect.flatMap(answerTo(answer, read), (got) => {
		const heading: ReadonlyArray<string> = headings[read]
		const at = Arr.map(columns, (c) => heading.indexOf(c))
		return got.tag === "Rows"
			? Effect.succeed(
					Arr.map(got.rows, (row) => {
						const cells = cellsOf(row)
						return canonicalJson(jsonArray(Arr.map(at, (i) => cells[i] ?? "")))
					})
				)
			: fail(`${read} was refused ${got.refused} (${got.kind})`)
	})

/**
 * R3 and R4 held over the answer itself, not over the world's rows: every issued item has exactly one head class and
 * the classes count as the world states (issued = Σ classes); and the four objective outcomes' attempts partition the
 * credited attempts exactly (each in one outcome, none dropped).
 */
const holdInvariants = (answer: Answer): Effect.Effect<string, DevtoolFailure> =>
	Effect.gen(function* () {
		const member = ["child", "stage", "package", "path"]
		const issuedRows = yield* projected(answer, "issuedItems", member)
		const issued = Arr.sort(issuedRows, Order.String)
		const headRows = yield* projected(answer, "headClasses", member)
		const headed = Arr.sort(headRows, Order.String)
		if (canonicalJson(jsonArray(issued)) !== canonicalJson(jsonArray(headed))) {
			return yield* fail(
				`the head classes are not one per issued item: issued ${issued.length}, heads ${headed.length}`
			)
		}
		const classes = yield* projected(answer, "headClasses", ["class"])
		const counted = Arr.map(Rec.toEntries(classCounts), ([klass, n]) => {
			const got = Arr.filter(classes, (c) => c === canonicalJson(jsonArray([klass]))).length
			return got === n
				? Effect.succeed(`${klass} ${n}`)
				: fail(`head class ${klass}: ${got}, not ${n}`)
		})
		const counts = yield* Effect.all(counted)
		const attempt = ["child", "stage", "package", "path", "at"]
		const creditedRows = yield* projected(answer, "credited", attempt)
		const credited = Arr.sort(creditedRows, Order.String)
		const outcomes = yield* Effect.forEach(outcomeReads, (read) =>
			Effect.map(projected(answer, read, attempt), Arr.dedupe)
		)
		const union = Arr.sort(Arr.flatten(outcomes), Order.String)
		if (canonicalJson(jsonArray(union)) !== canonicalJson(jsonArray(credited))) {
			return yield* fail(
				`the objective outcomes do not partition the credited attempts: ${credited.length} credited, ${union.length} across the outcomes (missing ${Arr.join(Arr.difference(credited, union), " ")}; repeated or extra ${Arr.join(Arr.difference(union, credited), " ")})`
			)
		}
		return `issued ${issued.length} = ${Arr.join(counts, " + ")}; ${credited.length} credited attempts = ${Arr.join(
			Arr.map(outcomeReads, (r, i) => `${r} ${outcomes[i]?.length ?? 0}`),
			" + "
		)}`
	})

/** Holds every read of an answer refused `tag` (of `kind`, unless "any"), never a row. */
const holdRefused = (
	answer: Answer,
	tag: string,
	kind: string,
	what: string
): Effect.Effect<string, DevtoolFailure> =>
	Effect.as(
		Effect.forEach(readNames, (read) =>
			Effect.flatMap(answerTo(answer, read), (got) =>
				got.tag === "Rows"
					? fail(`${what}: ${read} answered ${got.rows.length} rows, not a ${tag} refusal`)
					: got.refused !== tag || (kind !== "any" && got.kind !== kind)
						? fail(
								`${what}: ${read} was refused ${got.refused} (${got.kind}), not ${tag} (${kind})`
							)
						: Effect.void
			)
		),
		`every read refused ${tag}${kind === "any" ? "" : ` (${kind})`}`
	)

/**
 * The lanes that own what a phase stands on, named in its failure, so each red names who closes it (CUTOVER-3 PARALLEL:
 * the test lands before its features, its reds owned).
 */
const owners = {
	surface:
		"C-DESC afe5e9b33c2bbc0e3 and NEXT-API ab9cd4e947c21ccdb (Desc v4: Layer.export, Layer.import)",
	config:
		"NEXT-TOOLS ad0babe402e20f6ca (grizzle.config.ts `imports`; generate writes CompileInput.interfaces)",
	interface:
		"NEXT-TOOLS ad0babe402e20f6ca (`migrate new` writes migrations/<key>/interface.json) with GENERATIONS aa8e484de7cdf3f96 (its format)",
	migrate: "C-MAIN add11e33fe818d259 (`grizzle migrate`, one migration history per installation)",
	check: "C-CHECK acafa0af387fe96f5 (ImportIn and its refusal arms)",
	read: "C-LOGICAL a3f03d2a8a7491323 (AtomImport), C-PLAN a386ec58ddb536886 (ImportRead), C-LOWER a14dfa35776e402b4 (Lower.Read), C-DDL a88634ff2d0f115c9 (export views), ACCESS a0ef7fd7df83def65 (ExportReleased)",
	grant: "C-DDL a88634ff2d0f115c9 (export views and their grants) with ACCESS a0ef7fd7df83def65",
	revoke:
		"NEXT-RUN a3a376bcbd9e4da48 (Unreadable, BindingRefused) with GENERATIONS aa8e484de7cdf3f96 (lease_binding's GZ801)"
} as const

/** `effect`, its failure naming the lanes that own what it stands on. */
const owned = <A, R>(
	owner: keyof typeof owners,
	effect: Effect.Effect<A, DevtoolFailure, R>
): Effect.Effect<A, DevtoolFailure, R> =>
	Effect.mapError(effect, (e) =>
		DevtoolFailure.make({ detail: `${e.detail} [owned by ${owners[owner]}]` })
	)

/** metis's schema with IssuedItem released to Titles instead of Rollup: Rollup's release of it revoked (R2). */
const revokedAnchor = 'Metis.export(IssuedItem, { name: "IssuedItem", roles })'
const revokedWith =
	'Metis.export(IssuedItem, { name: "IssuedItem", roles: [{ installation: "analytics", principal: "Titles" }] })'

/** The analytics phases. */
export const analyticsPhases = (run: Run): ReadonlyArray<Phase> => {
	const database = `grizzle_e2e_analytics_${run.key}`
	const metis: Consumer = { dir: consumerOf(run, "metis").dir, database }
	const analytics: Consumer = { dir: consumerOf(run, "analytics").dir, database }
	const grizzleIn = (consumer: Consumer): string => `${consumer.dir}/node_modules/.bin/grizzle`

	const node = (phase: string, consumer: Consumer, args: ReadonlyArray<string>) =>
		succeed(run, phase, at(consumer), "node", ["main.ts", ...args])

	/** `node main.ts read` in analytics: every read, for every child. */
	const reads = (phase: string): Effect.Effect<Answer, DevtoolFailure, Services> =>
		Effect.flatMap(node(phase, analytics, ["read"]), (ran) =>
			Effect.flatMap(answerOf(ran, "read"), answerFrom)
		)

	/** The database roles of Rollup and Titles, as analytics's generated module states them. */
	const roles = (phase: string) =>
		Effect.gen(function* () {
			const value = yield* Effect.flatMap(node(phase, analytics, ["roles"]), (ran) =>
				answerOf(ran, "roles")
			)
			const rollup = stringMember(value, "Rollup")
			const titles = stringMember(value, "Titles")
			return rollup !== undefined && titles !== undefined
				? { rollup, titles }
				: yield* fail("the roles answer names no Rollup and Titles roles")
		})

	/** Each consumer's migration files after its last `migrate new`, the next one's `before`. */
	const files = new Map<Consumer, ReadonlyArray<readonly [string, string]>>()

	/** `grizzle migrate new grizzle.config.ts <name>` in a consumer: the migration a person reviews, and its files. */
	const migrateNew = (phase: string, consumer: Consumer, name: string) =>
		Effect.map(
			migrationWritten(run, phase, consumer, name, files.get(consumer) ?? []),
			(written) => {
				files.set(consumer, written.files)
				return written
			}
		)

	/** metis's own migration: its schema module rewritten by `change`, then generate, migrate new and migrate. */
	const metisMigration = (
		phase: string,
		change: (text: string) => Effect.Effect<string, DevtoolFailure>,
		name: string
	) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const file = `${metis.dir}/metis.schema.ts`
			const text = yield* fs.readFileString(file).pipe(Effect.catch((e) => fail(e.message)))
			const changed = yield* change(text)
			yield* fs.writeFileString(file, changed).pipe(Effect.catch((e) => fail(e.message)))
			yield* succeed(run, phase, at(metis), grizzleIn(metis), ["generate", "grizzle.config.ts"])
			yield* migrateNew(phase, metis, name)
			yield* succeed(run, phase, at(metis), grizzleIn(metis), ["migrate", "grizzle.config.ts"])
			return text
		})

	/** A refusal configuration of analytics: generate exits 1, names `node`, and writes no module of it. */
	const refusal = (phase: string, config: string, module: string, node_: string) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const ran = yield* grizzle(run, phase, analytics, ["generate", config])
			const said = oneLine(`${ran.stderr}\n${ran.stdout}`)
			if (ran.exit !== 1) {
				return yield* fail(
					`grizzle generate ${config} ended with status ${ran.exit}, not 1 (refused): ${said}`
				)
			}
			if (!Str.includes(node_)(said)) {
				return yield* fail(`grizzle generate ${config} refused, but not at ${node_}: ${said}`)
			}
			const wrote = yield* fs
				.exists(`${analytics.dir}/${module}.schema.g.js`)
				.pipe(Effect.orElseSucceed(() => false))
			return wrote
				? yield* fail(`grizzle generate ${config} refused, yet wrote ${module}.schema.g.js`)
				: said
		})

	return [
		{
			name: "analytics-install-metis",
			setup: true,
			needs: ["pack"],
			body: installPackage(
				run,
				"analytics-install-metis",
				metis,
				[templateOf(run, "analytics-metis")],
				"e2e-metis",
				[]
			)
		},
		{
			name: "analytics-install",
			setup: true,
			needs: ["analytics-install-metis"],
			body: installPackage(
				run,
				"analytics-install",
				analytics,
				[templateOf(run, "analytics")],
				"e2e-analytics",
				[["e2e-metis", metis.dir]]
			)
		},
		{
			name: "analytics-database",
			setup: true,
			needs: [],
			body: freshDatabase(run, "analytics-database", metis)
		},
		{
			name: "analytics-surface",
			setup: false,
			needs: ["analytics-install-metis"],
			body: owned(
				"surface",
				Effect.gen(function* () {
					const ran = yield* succeed(run, "analytics-surface", at(metis), "node", [
						"--input-type=module",
						"-e",
						'import * as g from "@bjornpagen/grizzle-schema"; const s = g.schema("Probe"); process.stdout.write(typeof s.export + " " + typeof s.import)'
					])
					return Str.trim(ran.stdout) === "function function"
						? "the packed schema API's layer states export and import"
						: yield* fail(
								`the packed schema API's layer states export and import as ${Str.trim(ran.stdout)}: no Desc v4 owner queries on this pin`
							)
				})
			)
		},
		{
			name: "metis-generate",
			setup: false,
			needs: ["analytics-surface"],
			body: owned("config", generate(run, "metis-generate", metis))
		},
		{
			name: "metis-migration-new",
			setup: false,
			needs: ["metis-generate"],
			body: owned(
				"interface",
				Effect.gen(function* () {
					const written = yield* migrateNew("metis-migration-new", metis, "first")
					const done = written.detail
					const record = Arr.findFirst(written.files, ([p]) => p === "metis/interface.json")
					if (record._tag === "None") {
						return yield* fail(
							`migrate new wrote no migrations/metis/interface.json; it wrote ${Arr.join(
								Arr.map(written.files, ([p]) => p),
								", "
							)}`
						)
					}
					const text = record.value[1]
					const missing = Arr.filter(exportNames, (e) => !Str.includes(`"${e}"`)(text))
					return Arr.isArrayNonEmpty(missing)
						? yield* fail(
								`migrations/metis/interface.json names no export ${Arr.join(missing, ", ")}: ${oneLine(text)}`
							)
						: `${done}; migrations/metis/interface.json names the ${exportNames.length} exports (${text.length} B)`
				})
			)
		},
		{
			name: "metis-migrate",
			setup: false,
			needs: ["metis-migration-new", "analytics-database"],
			body: owned("migrate", migrate(run, "metis-migrate", metis))
		},
		{
			name: "metis-populate",
			setup: false,
			needs: ["metis-migrate"],
			body: owned(
				"read",
				Effect.gen(function* () {
					yield* node("metis-populate", metis, ["found", ...foundedBefore])
					yield* node("metis-populate", metis, ["sittings"])
					return `founded ${Arr.join(foundedBefore, ", ")} as publisher_app; the sittings loaded as load`
				})
			)
		},
		{
			name: "analytics-generate",
			setup: false,
			needs: ["analytics-install", "metis-migration-new"],
			body: owned("config", generate(run, "analytics-generate", analytics))
		},
		{
			name: "analytics-refused-denied",
			setup: false,
			needs: ["analytics-install", "metis-migration-new"],
			body: owned(
				"check",
				refusal("analytics-refused-denied", "denied.config.ts", "analytics-denied", "deniedRead")
			)
		},
		{
			name: "analytics-refused-wrong-owner",
			setup: false,
			needs: ["analytics-install", "metis-migration-new"],
			body: owned(
				"check",
				refusal(
					"analytics-refused-wrong-owner",
					"wrongowner.config.ts",
					"analytics-wrongowner",
					"WrongOwner"
				)
			)
		},
		{
			name: "analytics-refused-write",
			setup: false,
			needs: ["analytics-install", "metis-migration-new"],
			body: owned(
				"check",
				refusal("analytics-refused-write", "write.config.ts", "analytics-write", "copyObjectives")
			)
		},
		{
			name: "analytics-migration-new",
			setup: false,
			needs: ["analytics-generate"],
			body: owned(
				"interface",
				Effect.map(migrateNew("analytics-migration-new", analytics, "first"), (w) => w.detail)
			)
		},
		{
			name: "analytics-migrate",
			setup: false,
			needs: ["analytics-migration-new", "metis-migrate"],
			body: owned(
				"migrate",
				Effect.gen(function* () {
					const done = yield* migrate(run, "analytics-migrate", analytics)
					const internals = yield* sql(
						run,
						"analytics-migrate",
						analytics,
						"select string_agg(nspname, ', ' order by nspname) from pg_namespace where nspname in ('__grizzle_metis', '__grizzle_analytics')"
					)
					return internals === "__grizzle_analytics, __grizzle_metis"
						? `${done}; two installations, each its internals schema (${internals}), in one database`
						: yield* fail(
								`the database holds internals schemas ${internals || "none"}, not __grizzle_analytics and __grizzle_metis`
							)
				})
			)
		},
		{
			name: "analytics-typecheck",
			setup: false,
			needs: ["analytics-generate"],
			body: typecheck(run, "analytics-typecheck", analytics)
		},
		{
			name: "analytics-read",
			setup: false,
			needs: ["analytics-typecheck", "analytics-migrate", "metis-populate"],
			body: owned(
				"read",
				Effect.gen(function* () {
					const answer = yield* reads("analytics-read")
					const counts = yield* holdRows(answer, "the first read")
					const invariants = yield* holdInvariants(answer)
					return `as analytics_rollup, per child: ${counts}; ${invariants}`
				})
			)
		},
		{
			name: "analytics-explain",
			setup: false,
			needs: ["analytics-read"],
			body: owned(
				"read",
				Effect.gen(function* () {
					const { rollup } = yield* roles("analytics-explain")
					const ran = yield* node("analytics-explain", analytics, ["statements"])
					const value = yield* answerOf(ran, "statements")
					const plans = yield* Effect.forEach(readNames, (read) =>
						Effect.gen(function* () {
							const text = stringMember(value, read)
							if (text === undefined) {
								return yield* fail(`the statements answer holds no ${read}`)
							}
							const plan = yield* sql(
								run,
								"analytics-explain",
								analytics,
								`set role "${rollup}"; prepare p(text) as ${text}; explain (analyze, buffers, timing, summary) execute p('${explainChild}'); deallocate p`
							)
							return `${read}: ${oneLine(plan)}`
						})
					)
					return Arr.join(plans, " || ")
				})
			)
		},
		{
			name: "analytics-unreleased-role",
			setup: false,
			needs: ["analytics-migrate"],
			body: owned(
				"grant",
				Effect.gen(function* () {
					const { rollup, titles } = yield* roles("analytics-unreleased-role")
					const view = yield* sql(
						run,
						"analytics-unreleased-role",
						analytics,
						"select quote_ident(schemaname) || '.' || quote_ident(viewname) from pg_views where viewname = 'IssuedItem_g1'"
					)
					if (view === "" || Str.includes("\n")(view)) {
						return yield* fail(
							`metis installs ${view === "" ? "no" : "more than one"} view IssuedItem_g1: ${oneLine(view)}`
						)
					}
					const grantees = yield* sql(
						run,
						"analytics-unreleased-role",
						analytics,
						`select coalesce(string_agg(r.rolname, ', ' order by r.rolname), '') from pg_class c, aclexplode(c.relacl) a join pg_roles r on r.oid = a.grantee where c.oid = '${view}'::regclass and a.privilege_type = 'SELECT' and a.grantee <> c.relowner`
					)
					if (grantees !== rollup) {
						return yield* fail(
							`${view} grants SELECT to ${grantees || "nobody"}, not to ${rollup} alone`
						)
					}
					const denied = yield* exec(
						run,
						"analytics-unreleased-role",
						{ side: "consumer", dir: run.dir, database },
						"psql",
						[
							"-AtqX",
							"-v",
							"ON_ERROR_STOP=1",
							"-v",
							"VERBOSITY=sqlstate",
							"-c",
							`set role "${titles}"; select 1 from ${view} limit 1`
						]
					)
					return denied.exit !== 0 && Str.includes("42501")(denied.stderr)
						? `${view} grants SELECT to ${rollup} alone; as ${titles} (Titles) a SELECT of it is refused 42501`
						: yield* fail(
								`as ${titles}, a SELECT of ${view} ended ${denied.exit}: ${oneLine(`${denied.stderr}\n${denied.stdout}`)}`
							)
				})
			)
		},
		{
			name: "analytics-later-edit",
			setup: false,
			needs: ["analytics-read"],
			body: owned(
				"read",
				Effect.gen(function* () {
					yield* node("analytics-later-edit", metis, ["found", ...foundedAfter])
					const answer = yield* reads("analytics-later-edit")
					const counts = yield* holdRows(
						answer,
						`after ${Arr.join(foundedAfter, ", ")} was founded`
					)
					return `${Arr.join(foundedAfter, ", ")} founded; the same binaries answer exactly the rows before it: ${counts} (D2)`
				})
			)
		},
		{
			name: "analytics-revoke",
			setup: false,
			needs: ["analytics-later-edit", "analytics-unreleased-role"],
			body: owned(
				"revoke",
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem
					const dir = `${run.dir}/analytics-hold`
					yield* fs.remove(dir, { recursive: true }).pipe(Effect.orElseSucceed(() => undefined))
					yield* fs
						.makeDirectory(dir, { recursive: true })
						.pipe(Effect.catch((e) => fail(e.message)))
					const held = yield* Effect.forkChild(node("analytics-revoke", analytics, ["hold", dir]))
					yield* fs.watch(dir).pipe(
						Stream.filter((e) => Str.endsWith("ready")(e.path)),
						Stream.runHead,
						Effect.catch((e) => fail(e.message))
					)
					const original = yield* metisMigration(
						"analytics-revoke",
						(text) =>
							Str.includes(revokedAnchor)(text)
								? Effect.succeed(Str.replace(revokedAnchor, revokedWith)(text))
								: fail(`metis.schema.ts holds no ${revokedAnchor}`),
						"revoke_rollup"
					)
					yield* fs.writeFileString(`${dir}/go`, "").pipe(Effect.catch((e) => fail(e.message)))
					const ran = yield* Fiber.join(held)
					const value = yield* answerOf(ran, "hold")
					const first = isObject(value) ? value.members.get("first") : undefined
					const second = isObject(value) ? value.members.get("second") : undefined
					if (first === undefined || second === undefined) {
						return yield* fail("the hold answer holds no first and second")
					}
					yield* Effect.flatMap(answerFrom(first), (a) =>
						holdRows(a, "the running client before the revocation")
					)
					const running = yield* Effect.flatMap(answerFrom(second), (a) =>
						holdRefused(a, "Unreadable", "any", "the running client after the revocation")
					)
					const fresh = yield* Effect.flatMap(reads("analytics-revoke"), (a) =>
						holdRefused(a, "BindingRefused", "not-released", "a fresh process after the revocation")
					)
					yield* metisMigration(
						"analytics-revoke",
						() => Effect.succeed(original),
						"restore_rollup"
					)
					const counts = yield* Effect.flatMap(reads("analytics-revoke"), (a) =>
						holdRows(a, "after the release was restored")
					)
					return `running client: ${running}; fresh process: ${fresh}; restored: ${counts} (R2)`
				})
			)
		}
	]
}
