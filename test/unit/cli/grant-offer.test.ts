/**
 * Unit properties for `grizzle grant-offer <config> <consumer-root> <consumer-installer>`:
 * CLI argument parsing (`packages/cli/src/command.ts`), usage documentation, PostgreSQL identifier
 * validation and escaping (`packages/cli/src/offer.ts`), snapshot offer resolution, and `GZ0943`
 * (`OfferNotDeclared`) / `GZ0903` (`ArgumentsMalformed`) end-to-end refusals through `runCliWith`.
 *
 * Oracle: the specification in `packages/cli/src/command.ts`, `packages/cli/src/offer.ts`, and
 * `packages/cli/src/errors.ts`.
 */

import { textOf } from "@bjornpagen/grizzle-text/protocol"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Console, Effect, FileSystem, String as Str } from "effect"
import { isConsumerRootName, isPgRoleName, parseCommand, usage } from "#cli/command.ts"
import { describe } from "#cli/describe.ts"
import type { EngineSource } from "#cli/engine.ts"
import { diagnosticOf, OfferNotDeclared } from "#cli/errors.ts"
import { runCliWith } from "#cli/main.ts"
import {
	declaredOffersInSnapshot,
	escapeIdentifier,
	formatGrantedOfferLine,
	grantOfferSql,
	type OfferInstallation,
	offerRoleName,
	resolveOffersForConsumer
} from "#cli/offer.ts"
import { loadProject } from "#cli/project.ts"
import { joinPath, repoRoot } from "#test/support/files.ts"

const scratch = joinPath(repoRoot, ".turbo/grizzle-grant-offer-tests")

const argShapes = [
	"valid-plain",
	"valid-dotted-role",
	"valid-hyphen-role",
	"valid-at-role",
	"valid-double-underscore-role",
	"valid-63-bytes",
	"missing-config",
	"missing-consumer-and-grantee",
	"missing-grantee",
	"extra-arg",
	"flag-consumer",
	"flag-grantee",
	"blank-consumer",
	"blank-grantee",
	"spaces-grantee",
	"consumer-digit-lead",
	"consumer-double-underscore",
	"consumer-trailing-underscore",
	"consumer-path-slash",
	"consumer-64-bytes",
	"grantee-quote",
	"grantee-semicolon",
	"grantee-nul",
	"grantee-newline",
	"grantee-64-bytes",
	"non-nfc-consumer",
	"non-nfc-grantee"
] as const

type ArgShape = (typeof argShapes)[number]

const nfdText = "Alph\u0061\u0301"
const valid63 = Str.repeat(63)("a")
const over64 = Str.repeat(64)("a")

/** `parseCommand` parses `grizzle grant-offer` arguments and refuses malformed consumer roots and role identifiers. */
export const grantOfferCommandParsesValidAndRefusesMalformedArgs = property.exhaust(
	finite<ArgShape>((source) => source.draw(element(argShapes))),
	{
		needs: {},
		situations: [...argShapes] satisfies ReadonlyArray<Reached<ArgShape>>,
		check: (_, c: Case<ArgShape>) => (shape) =>
			Effect.sync(() => {
				c.note(shape)
				assert.ok(
					Str.includes("  grizzle grant-offer <config> <consumer-root> <consumer-installer>\n")(
						usage
					) && Str.includes("GZ0943")(usage),
					"usage documents grizzle grant-offer and GZ0943"
				)
				switch (shape) {
					case "valid-plain":
						assert.deepEqual(
							parseCommand([
								"grant-offer",
								"grizzle.config.ts",
								"AlphaTest",
								"alphatest_installer"
							]),
							{
								kind: "command",
								command: {
									kind: "grantOffer",
									config: "grizzle.config.ts",
									consumer: "AlphaTest",
									grantee: "alphatest_installer"
								}
							}
						)
						return
					case "valid-dotted-role":
						assert.deepEqual(
							parseCommand(["grant-offer", "grizzle.config.ts", "Alpha_2", "postgres.branch123"]),
							{
								kind: "command",
								command: {
									kind: "grantOffer",
									config: "grizzle.config.ts",
									consumer: "Alpha_2",
									grantee: "postgres.branch123"
								}
							}
						)
						return
					case "valid-hyphen-role":
						assert.deepEqual(
							parseCommand(["grant-offer", "grizzle.config.ts", "IndCon", "app-installer-1"]),
							{
								kind: "command",
								command: {
									kind: "grantOffer",
									config: "grizzle.config.ts",
									consumer: "IndCon",
									grantee: "app-installer-1"
								}
							}
						)
						return
					case "valid-at-role":
						assert.deepEqual(
							parseCommand(["grant-offer", "grizzle.config.ts", "IndCon", "svc@proj.iam"]),
							{
								kind: "command",
								command: {
									kind: "grantOffer",
									config: "grizzle.config.ts",
									consumer: "IndCon",
									grantee: "svc@proj.iam"
								}
							}
						)
						return
					case "valid-double-underscore-role":
						assert.deepEqual(
							parseCommand(["grant-offer", "grizzle.config.ts", "IndCon", "t_abc__indcon_admin"]),
							{
								kind: "command",
								command: {
									kind: "grantOffer",
									config: "grizzle.config.ts",
									consumer: "IndCon",
									grantee: "t_abc__indcon_admin"
								}
							}
						)
						return
					case "valid-63-bytes":
						assert.deepEqual(parseCommand(["grant-offer", "grizzle.config.ts", valid63, valid63]), {
							kind: "command",
							command: {
								kind: "grantOffer",
								config: "grizzle.config.ts",
								consumer: valid63,
								grantee: valid63
							}
						})
						return
					case "missing-config":
						assert.equal(parseCommand(["grant-offer"]).kind, "malformed")
						return
					case "missing-consumer-and-grantee":
						assert.equal(parseCommand(["grant-offer", "grizzle.config.ts"]).kind, "malformed")
						return
					case "missing-grantee":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "AlphaTest"]).kind,
							"malformed"
						)
						return
					case "extra-arg":
						assert.equal(
							parseCommand([
								"grant-offer",
								"grizzle.config.ts",
								"AlphaTest",
								"alphatest_installer",
								"extra"
							]).kind,
							"malformed"
						)
						return
					case "flag-consumer":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "--AlphaTest", "inst"]).kind,
							"malformed"
						)
						return
					case "flag-grantee":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "AlphaTest", "--inst"]).kind,
							"malformed"
						)
						return
					case "blank-consumer":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "", "alphatest_installer"]).kind,
							"malformed"
						)
						return
					case "blank-grantee":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "AlphaTest", ""]).kind,
							"malformed"
						)
						return
					case "spaces-grantee":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "AlphaTest", "   "]).kind,
							"malformed"
						)
						return
					case "consumer-digit-lead":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "1Alpha", "inst"]).kind,
							"malformed"
						)
						return
					case "consumer-double-underscore":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "Alpha__Test", "inst"]).kind,
							"malformed"
						)
						return
					case "consumer-trailing-underscore":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "Alpha_", "inst"]).kind,
							"malformed"
						)
						return
					case "consumer-path-slash":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "../Alpha", "inst"]).kind,
							"malformed"
						)
						return
					case "consumer-64-bytes":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", over64, "inst"]).kind,
							"malformed"
						)
						return
					case "grantee-quote":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "AlphaTest", 'inst"bad']).kind,
							"malformed"
						)
						return
					case "grantee-semicolon":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "AlphaTest", "inst;DROP"]).kind,
							"malformed"
						)
						return
					case "grantee-nul":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "AlphaTest", "inst\0x"]).kind,
							"malformed"
						)
						return
					case "grantee-newline":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "AlphaTest", "inst\nx"]).kind,
							"malformed"
						)
						return
					case "grantee-64-bytes":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "AlphaTest", over64]).kind,
							"malformed"
						)
						return
					case "non-nfc-consumer":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", nfdText, "inst"]).kind,
							"malformed"
						)
						return
					case "non-nfc-grantee":
						assert.equal(
							parseCommand(["grant-offer", "grizzle.config.ts", "AlphaTest", nfdText]).kind,
							"malformed"
						)
						return
				}
			}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/command.ts readGrantOffer, isConsumerRootName, isPgRoleName, and usage"
		},
		box: "all valid and malformed grizzle grant-offer argument shapes (27 shapes)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/command.ts",
				original:
					'\t\tcase "grant-offer":\n\t\t\treturn { kind: "named", sub: "grantOffer", words: "grant-offer", args: after }',
				replacement: "",
				why: "Removing the grant-offer dispatch makes parseCommand reject valid grant-offer invocations."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					'\tif (name === "" || name.length > maxPgIdentifierBytes || !isNfc(name)) {\n\t\treturn false\n\t}\n\tconst first = name[0]\n\tif (first === undefined || !isPgRoleLeadChar(first)) {',
				replacement:
					'\tif (name === "" || !isNfc(name)) {\n\t\treturn false\n\t}\n\tconst first = name[0]\n\tif (first === undefined || !isPgRoleLeadChar(first)) {',
				why: "Dropping the 63-byte PostgreSQL NAMEDATALEN bound admits role names that PostgreSQL silently truncates."
			},
			{
				file: "packages/cli/src/command.ts",
				original:
					'\t\tif (c === "_") {\n\t\t\tif (previous === "_") {\n\t\t\t\treturn false\n\t\t\t}',
				replacement: '\t\tif (c === "_") {\n\t\t\tif (false) {\n\t\t\t\treturn false\n\t\t\t}',
				why: "Dropping the consecutive-underscore check admits consumer roots that break o__<pub>__<con> injectivity."
			}
		]
	}
)

interface EscapeDraw {
	readonly hasQuote: boolean
	readonly hasSemicolon: boolean
	readonly hasSpace: boolean
	readonly hasDashDash: boolean
}

const escapeDrawGen: Gen<EscapeDraw> = (source) => ({
	hasQuote: source.draw(boolean),
	hasSemicolon: source.draw(boolean),
	hasSpace: source.draw(boolean),
	hasDashDash: source.draw(boolean)
})

/** `escapeIdentifier` and `grantOfferSql` quote and double internal `"` identically to PostgreSQL identifier rules. */
export const escapeIdentifierAndGrantOfferSqlNeutralizeSpecialCharacters = property.exhaust(
	finite(escapeDrawGen),
	{
		needs: {},
		situations: [],
		check: () => (d) =>
			Effect.sync(() => {
				const raw = `role${d.hasQuote ? '"quoted"' : ""}${d.hasSemicolon ? ";DROP" : ""}${d.hasSpace ? " x" : ""}${d.hasDashDash ? "--c" : ""}`
				const escaped = escapeIdentifier(raw)
				assert.ok(
					Str.startsWith('"')(escaped) && Str.endsWith('"')(escaped),
					"escaped identifier is wrapped in double quotes"
				)
				const inner = Str.slice(1, -1)(escaped)
				const unescaped = Str.replaceAll('""', '"')(inner)
				assert.equal(unescaped, raw, "double-quote doubling round-trips losslessly")
				assert.ok(
					!Str.includes('"')(Str.replaceAll('""', "")(inner)),
					"no unescaped double quote remains inside the quoted identifier"
				)
				const offer = offerRoleName("Qti", "AlphaTest")
				assert.equal(offer, "o__Qti__AlphaTest")
				assert.equal(
					grantOfferSql(offer, raw),
					`GRANT "o__Qti__AlphaTest" TO ${escaped} WITH INHERIT TRUE, SET FALSE`
				)
				assert.equal(
					formatGrantedOfferLine({
						publisher: "Qti",
						consumer: "AlphaTest",
						offerRole: offer,
						grantee: "alphatest_installer"
					}),
					"granted o__Qti__AlphaTest to alphatest_installer (INHERIT TRUE, SET FALSE)"
				)
				const expectedPgValid = !d.hasQuote && !d.hasSemicolon && !d.hasSpace
				assert.equal(isPgRoleName(raw), expectedPgValid, "isPgRoleName matches character rules")
				const expectedRootValid = !d.hasQuote && !d.hasSemicolon && !d.hasSpace && !d.hasDashDash
				assert.equal(
					isConsumerRootName(raw),
					expectedRootValid,
					"isConsumerRootName matches Grizzle root rules"
				)
			}),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/offer.ts escapeIdentifier, grantOfferSql, formatGrantedOfferLine"
		},
		box: "2^4 combinations of quote, semicolon, space, and SQL comment markers (16 cases)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/offer.ts",
				original: '`"${Str.replaceAll(\'"\', \'""\')(identifier)}"`',
				replacement: '`"${identifier}"`',
				why: "Failing to double embedded double quotes allows breaking out of identifier quoting."
			},
			{
				file: "packages/cli/src/offer.ts",
				original:
					"`GRANT ${escapeIdentifier(offerRole)} TO ${escapeIdentifier(grantee)} WITH INHERIT TRUE, SET FALSE`",
				replacement:
					"`GRANT ${escapeIdentifier(offerRole)} TO ${escapeIdentifier(grantee)} WITH INHERIT TRUE, SET TRUE`",
				why: "Granting SET TRUE instead of SET FALSE would let the consumer installer SET ROLE into the offer role."
			}
		]
	}
)

const resolveScenarios = [
	"single-publisher-declared",
	"multi-publisher-declared",
	"unknown-consumer-gz0943",
	"no-committed-folders-gz0943",
	"non-offer-roles-only-gz0943",
	"malformed-objects-gz0917",
	"cli-unknown-consumer-exits-1",
	"cli-blank-grantee-exits-2"
] as const

type ResolveScenario = (typeof resolveScenarios)[number]

const roleObject = (name: string) => ({
	key: { class: "role", parts: [name] },
	kind: "role"
})

const makeFakeInstallation = (
	root: string,
	folders: OfferInstallation["folders"]
): OfferInstallation => ({
	root,
	folders
})

const noop = (): void => undefined

const captureConsole = (): {
	readonly service: Console.Console
	readonly out: () => ReadonlyArray<string>
	readonly err: () => ReadonlyArray<string>
} => {
	const out: Array<string> = []
	const err: Array<string> = []
	const format = (args: ReadonlyArray<unknown>): string => Arr.join(Arr.map(args, String), " ")
	return {
		service: {
			assert: noop,
			clear: noop,
			count: noop,
			countReset: noop,
			debug: noop,
			dir: noop,
			dirxml: noop,
			error: (...args: ReadonlyArray<unknown>) => {
				err.push(format(args))
			},
			group: noop,
			groupCollapsed: noop,
			groupEnd: noop,
			info: noop,
			log: (...args: ReadonlyArray<unknown>) => {
				out.push(format(args))
			},
			table: noop,
			time: noop,
			timeEnd: noop,
			timeLog: noop,
			trace: noop,
			warn: noop
		},
		out: () => out,
		err: () => err
	}
}

const unusedEngine: EngineSource<never> = {
	engine: Effect.die("grant-offer must not start the Idris engine"),
	identity: Effect.succeed({ kind: "absent" })
}

const qtiSchemaText = `import * as g from "@bjornpagen/grizzle/schema"

export const Item = g.relation("Item", { id: g.int8 }, (i) => [i.id])
export const items = g.publish("items", Item, (i) => [i.id])
export const itemsGrant = g.grant(items, [g.externalPrincipal("AlphaTest", "reader")])
export const Qti = g.schema("Qti", [Item], [items])
`

/** Snapshot offer resolution and `runCliWith` enforce `GZ0943` on unknown consumers and `GZ0903` on invalid args. */
export const resolveOffersAndRunCliRefuseUnknownConsumerAndAdmitDeclaredOffers = property.exhaust(
	finite<ResolveScenario>((source) => source.draw(element(resolveScenarios))),
	{
		needs: {},
		situations: [...resolveScenarios] satisfies ReadonlyArray<Reached<ResolveScenario>>,
		check: (_, c: Case<ResolveScenario>) => (scenario) =>
			Effect.gen(function* () {
				c.note(scenario)
				switch (scenario) {
					case "single-publisher-declared": {
						const inst = makeFakeInstallation("Qti", [
							{
								folder: "1_init",
								snapshot: "migrations/Qti/1_init/snapshot.json",
								text: "{}",
								value: {
									objects: [
										roleObject("Qti__publisher"),
										roleObject("o__Qti__AlphaTest"),
										roleObject("o__Qti__Stands")
									]
								},
								ordinal: 0n
							}
						])
						const offers = yield* resolveOffersForConsumer("grizzle.config.ts", [inst], "AlphaTest")
						assert.deepEqual(offers, [
							{
								publisher: "Qti",
								consumer: "AlphaTest",
								offerRole: "o__Qti__AlphaTest",
								folder: "1_init"
							}
						])
						return
					}
					case "multi-publisher-declared": {
						const pubA = makeFakeInstallation("PubA", [
							{
								folder: "1_init",
								snapshot: "migrations/PubA/1_init/snapshot.json",
								text: "{}",
								value: { objects: [roleObject("o__PubA__AlphaTest")] },
								ordinal: 0n
							}
						])
						const pubB = makeFakeInstallation("PubB", [
							{
								folder: "1_init",
								snapshot: "migrations/PubB/1_init/snapshot.json",
								text: "{}",
								value: { objects: [roleObject("o__PubB__Other")] },
								ordinal: 0n
							},
							{
								folder: "2_add_alpha",
								snapshot: "migrations/PubB/2_add_alpha/snapshot.json",
								text: "{}",
								value: { objects: [roleObject("o__PubB__AlphaTest")] },
								ordinal: 1n
							}
						])
						const offers = yield* resolveOffersForConsumer(
							"grizzle.config.ts",
							[pubA, pubB],
							"AlphaTest"
						)
						assert.deepEqual(offers, [
							{
								publisher: "PubA",
								consumer: "AlphaTest",
								offerRole: "o__PubA__AlphaTest",
								folder: "1_init"
							},
							{
								publisher: "PubB",
								consumer: "AlphaTest",
								offerRole: "o__PubB__AlphaTest",
								folder: "2_add_alpha"
							}
						])
						return
					}
					case "unknown-consumer-gz0943": {
						const inst = makeFakeInstallation("Qti", [
							{
								folder: "1_init",
								snapshot: "migrations/Qti/1_init/snapshot.json",
								text: "{}",
								value: { objects: [roleObject("o__Qti__AlphaTest")] },
								ordinal: 0n
							}
						])
						const err = yield* Effect.flip(
							resolveOffersForConsumer("grizzle.config.ts", [inst], "UnknownApp")
						)
						assert.equal(err.reason._tag, "OfferNotDeclared")
						const diag = diagnosticOf(err.reason)
						assert.equal(diag.status, 1)
						assert.ok(
							Str.includes("GZ0943")(diag.lines[0] ?? "") &&
								Str.includes("AlphaTest")(diag.lines[0] ?? ""),
							`expected GZ0943 listing declared consumer AlphaTest, got: ${Arr.join(diag.lines, "\n")}`
						)
						return
					}
					case "no-committed-folders-gz0943": {
						const inst = makeFakeInstallation("Qti", [])
						const err = yield* Effect.flip(
							resolveOffersForConsumer("grizzle.config.ts", [inst], "AlphaTest")
						)
						assert.equal(err.reason._tag, "OfferNotDeclared")
						const diag = diagnosticOf(err.reason)
						assert.equal(diag.status, 1)
						assert.ok(
							Str.includes("GZ0943")(diag.lines[0] ?? "") &&
								Str.includes("no external offer roles")(diag.lines[0] ?? ""),
							`expected GZ0943 with no external offer roles message, got: ${Arr.join(diag.lines, "\n")}`
						)
						const directDiag = diagnosticOf(
							new OfferNotDeclared({
								configFile: "grizzle.config.ts",
								consumer: "AlphaTest",
								publishers: ["Qti"],
								offeredConsumers: []
							})
						)
						assert.deepEqual(diag, directDiag)
						return
					}
					case "non-offer-roles-only-gz0943": {
						const inst = makeFakeInstallation("Qti", [
							{
								folder: "1_init",
								snapshot: "migrations/Qti/1_init/snapshot.json",
								text: "{}",
								value: {
									objects: [
										roleObject("Qti__publisher"),
										roleObject("l__Qti__app"),
										roleObject("o__Other__AlphaTest")
									]
								},
								ordinal: 0n
							}
						])
						const err = yield* Effect.flip(
							resolveOffersForConsumer("grizzle.config.ts", [inst], "AlphaTest")
						)
						assert.equal(err.reason._tag, "OfferNotDeclared")
						return
					}
					case "malformed-objects-gz0917": {
						const err = yield* Effect.flip(
							declaredOffersInSnapshot("Qti", "1_init", "migrations/Qti/1_init/snapshot.json", {
								objects: "not-an-array"
							})
						)
						assert.equal(err.reason._tag, "Diverged")
						const diag = diagnosticOf(err.reason)
						assert.equal(diag.status, 1)
						assert.ok(Str.includes("GZ0917")(diag.lines[0] ?? ""))
						return
					}
					case "cli-unknown-consumer-exits-1": {
						const fs = yield* FileSystem.FileSystem
						yield* fs.makeDirectory(scratch, { recursive: true })
						const dir = yield* fs.makeTempDirectoryScoped({
							directory: scratch,
							prefix: "offer-refuse-"
						})
						yield* fs.writeFileString(joinPath(dir, "qti.schema.ts"), qtiSchemaText)
						yield* fs.writeFileString(
							joinPath(dir, "grizzle.config.ts"),
							`export default { modules: ["qti.schema.ts"], planAdvice: "off", installer: "managedAdministrator", retirements: [] }\n`
						)
						const project = yield* loadProject(joinPath(dir, "grizzle.config.ts"))
						if (project.inputs.kind !== "modules") {
							return assert.fail("expected modules project")
						}
						const described = yield* describe(project, project.inputs.modules)
						const [firstDescribed] = described
						if (firstDescribed === undefined) {
							return assert.fail("expected at least one described installation")
						}
						const snapDir = joinPath(dir, "migrations/Qti/1_init")
						yield* fs.makeDirectory(snapDir, { recursive: true })
						const snapshotObj = {
							description: firstDescribed.input.description,
							format: "grizzle.snapshot",
							generation: { ordinal: 0 },
							objects: [roleObject("Qti__publisher"), roleObject("o__Qti__AlphaTest")],
							root: "Qti",
							version: 5
						}
						yield* fs.writeFileString(joinPath(snapDir, "snapshot.json"), textOf(snapshotObj))
						const cap = captureConsole()
						const status = yield* runCliWith(
							["grant-offer", "grizzle.config.ts", "UnknownConsumer", "alphatest_installer"],
							dir,
							unusedEngine,
							loadProject
						).pipe(Effect.provideService(Console.Console, cap.service))
						assert.equal(status, 1)
						assert.equal(cap.out().length, 0)
						assert.ok(
							Arr.some(
								cap.err(),
								(line) => Str.includes("GZ0943")(line) && Str.includes("AlphaTest")(line)
							),
							`expected GZ0943 mentioning AlphaTest, got: ${Arr.join(cap.err(), "\n")}`
						)
						return
					}
					case "cli-blank-grantee-exits-2": {
						const cap = captureConsole()
						const status = yield* runCliWith(
							["grant-offer", "grizzle.config.ts", "AlphaTest", "   "],
							repoRoot,
							unusedEngine,
							loadProject
						).pipe(Effect.provideService(Console.Console, cap.service))
						assert.equal(status, 2)
						assert.ok(
							Arr.some(cap.err(), (line) => Str.includes("GZ0903")(line)),
							`expected GZ0903, got: ${Arr.join(cap.err(), "\n")}`
						)
						return
					}
				}
			}).pipe(Effect.scoped, Effect.orDie),
		oracle: {
			kind: "specification",
			name: "packages/cli/src/offer.ts resolveOffersForConsumer, declaredOffersInSnapshot, and GZ0943 diagnostic"
		},
		box: "single/multi-publisher resolution, GZ0943 refusals, GZ0917 malformed objects, and runCliWith refusals (8 scenarios)",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/offer.ts",
				original: "\t\t\tArr.filter(allOffers, (o) => o.consumer === consumer),",
				replacement: "\t\t\tallOffers,",
				why: "Skipping the consumer filter admits any declared offer role even for an undeclared consumer root."
			},
			{
				file: "packages/cli/src/offer.ts",
				original: "\t\t\tconst head = Arr.last(inst.folders)",
				replacement: "\t\t\tconst head = Arr.head(inst.folders)",
				why: "Reading the first committed folder instead of the latest misses offer roles introduced in later migrations."
			}
		]
	}
)
