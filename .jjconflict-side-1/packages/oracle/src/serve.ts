import { Array as Arr, Effect, FileSystem, Option, Stream, String as Str } from "effect"
import { ChildProcess } from "effect/process"
import { candidateHostText, referenceAgentText } from "#oracle/agent.ts"
import { OracleError, RunBroken } from "#oracle/errors.ts"
import type { Side, PreparedConfig } from "#oracle/prepare.ts"
import { checked, hardened } from "#oracle/process.ts"

/** One login a side's test host answers for: its HTTP endpoints' base and its MCP endpoints' base. */
interface HostedLogin {
	readonly login: string
	readonly http: string
	readonly mcp: string
}

/** Where a side's test host answers: every login it answers for, in the order it printed them. */
export interface Hosted {
	readonly logins: readonly [HostedLogin, ...ReadonlyArray<HostedLogin>]
}

/** The HTTP base serving a path `/<login>/<role>/<program>`: its login's, else the first login's. */
export const httpFor = (hosted: Hosted, path: string): string => {
	const login = Arr.getUnsafe(Str.split(path, "/"), 1)
	return Arr.findFirst(hosted.logins, (entry) => entry.login === login).pipe(
		Option.map((entry) => entry.http),
		Option.getOrElse(() => hosted.logins[0].http)
	)
}

/** The module text that prints, a line each, the schema modules of the v2 configuration whose path is its one argument. */
const modulesScript = `const { pathToFileURL } = await import("node:url")
const config = await import(pathToFileURL(process.argv[1]).href)
process.stdout.write(config.default.modules.join("\\n"))`

/** The line a test host prints for each login it answers for, and the line it prints once it answers for them all. */
const listeningMarker = "listening "
const readyLine = "ready"

/**
 * A side's test host for one prepared configuration, serving the database the configuration file `file` beside it
 * connects to (`at`, as the cluster's owner), for the scope: the reference's is v1's runtime under the oracle's agent
 * (agent.ts), the candidate's the oracle's host over the candidate's own edge (agent.ts candidateHostText); each is
 * killed when the scope closes. Its logins are returned once it prints that it is ready; a host that exits first, or
 * serves no login, refuses the run.
 */
export const serve = Effect.fn("serve")(function* (
	side: Side,
	config: PreparedConfig,
	file: string,
	at: {
		readonly socket: string
		readonly port: number
		readonly database: string
		readonly user: string
	}
) {
	const fs = yield* FileSystem.FileSystem
	if (side.cli === "v1") {
		yield* fs.writeFileString(`${config.dir}/oracle-agent.ts`, referenceAgentText)
	} else {
		const modules = yield* checked(
			`read ${config.label}'s schema modules`,
			"node",
			[...hardened, "--input-type=module", "-e", modulesScript, `${config.dir}/${config.file}`],
			{ cwd: config.dir, env: {} }
		)
		yield* fs.writeFileString(
			`${config.dir}/oracle-host.ts`,
			candidateHostText(config.grizzle, Arr.filter(Str.split(modules.stdout, "\n"), Str.isNonEmpty))
		)
	}
	const args =
		side.cli === "v1"
			? [...hardened, `${config.dir}/oracle-agent.ts`, `${config.dir}/${file}`]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
			: [
					...hardened,
					`${config.dir}/oracle-host.ts`,
					at.socket,
					String(at.port),
					at.database,
					at.user
				]
=======
			: [...hardened, `${config.dir}/oracle-host.ts`, at.socket, String(at.port), at.database]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
			: [...hardened, `${config.dir}/oracle-host.ts`, at.socket, String(at.port), at.database]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			: [...hardened, `${config.dir}/oracle-host.ts`, at.socket, String(at.port), at.database]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			: [...hardened, `${config.dir}/oracle-host.ts`, at.socket, String(at.port), at.database]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	const handle = yield* ChildProcess.make("node", args, {
		cwd: config.dir,
		extendEnv: true,
		stdin: "ignore",
		stderr: "inherit"
	})
	const lines = yield* handle.stdout.pipe(
		Stream.decodeText,
		Stream.splitLines,
		Stream.takeUntil((line) => line === readyLine),
		Stream.runCollect
	)
	const listening: ReadonlyArray<string> = Arr.filter(lines, (line) =>
		Str.startsWith(listeningMarker)(line)
	)
	const logins = Arr.flatMap(listening, (line) => {
		const words = Str.split(Str.slice(listeningMarker.length)(line), " ")
		const [login, http, mcp] = words
		return http !== undefined && mcp !== undefined && words.length === 3
			? [{ login, http, mcp }]
			: []
	})
	if (!Arr.some(lines, (line) => line === readyLine) || !Arr.isReadonlyArrayNonEmpty(logins)) {
		return yield* new OracleError({
			reason: new RunBroken({
				detail: `the ${side.role}'s test host for ${config.label} ended without serving`
			})
		})
	}
	const hosted: Hosted = { logins }
	return hosted
})
