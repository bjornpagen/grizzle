||| What a generated module calls beyond its own code. Two tables, the first going as the runtime is erased (lane
||| BOUNDARY, T2): the runtime surface, every member of `@bjornpagen/grizzle/run` (imported as `R`) and of
||| `@bjornpagen/grizzle/edge` (`E`) a codec, a value or a declaration names, each with its arity in its type, and
||| every method a codec calls on the kit it is handed (`c`), indexed by the kit that has it; and the chunks, the leaf
||| primitives a module carries itself in place of those members (`Chunk`, below). Emit.TsAst prints a call only
||| through these (`ERun`, `EKit`, `ERunValue`, `TRun`, `EChunk`), and `R` and `E` are no name a module can spell
||| otherwise, so an emitter cannot print a member the runtime lacks, a chunk no file declares, nor pass either another
||| number of arguments: the tables are the boundary. `allMembers` lists the surface whole; scripts/boundary.ts holds
||| packages/run and packages/edge to it (each member a function of exactly this arity in the packed package's
||| JavaScript) and type-checks the generated module that names them against the packed package's declarations.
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
  = TagBool | TagInt2 | TagInt4 | TagInt8 | TagFloat4 | TagFloat8 | TagNumeric | TagNumericIntegral | TagTimestamp
  | TagDate | TagUuid | TagInet | TagCidr | TagMoney | TagSha256

||| A wire type's one name in every kit: a fixed scalar, a text, or bytes.
public export
data ReadTag = Fixed FixedTag | ReadText | ReadBytea

export
fixedName : FixedTag -> String
fixedName TagBool      = "bool"
fixedName TagInt2      = "int2"
fixedName TagInt4      = "int4"
fixedName TagInt8      = "int8"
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
  [ TagBool, TagInt2, TagInt4, TagInt8, TagFloat4, TagFloat8, TagNumeric, TagNumericIntegral, TagTimestamp, TagDate
  , TagUuid, TagInet, TagCidr, TagMoney, TagSha256 ]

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
  ||| `R.kit.sum(cell, arms)`: a sum's composite text, by its tag.
  KitSum          : RMember 2
  ||| `R.kit.composite(cell, read)`: a composite's text read into its fields.
  KitComposite    : RMember 2
  ||| `R.kit.encode(maxBytes, build)`: an encoder under the input's byte budget.
  KitEncode       : RMember 2
  ||| `R.kit.copy(rows, maxBytes, cells)`: a load's PGCOPY stream.
  KitCopy         : RMember 3
  ||| `R.kit.cursor(parts)`: a keyset page's cursor.
  KitCursor       : RMember 1
  ||| `R.kit.keyText(parts)`: a live key's or a violating row's key text.
  KitKeyText      : RMember 1
  ||| `R.kit.keyPart.<tag>(value)`: a decoded key member's text.
  KitKeyPart      : ReadTag -> RMember 1
  ||| `R.kit.nextPosition(position)`: a positioned page's cursor.
  KitNextPosition : RMember 1
  ||| `R.kit.verdictOf(expected)`: a verifier case's judgement of an EXPLAIN document.
  KitVerdictOf    : RMember 1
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
  ||| `R.json.page(row)`: a page answered, as JSON.
  JsonPage        : RMember 1
  ||| `E.authorize.read(program, role, input, output)`.
  AuthorizeRead   : RMember 4
  ||| `E.authorize.page(program, role, input, output)`.
  AuthorizePage   : RMember 4
  ||| `E.authorize.write(program, role, input, output)`.
  AuthorizeWrite  : RMember 4

||| A function of `R` passed as a value, never called by the module (its arity is the runtime's call of it).
public export
data RValue : Type where
  ||| `R.kit.noParams`: the encoder of a statement with no parameters.
  NoParams   : RValue
  ||| `R.kit.detailKeys`: the violating keys of an error's DETAIL.
  DetailKeys : RValue

||| Where a member lives: its import and its path under it.
export
memberRef : RMember n -> (Import, List String)
memberRef Frozen          = (Runtime, ["frozen"])
memberRef KitAt           = (Runtime, ["kit", "at"])
memberRef KitNarrow       = (Runtime, ["kit", "narrow"])
memberRef KitOne          = (Runtime, ["kit", "one"])
memberRef KitSum          = (Runtime, ["kit", "sum"])
memberRef KitComposite    = (Runtime, ["kit", "composite"])
memberRef KitEncode       = (Runtime, ["kit", "encode"])
memberRef KitCopy         = (Runtime, ["kit", "copy"])
memberRef KitCursor       = (Runtime, ["kit", "cursor"])
memberRef KitKeyText      = (Runtime, ["kit", "keyText"])
memberRef (KitKeyPart t)  = (Runtime, ["kit", "keyPart", readName t])
memberRef KitNextPosition = (Runtime, ["kit", "nextPosition"])
memberRef KitVerdictOf    = (Runtime, ["kit", "verdictOf"])
memberRef (WireRead t)    = (Runtime, ["wire", readName t])
memberRef WireArray       = (Runtime, ["wire", "array"])
memberRef JsonDecode      = (Runtime, ["json", "decode"])
memberRef JsonObject      = (Runtime, ["json", "object"])
memberRef JsonList        = (Runtime, ["json", "list"])
memberRef JsonSumOf       = (Runtime, ["json", "sumOf"])
memberRef (JsonOf t)      = (Runtime, ["json", "of", readName t])
memberRef JsonCanonical   = (Runtime, ["json", "canonical"])
memberRef JsonPage        = (Runtime, ["json", "page"])
memberRef AuthorizeRead   = (Edge, ["authorize", "read"])
memberRef AuthorizePage   = (Edge, ["authorize", "page"])
memberRef AuthorizeWrite  = (Edge, ["authorize", "write"])

export
valueRef : RValue -> (Import, List String, Nat)
valueRef NoParams   = (Runtime, ["kit", "noParams"], 1)
valueRef DetailKeys = (Runtime, ["kit", "detailKeys"], 1)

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
  BinFloat4    : BinaryWriter TagFloat4
  BinFloat8    : BinaryWriter TagFloat8
  BinNumeric   : BinaryWriter TagNumeric
  BinNumericIntegral : BinaryWriter TagNumericIntegral
  BinTimestamp : BinaryWriter TagTimestamp
  BinDate      : BinaryWriter TagDate
  BinUuid      : BinaryWriter TagUuid
  BinSha256    : BinaryWriter TagSha256

||| Whether the runtime writes a fixed scalar's binary form, naming the scalar when it does not.
public export
data BinaryRead : FixedTag -> Type where
  Writes      : BinaryWriter t -> BinaryRead t
  NoBinaryOf  : (scalar : String) -> BinaryRead t

export
binaryWriter : (t : FixedTag) -> BinaryRead t
binaryWriter TagBool      = Writes BinBool
binaryWriter TagInt2      = Writes BinInt2
binaryWriter TagInt4      = Writes BinInt4
binaryWriter TagInt8      = Writes BinInt8
binaryWriter TagFloat4    = Writes BinFloat4
binaryWriter TagFloat8    = Writes BinFloat8
binaryWriter TagNumeric   = Writes BinNumeric
binaryWriter TagNumericIntegral = Writes BinNumericIntegral
binaryWriter TagTimestamp = Writes BinTimestamp
binaryWriter TagDate      = Writes BinDate
binaryWriter TagUuid      = Writes BinUuid
binaryWriter TagSha256    = Writes BinSha256
binaryWriter TagInet      = NoBinaryOf "inet"
binaryWriter TagCidr      = NoBinaryOf "cidr"
binaryWriter TagMoney     = NoBinaryOf "money"

||| Which kit checks a fixed scalar by `c.<tag>(value, path)`: an encoder and a JSON reader every one, a COPY stream
||| those it writes in binary.
public export
data Checks : Kit -> FixedTag -> Type where
  EveryScalar : (0 _ : NotCopy k) -> Checks k t
  Binary      : (0 _ : BinaryWriter t) -> Checks CopyKit t

||| A method of a kit, by the kit that has it and its arity. A scalar's check is every kit's; a composite, an array, a
||| sum, a relation input and a page's own parameters are an encoder's alone (a COPY column is a scalar by type); a
||| member, an object's reader and a page request are a JSON reader's alone.
public export
data Method : Kit -> Nat -> Type where
  ||| `c.text(value, maxBytes, path)`: well-formed, NFC, at most maxBytes UTF-8 bytes.
  MText       : Method k 3
  ||| `c.textNfc(value, maxBytes, path)`: a text the compiler proved NFC, its bound alone.
  MTextNfc    : Method k 3
  ||| `c.bytea(value, maxBytes, path)`.
  MBytea      : Method k 3
  ||| `c.<tag>(value, path)`, on a kit that checks it; a numeric's is `c.numericAny`, a numeric of no declared typmod.
  MScalar     : (t : FixedTag) -> (0 _ : Checks k t) -> Method k 2
  ||| `c.numeric(value, precision, scale, path)`: a numeric of a declared typmod.
  MNumeric    : Method k 4
  ||| `c.byteaText(value, maxBytes, path)`: bytes inside a literal, as `\x` text.
  MByteaText  : Method EncodeKit 3
  ||| `c.sha256Text(value, path)`.
  MSha256Text : Method EncodeKit 2
  ||| `c.record(fields)`: a composite literal.
  MRecord     : Method EncodeKit 1
  ||| `c.array(values, path, element)`: an array literal, each element checked by `element(value, c, path)`.
  MArray      : Method EncodeKit 3
  ||| `c.sumOf(value, arms)`.
  MSumOf      : Method EncodeKit 2
  ||| `c.rows(rows, path, fields)`: a relation input's composite-array literal.
  MRows       : Method EncodeKit 3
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

export
methodName : Method k n -> String
methodName MText              = "text"
methodName MTextNfc           = "textNfc"
methodName MBytea             = "bytea"
methodName (MScalar TagNumeric _) = "numericAny"
methodName (MScalar t _)      = fixedName t
methodName MNumeric           = "numeric"
methodName MByteaText         = "byteaText"
methodName MSha256Text        = "sha256Text"
methodName MRecord            = "record"
methodName MArray             = "array"
methodName MSumOf             = "sumOf"
methodName MRows              = "rows"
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

------------------------------------------------------------------------------------------------------------------------
-- Types of R and E

||| A type of `R` or `E`, by its number of type arguments.
public export
data RType : Nat -> Type where
  TyRead      : RType 3
  TyPage      : RType 4
  TyWrite     : RType 4
  TyLoad      : RType 4
  TyWatch     : RType 3
  TyLogin     : RType 2
  TyRole      : RType 2
  TyPattern   : RType 1
  TyQueryDb   : RType 0
  TyDeadline  : RType 0
  TyAdmin     : RType 0
  TyEndpoints : RType 1

export
typeRef : RType n -> (Import, String)
typeRef TyRead      = (Runtime, "Read")
typeRef TyPage      = (Runtime, "Page")
typeRef TyWrite     = (Runtime, "Write")
typeRef TyLoad      = (Runtime, "Load")
typeRef TyWatch     = (Runtime, "Watch")
typeRef TyLogin     = (Runtime, "Login")
typeRef TyRole      = (Runtime, "Role")
typeRef TyPattern   = (Runtime, "Pattern")
typeRef TyQueryDb   = (Runtime, "QueryDb")
typeRef TyDeadline  = (Runtime, "Deadline")
typeRef TyAdmin     = (Runtime, "Admin")
typeRef TyEndpoints = (Edge, "Endpoints")

------------------------------------------------------------------------------------------------------------------------
-- The whole table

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
      NoBinaryOf _ => go ts

||| Every member, value, method and type of the surface, each once.
export
allMembers : List SurfaceEntry
allMembers =
  [ member Frozen, member KitAt, member KitNarrow, member KitOne, member KitSum, member KitComposite, member KitEncode
  , member KitCopy, member KitCursor, member KitKeyText, member KitNextPosition, member KitVerdictOf, member WireArray
  , member JsonDecode, member JsonObject, member JsonList, member JsonSumOf, member JsonCanonical, member JsonPage
  , member AuthorizeRead, member AuthorizePage, member AuthorizeWrite, value NoParams, value DetailKeys ]
  ++ map (member . KitKeyPart) allRead ++ map (member . WireRead) allRead ++ map (member . JsonOf) allRead
  ++ bounded EncodeKit ++ map (\t => method EncodeKit (MScalar t (EveryScalar EncodeNotCopy))) allFixed
  ++ bounded JsonKit ++ map (\t => method JsonKit (MScalar t (EveryScalar JsonNotCopy))) allFixed
  ++ bounded CopyKit ++ copyScalars
  ++ [ method EncodeKit MByteaText, method EncodeKit MSha256Text, method EncodeKit MRecord, method EncodeKit MArray
     , method EncodeKit MSumOf, method EncodeKit MRows, method EncodeKit MLimit, method EncodeKit MAfter
     , method EncodeKit MPosition, method JsonKit JAt, method JsonKit JMember, method JsonKit JRecord
     , method JsonKit JArray, method JsonKit JSum, method JsonKit JPage, method JsonKit JPageBidirectional ]
  ++ [ type TyRead, type TyPage, type TyWrite, type TyLoad, type TyWatch, type TyLogin, type TyRole, type TyPattern
     , type TyQueryDb, type TyDeadline, type TyAdmin, type TyEndpoints ]

||| An entry's identity: where it lives and its path (a type and a value never share a path's text).
export
entryKey : SurfaceEntry -> String
entryKey e = owner e ++ (if isType e then ":type:" else ":") ++ joinBy "." (path e)

||| No two entries of the surface name one member.
0 surfaceDistinct : length (nub (map Runtime.entryKey Runtime.allMembers)) = length Runtime.allMembers
surfaceDistinct = Refl

------------------------------------------------------------------------------------------------------------------------
-- Chunks: the leaf primitives a generated module carries

||| A leaf primitive a generated module carries in place of a runtime member, by the arity of its function: one
||| tsc-checked, unit-tested file of compiler/lower/chunks each (named for it in kebab case), whose text, dependencies
||| and imports from "effect" Grizzle.Emit.ChunkText holds (generated from those files by scripts/gen/chunks.ts, which
||| also proves each arity here equal to the function's). A chunk is a value function: it takes no program, statement,
||| refusal table or form, so a module that carries one is still specialized code, and Emit.TsAst prints a chunk only
||| where the module calls it (Grizzle.Emit.Chunks' chunksOf), so a module holds no dead helper.
public export
data Chunk : Nat -> Type where
  ||| compiler/lower/chunks/array-elements.ts
  ArrayElements : Chunk 1
  ||| compiler/lower/chunks/array-literal.ts
  ArrayLiteral : Chunk 1
  ||| compiler/lower/chunks/array-pair.ts
  ArrayPair : Chunk 1
  ||| compiler/lower/chunks/binary-bool.ts
  BinaryBool : Chunk 1
  ||| compiler/lower/chunks/binary-date.ts
  BinaryDate : Chunk 1
  ||| compiler/lower/chunks/binary-fixed.ts
  BinaryFixed : Chunk 2
  ||| compiler/lower/chunks/binary-float4.ts
  BinaryFloat4 : Chunk 1
  ||| compiler/lower/chunks/binary-float8.ts
  BinaryFloat8 : Chunk 1
  ||| compiler/lower/chunks/binary-int2.ts
  BinaryInt2 : Chunk 1
  ||| compiler/lower/chunks/binary-int4.ts
  BinaryInt4 : Chunk 1
  ||| compiler/lower/chunks/binary-int8.ts
  BinaryInt8 : Chunk 1
  ||| compiler/lower/chunks/binary-numeric.ts
  BinaryNumeric : Chunk 1
  ||| compiler/lower/chunks/binary-timestamp.ts
  BinaryTimestamp : Chunk 1
  ||| compiler/lower/chunks/binary-uuid.ts
  BinaryUuid : Chunk 1
  ||| compiler/lower/chunks/bytea-text.ts
  ByteaText : Chunk 1
  ||| compiler/lower/chunks/cell-at.ts
  CellAt : Chunk 2
  ||| compiler/lower/chunks/civil-from-days.ts
  CivilFromDays : Chunk 1
  ||| compiler/lower/chunks/civil-text.ts
  CivilText : Chunk 3
  ||| compiler/lower/chunks/composite-items.ts
  CompositeItems : Chunk 1
  ||| compiler/lower/chunks/composite-literal.ts
  CompositeLiteral : Chunk 1
  ||| compiler/lower/chunks/copy-stream.ts
  CopyStream : Chunk 1
  ||| compiler/lower/chunks/copy-tuple.ts
  CopyTuple : Chunk 1
  ||| compiler/lower/chunks/cursor-of.ts
  CursorOf : Chunk 1
  ||| compiler/lower/chunks/cursor-parts.ts
  CursorParts : Chunk 1
  ||| compiler/lower/chunks/days-from-civil.ts
  DaysFromCivil : Chunk 3
  ||| compiler/lower/chunks/fits-numeric.ts
  FitsNumeric : Chunk 3
  ||| compiler/lower/chunks/float-text.ts
  FloatText : Chunk 1
  ||| compiler/lower/chunks/is-decimal.ts
  IsDecimal : Chunk 1
  ||| compiler/lower/chunks/is-nfc.ts
  IsNfc : Chunk 1
  ||| compiler/lower/chunks/is-uuid.ts
  IsUuid : Chunk 1
  ||| compiler/lower/chunks/item-text.ts
  ItemText : Chunk 2
  ||| compiler/lower/chunks/json-timestamp.ts
  JsonTimestamp : Chunk 1
  ||| compiler/lower/chunks/literal-items.ts
  LiteralItems : Chunk 2
  ||| compiler/lower/chunks/micros-text.ts
  MicrosText : Chunk 2
  ||| compiler/lower/chunks/only-row.ts
  OnlyRow : Chunk 1
  ||| compiler/lower/chunks/quoted-item.ts
  QuotedItem : Chunk 1
  ||| compiler/lower/chunks/read-big-integer.ts
  ReadBigInteger : Chunk 1
  ||| compiler/lower/chunks/read-bool.ts
  ReadBool : Chunk 1
  ||| compiler/lower/chunks/read-bytea-hex.ts
  ReadByteaHex : Chunk 1
  ||| compiler/lower/chunks/read-civil.ts
  ReadCivil : Chunk 5
  ||| compiler/lower/chunks/read-date.ts
  ReadDate : Chunk 1
  ||| compiler/lower/chunks/read-float.ts
  ReadFloat : Chunk 1
  ||| compiler/lower/chunks/read-integer.ts
  ReadInteger : Chunk 1
  ||| compiler/lower/chunks/read-json-timestamp.ts
  ReadJsonTimestamp : Chunk 1
  ||| compiler/lower/chunks/read-numeric.ts
  ReadNumeric : Chunk 1
  ||| compiler/lower/chunks/read-sha256.ts
  ReadSha256 : Chunk 1
  ||| compiler/lower/chunks/read-timestamp.ts
  ReadTimestamp : Chunk 1
  ||| compiler/lower/chunks/sum-literal.ts
  SumLiteral : Chunk 4
  ||| compiler/lower/chunks/utf8-bytes.ts
  Utf8Bytes : Chunk 1
  ||| compiler/lower/chunks/utf8-length.ts
  Utf8Length : Chunk 1
  ||| compiler/lower/chunks/write-date.ts
  WriteDate : Chunk 1
  ||| compiler/lower/chunks/write-timestamp.ts
  WriteTimestamp : Chunk 1

||| A chunk of any arity.
public export
data AnyChunk : Type where
  MkAnyChunk : {n : Nat} -> Chunk n -> AnyChunk

||| A chunk's name: the one its file exports and a module declares.
export
chunkName : Chunk n -> String
chunkName ArrayElements = "arrayElements"
chunkName ArrayLiteral = "arrayLiteral"
chunkName ArrayPair = "arrayPair"
chunkName BinaryBool = "binaryBool"
chunkName BinaryDate = "binaryDate"
chunkName BinaryFixed = "binaryFixed"
chunkName BinaryFloat4 = "binaryFloat4"
chunkName BinaryFloat8 = "binaryFloat8"
chunkName BinaryInt2 = "binaryInt2"
chunkName BinaryInt4 = "binaryInt4"
chunkName BinaryInt8 = "binaryInt8"
chunkName BinaryNumeric = "binaryNumeric"
chunkName BinaryTimestamp = "binaryTimestamp"
chunkName BinaryUuid = "binaryUuid"
chunkName ByteaText = "byteaText"
chunkName CellAt = "cellAt"
chunkName CivilFromDays = "civilFromDays"
chunkName CivilText = "civilText"
chunkName CompositeItems = "compositeItems"
chunkName CompositeLiteral = "compositeLiteral"
chunkName CopyStream = "copyStream"
chunkName CopyTuple = "copyTuple"
chunkName CursorOf = "cursorOf"
chunkName CursorParts = "cursorParts"
chunkName DaysFromCivil = "daysFromCivil"
chunkName FitsNumeric = "fitsNumeric"
chunkName FloatText = "floatText"
chunkName IsDecimal = "isDecimal"
chunkName IsNfc = "isNfc"
chunkName IsUuid = "isUuid"
chunkName ItemText = "itemText"
chunkName JsonTimestamp = "jsonTimestamp"
chunkName LiteralItems = "literalItems"
chunkName MicrosText = "microsText"
chunkName OnlyRow = "onlyRow"
chunkName QuotedItem = "quotedItem"
chunkName ReadBigInteger = "readBigInteger"
chunkName ReadBool = "readBool"
chunkName ReadByteaHex = "readByteaHex"
chunkName ReadCivil = "readCivil"
chunkName ReadDate = "readDate"
chunkName ReadFloat = "readFloat"
chunkName ReadInteger = "readInteger"
chunkName ReadJsonTimestamp = "readJsonTimestamp"
chunkName ReadNumeric = "readNumeric"
chunkName ReadSha256 = "readSha256"
chunkName ReadTimestamp = "readTimestamp"
chunkName SumLiteral = "sumLiteral"
chunkName Utf8Bytes = "utf8Bytes"
chunkName Utf8Length = "utf8Length"
chunkName WriteDate = "writeDate"
chunkName WriteTimestamp = "writeTimestamp"

||| Every chunk, in table order (the order a module declares the chunks it carries).
export
allChunks : List AnyChunk
allChunks =
  [ MkAnyChunk ArrayElements
  , MkAnyChunk ArrayLiteral
  , MkAnyChunk ArrayPair
  , MkAnyChunk BinaryBool
  , MkAnyChunk BinaryDate
  , MkAnyChunk BinaryFixed
  , MkAnyChunk BinaryFloat4
  , MkAnyChunk BinaryFloat8
  , MkAnyChunk BinaryInt2
  , MkAnyChunk BinaryInt4
  , MkAnyChunk BinaryInt8
  , MkAnyChunk BinaryNumeric
  , MkAnyChunk BinaryTimestamp
  , MkAnyChunk BinaryUuid
  , MkAnyChunk ByteaText
  , MkAnyChunk CellAt
  , MkAnyChunk CivilFromDays
  , MkAnyChunk CivilText
  , MkAnyChunk CompositeItems
  , MkAnyChunk CompositeLiteral
  , MkAnyChunk CopyStream
  , MkAnyChunk CopyTuple
  , MkAnyChunk CursorOf
  , MkAnyChunk CursorParts
  , MkAnyChunk DaysFromCivil
  , MkAnyChunk FitsNumeric
  , MkAnyChunk FloatText
  , MkAnyChunk IsDecimal
  , MkAnyChunk IsNfc
  , MkAnyChunk IsUuid
  , MkAnyChunk ItemText
  , MkAnyChunk JsonTimestamp
  , MkAnyChunk LiteralItems
  , MkAnyChunk MicrosText
  , MkAnyChunk OnlyRow
  , MkAnyChunk QuotedItem
  , MkAnyChunk ReadBigInteger
  , MkAnyChunk ReadBool
  , MkAnyChunk ReadByteaHex
  , MkAnyChunk ReadCivil
  , MkAnyChunk ReadDate
  , MkAnyChunk ReadFloat
  , MkAnyChunk ReadInteger
  , MkAnyChunk ReadJsonTimestamp
  , MkAnyChunk ReadNumeric
  , MkAnyChunk ReadSha256
  , MkAnyChunk ReadTimestamp
  , MkAnyChunk SumLiteral
  , MkAnyChunk Utf8Bytes
  , MkAnyChunk Utf8Length
  , MkAnyChunk WriteDate
  , MkAnyChunk WriteTimestamp ]

||| A name a chunk imports from "effect": a value, or a type (`import type`).
public export
data EffectName = EffectValue String | EffectType String

||| A chunk's name, of any arity.
export
anyChunkName : AnyChunk -> String
anyChunkName (MkAnyChunk c) = chunkName c

||| No two chunks share a name, so a chunk's name is its identity in a module.
0 chunkNamesDistinct : length (nub (map Runtime.anyChunkName Runtime.allChunks)) = length Runtime.allChunks
chunkNamesDistinct = Refl
