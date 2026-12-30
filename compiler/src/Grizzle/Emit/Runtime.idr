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

public export
Eq Import where
  Runtime == Runtime = True
  Edge == Edge = True
  _ == _ = False

public export
importAlias : Import -> String
importAlias Runtime = "R"
importAlias Edge    = "E"

||| The published specifiers (packages/cli/package.json's exports).
public export
importSpecifier : Import -> String
importSpecifier Runtime = "@bjornpagen/grizzle/run"
importSpecifier Edge    = "@bjornpagen/grizzle/edge"

------------------------------------------------------------------------------------------------------------------------
-- Wire tags

||| A scalar whose check takes its value and its path alone (a text and bytes also take their byte bound; a numeric
||| of a declared typmod its precision and scale).
public export
data FixedTag
  = TagBool | TagInt2 | TagInt4 | TagInt8 | TagNatural | TagFloat4 | TagFloat8 | TagNumeric | TagNumericIntegral
  | TagTimestamp | TagDate | TagInt4Range | TagInt8Range | TagDateRange | TagTimestampRange | TagUuid | TagInet | TagCidr | TagMoney | TagSha256

||| A wire type's one name in every kit: a fixed scalar, a text, bytes, or a vector.
public export
data ReadTag = Fixed FixedTag | ReadText | ReadBytea | ReadVector

export
fixedName : FixedTag -> String
fixedName TagBool      = "bool"
fixedName TagInt2      = "int2"
fixedName TagInt4      = "int4"
fixedName TagInt8      = "int8"
fixedName TagNatural   = "natural"
fixedName TagFloat4    = "float4"
fixedName TagFloat8    = "float8"
fixedName TagNumeric   = "numeric"
fixedName TagNumericIntegral = "numericIntegral"
fixedName TagTimestamp      = "timestamp"
fixedName TagDate           = "date"
fixedName TagInt4Range      = "int4Range"
fixedName TagInt8Range      = "int8Range"
fixedName TagDateRange      = "dateRange"
fixedName TagTimestampRange = "timestampRange"
fixedName TagUuid           = "uuid"
fixedName TagInet      = "inet"
fixedName TagCidr      = "cidr"
fixedName TagMoney     = "money"
fixedName TagSha256    = "sha256"

export
readName : ReadTag -> String
readName (Fixed t)  = fixedName t
readName ReadText   = "text"
readName ReadBytea  = "bytea"
readName ReadVector = "vector"

export
allFixed : List FixedTag
allFixed =
  [ TagBool, TagInt2, TagInt4, TagInt8, TagNatural, TagFloat4, TagFloat8, TagNumeric, TagNumericIntegral, TagTimestamp
  , TagDate, TagInt4Range, TagInt8Range, TagDateRange, TagTimestampRange, TagUuid, TagInet, TagCidr, TagMoney, TagSha256 ]

export
allRead : List ReadTag
allRead = map Fixed allFixed ++ [ReadText, ReadBytea, ReadVector]

------------------------------------------------------------------------------------------------------------------------
-- Members of R and E

||| A function of `R` or `E`, by its arity.
public export
data RMember : Nat -> Type where
  ||| `R.frozen(value)`: a generated export, deeply frozen, typed as itself.
  Frozen          : RMember 1
  ||| `R.kit.at(row, i)`: cell `i`.
  KitAt           : RMember 2
  ||| `R.kit.armCell(row, i)`: the single element of array cell `i` in an armed write's row.
  KitArmCell      : RMember 2
  ||| `R.kit.narrow(text, guard)`: a pattern refinement type's text as its type.
  KitNarrow       : RMember 2
  ||| `R.kit.one(rows, decode)`: the one row of a read of cardinality One.
  KitOne          : RMember 2
  ||| `R.kit.backRead(rows, at, shape, decode)`: a write's read-back as a read's level, its rows and its children's from
  ||| column `at` of the call's row as `shape` lays them out, decoded.
  KitBackRead     : RMember 4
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
  ||| `R.kit.composite(cell, read)`: a composite's text read into its fields.
  KitComposite    : RMember 2
  ||| `R.kit.encode(maxBytes, build)`: an encoder under the input's byte budget.
  KitEncode       : RMember 2
  ||| `R.kit.copy(documents, rowsOf, path, maxBytes, cells)`: a load's PGCOPY stream of one stage, over its documents.
  KitCopy         : RMember 5
  ||| `R.kit.cursor(parts)`: a keyset page's cursor.
  KitCursor       : RMember 1
  ||| `R.kit.keyText(parts)`: a violating row's key text.
  KitKeyText      : RMember 1
  ||| `R.kit.keyPart.<tag>(value)`: a decoded key member's text.
  KitKeyPart      : ReadTag -> RMember 1
  ||| `R.kit.verdictOf(expected)`: a verifier case's judgement of an EXPLAIN document.
  KitVerdictOf    : RMember 1
  ||| `R.kit.handleOf(cell, names)`: an enumeration code's handle, by the code's text (a code no live handle holds is a defect).
  KitHandleOf     : RMember 2
  ||| `R.kit.handleSetOf(cell, names)`: a canonical ascending int2[] of enumeration codes as its handles (unknown, null, duplicate or unsorted codes are a defect).
  KitHandleSetOf  : RMember 2
  ||| `R.kit.detailKeys(detail)`: the violating keys of an error's DETAIL.
  KitDetailKeys   : RMember 1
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
  ||| `R.json.code(handle, codes)`: an enumeration handle's code, a JSON number (a claim's, in the claims' JSON).
  JsonCode        : RMember 2
  ||| `R.json.canonical(entries)`: claims' canonical JSON.
  JsonCanonical   : RMember 1
  ||| `R.json.canonicalArm(claims, arms)`: a claims sum's canonical JSON, its decoded arm's entries (dispatched by `tag`).
  JsonCanonicalArm : RMember 2
  ||| `R.json.page(row)`: a page answered, as JSON.
  JsonPage        : RMember 1
  ||| `E.authorize.read(program, role, input, output)`.
  AuthorizeRead   : RMember 4
  ||| `E.authorize.page(program, role, input, output)`.
  AuthorizePage   : RMember 4
  ||| `E.authorize.write(program, role, input, output)`.
  AuthorizeWrite  : RMember 4
  ||| `E.authorize.snapshot(program, role, input, output)`.
  AuthorizeSnapshot : RMember 4
  ||| `R.den.flow(manifest, kinds)`: a flow's manifest bound to den's runtime, its kinds bound beside it.
  DenFlow         : RMember 2
  ||| `R.den.kind(manifest)`: a kind that fails with no value, bound to den's runtime.
  DenKind         : RMember 1
  ||| `R.den.kindTyped(manifest)`: a kind that fails with a value, bound to den's runtime.
  DenKindTyped    : RMember 1
  ||| `R.den.bind(program, input)`: one end program's call with its input, bound where the module states its types.
  DenBind         : RMember 2
  ||| `R.den.bindExpected(program, input, onExpected)`: one end program with expected conflicts, bound with its input,
  ||| running `onExpected` when a met expected conflict rolls the call back.
  DenBindExpected : RMember 3
  ||| `R.den.bindLoad(program, params, document, ended, onExpected)`: one end program that is a load, bound with its
  ||| scalars and its one document, its end read after it by the flow's Ended query, and expected conflicts run through
  ||| `onExpected`.
  DenBindLoad     : RMember 5

||| A function of `R` passed as a value, never called by the module (its arity is the runtime's call of it).
public export
data RValue : Type where
  ||| `R.kit.noParams`: the encoder of a statement with no parameters.
  NoParams   : RValue

||| Where a member lives: its import and its path under it.
export
memberRef : RMember n -> (Import, List String)
memberRef Frozen          = (Runtime, ["frozen"])
memberRef KitAt           = (Runtime, ["kit", "at"])
memberRef KitArmCell      = (Runtime, ["kit", "armCell"])
memberRef KitNarrow       = (Runtime, ["kit", "narrow"])
memberRef KitOne          = (Runtime, ["kit", "one"])
memberRef KitBackRead     = (Runtime, ["kit", "backRead"])
memberRef KitBody         = (Runtime, ["kit", "body"])
memberRef KitMany         = (Runtime, ["kit", "many"])
memberRef KitSingle       = (Runtime, ["kit", "single"])
memberRef KitNonEmpty     = (Runtime, ["kit", "nonEmpty"])
memberRef KitSome         = (Runtime, ["kit", "some"])
memberRef KitSum          = (Runtime, ["kit", "sum"])
memberRef KitComposite    = (Runtime, ["kit", "composite"])
memberRef KitEncode       = (Runtime, ["kit", "encode"])
memberRef KitCopy         = (Runtime, ["kit", "copy"])
memberRef KitCursor       = (Runtime, ["kit", "cursor"])
memberRef KitKeyText      = (Runtime, ["kit", "keyText"])
memberRef (KitKeyPart t)  = (Runtime, ["kit", "keyPart", readName t])
memberRef KitVerdictOf    = (Runtime, ["kit", "verdictOf"])
memberRef KitHandleOf     = (Runtime, ["kit", "handleOf"])
memberRef KitHandleSetOf  = (Runtime, ["kit", "handleSetOf"])
memberRef KitDetailKeys   = (Runtime, ["kit", "detailKeys"])
memberRef (WireRead t)    = (Runtime, ["wire", readName t])
memberRef WireArray       = (Runtime, ["wire", "array"])
memberRef JsonDecode      = (Runtime, ["json", "decode"])
memberRef JsonObject      = (Runtime, ["json", "object"])
memberRef JsonList        = (Runtime, ["json", "list"])
memberRef JsonSumOf       = (Runtime, ["json", "sumOf"])
memberRef (JsonOf t)      = (Runtime, ["json", "of", readName t])
memberRef JsonCode        = (Runtime, ["json", "code"])
memberRef JsonCanonical   = (Runtime, ["json", "canonical"])
memberRef JsonCanonicalArm = (Runtime, ["json", "canonicalArm"])
memberRef JsonPage        = (Runtime, ["json", "page"])
memberRef AuthorizeRead   = (Edge, ["authorize", "read"])
memberRef AuthorizePage   = (Edge, ["authorize", "page"])
memberRef AuthorizeWrite  = (Edge, ["authorize", "write"])
memberRef AuthorizeSnapshot = (Edge, ["authorize", "snapshot"])
memberRef DenFlow         = (Runtime, ["den", "flow"])
memberRef DenKind         = (Runtime, ["den", "kind"])
memberRef DenKindTyped    = (Runtime, ["den", "kindTyped"])
memberRef DenBind         = (Runtime, ["den", "bind"])
memberRef DenBindExpected = (Runtime, ["den", "bindExpected"])
memberRef DenBindLoad     = (Runtime, ["den", "bindLoad"])

export
valueRef : RValue -> (Import, List String, Nat)
valueRef NoParams   = (Runtime, ["kit", "noParams"], 1)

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

||| A fixed scalar packages/run writes in PostgreSQL's binary form (`wire.write<Tag>`): money has none (its binary form
||| is locale-dependent), so a COPY of it cannot be stated.
public export
data BinaryWriter : FixedTag -> Type where
  BinBool      : BinaryWriter TagBool
  BinInt2      : BinaryWriter TagInt2
  BinInt4      : BinaryWriter TagInt4
  BinInt8      : BinaryWriter TagInt8
  BinNatural   : BinaryWriter TagNatural
  BinFloat4    : BinaryWriter TagFloat4
  BinFloat8    : BinaryWriter TagFloat8
  BinNumeric   : BinaryWriter TagNumeric
  BinNumericIntegral : BinaryWriter TagNumericIntegral
  BinTimestamp      : BinaryWriter TagTimestamp
  BinDate           : BinaryWriter TagDate
  BinInt4Range      : BinaryWriter TagInt4Range
  BinInt8Range      : BinaryWriter TagInt8Range
  BinDateRange      : BinaryWriter TagDateRange
  BinTimestampRange : BinaryWriter TagTimestampRange
  BinUuid           : BinaryWriter TagUuid
  BinInet           : BinaryWriter TagInet
  BinCidr           : BinaryWriter TagCidr
  BinSha256    : BinaryWriter TagSha256

||| Whether the runtime writes a fixed scalar's binary form (the scalar is the index, so a miss names it).
public export
data BinaryRead : FixedTag -> Type where
  Writes      : BinaryWriter t -> BinaryRead t
  NoBinary    : BinaryRead t

export
binaryWriter : (t : FixedTag) -> BinaryRead t
binaryWriter TagBool      = Writes BinBool
binaryWriter TagInt2      = Writes BinInt2
binaryWriter TagInt4      = Writes BinInt4
binaryWriter TagInt8      = Writes BinInt8
binaryWriter TagNatural   = Writes BinNatural
binaryWriter TagFloat4    = Writes BinFloat4
binaryWriter TagFloat8    = Writes BinFloat8
binaryWriter TagNumeric   = Writes BinNumeric
binaryWriter TagNumericIntegral = Writes BinNumericIntegral
binaryWriter TagTimestamp      = Writes BinTimestamp
binaryWriter TagDate           = Writes BinDate
binaryWriter TagInt4Range      = Writes BinInt4Range
binaryWriter TagInt8Range      = Writes BinInt8Range
binaryWriter TagDateRange      = Writes BinDateRange
binaryWriter TagTimestampRange = Writes BinTimestampRange
binaryWriter TagUuid           = Writes BinUuid
binaryWriter TagSha256    = Writes BinSha256
binaryWriter TagInet      = Writes BinInet
binaryWriter TagCidr      = Writes BinCidr
binaryWriter TagMoney     = NoBinary

||| Which kit checks a fixed scalar by `c.<tag>(value, path)`: an encoder and a JSON reader every one, a COPY stream
||| those it writes in binary.
public export
data Checks : Kit -> FixedTag -> Type where
  EveryScalar : (0 _ : NotCopy k) -> Checks k t
  Binary      : (0 _ : BinaryWriter t) -> Checks CopyKit t

||| A method of a kit, by the kit that has it and its arity. A scalar's check and an enumeration's handle are every kit's;
||| a composite, an array, a sum literal, a relation input and a page's own parameters are an encoder's alone; a staged
||| sum's arm field is a COPY stream's alone (a stage holds base values: scalars, codes, arrays of them); a member, an
||| object's reader and a page request are a JSON reader's alone.
public export
data Method : Kit -> Nat -> Type where
  ||| `c.text(value, maxBytes, path)`: well-formed, NFC, at most maxBytes UTF-8 bytes.
  MText       : Method k 3
  ||| `c.textNfc(value, maxBytes, path)`: a text the compiler proved NFC, its bound alone.
  MTextNfc    : Method k 3
  ||| `c.bytea(value, maxBytes, content, path)`.
  MBytea      : Method k 4
  ||| `c.<tag>(value, path)`, on a kit that checks it; a numeric's is `c.numericAny`, a numeric of no declared typmod.
  MScalar     : (t : FixedTag) -> (0 _ : Checks k t) -> Method k 2
  ||| `c.numeric(value, precision, scale, path)`: a numeric of a declared typmod.
  MNumeric       : Method k 4
  ||| `c.vector(value, dimensions, path)`: a pgvector `vector(dimensions)` of finite binary32 components.
  MVector        : Method k 3
  ||| `c.vectorNonZero(value, dimensions, path)`: a non-zero pgvector `vector(dimensions)` (`NonZeroVectors`).
  MVectorNonZero : Method k 3
  ||| `c.handle(value, codes, path)`: an enumeration's handle, refused unless one of `codes`' keys; an encoder answers
  ||| its code's text, a JSON reader the handle, a COPY stream its code's int2.
  MHandle     : Method k 3
  ||| `c.handleSet(values, codes, path)`: a set of distinct enumeration handles; refuses unknown or duplicate handles,
  ||| sorts codes ascending (encoder: canonical array literal; JSON reader: handles in code order; COPY: binary int2[]).
  MHandleSet  : Method k 3
  ||| `c.handleSetText(values, codes, path)`: a set of distinct enumeration handles as UTF-8 array literal text for a
  ||| staged sum arm's `text[]` column.
  MHandleSetText : Method CopyKit 3
  ||| `c.armField(value, tag, oid, element)`: a staged array of a sum's arm field, its one element `element(arm, c)` where
  ||| the value is in the arm `tag`, else empty, of the built-in type `oid`.
  MArmField          : Method CopyKit 4
  ||| `c.armIn(value, tag, oid, next)`: enters an enclosing sum arm when staging a nested sum field, returning `next(arm, c)`
  ||| when `value` is in `tag` and an empty binary array of `oid` otherwise.
  MArmIn             : Method CopyKit 4
  ||| `c.vectorText(value, dimensions, path)`: a pgvector `vector(dimensions)` as UTF-8 text (`[x1,x2,...]`) for a
  ||| staged sum arm's `text[]` column (where pgvector's extension OID is not fixed across databases).
  MVectorText        : Method CopyKit 3
  ||| `c.vectorNonZeroText(value, dimensions, path)`: a non-zero pgvector `vector(dimensions)` (`NonZeroVectors`) as
  ||| UTF-8 text (`[x1,x2,...]`) for a staged sum arm's `text[]` column.
  MVectorNonZeroText : Method CopyKit 3
  ||| `c.byteaText(value, maxBytes, content, path)`: bytes inside a literal, as `\x` text.
  MByteaText  : Method EncodeKit 4
  ||| `c.sha256Text(value, path)`.
  MSha256Text : Method EncodeKit 2
  ||| `c.record(fields)`: a composite literal.
  MRecord     : Method EncodeKit 1
  ||| `c.array(values, path, element)`: an array literal, each element checked by `element(value, c, path)`.
  MArray      : Method EncodeKit 3
  ||| `c.sumOf(value, arms)`.
  MSumOf      : Method EncodeKit 4
  ||| `c.rows(rows, path, fields)`: a relation input's one array of its row type (ROW-ABI), each row a record literal of
  ||| its fields in its heading's order, a row equal to an earlier one refused (a relation input is a set).
  MRows       : Method EncodeKit 3
  ||| `c.parents(rows, columns)`: a child statement's parent columns, one array literal a column of its parent rows.
  MParents    : Method EncodeKit 2
  ||| `c.limit(size)`: a page's size plus one.
  MLimit      : Method EncodeKit 1
  ||| `c.after(from, k, total, validate)`: part k (of total) of a page's cursor, validated against its key column's codec.
  MAfter      : Method EncodeKit 4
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
  ||| `c.firstArm(arms)`: a claims sum's value, the first arm (in order) whose every member reads.
  JFirstArm   : Method JsonKit 1

export
methodName : Method k n -> String
methodName MText              = "text"
methodName MTextNfc           = "textNfc"
methodName MBytea             = "bytea"
methodName (MScalar TagNumeric _) = "numericAny"
methodName (MScalar t _)      = fixedName t
methodName MNumeric           = "numeric"
methodName MVector            = "vector"
methodName MVectorNonZero     = "vectorNonZero"
methodName MHandle            = "handle"
methodName MHandleSet         = "handleSet"
methodName MHandleSetText     = "handleSetText"
methodName MArmField          = "armField"
methodName MArmIn             = "armIn"
methodName MVectorText        = "vectorText"
methodName MVectorNonZeroText = "vectorNonZeroText"
methodName MByteaText         = "byteaText"
methodName MSha256Text        = "sha256Text"
methodName MRecord            = "record"
methodName MArray             = "array"
methodName MSumOf             = "sumOf"
methodName MRows              = "rows"
methodName MParents           = "parents"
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
methodName JFirstArm          = "firstArm"

------------------------------------------------------------------------------------------------------------------------
-- Types of R and E

||| A type of `R` or `E`, by its number of type arguments.
public export
data RType : Nat -> Type where
  TyRead      : RType 4
  TyRoleRead  : RType 4
  TyPage      : RType 5
  TyWrite     : RType 6
  TyLoad      : RType 7
  TySnapshot  : RType 4
  TyRoleSnapshot : RType 4
  TyLogin     : RType 2
  TyRole      : RType 4
  TyPattern   : RType 1
  TyNonEmpty  : RType 1
  TyQuery       : RType 1
  TyWakingQuery : RType 1
  TyAdmin       : RType 0
  TyEndpoints   : RType 3
  ||| `R.DenEnd<Out, L, R, W>`: a den kind's end, from its attempt's keys and the ending's output `Out` to the bound call
  ||| of the program its output chooses, carrying `W` (the flows its programs wake).
  TyDenEnd    : RType 4
  ||| `R.FlowOf<M>`: the den flow a manifest of type `M` binds.
  TyFlowOf    : RType 1
  ||| `R.Sha256`: a SHA-256 digest's branded 32 bytes (docs/generated-module.md).
  TySha256    : RType 0
  ||| `R.VectorInput`: a pgvector input (`Float32Array | ReadonlyArray<number>`).
  TyVectorInput : RType 0

export
typeRef : RType n -> (Import, String)
typeRef TyRead      = (Runtime, "Read")
typeRef TyRoleRead  = (Runtime, "RoleRead")
typeRef TyPage      = (Runtime, "Page")
typeRef TyWrite     = (Runtime, "Write")
typeRef TyLoad      = (Runtime, "Load")
typeRef TySnapshot  = (Runtime, "Snapshot")
typeRef TyRoleSnapshot = (Runtime, "RoleSnapshot")
typeRef TyLogin     = (Runtime, "Login")
typeRef TyRole      = (Runtime, "Role")
typeRef TyPattern   = (Runtime, "Pattern")
typeRef TyNonEmpty  = (Runtime, "NonEmpty")
typeRef TyQuery       = (Edge, "Query")
typeRef TyWakingQuery = (Edge, "WakingQuery")
typeRef TyAdmin       = (Runtime, "Admin")
typeRef TyEndpoints = (Edge, "Endpoints")
typeRef TyDenEnd    = (Runtime, "DenEnd")
typeRef TyFlowOf    = (Runtime, "FlowOf")
typeRef TySha256    = (Runtime, "Sha256")
typeRef TyVectorInput = (Runtime, "VectorInput")

------------------------------------------------------------------------------------------------------------------------
-- The whole table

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

bounded : (k : Kit) -> List SurfaceEntry
bounded k = [method k MText, method k MTextNfc, method k MBytea, method k MNumeric, method k MVector, method k MVectorNonZero]

||| Every fixed scalar a COPY stream writes, each with its writer.
copyScalars : List SurfaceEntry
copyScalars = go allFixed
  where
    go : List FixedTag -> List SurfaceEntry
    go [] = []
    go (t :: ts) = case binaryWriter t of
      Writes w     => method CopyKit (MScalar t (Binary w)) :: go ts
      NoBinary => go ts

||| Every member, value, method and type of the surface, each once.
export
allMembers : List SurfaceEntry
allMembers =
  [ member Frozen, member KitAt, member KitArmCell, member KitNarrow, member KitOne, member KitBackRead, member KitBody, member KitMany, member KitSingle, member KitNonEmpty, member KitSome, member KitSum, member KitComposite
  , member KitEncode, member KitCopy, member KitCursor, member KitKeyText, member KitVerdictOf, member KitHandleOf, member KitHandleSetOf, member WireArray
  , member JsonDecode, member JsonObject, member JsonList, member JsonSumOf, member JsonCode, member JsonCanonical, member JsonCanonicalArm, member JsonPage
  , member AuthorizeRead, member AuthorizePage, member AuthorizeWrite, member AuthorizeSnapshot, value NoParams, member KitDetailKeys
  , member DenFlow, member DenKind, member DenKindTyped, member DenBind, member DenBindExpected, member DenBindLoad ]
  ++ map (member . KitKeyPart) allRead ++ map (member . WireRead) allRead ++ map (member . JsonOf) allRead
  ++ [method EncodeKit MHandle, method JsonKit MHandle, method CopyKit MHandle, method EncodeKit MHandleSet, method JsonKit MHandleSet, method CopyKit MHandleSet, method CopyKit MHandleSetText, method CopyKit MArmField, method CopyKit MArmIn, method CopyKit MVectorText, method CopyKit MVectorNonZeroText]
  ++ bounded EncodeKit ++ map (\t => method EncodeKit (MScalar t (EveryScalar EncodeNotCopy))) allFixed
  ++ bounded JsonKit ++ map (\t => method JsonKit (MScalar t (EveryScalar JsonNotCopy))) allFixed
  ++ bounded CopyKit ++ copyScalars
  ++ [ method EncodeKit MByteaText, method EncodeKit MSha256Text, method EncodeKit MRecord, method EncodeKit MArray
     , method EncodeKit MSumOf, method EncodeKit MRows, method EncodeKit MParents, method EncodeKit MLimit, method EncodeKit MAfter
     , method EncodeKit MPosition, method JsonKit JAt, method JsonKit JMember, method JsonKit JRecord
     , method JsonKit JArray, method JsonKit JSum, method JsonKit JPage, method JsonKit JPageBidirectional, method JsonKit JFirstArm ]
  ++ [ type TyRead, type TyRoleRead, type TyPage, type TyWrite, type TyLoad, type TySnapshot, type TyRoleSnapshot, type TyLogin, type TyRole, type TyPattern, type TyNonEmpty
     , type TyQuery, type TyWakingQuery, type TyAdmin, type TyEndpoints, type TyDenEnd, type TyFlowOf, type TySha256, type TyVectorInput ]

||| An entry's identity: where it lives and its path (a type and a value never share a path's text).
export
entryKey : SurfaceEntry -> String
entryKey e = owner e ++ (if isType e then ":type:" else ":") ++ joinBy "." (path e)

||| No two entries of the surface name one member.
0 surfaceDistinct : length (nub (map Runtime.entryKey Runtime.allMembers)) = length Runtime.allMembers
surfaceDistinct = Refl
