import { Array as Arr, Effect, FileSystem, Option, Path, String as Str } from "effect"
import { storeLine } from "#oracle/checkouts.ts"
import type { Consumer, Fixture, Generated } from "#oracle/corpus.ts"
import {
	fixtureConfigText,
	fixtureInstallationsText,
	fixtureDirectory
} from "#oracle/corpus/fixture.ts"
import { generatedProgramText } from "#oracle/corpus/generated.ts"
import { OracleError, RunBroken } from "#oracle/errors.ts"
import type { Home } from "#oracle/home.ts"
import { hardened, quoted, shell, checked } from "#oracle/process.ts"
import { hubOf } from "#oracle/reference.ts"

/**
 * One side of a comparison: the reference or the candidate, the grizzle commit it is, its installed checkout, and which
 * command line its checkout holds: v1's (`grizzle generate` drafts migrations, `drift` and `plan` check a database, the
 * oracle's agent serves it) or v2's (`grizzle migrate new` drafts, `grizzle generate` writes the generated modules,
 * `grizzle serve` serves it).
 */
export interface Side {
	readonly role: "reference" | "candidate"
	readonly commit: string
	readonly checkout: string
	readonly cli: "v1" | "v2"
}

/** Where each command line lives in a grizzle checkout. */
const cliPaths = { v1: "packages/grizzle/src/cli/bin.ts", v2: "packages/cli/src/bin.ts" } as const

/** A side of a checkout, its command line read off the checkout; a checkout that holds neither refuses, naming the commit. */
export const sideOf = Effect.fn("sideOf")(function* (
	role: Side["role"],
	commit: string,
	checkout: string
) {
	const fs = yield* FileSystem.FileSystem
	const v1 = yield* fs.exists(`${checkout}/${cliPaths.v1}`)
	const v2 = yield* fs.exists(`${checkout}/${cliPaths.v2}`)
	if (v1 === v2) {
		return yield* new OracleError({
			reason: new RunBroken({
				detail: `the ${role}'s checkout at ${commit} holds ${v1 ? "both command lines" : "no grizzle command line"} (${cliPaths.v1}, ${cliPaths.v2})`
			})
		})
	}
	const side: Side = { role, commit, checkout, cli: v1 ? "v1" : "v2" }
	return side
})

/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * The inputs a side compiles: every corpus entry is written in v1's API, so a v2 side has none until the snapshot
 * importer writes each entry's v2 form; it refuses the preparation, naming the entry.
=======
 * The inputs a side compiles from an entry itself: every corpus entry is written in v1's API, so only a v1 side
 * compiles it; a v2 side compiles the reference's import of it (import/candidate.ts prepareImported), and a
 * preparation of the entry itself for it refuses, naming the entry.
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
 * The inputs a side compiles from an entry itself: every corpus entry is written in v1's API, so only a v1 side
 * compiles it; a v2 side compiles the reference's import of it (import/candidate.ts prepareImported), and a
 * preparation of the entry itself for it refuses, naming the entry.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * The inputs a side compiles from an entry itself: every corpus entry is written in v1's API, so only a v1 side
 * compiles it; a v2 side compiles the reference's import of it (import/candidate.ts prepareImported), and a
 * preparation of the entry itself for it refuses, naming the entry.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * The inputs a side compiles from an entry itself: every corpus entry is written in v1's API, so only a v1 side
 * compiles it; a v2 side compiles the reference's import of it (import/candidate.ts prepareImported), and a
 * preparation of the entry itself for it refuses, naming the entry.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
const v1Inputs = (side: Side, entry: string) =>
	side.cli === "v1"
		? Effect.void
		: Effect.fail(
				new OracleError({
					reason: new RunBroken({
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
						detail: `the ${side.role} (v2, ${side.commit}) has no inputs for ${entry}: the snapshot importer writes each entry's v2 form`
=======
						detail: `the ${side.role} (v2, ${side.commit}) compiles ${entry} from the reference's import of it (prepareImported), never the entry itself`
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
						detail: `the ${side.role} (v2, ${side.commit}) compiles ${entry} from the reference's import of it (prepareImported), never the entry itself`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						detail: `the ${side.role} (v2, ${side.commit}) compiles ${entry} from the reference's import of it (prepareImported), never the entry itself`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
						detail: `the ${side.role} (v2, ${side.commit}) compiles ${entry} from the reference's import of it (prepareImported), never the entry itself`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					})
				})
			)

/**
 * One grizzle configuration of a prepared entry, as a side compiles it: its label (its path in the entry, which names it
 * and nothing else), the directory it is run in, its file there, its migrations directory (absolute, as the
 * configuration states it), and the side's `grizzle` bin that runs it.
 */
export interface PreparedConfig {
	readonly label: string
	readonly dir: string
	readonly file: string
	readonly migrations: string
	readonly bin: string
	/** The side's grizzle as the preparation laid it out (its own checkout, or the consumer's vendored grizzle). */
	readonly grizzle: string
}

/** The side's command line in a laid-out checkout (its own, or the vendored grizzle a consumer's preparation laid it over). */
const cliOf = (side: Side, checkout: string): string => `${checkout}/${cliPaths[side.cli]}`

/** The module text that prints the migrations directory of the configuration whose path is its one argument. */
const migrationsScript = `const { pathToFileURL } = await import("node:url")
const config = await import(pathToFileURL(process.argv[1]).href)
process.stdout.write(String(config.default.migrations))`

/**
 * A configuration prepared at `dir/file`, its migrations directory read off a v1 configuration itself (its
 * `migrations` setting, resolved against its directory), a v2 configuration's always `migrations/` beside it, so each configuration's outputs are exactly its own, wherever several
 * share a directory or nest.
 */
const preparedConfig = Effect.fn("preparedConfig")(function* (
	side: Side,
	label: string,
	dir: string,
	file: string,
	bin: string,
	grizzle: string
) {
	const path = yield* Path.Path
	const migrations =
		side.cli === "v1"
			? (yield* checked(
					`read ${label}'s migrations directory`,
					"node",
					[...hardened, "--input-type=module", "-e", migrationsScript, `${dir}/${file}`],
					{ cwd: dir, env: {} }
				)).stdout
			: "migrations"
	const config: PreparedConfig = {
		label,
		dir,
		file,
		migrations: path.resolve(dir, migrations),
		bin,
		grizzle
	}
	return config
})

/**
 * A fixture prepared for a side: the side's checkout copied (a reflink copy where the disk has them) into the run, the
 * fixture's directory copied from the reference's checkout into it (so both sides compile the same program), and the
 * corpus's configuration and installations written beside it.
 */
export const prepareFixture = Effect.fn("prepareFixture")(function* (
	run: string,
	side: Side,
	entry: string,
	fixture: Fixture,
	referenceCheckout: string
) {
	yield* v1Inputs(side, entry)
	const fs = yield* FileSystem.FileSystem
	const work = `${run}/${side.role}/checkout`
	const dir = `${work}/${fixtureDirectory(entry)}`
	yield* shell(
		`preparation ${entry} for the ${side.role}`,
		`mkdir -p ${quoted(`${run}/${side.role}`)}
cp -a --reflink=auto ${quoted(side.checkout)} ${quoted(work)}
rm -rf ${quoted(dir)} && mkdir -p ${quoted(dir)}
cp -a --reflink=auto ${quoted(`${referenceCheckout}/${fixture.dir}`)}/. ${quoted(dir)}/`,
		{ cwd: run, env: {} }
	)
	yield* fs.writeFileString(`${dir}/grizzle.config.ts`, fixtureConfigText(entry, fixture.program))
	yield* fs.writeFileString(
		`${dir}/installations.ts`,
		fixtureInstallationsText(entry, fixture.program)
	)
	const bin = cliOf(side, work)
	const config = yield* preparedConfig(
		side,
		`${fixtureDirectory(entry)}/grizzle.config.ts`,
		dir,
		"grizzle.config.ts",
		bin,
		work
	)
	const prepared: ReadonlyArray<PreparedConfig> = [config]
	return prepared
})

/**
 * A generated corpus prepared for a side: the side's checkout copied into the run, and each seed's program
 * (corpus/generated.ts) written as a configuration of its own under `test/oracle-corpus/<entry>/seed-<n>/`, so its
 * `@bjornpagen/grizzle` resolves in the side's checkout.
 */
export const prepareGenerated = Effect.fn("prepareGenerated")(function* (
	run: string,
	side: Side,
	entry: string,
	source: Generated
) {
	yield* v1Inputs(side, entry)
	const fs = yield* FileSystem.FileSystem
	const work = `${run}/${side.role}/checkout`
	yield* shell(
		`prepare ${entry} for the ${side.role}`,
		`mkdir -p ${quoted(`${run}/${side.role}`)}
cp -a --reflink=auto ${quoted(side.checkout)} ${quoted(work)}`,
		{ cwd: run, env: {} }
	)
	const bin = cliOf(side, work)
	return yield* Effect.forEach(source.seeds, (seed) =>
		Effect.gen(function* () {
			const label = `${fixtureDirectory(entry)}/seed-${String(seed)}/grizzle.config.ts`
			const dir = `${work}/${fixtureDirectory(entry)}/seed-${String(seed)}`
			yield* fs.makeDirectory(dir, { recursive: true })
			yield* fs.writeFileString(`${dir}/grizzle.config.ts`, generatedProgramText(seed))
			return yield* preparedConfig(side, label, dir, "grizzle.config.ts", bin, work)
		})
	)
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

/** The marker of the line the consumer's preparation prints naming its outermost vendored grizzle. */
const outerMarker = "oracle-outer "

/**
 * A consumer prepared for a side: its commit laid out from its hub by the reference's consumer-copy.sh, every submodule
 * at its gitlink; the side's checkout laid over each vendored grizzle (its node_modules aside); installed at the consumer's
 * lockfile; restated to the side's public API where the consumer's commit predates a change of it (the reference's
 * restater); and every grizzle configuration it holds outside node_modules and its vendored grizzles listed, each run
 * by its outermost vendored grizzle's bin.
 */
export const prepareConsumer = Effect.fn("prepareConsumer")(function* (
	home: Home,
	run: string,
	side: Side,
	source: Consumer,
	scripts: string
) {
	yield* v1Inputs(side, source.consumer)
	const work = `${run}/${side.role}/${source.consumer}`
	const ran = yield* shell(
		`preparation ${source.consumer} for the ${side.role}`,
		`mkdir -p ${quoted(`${run}/${side.role}`)}
${quoted(`${scripts}/scripts/consumer-copy.sh`)} ${quoted(hubOf(home.user, source.consumer))} ${source.commit} ${quoted(work)} >&2
cd ${quoted(work)}
grizzles=$(awk '$2 == "grizzle" { print length($1), $1 }' .consumer-gitlinks | sort -n | cut -d" " -f2)
[ -n "$grizzles" ] || { echo "${source.consumer} vendors no grizzle" >&2; exit 3; }
for vendored in $grizzles; do
	rsync -a --delete --exclude=node_modules --exclude=/.oracle-ready --exclude=/.consumer-gitlinks ${quoted(side.checkout)}/ "$vendored/" >&2
done
CI=1 pnpm install --frozen-lockfile --prefer-offline >&2
prune=()
for vendored in $grizzles; do prune+=(-path "./$vendored" -prune -o); done
configs=$(find . -name node_modules -prune -o "\${prune[@]}" -type f "(" -name grizzle.config.ts -o -name "grizzle.*.config.ts" ")" -print | cut -c3- | sort)
[ -n "$configs" ] || { echo "${source.consumer} holds no grizzle config" >&2; exit 3; }
. ${quoted(`${scripts}/scripts/consumer-dump/restate.sh`)}
G=$(${storeLine(home)})
case ${quoted(source.consumer)} in
qti-pie) (set +eo pipefail; restate ${quoted(work)} ${side.commit} ${source.commit}) >&2 || { echo "RESTATE-FAILED ${source.consumer}" >&2; exit 5; } ;;
*)
	advice=${quoted(adviceOf(source.consumer))}
	if (set +eo pipefail; planAdviceSetting ${side.commit}); then
		while read -r config; do
			grep -q "planAdvice:" "$config" || {
				perl -pi -e 's/^(\\s*)(rolePrefixBytes(?:: .*)?,)$/$1$2\\n$1planAdvice: "'"$advice"'",/' "$config"
				grep -q 'planAdvice: "'"$advice"'",' "$config" || { echo "RESTATE-FAILED $config: no rolePrefixBytes line (written out or shorthand) to state planAdvice after" >&2; exit 5; }
			}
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
			reason: new RunBroken({
				detail: `${source.consumer}'s preparation for the ${side.role} named no vendored grizzle`
			})
		})
	}
	const vendored = `${work}/${Str.slice(outerMarker.length)(outer.value)}`
	const bin = cliOf(side, vendored)

	const prepared: ReadonlyArray<PreparedConfig> = yield* Effect.forEach(
		Arr.filter(lines, (line) => !Str.startsWith(outerMarker)(line)),
		(path) => {
			const at = Str.lastIndexOf("/")(path)
			return Option.isSome(at)
				? preparedConfig(
						side,
						path,
						`${work}/${Str.slice(0, at.value)(path)}`,
						Str.slice(at.value + 1)(path),
						bin,
						vendored
					)
				: preparedConfig(side, path, work, path, bin, vendored)
		}
	)
	return prepared
})
