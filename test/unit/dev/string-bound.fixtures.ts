/**
 * What string-bound.test.ts reads: every Idris module of the compiler (compiler/src/**.idr), and
 * the stringly typed positions and raw-Nat id aliases each holds.
 *
 * A String-typed position is a `String` token of a module's code: with every comment (`--`, `|||`, `{- -}`) and every
 * string and character literal taken out, each `String` that is no part of a qualified name (`Data.String`,
 * `String.length`) and stands on no `import` or `module` line. In Idris the token names the type, so each stands where
 * a field, a parameter, a result or an argument of a type (`List String`, `Either String a`) is typed by text: a name,
 * a column or SQL held as String where an indexed value would be the proof. This is N-SWEEP's census
 * (~/.cache/grizzle/research/N-SWEEP/strdecl.sh) read as a lexer reads it, every type position counted rather than the
 * shapes its patterns listed, so no spelling (`Maybe String`, `SortedMap String v`) escapes it.
 *
 * A raw-Nat id alias is a definition whose whole body is `Nat` (`NodeId = Nat`): an identity by a bare number, which
 * no bound ties to what it numbers, where a bounded index (`Fin n`, a slot of the checked schema) would be the proof.
 */
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import { directoryEntries, fileText, joinPath, repoRoot } from "#test/support/files.ts"

/** Every Idris module of the compiler, by its path from the repository's root, sorted. */
export const compilerModulesItems: ReadonlyArray<string> = await Effect.map(
	directoryEntries(`${repoRoot}compiler/src`),
	(entries) =>
		Arr.sort(
			Arr.map(Arr.filter(entries, Str.endsWith(".idr")), (entry) => `compiler/src/${entry}`),
			Str.Order
		)
).pipe(Effect.runPromise)

/**
 * An Idris module's text read as its lexer reads it, one token at a time: a comment or a literal, captured as its first group,
 * or a run of code. A comment is a block (`{- -}`; the compiler nests none), a line's `--` run of dashes followed by no
 * operator character (`-->` is an operator), or a `|||` documentation line; a literal is a string (`"""` or `"`, its
 * escapes skipped) or a character after no identifier's character (`x'` is a prime).
 */
const token = regex(
	'(?<hidden>\\{-[\\s\\S]*?-\\}|--+(?!-)(?![:!#$%&*+./<=>?@\\\\^|~])[^\\n]*|(?<=^[ \\t]*)\\|\\|\\|[^\\n]*|"""[\\s\\S]*?"""|"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"|(?<![A-Za-z0-9_\'])\'(?:\\\\[^\'\\n]+|\\\\\'|[^\\\\\'\\n])\')|[^{\\-|"\']+|[\\s\\S]',
	"gm"
)

/**
 * The code of an Idris module: every comment and every string and character literal blanked to spaces, each newline
 * kept, so each line of the code is the same line of the module.
 */
const codeOf = (text: string): string =>
	Arr.join(
		Arr.map(Arr.fromIterable(Str.matchAll(token)(text)), (match) =>
			match[1] === undefined ? match[0] : Str.replace(regex("[^\\n]", "g"), " ")(match[0])
		),
		""
	)

/** A site the census counts: its module, its 1-based line, and the code of that line. */
export interface Site {
	readonly file: string
	readonly line: number
	readonly code: string
}

/** Each site of a module's code: a match of `pattern` on a line `counted` admits, once per match. */
const sitesIn = (
	file: string,
	text: string,
	pattern: RegExp,
	counted: (code: string) => boolean
): ReadonlyArray<Site> =>
	Arr.flatMap(Str.split(codeOf(text), "\n"), (code, index) =>
		counted(code)
			? Arr.map(Arr.fromIterable(Str.matchAll(pattern)(code)), () => ({
					file,
					line: index + 1,
					code: Str.trim(code)
				}))
			: []
	)

/** `String`, no part of a qualified name: no `.` joins it to a name before or after it. */
const stringToken = regex("(?<![A-Za-z0-9_'.])String(?![A-Za-z0-9_'])(?!\\.[A-Za-z_])", "g")

/** A line that only names modules: an import or the module's own header. */
const namesModules = (code: string): boolean =>
	regex("^\\s*(public\\s+)?(import|module)\\s").test(code)

/** A definition whose whole body is `Nat`. */
const natAlias = regex("^\\s*[A-Z][A-Za-z0-9_']*\\s*=\\s*Nat\\s*$", "g")

/** Every String-typed position of `text`, the module at `file`. */
export const stringPositionsIn = (file: string, text: string): ReadonlyArray<Site> =>
	sitesIn(file, text, stringToken, (code) => !namesModules(code))

/** Every raw-Nat id alias of `text`, the module at `file`. */
export const natIdAliasesIn = (file: string, text: string): ReadonlyArray<Site> =>
	sitesIn(file, text, natAlias, () => true)

/** The text of the module `file` as the checkout at `checkout` holds it. */
export const moduleText = (checkout: string, file: string) => fileText(joinPath(checkout, file))

/**
 * The String-typed positions each module of the compiler holds, measured at next 113b0dd4 on 2026-12-14, which the
 * refactor lanes cut to zero, the core (Types, Desc, Logical, Check, Plan, Sql, Scalar) first. A bound only ever goes
 * down, and a landing that cuts sites lowers its module's bound in the same commit; a module absent holds none, and at
 * zero its entry goes. A module renamed takes its entry with it. A bound may stand as a floor where the lead rules the
 * module a printer of text or its text checked: Lower/Prepared's 3, the psql proof script's lines from Stmt's own text;
 * Desc/Wire/Spec's 22, its literal-checked constructors and doc lines; Desc/Separator's 2, one separator's text (a
 * Char would need a pack/unpack axiom); Desc/Canonical's 33, Grizzle.Json's String member keys until a typed JsonKey
 * lands (its own lane) (15 Dec).
 *
 * Refusal.idr's bound rose with Unimplemented (R7 UNIMPL): its arms name what the sites still hold only as String,
 * boundary names awaiting SCHEMA-ENV's indices: an attribute (KeyOverFloat: KeySize; ComputedTypeInDerived: Edsl.Rule),
 * a function (CallWhereConcurrencyProofReads: Analysis.Catalogue; CallRead: Plan.Rel; ComputedUnprovedPrecondition:
 * Check.Schema.Computed), a reader entry (ReaderEntryTooWide: Ddl.Reader), a login (LoginRepeated: Compile.Pipeline), a
 * wire kind (ClaimOfNonScalarType, PageOrderOfNonScalar: Lower.Program, Emit.Codecs) and a claim's record, a renamed
 * column (ApplyingColumnRename: Migrate.Auth), an installed object's key parts (ChangingInstalled, ReplacingInstalled,
 * DroppingRetainedDependency, UnsafeStatement: Migrate.Draft, Ddl.Key) and a generation conflict's relations
 * (BesideConflict: Analysis.Robust).
 */
export const stringPositionBounds: ReadonlyMap<string, number> = new Map([
<<<<<<< a1bf98ddf84faa9291886a40a9ccc64af4766843
	["compiler/analysis/src/Grizzle/Access/ErrorChannel.idr", 20],
	["compiler/analysis/src/Grizzle/Access/ReadWrite.idr", 1],
	["compiler/analysis/src/Grizzle/Access/Terms.idr", 6],
	["compiler/analysis/src/Grizzle/Analysis/Bounds.idr", 4],
	["compiler/analysis/src/Grizzle/Analysis/Bounds/Term.idr", 2],
	["compiler/analysis/src/Grizzle/Analysis/Catalogue.idr", 13],
	["compiler/analysis/src/Grizzle/Analysis/Closure.idr", 3],
	["compiler/analysis/src/Grizzle/Analysis/Cover.idr", 1],
	["compiler/analysis/src/Grizzle/Analysis/Entails.idr", 4],
	["compiler/analysis/src/Grizzle/Analysis/Index.idr", 1],
	["compiler/analysis/src/Grizzle/Analysis/LockId.idr", 2],
	["compiler/analysis/src/Grizzle/Analysis/Robust.idr", 1],
	["compiler/analysis/src/Grizzle/Analysis/SummaryGraph.idr", 2],
	["compiler/compile/src/Grizzle/Compile/Answer.idr", 13],
	["compiler/compile/src/Grizzle/Compile/Cli.idr", 15],
	["compiler/compile/src/Grizzle/Compile/Order.idr", 9],
	["compiler/compile/src/Grizzle/Compile/Pipeline.idr", 7],
	["compiler/compile/src/Main.idr", 3],
	["compiler/core/src/Grizzle/Base/Bytes.idr", 6],
<<<<<<< c83d9c0a332eb70feda55b16b6fbcf495975e1a4
<<<<<<< 54e92009e35794fd20c088d53537146b011776c1
=======
>>>>>>> ef716beba05743d5e764c39ca41045466f9b7b60
	["compiler/core/src/Grizzle/Desc/Ast.idr", 33],
	["compiler/core/src/Grizzle/Desc/Canonical.idr", 21],
	["compiler/core/src/Grizzle/Desc/Decode.idr", 14],
	["compiler/core/src/Grizzle/Desc/Encode.idr", 9],
	["compiler/core/src/Grizzle/Desc/History.idr", 1],
	["compiler/core/src/Grizzle/Desc/Spec.idr", 26],
<<<<<<< c83d9c0a332eb70feda55b16b6fbcf495975e1a4
=======
	["compiler/core/src/Grizzle/Desc/Ast.idr", 24],
	["compiler/core/src/Grizzle/Desc/Canonical.idr", 33],
	["compiler/core/src/Grizzle/Desc/Decode.idr", 14],
	["compiler/core/src/Grizzle/Desc/Encode.idr", 9],
	["compiler/core/src/Grizzle/Desc/History.idr", 1],
	["compiler/core/src/Grizzle/Desc/Separator.idr", 2],
	["compiler/core/src/Grizzle/Desc/Spec.idr", 11],
>>>>>>> 11c448151cafbcaf08ee0862f5bf6e790b593101
=======
>>>>>>> ef716beba05743d5e764c39ca41045466f9b7b60
	["compiler/core/src/Grizzle/Desc/Wire/Read.idr", 15],
	["compiler/core/src/Grizzle/Desc/Wire/Spec.idr", 22],
	["compiler/core/src/Grizzle/Desc/Wire/Write.idr", 2],
	["compiler/core/src/Grizzle/Doc.idr", 7],
	["compiler/core/src/Grizzle/Doc/Prose.idr", 1],
	["compiler/core/src/Grizzle/Encoding/Nfc.idr", 8],
	["compiler/core/src/Grizzle/Encoding/Sha256.idr", 5],
	["compiler/core/src/Grizzle/Encoding/Text.idr", 4],
	["compiler/core/src/Grizzle/Encoding/UnicodeTables.idr", 6],
	["compiler/core/src/Grizzle/Json.idr", 28],
	["compiler/core/src/Grizzle/PgAxiom.idr", 29],
	["compiler/core/src/Grizzle/PgText.idr", 3],
	["compiler/core/src/Grizzle/Refusal.idr", 92],
	["compiler/core/src/Grizzle/Refusal/Format.idr", 4],
	["compiler/core/src/Grizzle/Regex/Ir.idr", 1],
	["compiler/core/src/Grizzle/Regex/Source.idr", 1],
	["compiler/core/src/Grizzle/TypeSpelling.idr", 8],
	["compiler/core/src/Grizzle/Types/Base.idr", 14],
	["compiler/core/src/Grizzle/UserName.idr", 7],
	["compiler/core/src/Grizzle/UserName/Literal.idr", 1],
	["compiler/ddl/src/Grizzle/Ddl/Access.idr", 1],
	["compiler/ddl/src/Grizzle/Ddl/Alter.idr", 9],
	["compiler/ddl/src/Grizzle/Ddl/Codec.idr", 14],
	["compiler/ddl/src/Grizzle/Ddl/CodecRead.idr", 10],
	["compiler/ddl/src/Grizzle/Ddl/ConstraintName.idr", 1],
	["compiler/ddl/src/Grizzle/Ddl/Functions.idr", 1],
	["compiler/ddl/src/Grizzle/Ddl/Key.idr", 8],
	["compiler/ddl/src/Grizzle/Ddl/Objects.idr", 17],
	["compiler/ddl/src/Grizzle/Ddl/Reader.idr", 4],
	["compiler/ddl/src/Grizzle/Ddl/Snapshot.idr", 4],
	["compiler/ddl/src/Grizzle/Migrate/Admin.idr", 9],
	["compiler/ddl/src/Grizzle/Migrate/Auth.idr", 17],
	["compiler/ddl/src/Grizzle/Migrate/Axioms.idr", 2],
	["compiler/ddl/src/Grizzle/Migrate/Crossing.idr", 38],
	["compiler/ddl/src/Grizzle/Migrate/Draft.idr", 5],
	["compiler/ddl/src/Grizzle/Migrate/Gate.idr", 2],
	["compiler/ddl/src/Grizzle/Migrate/Graph.idr", 3],
	["compiler/ddl/src/Grizzle/Migrate/Locks.idr", 1],
	["compiler/den/src/Den/Check.idr", 5],
	["compiler/den/src/Den/Flow.idr", 1],
	["compiler/den/src/Den/Lower/Names.idr", 12],
	["compiler/den/src/Den/Lower/Payload.idr", 1],
	["compiler/edsl/src/Grizzle/Edsl/Access.idr", 14],
	["compiler/edsl/src/Grizzle/Edsl/Expr.idr", 6],
	["compiler/edsl/src/Grizzle/Edsl/Install.idr", 28],
	["compiler/edsl/src/Grizzle/Edsl/Macro.idr", 19],
	["compiler/edsl/src/Grizzle/Edsl/Query.idr", 2],
	["compiler/edsl/src/Grizzle/Edsl/Regex.idr", 10],
	["compiler/edsl/src/Grizzle/Edsl/Rule.idr", 7],
	["compiler/edsl/src/Grizzle/Edsl/Schema.idr", 11],
	["compiler/edsl/src/Grizzle/Edsl/Type.idr", 7],
	["compiler/edsl/src/Grizzle/Edsl/Write.idr", 5],
	["compiler/ir/src/Grizzle/Check/Catalogue.idr", 71],
	["compiler/ir/src/Grizzle/Check/Claims.idr", 3],
	["compiler/ir/src/Grizzle/Check/Codebook.idr", 18],
	["compiler/ir/src/Grizzle/Check/Contract.idr", 1],
	["compiler/ir/src/Grizzle/Check/Program.idr", 19],
	["compiler/ir/src/Grizzle/Check/Schema/Computed.idr", 5],
	["compiler/ir/src/Grizzle/Check/Schema/Derived.idr", 10],
	["compiler/ir/src/Grizzle/Check/Schema/Fold.idr", 18],
	["compiler/ir/src/Grizzle/Check/Schema/KeySize.idr", 10],
	["compiler/ir/src/Grizzle/Check/Schema/Position.idr", 2],
	["compiler/ir/src/Grizzle/Check/Schema/Predecessor.idr", 6],
	["compiler/ir/src/Grizzle/Check/Schema/SetWise.idr", 8],
	["compiler/ir/src/Grizzle/Check/Schema/Side.idr", 9],
	["compiler/ir/src/Grizzle/Check/Schema/Temporal.idr", 6],
	["compiler/ir/src/Grizzle/Check/Schema/TupleConstraint.idr", 14],
	["compiler/ir/src/Grizzle/Check/Schema/Verdict.idr", 1],
	["compiler/ir/src/Grizzle/Check/Watch.idr", 5],
	["compiler/ir/src/Grizzle/Ddl/Function.idr", 2],
	["compiler/ir/src/Grizzle/Emit/Contract.idr", 4],
	["compiler/ir/src/Grizzle/Emit/Runtime.idr", 11],
	["compiler/ir/src/Grizzle/Emit/TsAst.idr", 40],
	["compiler/ir/src/Grizzle/Logical/Build.idr", 40],
	["compiler/ir/src/Grizzle/Logical/Claim.idr", 5],
	["compiler/ir/src/Grizzle/Logical/Expr.idr", 31],
	["compiler/ir/src/Grizzle/Logical/Rel.idr", 8],
	["compiler/ir/src/Grizzle/Logical/SetWiseCheck.idr", 1],
	["compiler/ir/src/Grizzle/Logical/Sql.idr", 9],
	["compiler/ir/src/Grizzle/Logical/Typing.idr", 22],
	["compiler/ir/src/Grizzle/Logical/Write.idr", 4],
	["compiler/ir/src/Grizzle/Name.idr", 64],
	["compiler/ir/src/Grizzle/Program.idr", 16],
	["compiler/ir/src/Grizzle/Regex/Are.idr", 2],
	["compiler/ir/src/Grizzle/Regex/Automata.idr", 1],
	["compiler/ir/src/Grizzle/Scalar/Registry.idr", 16],
	["compiler/ir/src/Grizzle/Scalar/Helpers.idr", 1],
	["compiler/ir/src/Grizzle/Scalar/Helpers/Uri.idr", 1],
	["compiler/ir/src/Grizzle/Scalar/Helpers/Xsd.idr", 3],
	["compiler/ir/src/Grizzle/Scalar/Sql.idr", 4],
	["compiler/ir/src/Grizzle/Schema/Env.idr", 7],
	["compiler/ir/src/Grizzle/Sql/Advice.idr", 20],
	["compiler/ir/src/Grizzle/Sql/Ast.idr", 5],
	["compiler/ir/src/Grizzle/Sql/PlPgSql.idr", 1],
	["compiler/ir/src/Grizzle/Sql/Print.idr", 14],
	["compiler/ir/src/Grizzle/Watch/Hub.idr", 3],
	["compiler/ir/src/Grizzle/Watch/Tables.idr", 1],
	["compiler/lower/src/Grizzle/Emit/Admin.idr", 1],
	["compiler/lower/src/Grizzle/Emit/Codecs.idr", 23],
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba
	["compiler/lower/src/Grizzle/Emit/Dts.idr", 1],
	["compiler/lower/src/Grizzle/Emit/Http.idr", 17],
=======
	["compiler/lower/src/Grizzle/Emit/Http.idr", 15],
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80
=======
	["compiler/lower/src/Grizzle/Emit/Http.idr", 15],
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed
	["compiler/lower/src/Grizzle/Emit/Js.idr", 8],
	["compiler/lower/src/Grizzle/Emit/LoginData.idr", 4],
	["compiler/lower/src/Grizzle/Emit/Mcp.idr", 14],
	["compiler/lower/src/Grizzle/Emit/OpenApi.idr", 5],
	["compiler/lower/src/Grizzle/Lower/Locks.idr", 5],
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07
<<<<<<< 1ee6c7d4ab3ad0341b433a7808104bc2b69cc3ba
	["compiler/lower/src/Grizzle/Lower/Login.idr", 2],
	["compiler/lower/src/Grizzle/Lower/Prepared.idr", 3],
=======
	["compiler/lower/src/Grizzle/Lower/Login.idr", 1],
>>>>>>> 825496a3f9e6726ccd969655f6c5d63584621c80
=======
	["compiler/lower/src/Grizzle/Lower/Login.idr", 1],
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed
	["compiler/lower/src/Grizzle/Lower/Program.idr", 17],
	["compiler/plan/src/Grizzle/Opt/Passes.idr", 4],
	["compiler/plan/src/Grizzle/Plan/Catalogue.idr", 1],
	["compiler/plan/src/Grizzle/Plan/Statement.idr", 2]
=======
	["compiler/src/Grizzle/Access/ErrorChannel.idr", 20],
	["compiler/src/Grizzle/Access/ReadWrite.idr", 7],
	["compiler/src/Grizzle/Access/Terms.idr", 8],
	["compiler/src/Grizzle/Analysis/Bounds.idr", 4],
	["compiler/src/Grizzle/Analysis/Bounds/Term.idr", 2],
	["compiler/src/Grizzle/Analysis/Catalogue.idr", 13],
	["compiler/src/Grizzle/Analysis/Closure.idr", 3],
	["compiler/src/Grizzle/Analysis/Cover.idr", 1],
	["compiler/src/Grizzle/Analysis/Entails.idr", 4],
	["compiler/src/Grizzle/Analysis/Index.idr", 1],
	["compiler/src/Grizzle/Analysis/LockId.idr", 2],
	["compiler/src/Grizzle/Analysis/Robust.idr", 1],
	["compiler/src/Grizzle/Analysis/SummaryGraph.idr", 2],
	["compiler/src/Grizzle/Compile/Answer.idr", 21],
	["compiler/src/Grizzle/Compile/Cli.idr", 16],
	["compiler/src/Grizzle/Compile/Order.idr", 9],
	["compiler/src/Grizzle/Compile/Pipeline.idr", 7],
	["compiler/src/Main.idr", 3],
	["compiler/src/Grizzle/Base/Bytes.idr", 6],
	["compiler/src/Grizzle/Desc/Ast.idr", 34],
	["compiler/src/Grizzle/Desc/Canonical.idr", 21],
	["compiler/src/Grizzle/Desc/Decode.idr", 14],
	["compiler/src/Grizzle/Desc/Encode.idr", 9],
	["compiler/src/Grizzle/Desc/History.idr", 1],
	["compiler/src/Grizzle/Desc/Spec.idr", 27],
	["compiler/src/Grizzle/Desc/Wire/Read.idr", 15],
	["compiler/src/Grizzle/Desc/Wire/Spec.idr", 17],
	["compiler/src/Grizzle/Desc/Wire/Write.idr", 2],
	["compiler/src/Grizzle/Doc.idr", 7],
	["compiler/src/Grizzle/Doc/Prose.idr", 1],
	["compiler/src/Grizzle/Encoding/Nfc.idr", 8],
	["compiler/src/Grizzle/Encoding/Sha256.idr", 5],
	["compiler/src/Grizzle/Encoding/Text.idr", 4],
	["compiler/src/Grizzle/Encoding/UnicodeTables.idr", 6],
	["compiler/src/Grizzle/Json.idr", 28],
	["compiler/src/Grizzle/PgAxiom.idr", 29],
	["compiler/src/Grizzle/Refusal.idr", 93],
	["compiler/src/Grizzle/Refusal/Format.idr", 4],
	["compiler/src/Grizzle/TypeSpelling.idr", 8],
	["compiler/src/Grizzle/Types/Base.idr", 14],
	["compiler/src/Grizzle/UserName.idr", 7],
	["compiler/src/Grizzle/UserName/Literal.idr", 1],
	["compiler/src/Grizzle/Ddl/Access.idr", 1],
	["compiler/src/Grizzle/Ddl/Alter.idr", 9],
	["compiler/src/Grizzle/Ddl/Codec.idr", 14],
	["compiler/src/Grizzle/Ddl/CodecRead.idr", 10],
	["compiler/src/Grizzle/Ddl/ConstraintName.idr", 1],
	["compiler/src/Grizzle/Ddl/Functions.idr", 1],
	["compiler/src/Grizzle/Ddl/Key.idr", 8],
	["compiler/src/Grizzle/Ddl/Objects.idr", 17],
	["compiler/src/Grizzle/Ddl/Reader.idr", 4],
	["compiler/src/Grizzle/Ddl/Snapshot.idr", 4],
	["compiler/src/Grizzle/Migrate/Admin.idr", 9],
	["compiler/src/Grizzle/Migrate/Auth.idr", 17],
	["compiler/src/Grizzle/Migrate/Axioms.idr", 2],
	["compiler/src/Grizzle/Migrate/Crossing.idr", 38],
	["compiler/src/Grizzle/Migrate/Draft.idr", 5],
	["compiler/src/Grizzle/Migrate/Gate.idr", 2],
	["compiler/src/Grizzle/Migrate/Graph.idr", 3],
	["compiler/src/Grizzle/Migrate/Locks.idr", 1],
	["compiler/src/Den/Check.idr", 5],
	["compiler/src/Den/Flow.idr", 1],
	["compiler/src/Den/Lower/Manifest.idr", 4],
	["compiler/src/Den/Lower/Names.idr", 12],
	["compiler/src/Den/Lower/Payload.idr", 1],
	["compiler/src/Grizzle/Edsl/Access.idr", 15],
	["compiler/src/Grizzle/Edsl/Expr.idr", 6],
	["compiler/src/Grizzle/Edsl/Install.idr", 31],
	["compiler/src/Grizzle/Edsl/Macro.idr", 19],
	["compiler/src/Grizzle/Edsl/Query.idr", 2],
	["compiler/src/Grizzle/Edsl/Regex.idr", 10],
	["compiler/src/Grizzle/Edsl/Rule.idr", 7],
	["compiler/src/Grizzle/Edsl/Schema.idr", 12],
	["compiler/src/Grizzle/Edsl/Type.idr", 7],
	["compiler/src/Grizzle/Edsl/Write.idr", 5],
	["compiler/src/Grizzle/Check/Catalogue.idr", 81],
	["compiler/src/Grizzle/Check/Claims.idr", 5],
	["compiler/src/Grizzle/Check/Codebook.idr", 18],
	["compiler/src/Grizzle/Check/Contract.idr", 1],
	["compiler/src/Grizzle/Check/Program.idr", 38],
	["compiler/src/Grizzle/Check/Resolve.idr", 9],
	["compiler/src/Grizzle/Check/Schema/Computed.idr", 5],
	["compiler/src/Grizzle/Check/Schema/Derived.idr", 10],
	["compiler/src/Grizzle/Check/Schema/Fold.idr", 18],
	["compiler/src/Grizzle/Check/Schema/KeySize.idr", 10],
	["compiler/src/Grizzle/Check/Schema/Keys.idr", 1],
	["compiler/src/Grizzle/Check/Schema/Position.idr", 2],
	["compiler/src/Grizzle/Check/Schema/Predecessor.idr", 6],
	["compiler/src/Grizzle/Check/Schema/SetWise.idr", 8],
	["compiler/src/Grizzle/Check/Schema/Side.idr", 9],
	["compiler/src/Grizzle/Check/Schema/Temporal.idr", 6],
	["compiler/src/Grizzle/Check/Schema/TupleConstraint.idr", 14],
	["compiler/src/Grizzle/Check/Schema/Verdict.idr", 1],
	["compiler/src/Grizzle/Check/Watch.idr", 5],
	["compiler/src/Grizzle/Ddl/Function.idr", 2],
	["compiler/src/Grizzle/Emit/Contract.idr", 4],
	["compiler/src/Grizzle/Emit/Runtime.idr", 11],
	["compiler/src/Grizzle/Emit/TsAst.idr", 40],
	["compiler/src/Grizzle/Logical/Build.idr", 50],
	["compiler/src/Grizzle/Logical/Claim.idr", 5],
	["compiler/src/Grizzle/Logical/Expr.idr", 36],
	["compiler/src/Grizzle/Logical/Rel.idr", 8],
	["compiler/src/Grizzle/Logical/SetWiseCheck.idr", 1],
	["compiler/src/Grizzle/Logical/Sql.idr", 17],
	["compiler/src/Grizzle/Logical/Typing.idr", 29],
	["compiler/src/Grizzle/Logical/Write.idr", 4],
	["compiler/src/Grizzle/Name.idr", 68],
	["compiler/src/Grizzle/Program.idr", 16],
	["compiler/src/Grizzle/Regex/Are.idr", 2],
	["compiler/src/Grizzle/Regex/Automata.idr", 1],
	["compiler/src/Grizzle/Regex/Ir.idr", 1],
	["compiler/src/Grizzle/Scalar/Registry.idr", 16],
	["compiler/src/Grizzle/Scalar/Helpers.idr", 1],
	["compiler/src/Grizzle/Scalar/Helpers/Uri.idr", 1],
	["compiler/src/Grizzle/Scalar/Helpers/Xsd.idr", 3],
	["compiler/src/Grizzle/Scalar/Sql.idr", 4],
	["compiler/src/Grizzle/Schema/Env.idr", 7],
	["compiler/src/Grizzle/Sql/Advice.idr", 20],
	["compiler/src/Grizzle/Sql/Ast.idr", 8],
	["compiler/src/Grizzle/Sql/PlPgSql.idr", 1],
	["compiler/src/Grizzle/Sql/Print.idr", 14],
	["compiler/src/Grizzle/Watch/Hub.idr", 3],
	["compiler/src/Grizzle/Watch/Tables.idr", 1],
	["compiler/src/Grizzle/Emit/Admin.idr", 1],
	["compiler/src/Grizzle/Emit/Codecs.idr", 23],
	["compiler/src/Grizzle/Emit/Dts.idr", 1],
	["compiler/src/Grizzle/Emit/Http.idr", 17],
	["compiler/src/Grizzle/Emit/Js.idr", 9],
	["compiler/src/Grizzle/Emit/LoginData.idr", 4],
	["compiler/src/Grizzle/Emit/Mcp.idr", 15],
	["compiler/src/Grizzle/Emit/OpenApi.idr", 5],
	["compiler/src/Grizzle/Lower/Locks.idr", 5],
	["compiler/src/Grizzle/Lower/Login.idr", 2],
	["compiler/src/Grizzle/Lower/Program.idr", 17],
	["compiler/src/Grizzle/Opt/Passes.idr", 4],
	["compiler/src/Grizzle/Plan/Catalogue.idr", 1],
	["compiler/src/Grizzle/Plan/Statement.idr", 2]
>>>>>>> 1d352205edeebcaf57a7bb43ebfeb96df7de88d9
])

/** The raw-Nat id aliases each module of the compiler holds, measured as stringPositionBounds is, held as it is. */
export const natIdAliasBounds: ReadonlyMap<string, number> = new Map([
	["compiler/src/Grizzle/Analysis/Delta/Shape.idr", 2]
])

/** The cells of boundedModules, minted as a dictionary in its door (string-bound.dictionary.ts). */
export const boundedModulesItems: ReadonlyArray<string> = Arr.sort(
	Arr.dedupe([...compilerModulesItems, ...stringPositionBounds.keys(), ...natIdAliasBounds.keys()]),
	Str.Order
)
