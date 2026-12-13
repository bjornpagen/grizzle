import { Array as Arr, Effect, FileSystem, Option, Path, String as Str } from "effect"
import type { Consumer, Fixture } from "#oracle/corpus.ts"
import {
	fixtureConfigText,
	fixtureInstallationsText,
	fixtureStage
} from "#oracle/corpus/fixture.ts"
import { OracleError, StageBroken } from "#oracle/errors.ts"
import type { Home } from "#oracle/home.ts"
import { hardened, quoted, shell, step } from "#oracle/process.ts"
import { hubOf } from "#oracle/reference.ts"
import { storeLine } from "#oracle/trees.ts"

/** One side of a comparison: the reference or the candidate, the grizzle commit it is and its installed tree. */
export interface Side {
	readonly role: "reference" | "candidate"
	readonly commit: string
	readonly tree: string
}

/**
 * One grizzle configuration of a staged entry, as a side compiles it: its label (its path in the entry, which names it
 * and nothing else), the directory it is run in, its file there, its migrations directory (absolute, as the
 * configuration states it), and the side's `grizzle` bin that runs it.
 */
export interface StagedConfig {
	readonly label: string
	readonly dir: string
	readonly file: string
	readonly migrations: string
	readonly bin: string
}

/** Where a grizzle tree's command line is, relative to the tree. */
const cliPath = "packages/grizzle/src/cli/bin.ts"

/**
 * The side's tree's grizzle command line, which every command a side runs goes through: a tree that holds none (the
 * candidate before v2's command line lands) refuses the stage, naming the commit.
 */
const cliOf = Effect.fn("cliOf")(function* (side: Side, tree: string) {
	const fs = yield* FileSystem.FileSystem
	const bin = `${tree}/${cliPath}`
	if (!(yield* fs.exists(bin))) {
		return yield* new OracleError({
			reason: new StageBroken({
				detail: `the ${side.role}'s tree at ${side.commit} holds no grizzle command line (${cliPath}): the ${side.role} side runs once its tree has one`
			})
		})
	}
	return bin
})

/** The module text that prints the migrations directory of the configuration whose path is its one argument. */
const migrationsScript = `const { pathToFileURL } = await import("node:url")
const config = await import(pathToFileURL(process.argv[1]).href)
process.stdout.write(String(config.default.migrations))`

/**
 * A configuration staged at `dir/file`, its migrations directory read off the configuration itself (its `migrations`
 * setting, resolved against its directory), so each configuration's outputs are exactly its own, wherever several
 * share a directory or nest.
 */
const stagedConfig = Effect.fn("stagedConfig")(function* (
	label: string,
	dir: string,
	file: string,
	bin: string
) {
	const path = yield* Path.Path
	const ran = yield* step(
		`read ${label}'s migrations directory`,
		"node",
		[...hardened, "--input-type=module", "-e", migrationsScript, `${dir}/${file}`],
		{ cwd: dir, env: {} }
	)
	const config: StagedConfig = { label, dir, file, migrations: path.resolve(dir, ran.stdout), bin }
	return config
})

/**
 * A fixture staged for a side: the side's tree copied (a reflink copy where the disk has them) into the run, the
 * fixture's directory copied from the reference's tree into it (so both sides compile the same program), and the
 * corpus's configuration and installations written beside it.
 */
export const stageFixture = Effect.fn("stageFixture")(function* (
	run: string,
	side: Side,
	entry: string,
	fixture: Fixture,
	referenceTree: string
) {
	const fs = yield* FileSystem.FileSystem
	const work = `${run}/${side.role}/tree`
	const dir = `${work}/${fixtureStage(entry)}`
	yield* shell(
		`stage ${entry} for the ${side.role}`,
		`mkdir -p ${quoted(`${run}/${side.role}`)}
cp -a --reflink=auto ${quoted(side.tree)} ${quoted(work)}
rm -rf ${quoted(dir)} && mkdir -p ${quoted(dir)}
cp -a --reflink=auto ${quoted(`${referenceTree}/${fixture.dir}`)}/. ${quoted(dir)}/`,
		{ cwd: run, env: {} }
	)
	yield* fs.writeFileString(`${dir}/grizzle.config.ts`, fixtureConfigText(entry, fixture.program))
	yield* fs.writeFileString(
		`${dir}/installations.ts`,
		fixtureInstallationsText(entry, fixture.program)
	)
	const bin = yield* cliOf(side, work)
	const config = yield* stagedConfig(
		`${fixtureStage(entry)}/grizzle.config.ts`,
		dir,
		"grizzle.config.ts",
		bin
	)
	const staged: ReadonlyArray<StagedConfig> = [config]
	return staged
})

/**
 * The planAdvice a consumer's configurations state where its commit predates the setting: metis's production host's,
 * "absent"; qti-pie's sources are restated whole by the restater, which states its own.
 */
const adviceOf = (consumer: Consumer["consumer"]): string => {
	switch (consumer) {
		case "metis":
			return "absent"
		case "qti-pie":
			return ""
	}
}

/** The marker of the line the consumer's stage prints naming its outermost vendored grizzle. */
const outerMarker = "oracle-outer "

/**
 * A consumer staged for a side: its commit laid out from its hub by the reference's consumer-copy.sh, every submodule
 * at its gitlink; the side's tree laid over each vendored grizzle (its node_modules aside); installed at the consumer's
 * lockfile; restated to the side's public API where the consumer's commit predates a change of it (the reference's
 * restater); and every grizzle configuration it holds outside node_modules and its vendored grizzles listed, each run
 * by its outermost vendored grizzle's bin.
 */
export const stageConsumer = Effect.fn("stageConsumer")(function* (
	home: Home,
	run: string,
	side: Side,
	source: Consumer,
	scripts: string
) {
	const work = `${run}/${side.role}/${source.consumer}`
	const ran = yield* shell(
		`stage ${source.consumer} for the ${side.role}`,
		`mkdir -p ${quoted(`${run}/${side.role}`)}
${quoted(`${scripts}/scripts/consumer-copy.sh`)} ${quoted(hubOf(home.user, source.consumer))} ${source.commit} ${quoted(work)} >&2
cd ${quoted(work)}
grizzles=$(awk '$2 == "grizzle" { print length($1), $1 }' .consumer-gitlinks | sort -n | cut -d" " -f2)
[ -n "$grizzles" ] || { echo "${source.consumer} vendors no grizzle" >&2; exit 3; }
for vendored in $grizzles; do
	rsync -a --delete --exclude=node_modules --exclude=/.oracle-ready --exclude=/.consumer-gitlinks ${quoted(side.tree)}/ "$vendored/" >&2
done
CI=1 pnpm install --frozen-lockfile --prefer-offline >&2
prune=()
for vendored in $grizzles; do prune+=(-path "./$vendored" -prune -o); done
configs=$(find . -name node_modules -prune -o "\${prune[@]}" -type f "(" -name grizzle.config.ts -o -name "grizzle.*.config.ts" ")" -print | cut -c3- | sort)
[ -n "$configs" ] || { echo "${source.consumer} holds no grizzle config" >&2; exit 3; }
. ${quoted(`${scripts}/scripts/consumer-dump/restate.sh`)}
G=$(${storeLine(home)})
case ${quoted(source.consumer)} in
qti-pie) restate ${quoted(work)} ${side.commit} ${source.commit} >&2 ;;
*)
	advice=${quoted(adviceOf(source.consumer))}
	if planAdviceSetting ${side.commit}; then
		while read -r config; do
			grep -q "planAdvice:" "$config" || restateAdvice "$config" "$advice" >&2
		done <<< "$configs"
	fi
	;;
esac
echo "${outerMarker}$(echo "$grizzles" | head -1)"
echo "$configs"`,
		{ cwd: run, env: {} }
	)
	const lines = Arr.filter(Str.split(ran.stdout, "\n"), Str.isNonEmpty)
	const outer = Arr.findFirst(lines, Str.startsWith(outerMarker))
	if (Option.isNone(outer)) {
		return yield* new OracleError({
			reason: new StageBroken({
				detail: `${source.consumer}'s stage for the ${side.role} named no vendored grizzle`
			})
		})
	}
	const bin = yield* cliOf(side, `${work}/${Str.slice(outerMarker.length)(outer.value)}`)
	const staged: ReadonlyArray<StagedConfig> = yield* Effect.forEach(
		Arr.filter(lines, (line) => !Str.startsWith(outerMarker)(line)),
		(path) => {
			const at = Str.lastIndexOf("/")(path)
			return Option.isSome(at)
				? stagedConfig(
						path,
						`${work}/${Str.slice(0, at.value)(path)}`,
						Str.slice(at.value + 1)(path),
						bin
					)
				: stagedConfig(path, work, path, bin)
		}
	)
	return staged
})
