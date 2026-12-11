/** What the property of role-space.test.ts reads: its walks, its model and the step it runs on PostgreSQL. */

import { utf8Length } from "@bjornpagen/grizzle-text/utf8"
import { assert, defined } from "@bjornpagen/testing/assert"
import { aimed, array, constant, element, type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, Record as Rec, String as Str } from "effect"
import { Db } from "#adapter/public/db.ts"
import { roleNameOf } from "#adapter/served/served.ts"
import { maxIdentifierBytes } from "#compiler/core/identity.ts"
import { login, relation, role, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { defineConfig } from "#index.ts"
import { Id } from "#test/support/ids.ts"
import { decodersIn, servedSourcedLayer } from "#test/support/live-layer.ts"
import { clusterConnection, clusterPool } from "#test/support/pg.ts"
import {
	cliOver,
	configName,
	connectionOf,
	ownerOn,
	servedAt,
	workspace
} from "#test/support/pg/cli/support.ts"
import {
	type ExpectedRoles,
	fillingNameBytes,
	type RoleSpaceDraw,
	type RoleSpaceFeature,
	roleSpaceFeature,
	roleSpaceGen,
	rolesAfterStep,
	placedIn,
	prefixBytesOf,
	spaceOf,
	writerInSpace,
	type WalkSpace,
	walkSpaceOf
} from "#test/support/pg/migrate-env/role-space.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

/** Each login's own role, by its origin, which no step drops or moves, so every login holds one: a role is in at most
 * one login. */
const anchors = ["writer", "clerk"] as const

/** The roles a step may drop or move between logins. */
const movable = ["reader", "auditor"] as const

/** The names a rename takes, the first free one from the drawn index on. */
const loginPool = ["porter", "scribe", "warden", "desk", "kiosk"] as const

/**
 * A step of a walk: a login renamed to a pool name; to a name whose role fills PostgreSQL's identifier exactly under
 * the walk's space; to one a byte longer, which generate refuses; the two logins' names swapped; a login renamed onto
 * a movable role's name, the role dropped; or a login renamed while a movable role is moved into it or out of it.
 */
type Step =
	| { readonly kind: "rename"; readonly login: 0 | 1; readonly to: number }
	| { readonly kind: "fill"; readonly login: 0 | 1 }
	| { readonly kind: "past"; readonly login: 0 | 1 }
	| { readonly kind: "swap" }
	| { readonly kind: "onto"; readonly login: 0 | 1 }
	| { readonly kind: "moved"; readonly login: 0 | 1; readonly to: number; readonly role: 0 | 1 }

interface Walk {
	readonly space: RoleSpaceDraw
	readonly steps: ReadonlyArray<Step>
}

const isAnchor = (r: string): boolean => Arr.some(anchors, (a) => a === r)

const loginGen: Gen<0 | 1> = element<0 | 1>([0, 1])

const stepGen: Gen<Step> = (source) => {
	const kind = source.draw(element(["rename", "fill", "past", "swap", "onto", "moved"] as const))
	switch (kind) {
		case "rename":
			return { kind, login: source.draw(loginGen), to: source.draw(int(0, loginPool.length - 1)) }
		case "fill":
		case "past":
		case "onto":
			return { kind, login: source.draw(loginGen) }
		case "swap":
			return { kind }
		case "moved":
			return {
				kind,
				login: source.draw(loginGen),
				to: source.draw(int(0, loginPool.length - 1)),
				role: source.draw(element<0 | 1>([0, 1]))
			}
	}
}

const drawnWalks: Gen<Walk> = (source) => ({
	space: source.draw(roleSpaceGen),
	steps: source.draw(array(stepGen, { min: 1, max: 4 }))
})

const atBound: RoleSpaceDraw = { kind: "prefixed", bytes: "bound" }

/** A walk under the prefix at the bound of the one step `step`. */
const boundWalk = (step: Step): Gen<Walk> => constant({ space: atBound, steps: [step] })

/** The walks: drawn, and while a situation is pending the walk that reaches it, every step kind's under the bound. */
export const walkSpace = aimed<Walk, WalkFeature>(drawnWalks, {
	"under its stems": constant({ space: { kind: "stems" }, steps: [{ kind: "swap" }] }),
	"under a short prefix": constant({
		space: { kind: "prefixed", bytes: "short" },
		steps: [{ kind: "swap" }]
	}),
	"under a prefix at the bound": boundWalk({ kind: "rename", login: 0, to: 0 }),
	"a login renamed": boundWalk({ kind: "rename", login: 1, to: 1 }),
	"two logins' names swapped": boundWalk({ kind: "swap" }),
	"a login renamed onto a dropped role's name": boundWalk({ kind: "onto", login: 0 }),
	"a login renamed while its roles change": boundWalk({ kind: "moved", login: 1, to: 2, role: 0 }),
	"a role filling the identifier": boundWalk({ kind: "fill", login: 0 }),
	"a rename one byte past refused": boundWalk({ kind: "past", login: 1 })
})

export type WalkFeature =
	| RoleSpaceFeature
	| "a login renamed"
	| "two logins' names swapped"
	| "a login renamed onto a dropped role's name"
	| "a login renamed while its roles change"
	| "a role filling the identifier"
	| "a rename one byte past refused"

/** A login: the origin it was first declared under, its name, and the roles it holds, its anchor first. */
interface LoginModel {
	readonly origin: number
	readonly name: string
	readonly roles: ReadonlyArray<string>
}

/** A version: its declared roles, both anchors among them, and its two logins, which hold no role in common. */
interface Model {
	readonly roles: ReadonlyArray<string>
	readonly logins: readonly [LoginModel, LoginModel]
}

const initial: Model = {
	roles: [...anchors, ...movable],
	logins: [
		{ origin: 0, name: "desk", roles: ["writer", "reader"] },
		{ origin: 1, name: "kiosk", roles: ["clerk", "auditor"] }
	]
}

/** Every name the version's one namespace of logins and roles holds. */
const namesOf = (m: Model): ReadonlyArray<string> => [
	...m.roles,
	...Arr.map(m.logins, (l) => l.name)
]

/** The first pool name from `at` on that the version holds no login or role under. */
const freeName = (m: Model, at: number): string =>
	defined(
		Arr.findFirst(
			Arr.map(loginPool, (_, i) => Arr.getUnsafe(loginPool, (at + i) % loginPool.length)),
			(name) => !namesOf(m).includes(name)
		).pipe((o) => (o._tag === "Some" ? o.value : undefined)),
		"a free login name"
	)

const withLogin = (m: Model, at: 0 | 1, login: LoginModel): Model => ({
	...m,
	logins: at === 0 ? [login, m.logins[1]] : [m.logins[0], login]
})

/** A name of `bytes` lowercase letters, `letter` repeated: its own conversion. */
const nameOfBytes = (letter: string, bytes: number): string => Str.repeat(bytes)(letter)

/** What a step makes of the version before it, and what it notes. */
const next = (
	m: Model,
	s: Step,
	w: WalkSpace
): { readonly model: Model; readonly notes: ReadonlyArray<WalkFeature> } => {
	switch (s.kind) {
		case "rename": {
			const l = m.logins[s.login]
			return {
				model: withLogin(m, s.login, { ...l, name: freeName(m, s.to) }),
				notes: ["a login renamed"]
			}
		}
		case "fill":
		case "past": {
			const l = m.logins[s.login]
			const bytes = fillingNameBytes(w) + (s.kind === "past" ? 1 : 0)
			/** Its letter, `f` for the first login and `g` for the second, or the other where the other login, after a
			 * swap, holds that name already: a model's step never names two logins alike, which generate refuses. */
			const other = m.logins[s.login === 0 ? 1 : 0]
			const own = nameOfBytes(s.login === 0 ? "f" : "g", bytes)
			const name = other.name === own ? nameOfBytes(s.login === 0 ? "g" : "f", bytes) : own
			return {
				model: withLogin(m, s.login, { ...l, name }),
				notes: l.name === name ? [] : ["a login renamed"]
			}
		}
		case "swap":
			return {
				model: {
					...m,
					logins: [
						{ ...m.logins[0], name: m.logins[1].name },
						{ ...m.logins[1], name: m.logins[0].name }
					]
				},
				notes: ["two logins' names swapped"]
			}
		case "onto": {
			const taken = Arr.findFirst(m.roles, (r) => !isAnchor(r))
			if (taken._tag === "None") {
				return next(m, { kind: "rename", login: s.login, to: 0 }, w)
			}
			const dropped = taken.value
			const without = (l: LoginModel): LoginModel => ({
				...l,
				roles: Arr.filter(l.roles, (r) => r !== dropped)
			})
			const l = without(m.logins[s.login])
			const dropping: Model = {
				roles: Arr.filter(m.roles, (r) => r !== dropped),
				logins: [without(m.logins[0]), without(m.logins[1])]
			}
			return {
				model: withLogin(dropping, s.login, { ...l, name: dropped }),
				notes: ["a login renamed onto a dropped role's name"]
			}
		}
		case "moved": {
			const declared = Arr.filter(m.roles, (r) => !isAnchor(r))
			const moving = declared[s.role % Math.max(declared.length, 1)]
			if (moving === undefined) {
				return next(m, { kind: "rename", login: s.login, to: s.to }, w)
			}
			const other: 0 | 1 = s.login === 0 ? 1 : 0
			const l = m.logins[s.login]
			const held = l.roles.includes(moving)
			const from = m.logins[other]
			const moved = withLogin(m, other, {
				...from,
				roles: Arr.filter(from.roles, (r) => r !== moving)
			})
			return {
				model: withLogin(moved, s.login, {
					...l,
					name: freeName(m, s.to),
					roles: held ? Arr.filter(l.roles, (r) => r !== moving) : [...l.roles, moving]
				}),
				notes: ["a login renamed while its roles change"]
			}
		}
	}
}

/** The version a model declares under `name`: one relation, read whole by every role, each login reading it. */
const worldOf = (name: string, m: Model) => {
	const Item = relation("Item", { id: Id }, ["id"])
	const s = schema(name, [Item], [])
	const roles = new Map(
		Arr.map(
			m.roles,
			(r) => [r, role(s, r, wholeEntriesOf(s), { writes: {}, contexts: [], scope: {} })] as const
		)
	)
	const logins = Arr.map(m.logins, (l) =>
		login(
			s,
			l.name,
			[
				defined(roles.get(anchors[l.origin === 0 ? 0 : 1]), "the login's anchor"),
				...Arr.flatMap(l.roles, (r) =>
					isAnchor(r) ? [] : [defined(roles.get(r), `the declared role ${r}`)]
				)
			],
			{ connections: 1000, sla: { millis: 600_000 }, workload: [workload(s, { item: Item })] }
		)
	)
	return { schema: s, roles, logins }
}

/** The `--rename` flags of a step: each login whose name it changes, by origin. */
const renameFlags = (before: Model, after: Model): ReadonlyArray<string> =>
	Arr.flatMap(before.logins, (l, i) => {
		const now = after.logins[i === 0 ? 0 : 1]
		return now.name === l.name ? [] : ["--rename", `@${l.name}=@${now.name}`]
	})

/** The stems of the roles a step's migration sets aside: every renamed login's old role, and every role it takes. */
const setAsideOf = (schemaName: string, before: Model, after: Model): ReadonlyArray<string> => {
	const renamed = Arr.filter(before.logins, (l, i) => after.logins[i === 0 ? 0 : 1].name !== l.name)
	const taken = Arr.filter(
		before.roles,
		(r) => Arr.some(renamed, () => true) && Arr.some(after.logins, (l) => l.name === r)
	)
	return Arr.map([...Arr.map(renamed, (l) => l.name), ...taken], (n) => `${schemaName}__${n}`)
}

/** The lines a command printed on stdout. */
const lines = (stdout: string): ReadonlyArray<string> =>
	Arr.filter(Str.split("\n")(stdout), (line) => line.length > 0)

export const walkCase = (walk: Walk, c: Case<WalkFeature>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const fs = yield* FileSystem.FileSystem
			const w = yield* walkSpaceOf(walk.space, "rsp")
			c.note(roleSpaceFeature(walk.space))
			const dir = yield* workspace("rolespace")
			const configOf = (m: Model) => {
				const world = worldOf(w.schema, m)
				return {
					world,
					config: defineConfig({
						installations: () =>
							Promise.resolve({ schemas: [world.schema], logins: [...world.logins] }),
						migrations: "migrations",
						rolePrefixBytes: prefixBytesOf(w),
						planAdvice: "pinned",
						connection: Effect.succeed({
							...connectionOf(substrate.cluster, ownerOn(substrate.cluster, w.database)),
							...placedIn(w)
						})
					})
				}
			}
			const folders = () => fs.readDirectory(`${dir}/migrations/${w.schema}`)
			const oids = new Map<number, string>()
			const scope = yield* Effect.scope
			const decoderOf = yield* decodersIn(substrate, scope)
			/** After a migration of `m`: the roles against the model (rolesAfterStep), `grizzle roles` listing exactly
			 * them, drift passing, and every role of every login opened through its served file under the space. */
			const checked = (m: Model, before: Model, what: string) =>
				Effect.gen(function* () {
					const { world, config } = configOf(m)
					const directory = `${dir}/migrations/${w.schema}`
					const served = yield* Effect.forEach(world.logins, (l) => servedAt(directory, l))
					const roles = Arr.dedupe([
						...Arr.map(served, (f) => roleNameOf(f, spaceOf(w))),
						...Arr.flatMap(m.roles, (r) =>
							Arr.some(m.logins, (l) => l.roles.includes(r))
								? [roleNameOf(defined(world.roles.get(r), `the role ${r}`), spaceOf(w))]
								: []
						),
						...Arr.map(served, (f) => roleNameOf(f.decoder, spaceOf(w))),
						writerInSpace(w.schema, spaceOf(w))
					])
					for (const r of roles) {
						assert.ok(utf8Length(r) <= maxIdentifierBytes, `${what}: ${r} fits the identifier`)
						if (utf8Length(r) === maxIdentifierBytes) {
							c.note("a role filling the identifier")
						}
					}
					const expected: ExpectedRoles = {
						roles,
						logins: new Map(
							Arr.map(m.logins, (l, i) => [
								l.origin,
								roleNameOf(defined(served[i], "a served file"), spaceOf(w))
							])
						),
						setAside: setAsideOf(w.schema, before, m)
					}
					yield* rolesAfterStep(w, expected, oids, what)
					const listed = yield* cliOver(dir, config, ["roles", configName])
					assert.equal(listed.code, 0, `${what}: grizzle roles: ${listed.stderr}`)
					assertThat(
						lines(listed.stdout),
						setOf(roles),
						`${what}: grizzle roles lists exactly the installation's`
					)
					const drift = yield* cliOver(dir, config, ["drift", configName])
					assert.equal(drift.code, 0, `${what}: grizzle drift: ${drift.stderr}`)
					for (const file of served) {
						const credentials = yield* substrate.login(roleNameOf(file, spaceOf(w)))
						const layer = servedSourcedLayer(decoderOf, {
							...clusterConnection(substrate.cluster, w.database, credentials.password),
							...placedIn(w),
							pool: clusterPool(file),
							login: file
						})
						for (const r of Rec.values(file.roles)) {
							yield* Effect.scoped(Db.open(r, {})).pipe(withLayer(layer))
						}
					}
				})
			const first = configOf(initial)
			for (const command of ["generate", "check", "migrate"]) {
				const ran = yield* cliOver(dir, first.config, [command, configName])
				assert.equal(ran.code, 0, `the first version: grizzle ${command}: ${ran.stderr}`)
			}
			yield* checked(initial, initial, "the first version")
			let model = initial
			for (const [i, s] of walk.steps.entries()) {
				const what = `step ${String(i + 1)} (${s.kind})`
				const stepped = next(model, s, w)
				const { config } = configOf(stepped.model)
				const flags = renameFlags(model, stepped.model)
				const before = yield* folders()
				const generated = yield* cliOver(dir, config, ["generate", configName, ...flags])
				if (s.kind === "past") {
					assert.notEqual(
						generated.code,
						0,
						`${what}: generate refuses a role one byte past the identifier`
					)
					assert.ok(
						generated.report.outcome === "refused",
						`${what}: generate's report is a refusal: ${generated.stderr}`
					)
					const after = yield* folders()
					assertThat(after, setOf(before), `${what}: generate drafts nothing`)
					c.note("a rename one byte past refused")
					continue
				}
				c.noteAll(stepped.notes)
				assert.equal(generated.code, 0, `${what}: grizzle generate: ${generated.stderr}`)
				const migrated = yield* cliOver(dir, config, ["migrate", configName])
				assert.equal(migrated.code, 0, `${what}: grizzle migrate: ${migrated.stderr}`)
				yield* checked(stepped.model, model, what)
				model = stepped.model
			}
			const uninstalled = yield* cliOver(dir, configOf(model).config, ["uninstall", configName])
			assert.equal(uninstalled.code, 0, `grizzle uninstall: ${uninstalled.stderr}`)
			yield* rolesAfterStep(
				w,
				{ roles: [], logins: new Map(), setAside: [] },
				new Map(),
				"after uninstall"
			)
		})
	)
