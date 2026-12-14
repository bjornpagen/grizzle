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
import Grizzle.Emit.TsAst
import Grizzle.Emit.Runtime
import Grizzle.Refusal
import Data.Vect
import Grizzle.Emit.Contract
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
  wireType (Bytea _)      = TBytes
  wireType (Domain d _)   = domainType d
  wireType (Record _ fs)  = TRecord (fieldTypes fs)
  wireType (Array w)      = TArray (wireType w)
  wireType (Sum (a ::: as)) = TUnion (armType a ::: armTypes as)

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
  ByteaOf   : (maxBytes : Bits64) -> ScalarWire
  DomainOf  : DomainRef -> ScalarWire -> ScalarWire

||| A scalar wire as the wire it is.
export
scalarWire : ScalarWire -> Wire
scalarWire (ScalarOf s)   = Scalar s
scalarWire (TextOf f)     = Text f
scalarWire (ByteaOf b)    = Bytea b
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
readScalar (Bytea b)    = IsScalar (ByteaOf b)
readScalar (Domain d w) = case readScalar w of
  IsScalar sw => IsScalar (DomainOf d sw)
  NotScalar k => NotScalar k
readScalar (Record _ _) = NotScalar "composite"
readScalar (Array _)    = NotScalar "array"
readScalar (Sum _)      = NotScalar "sum"

||| A scalar's tag in every kit (Grizzle.Emit.Runtime): `c.int8`, `R.wire.int8`, `R.kit.keyPart.int8`, `R.json.of.int8`.
public export
fixedOf : WireScalar -> FixedTag
fixedOf WBool      = TagBool
fixedOf WInt2      = TagInt2
fixedOf WInt4      = TagInt4
fixedOf WInt8      = TagInt8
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
readTagOf (ByteaOf _)    = ReadBytea
readTagOf (DomainOf _ w) = readTagOf w

||| What kind of value a wire holds, by name (a refinement type its base's): two refinement types of one name are one
||| only when their kinds agree. It names no runtime member.
wireKind : Wire -> String
wireKind (Scalar s)   = fixedName (fixedOf s)
wireKind (Text _)     = "text"
wireKind (Bytea _)    = "bytea"
wireKind (Domain _ b) = wireKind b
wireKind (Record _ _) = "record"
wireKind (Array _)    = "array"
wireKind (Sum _)      = "sum"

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
  readCell (Bytea _)        cell = ERun (WireRead ReadBytea) [cell]
  readCell (Record _ fs)    cell =
    ERun KitComposite [cell, EArrow [paramFor fs "f"] (EObject (readFields fs (local "f")))]
  readCell (Array w)        cell =
    ECall (EProp (ERun WireArray [cell]) "map") [EArrow [param "e"] (readCell w (local "e"))]
  readCell (Sum (a ::: as)) cell = ERun KitSum [cell, EObject (armReader a :: armReaders as)]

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

||| One row's decoder: `(r) => ({ ... })`, what `Page.decode` and `Watch.decode` are.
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
||| (`c.text`; `c.textNfc` checks the bound alone), bytes by their bound (`c.bytea`), or a fixed scalar by its tag.
public export
data ScalarCall : Kit -> Type where
  Bounded     : Method k 3 -> Bits64 -> ScalarCall k
  ||| A numeric of a declared typmod: `c.numeric(value, precision, scale, path)`.
  NumericCall : (precision : Bits32) -> (scale : Int32) -> ScalarCall k
  FixedCall   : FixedTag -> ScalarCall k

public export
scalarCall : ScalarWire -> ScalarCall k
scalarCall (TextOf (MkTextFacts bytes CheckNfc))  = Bounded MText bytes
scalarCall (TextOf (MkTextFacts bytes ProvedNfc)) = Bounded MTextNfc bytes
scalarCall (ByteaOf bytes) = Bounded MBytea bytes
scalarCall (ScalarOf (WNumeric (NumericFixed p sc))) = NumericCall p sc
scalarCall (ScalarOf s)    = FixedCall (fixedOf s)
scalarCall (DomainOf _ w)  = scalarCall w

||| A scalar's check and value on an encoder's or a JSON reader's kit, which check every fixed scalar
||| (`c.<tag>(value, path)`). Every byte counts toward the input's budget, which `R.kit.encode` and `R.json.decode` hold.
public export
writeScalar : (k : Kit) -> (0 _ : NotCopy k) -> ScalarWire -> TsExpr -> MemberPath -> TsExpr
writeScalar k nc w v p = case scalarCall {k} w of
  Bounded m bytes  => EKit m [v, bits64Expr bytes, pathExpr p]
  NumericCall pr sc => EKit {k} MNumeric [v, EInteger (cast pr), EInteger (cast sc), pathExpr p]
  FixedCall t      => EKit (MScalar t (EveryScalar nc)) [v, pathExpr p]

||| A COPY column's check and binary form (`c.<tag>(value, path)` on CopyCheck), under the budget `R.kit.copy` holds; a
||| fixed scalar the runtime writes in no binary form is an ICE naming it (inet, cidr, money).
public export
copyScalar : ScalarWire -> TsExpr -> MemberPath -> Outcome TsExpr
copyScalar w v p = case scalarCall {k = CopyKit} w of
  Bounded m bytes  => Done (EKit m [v, bits64Expr bytes, pathExpr p])
  NumericCall pr sc => Done (EKit {k = CopyKit} MNumeric [v, EInteger (cast pr), EInteger (cast sc), pathExpr p])
  FixedCall t      => case binaryWriter t of
    Writes b     => Done (EKit (MScalar t (Binary b)) [v, pathExpr p])
    NoBinaryOf n => Internal (MkIce ("Emit.Codecs: a COPY column of " ++ n ++ ", which the runtime writes in no binary form"))

mutual
  ||| One member's check and parameter text on an encoder's kit: a scalar's (`writeScalar`), but bytes and a digest
  ||| inside a literal are their `\\x` text (`c.byteaText`, `c.sha256Text`). A composite is the literal of its fields'
  ||| texts, an array of its elements' (`c.array` hands each element its path), a sum of its tag and its arm's fields
  ||| (`c.sumOf` dispatches on the value's tag). Every refusal carries the member's path.
  public export
  writeParam : ValueSite -> Wire -> TsExpr -> MemberPath -> TsExpr
  writeParam InLiteral (Bytea bytes)    v p = EKit MByteaText [v, bits64Expr bytes, pathExpr p]
  writeParam InLiteral (Scalar WSha256) v p = EKit MSha256Text [v, pathExpr p]
  writeParam _ (Text f)         v p = writeScalar EncodeKit EncodeNotCopy (TextOf f) v p
  writeParam AsParam (Bytea b)  v p = writeScalar EncodeKit EncodeNotCopy (ByteaOf b) v p
  writeParam _ (Scalar s)       v p = writeScalar EncodeKit EncodeNotCopy (ScalarOf s) v p
  writeParam pl (Domain _ w)    v p = writeParam pl w v p
  writeParam _ (Record _ fs)    v p = EKit MRecord [EArray (writeFields p fs v)]
  writeParam _ (Array w)        v p =
    EKit MArray
      [v, pathExpr p, EKitArrow [param "v"] UsesKit [param "q"] (writeParam InLiteral w (local "v") (Under (param "q") []))]
  writeParam _ (Sum (a ::: as)) v p = EKit MSumOf [v, EObject (armWriter p a :: armWriters p as)]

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

||| Where a prepared statement's input members live: the call's input itself, a page call's `input` member, or a
||| live refresh's `input` member (beside its changed `keys`).
public export
data InputRoot : Type where
  WholeInput   : InputRoot
  PageInput    : InputRoot
  RefreshInput : InputRoot

rootExpr : InputRoot -> TsExpr
rootExpr WholeInput   = local "i"
rootExpr PageInput    = EProp (local "i") "input"
rootExpr RefreshInput = EProp (local "i") "input"

||| One `$n`, indexed by where the statement's input lives, so a page's or a refresh's own parameter cannot be stated
||| in another statement: an input member; a relation input as one composite-array text; a page's size + 1, part k of
||| its cursor or its start position; a refresh's changed keys.
public export
data RootParam : InputRoot -> Type where
  Member       : (path : List String) -> Wire -> RootParam root
  Rows         : (path : List String) -> (compositeType : String) -> List (String, Wire) -> RootParam root
  LimitPlusOne : RootParam PageInput
  CursorPart   : Nat -> RootParam PageInput
  PositionFrom : Int64 -> RootParam PageInput
  LiveKeys     : RootParam RefreshInput

||| A Contract parameter under a root, or the reason it cannot stand there (the adapter's ICE).
public export
data ParamRead : InputRoot -> Type where
  ParamIs  : RootParam root -> ParamRead root
  Misplaced : (what : String) -> ParamRead root

export
readParam : (root : InputRoot) -> ParamSource -> ParamRead root
readParam _ (FromField p w)   = ParamIs (Member p w)
readParam _ (FromRows p t fs) = ParamIs (Rows p t fs)
readParam PageInput (FromPage LimitPlusOne)       = ParamIs LimitPlusOne
readParam PageInput (FromPage (CursorPart k _))   = ParamIs (CursorPart k)
readParam PageInput (FromPage (PositionFrom f))   = ParamIs (PositionFrom f)
readParam RefreshInput (FromLiveKeys _)           = ParamIs LiveKeys
readParam _ (FromPage _)     = Misplaced "a page's own parameter outside a page statement"
readParam _ (FromLiveKeys _) = Misplaced "a refresh's changed keys outside a live refresh"

||| One `$n`'s writer (`c.rows`: the server resolves its type from the function's signature; `c.limit`, `c.after`,
||| `c.position`, `c.array` of the changed keys).
export
paramExpr : {root : InputRoot} -> RootParam root -> TsExpr
paramExpr (Member p w) = writeParam AsParam w (pathOf (rootExpr root) p) (Static p)
paramExpr (Rows p _ fs) =
  EKit MRows
    [ pathOf (rootExpr root) p, strings p
    , EKitArrow [paramFor fs "e"] (kitUseFor fs) [paramFor fs "q"] (EArray (writeFields (Under (param "q") []) fs (local "e"))) ]
paramExpr LimitPlusOne     = EKit MLimit [EProp (local "i") "size"]
paramExpr (CursorPart k)   = EKit MAfter [EProp (local "i") "from", natExpr k]
paramExpr (PositionFrom f) = EKit MPosition [EProp (local "i") "from", EBigint (cast f)]
paramExpr LiveKeys         = EKit MArray [EProp (local "i") "keys", strings ["keys"], EArrow [param "k"] (local "k")]

||| A prepared statement's encoder: `(i) => R.kit.encode(max, (c) => [$1, $2, ...])`, refusing with the member's
||| path, the input's byte budget held across every writer. A statement with no parameters takes `R.kit.noParams`
||| (an encoder that reads nothing names no parameter, which `noUnusedParameters` refuses).
export
preparedEncoder : {root : InputRoot} -> Bits64 -> List (RootParam root) -> TsExpr
preparedEncoder _        [] = ERunValue NoParams
preparedEncoder maxBytes ps =
  EArrow [param "i"] (ERun KitEncode [bits64Expr maxBytes, EKitArrow [] UsesKit [] (EArray (map paramExpr ps))])

||| A load's COPY encoder: the PGCOPY binary stream of the relation input at `p`, one tuple per row, its columns
||| (scalar wires by type: PostgreSQL reads binary composites and arrays, but the COPY checker writes scalars only, so
||| a staging table's columns are scalars) in the order of the COPY statement's, under the same budget.
export
copyEncoder : Bits64 -> List String -> List1 (String, ScalarWire) -> Outcome TsExpr
copyEncoder maxBytes p fs =
  mapOutcome
    (\cells => EArrow [param "i"]
       (ERun KitCopy
          [pathOf (local "i") p, bits64Expr maxBytes, EKitArrow [param "e"] UsesKit [] (EArray cells)]))
    (gatherAll (\(k, w) => copyScalar w (EProp (local "e") k) (Static (p ++ [k]))) (forget fs))

-- ---------------------------------------------------------------------------------------------------------------
-- Keys: page cursors, live keys and violating rows

||| A key member's parameter text, from its decoded value: `R.kit.keyPart.<tag>(v)` (cursors and live keys are
||| computed from rows, outside any encoder).
keyPart : ScalarWire -> TsExpr -> TsExpr
keyPart w v = ERun (KitKeyPart (readTagOf w)) [v]

||| What a key is printed as: a page's cursor (`R.kit.cursor`, opaque and URL-safe) or a live row's key
||| (`R.kit.keyText`, the composite literal a refresh binds).
public export
data KeyForm : Type where
  CursorForm : KeyForm
  LiveKeyForm : KeyForm

keyFormFn : KeyForm -> RMember 1
keyFormFn CursorForm  = KitCursor
keyFormFn LiveKeyForm = KitKeyText

||| A key's text from its members' decoded values, in key order: the one construction a cursor, a row's live key and
||| a change's live key share, so the two sides of a live key cannot drift.
keyOfValues : KeyForm -> List1 (ScalarWire, TsExpr) -> TsExpr
keyOfValues form ms = ERun (keyFormFn form) [EArray (map (\(w, v) => keyPart w v) (forget ms))]

||| `cursorOf` and `keyOf`: `(r) => R.kit.cursor([the key members' texts, in key order])`. A key is at least one
||| member, each named with its scalar wire (Check.Schema's `KeyFits`), so an empty or composite key cannot be stated.
export
keyEncoder : KeyForm -> List1 (String, ScalarWire) -> TsExpr
keyEncoder form key = EArrow [param "r"] (keyOfValues form (map (\(k, w) => (w, EProp (local "r") k)) key))

||| One member of a watch's live key: its name in the row, its column in the relation (a change names columns, and
||| a row's member may be renamed), its scalar wire.
public export
record LiveKeyPart where
  constructor MkLiveKeyPart
  keyMember : String
  keyColumn : String
  keyWire : ScalarWire

||| `live.keyOf`: `(t) => R.kit.keyText([...])` from a change's key columns' server texts, in key order, each read by
||| its wire's reader, then the same key text a row's `keyOf` gives (`keyOfValues`), so a delete or a key move matches
||| the row it names whatever the type's text form (a timestamptz's server text is not its decoded value's).
export
changeKeyOf : List1 LiveKeyPart -> TsExpr
changeKeyOf (k ::: ks) =
  EArrow [param "t"] (keyOfValues LiveKeyForm (part 0 k ::: parts 1 ks))
  where
    part : Nat -> LiveKeyPart -> (ScalarWire, TsExpr)
    part i p = (keyWire p, ERun (WireRead (readTagOf (keyWire p))) [cellOf (local "t") i])

    parts : Nat -> List LiveKeyPart -> List (ScalarWire, TsExpr)
    parts _ [] = []
    parts i (p :: ps) = part i p :: parts (S i) ps

||| A row's live key, `keyOf`: its key members by name.
export
rowKeyOf : List1 LiveKeyPart -> TsExpr
rowKeyOf key = keyEncoder LiveKeyForm (map (\p => (keyMember p, keyWire p)) key)

||| What a positioned page seeks by: an int8 position, or a refinement type over one.
public export
data PositionWire : ScalarWire -> Type where
  Int8Position   : PositionWire (ScalarOf WInt8)
  DomainPosition : PositionWire w -> PositionWire (DomainOf d w)

||| A positioned page's cursor: the position after the row's, `R.kit.nextPosition(r.position)` (the cursor names the
||| next position to read); the member is an int8 position by type.
export
positionCursor : (member : String) -> (w : ScalarWire) -> (0 _ : PositionWire w) -> TsExpr
positionCursor member _ _ = EArrow [param "r"] (ERun KitNextPosition [EProp (local "r") member])

||| Violating keys from DETAIL: the keys a checked constraint raised in its error's DETAIL (one array literal).
export
violatingDetail : TsExpr
violatingDetail = ERunValue DetailKeys

||| Violating keys from a read: one key, the composite literal of the violating row's key cells (already their
||| texts), one per key column, at least one by type.
export
violatingRow : List1 a -> TsExpr
violatingRow (_ ::: cols) = EArrow [param "r"] (ERun KitKeyText [EArray (go 0 (() :: map (const ()) cols))])
  where
    go : Nat -> List () -> List TsExpr
    go _ [] = []
    go i (_ :: rest) = cellOf (local "r") i :: go (S i) rest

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

||| Who supplied a JSON value: a caller's body (its refinement types and texts are checked by PostgreSQL when the call
||| binds them: the domain CHECK, DomainRefused), or a verified token's claims, which no statement binds as a domain
||| parameter, so every claim text is NFC-checked here whatever its refinement type proves.
public export
data JsonSource : Type where
  FromBody   : JsonSource
  FromClaims : JsonSource

mutual
  ||| The JSON reader of a wire type: `c.<tag>(json, path)`, refusing with the member's whole path (strict: a number
  ||| is read from its text, a text is checked as its parameter would be). Composites and sums read their members, an
  ||| array its elements. A pattern refinement type's text is narrowed by `R.kit.narrow` and the module's guard.
  export
  jsonRead : JsonSource -> Wire -> TsExpr -> List String -> TsExpr
  jsonRead FromClaims (Text (MkTextFacts bytes _)) v p = EKit {k = JsonKit} MText [v, bits64Expr bytes, strings p]
  jsonRead FromBody (Text f) v p = writeScalar JsonKit JsonNotCopy (TextOf f) v (Static p)
  jsonRead _ (Bytea bytes)  v p = writeScalar JsonKit JsonNotCopy (ByteaOf bytes) v (Static p)
  jsonRead src (Domain d w) v p = case pattern d of
    Pattern _ => ERun KitNarrow [jsonRead src w v p, EName (guardName d)]
    NoPattern => jsonRead src w v p
  jsonRead src (Record _ fs) v p =
    EKit JRecord [v, strings p, EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (jsonMembers src p fs))]
  jsonRead src (Array w) v p = EKit JArray [v, strings p, EKitArrow [param "e"] UsesKit [] (jsonRead src w (local "e") p)]
  jsonRead src (Sum (a ::: as)) v p = EKit JSum [v, strings p, EObject (jsonArm src p a :: jsonArms src p as)]
  jsonRead _ (Scalar s) v p = writeScalar JsonKit JsonNotCopy (ScalarOf s) v (Static p)

  ||| The members of a JSON object `e` (the kit's element parameter) read as `fs`, each path under `p`.
  export
  jsonMembers : JsonSource -> List String -> List (String, Wire) -> List (String, TsExpr)
  jsonMembers _ _ [] = []
  jsonMembers src p ((k, w) :: fs) =
    (k, jsonRead src w (EKit JMember [local "e", EString k, strings p]) (p ++ [k])) :: jsonMembers src p fs

  jsonArm : JsonSource -> List String -> (String, List (String, Wire)) -> (String, TsExpr)
  jsonArm src p (tag, fs) =
    (tag, EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (("tag", EString tag) :: jsonMembers src p fs)))

  jsonArms : JsonSource -> List String -> List (String, List (String, Wire)) -> List (String, TsExpr)
  jsonArms _ _ [] = []
  jsonArms src p (a :: as) = jsonArm src p a :: jsonArms src p as

mutual
  ||| The JSON writer of a wire type: `R.json.of.<tag>(v)`; composites and sums as objects with every member, arrays
  ||| element-wise. Exact integers and numerics are JSON numbers written from their exact text.
  export
  jsonWrite : Wire -> TsExpr -> TsExpr
  jsonWrite (Domain _ w)   v = jsonWrite w v
  jsonWrite (Record _ fs)  v = ERun JsonObject [EArray (jsonFields fs v)]
  jsonWrite (Array w)      v =
    ERun JsonList [ECall (EProp v "map") [EArrow [param "e"] (jsonWrite w (local "e"))]]
  jsonWrite (Sum (a ::: as)) v = ERun JsonSumOf [v, EObject (jsonArmWriter a :: jsonArmWriters as)]
  jsonWrite (Scalar s)     v = ERun (JsonOf (Fixed (fixedOf s))) [v]
  jsonWrite (Text _)       v = ERun (JsonOf ReadText) [v]
  jsonWrite (Bytea _)      v = ERun (JsonOf ReadBytea) [v]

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

||| A record's JSON decoder, under the input's byte budget:
||| `(j) => R.json.decode(max, (c) => c.record(j, [], (e, c) => ({ member: c.<tag>(c.member(e, "member", path), path) })))`.
export
jsonRecordDecoder : Bits64 -> List (String, Wire) -> TsExpr
jsonRecordDecoder maxBytes fs =
  EArrow [param "j"]
    (ERun JsonDecode
       [ bits64Expr maxBytes
       , EKitArrow [] UsesKit [] (EKit JRecord [local "j", strings [], EKitArrow [paramFor fs "e"] (kitUseFor fs) [] (EObject (jsonMembers FromBody [] fs))]) ])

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
    (ERun JsonClaims [bits64Expr clerkTokenBytes, EKitArrow [] (kitUseFor cs) [] (EObject (map claimMember cs))])
  where
    claimMember : (String, Claim) -> (String, TsExpr)
    claimMember (m, MkClaim src path w) =
      let at = sourceMember src :: forget path in
      (m, jsonRead FromClaims (scalarWire w) (EKit JAt [local "p", strings at]) at)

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
    entry (m, MkClaim _ _ w) = EArray [EString m, jsonWrite (scalarWire w) (EProp (local "k") m)]

-- ---------------------------------------------------------------------------------------------------------------
-- The program view Emit.Dts and Emit.Js print from

||| A JSON value (Emit.Contract's data half: statements, columns, live facts) as the JavaScript literal of the same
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

||| A prepared statement as a program holds it: the statement's JSON (Emit.Contract) and where each `$n` comes from,
||| indexed by where its input lives.
public export
record PreparedSpec (root : InputRoot) where
  constructor MkPreparedSpec
  statement : Json
  params : List (RootParam root)

||| A page's statements, one per start (docs/generated-module.md "Page").
||| Each form with its cursor: a keyset page's key (at least one member, each a scalar wire), a positioned page's one
||| int8 position member.
public export
data PageSpec : Type where
  KeysetSpec        : (first, after : PreparedSpec PageInput) -> (cursor : List1 (String, ScalarWire)) -> PageSpec
  BidirectionalSpec : (first, after, last, before : PreparedSpec PageInput) -> (cursor : List1 (String, ScalarWire))
                   -> PageSpec
  PositionedSpec    : (at : PreparedSpec PageInput) -> (position : String) -> (w : ScalarWire) -> (0 _ : PositionWire w)
                   -> PageSpec

||| One COPY of a load: its statement and columns (JSON), the relation input it streams, its fields.
public export
record CopySpec where
  constructor MkCopySpec
  copy : String
  columns : Json
  inputPath : List String
  fields : List1 (String, ScalarWire)

||| How a refusal's violating keys are learned: from the error's DETAIL, or by a read after the rollback.
public export
data ViolatingSpec : Type where
  ViolatingFromDetail : ViolatingSpec
  ViolatingFromRead   : PreparedSpec WholeInput -> (keyColumns : List1 (String, Wire)) -> ViolatingSpec

public export
record RefusalSpec where
  constructor MkRefusalSpec
  sqlstate : String
  constraintName : String
  constraintId : String
  violating : ViolatingSpec

||| What a program is, by its case, with what each case alone holds.
public export
data CaseSpec : Type where
  ReadCase  : Cardinality -> PreparedSpec WholeInput -> CaseSpec
  PageCase  : PageSpec -> CaseSpec
  ||| A write: its refusals (each role's call of its own write function is the program's `roles`, `CallOf`).
  WriteCase : List RefusalSpec -> CaseSpec
  ||| A load: its COPYs and its refusals (each role's call of its own apply function is the program's `roles`).
  LoadCase  : List1 CopySpec -> List RefusalSpec -> CaseSpec
  ||| A watch: its snapshot, its live key (each member's row name, column and wire, so the row side and the change
  ||| side are one list), its relation (`schema.table`), and the statement that re-reads rows by changed key.
  WatchCase : PreparedSpec WholeInput -> (liveKey : List1 LiveKeyPart) -> (relation : String)
           -> (refresh : PreparedSpec RefreshInput) -> CaseSpec

||| What a role holds in a program of a case: a write's or a load's role its call of its own function (the role's
||| writer owns it), any other case's role nothing.
public export
CallOf : CaseSpec -> Type
CallOf (WriteCase _)  = PreparedSpec WholeInput
CallOf (LoadCase _ _) = PreparedSpec WholeInput
CallOf (ReadCase _ _)  = ()
CallOf (PageCase _)    = ()
CallOf (WatchCase _ _ _ _) = ()

||| One program of a generated module: its declaration and (erased) the digest of the IR it was lowered from (the
||| access proofs' index), its export name, its program name, its input and output fields, where its result fields
||| come from, its input's byte budget, its case, and the roles that may run it, each once by the map, a write's or
||| load's each with its call, so a role without a call or a call without a role is not expressible.
public export
record ProgramSpec where
  constructor MkProgramSpec
  programPath : DeclPath
  0 programDigest : Digest
  exportName : String
  programName : String
  input : List (String, Wire)
  output : List (String, Wire)
  source : RowSource
  maxInputBytes : Bits64
  shape : CaseSpec
  roles : TotalMap String (CallOf shape)

||| The names of the roles that may run a program, ascending.
export
roleNames : ProgramSpec -> List String
roleNames p = mapKeys (roles p)

||| A role of a login, by its name (the login's `TotalMap`): the PostgreSQL role its calls `SET ROLE` to, its claims.
public export
record RoleSpec where
  constructor MkRoleSpec
  dbRole : String
  claims : TotalMap String Claim

||| One plan the elected verifier checks: its statement's name, its PREPARE and EXPLAIN texts, and the plan it is
||| decided against (the chosen plan's nodes as EXPLAIN names them, data `R.kit.verdictOf` reads).
public export
record VerifySpec where
  constructor MkVerifySpec
  verifyStatement : String
  verifyPrepare : String
  verifyExplainOff : String
  verifyExplainOn : String
  expected : Json

||| A login's data members, each Emit.Contract's JSON (`loginJson`), printed in this order, the contract's: every
||| member but `name` (printed from `loginName`, so the value and its type cannot disagree), `verifier` and `roles`,
||| which the login prints itself, so no member can be missing, repeated or one of those three.
public export
record LoginData where
  constructor MkLoginData
  bindingFormatVersion : Json
  fingerprint : Json
  contractId : Json
  connections : Json
  loadConnections : Json
  slaMillis : Json
  fence : Json
  domains : Json
  prologue : Json
  handshake : Json
  cacheProbe : Json
  lease : Json
  live : Json

||| A login's data members as `(name, value)`, in the contract's order.
export
loginDataMembers : LoginData -> List (String, Json)
loginDataMembers d =
  [ ("bindingFormatVersion", bindingFormatVersion d), ("fingerprint", fingerprint d), ("contractId", contractId d)
  , ("connections", connections d), ("loadConnections", loadConnections d), ("slaMillis", slaMillis d)
  , ("fence", fence d), ("domains", domains d), ("prologue", prologue d), ("handshake", handshake d)
  , ("cacheProbe", cacheProbe d), ("lease", lease d), ("live", live d) ]

||| A login: its export name, the login role's name, its data members, the verifier's lock key, record statement and
||| cases, and its roles by name, each once by the map.
public export
record LoginSpec where
  constructor MkLoginSpec
  loginExport : String
  loginName : String
  loginData : LoginData
  verifierLockKey : String
  verifierRecord : Json
  verifyCases : List VerifySpec
  loginRoles : TotalMap String RoleSpec

||| Whether a program writes: a write or a load (an endpoint's route is a read, a page or a write by type; see
||| Emit.Http's `RouteCase`).
export
caseWrites : CaseSpec -> Bool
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

||| A union of string literals, `never` when empty (a write no constraint can refuse has `K = never`).
export
literals : List String -> TsType
literals [] = TNever
literals (x :: xs) = TUnion (TLitString x ::: map TLitString xs)

||| The logins of a module that serve a program, ascending: each holding one of the program's roles. A program no
||| login of its module serves has none, so its type admits no principal at all.
export
servingLogins : List LoginSpec -> ProgramSpec -> List String
servingLogins ls p = sort (map loginName (filter serves ls))
  where
    holds : LoginSpec -> String -> Bool
    holds l r = case lookupMap r (loginRoles l) of
      Found _ => True
      Missing => False

    serves : LoginSpec -> Bool
    serves l = any (holds l) (roleNames p)

||| The type of a program's export: `R.Read<I, O, R, L>`, `R.Page<I, Row, F, R, L>`, `R.Write<I, O, K, R, L>`,
||| `R.Load<I, O, K, R, L>`, `R.Watch<I, Row, R, L>`, with `I = <Prog>Input`, `Row = <Prog>Row`, a read's `O` its row
||| or a readonly array of rows by cardinality, a write's and a load's `O` the read-back row, `R` its roles and `L` the
||| logins serving it (`servingLogins`).
export
programType : (logins : List String) -> ProgramSpec -> TsType
programType logins p =
  let i = named (inputTypeName p)
      row = named (rowTypeName p)
      rs = literals (roleNames p)
      ls = literals logins
  in case shape p of
       ReadCase One _         => TRun TyRead [i, row, rs, ls]
       ReadCase Many _        => TRun TyRead [i, TArray row, rs, ls]
       PageCase (KeysetSpec _ _ _) => TRun TyPage [i, row, TLitString "Keyset", rs, ls]
       PageCase (BidirectionalSpec _ _ _ _ _) => TRun TyPage [i, row, TLitString "Bidirectional", rs, ls]
       PageCase (PositionedSpec _ _ _ _) => TRun TyPage [i, row, TLitString "Positioned", rs, ls]
       WriteCase refusals     => TRun TyWrite [i, row, literals (map constraintId refusals), rs, ls]
       LoadCase _ refusals    => TRun TyLoad [i, row, literals (map constraintId refusals), rs, ls]
       WatchCase _ _ _ _      => TRun TyWatch [i, row, rs, ls]

||| The type of a login's export: `R.Login<"name", { readonly role: R.Role<"name", "role", <Login><Role>Claims>; ... }>`.
export
loginType : LoginSpec -> TsType
loginType l =
  TRun TyLogin [TLitString (loginName l), TRecord (map roleField (mapKeys (loginRoles l)))]
  where
    roleField : String -> TsField
    roleField r = MkTsField r (TRun TyRole [TLitString (loginName l), TLitString r, named (claimsTypeName l r)])

-- ---------------------------------------------------------------------------------------------------------------
-- Refinement types a module names

||| What a module's refinement types are: by name, each with its schema, pattern and base wire. One name for two
||| different refinement types (two schemas' `Id`s in one module, which TypeScript cannot tell apart) is a conflict
||| the caller reports as an ICE, naming both.
public export
data Refinements : Type where
  Distinct   : TotalMap String (DomainRef, Wire) -> Refinements
  NameShared : (name : String) -> Refinements

sameRefinement : (DomainRef, Wire) -> (DomainRef, Wire) -> Bool
sameRefinement (MkDomainRef s1 n1 p1, w1) (MkDomainRef s2 n2 p2, w2) =
  s1 == s2 && n1 == n2 && samePattern p1 p2 && wireKind w1 == wireKind w2
  where
    samePattern : DomainPattern -> DomainPattern -> Bool
    samePattern (Pattern a) (Pattern b) = a == b
    samePattern NoPattern NoPattern = True
    samePattern _ _ = False

addRefinement : Refinements -> (DomainRef, Wire) -> Refinements
addRefinement (NameShared n) _ = NameShared n
addRefinement (Distinct m) r =
  let key = Data.String.toLower (name (fst r)) in   -- names a TypeScript module tells apart only by case collide in `is<Name>`
  case lookupMap key m of
    Missing => Distinct (insertMap key r m)
    Found old => if sameRefinement old r then Distinct m else NameShared (name (fst r))

mutual
  ||| Every refinement type a wire value names, outermost first, gathered into `acc`.
  export
  refinementsOf : Refinements -> Wire -> Refinements
  refinementsOf acc (Domain d w)   = refinementsOf (addRefinement acc (d, w)) w
  refinementsOf acc (Record _ fs)  = fieldRefinements acc fs
  refinementsOf acc (Array w)      = refinementsOf acc w
  refinementsOf acc (Sum ((_, fs) ::: as)) = armRefinements (fieldRefinements acc fs) as
  refinementsOf acc (Scalar _)     = acc
  refinementsOf acc (Text _)       = acc
  refinementsOf acc (Bytea _)      = acc

  export
  fieldRefinements : Refinements -> List (String, Wire) -> Refinements
  fieldRefinements acc [] = acc
  fieldRefinements acc ((_, w) :: fs) = fieldRefinements (refinementsOf acc w) fs

  armRefinements : Refinements -> List (String, List (String, Wire)) -> Refinements
  armRefinements acc [] = acc
  armRefinements acc ((_, fs) :: rest) = armRefinements (fieldRefinements acc fs) rest

||| The refinement types a module's programs and claims name.
export
moduleRefinements : List ProgramSpec -> List LoginSpec -> Refinements
moduleRefinements ps ls =
  foldl (\acc, l => foldl roleRefinements acc (map snd (mapToList (loginRoles l))))
        (foldl (\acc, p => fieldRefinements (fieldRefinements acc (input p)) (output p)) (Distinct emptyMap) ps)
        ls
  where
    roleRefinements : Refinements -> RoleSpec -> Refinements
    roleRefinements acc r = foldl (\a, (_, c) => refinementsOf a (scalarWire (wire c))) acc (mapToList (claims r))

-- ---------------------------------------------------------------------------------------------------------------
-- An endpoint body's bound

mutual
  ||| The most bytes one value's parameter text can hold, for values whose text the budget does not see (a cursor's
  ||| key parts): a text or bytes its bound (bytes as `\x` hex), every other scalar its type's longest output text.
  export
  paramTextBytes : Wire -> Nat
  paramTextBytes (Text f)       = cast (maxBytes f)
  paramTextBytes (Bytea b)      = 2 + 2 * cast b
  paramTextBytes (Domain _ w)   = paramTextBytes w
  paramTextBytes (Scalar WBool)      = 1
  paramTextBytes (Scalar WInt2)      = 6
  paramTextBytes (Scalar WInt4)      = 11
  paramTextBytes (Scalar WInt8)      = 20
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
  paramTextBytes (Record _ fs)  = 2 + fieldTextBytes fs
  paramTextBytes (Array _)      = 2
  paramTextBytes (Sum _)        = 2

  fieldTextBytes : List (String, Wire) -> Nat
  fieldTextBytes [] = 0
  fieldTextBytes ((_, w) :: fs) = 3 + 2 * paramTextBytes w + fieldTextBytes fs

mutual
  ||| The JSON bytes one value holds beyond what its parameter text is charged (its structure: quotes, braces, keys,
  ||| colons and commas), arrays counting only their brackets (each element is charged on its own).
  export
  jsonOverhead : Wire -> Nat
  jsonOverhead (Record _ fs)  = 2 + fieldsOverhead fs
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
  elementOverheads (Record _ fs)  = fieldsElements fs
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
  armShadowsTag (Record _ fs) = fieldsShadowTag fs
  armShadowsTag (Array w)     = armShadowsTag w
  armShadowsTag (Sum ((_, fs) ::: as)) = elem "tag" (map fst fs) || fieldsShadowTag fs || armsShadowTag as
  armShadowsTag (Scalar _)    = False
  armShadowsTag (Text _)      = False
  armShadowsTag (Bytea _)     = False

  export
  fieldsShadowTag : List (String, Wire) -> Bool
  fieldsShadowTag [] = False
  fieldsShadowTag ((_, w) :: fs) = armShadowsTag w || fieldsShadowTag fs

  armsShadowTag : List (String, List (String, Wire)) -> Bool
  armsShadowTag [] = False
  armsShadowTag ((_, fs) :: as) = elem "tag" (map fst fs) || fieldsShadowTag fs || armsShadowTag as
