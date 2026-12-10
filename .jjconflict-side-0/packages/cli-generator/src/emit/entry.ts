import { Array as Arr, Effect } from "effect"
import type { RootShape } from "#emit/cli.ts"
import type { EmittedFile } from "#emit/package.ts"
import {
	arr,
	arrow,
	bool,
	fixedMemberName,
	fixedModuleSpecifier,
	fixedShebang,
	applied,
	fn,
	importedOnly,
	inferred,
	newExpr,
	obj,
	param,
	path,
	piped,
	printModule,
	str,
	typeKeyword,
	typeName,
	typeReadonlyArray,
	typeRef,
	typedParam
} from "#emit/printer.ts"
import type { Expr, Import, Module, Param, PrinterError, Statement } from "#emit/printer.ts"
import type { AuthorConfig } from "#model/author-config.ts"
import { fixedIdentifier } from "#names/fold.ts"
import { envPrefixOf } from "#names/plan.ts"
import type { PlannedCertificate } from "#names/plan.ts"

/** A named import: of values (`named`) or of types alone (`namedTypes`). */
const namedImport =
	(typeOnly: boolean) =>
	(from: string, names: readonly string[]): Import => ({
		_tag: "Named",
		from: fixedModuleSpecifier(from),
		names: Arr.map(names, (name) => fixedIdentifier(name)),
		typeOnly
	})

const named = namedImport(false)

const namedTypes = namedImport(true)

/** An export bound under another name, as Effect's `Array` is bound as `Arr` so it shadows no global. */
const renamed = (from: string, imported: string, local: string): Import => ({
	_tag: "Renamed",
	from: fixedModuleSpecifier(from),
	imported: fixedIdentifier(imported),
	local: fixedIdentifier(local),
	typeOnly: false
})

const namespace = (from: string, name: string): Import => ({
	_tag: "Namespace",
	from: fixedModuleSpecifier(from),
	name: fixedIdentifier(name),
	typeOnly: false
})

const stringParam = (name: string): Param =>
	typedParam(fixedIdentifier(name), typeKeyword("string"))

/** `Effect.transposeOption` of `f` over the Option `held`: the effect of its value where present, of none where absent. */
const eachPresent = (held: Expr, f: Expr): Expr =>
	applied(held, [fn("Option.map", f)], "Effect.transposeOption", [])

/** A `const` statement: module-local (`constant`) or exported (`exportedConstant`). */
const declaration =
	(exported: boolean) =>
	(name: string, value: Expr): Statement => ({
		_tag: "Const",
		asConst: false,
		docs: [],
		exported,
		name: fixedIdentifier(name),
		type: inferred,
		value
	})

const constant = declaration(false)

const exportedConstant = declaration(true)

/**
 * `main.ts` (design 4.1 Lazy root, 14 D5): `Command.run` over the root with `renderErrors: false`
 * (the final catch is the only renderer), its `CliOutput.Formatter` `Output.formatter(root)`, then
 * `Output.exitForHelp` (help with parse errors exits 2) inside `Output.finalCatch`, which reads
 * `<PREFIX>_ERROR_FORMAT` for a parse-time error. A `lazy` root is built first, from the arguments
 * `Stdio` reads, by `cli/root.ts` `root` (which loads only the groups the arguments select); a
 * `whole` root is `root` itself. It provides no layer: the root's `services` are `bin.ts`'s, the
 * entry point's. The credentials the handler evaluated reach the catch through `RunCredentials`,
 * so its own list is empty. Configuration is read from the environment alone: no author default
 * stands in for a runtime setting.
 */
const mainModule = (config: AuthorConfig, root: RootShape): Module => {
	const runOf = (command: Expr) =>
		fn(
			"Command.run",
			command,
			obj([
				["renderErrors", bool(false)],
				["version", str(config.package.version)]
			])
		)
	const formatted = (command: Expr) =>
		fn("Effect.provideService", path("CliOutput.Formatter"), fn("Output.formatter", command))
	const exitForHelp = path("Output.exitForHelp")
	const finalCatch = fn(
		"Output.finalCatch",
		arr([]),
		obj([["envPrefix", str(envPrefixOf(config))]])
	)
	const imported = (effect: readonly string[]): Import[] => [
		named("effect", effect),
		named("effect/cli", ["CliOutput", "Command"]),
		named("./cli/root.ts", ["root"]),
		namespace("./runtime/output.ts", "Output")
	]
	switch (root) {
		case "lazy": {
			const args = fn(
				"Stdio.Stdio.use",
				arrow([param(fixedIdentifier("stdio"))], path("stdio.args"))
			)
			return {
				start: importedOnly,
				imports: imported(["Effect", "Stdio"]),
				statements: [
					exportedConstant(
						"run",
						piped(args, [
							fn("Effect.flatMap", path("root")),
							fn(
								"Effect.flatMap",
								arrow(
									[param(fixedIdentifier("command"))],
									piped(runOf(path("command")), [formatted(path("command"))])
								)
							),
							exitForHelp,
							finalCatch
						])
					)
				]
			}
		}
		case "whole":
			return {
				start: importedOnly,
				imports: imported(["Effect"]),
				statements: [
					exportedConstant(
						"run",
						piped(runOf(path("root")), [formatted(path("root")), exitForHelp, finalCatch])
					)
				]
			}
	}
}

/**
 * The client-certificate part of `bin.ts` (design 4.3, 6.5 `mutualTLS` row, D-SEC3), emitted only
 * for a package with a `mutualTLS` scheme. At start-up it reads each `mutualTLS` scheme of
 * `api/security.ts` through the runtime's `Auth.clientCertificatePaths` (the names the scheme
 * carries are the one derivation) and reads each configured path whole (design 9 I5): a path
 * that cannot be read or is not a regular file (a directory, FIFO or device is never opened) is a
 * `UsageError` naming its environment variable and never the path, exit 2, rendered once by
 * `Output.finalCatch`, which reads `<PREFIX>_ERROR_FORMAT` as for a parse-time error (design 7.4).
 * Over the first configured scheme's PEM text it builds the
 * certified clients (`Auth.readCertificate`): a direct pool that presents its TLS options to the host it connects to,
 * and a proxy-environment pool that presents it to the host through the tunnel (`requestTls`) and
 * never to the proxy. The runtime sends a hop through them only on the operation's bound origins,
 * because a client that always presents the certificate presents it to every host (I3).
 */
const clientCertificateStatements = (): readonly Statement[] => {
	/** `parts` are joined: the printer has no nested `+` (printer.ts `check`, `Plus`). */
	const unreadable = arrow(
		[
			stringParam("name"),
			typedParam(fixedIdentifier("parts"), typeReadonlyArray(typeKeyword("string")))
		],
		newExpr(path("UsageError"), [
			obj([
				["message", fn("Arr.join", path("parts"), str(""))],
				["subject", fn("flagSubject", path("name"))]
			])
		])
	)
	const fileNamed = (tail: readonly Expr[]): Expr =>
		fn("unreadable", path("name"), arr([str("the file named by "), path("name"), ...tail]))
	const cannotRead = arrow(
		[],
		fn("unreadable", path("name"), arr([str("cannot read the file named by "), path("name")]))
	)
	const whole = piped(fn("Stream.mapError", fn("fs.stream", path("path")), cannotRead), [
		path("Stream.decodeText"),
		path("Stream.mkString")
	])
	const regularOnly = arrow(
		[param(fixedIdentifier("info"))],
		piped(fn("Match.value", path("info")), [
			fn("Match.when", obj([["type", str("File")]]), arrow([], whole)),
			fn("Match.orElse", arrow([], fn("Effect.fail", fileNamed([str(" is not a regular file")]))))
		])
	)
	const certificateFile = arrow(
		[stringParam("name"), stringParam("path")],
		fn(
			"FileSystem.FileSystem.use",
			arrow(
				[param(fixedIdentifier("fs"))],
				piped(fn("Effect.mapError", fn("fs.stat", path("path")), cannotRead), [
					fn("Effect.flatMap", regularOnly)
				])
			)
		)
	)
	const certificateInit = arrow(
		[
			typedParam(
				fixedIdentifier("scheme"),
				typeRef(fixedIdentifier("Auth"), [fixedMemberName("MutualTlsScheme")])
			)
		],
		piped(fn("Auth.clientCertificatePaths", path("scheme")), [
			fn(
				"Effect.mapError",
				arrow(
					[],
					fn(
						"unreadable",
						path("scheme.certEnv"),
						arr([str("cannot read the setting "), path("scheme.certEnv")])
					)
				)
			),
			fn(
				"Effect.flatMap",
				arrow(
					[param(fixedIdentifier("paths"))],
					eachPresent(
						path("paths"),
						arrow(
							[param(fixedIdentifier("configured"))],
							fn(
								"Auth.readCertificate",
								path("scheme"),
								path("configured"),
								path("certificateFile")
							)
						)
					)
				)
			)
		])
	)
	const perScheme = arrow(
		[param(fixedIdentifier("scheme"))],
		piped(fn("Match.value", path("scheme")), [
			fn("Match.when", obj([["kind", str("mutualTLS")]]), path("certificateInit")),
			fn("Match.orElse", arrow([], path("Effect.succeedNone")))
		])
	)
	const certificateInits = fn(
		"Effect.forEach",
		fn("Rec.values", path("security.schemes")),
		perScheme
	)
	const certified = piped(
		fn(
			"Effect.map",
			path("certificateInits"),
			arrow([param(fixedIdentifier("all"))], fn("Option.firstSomeOf", path("all")))
		),
		[
			fn(
				"Effect.flatMap",
				arrow(
					[param(fixedIdentifier("tls"))],
					eachPresent(
						path("tls"),
						arrow(
							[param(fixedIdentifier("connect"))],
							fn(
								"pathClients",
								obj([["connect", path("connect")]]),
								obj([
									["connect", path("connect")],
									["requestTls", path("connect")]
								])
							)
						)
					)
				)
			)
		]
	)

	return [
		constant("unreadable", unreadable),
		constant("certificateFile", certificateFile),
		constant("certificateInit", certificateInit),
		constant("certificateInits", certificateInits),
		constant("certified", certified)
	]
}

/**
 * How `bin.ts` sends a hop: over the plain pair alone, or also over the certified pair, which a package builds exactly
 * when a planned command uses a `mutualTLS` scheme (the plan's certificates), never for a scheme no command uses.
 */
type Transport = { readonly _tag: "Plain" } | { readonly _tag: "Certified" }

const transportOf = (certificates: readonly PlannedCertificate[]): Transport =>
	Arr.isReadonlyArrayNonEmpty(certificates) ? { _tag: "Certified" } : { _tag: "Plain" }

/**
 * What a transport adds to `bin.ts`: what it builds beside the plain pair, its layer's steps over that (the clients
 * among them), imports and statements.
 */
interface TransportParts {
	readonly clients: (plain: Expr) => Expr
	readonly layer: (clients: Expr) => Expr
	readonly provided: (layer: Expr) => Expr
	readonly effectNames: readonly string[]
	readonly beforeMain: readonly Import[]
	readonly afterMain: readonly Import[]
	readonly statements: readonly Statement[]
}

/**
 * A certified transport reads its certificate files at start-up, so its layer renders a failure itself
 * (`Output.finalCatch`) and needs the platform and the run's credentials; a plain one needs neither.
 */
const transportParts = (config: AuthorConfig, transport: Transport): TransportParts => {
	switch (transport._tag) {
		case "Plain":
			return {
				clients: (plain) => fn("Effect.all", obj([["plain", plain]])),
				layer: (clients) =>
					piped(clients, [
						fn(
							"Effect.map",
							arrow(
								[param(fixedIdentifier("clients"))],
								fn("Client.plainClients", path("clients.plain"))
							)
						)
					]),
				provided: (layer) => layer,
				effectNames: ["Effect", "Layer", "References"],
				beforeMain: [],
				afterMain: [],
				statements: []
			}
		case "Certified":
			return {
				clients: (plain) =>
					fn(
						"Effect.all",
						obj([
							["certified", path("certified")],
							["plain", plain]
						])
					),
				layer: (clients) =>
					piped(clients, [
						fn(
							"Effect.map",
							arrow(
								[param(fixedIdentifier("clients"))],
								fn(
									"Option.match",
									path("clients.certified"),
									obj([
										["onNone", arrow([], fn("Client.plainClients", path("clients.plain")))],
										[
											"onSome",
											arrow(
												[param(fixedIdentifier("certified"))],
												fn("Client.certifiedClients", path("certified"), path("clients.plain"))
											)
										]
									])
								)
							)
						),
						fn("Output.finalCatch", arr([]), obj([["envPrefix", str(envPrefixOf(config))]]))
					]),
				provided: (layer) =>
					piped(layer, [
						fn(
							"Layer.provide",
							fn("Layer.mergeAll", path("NodeServices.layer"), path("Redact.runCredentialsLayer"))
						)
					]),
				effectNames: ["Effect", "FileSystem", "Layer", "Match", "Option", "References", "Stream"],
				beforeMain: [
					renamed("effect", "Array", "Arr"),
					renamed("effect", "Record", "Rec"),
					named("./api/security.ts", ["security"]),
					named("./domain/errors.ts", ["flagSubject", "UsageError"])
				],
				afterMain: [namespace("./runtime/auth.ts", "Auth")],
				statements: clientCertificateStatements()
			}
	}
}

/**
 * `bin.ts` (design 4.1, 4.3): the only emitted module that names the platform, Node. It imports
 * each platform module it uses from that module's own path, never `@effect/platform-node`'s index,
 * which loads every platform module (its Redis client's 647 modules among them) before any command
 * runs. It composes Node's services and the runtime's `Transport`: one Effect undici client per way a hop travels,
 * each over its own connection pool, which the run closes when it ends. `environment` routes a hop
 * from the platform's proxy variables (`EnvHttpProxyAgent`) and `direct` sends it straight to the
 * host, for the runtime's loopback hops (design 6.5 Loopback hosts). Neither pool follows
 * redirects; the runtime's own loop does. With a `mutualTLS` scheme whose files this run
 * configured it also builds the certified pair, whose pools present the certificate to the host and
 * never to a proxy (`clientCertificateStatements`); without one the certified pair is none. Then
 * the client policy (the `User-Agent` name and version), the root's `services` (its servers and
 * security tables, redacted names and stdin claim), the run-scoped `RunCredentials` and
 * `RunRecord` (the error format and retry-hint record) outside the final catch, the runtime
 * presenter with no second formatter, the runtime's built-in flags (`Output.builtIns`: every
 * effect default but `--wizard`, help and version without `-h`/`-v`), logs to stderr and no trace
 * propagation. `runMain` reports no error: the final catch already rendered it.
 */
const binModule = (config: AuthorConfig, transport: Transport): Module => {
	const parts = transportParts(config, transport)
	const pool = (constructor: string) =>
		arrow(
			[
				typedParam(
					fixedIdentifier("options"),
					typeRef(fixedIdentifier(constructor), [fixedMemberName("Options")])
				)
			],
			fn(
				"Effect.acquireRelease",
				fn("Effect.sync", arrow([], newExpr(path(constructor), [path("options")]))),
				arrow([param(fixedIdentifier("pool"))], fn("Effect.promise", arrow([], fn("pool.close"))))
			)
		)
	const clientOver = arrow(
		[typedParam(fixedIdentifier("dispatcher"), typeName(fixedIdentifier("Dispatcher")))],
		fn(
			"Effect.provideService",
			path("NodeHttpClient.makeUndici"),
			path("NodeHttpClient.Dispatcher"),
			path("dispatcher")
		)
	)
	const pathClients = arrow(
		[
			typedParam(
				fixedIdentifier("directOptions"),
				typeRef(fixedIdentifier("Agent"), [fixedMemberName("Options")])
			),
			typedParam(
				fixedIdentifier("environmentOptions"),
				typeRef(fixedIdentifier("EnvHttpProxyAgent"), [fixedMemberName("Options")])
			)
		],
		fn(
			"Effect.all",
			obj([
				["direct", fn("Effect.flatMap", fn("direct", path("directOptions")), path("clientOver"))],
				[
					"environment",
					fn("Effect.flatMap", fn("environment", path("environmentOptions")), path("clientOver"))
				]
			])
		)
	)
	const clients = parts.clients(fn("pathClients", obj([]), obj([])))
	const transportLayer = parts.provided(
		fn("Layer.effect", path("Client.Transport"), parts.layer(clients))
	)
	const clientPolicy = fn(
		"Layer.succeed",
		path("Output.ClientPolicy"),
		obj([
			["binName", str(config.binName)],
			["version", str(config.package.version)]
		])
	)
	const entry = fn(
		"Layer.mergeAll",
		path("NodeServices.layer"),
		path("transport"),
		path("clientPolicy"),
		path("services"),
		path("Redact.runCredentialsLayer"),
		path("Output.runRecordLayer"),
		fn("CliOutput.layerPresenter", path("Output.presenter")),
		fn("CliConfig.layer", obj([["builtIns", path("Output.builtIns")]])),
		fn("Layer.succeed", path("References.LogToStderr"), bool(true)),
		fn("Layer.succeed", path("HttpClient.TracerPropagationEnabled"), bool(false))
	)

	return {
		imports: [
			namespace("@effect/platform-node/NodeHttpClient", "NodeHttpClient"),
			namespace("@effect/platform-node/NodeRuntime", "NodeRuntime"),
			namespace("@effect/platform-node/NodeServices", "NodeServices"),
			named("@effect/platform-node/Undici", ["Agent", "EnvHttpProxyAgent"]),
			namedTypes("@effect/platform-node/Undici", ["Dispatcher"]),
			named("effect", parts.effectNames),
			named("effect/cli", ["CliConfig", "CliOutput"]),
			named("effect/http", ["HttpClient"]),
			...parts.beforeMain,
			named("./cli/root.ts", ["services"]),
			named("./main.ts", ["run"]),
			...parts.afterMain,
			namespace("./runtime/client.ts", "Client"),
			namespace("./runtime/output.ts", "Output"),
			namespace("./runtime/redact.ts", "Redact")
		],
		start: { kind: "program", shebang: fixedShebang("/usr/bin/env node") },
		statements: [
			constant("direct", pool("Agent")),
			constant("environment", pool("EnvHttpProxyAgent")),
			constant("clientOver", clientOver),
			constant("pathClients", pathClients),
			...parts.statements,
			constant("transport", transportLayer),
			constant("clientPolicy", clientPolicy),
			constant("entry", entry),
			{
				_tag: "Expression",
				value: applied(path("run"), [fn("Effect.provide", path("entry"))], "NodeRuntime.runMain", [
					obj([["disableErrorReporting", bool(true)]])
				])
			}
		]
	}
}

/**
 * Emits the generated package's `src/bin.ts` and `src/main.ts` (design 4.1, 4.3), sorted by path.
 * The package version is the `--version` text and the `User-Agent` version; the bin name is the
 * `User-Agent` name. Both print as escaped string literals. `certificates` are the plan's: a
 * command using a `mutualTLS` scheme makes `bin.ts` provide the client certificate. `root` is the
 * shape of the root `cli/root.ts` exports, which `main.ts` runs.
 */
export const emitEntryFiles = (
	config: AuthorConfig,
	certificates: readonly PlannedCertificate[],
	root: RootShape
): Effect.Effect<readonly EmittedFile[], PrinterError> =>
	Effect.all([
		printModule(binModule(config, transportOf(certificates))),
		printModule(mainModule(config, root))
	]).pipe(
		Effect.map(([bin, main]) => [
			{ content: bin, path: "src/bin.ts" },
			{ content: main, path: "src/main.ts" }
		])
	)
