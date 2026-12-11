/**
 * Every served write runs READ COMMITTED with the borrows the borrow rules prove its flight needs, decided once in the
 * draft's workload plan from the statements it sends (program/isolation/certification.ts), and reaches everything
 * that runs by it alike: the role's served file projects it, the snapshot records what a compile from it alone proves
 * over, and nothing generate writes names SERIALIZABLE.
 *
 * The box: the ChangeSet agreement's Work (test/support/agreement/changeset-schema.ts) beneath two closed relations
 * outside every unit, Ban and Bar, and the law that no ban shares its code with a bar (served-borrowed.fixtures.ts
 * Box), configured alone, one login over it whose writer holds every relation of the box whole and writes a drawn
 * nonempty set of them, under `insert` or `write`, and runs an insert of each relation of a drawn nonempty subset of them, every
 * member supplied by the call; beside it a reader of the box that writes nothing; and beside that login, as a drawn
 * direct writer, none or a login whose one role has no change member and inserts, or writes, a drawn nonempty set of
 * the same relations, as psql does. The
 * relations written cover every kind of field and law Work holds: a closed id, a set and texts (Tag), a serial
 * (Ticket), a domain (Budget), a plain relation (Task), an immutable family owner (Order, Pool) and a tree (Node), each
 * under a unit whose borrow its insert takes; and Ban and Bar, under none: an insert of one borrows none where no write
 * inserts the other, and is refused where one does, since no borrow holds the other's row at its code.
 *
 * Properties, over the draft's own plan as generate and check compile it (draftSchema, then eachServedFile):
 *
 * - Proof: the draft is served, or refused at the writer's members (BorrowRefused) exactly where the writer
 *   inserts Ban or Bar beside a write of the other, every fault of it the law's at Ban or Bar, naming a relation of the
 *   box, never a table, a function or a statement the names grizzle installs leave unresolved (`?"schema"."name"`,
 *   `?function:...`, `?statement:...`), so every object a compiled write of a whole entry reaches is one the borrow
 *   rules read facts of.
 * - No SERIALIZABLE: no statement of the installation, no served file and no snapshot.json names it: every transaction
 *   grizzle sends begins READ COMMITTED, a read READ ONLY, or REPEATABLE READ for the drift check's one snapshot
 *   (sql/ast.ts TransactionSnapshot, which spells no other level).
 * - What the borrow rules read of the logins: the installation's and the snapshot's borrows are one value, its writes
 *   exactly the writing privileges (INSERT, UPDATE, DELETE) some role that runs a ChangeSet holds on each relation, the
 *   grants restated (physical/ddl/roles.ts grantedPrivileges), so a compile of one login from the snapshot alone proves
 *   over every login's writes; a role whose login serves no ChangeSet writes nothing, the direct role among them.
 * - The snapshot: each login compiled from the runtime snapshot alone (adapter/served/compile.ts snapshotServedEntry),
 *   as an application's test compiles it, is generate's served file byte for byte, its borrows and ranks among it.
 * - A role the installation does not install: a login no configuration lists, of a role none lists, and a configured
 *   login with that role added, each compiled from the snapshot alone (compileServed, as an application's test
 *   compiles one), are refused at the role, UninstalledRole naming the login and the role, since the installation
 *   holds no grants and no views of it and no served file of it can run.
 * - Each served login holds a token for each of its roles.
 */
import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Record as Rec, Result, String as Str } from "effect"
import { compileServed } from "#adapter/public/compile.ts"
import { snapshotServedEntry } from "#adapter/served/compile.ts"
import { served as servedLogin } from "#adapter/served/served.ts"
import { resolveConfig } from "#cli/config.ts"
import { draftSchema, eachServedFile } from "#cli/generate.ts"
import { compileSchema, loadedConfig } from "#cli/installations.ts"
import { writePrivileges } from "#compiler/core/certificate.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { writeRuntimeSnapshot } from "#compiler/deploy/snapshot/build.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { grantedPrivileges } from "#compiler/physical/ddl/roles.ts"
import { variantsEntries } from "#compiler/program/workload/change.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { type AnyLogin, login, wholeEntriesOf } from "#compiler/public/schema.ts"
import { roleBuilder as role } from "#compiler/schema/world.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { defineConfig } from "#index.ts"
import { succeeded } from "#test/support/assert.ts"
import { joined, jsonOf } from "#test/support/chunked.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { offlineOwner } from "#test/support/pg/cli/support.ts"
import {
	barred,
	Box,
	caseGen,
	type Feature,
	file,
	listsOf,
	showCase
} from "#test/support/unit/cli/served-borrowed.fixtures.ts"

/** Whether `text` names SERIALIZABLE, in any case. */
const namesSerializable = (text: string): boolean =>
	Str.includes("SERIALIZABLE")(Str.toUpperCase(text))

/**
 * Every served write runs READ COMMITTED with the borrows its proof names, the snapshot records what a compile from it
 * alone proves over, and nothing generate writes names SERIALIZABLE.
 *
 * Budget: its suite's count before the conversion (unit/cli/served-certified: 24 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a); its steered phase keeps the runner's cap of 200, which it stops short of once every
 * situation is reached.
 */
export const everyServedWriteRunsReadCommittedWithTheBorrowsItsProofNamesAndNothingGenerateWritesNamesSerializable =
	property.explore(caseGen, {
		needs: {},
		situations: [
			"an insert role",
			"a write role",
			"a served write that borrows a lock",
			"a served write that borrows none",
			"a member refused by the borrow rules",
			"a direct writer of a relation the writer writes",
			"a borrowing write served from the snapshot alone"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, notes: Case<Feature>) => (c) =>
			Effect.gen(function* () {
				notes.note(c.mode === "insert" ? "an insert role" : "a write role")
				const writer = role(Box, "writer", wholeEntriesOf(Box), listsOf(c.mode, c.writes))
				const reader = role(Box, "reader", wholeEntriesOf(Box), {
					writes: {},
					contexts: [],
					scope: {}
				})
				const programs = Rec.fromEntries(
					Arr.map(
						c.inserts,
						(w) => [`add${w.name}`, ChangeSet.empty(writer).insert(w.relation, [])] as const
					)
				)
				const app = login(Box, "app", [writer, reader], {
					connections: 1000,
					sla: { millis: 600_000 },
					workload: [workload(writer, programs)]
				})
				const direct = c.direct
				const psql =
					direct.kind === "none"
						? []
						: [
								login(
									Box,
									"psql",
									[role(Box, "direct", wholeEntriesOf(Box), listsOf(direct.kind, direct.writes))],
									{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
								)
							]
				if (
					direct.kind !== "none" &&
					Arr.some(direct.writes, (d) => Arr.some(c.writes, (w) => w.name === d.name))
				) {
					notes.note("a direct writer of a relation the writer writes")
				}
				const config = yield* Effect.flatMap(
					resolveConfig(
						defineConfig({
							installations: () => Promise.resolve({ schemas: [Box], logins: [app, ...psql] }),
							migrations: "migrations",
							rolePrefixBytes: 0,
							planAdvice: "pinned",
							connection: Effect.succeed(offlineOwner)
						}),
						file
					),
					loadedConfig
				)
				const configured = defined(config.schemas[0], "the configured schema")
				const compiled = yield* Effect.fromResult(compileSchema(configured))
				const drafted = yield* Effect.result(
					draftSchema(
						compiled,
						emptySnapshot({ schemaName: configured.declared, schema: configured.ident }),
						[],
						noDeclarations,
						silentPhases
					)
				)
				assert.equal(
					Result.isFailure(drafted),
					barred(c),
					"the draft is refused exactly where the writer inserts Ban or Bar beside a write of the other"
				)
				if (Result.isFailure(drafted)) {
					const reason = drafted.failure.reason
					const error = reason._tag === "DraftRefused" ? reason.error.reason : undefined
					assert.ok(
						error?._tag === "BorrowRefused",
						`the draft is served or refused by the borrow rules, not ${drafted.failure.message}`
					)
					for (const { member, faults } of error.refused) {
						assert.deepEqual(
							[member.login, member.role],
							["app", "writer"],
							"every refused member is the writer's: no other role has a change member"
						)
						for (const fault of faults) {
							assert.ok(
								!Str.startsWith("?")(fault.relation),
								`${fault.relation} is an object the installed names resolve`
							)
							assert.ok(
								fault.kind === "law" && (fault.relation === "Ban" || fault.relation === "Bar"),
								`the refusal is the law's at Ban or Bar, not ${fault.kind} at ${fault.relation}`
							)
						}
					}
					notes.note("a member refused by the borrow rules")
					return
				}
				const draft = drafted.success
				const served = draft.served
				assert.ok(served.kind === "logins", "a schema with a login plans its logins")
				const borrowing = new Set<string>()
				for (const [name, planned] of served.logins) {
					for (const r of planned.roles.values()) {
						for (const variants of r.members.values()) {
							for (const entry of variantsEntries(variants)) {
								if (Arr.isReadonlyArrayNonEmpty(entry.compiled.locks.borrows)) {
									notes.note("a served write that borrows a lock")
									borrowing.add(name)
								} else {
									notes.note("a served write that borrows none")
								}
							}
						}
					}
				}
				const entries = yield* eachServedFile(compiled, draft, served, silentPhases, Effect.succeed)
				const installation = draft.installation
				for (const statement of installation.statements) {
					assert.ok(
						!namesSerializable(printStatement(statement)),
						`no statement of the installation names SERIALIZABLE: ${statement.kind}`
					)
				}
				for (const e of entries) {
					assert.ok(
						!namesSerializable(joined(e.text)),
						`login ${e.login}: its served file names no SERIALIZABLE`
					)
				}
				const runtime = succeeded(writeRuntimeSnapshot(draft), "snapshot.json")
				assert.ok(!namesSerializable(joined(runtime)), "snapshot.json names no SERIALIZABLE")
				assert.deepEqual(
					draft.derived.borrows,
					installation.borrows,
					"the snapshot records the installation's borrows"
				)
				const held = new Map<string, Set<string>>()
				/** The roles that run a ChangeSet: the writer, where it inserts anything; never the direct role, whose login
				 * serves nothing. */
				const runs = (name: string): boolean => name === "writer" && c.inserts.length > 0
				for (const l of installation.logins) {
					for (const r of l.roles) {
						if (!runs(r.checked.world.role.name)) {
							continue
						}
						for (const [relation, privileges] of grantedPrivileges(installation.laws, r.checked)) {
							for (const p of privileges) {
								if (p !== "SELECT") {
									held.getOrInsertComputed(relation, () => new Set()).add(p)
								}
							}
						}
					}
				}
				assert.deepEqual(
					Arr.map(installation.borrows.writes, (w) => ({
						relation: w.relation,
						privileges: w.privileges
					})),
					Arr.map(
						Arr.sort(
							Arr.filter([...held], ([, ps]) => ps.size > 0),
							Order.mapInput(Order.String, ([relation]: readonly [string, Set<string>]) => relation)
						),
						([relation, ps]) => ({
							relation,
							privileges: Arr.filter(writePrivileges, (p) => ps.has(p))
						})
					),
					"the installation's writes are the writing privileges of every role that runs a ChangeSet, by relation"
				)
				const servedLogins = new Map(
					Arr.map(
						entries,
						(e) =>
							[
								e.login,
								Result.getOrThrow(
									servedLogin<AnyLogin, "transaction">(jsonOf(e.text), e.login, "transaction")
								)
							] as const
					)
				)
				const snapshot = jsonOf(runtime)
				for (const [i, l] of compiled.logins.entries()) {
					const planned = defined(entries[i], `the planned file of login ${i}`)
					const alone = yield* snapshotServedEntry(l, snapshot)
					assert.equal(
						joined(alone.text),
						joined(planned.text),
						`login ${planned.login}: its served file from the snapshot alone is generate's`
					)
					if (borrowing.has(planned.login)) {
						notes.note("a borrowing write served from the snapshot alone")
					}
				}
				/** A role no configuration lists, made for each login it is composed into: a role is in one login. */
				const visitor = () =>
					role(Box, "visitor", wholeEntriesOf(Box), { writes: {}, contexts: [], scope: {} })
				for (const composed of [
					login(Box, "composing", [visitor()], {
						connections: 1000,
						sla: { millis: 600_000 },
						workload: []
					}),
					login(
						Box,
						"app",
						[
							role(Box, "writer", wholeEntriesOf(Box), listsOf(c.mode, c.writes)),
							role(Box, "reader", wholeEntriesOf(Box), { writes: {}, contexts: [], scope: {} }),
							visitor()
						],
						{ connections: 1000, sla: { millis: 600_000 }, workload: [] }
					)
				]) {
					const refused = yield* Effect.match(compileServed(composed, snapshot, []), {
						onFailure: Option.some,
						onSuccess: () => Option.none()
					})
					assert.deepEqual(
						refused,
						Option.some({
							place: { kind: "role", role: "visitor" },
							error: { _tag: "UninstalledRole", login: composed.name, role: "visitor" }
						}),
						`login ${composed.name}: a role the installation does not install is refused at the role`
					)
				}
				const logins: ReadonlyArray<AnyLogin> = [app, ...psql]
				for (const l of logins) {
					unorderedEqual(
						Rec.keys(defined(servedLogins.get(l.name), `the served login ${l.name}`).roles),
						Rec.keys(l.roles),
						`login ${l.name}: its served login holds a token for each of its roles`
					)
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the draft's proof, against the names grizzle installs, the grants restated, and the texts the installation, the served files and the snapshot hold"
		},
		budget: { floor: 6, steered: 200 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/snapshot/build.ts",
				original:
					"\t\tgrouped: by.grouped.map((g) => ({ relation: g.relation, fields: g.fields, columns: g.columns }))\n",
				replacement: "",
				why: "A snapshot that records a relation's writes without the groups its members read them at: a served compile from it reads WrittenBy `grouped` as absent and dies proving any write (ABSENCE-NEG's den census at test/pg/served/empty-level), where its borrows must be the installation's."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\t\t\t\t\t\t!held(i)\n",
				replacement: "\t\t\t\t\t\t\t\t\tfalse\n",
				why: "A law's witness row another call can make true unseen is never a fault: a ban inserted beside a write of a bar at its code is served with no borrow, where no borrow holds the bar's row, and the draft the borrow rules refuse is served."
			},
			{
				file: "packages/engine/src/deploy/snapshot/served.ts",
				original: '\t\t: Result.err({ _tag: "UninstalledRole", login, role: missing })',
				replacement: "\t\t: Result.ok(undefined)",
				why: "A role the installation does not install is compiled anyway, into a served file nothing can run: the composed login's compile succeeds where it is refused at its role."
			},
			{
				file: "packages/engine/src/program/workload/roles.ts",
				original: "\tisLevelFor(workload.schema, role)",
				replacement: '\tworkload.schema.kind === "role" || isLevelFor(workload.schema, role)',
				why: "runsOn runs a workload over a role on every role of its login: the writer's workload runs on the reader too, whose inserts its role refuses, and the draft is refused."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: '\tstatement: "READ COMMITTED",\n',
				replacement: '\tstatement: "SERIALIZABLE",\n',
				why: "A transaction of a snapshot per statement begins SERIALIZABLE: every served file's write BEGIN names SERIALIZABLE, and no-SERIALIZABLE fails."
			},
			{
				file: "packages/grizzle/src/cli/config.ts",
				original: "\tconst unknown = Arr.findFirst(keys, (k) => !allowed.includes(k))",
				replacement: "\tconst unknown = Arr.findFirst(keys, (k) => true)",
				why: "Operator mutant (boolean-return) at packages/grizzle/src/cli/config.ts:146 in onlyKeys: `!allowed.includes(k)` becomes `true`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		],
		show: showCase
	})
