/**
 * Codemod numeric literal rewrites (`scripts/codemod/rewrite.ts`): v1 `Numeric.of`, `Numeric.fromString`, and
 * `Numeric.parse` in host-value positions (outside `Logic.*` operands) must emit TypeScript that type-checks cleanly
 * against Next's `Decimal` / `DecimalRead` API (`Decimal.zero` for zero, narrowed `Decimal` expressions for valid
 * literals, and explicit `numeric_host_value` gap markers for out-of-range/invalid literals and runtime expressions).
 *
 * Oracle: strict `tsc --noEmit` over the rewritten source against `@bjornpagen/grizzle/schema`.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	type PlatformError,
	Stream,
	String as Str
} from "effect"
import { ChildProcess, type ChildProcessSpawner } from "effect/process"
import { noProject } from "#scripts/codemod/project.ts"
import { type Gap, rewrite } from "#scripts/codemod/rewrite.ts"
import { nextSurface } from "#scripts/codemod/surface.ts"
import { treesOf } from "#scripts/codemod/syntax.ts"

const rewriteCases = [
	"Numeric.of(5n) in g.numeric.of type-checks as Decimal",
	"Numeric.of(0n) becomes Decimal.zero and type-checks",
	"Numeric.of(-42n) in g.numeric.of type-checks as Decimal",
	"Numeric.fromString('1.50') in g.numeric.of type-checks as Decimal",
	"Numeric.parse('1e00000000001') in g.numeric.of type-checks as Decimal",
	"Numeric.of(10^131072 literal) emits numeric_host_value gap",
	"Numeric.fromString('NaN') emits numeric_host_value gap",
	"Numeric.parse(raw) runtime expression emits numeric_host_value gap"
] as const
type RewriteCase = (typeof rewriteCases)[number]

interface CaseInput {
	readonly source: string
	readonly expectGap: boolean
	readonly expectSubstring: string
}

const caseInputOf = (c: RewriteCase): CaseInput => {
	switch (c) {
		case "Numeric.of(5n) in g.numeric.of type-checks as Decimal":
			return {
				source: `import * as g from "@bjornpagen/grizzle"\nexport const lit = g.numeric.of(g.Numeric.of(5n))\n`,
				expectGap: false,
				expectSubstring: "g.Decimal.ofInteger(5n)"
			}
		case "Numeric.of(0n) becomes Decimal.zero and type-checks":
			return {
				source: `import * as g from "@bjornpagen/grizzle"\nexport const lit = g.numeric.of(g.Numeric.of(0n))\n`,
				expectGap: false,
				expectSubstring: "g.numeric.of(g.Decimal.zero)"
			}
		case "Numeric.of(-42n) in g.numeric.of type-checks as Decimal":
			return {
				source: `import * as g from "@bjornpagen/grizzle"\nexport const lit = g.numeric.of(g.Numeric.of(-42n))\n`,
				expectGap: false,
				expectSubstring: "g.Decimal.ofInteger(-42n)"
			}
		case "Numeric.fromString('1.50') in g.numeric.of type-checks as Decimal":
			return {
				source: `import * as g from "@bjornpagen/grizzle"\nexport const lit = g.numeric.of(g.Numeric.fromString("1.50"))\n`,
				expectGap: false,
				expectSubstring: 'g.Decimal.fromText("1.50")'
			}
		case "Numeric.parse('1e00000000001') in g.numeric.of type-checks as Decimal":
			return {
				source: `import * as g from "@bjornpagen/grizzle"\nexport const lit = g.numeric.of(g.Numeric.parse("1e00000000001"))\n`,
				expectGap: false,
				expectSubstring: 'g.Decimal.fromText("1e00000000001")'
			}
		case "Numeric.of(10^131072 literal) emits numeric_host_value gap":
			return {
				source: `import * as g from "@bjornpagen/grizzle"\nexport const lit = g.numeric.of(g.Numeric.of(1${Str.repeat(131_072)("0")}n))\n`,
				expectGap: true,
				expectSubstring: "__awaits_numeric_host_value"
			}
		case "Numeric.fromString('NaN') emits numeric_host_value gap":
			return {
				source: `import * as g from "@bjornpagen/grizzle"\nexport const lit = g.numeric.of(g.Numeric.fromString("NaN"))\n`,
				expectGap: true,
				expectSubstring: "__awaits_numeric_host_value"
			}
		case "Numeric.parse(raw) runtime expression emits numeric_host_value gap":
			return {
				source: `import * as g from "@bjornpagen/grizzle"\nexport const make = (raw: string) => g.numeric.of(g.Numeric.parse(raw))\n`,
				expectGap: true,
				expectSubstring: "__awaits_numeric_host_value"
			}
	}
}

const tsconfigOf = (checkout: string): string =>
	`{ "compilerOptions": { "strict": true, "noEmit": true, "module": "nodenext", "moduleResolution": "nodenext", "target": "esnext", "allowImportingTsExtensions": true, "skipLibCheck": true, "exactOptionalPropertyTypes": true, "paths": { "@bjornpagen/grizzle/schema": ["${checkout}/packages/cli/src/schema.ts"], "@bjornpagen/grizzle-schema": ["${checkout}/packages/schema/src/index.ts"], "@bjornpagen/grizzle-text/*": ["${checkout}/packages/text/src/*"] } }, "files": ["case.ts"] }\n`

const diagnosticOf = (line: string): ReadonlyArray<string> => {
	const head = "case.ts("
	const mark = "): error "
	return Option.match(Str.indexOf(mark)(line), {
		onNone: () => [],
		onSome: (at) => (Str.startsWith(head)(line) ? [Str.slice(at + mark.length)(line)] : [])
	})
}

const typecheckSource = (
	checkout: string,
	dir: string,
	code: string
): Effect.Effect<
	ReadonlyArray<string>,
	PlatformError.PlatformError,
	FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner
> =>
	Effect.scoped(
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const work = yield* fs.makeTempDirectory({ directory: dir })
			yield* fs.writeFileString(`${work}/case.ts`, code)
			yield* fs.writeFileString(`${work}/tsconfig.json`, tsconfigOf(checkout))
			const child = yield* ChildProcess.make(
				`${checkout}/node_modules/.bin/tsc`,
				["-p", "tsconfig.json"],
				{
					cwd: work,
					stdin: "ignore",
					stderr: "ignore"
				}
			)
			const lines = yield* child.stdout.pipe(
				Stream.decodeText,
				Stream.splitLines,
				Stream.runCollect
			)
			return Arr.flatMap(Arr.fromIterable(lines), diagnosticOf)
		})
	)

const rewriteOne = (
	source: string
): { readonly code: string; readonly gaps: ReadonlyArray<Gap> } => {
	const file = "case.ts"
	const parsed = treesOf([{ file, text: source }])[0]
	const program = parsed?.tree
	assert.ok(program !== undefined, "parsed AST for case.ts")
	const result = rewrite(
		file,
		source,
		program,
		nextSurface,
		noProject,
		new Map(),
		new Map(),
		new Map()
	)
	return { code: result.code, gaps: result.gaps }
}

export const codemodNumericHostRewritesTypecheckOrEmitGap = property.exhaust(
	finite((source) => source.draw(element(rewriteCases))),
	{
		needs: { checkout: Checkout.dir, dir: Scratch.dir },
		situations: [...rewriteCases] satisfies ReadonlyArray<Reached<RewriteCase>>,
		check:
			({ checkout, dir }, c: Case<RewriteCase>) =>
			(which) =>
				Effect.gen(function* () {
					const checkoutRoot = yield* checkout
					const scratch = yield* dir
					const spec = caseInputOf(which)
					const { code, gaps } = rewriteOne(spec.source)
					assert.ok(
						Str.includes(spec.expectSubstring)(code),
						`${which}: expected ${spec.expectSubstring} in rewritten:\n${code}`
					)
					if (spec.expectGap) {
						assert.ok(gaps.length > 0, `${which}: emits a gap`)
						assert.ok(
							Arr.some(gaps, (g0) => g0.awaits === "numeric_host_value"),
							`${which}: gap awaits numeric_host_value`
						)
					} else {
						assert.deepEqual(gaps, [], `${which}: no gaps`)
						const diagnostics = yield* Effect.orDie(typecheckSource(checkoutRoot, scratch, code))
						assert.deepEqual(
							diagnostics,
							[],
							`${which}: rewritten output type-checks cleanly:\n${code}`
						)
					}
					c.note(which)
				}),
		oracle: {
			kind: "specification",
			name: "strict tsc over codemod output against @bjornpagen/grizzle/schema Decimal"
		},
		box: "v1 Numeric.of/fromString/parse with integer, zero, negative, fractional, exponent, overflowing, invalid, and dynamic arguments",
		kept: [],
		kills: [
			{
				file: "scripts/codemod/rewrite.ts",
				original:
					'const narrowCall = (ctor: "ofInteger" | "fromText", rawArg: string): string =>\n\t\t\t\t`((r) => { if (r.tag === "Refused") { throw new RangeError(r.fault) } return r.value })(${G}.Decimal.${ctor}(${rawArg}))`',
				replacement:
					'const narrowCall = (ctor: "ofInteger" | "fromText", rawArg: string): string =>\n\t\t\t\t`${G}.Decimal.${ctor}(${rawArg})`',
				why: "Leaving DecimalRead unnarrowed fails strict tsc with TS2345 on g.numeric.of(...)."
			},
			{
				file: "scripts/codemod/rewrite.ts",
				original:
					'\t\t\t\tif (read.tag === "Refused") {\n\t\t\t\t\tgap(call, key)\n\t\t\t\t\treturn true\n\t\t\t\t}\n\t\t\t\tms.overwrite(\n\t\t\t\t\tcall.start,\n\t\t\t\t\tcall.end,\n\t\t\t\t\tread.value === Decimal.zero ? `${G}.Decimal.zero` : narrowCall("ofInteger", original(arg))\n\t\t\t\t)',
				replacement:
					'\t\t\t\tms.overwrite(\n\t\t\t\t\tcall.start,\n\t\t\t\t\tcall.end,\n\t\t\t\t\tread.tag === "Read" && read.value === Decimal.zero ? `${G}.Decimal.zero` : narrowCall("ofInteger", original(arg))\n\t\t\t\t)',
				why: "An out-of-range bigint literal emits a runtime throw instead of a numeric_host_value gap."
			},
			{
				file: "scripts/codemod/rewrite.ts",
				original:
					'\t\t\t\tif (read.tag === "Refused") {\n\t\t\t\t\tgap(call, key)\n\t\t\t\t\treturn true\n\t\t\t\t}\n\t\t\t\tms.overwrite(\n\t\t\t\t\tcall.start,\n\t\t\t\t\tcall.end,\n\t\t\t\t\tread.value === Decimal.zero ? `${G}.Decimal.zero` : narrowCall("fromText", original(arg))\n\t\t\t\t)',
				replacement:
					'\t\t\t\tms.overwrite(\n\t\t\t\t\tcall.start,\n\t\t\t\t\tcall.end,\n\t\t\t\t\tread.tag === "Read" && read.value === Decimal.zero ? `${G}.Decimal.zero` : narrowCall("fromText", original(arg))\n\t\t\t\t)',
				why: "An invalid string literal emits a runtime throw instead of a numeric_host_value gap."
			}
		]
	}
)
