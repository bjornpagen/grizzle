||| The generated codecs: the function half of a generated module (docs/generated-module.md "Codecs"), printed as
||| TypeScript expressions from the wire layouts Grizzle.Emit.Contract states.
|||
||| Every codec is straight-line: a decoder is one object literal of runtime wire readers over a row's cells, an encoder
||| one call of the runtime's encode kit whose checks (NFC, byte bounds, the input's byte budget) refuse with the
||| member's path before any I/O. No codec checks a pattern or a value domain (PostgreSQL's domain CHECK does), keeps
||| state, or holds a DFA table. Each wire type has exactly one TypeScript type (`wireType`), one cell reader
||| (`readCell`), one parameter writer (`writeParam`) and one tag (`fixedOf`, Grizzle.Emit.Runtime) shared by keys, claims and JSON, so the
||| declarations (Emit.Dts), the values (Emit.Js) and the endpoints (Emit.Http) cannot disagree on a member.
module Grizzle.Emit.Codecs

import Data.List
import Data.List1
import Data.String
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Desc.Ast
import Grizzle.Emit.TsAst
import Grizzle.Emit.Runtime
import Grizzle.Refusal
import Data.Vect
import Data.Fin
import Decidable.Equality
import Grizzle.Sql.Ast
import Grizzle.Name
import Grizzle.Emit.Contract
import Grizzle.Program
import Grizzle.Json
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Names

||| A name with its first letter upper-cased (`titles` -> `Titles`).
export
capitalized : String -> String
capitalized s = case unpack s of
  [] => ""
  (c :: cs) => pack (toUpper c :: cs)

||| A codec's parameter: `r` a row, `rows` every row, `e` an element, `a` a sum arm, `c` the kit, `i` an input,
||| `p` a payload, `k` claims. Fixed identifiers (`tsIdent` is total and leaves a valid identifier unchanged).
public export
param : String -> TsName
param = tsIdent

public export
local : String -> TsExpr
local s = EName (param s)

||| A generated export's value: `R.frozen(e)`, the runtime's deep freeze typed as the identity, so the value's object
||| literal keeps its contextual type (an arrow's parameters are typed by the export's declared type; `Object.freeze`
||| would type them `any` and widen literal members).
public export
frozen : TsExpr -> TsExpr
frozen e = ERun Frozen [e]

public export
strings : List String -> TsExpr
strings ss = EArray (map EString ss)

public export
natExpr : Nat -> TsExpr
natExpr n = EInteger (natToInteger n)

public export
bits64Expr : Bits64 -> TsExpr
bits64Expr b = EInteger (cast b)

||| The expression an input path names under `root` (`i.a.b`).
public export
pathOf : TsExpr -> List String -> TsExpr
pathOf = foldl EProp

-- ---------------------------------------------------------------------------------------------------------------
-- Types: one TypeScript type per wire type

||| A scalar's TypeScript type: exact integers `bigint`, numerics their canonical decimal text, digests their 32 bytes,
||| transaction-time timestamps `bigint` epoch microseconds, dates `number` epoch days, bytes `Uint8Array`; network
||| addresses and money their PostgreSQL text.
export
scalarType : WireScalar -> TsType
scalarType WBool      = TBoolean
scalarType WInt2      = TNumber
scalarType WInt4      = TNumber
scalarType WInt8      = TBigint
scalarType WNatural   = TBigint
scalarType WFloat4    = TNumber
scalarType WFloat8    = TNumber
scalarType (WNumeric NumericIntegral) = TBigint
scalarType (WNumeric _) = TString
scalarType WTimestamp = TBigint
scalarType WDate      = TNumber
scalarType WUuid      = TString
scalarType WInet      = TString
scalarType WCidr      = TString
scalarType WMoney     = TString
scalarType WSha256    = TBytes

||| A domain's TypeScript type: its alias by name (Emit.Dts declares `export type <Name> = R.Pattern<"...">` for a
||| pattern domain, its base type otherwise), so tsc evaluates each pattern once, wherever the domain is used.
export
domainType : DomainRef -> TsType
domainType d = TRef (tsIdent (name d)) []

mutual
  ||| The TypeScript type of a wire value. Composites and sums print inline here; Emit.Dts names the composites of
  ||| a program's input and output (`<Prog>Input`, `<Prog>Row` and their members) and refers to them by name.
  export
  wireType : Wire -> TsType
  wireType (Scalar s)     = scalarType s
  wireType (Text _)       = TString
  wireType (Bytea _ _)    = TBytes
  wireType (Domain d _)   = domainType d
  wireType (Record fs)  = TRecord (fieldTypes fs)
  wireType (Array w)      = TArray (wireType w)
  wireType (Sum (a ::: as)) = TUnion (armType a ::: armTypes as)
  wireType (EnumCodes _ hs)  = TUnion (map (TLitString . snd) hs)

  export
  fieldTypes : List (String, Wire) -> List TsField
  fieldTypes [] = []
  fieldTypes ((k, w) :: fs) = MkTsField k (wireType w) :: fieldTypes fs

  armType : (String, List (String, Wire)) -> TsType
  armType (tag, fs) = TRecord (MkTsField "tag" (TLitString tag) :: fieldTypes fs)

  armTypes : List (String, List (String, Wire)) -> List TsType
  armTypes [] = []
  armTypes (a :: as) = armType a :: armTypes as

||| A scalar wire: a scalar, a text, bytes, or a refinement type over one. What a key member and a COPY column are by
||| type, so a composite, array or sum key or column cannot be stated.
public export
data ScalarWire : Type where
  ScalarOf  : WireScalar -> ScalarWire
  TextOf    : TextFacts -> ScalarWire
  ByteaOf   : (maxBytes : Bits64) -> ByteContent -> ScalarWire
  DomainOf  : DomainRef -> ScalarWire -> ScalarWire

||| A scalar wire as the wire it is.
export
scalarWire : ScalarWire -> Wire
scalarWire (ScalarOf s)   = Scalar s
scalarWire (TextOf f)     = Text f
scalarWire (ByteaOf b c)  = Bytea b c
scalarWire (DomainOf d w) = Domain d (scalarWire w)

||| A wire read as a scalar wire, or the kind it is instead (the adapter's one check, naming what it met).
public export
data ScalarRead : Type where
  IsScalar  : ScalarWire -> ScalarRead
  NotScalar : (kind : String) -> ScalarRead

export
readScalar : Wire -> ScalarRead
readScalar (Scalar s)   = IsScalar (ScalarOf s)
readScalar (Text f)     = IsScalar (TextOf f)
readScalar (Bytea b c)  = IsScalar (ByteaOf b c)
readScalar (Domain d w) = case readScalar w of
  IsScalar sw => IsScalar (DomainOf d sw)
  NotScalar k => NotScalar k
readScalar (Record _) = NotScalar "composite"
readScalar (Array _)    = NotScalar "array"
readScalar (Sum _)      = NotScalar "sum"
readScalar (EnumCodes _ _) = NotScalar "enumeration"

||| A scalar's tag in every kit (Grizzle.Emit.Runtime): `c.int8`, `R.wire.int8`, `R.kit.keyPart.int8`, `R.json.of.int8`.
public export
fixedOf : WireScalar -> FixedTag
fixedOf WBool      = TagBool
fixedOf WInt2      = TagInt2
fixedOf WInt4      = TagInt4
fixedOf WInt8      = TagInt8
fixedOf WNatural   = TagNatural
fixedOf WFloat4    = TagFloat4
fixedOf WFloat8    = TagFloat8
fixedOf (WNumeric NumericIntegral) = TagNumericIntegral
fixedOf (WNumeric _) = TagNumeric
fixedOf WTimestamp = TagTimestamp
fixedOf WDate      = TagDate
fixedOf WUuid      = TagUuid
fixedOf WInet      = TagInet
fixedOf WCidr      = TagCidr
fixedOf WMoney     = TagMoney
fixedOf WSha256    = TagSha256

||| A scalar wire's tag in every kit.
public export
readTagOf : ScalarWire -> ReadTag
readTagOf (ScalarOf s)   = Fixed (fixedOf s)
readTagOf (TextOf _)     = ReadText
readTagOf (ByteaOf _ _)  = ReadBytea
readTagOf (DomainOf _ w) = readTagOf w

||| An enumerated type's live handles by their codes' texts (`R.kit.handleOf`'s names): `{ "0": "a", "2": "c" }`.
export
handleNames : List1 (Nat, String) -> TsExpr
handleNames hs = EObject (map (\(c, h) => (show c, EString h)) (forget hs))

||| An enumerated type's live codes by their handles (`c.handle`'s codes): `{ a: 0, c: 2 }`.
export
handleCodes : List1 (Nat, String) -> TsExpr
handleCodes hs = EObject (map (\(c, h) => (h, natExpr c)) (forget hs))

-- ---------------------------------------------------------------------------------------------------------------
-- Decoders: a row's text cells to fixed-shape object literals

cellOf : TsExpr -> Nat -> TsExpr
cellOf row i = ERun KitAt [row, natExpr i]

||| A parameter that may go unread: an arrow over fields that may be none (a sum arm with no field, an empty heading) names its
||| parameter `_x` when it reads nothing, which `noUnusedParameters` admits.
public export
paramFor : List a -> String -> TsName
paramFor [] s = param ("_" ++ s)
paramFor _  s = param s

||| An arrow handed a kit over fields that may be none reads its kit only when there is a field.
public export
kitUseFor : List a -> KitUse
kitUseFor [] = IgnoresKit
kitUseFor _  = UsesKit

||| A pattern refinement type's guard, declared once per module (Emit.Js `DLocal`): `is<Name>`.
export
guardName : DomainRef -> TsName
guardName d = tsIdent ("is" ++ capitalized (name d))

mutual
  ||| The value of one text cell: `R.wire.<reader>(cell)`; a pattern refinement type's text narrowed once by
  ||| `R.kit.narrow` and the module's guard for it (sound: the column is the domain, whose CHECK held when the row was
  ||| written); a refinement type without a pattern is its base's value; a composite parsed once (`R.kit.composite`) and
  ||| read into its fields by position; an array element-wise; a sum by its tag (`R.kit.sum`: field 0 the tag, the
  ||| arm's fields after it).
  export
  readCell : Wire -> TsExpr -> TsExpr
  readCell (Domain d w) cell = case pattern d of
    Pattern _ => ERun KitNarrow [readCell w cell, EName (guardName d)]
    NoPattern => readCell w cell
  readCell (Scalar s)       cell = ERun (WireRead (Fixed (fixedOf s))) [cell]
  readCell (Text _)         cell = ERun (WireRead ReadText) [cell]
  readCell (Bytea _ _)      cell = ERun (WireRead ReadBytea) [cell]
  readCell (Record fs)    cell =
    ERun KitComposite [cell, EArrow [paramFor fs "f"] (EObject (readFields fs (local "f")))]
  readCell (Array w)        cell =
    ECall (EProp (ERun WireArray [cell]) "map") [EArrow [param "e"] (readCell w (local "e"))]
  readCell (Sum (a ::: as)) cell = ERun KitSum [cell, EObject (armReader a :: armReaders as)]
  readCell (EnumCodes _ hs)    cell = ERun KitHandleOf [cell, handleNames hs]

  ||| The members of `fields`, member n read from cell n of `row` (an expression of `Cells`).
  export
  readFields : List (String, Wire) -> TsExpr -> List (String, TsExpr)
  readFields fs row = go 0 fs
    where
      go : Nat -> List (String, Wire) -> List (String, TsExpr)
      go _ [] = []
      go i ((k, w) :: rest) = (k, readCell w (cellOf row i)) :: go (S i) rest

  ||| An arm's reader: the arm's fields, the sum's fields after its tag.
  armReader : (String, List (String, Wire)) -> (String, TsExpr)
  armReader (tag, fs) = (tag, EArrow [paramFor fs "a"] (EObject (("tag", EString tag) :: readFields fs (local "a"))))

  armReaders : List (String, List (String, Wire)) -> List (String, TsExpr)
  armReaders [] = []
  armReaders (a :: as) = armReader a :: armReaders as

||| Where a result row's fields come from: one column per field, or one composite column holding them all (a write's
||| read-back, a load's apply result).
public export
data RowSource : Type where
  Columns   : RowSource
  OneRecord : RowSource

||| One row's decoder: `(r) => ({ ... })`, what `Page.decode` is.
export
rowDecoder : RowSource -> List (String, Wire) -> TsExpr
rowDecoder Columns   fs = EArrow [paramFor fs "r"] (EObject (readFields fs (local "r")))
rowDecoder OneRecord fs =
  EArrow [param "r"]
    (ERun KitComposite [cellOf (local "r") 0, EArrow [paramFor fs "f"] (EObject (readFields fs (local "f")))])

||| A read's decoder over every row: `R.kit.one(rows, f)` (exactly one row, else a defect) or `rows.map(f)` (the
||| rows in result-key order, which the statement's ORDER BY fixed).
export
rowsDecoder : Cardinality -> RowSource -> List (String, Wire) -> TsExpr
rowsDecoder One  src fs = EArrow [param "rows"] (ERun KitOne [local "rows", rowDecoder src fs])
rowsDecoder Many src fs = EArrow [param "rows"] (ECall (EProp (local "rows") "map") [rowDecoder src fs])

-- ---------------------------------------------------------------------------------------------------------------
-- Encoders: an input to its parameters, checked before any I/O

||| Where a written value goes: a statement's own parameter (bytes bound in binary), or a field or element of a
||| composite or array literal (bytes as their `\\x` hex text, since a literal is text).
public export
data ValueSite : Type where
  AsParam   : ValueSite
  InLiteral : ValueSite

||| A refused member's path: known when the encoder is printed, or under an element whose index only the runtime
||| knows (`c.rows` and `c.array` hand their element writer its path, `q`, the outer path and the index).
public export
data MemberPath : Type where
  Static : List String -> MemberPath
  Under  : TsName -> List String -> MemberPath

public export
pathExpr : MemberPath -> TsExpr
pathExpr (Static p)  = strings p
pathExpr (Under q p) = case p of
  [] => EName q
  _  => ECall (EProp (EName q) "concat") [strings p]

child : MemberPath -> String -> MemberPath
child (Static p)  k = Static (p ++ [k])
child (Under q p) k = Under q (p ++ [k])

||| A scalar's check on any kit: a text by its byte bound and, unless the compiler proved it NFC-closed, NFC
||| (`c.text`; `c.textNfc` checks the bound alone), bytes by their bound and content, or a fixed scalar by its tag.
public export
data ScalarCall : Kit -> Type where
  Bounded     : Method k 3 -> Bits64 -> ScalarCall k
  BytesCall   : Bits64 -> ByteContent -> ScalarCall k
  ||| A numeric of a declared typmod: `c.numeric(value, precision, scale, path)`.
  NumericCall : (precision : Bits32) -> (scale : Int32) -> ScalarCall k
  FixedCall   : FixedTag -> ScalarCall k

public export
scalarCall : ScalarWire -> ScalarCall k
scalarCall (TextOf (MkTextFacts bytes CheckNfc))  = Bounded MText bytes
scalarCall (TextOf (MkTextFacts bytes ProvedNfc)) = Bounded MTextNfc bytes
scalarCall (ByteaOf bytes content) = BytesCall bytes content
scalarCall (ScalarOf (WNumeric (NumericFixed p sc _))) = NumericCall p sc
scalarCall (ScalarOf s)    = FixedCall (fixedOf s)
scalarCall (DomainOf _ w)  = scalarCall w

public export
byteCall : Method k 4 -> Bits64 -> ByteContent -> TsExpr -> MemberPath -> TsExpr
byteCall method bytes content v p = EKit method [v, bits64Expr bytes, EString (kind content), pathExpr p]
  where
    kind : ByteContent -> String
    kind ContentUtf8 = "utf8"
    kind ContentOpaque = "opaque"

||| A scalar's check and value on an encoder's or a JSON reader's kit, which check every fixed scalar
||| (`c.<tag>(value, path)`). Every byte counts toward the input's budget, which `R.kit.encode` and `R.json.decode` hold.
public export
writeScalar : (k : Kit) -> (0 _ : NotCopy k) -> ScalarWire -> TsExpr -> MemberPath -> TsExpr
writeScalar k nc w v p = case scalarCall {k} w of
  Bounded m bytes  => EKit m [v, bits64Expr bytes, pathExpr p]
  BytesCall b c    => byteCall (MBytea {k}) b c v p
  NumericCall pr sc => EKit {k} MNumeric [v, EInteger (cast pr), EInteger (cast sc), pathExpr p]
  FixedCall t      => EKit (MScalar t (EveryScalar nc)) [v, pathExpr p]

||| A COPY column's check and binary form (`c.<tag>(value, path)` on CopyCheck), under the budget `R.kit.copy` holds; a
||| fixed scalar the runtime writes in no binary form is an ICE naming it (inet, cidr, money).
public export
copyScalar : ScalarWire -> TsExpr -> MemberPath -> Outcome TsExpr
copyScalar w v p = case scalarCall {k = CopyKit} w of
  Bounded m bytes  => Done (EKit m [v, bits64Expr bytes, pathExpr p])
  BytesCall b c    => Done (byteCall (MBytea {k = CopyKit}) b c v p)
  NumericCall pr sc => Done (EKit {k = CopyKit} MNumeric [v, EInteger (cast pr), EInteger (cast sc), pathExpr p])
  FixedCall t      => case binaryWriter t of
    Writes b     => Done (EKit (MScalar t (Binary b)) [v, pathExpr p])
    NoBinaryOf _ => Internal (MkIce InEmitCodecs (Mistyping (NoBinaryForm (spellTy (fixedTy t)))))
  where
    -- The scalar type a fixed tag writes, for the ICE naming it.
    fixedTy : FixedTag -> ScalarTy
    fixedTy TagBool = TyBool
    fixedTy TagInt2 = TyInt2
    fixedTy TagInt4 = TyInt4
    fixedTy TagInt8 = TyInt8
    fixedTy TagNatural = TyNatural
    fixedTy TagFloat4 = TyFloat4
    fixedTy TagFloat8 = TyFloat8
    fixedTy TagNumeric = TyNumeric NumericAny
    fixedTy TagNumericIntegral = TyNumeric NumericIntegral
    fixedTy TagTimestamp = TyTimestamp
    fixedTy TagDate = TyDate
    fixedTy TagUuid = TyUuid
    fixedTy TagInet = TyInet
    fixedTy TagCidr = TyCidr
    fixedTy TagMoney = TyMoney
    fixedTy TagSha256 = TySha256

mutual
  ||| One member's check and parameter text on an encoder's kit: a scalar's (`writeScalar`), but bytes and a digest
  ||| inside a literal are their `\\x` text (`c.byteaText`, `c.sha256Text`). A composite is the literal of its fields'
  ||| texts, an array of its elements' (`c.array` hands each element its path), a sum of its tag and its arm's fields
  ||| (`c.sumOf` dispatches on the value's tag). Every refusal carries the member's path.
  public export
  writeParam : ValueSite -> Wire -> TsExpr -> MemberPath -> TsExpr
  writeParam InLiteral (Bytea b c)      v p = byteCall MByteaText b c v p
  writeParam InLiteral (Scalar WSha256) v p = EKit MSha256Text [v, pathExpr p]
  writeParam _ (Text f)         v p = writeScalar EncodeKit EncodeNotCopy (TextOf f) v p
  writeParam AsParam (Bytea b c) v p = writeScalar EncodeKit EncodeNotCopy (ByteaOf b c) v p
  writeParam _ (Scalar s)       v p = writeScalar EncodeKit EncodeNotCopy (ScalarOf s) v p
  writeParam pl (Domain _ w)    v p = writeParam pl w v p
  writeParam _ (Record fs)    v p = EKit MRecord [EArray (writeFields p fs v)]
  writeParam _ (Array w)        v p =
    EKit MArray
      [v, pathExpr p, EKitArrow [param "v"] UsesKit [param "q"] (writeParam InLiteral w (local "v") (Under (param "q") []))]
  writeParam _ (Sum (a ::: as)) v p = EKit MSumOf [v, EObject (armWriter p a :: armWriters p as)]
  writeParam _ (EnumCodes _ hs)    v p = EKit (MHandle EncodeNotCopy) [v, handleCodes hs, pathExpr p]

  ||| A composite's fields, each in a literal, its path the composite's and the field's name.
  public export
  writeFields : MemberPath -> List (String, Wire) -> TsExpr -> List TsExpr
  writeFields _ [] _ = []
  writeFields p ((k, w) :: fs) v = writeParam InLiteral w (EProp v k) (child p k) :: writeFields p fs v

  armWriter : MemberPath -> (String, List (String, Wire)) -> (String, TsExpr)
  armWriter p (tag, fs) = (tag, EKitArrow [paramFor fs "a"] (kitUseFor fs) [] (EArray (writeFields p fs (local "a"))))

  armWriters : MemberPath -> List (String, List (String, Wire)) -> List (String, TsExpr)
  armWriters _ [] = []
  armWriters p (a :: as) = armWriter p a :: armWriters p as

||| Where a prepared statement's input members live: the call's input itself, or a page call's `input` member.
public export
data InputRoot : Type where
  WholeInput   : InputRoot
  PageInput    : InputRoot

rootExpr : InputRoot -> TsExpr
rootExpr WholeInput   = local "i"
rootExpr PageInput    = EProp (local "i") "input"

||| One member of a program's input: a field of its wire, or a relation input (its fields, in its heading's order), which a
||| statement binds as one array a field (`c.columns`, the statement unnesting them together) and a load streams by COPY.
||| A program states each member once; every statement parameter that reads one names it by its position
||| (`FromInput`), so no parameter can restate a member's path or wire differently.
public export
data InputMember = FieldInput String Wire | RowsInput String (List (String, Wire))

export
memberName : InputMember -> String
memberName (FieldInput n _) = n
memberName (RowsInput n _) = n

||| A member's wire as the input's type states it: a relation input is an array of its rows.
export
memberWire : InputMember -> Wire
memberWire (FieldInput _ w) = w
memberWire (RowsInput _ fs) = Array (Record fs)

||| How many `$n` a member binds: a field one, a relation input one a field.
export
memberWidth : InputMember -> Nat
memberWidth (FieldInput _ _) = 1
memberWidth (RowsInput _ fs) = length fs

||| Each member's width, by position.
export
widthsOf : (ms : List InputMember) -> Vect (length ms) Nat
widthsOf [] = []
widthsOf (m :: ms) = memberWidth m :: widthsOf ms

||| An input's members as `(name, wire)`, in order (the `<Prog>Input` type's fields).
export
inputFields : List InputMember -> List (String, Wire)
inputFields = map (\m => (memberName m, memberWire m))

||| One `$n`, indexed by the program's input length `k` and by where the statement's input lives, so a page's own
||| parameter cannot be stated in another statement: input member `i` (by position, the member itself the one source of
||| its path and wire); a page's size + 1, part k of its cursor or its start position.
public export
data RootParam : Nat -> InputRoot -> Type where
  FromInput    : Fin k -> RootParam k root
  LimitPlusOne : RootParam k PageInput
  CursorPart   : Nat -> RootParam k PageInput
  PositionFrom : Int64 -> RootParam k PageInput

||| How many `$n` a parameter binds: an input member its width, a page's own parameter one.
export
paramWidth : Vect k Nat -> RootParam k root -> Nat
paramWidth ws (FromInput i) = index i ws
paramWidth _ LimitPlusOne = 1
paramWidth _ (CursorPart _) = 1
paramWidth _ (PositionFrom _) = 1

||| How many `$n` parameters bind, in all.
export
paramsWidth : Vect k Nat -> List (RootParam k root) -> Nat
paramsWidth _ [] = 0
paramsWidth ws (p :: ps) = paramWidth ws p + paramsWidth ws ps

||| Every member of an input in order, each its statement's next `$n` (a read's and a write call's parameters).
export
everyMember : (ms : List a) -> List (RootParam (length ms) root)
everyMember ms = map FromInput (allFins ms)
  where
    allFins : (xs : List a) -> List (Fin (length xs))
    allFins [] = []
    allFins (_ :: xs) = FZ :: map FS (allFins xs)

||| A parameter's writers (`c.columns`, a relation input's one array a field, spread in their order; `c.limit`,
||| `c.after`, `c.position`): the server resolves each one's type from the statement's or function's signature.
export
paramExpr : {root : InputRoot} -> (ms : List InputMember) -> RootParam (length ms) root -> ParamItem
paramExpr ms (FromInput i) = case index' ms i of
  FieldInput n w => OneParam (writeParam AsParam w (pathOf (rootExpr root) [n]) (Static [n]))
  RowsInput n fs =>
    SpreadParams (EKit MColumns
      [ pathOf (rootExpr root) [n], strings [n], natExpr (length fs)
      , EKitArrow [paramFor fs "e"] (kitUseFor fs) [paramFor fs "q"] (EArray (writeFields (Under (param "q") []) fs (local "e"))) ])
paramExpr _ LimitPlusOne     = OneParam (EKit MLimit [EProp (local "i") "size"])
paramExpr _ (CursorPart k)   = OneParam (EKit MAfter [EProp (local "i") "from", natExpr k])
paramExpr _ (PositionFrom f) = OneParam (EKit MPosition [EProp (local "i") "from", EBigint (cast f)])

||| A prepared statement's encoder: `(i) => R.kit.encode(max, (c) => [$1, $2, ...])`, refusing with the member's
||| path, the input's byte budget held across every writer. A statement with no parameters takes `R.kit.noParams`
||| (an encoder that reads nothing names no parameter, which `noUnusedParameters` refuses).
export
preparedEncoder : {root : InputRoot} -> Bits64 -> (ms : List InputMember) -> List (RootParam (length ms) root) -> TsExpr
preparedEncoder _        _  [] = ERunValue NoParams
preparedEncoder maxBytes ms ps =
  EArrow [param "i"] (ERun KitEncode [bits64Expr maxBytes, EKitArrow [] UsesKit [] (EParams (map (paramExpr ms) ps))])

||| A load's COPY encoder: the PGCOPY binary stream of the relation input at `p`, one tuple per row, its columns
||| (scalar wires by type: PostgreSQL reads binary composites and arrays, but the COPY checker writes scalars only, so
||| a staging table's columns are scalars) in the order of the COPY statement's, under the same budget.
export
copyEncoder : Bits64 -> List String -> List1 (String, ScalarWire) -> Outcome TsExpr
copyEncoder maxBytes p fs =
  mapOutcome
    (\cells => EArrow [param "i"]
       (ERun KitCopy
          [pathOf (local "i") p, strings p, bits64Expr maxBytes, EKitArrow [param "e"] UsesKit [] (EArray cells)]))
    (gatherAll (\(k, w) => copyScalar w (EProp (local "e") k) (Static (p ++ [k]))) (forget fs))

-- ---------------------------------------------------------------------------------------------------------------
-- Keys: page cursors and violating rows

||| A key member's parameter text, from its decoded value: `R.kit.keyPart.<tag>(v)` (a cursor is computed from a
||| row, outside any encoder).
keyPart : ScalarWire -> TsExpr -> TsExpr
keyPart w v = ERun (KitKeyPart (readTagOf w)) [v]

||| `cursorOf`: `(r) => R.kit.cursor([the key members' texts, in key order])` (`R.kit.cursor`, opaque and URL-safe). A
||| key is at least one member, each named with its scalar wire (Check.Schema's `KeyFits`), so an empty or composite
||| key cannot be stated.
export
keyEncoder : List1 (String, ScalarWire) -> TsExpr
keyEncoder key = EArrow [param "r"] (ERun KitCursor [EArray (map (\(k, w) => keyPart w (EProp (local "r") k)) (forget key))])

||| What a positioned page seeks by: a natural position, or a refinement type over one.
public export
data PositionWire : ScalarWire -> Type where
  NaturalPosition : PositionWire (ScalarOf WNatural)
  DomainPosition : PositionWire w -> PositionWire (DomainOf d w)

||| A positioned page's cursor: the position after the row's, `R.kit.nextPosition(r.position)` (the cursor names the
||| next position to read); the member is a natural position by type.
export
positionCursor : (member : String) -> (w : ScalarWire) -> (0 _ : PositionWire w) -> TsExpr
positionCursor member _ _ = EArrow [param "r"] (ERun KitNextPosition [EProp (local "r") member])

||| Violating keys from DETAIL, each typed by its key's columns: `(d) => R.kit.detailKeys(d).map((t) => R.kit.composite(t, …))`,
||| the keys a refusal raised in its error's DETAIL (one array literal of their composite texts), each read as a composite
||| of its columns by their wires.
export
violatingDetail : List1 (String, Wire) -> TsExpr
violatingDetail ks =
  EArrow [param "d"] (ECall (EProp (ECall (ERunValue DetailKeys) [local "d"]) "map")
    [EArrow [param "t"] (readCell (Record (forget ks)) (local "t"))])

||| Violating keys from a read: one key per row, its key columns' cells read by their wires.
export
violatingRow : List1 (String, Wire) -> TsExpr
violatingRow ks = rowDecoder Columns (forget ks)

-- ---------------------------------------------------------------------------------------------------------------
-- JSON: claims, and an endpoint's body and answer

||| Where a claim is read in the payload every role decodes (packages/edge oauth/attest.ts `principalPayload`,
||| `{ token, attested }`): the credential's verified claims, or the server's attestation (Desc ClaimsSource
||| `attested`, the caller's Clerk memberships read on every call), so nothing a token states can pass for an attested
||| fact.
public export
data ClaimSource : Type where
  FromToken    : ClaimSource
  FromAttested : ClaimSource

||| The payload member a claim source reads.
export
sourceMember : ClaimSource -> String
sourceMember FromToken    = "token"
sourceMember FromAttested = "attested"

||| A claim, by its member name in the claims record (a role's `TotalMap`, so each name once): its source, its JSON
||| path under that source's member, and its wire type, a scalar, a text, bytes or a refinement type over one, so the
||| claims' canonical JSON is flat by type. The path names at least the attribute, so a claim never reads its source's
||| whole member.
public export
record Claim where
  constructor MkClaim
  source : ClaimSource
  jsonPath : List1 String
  wire : ScalarWire

mutual
  ||| The JSON reader of a wire type: `c.<tag>(json, path)`, refusing with the member's whole path (strict: a number
  ||| is read from its text, a text is checked as its parameter would be). Composites and sums read their members, an
  ||| array its elements. A pattern refinement type's text is narrowed by `R.kit.narrow` and the module's guard.
  export
  jsonRead : Wire -> TsExpr -> List String -> TsExpr
  jsonRead (Text f) v p = writeScalar JsonKit JsonNotCopy (TextOf f) v (Static p)
  jsonRead (Bytea b c)    v p = writeScalar JsonKit JsonNotCopy (ByteaOf b c) v (Static p)
  jsonRead (Domain d w) v p = case pattern d of
    Pattern _ => ERun KitNarrow [jsonRead w v p, EName (guardName d)]
    NoPattern => jsonRead w v p
  jsonRead (Record fs) v p =
    EKit JRecord [v, strings p, EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (jsonMembers p fs))]
  jsonRead (Array w) v p = EKit JArray [v, strings p, EKitArrow [param "e"] UsesKit [] (jsonRead w (local "e") p)]
  jsonRead (Sum (a ::: as)) v p = EKit JSum [v, strings p, EObject (jsonArm p a :: jsonArms p as)]
  jsonRead (Scalar s) v p = writeScalar JsonKit JsonNotCopy (ScalarOf s) v (Static p)
  jsonRead (EnumCodes _ hs) v p = EKit {k = JsonKit} (MHandle JsonNotCopy) [v, handleCodes hs, strings p]

  ||| The members of a JSON object `e` (the kit's element parameter) read as `fs`, each path under `p`.
  export
  jsonMembers : List String -> List (String, Wire) -> List (String, TsExpr)
  jsonMembers _ [] = []
  jsonMembers p ((k, w) :: fs) =
    (k, jsonRead w (EKit JMember [local "e", EString k, strings p]) (p ++ [k])) :: jsonMembers p fs

  jsonArm : List String -> (String, List (String, Wire)) -> (String, TsExpr)
  jsonArm p (tag, fs) =
    (tag, EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (("tag", EString tag) :: jsonMembers p fs)))

  jsonArms : List String -> List (String, List (String, Wire)) -> List (String, TsExpr)
  jsonArms _ [] = []
  jsonArms p (a :: as) = jsonArm p a :: jsonArms p as

mutual
  ||| The JSON writer of a wire type: `R.json.of.<tag>(v)`; composites and sums as objects with every member, arrays
  ||| element-wise. Exact integers and numerics are JSON numbers written from their exact text.
  export
  jsonWrite : Wire -> TsExpr -> TsExpr
  jsonWrite (Domain _ w)   v = jsonWrite w v
  jsonWrite (Record fs)  v = ERun JsonObject [EArray (jsonFields fs v)]
  jsonWrite (Array w)      v =
    ERun JsonList [ECall (EProp v "map") [EArrow [param "e"] (jsonWrite w (local "e"))]]
  jsonWrite (Sum (a ::: as)) v = ERun JsonSumOf [v, EObject (jsonArmWriter a :: jsonArmWriters as)]
  jsonWrite (Scalar s)     v = ERun (JsonOf (Fixed (fixedOf s))) [v]
  jsonWrite (Text _)       v = ERun (JsonOf ReadText) [v]
  jsonWrite (Bytea _ _)    v = ERun (JsonOf ReadBytea) [v]
  jsonWrite (EnumCodes _ _)   v = ERun (JsonOf ReadText) [v]

  export
  jsonFields : List (String, Wire) -> TsExpr -> List TsExpr
  jsonFields [] _ = []
  jsonFields ((k, w) :: fs) v = EArray [EString k, jsonWrite w (EProp v k)] :: jsonFields fs v

  ||| An arm's object: its `tag` (a JSON string, which a JS string is) and its fields.
  jsonArmWriter : (String, List (String, Wire)) -> (String, TsExpr)
  jsonArmWriter (tag, fs) =
    (tag, EArrow [paramFor fs "a"] (ERun JsonObject [EArray (EArray [EString "tag", EString tag] :: jsonFields fs (local "a"))]))

  jsonArmWriters : List (String, List (String, Wire)) -> List (String, TsExpr)
  jsonArmWriters [] = []
  jsonArmWriters (a :: as) = jsonArmWriter a :: jsonArmWriters as

||| A claim's JSON reader: its scalar wire's, but a claim text is NFC-checked here whatever its refinement type proves,
||| since a verified token's claims are bound as no statement's domain parameter (a body's texts are checked by PostgreSQL
||| when the call binds them: the domain CHECK, DomainRefused).
claimRead : ScalarWire -> TsExpr -> List String -> TsExpr
claimRead (TextOf (MkTextFacts bytes _)) v p = EKit {k = JsonKit} MText [v, bits64Expr bytes, strings p]
claimRead (DomainOf d w) v p = case pattern d of
  Pattern _ => ERun KitNarrow [claimRead w v p, EName (guardName d)]
  NoPattern => claimRead w v p
claimRead w@(ScalarOf _)  v p = writeScalar JsonKit JsonNotCopy w v (Static p)
claimRead w@(ByteaOf _ _) v p = writeScalar JsonKit JsonNotCopy w v (Static p)

||| A record's JSON decoder, under the input's byte budget:
||| `(j) => R.json.decode(max, (c) => c.record(j, [], (e, c) => ({ member: c.<tag>(c.member(e, "member", path), path) })))`.
export
jsonRecordDecoder : Bits64 -> List (String, Wire) -> TsExpr
jsonRecordDecoder maxBytes fs =
  EArrow [param "j"]
    (ERun JsonDecode
       [ bits64Expr maxBytes
       , EKitArrow [] UsesKit [] (EKit JRecord [local "j", strings [], EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (jsonMembers [] fs))]) ])

||| A record's JSON encoder: `(o) => R.json.object([["member", ...], ...])`.
export
jsonRecordEncoder : List (String, Wire) -> TsExpr
jsonRecordEncoder fs = EArrow [paramFor fs "o"] (ERun JsonObject [EArray (jsonFields fs (local "o"))])

||| The most bytes a verified Clerk token holds: the edge refuses a longer one before verifying it (docs/edge.md,
||| packages/edge clerk.ts), so a payload's claims are within it.
export
clerkTokenBytes : Bits64
clerkTokenBytes = 4096

||| A role's claims decoder: the edge's principal payload (`JsonObject`, `{ token, attested }`) to the role's typed
||| claims, each claim read at its source's member and JSON path by its wire type's reader and refused with that path,
||| under the token's byte bound.
export
claimsDecoder : TotalMap String Claim -> TsExpr
claimsDecoder claims =
  let cs = mapToList claims in
  EArrow [paramFor cs "p"]
    (ERun JsonDecode [bits64Expr clerkTokenBytes, EKitArrow [] (kitUseFor cs) [] (EObject (map claimMember cs))])
  where
    claimMember : (String, Claim) -> (String, TsExpr)
    claimMember (m, MkClaim src path w) =
      let at = sourceMember src :: forget path in
      (m, claimRead w (EKit JAt [local "p", strings at]) at)

||| The claims' canonical JSON for the prologue (`grizzle_r.claims`): members in ascending order of their UTF-8 bytes
||| (the map's own order, code points ordering as UTF-8 bytes do), as docs/desc.md's canonical JSON
||| (`R.json.canonical` writes them without whitespace).
export
claimsJson : TotalMap String Claim -> TsExpr
claimsJson claims =
  let cs = mapToList claims in
  EArrow [paramFor cs "k"] (ERun JsonCanonical [EArray (map entry cs)])
  where
    entry : (String, Claim) -> TsExpr
    entry (m, MkClaim _ _ w) = EArray [EString m, ERun (JsonOf (readTagOf w)) [EProp (local "k") m]]

-- ---------------------------------------------------------------------------------------------------------------
-- The program view Emit.Dts and Emit.Js print from

||| A JSON value (Emit.Contract's data half: statements, columns) as the JavaScript literal of the same
||| value. Generated values are the contract's JSON with the codecs beside it, so the data half cannot drift from
||| `packages/run/test/fixtures/*.program.json`.
export
jsonExpr : Json -> TsExpr
jsonExpr (JBool b)    = EBool b
jsonExpr (JString s)  = EString s
jsonExpr (JInt n)     = EInteger n
jsonExpr (JArray xs)  = EArray (items xs)
  where
    items : List Json -> List TsExpr
    items [] = []
    items (y :: ys) = jsonExpr y :: items ys
jsonExpr (JObject ms) = EObject (members ms)
  where
    members : List (String, Json) -> List (String, TsExpr)
    members [] = []
    members ((k, v) :: rest) = (k, jsonExpr v) :: members rest

||| A JSON value as the edge holds it (`@bjornpagen/grizzle-text/json`'s Json): objects, arrays and numbers built by
||| the runtime's JSON writers (`R.json.object`, `R.json.list`, `R.json.of.int8` from the exact integer), strings and
||| booleans as themselves. An endpoint's schemas are JsonObjects, never plain object literals.
export
jsonValue : Json -> TsExpr
jsonValue (JString t)  = EString t
jsonValue (JBool b)    = EBool b
jsonValue (JInt n)     = ERun (JsonOf (Fixed TagInt8)) [EBigint n]
jsonValue (JArray xs)  = ERun JsonList [EArray (items xs)]
  where
    items : List Json -> List TsExpr
    items [] = []
    items (y :: ys) = jsonValue y :: items ys
jsonValue (JObject ms) = ERun JsonObject [EArray (members ms)]
  where
    members : List (String, Json) -> List TsExpr
    members [] = []
    members ((k, v) :: rest) = EArray [EString k, jsonValue v] :: members rest

||| A prepared statement as a program holds it: the opaque statement (Program.mkStmt's, printed to the contract's JSON
||| only by Emit.Js) and where each `$n` comes from, one per parameter the statement states (the erased `arity`,
||| minted by `preparedOf`), indexed by the program's input length and where its input lives.
public export
record PreparedSpec (k : Nat) (root : InputRoot) where
  constructor MkPreparedSpec
  statement : Stmt
  params : List (RootParam k root)
  ||| Each input member's width (how many `$n` it binds), by position.
  0 widths : Vect k Nat
  0 arity : paramsWidth widths params = length (stmtParams statement)

||| A prepared statement whose parameters bind exactly as many `$n` as its statement has parameter types (a relation
||| input one a field), its text stating none past them (so each `$n` is cast to its type); any other count is an
||| internal error.
export
preparedOf : Stmt -> (ms : List InputMember) -> (ps : List (RootParam (length ms) root))
          -> Outcome (PreparedSpec (length ms) root)
preparedOf st ms ps = case decEq (paramsWidth (widthsOf ms) ps) (length (stmtParams st)) of
  Yes ok =>
    if stmtStated st <= length (stmtParams st) then Done (MkPreparedSpec st ps (widthsOf ms) ok)
    else Internal (MkIce InEmitCodecs (LengthsDiffer PairStatementParameters WholeInstallation))
  No _ => Internal (MkIce InEmitCodecs (LengthsDiffer PairStatementParameters WholeInstallation))

||| A page's statements, one per start (docs/generated-module.md "Page").
||| Each form with its cursor: a keyset page's key (at least one member, each a scalar wire), a positioned page's one
||| int8 position member.
public export
data PageSpec : Nat -> Type where
  KeysetSpec        : (first, after : PreparedSpec k PageInput) -> (cursor : List1 (String, ScalarWire)) -> PageSpec k
  BidirectionalSpec : (first, after, last, before : PreparedSpec k PageInput) -> (cursor : List1 (String, ScalarWire))
                   -> PageSpec k
  PositionedSpec    : (at : PreparedSpec k PageInput) -> (position : String) -> (w : ScalarWire) -> (0 _ : PositionWire w)
                   -> PageSpec k

||| One COPY of a load: its staging table and columns (Program's StagingTableCopy, which prints the COPY statement and its
||| columns' JSON) and the relation input it streams (by position), whose fields, each a scalar wire in the columns'
||| order, its encoder writes.
public export
record CopySpec (k : Nat) where
  constructor MkCopySpec
  table : StagingTableCopy
  from : Fin k

||| How a refusal's violating keys are learned: from the error's DETAIL, or by a read after the rollback.
public export
data ViolatingSpec : Nat -> Type where
  ViolatingFromDetail : ViolatingSpec k
  ViolatingFromRead   : PreparedSpec k WholeInput -> ViolatingSpec k

public export
record RefusalSpec (k : Nat) where
  constructor MkRefusalSpec
  sqlstate : SqlState
  constraintName : String
  constraintId : String
  ||| The constraint's key: the columns a violating row is named by, each with its wire.
  key : List1 (String, Wire)
  violating : ViolatingSpec k

||| What a program is, by its case, with what each case alone holds.
public export
data CaseSpec : Nat -> Type where
  ReadCase  : Cardinality -> PreparedSpec k WholeInput -> CaseSpec k
  PageCase  : PageSpec k -> CaseSpec k
  ||| A write: its refusals (each role's call of its own write function is the program's `roles`, `CallOf`).
  WriteCase : List (RefusalSpec k) -> CaseSpec k
  ||| A load: its COPYs and its refusals (each role's call of its own apply function is the program's `roles`).
  LoadCase  : List1 (CopySpec k) -> List (RefusalSpec k) -> CaseSpec k

||| What a role holds in a program of a case: a write's or a load's role its call of its own function (the role's
||| writer owns it), any other case's role nothing.
public export
CallOf : {k : Nat} -> CaseSpec k -> Type
CallOf (WriteCase _)  = PreparedSpec k WholeInput
CallOf (LoadCase _ _) = PreparedSpec k WholeInput
CallOf (ReadCase _ _)  = ()
CallOf (PageCase _)    = ()

||| One program of a generated module: its declaration (its program name is the declaration's) and (erased) the digest
||| of the IR it was lowered from (the access proofs' index), its export name, its input's members (each once; every
||| statement parameter that reads one names it by position) and output fields, where its result fields come from, its
||| input's byte budget, its case, and the roles that may run it, each once by the map, a write's or load's each with
||| its call, so a role without a call or a call without a role is not expressible.
public export
record ProgramSpec where
  constructor MkProgramSpec
  programPath : DeclPath
  0 programDigest : Digest
  exportName : String
  input : List InputMember
  output : List (String, Wire)
  source : RowSource
  maxInputBytes : Bits64
  shape : CaseSpec (length input)
  roles : TotalMap String (CallOf shape)

||| A program's name: its declaration's.
export
programName : ProgramSpec -> String
programName p = p.programPath.declName.name

||| The names of the roles that may run a program, ascending.
export
roleNames : ProgramSpec -> List String
roleNames p = mapKeys (roles p)

||| A role of a login, by its name (the login's `TotalMap`): the PostgreSQL role its calls `SET ROLE` to, its claims.
public export
record RoleSpec where
  constructor MkRoleSpec
  dbRole : SqlIdent
  claims : TotalMap String Claim

||| A login as the module states it: Program's Login (its declared and PostgreSQL names, its members, its verifier's
||| statements and cases, its roles) and each of its roles' claims, in the login's role order (empty for a role that
||| reads none), so every role has its claims and no claims stand for a role the login lacks. Every member the module
||| prints is read from the Login, so the module and the login's data file (Emit.Contract.loginJson) cannot disagree.
public export
record LoginSpec where
  constructor MkLoginSpec
  login : Login
  roleClaims : Vect (length login.roles) (TotalMap String Claim)

||| Each of a login's roles' claims, by the role, in the roles' order.
export
claimsPerRole : (rs : List RoleBinding) -> (RoleBinding -> TotalMap String Claim) -> Vect (length rs) (TotalMap String Claim)
claimsPerRole [] _ = []
claimsPerRole (r :: rs) f = f r :: claimsPerRole rs f

||| The login's export name: its declared name.
export
loginExport : LoginSpec -> String
loginExport l = userNameText l.login.declared

||| The login role's name, the role the runtime connects as.
export
loginName : LoginSpec -> String
loginName l = identText l.login.name

||| The login's members but `name`, `verifier` and `roles`, as the contract states them (Emit.Contract.loginMembers).
export
loginDataMembers : LoginSpec -> List (String, Json)
loginDataMembers l = loginMembers l.login

||| The verifier's advisory lock key, as its decimal text.
export
lockKeyText : LoginSpec -> String
lockKeyText l = show l.login.verifierLockKey

||| The verifier's record statement.
export
verifierRecordJson : LoginSpec -> Json
verifierRecordJson l = statementJson l.login.recordVerdict

||| Each role the login serves, by its name: its read role and its claims (none when it reads none).
export
loginRoles : LoginSpec -> TotalMap String RoleSpec
loginRoles l = mapFromList (withClaims l.login.roles l.roleClaims)
  where
    withClaims : (rs : List RoleBinding) -> Vect (length rs) (TotalMap String Claim) -> List (String, RoleSpec)
    withClaims [] [] = []
    withClaims (r :: rs) (c :: cs) = (userNameText r.role, MkRoleSpec r.dbRole c) :: withClaims rs cs

||| Whether a program writes: a write or a load (an endpoint's route is a read, a page or a write by type; see
||| Emit.Http's `RouteCase`).
public export
caseWrites : CaseSpec k -> Bool
caseWrites (WriteCase _)  = True
caseWrites (LoadCase _ _) = True
caseWrites _                = False

||| The TypeScript name of a declaration derived from an export name (`titles`, `Input` -> `TitlesInput`).
export
typeNameOf : String -> String -> TsName
typeNameOf base suffix = tsIdent (capitalized base ++ suffix)

-- ---------------------------------------------------------------------------------------------------------------
-- The names and types Emit.Dts declares and Emit.Js's values are typed by

||| `<Prog>Input`, `<Prog>Row`, `<Login>_<Role>Claims` (the underscore keeps login and role apart, so two pairs never
||| print one name).
export
inputTypeName : ProgramSpec -> TsName
inputTypeName p = typeNameOf (exportName p) "Input"

export
rowTypeName : ProgramSpec -> TsName
rowTypeName p = typeNameOf (exportName p) "Row"

export
claimsTypeName : LoginSpec -> (role : String) -> TsName
claimsTypeName l r = typeNameOf (loginExport l) ("_" ++ capitalized r ++ "Claims")

named : TsName -> TsType
named n = TRef n []

||| A union of string literals, `never` when empty.
export
literals : List String -> TsType
literals [] = TNever
literals (x :: xs) = TUnion (TLitString x ::: map TLitString xs)

||| The type of a program's export: `R.Read<I, O, R>`, `R.Page<I, Row, F, R>`, `R.Write<I, O, Ks, R>`,
||| `R.Load<I, O, Ks, R>` (Ks each refusal's constraint id with its key's type), with `I = <Prog>Input`, `Row = <Prog>Row`, a read's `O` its row or
||| a readonly array of rows by cardinality, a write's and a load's `O` the read-back row.
export
programType : ProgramSpec -> TsType
programType p =
  let i = named (inputTypeName p)
      row = named (rowTypeName p)
      rs = literals (roleNames p)
  in case shape p of
       ReadCase One _         => TRun TyRead [i, row, rs]
       ReadCase Many _        => TRun TyRead [i, TArray row, rs]
       PageCase (KeysetSpec _ _ _) => TRun TyPage [i, row, TLitString "Keyset", rs]
       PageCase (BidirectionalSpec _ _ _ _ _) => TRun TyPage [i, row, TLitString "Bidirectional", rs]
       PageCase (PositionedSpec _ _ _ _) => TRun TyPage [i, row, TLitString "Positioned", rs]
       WriteCase refusals     => TRun TyWrite [i, row, refusalKeys refusals, rs]
       LoadCase _ refusals    => TRun TyLoad [i, row, refusalKeys refusals, rs]
  where
    -- Each refusal's constraint id with its key's type: `{ readonly "<id>": { readonly <column>: <type>; ... }; ... }`.
    refusalKeys : List (RefusalSpec k) -> TsType
    refusalKeys rs = TRecord (map (\r => MkTsField r.constraintId (TRecord (map (\(c, w) => MkTsField c (wireType w)) (forget r.key)))) rs)

||| The type of a login's export: `R.Login<"name", { readonly role: R.Role<"role", <Login><Role>Claims>; ... }>`.
export
loginType : LoginSpec -> TsType
loginType l =
  TRun TyLogin [TLitString (loginName l), TRecord (map roleField (mapKeys (loginRoles l)))]
  where
    roleField : String -> TsField
    roleField r = MkTsField r (TRun TyRole [TLitString r, named (claimsTypeName l r)])

-- ---------------------------------------------------------------------------------------------------------------
-- Refinement types a module names

||| What a module's refinement types are, by their guard's name (`is<Name>`, which two refinement types share whenever
||| their TypeScript types `<name>` do): each its refinement type and base wire. Two refinement types of one guard in one
||| module (two schemas' `Id`s, or an `id` and an `Id`), which TypeScript cannot tell apart, are a conflict, which the
||| caller reports as an ICE.
public export
data Refinements : Type where
  Distinct   : TotalMap TsName (DomainRef, Wire) -> Refinements
  NameShared : Refinements

-- A schema and a name are one declaration: one refinement type, whose pattern and base wire follow from it.
sameDeclaration : DomainRef -> DomainRef -> Bool
sameDeclaration a b = a.schema == b.schema && a.name == b.name

addRefinement : Refinements -> (DomainRef, Wire) -> Refinements
addRefinement NameShared _ = NameShared
addRefinement (Distinct m) r =
  let key = guardName (fst r) in
  case lookupMap key m of
    Missing => Distinct (insertMap key r m)
    Found old => if sameDeclaration (fst old) (fst r) then Distinct m else NameShared

mutual
  ||| Every refinement type a wire value names, outermost first, gathered into `acc`.
  export
  refinementsOf : Refinements -> Wire -> Refinements
  refinementsOf acc (Domain d w)   = refinementsOf (addRefinement acc (d, w)) w
  refinementsOf acc (Record fs)  = fieldRefinements acc fs
  refinementsOf acc (Array w)      = refinementsOf acc w
  refinementsOf acc (Sum ((_, fs) ::: as)) = armRefinements (fieldRefinements acc fs) as
  refinementsOf acc (Scalar _)     = acc
  refinementsOf acc (Text _)       = acc
  refinementsOf acc (Bytea _ _)    = acc
  refinementsOf acc (EnumCodes _ _)   = acc

  export
  fieldRefinements : Refinements -> List (String, Wire) -> Refinements
  fieldRefinements acc [] = acc
  fieldRefinements acc ((_, w) :: fs) = fieldRefinements (refinementsOf acc w) fs

  armRefinements : Refinements -> List (String, List (String, Wire)) -> Refinements
  armRefinements acc [] = acc
  armRefinements acc ((_, fs) :: rest) = armRefinements (fieldRefinements acc fs) rest

||| The refinement types a module's programs and claims name, each once, in guard-name order; two of one guard are the
||| engine's own fault (Check.Codebook keeps refinement names apart across layers).
export
moduleRefinements : List ProgramSpec -> List LoginSpec -> Outcome (List (DomainRef, Wire))
moduleRefinements ps ls = case gathered of
  Distinct m => Done (map snd (mapToList m))
  NameShared => Internal (MkIce InEmitCodecs (TwoWhereOne TwiceRefinementName WholeInstallation))
  where
    roleRefinements : Refinements -> RoleSpec -> Refinements
    roleRefinements acc r = foldl (\a, (_, c) => refinementsOf a (scalarWire (wire c))) acc (mapToList (claims r))

    gathered : Refinements
    gathered =
      foldl (\acc, l => foldl roleRefinements acc (map snd (mapToList (loginRoles l))))
            (foldl (\acc, p => fieldRefinements (fieldRefinements acc (inputFields (input p))) (output p)) (Distinct emptyMap) ps)
            ls

-- ---------------------------------------------------------------------------------------------------------------
-- An endpoint body's bound

mutual
  ||| The most bytes one value's parameter text can hold, for values whose text the budget does not see (a cursor's
  ||| key parts): a text or bytes its bound (bytes as `\x` hex), every other scalar its type's longest output text.
  export
  paramTextBytes : Wire -> Nat
  paramTextBytes (Text f)       = cast (maxBytes f)
  paramTextBytes (Bytea b _)    = 2 + 2 * cast b
  paramTextBytes (Domain _ w)   = paramTextBytes w
  paramTextBytes (Scalar WBool)      = 1
  paramTextBytes (Scalar WInt2)      = 6
  paramTextBytes (Scalar WInt4)      = 11
  paramTextBytes (Scalar WInt8)      = 20
  paramTextBytes (Scalar WNatural)   = 19
  paramTextBytes (Scalar WFloat4)    = 15
  paramTextBytes (Scalar WFloat8)    = 24
  paramTextBytes (Scalar (WNumeric _)) = 147457   -- 131072 digits before the point, 16383 after, sign and point
  paramTextBytes (Scalar WTimestamp) = 32   -- six-digit years and " BC": 294276-12-31 23:59:59.999999 BC
  paramTextBytes (Scalar WDate)      = 16   -- seven-digit years and " BC": 5874897-12-31 BC
  paramTextBytes (Scalar WUuid)      = 36
  paramTextBytes (Scalar WInet)      = 43
  paramTextBytes (Scalar WCidr)      = 43
  paramTextBytes (Scalar WMoney)     = 28
  paramTextBytes (Scalar WSha256)    = 66
  paramTextBytes (Record fs)  = 2 + fieldTextBytes fs
  paramTextBytes (Array _)      = 2
  paramTextBytes (Sum _)        = 2
  paramTextBytes (EnumCodes _ _)   = 5   -- a code is a smallint of at least 0

  fieldTextBytes : List (String, Wire) -> Nat
  fieldTextBytes [] = 0
  fieldTextBytes ((_, w) :: fs) = 3 + 2 * paramTextBytes w + fieldTextBytes fs

mutual
  ||| The JSON bytes one value holds beyond what its parameter text is charged (its structure: quotes, braces, keys,
  ||| colons and commas), arrays counting only their brackets (each element is charged on its own).
  export
  jsonOverhead : Wire -> Nat
  jsonOverhead (Record fs)  = 2 + fieldsOverhead fs
  jsonOverhead (Sum (a ::: as)) = max (armOverhead a) (armsOverhead as)
  jsonOverhead (Array _)      = 2
  jsonOverhead (Domain _ w)   = jsonOverhead w
  jsonOverhead _              = 2

  fieldsOverhead : List (String, Wire) -> Nat
  fieldsOverhead [] = 0
  fieldsOverhead ((k, w) :: fs) = length k + 4 + jsonOverhead w + fieldsOverhead fs

  armOverhead : (String, List (String, Wire)) -> Nat
  armOverhead (tag, fs) = 2 + 10 + length tag + fieldsOverhead fs   -- {"tag":"<tag>",...}

  armsOverhead : List (String, List (String, Wire)) -> Nat
  armsOverhead [] = 0
  armsOverhead (a :: as) = max (armOverhead a) (armsOverhead as)

mutual
  ||| Every array element's JSON overhead inside a value: what each element adds beyond its charged text (its comma
  ||| included). Each element is charged at least 2 budget bytes (its literal's own punctuation, which the kit
  ||| charges), which bounds how many there can be.
  elementOverheads : Wire -> List Nat
  elementOverheads (Array w)      = (jsonOverhead w + 1) :: elementOverheads w
  elementOverheads (Record fs)  = fieldsElements fs
  elementOverheads (Sum ((_, fs) ::: as)) = fieldsElements fs ++ armsElements as
  elementOverheads (Domain _ w)   = elementOverheads w
  elementOverheads _              = []

  fieldsElements : List (String, Wire) -> List Nat
  fieldsElements [] = []
  fieldsElements ((_, w) :: fs) = elementOverheads w ++ fieldsElements fs

  armsElements : List (String, List (String, Wire)) -> List Nat
  armsElements [] = []
  armsElements ((_, fs) :: as) = fieldsElements fs ++ armsElements as

||| The most bytes a JSON body holding an input within `maxBytes` can hold, so the edge's body bound never refuses a
||| body the encoder admits: each charged byte is at most 6 JSON bytes (a `\u` escape; base64 and numbers expand
||| less), each element adds at most its overhead per 2 charged bytes, and the input's own object adds its fixed
||| structure. A relation input (`rows`) is an array of its rows' composites. `extra` is a page request's envelope.
export
maxBodyBytes : (maxBytes : Bits64) -> (input : List (String, Wire)) -> (extra : Nat) -> Bits64
maxBodyBytes maxBytes fs extra =
  let budget = the Nat (cast maxBytes)
      perElement = foldl max 0 (fieldsElements fs)
  in cast (2 + fieldsOverhead fs + extra + 6 * budget + perElement * divNatNZ (budget + 1) 2 ItIsSucc)

||| A page request's envelope around its input: `{"input":…,"size":<int>,"from":{"tag":"Before","cursor":"…"}}`, the
||| cursor base64url of its key parts' array literal (each part quoted, escaped at most twice over, comma-separated).
export
pageEnvelopeBytes : List (String, ScalarWire) -> Nat
pageEnvelopeBytes cursorKey =
  let literal = 2 + sum (map (\(_, w) => 3 + 2 * paramTextBytes (scalarWire w)) cursorKey)
  in length "{\"input\":,\"size\":,\"from\":{\"tag\":\"Before\",\"cursor\":\"\"}}" + 20 + 4 * divNatNZ (literal + 2) 3 ItIsSucc

mutual
  ||| Whether a sum arm anywhere in a wire has a field named `tag`, which would overwrite the arm's discriminant in the
  ||| generated object (an ICE: Check.Schema refuses it).
  export
  armShadowsTag : Wire -> Bool
  armShadowsTag (Domain _ w)  = armShadowsTag w
  armShadowsTag (Record fs) = fieldsShadowTag fs
  armShadowsTag (Array w)     = armShadowsTag w
  armShadowsTag (Sum ((_, fs) ::: as)) = elem "tag" (map fst fs) || fieldsShadowTag fs || armsShadowTag as
  armShadowsTag (Scalar _)    = False
  armShadowsTag (Text _)      = False
  armShadowsTag (Bytea _ _)   = False
  armShadowsTag (EnumCodes _ _)  = False

  export
  fieldsShadowTag : List (String, Wire) -> Bool
  fieldsShadowTag [] = False
  fieldsShadowTag ((_, w) :: fs) = armShadowsTag w || fieldsShadowTag fs

  armsShadowTag : List (String, List (String, Wire)) -> Bool
  armsShadowTag [] = False
  armsShadowTag ((_, fs) :: as) = elem "tag" (map fst fs) || fieldsShadowTag fs || armsShadowTag as
