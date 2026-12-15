||| The runtime surface a generated module calls: every member of `@bjornpagen/grizzle/run` (imported as `R`) and of
||| `@bjornpagen/grizzle/edge` (`E`) a codec, a value or a declaration names, each with its arity in its type, and
||| every method a codec calls on the kit it is handed (`c`), indexed by the kit that has it. Emit.TsAst prints a call
||| only through these (`ERun`, `EKit`, `ERunValue`, `TRun`), and `R` and `E` are no name a module can spell otherwise,
||| so an emitter cannot print a member the runtime lacks nor pass it another number of arguments: the table is the
||| boundary. `allMembers` lists it whole; scripts/boundary.ts holds packages/run and packages/edge to it (each member
||| a function of exactly this arity in the packed package's JavaScript) and type-checks the generated module that names
||| them against the packed package's declarations.
module Grizzle.Emit.Runtime

import Data.List
import Data.Vect
import Data.String

%default total

------------------------------------------------------------------------------------------------------------------------
-- The imports

||| What a generated module imports, each one namespace under its fixed alias.
public export
data Import = Runtime | Edge

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
Eq Import where
  Runtime == Runtime = True
  Edge == Edge = True
  _ == _ = False

export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
importAlias : Import -> String
importAlias Runtime = "R"
importAlias Edge    = "E"

||| The published specifiers (packages/cli/package.json's exports).
export
importSpecifier : Import -> String
importSpecifier Runtime = "@bjornpagen/grizzle/run"
importSpecifier Edge    = "@bjornpagen/grizzle/edge"

------------------------------------------------------------------------------------------------------------------------
-- Wire tags

||| A scalar whose check takes its value and its path alone (a text and bytes also take their byte bound; a numeric
||| of a declared typmod its precision and scale).
public export
data FixedTag
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  = TagBool | TagInt2 | TagInt4 | TagInt8 | TagFloat4 | TagFloat8 | TagNumeric | TagNumericIntegral | TagTimestamp
  | TagDate | TagUuid | TagInet | TagCidr | TagMoney | TagSha256
=======
  = TagBool | TagInt2 | TagInt4 | TagInt8 | TagNatural | TagFloat4 | TagFloat8 | TagNumeric | TagNumericIntegral
  | TagTimestamp | TagDate | TagUuid | TagInet | TagCidr | TagMoney | TagSha256
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  = TagBool | TagInt2 | TagInt4 | TagInt8 | TagNatural | TagFloat4 | TagFloat8 | TagNumeric | TagNumericIntegral
  | TagTimestamp | TagDate | TagUuid | TagInet | TagCidr | TagMoney | TagSha256
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  = TagBool | TagInt2 | TagInt4 | TagInt8 | TagNatural | TagFloat4 | TagFloat8 | TagNumeric | TagNumericIntegral
  | TagTimestamp | TagDate | TagUuid | TagInet | TagCidr | TagMoney | TagSha256
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  = TagBool | TagInt2 | TagInt4 | TagInt8 | TagNatural | TagFloat4 | TagFloat8 | TagNumeric | TagNumericIntegral
  | TagTimestamp | TagDate | TagUuid | TagInet | TagCidr | TagMoney | TagSha256
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A wire type's one name in every kit: a fixed scalar, a text, or bytes.
public export
data ReadTag = Fixed FixedTag | ReadText | ReadBytea

export
fixedName : FixedTag -> String
fixedName TagBool      = "bool"
fixedName TagInt2      = "int2"
fixedName TagInt4      = "int4"
fixedName TagInt8      = "int8"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
fixedName TagNatural   = "natural"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
fixedName TagNatural   = "natural"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
fixedName TagNatural   = "natural"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
fixedName TagNatural   = "natural"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
fixedName TagFloat4    = "float4"
fixedName TagFloat8    = "float8"
fixedName TagNumeric   = "numeric"
fixedName TagNumericIntegral = "numericIntegral"
fixedName TagTimestamp = "timestamp"
fixedName TagDate      = "date"
fixedName TagUuid      = "uuid"
fixedName TagInet      = "inet"
fixedName TagCidr      = "cidr"
fixedName TagMoney     = "money"
fixedName TagSha256    = "sha256"

export
readName : ReadTag -> String
readName (Fixed t) = fixedName t
readName ReadText  = "text"
readName ReadBytea = "bytea"

export
allFixed : List FixedTag
allFixed =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [ TagBool, TagInt2, TagInt4, TagInt8, TagFloat4, TagFloat8, TagNumeric, TagNumericIntegral, TagTimestamp, TagDate
  , TagUuid, TagInet, TagCidr, TagMoney, TagSha256 ]
=======
  [ TagBool, TagInt2, TagInt4, TagInt8, TagNatural, TagFloat4, TagFloat8, TagNumeric, TagNumericIntegral, TagTimestamp
  , TagDate, TagUuid, TagInet, TagCidr, TagMoney, TagSha256 ]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  [ TagBool, TagInt2, TagInt4, TagInt8, TagNatural, TagFloat4, TagFloat8, TagNumeric, TagNumericIntegral, TagTimestamp
  , TagDate, TagUuid, TagInet, TagCidr, TagMoney, TagSha256 ]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  [ TagBool, TagInt2, TagInt4, TagInt8, TagNatural, TagFloat4, TagFloat8, TagNumeric, TagNumericIntegral, TagTimestamp
  , TagDate, TagUuid, TagInet, TagCidr, TagMoney, TagSha256 ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [ TagBool, TagInt2, TagInt4, TagInt8, TagNatural, TagFloat4, TagFloat8, TagNumeric, TagNumericIntegral, TagTimestamp
  , TagDate, TagUuid, TagInet, TagCidr, TagMoney, TagSha256 ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
allRead : List ReadTag
allRead = map Fixed allFixed ++ [ReadText, ReadBytea]

------------------------------------------------------------------------------------------------------------------------
-- Members of R and E

||| A function of `R` or `E`, by its arity.
public export
data RMember : Nat -> Type where
  ||| `R.frozen(value)`: a generated export, deeply frozen, typed as itself.
  Frozen          : RMember 1
  ||| `R.kit.at(row, i)`: cell `i`.
  KitAt           : RMember 2
  ||| `R.kit.narrow(text, guard)`: a pattern refinement type's text as its type.
  KitNarrow       : RMember 2
  ||| `R.kit.one(rows, decode)`: the one row of a read of cardinality One.
  KitOne          : RMember 2
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| `R.kit.sum(cell, arms)`: a sum's composite text, by its tag.
  KitSum          : RMember 2
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| `R.kit.back(rows, at, width)`: the rows of a write's read-back, its `width` arrays from column `at` of the call's row.
  KitBack         : RMember 3
  ||| `R.kit.body(levels, name, decode)`: the level of a snapshot's body `name`, answered in the snapshot's pipeline,
  ||| decoded (a body it did not answer is a defect).
  KitBody         : RMember 3
  ||| `R.kit.many(level, j, n, decode)`: the rows child `j` of a nested read's level holds for its row `n` (a Many child).
  KitMany         : RMember 4
  ||| `R.kit.single(level, j, n, decode)`: the one row child `j` holds for row `n` (a One child; any other count a typed
  ||| defect, never a value).
  KitSingle       : RMember 4
  ||| `R.kit.nonEmpty(rows, decode)`: the rows of a read of cardinality AtLeastOne, at least one (none is a defect).
  KitNonEmpty     : RMember 2
  ||| `R.kit.some(level, j, n, decode)`: the rows child `j` holds for row `n`, at least one (an AtLeastOne child; none a
  ||| typed defect, never an empty value).
  KitSome         : RMember 4
  ||| `R.kit.sum(cell, arms)`: a sum's composite text, by its tag.
  KitSum          : RMember 4
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| `R.kit.composite(cell, read)`: a composite's text read into its fields.
  KitComposite    : RMember 2
  ||| `R.kit.encode(maxBytes, build)`: an encoder under the input's byte budget.
  KitEncode       : RMember 2
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| `R.kit.copy(rows, maxBytes, cells)`: a load's PGCOPY stream.
  KitCopy         : RMember 3
=======
  ||| `R.kit.copy(documents, rowsOf, path, maxBytes, cells)`: a load's PGCOPY stream of one stage, over its documents.
  KitCopy         : RMember 5
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| `R.kit.copy(documents, rowsOf, path, maxBytes, cells)`: a load's PGCOPY stream of one stage, over its documents.
  KitCopy         : RMember 5
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| `R.kit.copy(documents, rowsOf, path, maxBytes, cells)`: a load's PGCOPY stream of one stage, over its documents.
  KitCopy         : RMember 5
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| `R.kit.copy(documents, rowsOf, path, maxBytes, cells)`: a load's PGCOPY stream of one stage, over its documents.
  KitCopy         : RMember 5
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| `R.kit.cursor(parts)`: a keyset page's cursor.
  KitCursor       : RMember 1
  ||| `R.kit.keyText(parts)`: a violating row's key text.
  KitKeyText      : RMember 1
  ||| `R.kit.keyPart.<tag>(value)`: a decoded key member's text.
  KitKeyPart      : ReadTag -> RMember 1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ||| `R.kit.nextPosition(position)`: a positioned page's cursor.
  KitNextPosition : RMember 1
  ||| `R.kit.verdictOf(expected)`: a verifier case's judgement of an EXPLAIN document.
  KitVerdictOf    : RMember 1
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
  ||| `R.kit.verdictOf(expected)`: a verifier case's judgement of an EXPLAIN document.
  KitVerdictOf    : RMember 1
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| `R.kit.verdictOf(expected)`: a verifier case's judgement of an EXPLAIN document.
  KitVerdictOf    : RMember 1
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| `R.kit.verdictOf(expected)`: a verifier case's judgement of an EXPLAIN document.
  KitVerdictOf    : RMember 1
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| `R.kit.handleOf(cell, names)`: an enumeration code's handle, by the code's text (a code no live handle holds is a defect).
  KitHandleOf     : RMember 2
  ||| `R.kit.detailKeys(detail)`: the violating keys of an error's DETAIL.
  KitDetailKeys   : RMember 1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| `R.wire.<tag>(cell)`: a cell's text as its value.
  WireRead        : ReadTag -> RMember 1
  ||| `R.wire.array(cell)`: an array's elements' texts.
  WireArray       : RMember 1
  ||| `R.json.decode(maxBytes, build)`: a JSON reader under the input's byte budget.
  JsonDecode      : RMember 2
  ||| `R.json.object(entries)`.
  JsonObject      : RMember 1
  ||| `R.json.list(items)`.
  JsonList        : RMember 1
  ||| `R.json.sumOf(value, arms)`.
  JsonSumOf       : RMember 2
  ||| `R.json.of.<tag>(value)`.
  JsonOf          : ReadTag -> RMember 1
  ||| `R.json.canonical(entries)`: claims' canonical JSON.
  JsonCanonical   : RMember 1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  ||| `R.json.canonicalArm(claims, arms)`: a claims sum's canonical JSON, its decoded arm's entries (dispatched by `tag`).
  JsonCanonicalArm : RMember 2
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| `R.json.canonicalArm(claims, arms)`: a claims sum's canonical JSON, its decoded arm's entries (dispatched by `tag`).
  JsonCanonicalArm : RMember 2
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| `R.json.canonicalArm(claims, arms)`: a claims sum's canonical JSON, its decoded arm's entries (dispatched by `tag`).
  JsonCanonicalArm : RMember 2
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| `R.json.canonicalArm(claims, arms)`: a claims sum's canonical JSON, its decoded arm's entries (dispatched by `tag`).
  JsonCanonicalArm : RMember 2
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| `R.json.page(row)`: a page answered, as JSON.
  JsonPage        : RMember 1
  ||| `E.authorize.read(program, role, input, output)`.
  AuthorizeRead   : RMember 4
  ||| `E.authorize.page(program, role, input, output)`.
  AuthorizePage   : RMember 4
  ||| `E.authorize.write(program, role, input, output)`.
  AuthorizeWrite  : RMember 4
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
  ||| `R.den.flow(manifest, kinds)`: a flow's manifest bound to den's runtime, its kinds bound beside it.
  DenFlow         : RMember 2
  ||| `R.den.kind(manifest)`: a kind that fails with no value, bound to den's runtime.
  DenKind         : RMember 1
  ||| `R.den.kindTyped(manifest)`: a kind that fails with a value, bound to den's runtime.
  DenKindTyped    : RMember 1
  ||| `R.den.bind(program, input)`: one end program's call with its input, bound where the module states its types.
  DenBind         : RMember 2
  ||| `R.den.bindLoad(program, input, ended)`: one end program that is a load, bound with its input, its end read after
  ||| it by the flow's Ended query.
  DenBindLoad     : RMember 3
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A function of `R` passed as a value, never called by the module (its arity is the runtime's call of it).
public export
data RValue : Type where
  ||| `R.kit.noParams`: the encoder of a statement with no parameters.
  NoParams   : RValue
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| `R.kit.detailKeys`: the violating keys of an error's DETAIL.
  DetailKeys : RValue
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Where a member lives: its import and its path under it.
export
memberRef : RMember n -> (Import, List String)
memberRef Frozen          = (Runtime, ["frozen"])
memberRef KitAt           = (Runtime, ["kit", "at"])
memberRef KitNarrow       = (Runtime, ["kit", "narrow"])
memberRef KitOne          = (Runtime, ["kit", "one"])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
memberRef KitBack         = (Runtime, ["kit", "back"])
memberRef KitBody         = (Runtime, ["kit", "body"])
memberRef KitMany         = (Runtime, ["kit", "many"])
memberRef KitSingle       = (Runtime, ["kit", "single"])
memberRef KitNonEmpty     = (Runtime, ["kit", "nonEmpty"])
memberRef KitSome         = (Runtime, ["kit", "some"])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
memberRef KitSum          = (Runtime, ["kit", "sum"])
memberRef KitComposite    = (Runtime, ["kit", "composite"])
memberRef KitEncode       = (Runtime, ["kit", "encode"])
memberRef KitCopy         = (Runtime, ["kit", "copy"])
memberRef KitCursor       = (Runtime, ["kit", "cursor"])
memberRef KitKeyText      = (Runtime, ["kit", "keyText"])
memberRef (KitKeyPart t)  = (Runtime, ["kit", "keyPart", readName t])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
memberRef KitNextPosition = (Runtime, ["kit", "nextPosition"])
memberRef KitVerdictOf    = (Runtime, ["kit", "verdictOf"])
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
memberRef KitHandleOf     = (Runtime, ["kit", "handleOf"])
memberRef KitDetailKeys   = (Runtime, ["kit", "detailKeys"])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
memberRef KitVerdictOf    = (Runtime, ["kit", "verdictOf"])
memberRef KitHandleOf     = (Runtime, ["kit", "handleOf"])
memberRef KitDetailKeys   = (Runtime, ["kit", "detailKeys"])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
memberRef KitVerdictOf    = (Runtime, ["kit", "verdictOf"])
memberRef KitHandleOf     = (Runtime, ["kit", "handleOf"])
memberRef KitDetailKeys   = (Runtime, ["kit", "detailKeys"])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
memberRef KitVerdictOf    = (Runtime, ["kit", "verdictOf"])
memberRef KitHandleOf     = (Runtime, ["kit", "handleOf"])
memberRef KitDetailKeys   = (Runtime, ["kit", "detailKeys"])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
memberRef (WireRead t)    = (Runtime, ["wire", readName t])
memberRef WireArray       = (Runtime, ["wire", "array"])
memberRef JsonDecode      = (Runtime, ["json", "decode"])
memberRef JsonObject      = (Runtime, ["json", "object"])
memberRef JsonList        = (Runtime, ["json", "list"])
memberRef JsonSumOf       = (Runtime, ["json", "sumOf"])
memberRef (JsonOf t)      = (Runtime, ["json", "of", readName t])
memberRef JsonCanonical   = (Runtime, ["json", "canonical"])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
memberRef JsonCanonicalArm = (Runtime, ["json", "canonicalArm"])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
memberRef JsonCanonicalArm = (Runtime, ["json", "canonicalArm"])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
memberRef JsonCanonicalArm = (Runtime, ["json", "canonicalArm"])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
memberRef JsonCanonicalArm = (Runtime, ["json", "canonicalArm"])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
memberRef JsonPage        = (Runtime, ["json", "page"])
memberRef AuthorizeRead   = (Edge, ["authorize", "read"])
memberRef AuthorizePage   = (Edge, ["authorize", "page"])
memberRef AuthorizeWrite  = (Edge, ["authorize", "write"])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
memberRef DenFlow         = (Runtime, ["den", "flow"])
memberRef DenKind         = (Runtime, ["den", "kind"])
memberRef DenKindTyped    = (Runtime, ["den", "kindTyped"])
memberRef DenBind         = (Runtime, ["den", "bind"])
memberRef DenBindLoad     = (Runtime, ["den", "bindLoad"])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
valueRef : RValue -> (Import, List String, Nat)
valueRef NoParams   = (Runtime, ["kit", "noParams"], 1)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
valueRef DetailKeys = (Runtime, ["kit", "detailKeys"], 1)
=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- Methods of the kits a codec is handed

||| The kit a codec's `c` is: an encoder's (`R.kit.encode`'s Check), a load's COPY stream's (CopyCheck) or a JSON
||| reader's (`R.json.decode`'s JsonCheck).
public export
data Kit = EncodeKit | CopyKit | JsonKit

||| A kit that checks a value and answers its parameter text or its typed value (an encoder's, a JSON reader's), as
||| against a COPY stream's, which answers a binary form.
public export
data NotCopy : Kit -> Type where
  EncodeNotCopy : NotCopy EncodeKit
  JsonNotCopy   : NotCopy JsonKit

||| A fixed scalar packages/run writes in PostgreSQL's binary form (`wire.write<Tag>`): inet, cidr and money have none
||| (their binary forms are address-family and locale formats the runtime does not write), so a COPY of them cannot be
||| stated.
public export
data BinaryWriter : FixedTag -> Type where
  BinBool      : BinaryWriter TagBool
  BinInt2      : BinaryWriter TagInt2
  BinInt4      : BinaryWriter TagInt4
  BinInt8      : BinaryWriter TagInt8
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  BinNatural   : BinaryWriter TagNatural
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  BinNatural   : BinaryWriter TagNatural
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  BinNatural   : BinaryWriter TagNatural
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  BinNatural   : BinaryWriter TagNatural
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  BinFloat4    : BinaryWriter TagFloat4
  BinFloat8    : BinaryWriter TagFloat8
  BinNumeric   : BinaryWriter TagNumeric
  BinNumericIntegral : BinaryWriter TagNumericIntegral
  BinTimestamp : BinaryWriter TagTimestamp
  BinDate      : BinaryWriter TagDate
  BinUuid      : BinaryWriter TagUuid
  BinSha256    : BinaryWriter TagSha256

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Whether the runtime writes a fixed scalar's binary form, naming the scalar when it does not.
public export
data BinaryRead : FixedTag -> Type where
  Writes      : BinaryWriter t -> BinaryRead t
  NoBinaryOf  : (scalar : String) -> BinaryRead t
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Whether the runtime writes a fixed scalar's binary form (the scalar is the index, so a miss names it).
public export
data BinaryRead : FixedTag -> Type where
  Writes      : BinaryWriter t -> BinaryRead t
  NoBinary    : BinaryRead t
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
binaryWriter : (t : FixedTag) -> BinaryRead t
binaryWriter TagBool      = Writes BinBool
binaryWriter TagInt2      = Writes BinInt2
binaryWriter TagInt4      = Writes BinInt4
binaryWriter TagInt8      = Writes BinInt8
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
binaryWriter TagNatural   = Writes BinNatural
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
binaryWriter TagNatural   = Writes BinNatural
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
binaryWriter TagNatural   = Writes BinNatural
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
binaryWriter TagNatural   = Writes BinNatural
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
binaryWriter TagFloat4    = Writes BinFloat4
binaryWriter TagFloat8    = Writes BinFloat8
binaryWriter TagNumeric   = Writes BinNumeric
binaryWriter TagNumericIntegral = Writes BinNumericIntegral
binaryWriter TagTimestamp = Writes BinTimestamp
binaryWriter TagDate      = Writes BinDate
binaryWriter TagUuid      = Writes BinUuid
binaryWriter TagSha256    = Writes BinSha256
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
binaryWriter TagInet      = NoBinaryOf "inet"
binaryWriter TagCidr      = NoBinaryOf "cidr"
binaryWriter TagMoney     = NoBinaryOf "money"
=======
binaryWriter TagInet      = NoBinary
binaryWriter TagCidr      = NoBinary
binaryWriter TagMoney     = NoBinary
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
binaryWriter TagInet      = NoBinary
binaryWriter TagCidr      = NoBinary
binaryWriter TagMoney     = NoBinary
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
binaryWriter TagInet      = NoBinary
binaryWriter TagCidr      = NoBinary
binaryWriter TagMoney     = NoBinary
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
binaryWriter TagInet      = NoBinary
binaryWriter TagCidr      = NoBinary
binaryWriter TagMoney     = NoBinary
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Which kit checks a fixed scalar by `c.<tag>(value, path)`: an encoder and a JSON reader every one, a COPY stream
||| those it writes in binary.
public export
data Checks : Kit -> FixedTag -> Type where
  EveryScalar : (0 _ : NotCopy k) -> Checks k t
  Binary      : (0 _ : BinaryWriter t) -> Checks CopyKit t

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A method of a kit, by the kit that has it and its arity. A scalar's check is every kit's; a composite, an array, a
||| sum, a relation input and a page's own parameters are an encoder's alone (a COPY column is a scalar by type); a
||| member, an object's reader and a page request are a JSON reader's alone.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A method of a kit, by the kit that has it and its arity. A scalar's check and an enumeration's handle are every kit's;
||| a composite, an array, a sum literal, a relation input and a page's own parameters are an encoder's alone; a staged
||| sum's arm field is a COPY stream's alone (a stage holds base values: scalars, codes, arrays of them); a member, an
||| object's reader and a page request are a JSON reader's alone.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
data Method : Kit -> Nat -> Type where
  ||| `c.text(value, maxBytes, path)`: well-formed, NFC, at most maxBytes UTF-8 bytes.
  MText       : Method k 3
  ||| `c.textNfc(value, maxBytes, path)`: a text the compiler proved NFC, its bound alone.
  MTextNfc    : Method k 3
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| `c.bytea(value, maxBytes, path)`.
  MBytea      : Method k 3
=======
  ||| `c.bytea(value, maxBytes, content, path)`.
  MBytea      : Method k 4
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| `c.bytea(value, maxBytes, content, path)`.
  MBytea      : Method k 4
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| `c.bytea(value, maxBytes, content, path)`.
  MBytea      : Method k 4
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| `c.bytea(value, maxBytes, content, path)`.
  MBytea      : Method k 4
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| `c.<tag>(value, path)`, on a kit that checks it; a numeric's is `c.numericAny`, a numeric of no declared typmod.
  MScalar     : (t : FixedTag) -> (0 _ : Checks k t) -> Method k 2
  ||| `c.numeric(value, precision, scale, path)`: a numeric of a declared typmod.
  MNumeric    : Method k 4
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| `c.byteaText(value, maxBytes, path)`: bytes inside a literal, as `\x` text.
  MByteaText  : Method EncodeKit 3
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| `c.handle(value, codes, path)`: an enumeration's handle, refused unless one of `codes`' keys; an encoder answers
  ||| its code's text, a JSON reader the handle, a COPY stream its code's int2.
  MHandle     : Method k 3
  ||| `c.armField(value, tag, oid, element)`: a staged array of a sum's arm field, its one element `element(arm, c)` where
  ||| the value is in the arm `tag`, else empty, of the built-in type `oid`.
  MArmField   : Method CopyKit 4
  ||| `c.byteaText(value, maxBytes, content, path)`: bytes inside a literal, as `\x` text.
  MByteaText  : Method EncodeKit 4
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| `c.sha256Text(value, path)`.
  MSha256Text : Method EncodeKit 2
  ||| `c.record(fields)`: a composite literal.
  MRecord     : Method EncodeKit 1
  ||| `c.array(values, path, element)`: an array literal, each element checked by `element(value, c, path)`.
  MArray      : Method EncodeKit 3
  ||| `c.sumOf(value, arms)`.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MSumOf      : Method EncodeKit 2
  ||| `c.rows(rows, path, fields)`: a relation input's composite-array literal.
  MRows       : Method EncodeKit 3
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
  MSumOf      : Method EncodeKit 4
  ||| `c.columns(rows, path, width, fields)`: a relation input's `width` field arrays, one array literal a field in its
  ||| heading's order, a row equal to an earlier one refused (a relation input is a set).
  MColumns    : Method EncodeKit 4
  ||| `c.parents(rows, columns)`: a child statement's parent columns, one array literal a column of its parent rows.
  MParents    : Method EncodeKit 2
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  MSumOf      : Method EncodeKit 4
  ||| `c.rows(rows, path, fields)`: a relation input's one array of its row type (ROW-ABI), each row a record literal of
  ||| its fields in its heading's order, a row equal to an earlier one refused (a relation input is a set).
  MRows       : Method EncodeKit 3
  ||| `c.parents(rows, columns)`: a child statement's parent columns, one array literal a column of its parent rows.
  MParents    : Method EncodeKit 2
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| `c.limit(size)`: a page's size plus one.
  MLimit      : Method EncodeKit 1
  ||| `c.after(from, k)`: part k of a page's cursor.
  MAfter      : Method EncodeKit 2
  ||| `c.position(from, first)`: a positioned page's start.
  MPosition   : Method EncodeKit 2
  ||| `c.at(payload, path)`.
  JAt         : Method JsonKit 2
  ||| `c.member(json, key, path)`.
  JMember     : Method JsonKit 3
  ||| `c.record(json, path, read)`.
  JRecord     : Method JsonKit 3
  ||| `c.array(json, path, read)`.
  JArray      : Method JsonKit 3
  ||| `c.sum(json, path, arms)`.
  JSum        : Method JsonKit 3
  ||| `c.page(json, read)`.
  JPage       : Method JsonKit 2
  ||| `c.pageBidirectional(json, read)`.
  JPageBidirectional : Method JsonKit 2
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  ||| `c.firstArm(arms)`: a claims sum's value, the first arm (in order) whose every member reads.
  JFirstArm   : Method JsonKit 1
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| `c.firstArm(arms)`: a claims sum's value, the first arm (in order) whose every member reads.
  JFirstArm   : Method JsonKit 1
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| `c.firstArm(arms)`: a claims sum's value, the first arm (in order) whose every member reads.
  JFirstArm   : Method JsonKit 1
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| `c.firstArm(arms)`: a claims sum's value, the first arm (in order) whose every member reads.
  JFirstArm   : Method JsonKit 1
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
methodName : Method k n -> String
methodName MText              = "text"
methodName MTextNfc           = "textNfc"
methodName MBytea             = "bytea"
methodName (MScalar TagNumeric _) = "numericAny"
methodName (MScalar t _)      = fixedName t
methodName MNumeric           = "numeric"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
methodName MHandle            = "handle"
methodName MArmField          = "armField"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
methodName MHandle            = "handle"
methodName MArmField          = "armField"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
methodName MHandle            = "handle"
methodName MArmField          = "armField"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
methodName MHandle            = "handle"
methodName MArmField          = "armField"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
methodName MByteaText         = "byteaText"
methodName MSha256Text        = "sha256Text"
methodName MRecord            = "record"
methodName MArray             = "array"
methodName MSumOf             = "sumOf"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
methodName MRows              = "rows"
=======
methodName MColumns           = "columns"
methodName MParents           = "parents"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
methodName MColumns           = "columns"
methodName MParents           = "parents"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
methodName MRows              = "rows"
methodName MParents           = "parents"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
methodName MRows              = "rows"
methodName MParents           = "parents"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
methodName MLimit             = "limit"
methodName MAfter             = "after"
methodName MPosition          = "position"
methodName JAt                = "at"
methodName JMember            = "member"
methodName JRecord            = "record"
methodName JArray             = "array"
methodName JSum               = "sum"
methodName JPage              = "page"
methodName JPageBidirectional = "pageBidirectional"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
methodName JFirstArm          = "firstArm"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
methodName JFirstArm          = "firstArm"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
methodName JFirstArm          = "firstArm"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
methodName JFirstArm          = "firstArm"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- Types of R and E

||| A type of `R` or `E`, by its number of type arguments.
public export
data RType : Nat -> Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  TyRead      : RType 3
  TyPage      : RType 4
  TyWrite     : RType 4
  TyLoad      : RType 4
  TyLogin     : RType 2
  TyRole      : RType 2
  TyPattern   : RType 1
  TyQueryDb   : RType 0
  TyDeadline  : RType 0
  TyAdmin     : RType 0
  TyEndpoints : RType 1
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  TyRead      : RType 4
  TyRoleRead  : RType 4
  TyPage      : RType 5
  TyWrite     : RType 5
  TyLoad      : RType 4
  TySnapshot  : RType 4
  TyLogin     : RType 2
  TyRole      : RType 3
  TyPattern   : RType 1
  TyNonEmpty  : RType 1
  TyQuery     : RType 1
  TyAdmin     : RType 0
  TyEndpoints : RType 2
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| `R.DenEnd<Out, L, R>`: a den kind's end, from its attempt's keys and the ending's output `Out` to the bound call
  ||| of the program its output chooses.
  TyDenEnd    : RType 3
  ||| `R.FlowOf<M>`: the den flow a manifest of type `M` binds.
  TyFlowOf    : RType 1
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
typeRef : RType n -> (Import, String)
typeRef TyRead      = (Runtime, "Read")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
typeRef TyPage      = (Runtime, "Page")
typeRef TyWrite     = (Runtime, "Write")
typeRef TyLoad      = (Runtime, "Load")
typeRef TyLogin     = (Runtime, "Login")
typeRef TyRole      = (Runtime, "Role")
typeRef TyPattern   = (Runtime, "Pattern")
typeRef TyQueryDb   = (Runtime, "QueryDb")
typeRef TyDeadline  = (Runtime, "Deadline")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
typeRef TyRoleRead  = (Runtime, "RoleRead")
typeRef TyPage      = (Runtime, "Page")
typeRef TyWrite     = (Runtime, "Write")
typeRef TyLoad      = (Runtime, "Load")
typeRef TySnapshot  = (Runtime, "Snapshot")
typeRef TyLogin     = (Runtime, "Login")
typeRef TyRole      = (Runtime, "Role")
typeRef TyPattern   = (Runtime, "Pattern")
typeRef TyNonEmpty  = (Runtime, "NonEmpty")
typeRef TyQuery     = (Edge, "Query")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
typeRef TyAdmin     = (Runtime, "Admin")
typeRef TyEndpoints = (Edge, "Endpoints")
=======
typeRef TyAdmin     = (Runtime, "Admin")
typeRef TyEndpoints = (Edge, "Endpoints")
typeRef TyDenEnd    = (Runtime, "DenEnd")
typeRef TyFlowOf    = (Runtime, "FlowOf")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- The whole table

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| One entry of the surface: where it lives (`R`, `E`, or a kit), its path, its arity (type arguments for a type).
public export
record SurfaceEntry where
  constructor MkSurfaceEntry
  owner : String
  path : List String
  arity : Nat
  isType : Bool

kitOwner : Kit -> String
kitOwner EncodeKit = "Check"
kitOwner CopyKit   = "CopyCheck"
kitOwner JsonKit   = "JsonCheck"

member : {n : Nat} -> RMember n -> SurfaceEntry
member m = let (i, p) = memberRef m in MkSurfaceEntry (importAlias i) p n False

method : {n : Nat} -> (k : Kit) -> Method k n -> SurfaceEntry
method k m = MkSurfaceEntry (kitOwner k) [methodName m] n False

value : RValue -> SurfaceEntry
value v = let (i, p, n) = valueRef v in MkSurfaceEntry (importAlias i) p n False

type : {n : Nat} -> RType n -> SurfaceEntry
type t = let (i, p) = typeRef t in MkSurfaceEntry (importAlias i) [p] n True
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Where a surface entry lives: under an import's alias (`R`, `E`), or on a kit a codec is handed.
public export
data SurfaceOwner = OwnerImport Import | OwnerKit Kit

||| What a surface entry is: a value (a function, called or passed) or a type.
public export
data SurfaceKind = ValueEntry | TypeEntry

||| One entry of the surface: where it lives, its path, its arity (type arguments for a type), and what it is. A kit's
||| entry is a method, a value, by construction (`method`), so no kit holds a type.
public export
record SurfaceEntry where
  constructor MkSurfaceEntry
  entryOwner : SurfaceOwner
  path : List String
  arity : Nat
  kind : SurfaceKind

||| An owner as packages/run and packages/edge name it: an import's alias, or a kit's interface.
export
owner : SurfaceEntry -> String
owner e = case entryOwner e of
  OwnerImport i => importAlias i
  OwnerKit EncodeKit => "Check"
  OwnerKit CopyKit => "CopyCheck"
  OwnerKit JsonKit => "JsonCheck"

export
isType : SurfaceEntry -> Bool
isType e = case kind e of
  TypeEntry => True
  ValueEntry => False

member : {n : Nat} -> RMember n -> SurfaceEntry
member m = let (i, p) = memberRef m in MkSurfaceEntry (OwnerImport i) p n ValueEntry

method : {n : Nat} -> (k : Kit) -> Method k n -> SurfaceEntry
method k m = MkSurfaceEntry (OwnerKit k) [methodName m] n ValueEntry

value : RValue -> SurfaceEntry
value v = let (i, p, n) = valueRef v in MkSurfaceEntry (OwnerImport i) p n ValueEntry

type : {n : Nat} -> RType n -> SurfaceEntry
type t = let (i, p) = typeRef t in MkSurfaceEntry (OwnerImport i) [p] n TypeEntry
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

bounded : (k : Kit) -> List SurfaceEntry
bounded k = [method k MText, method k MTextNfc, method k MBytea, method k MNumeric]

||| Every fixed scalar a COPY stream writes, each with its writer.
copyScalars : List SurfaceEntry
copyScalars = go allFixed
  where
    go : List FixedTag -> List SurfaceEntry
    go [] = []
    go (t :: ts) = case binaryWriter t of
      Writes w     => method CopyKit (MScalar t (Binary w)) :: go ts
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      NoBinaryOf _ => go ts
=======
      NoBinary => go ts
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      NoBinary => go ts
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      NoBinary => go ts
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      NoBinary => go ts
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Every member, value, method and type of the surface, each once.
export
allMembers : List SurfaceEntry
allMembers =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  [ member Frozen, member KitAt, member KitNarrow, member KitOne, member KitSum, member KitComposite, member KitEncode
  , member KitCopy, member KitCursor, member KitKeyText, member KitNextPosition, member KitVerdictOf, member WireArray
  , member JsonDecode, member JsonObject, member JsonList, member JsonSumOf, member JsonCanonical, member JsonPage
  , member AuthorizeRead, member AuthorizePage, member AuthorizeWrite, value NoParams, value DetailKeys ]
  ++ map (member . KitKeyPart) allRead ++ map (member . WireRead) allRead ++ map (member . JsonOf) allRead
=======
  [ member Frozen, member KitAt, member KitNarrow, member KitOne, member KitBack, member KitBody, member KitMany, member KitSingle, member KitNonEmpty, member KitSome, member KitSum, member KitComposite
  , member KitEncode, member KitCopy, member KitCursor, member KitKeyText, member KitNextPosition, member KitVerdictOf, member KitHandleOf, member WireArray
=======
  [ member Frozen, member KitAt, member KitNarrow, member KitOne, member KitBack, member KitBody, member KitMany, member KitSingle, member KitNonEmpty, member KitSome, member KitSum, member KitComposite
  , member KitEncode, member KitCopy, member KitCursor, member KitKeyText, member KitVerdictOf, member KitHandleOf, member WireArray
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  [ member Frozen, member KitAt, member KitNarrow, member KitOne, member KitBack, member KitBody, member KitMany, member KitSingle, member KitNonEmpty, member KitSome, member KitSum, member KitComposite
  , member KitEncode, member KitCopy, member KitCursor, member KitKeyText, member KitVerdictOf, member KitHandleOf, member WireArray
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
  , member JsonDecode, member JsonObject, member JsonList, member JsonSumOf, member JsonCanonical, member JsonCanonicalArm, member JsonPage
  , member AuthorizeRead, member AuthorizePage, member AuthorizeWrite, value NoParams, member KitDetailKeys ]
  ++ map (member . KitKeyPart) allRead ++ map (member . WireRead) allRead ++ map (member . JsonOf) allRead
  ++ [method EncodeKit MHandle, method JsonKit MHandle, method CopyKit MHandle, method CopyKit MArmField]
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [ member Frozen, member KitAt, member KitNarrow, member KitOne, member KitBack, member KitBody, member KitMany, member KitSingle, member KitNonEmpty, member KitSome, member KitSum, member KitComposite
  , member KitEncode, member KitCopy, member KitCursor, member KitKeyText, member KitVerdictOf, member KitHandleOf, member WireArray
  , member JsonDecode, member JsonObject, member JsonList, member JsonSumOf, member JsonCanonical, member JsonCanonicalArm, member JsonPage
  , member AuthorizeRead, member AuthorizePage, member AuthorizeWrite, value NoParams, member KitDetailKeys
  , member DenFlow, member DenKind, member DenKindTyped, member DenBind, member DenBindLoad ]
  ++ map (member . KitKeyPart) allRead ++ map (member . WireRead) allRead ++ map (member . JsonOf) allRead
  ++ [method EncodeKit MHandle, method JsonKit MHandle, method CopyKit MHandle, method CopyKit MArmField]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ++ bounded EncodeKit ++ map (\t => method EncodeKit (MScalar t (EveryScalar EncodeNotCopy))) allFixed
  ++ bounded JsonKit ++ map (\t => method JsonKit (MScalar t (EveryScalar JsonNotCopy))) allFixed
  ++ bounded CopyKit ++ copyScalars
  ++ [ method EncodeKit MByteaText, method EncodeKit MSha256Text, method EncodeKit MRecord, method EncodeKit MArray
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
     , method EncodeKit MSumOf, method EncodeKit MRows, method EncodeKit MLimit, method EncodeKit MAfter
     , method EncodeKit MPosition, method JsonKit JAt, method JsonKit JMember, method JsonKit JRecord
     , method JsonKit JArray, method JsonKit JSum, method JsonKit JPage, method JsonKit JPageBidirectional ]
  ++ [ type TyRead, type TyPage, type TyWrite, type TyLoad, type TyLogin, type TyRole, type TyPattern
     , type TyQueryDb, type TyDeadline, type TyAdmin, type TyEndpoints ]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
     , method EncodeKit MSumOf, method EncodeKit MColumns, method EncodeKit MParents, method EncodeKit MLimit, method EncodeKit MAfter
=======
     , method EncodeKit MSumOf, method EncodeKit MRows, method EncodeKit MParents, method EncodeKit MLimit, method EncodeKit MAfter
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
     , method EncodeKit MPosition, method JsonKit JAt, method JsonKit JMember, method JsonKit JRecord
     , method JsonKit JArray, method JsonKit JSum, method JsonKit JPage, method JsonKit JPageBidirectional, method JsonKit JFirstArm ]
  ++ [ type TyRead, type TyRoleRead, type TyPage, type TyWrite, type TyLoad, type TySnapshot, type TyLogin, type TyRole, type TyPattern, type TyNonEmpty
     , type TyQuery, type TyAdmin, type TyEndpoints ]
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
     , method EncodeKit MSumOf, method EncodeKit MRows, method EncodeKit MParents, method EncodeKit MLimit, method EncodeKit MAfter
     , method EncodeKit MPosition, method JsonKit JAt, method JsonKit JMember, method JsonKit JRecord
     , method JsonKit JArray, method JsonKit JSum, method JsonKit JPage, method JsonKit JPageBidirectional, method JsonKit JFirstArm ]
  ++ [ type TyRead, type TyRoleRead, type TyPage, type TyWrite, type TyLoad, type TySnapshot, type TyLogin, type TyRole, type TyPattern, type TyNonEmpty
     , type TyQuery, type TyAdmin, type TyEndpoints, type TyDenEnd, type TyFlowOf ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| An entry's identity: where it lives and its path (a type and a value never share a path's text).
export
entryKey : SurfaceEntry -> String
entryKey e = owner e ++ (if isType e then ":type:" else ":") ++ joinBy "." (path e)

||| No two entries of the surface name one member.
0 surfaceDistinct : length (nub (map Runtime.entryKey Runtime.allMembers)) = length Runtime.allMembers
surfaceDistinct = Refl
