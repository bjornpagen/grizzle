/**
 * USAGE on the internals schema a V1 crossing creates, on PostgreSQL 19 (deploy/diff/relocate.ts internalsUsage): an
 * installation drafted before installation keys at grizzle 2248ec04, PS-1280's pin, holds no `__grizzle_<key>` (its
 * ledger stands in its root level's schema), so the crossing creates it, and grants USAGE on it to exactly the roles the
 * target grants USAGE on it that the record holds, each under the name the crossing's renames give it: for QTI's model,
 * the five logins and their five roles, never none; a role the target retires holds none of it, even between the
 * crossing and the folder that drops it. An installation drafted at main's last keyless commit, 11b84f98, holds its
 * internals schema already, which the crossing keeps as it stands, its USAGE holders the roles that held it before.
 *
 * A case installs QTI's model (test/pg/migrate/v1-adoption.fixtures.ts installedAtPin) at its pin, populated, and adopts
 * it by this grizzle's `grizzle generate`, each login renamed by its declared rename and, where the case retires the
 * scan login, its drop declared (`--drop @timeback_scan_app`) and its login absent from the module. What the crossing's
 * commit holds is what its own committed folder grants (each GRANT USAGE ON SCHEMA of the internals schema, its
 * grantees resolved to the pin's roles by OID): no later folder runs inside its transaction, and the run offers no stop
 * between its folders but a lock, which the folder after it here takes none of (its objects are new). Then `grizzle
 * migrate` applies every folder and the catalog confirms the holders.
 *
 * Oracle (specification): has_schema_privilege for each role the installation held at its pin, by OID, on the internals
 * schema; QTI-V1-NAMES (option a) for the ten roles under their `<key>__` names.
 *
 * Box, exhausted: each case. Features: each.
 */
import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, isEmpty, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { quoteString } from "#compiler/core/text.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { splitStatements } from "#compiler/deploy/render/markers.ts"
import {
	adoptedWorkspace,
	installedAtPin,
	type KeylessPin,
	keylessPins,
	levelsOf,
	ranOk,
	timebackLogins
} from "#test/pg/migrate/v1-adoption.fixtures.ts"
import { oidArray, roleOidsUnder } from "#test/pg/privilege/qti-logins.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

const [t1Pin, lastKeylessPin] = keylessPins

/** A case: the crossing that creates the internals schema, with every login kept or the scan login retired; or the
 * crossing over an internals schema that stands. */
const usageCases = [
	"the internals schema created, every login kept",
	"the internals schema created, the scan login retired",
	"the internals schema standing"
] as const
type UsageCase = (typeof usageCases)[number]

const pinOf = (k: UsageCase): KeylessPin =>
	k === "the internals schema standing" ? lastKeylessPin : t1Pin

/** The login the retiring case retires, as PS-1280 names it. */
const retired = defined(
	Option.getOrUndefined(Arr.findFirst(timebackLogins, (l) => l.role === "scan")),
	"the scan login"
)

/** The PostgreSQL roles of one login of QTI's model under `lead` and the top level: the login's and its role's. */
const loginRoles = (
	lead: string,
	top: string,
	l: (typeof timebackLogins)[number],
	name: string
) => [`${lead}__${top}__${name}`, `${lead}__${top}__${l.role}`]

/** The OIDs of the roles named `names`, each required to stand. */
const oidsOf = (names: ReadonlyArray<string>) =>
	Effect.flatMap(Substrate, (s) =>
		s.superuserRead((rows) =>
			rows(
				`SELECT r.rolname::text, r.oid::text FROM pg_catalog.pg_roles AS r WHERE r.rolname = ANY(ARRAY[${Arr.join(Arr.map(names, quoteString), ", ")}]::text[])`
			)
		)
	).pipe(
		Effect.map((rows) => {
			assert.equal(
				rows.length,
				names.length,
				`every one of ${Arr.join(names, ", ")} stands: ${Arr.join(
					Arr.map(rows, (row) =>
						Arr.join(
							Arr.map(row, (v) => v ?? ""),
							" "
						)
					),
					", "
				)}`
			)
			return Arr.sort(
				Arr.map(rows, (row) => row[1] ?? ""),
				Order.String
			)
		})
	)

/** Of the roles of OIDs `roles` that stand, those holding USAGE on the schema `schema`, by OID, sorted; and the
 * schema's OID, or none where it does not stand. */
const usageOn = (schema: string, roles: ReadonlyArray<string>) =>
	Effect.flatMap(Substrate, (s) =>
		s.superuserRead((rows) =>
			Effect.gen(function* () {
				const ns = yield* rows(
					`SELECT n.oid::text FROM pg_catalog.pg_namespace AS n WHERE n.nspname = ${quoteString(schema)}`
				)
				const holders = yield* rows(
					`SELECT r.oid::text FROM pg_catalog.pg_roles AS r, pg_catalog.pg_namespace AS n
					WHERE n.nspname = ${quoteString(schema)} AND r.oid = ANY(${oidArray(roles)})
					AND pg_catalog.has_schema_privilege(r.oid, n.oid, 'USAGE')`
				)
				return {
					schema: Arr.map(ns, (row) => row[0] ?? ""),
					holders: Arr.sort(
						Arr.map(holders, (row) => row[0] ?? ""),
						Order.String
					)
				}
			})
		)
	)

/** Whether `entry` names a migration folder, `<ordinal>_<name>`: a digit first and a `_` after the ordinal. */
const isFolderName = (entry: string): boolean => {
	const [ordinal, ...rest] = Str.split(entry, "_")
	return (
		ordinal !== "" &&
		rest.length > 0 &&
		Arr.every(Str.split(ordinal, ""), (ch) => ch >= "0" && ch <= "9")
	)
}

/** The folders of `dir` (a migrations directory of one installation), by name. */
const foldersIn = (dir: string) =>
	Effect.flatMap(FileSystem.FileSystem, (fs) => fs.readDirectory(dir)).pipe(
		Effect.map((entries) => Arr.sort(Arr.filter(entries, isFolderName), Order.String))
	)

/**
 * The grantees of every GRANT USAGE ON SCHEMA of `internals` the folder `folder` of `dir` states, by the psql variable
 * each names (`:"<stem>"`), in the order its files state them.
 */
const crossingUsageGrantees = (dir: string, folder: string, internals: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const entries = yield* fs.readDirectory(`${dir}/${folder}`)
		const files = Arr.sort(
			Arr.filter(entries, (f) => Str.endsWith(".sql")(f)),
			Order.String
		)
		const grantees: Array<string> = []
		for (const file of files) {
			const text = yield* fs.readFileString(`${dir}/${folder}/${file}`)
			for (const statement of splitStatements(new ChunkView([text]))) {
				if (
					!Str.includes("GRANT USAGE ON SCHEMA")(statement) ||
					!Str.includes(`"${internals}"`)(statement)
				) {
					continue
				}
				const [, to = ""] = Str.split(statement, " TO ")
				const parts = Str.split(to, ':"')
				for (const part of Arr.drop(parts, 1)) {
					const [stem] = Str.split(part, '"')
					grantees.push(stem)
				}
			}
		}
		return Arr.dedupe(grantees)
	})

/** The crossing's USAGE on a created internals schema goes to exactly the target's grantees the record holds, never none and never a retired role; a standing internals schema keeps its holders. */
export const theCrossingsUsageOnTheInternalsSchemaGoesToExactlyTheTargetsGranteesTheRecordHolds =
	property.exhaust(
		finite((source) => source.draw(element(usageCases))),
		{
			box: "each case",
			needs: { substrate: Substrate.fresh(baseSubstrate) },
			situations: usageCases,
			check:
				({ substrate }, c: Case<UsageCase>) =>
				(k) =>
					Effect.gen(function* () {
						c.note(k)
						const s = yield* Substrate
						const fs = yield* FileSystem.FileSystem
						const caFile = s.cluster.tls.caFile
						const at = yield* installedAtPin(pinOf(k), "rows in every level")
						const top = levelsOf(at.key).lists
						const internals = `__grizzle_${at.key}`
						const installationRoles = yield* roleOidsUnder(`${at.prefix}__`)
						const retiring = k === "the internals schema created, the scan login retired"
						const kept = Arr.filter(timebackLogins, (l) => !retiring || l.role !== retired.role)
						const keptOids = yield* oidsOf(
							Arr.flatMap(kept, (l) => loginRoles(at.prefix, top, l, l.before))
						)
						const retiredOids = retiring
							? yield* oidsOf(loginRoles(at.prefix, top, retired, retired.before))
							: []
						const before = yield* usageOn(internals, installationRoles)
						assert.equal(
							before.schema.length,
							k === "the internals schema standing" ? 1 : 0,
							`${k}: ${internals} ${k === "the internals schema standing" ? "stands" : "does not stand"} at the pin`
						)

						const ws = yield* adoptedWorkspace(at.key, {
							kind: "copied",
							from: `${at.workspace}/migrations`
						})
						if (retiring) {
							yield* fs.writeFileString(
								`${ws}/schema.ts`,
								`import { adoptedModel } from ${jsonText(`${repoRoot}test/pg/migrate/v1-adoption.fixtures.ts`)}\nconst whole = adoptedModel(${jsonText(at.key)})\nexport const installation = { schema: whole.schema, logins: whole.logins.filter((l) => l.name !== ${jsonText(retired.after)}) }\n`
							)
						}
						const declared = Arr.flatMap(kept, (l) => ["--rename", `@${l.before}=@${l.after}`])
						const drops = retiring ? ["--drop", `@${retired.before}`] : []
						const dir = `${ws}/migrations/${at.key}`
						const pinned = yield* foldersIn(dir)
						yield* ranOk(repoRoot, ws, ["generate", ...declared, ...drops], k, caFile)
						const drafted = yield* foldersIn(dir)
						const added = Arr.filter(drafted, (f) => !Arr.contains(pinned, f))
						assert.ok(added.length > 0, `${k}: generate adds the crossing`)
						const crossing = defined(added[0], "the crossing")
						/**
						 * Right after the crossing commits: the roles its own folder grants USAGE on the internals schema, read off the
						 * committed folder generate drafted (each GRANT USAGE ON SCHEMA of the internals schema, its grantees the record's
						 * roles by their former stems, granted before the renames: deploy/diff/relocate.ts internalsUsage), resolved to
						 * the roles of the prefix by OID. No later folder runs inside the crossing's transaction, so this is exactly
						 * the USAGE its commit holds; the catalog at the end of the run confirms it.
						 */
						const granted = yield* crossingUsageGrantees(dir, crossing, internals)
						yield* ranOk(
							repoRoot,
							ws,
							["migrate", "--former-role-prefix", at.prefix],
							`${k}: the adoption`,
							caFile
						)
						/** The grantees by the names the crossing gives them, the target's, which the run's role space installs as they
						 * are: resolved by OID once it ran, each one of the pin's roles. */
						const grantedOids = yield* oidsOf(granted)
						/** Every role of the record but the retired: the kept logins, their roles and the installation's decoder. */
						const expected = Arr.filter(installationRoles, (o) => !Arr.contains(retiredOids, o))
						if (k === "the internals schema standing") {
							assertThat(
								granted,
								isEmpty(),
								`${k}: the crossing grants no USAGE on ${internals}, which stood`
							)
						} else {
							assertThat(
								grantedOids,
								setOf(expected),
								`${k}: the crossing grants USAGE on ${internals} to exactly the record's roles the target keeps, never none: ${Arr.join(granted, ", ")}`
							)
						}
						assertThat(
							Arr.filter(grantedOids, (o) => Arr.contains(retiredOids, o)),
							isEmpty(),
							`${k}: the crossing grants the retired login and its role no USAGE on ${internals}`
						)
						c.note(k)
						const end = yield* usageOn(internals, installationRoles)
						assert.equal(end.schema.length, 1, `${k}: ${internals} stands`)
						if (k === "the internals schema standing") {
							assert.deepEqual(
								end.schema,
								before.schema,
								`${k}: ${internals} is the schema it was, by OID`
							)
							assert.deepEqual(
								end.holders,
								before.holders,
								`${k}: its USAGE holders are the ones before, by OID`
							)
						}
						assertThat(
							end.holders,
							setOf(expected),
							`${k}: at the end, exactly the record's roles the target keeps hold USAGE on ${internals}`
						)
						assert.ok(
							Arr.every(keptOids, (o) => Arr.contains(end.holders, o)),
							`${k}: every kept login and its role among them`
						)
						const standingRetired = yield* s.superuserRead((rows) =>
							rows(
								`SELECT r.oid::text FROM pg_catalog.pg_roles AS r WHERE r.oid = ANY(${oidArray(retiredOids)})`
							)
						)
						assertThat(
							standingRetired,
							isEmpty(),
							`${k}: the retired login and its role are dropped`
						)
						const names = yield* s.superuserRead((rows) =>
							rows(
								`SELECT r.rolname::text FROM pg_catalog.pg_roles AS r WHERE r.oid = ANY(${oidArray(keptOids)}) ORDER BY 1`
							)
						)
						for (const row of names) {
							assert.ok(
								Str.startsWith(`${at.key}__`)(row[0] ?? ""),
								`${k}: ${row[0] ?? ""} holds its V1 name under the key`
							)
						}
					}).pipe(
						Effect.scoped,
						Effect.provideServiceEffect(
							Substrate,
							Effect.map(substrate, (taken) => taken.substrate)
						)
					),
			oracle: {
				kind: "specification",
				name: "has_schema_privilege by OID on the internals schema; the crossing grants the target's grantees the record holds (QTI-V1-NAMES option a)"
			},
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/diff/relocate.ts",
					original: "granted.has(roles.get(role) ?? role)",
					replacement: "granted.has(role)",
					why: "The crossing matches the record's role names against the target's by name alone: every QTI role is renamed, so none matches and the crossing grants USAGE on the internals schema to no role."
				}
			]
		}
	)
