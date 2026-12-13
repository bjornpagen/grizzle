||| The generated codecs: the function half of a generated module (docs/generated-module.md "Codecs"), printed as
||| TypeScript expressions from the wire layouts Grizzle.Emit.Contract states.
|||
||| Every codec is straight-line: a decoder is one object literal of runtime wire readers over a row's cells, an encoder
||| one call of the runtime's encode kit whose checks (NFC, byte bounds, the input's byte budget) refuse with the
||| member's path before any I/O. No codec checks a pattern or a value domain (PostgreSQL's domain CHECK does), keeps
||| state, or holds a DFA table. Each wire type has exactly one TypeScript type (`wireType`), one cell reader
||| (`readCell`), one parameter writer (`writeParam`) and one kit name (`kitTag`) shared by keys, claims and JSON, so the
||| declarations (Emit.Dts), the values (Emit.Js) and the endpoints (Emit.Http) cannot disagree on a member.
module Grizzle.Emit.Codecs

import Data.List
import Data.List1
import Data.String
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Json
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Names

||| The namespace aliases a generated module imports: `R` (the runtime) and, in a module with endpoints, `E` (the edge).
export
runtimeAlias : TsName
runtimeAlias = tsIdent "R"

||| A name with its first letter upper-cased (`titles` -> `Titles`).
export
capitalized : String -> String
capitalized s = case unpack s of
  [] => ""
  (c :: cs) => pack (toUpper c :: cs)

||| The runtime's specifier, the one import every generated module makes.
export
runtimeSpecifier : String
runtimeSpecifier = "@bjornpagen/grizzle/run"

export
edgeAlias : TsName
edgeAlias = tsIdent "E"

||| A codec's parameter: `r` a row, `rows` every row, `e` an element, `a` a sum arm, `c` the kit, `i` an input,
||| `p` a payload, `k` claims. Fixed identifiers (`tsIdent` is total and leaves a valid identifier unchanged).
public export
param : String -> TsName
param = tsIdent

public export
local : String -> TsExpr
local s = EName (Local (param s))

||| `R.<path...>`: a member of the runtime's namespace import.
public export
rt : List String -> TsExpr
rt = foldl EProp (EName (Local runtimeAlias))

||| `R.kit.<name>`: the runtime's codec kit (packages/run/src/kit.ts).
public export
kitOf : String -> TsExpr
kitOf n = rt ["kit", n]

||| `E.<path...>`: a member of the edge's namespace import (endpoints only).
export
edgeName : List String -> TsExpr
edgeName = foldl EProp (EName (Local edgeAlias))

||| A generated export's value: `R.frozen(e)`, the runtime's deep freeze typed as the identity, so the value's object
||| literal keeps its contextual type (an arrow's parameters are typed by the export's declared type; `Object.freeze`
||| would type them `any` and widen literal members).
export
frozen : TsExpr -> TsExpr
frozen e = ECall (rt ["frozen"]) [e]

||| The runtime type `R.<name><args>`.
export
rtType : String -> List TsType -> TsType
rtType n = TRef (Member runtimeAlias (tsIdent n))

public export
strings : List String -> TsExpr
strings ss = EArray (map EString ss)

public export
natExpr : Nat -> TsExpr
natExpr n = EInteger (natToInteger n)

public export
bits64Expr : Bits64 -> TsExpr
bits64Expr b = EInteger (cast b)

public export
kit : TsExpr
kit = local "c"

||| `c.<method>(args)`: a call of the encode or JSON kit passed to a codec.
public export
kitCall : String -> List TsExpr -> TsExpr
kitCall m = ECall (EProp kit m)

||| The expression an input path names under `root` (`i.a.b`).
public export
pathOf : TsExpr -> List String -> TsExpr
pathOf = foldl EProp

-- ---------------------------------------------------------------------------------------------------------------
-- Types: one TypeScript type per wire type

||| A scalar's TypeScript type: exact integers `bigint`, numerics `R.Numeric`, digests `R.Sha256`, transaction-time
||| timestamps `bigint` epoch microseconds, dates `number` epoch days, bytes `Uint8Array`; network addresses and money
||| their PostgreSQL text.
export
scalarType : WireScalar -> TsType
scalarType WBool      = TBoolean
scalarType WInt2      = TNumber
scalarType WInt4      = TNumber
scalarType WInt8      = TBigint
scalarType WFloat4    = TNumber
scalarType WFloat8    = TNumber
scalarType (WNumeric _) = rtType "Numeric" []
scalarType WTimestamp = TBigint
scalarType WDate      = TNumber
scalarType WUuid      = TString
scalarType WInet      = TString
scalarType WCidr      = TString
scalarType WMoney     = TString
scalarType WSha256    = rtType "Sha256" []

||| A domain's TypeScript type: its alias by name (Emit.Dts declares `export type <Name> = R.Pattern<"...">` for a
||| pattern domain, its base type otherwise), so tsc evaluates each pattern once, wherever the domain is used.
export
domainType : DomainRef -> TsType
domainType d = TRef (Local (tsIdent (name d))) []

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

||| The kit's one name for a wire type's text, key and JSON forms (`c.int8`, `R.wire.keyText("int8", v)`,
||| `R.json.of.int8`). A domain uses its base's.
public export
kitTag : Wire -> String
kitTag (Scalar WBool)      = "bool"
kitTag (Scalar WInt2)      = "int2"
kitTag (Scalar WInt4)      = "int4"
kitTag (Scalar WInt8)      = "int8"
kitTag (Scalar WFloat4)    = "float4"
kitTag (Scalar WFloat8)    = "float8"
kitTag (Scalar (WNumeric _)) = "numeric"
kitTag (Scalar WTimestamp) = "timestamp"
kitTag (Scalar WDate)      = "date"
kitTag (Scalar WUuid)      = "uuid"
kitTag (Scalar WInet)      = "inet"
kitTag (Scalar WCidr)      = "cidr"
kitTag (Scalar WMoney)     = "money"
kitTag (Scalar WSha256)    = "sha256"
kitTag (Text _)            = "text"
kitTag (Bytea _)           = "bytea"
kitTag (Domain _ b)        = kitTag b
kitTag (Record _ _)        = "record"
kitTag (Array _)           = "array"
kitTag (Sum _)         = "sum"

||| One scalar's check, `c.<tag>(value, path)`, in a parameter writer and a JSON reader alike. A numeric checks its
||| column's typmod: `c.numeric(value, precision, scale, path)` admits exactly the decimals numeric(p,s) stores without
||| rounding, and a numeric of no typmod `c.numericAny(value, path)` any finite decimal.
public export
scalarCheck : WireScalar -> TsExpr -> TsExpr -> TsExpr
scalarCheck (WNumeric NumericAny) v p = kitCall "numericAny" [v, p]
scalarCheck (WNumeric (NumericFixed precision scale)) v p =
  kitCall "numeric" [v, EInteger (cast precision), EInteger (cast scale), p]
scalarCheck s v p = kitCall (kitTag (Scalar s)) [v, p]

-- ---------------------------------------------------------------------------------------------------------------
-- Decoders: a row's text cells to fixed-shape object literals

cellOf : TsExpr -> Nat -> TsExpr
cellOf row i = ECall (kitOf "at") [row, natExpr i]

||| A parameter that may go unread: an arrow over fields that may be none (a sum arm with no field, an empty heading) names its
||| parameter `_x` when it reads nothing, which `noUnusedParameters` admits.
public export
paramFor : List a -> String -> TsName
paramFor [] s = param ("_" ++ s)
paramFor _  s = param s

||| A pattern refinement type's guard, declared once per module (Emit.Js `DLocal`): `is<Name>`.
export
guardName : DomainRef -> TsName
guardName d = tsIdent ("is" ++ capitalized (name d))

mutual
  ||| The value of one text cell: `R.wire.<reader>(cell)`; a pattern refinement type's text narrowed once by
  ||| `R.kit.narrow` and the module's guard for it (sound: the column is the domain, whose CHECK held when the row was
  ||| written); a refinement type without a pattern is its base's value; a composite parsed once (`R.kit.record`) and
  ||| read into its fields by position; an array element-wise; a sum by its tag (`R.kit.sum`: field 0 the tag, the
  ||| arm's fields after it).
  export
  readCell : Wire -> TsExpr -> TsExpr
  readCell (Domain d w) cell = case pattern d of
    Pattern _ => ECall (kitOf "narrow") [readCell w cell, EName (Local (guardName d))]
    NoPattern => readCell w cell
  readCell (Scalar WSha256) cell = ECall (kitOf "sha256") [cell]
  readCell (Scalar s)       cell = ECall (rt ["wire", kitTag (Scalar s)]) [cell]
  readCell (Text _)         cell = ECall (rt ["wire", "text"]) [cell]
  readCell (Bytea _)        cell = ECall (rt ["wire", "bytea"]) [cell]
  readCell (Record _ fs)    cell =
    ECall (kitOf "record") [cell, EArrow [paramFor fs "f"] (EObject (readFields fs (local "f")))]
  readCell (Array w)        cell =
    ECall (EProp (ECall (rt ["wire", "array"]) [cell]) "map") [EArrow [param "e"] (readCell w (local "e"))]
  readCell (Sum (a ::: as)) cell = ECall (kitOf "sum") [cell, EObject (armReader a :: armReaders as)]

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
    (ECall (kitOf "record") [cellOf (local "r") 0, EArrow [paramFor fs "f"] (EObject (readFields fs (local "f")))])

||| A read's decoder over every row: `R.kit.one(rows, f)` (exactly one row, else a defect) or `rows.map(f)` (the
||| rows in result-key order, which the statement's ORDER BY fixed).
export
rowsDecoder : Cardinality -> RowSource -> List (String, Wire) -> TsExpr
rowsDecoder One  src fs = EArrow [param "rows"] (ECall (kitOf "one") [local "rows", rowDecoder src fs])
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
  [] => EName (Local q)
  _  => ECall (EProp (EName (Local q)) "concat") [strings p]

public export
child : MemberPath -> String -> MemberPath
child (Static p)  k = Static (p ++ [k])
child (Under q p) k = Under q (p ++ [k])

mutual
  ||| One member's check and parameter text, `c.<tag>(value, path)` (packages/run kit.ts `Check`). A text checks its
  ||| byte bound and, unless the compiler proved it NFC-closed, NFC (`c.text`; `c.textNfc` checks the bound alone).
  ||| Every byte a writer emits counts toward the input's budget, which `R.kit.encode` holds. A composite is the
  ||| literal of its fields' texts, an array of its elements' (`c.array` gives each element its path), a sum of its
  ||| tag and its arm's fields (`c.sumOf` dispatches on the value's tag). Every refusal carries the member's path.
  public export
  writeParam : ValueSite -> Wire -> TsExpr -> MemberPath -> TsExpr
  writeParam _ (Text (MkTextFacts bytes CheckNfc))  v p = kitCall "text" [v, bits64Expr bytes, pathExpr p]
  writeParam _ (Text (MkTextFacts bytes ProvedNfc)) v p = kitCall "textNfc" [v, bits64Expr bytes, pathExpr p]
  writeParam AsParam   (Bytea bytes)    v p = kitCall "bytea" [v, bits64Expr bytes, pathExpr p]
  writeParam InLiteral (Bytea bytes)    v p = kitCall "byteaText" [v, bits64Expr bytes, pathExpr p]
  writeParam AsParam   (Scalar WSha256) v p = kitCall "sha256" [v, pathExpr p]
  writeParam InLiteral (Scalar WSha256) v p = kitCall "sha256Text" [v, pathExpr p]
  writeParam _ (Scalar s)       v p = scalarCheck s v (pathExpr p)
  writeParam pl (Domain _ w)    v p = writeParam pl w v p
  writeParam _ (Record _ fs)    v p = kitCall "record" [EArray (writeFields p fs v)]
  writeParam _ (Array w)        v p =
    kitCall "array"
      [v, pathExpr p, EArrow [param "v", param "c", param "q"] (writeParam InLiteral w (local "v") (Under (param "q") []))]
  writeParam _ (Sum (a ::: as)) v p = kitCall "sumOf" [v, EObject (armWriter p a :: armWriters p as)]

  ||| A composite's fields, each in a literal, its path the composite's and the field's name.
  public export
  writeFields : MemberPath -> List (String, Wire) -> TsExpr -> List TsExpr
  writeFields _ [] _ = []
  writeFields p ((k, w) :: fs) v = writeParam InLiteral w (EProp v k) (child p k) :: writeFields p fs v

  public export
  armWriter : MemberPath -> (String, List (String, Wire)) -> (String, TsExpr)
  armWriter p (tag, fs) = (tag, EArrow [paramFor fs "a", paramFor fs "c"] (EArray (writeFields p fs (local "a"))))

  public export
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
  kitCall "rows"
    [ pathOf (rootExpr root) p, strings p
    , EArrow [paramFor fs "e", paramFor fs "c", paramFor fs "q"] (EArray (writeFields (Under (param "q") []) fs (local "e"))) ]
paramExpr LimitPlusOne     = kitCall "limit" [EProp (local "i") "size"]
paramExpr (CursorPart k)   = kitCall "after" [EProp (local "i") "from", natExpr k]
paramExpr (PositionFrom f) = kitCall "position" [EProp (local "i") "from", EBigint (cast f)]
paramExpr LiveKeys         = kitCall "array" [EProp (local "i") "keys", strings ["keys"], EArrow [param "k"] (local "k")]

||| A prepared statement's encoder: `(i) => R.kit.encode(max, (c) => [$1, $2, ...])`, refusing with the member's
||| path, the input's byte budget held across every writer. A statement with no parameters takes `R.kit.noParams`
||| (an encoder that reads nothing names no parameter, which `noUnusedParameters` refuses).
export
preparedEncoder : {root : InputRoot} -> Bits64 -> List (RootParam root) -> TsExpr
preparedEncoder _        [] = kitOf "noParams"
preparedEncoder maxBytes ps =
  EArrow [param "i"] (ECall (kitOf "encode") [bits64Expr maxBytes, EArrow [param "c"] (EArray (map paramExpr ps))])

||| A load's COPY encoder: the PGCOPY binary stream of the relation input at `p`, one tuple per row, its columns
||| (scalar wires by type: PostgreSQL reads binary composites and arrays, but the COPY checker writes scalars only, so
||| a staging table's columns are scalars) in the order of the COPY statement's, under the same budget.
export
copyEncoder : Bits64 -> List String -> List1 (String, ScalarWire) -> TsExpr
copyEncoder maxBytes p fs =
  EArrow [param "i"]
    (ECall (kitOf "copy")
       [ pathOf (local "i") p, bits64Expr maxBytes
       , EArrow [param "e", param "c"]
           (EArray (map (\(k, w) => writeParam AsParam (scalarWire w) (EProp (local "e") k) (Static (p ++ [k]))) (forget fs))) ])

-- ---------------------------------------------------------------------------------------------------------------
-- Keys: page cursors, live keys and violating rows

||| A key member's parameter text, from its decoded value: `R.kit.keyPart.<tag>(v)` (cursors and live keys are
||| computed from rows, outside any encoder).
keyPart : ScalarWire -> TsExpr -> TsExpr
keyPart w v = ECall (rt ["kit", "keyPart", kitTag (scalarWire w)]) [v]

||| What a key is printed as: a page's cursor (`R.kit.cursor`, opaque and URL-safe) or a live row's key
||| (`R.kit.keyText`, the composite literal a refresh binds).
public export
data KeyForm : Type where
  CursorForm : KeyForm
  LiveKeyForm : KeyForm

keyFormFn : KeyForm -> TsExpr
keyFormFn CursorForm  = kitOf "cursor"
keyFormFn LiveKeyForm = kitOf "keyText"

||| `cursorOf` and `keyOf`: `(r) => R.kit.cursor([the key members' texts, in key order])`. A key is at least one
||| member, each named with its scalar wire (Check.Schema's `KeyFits`), so an empty or composite key cannot be stated.
export
keyEncoder : KeyForm -> List1 (String, ScalarWire) -> TsExpr
keyEncoder form key =
  EArrow [param "r"] (ECall (keyFormFn form) [EArray (map (\(k, w) => keyPart w (EProp (local "r") k)) (forget key))])

||| What a positioned page seeks by: an int8 position, or a refinement type over one.
public export
data PositionWire : ScalarWire -> Type where
  Int8Position   : PositionWire (ScalarOf WInt8)
  DomainPosition : PositionWire w -> PositionWire (DomainOf d w)

||| A positioned page's cursor: the position after the row's, `R.kit.nextPosition(r.position)` (the cursor names the
||| next position to read); the member is an int8 position by type.
export
positionCursor : (member : String) -> (w : ScalarWire) -> (0 _ : PositionWire w) -> TsExpr
positionCursor member _ _ = EArrow [param "r"] (ECall (kitOf "nextPosition") [EProp (local "r") member])

||| Violating keys from DETAIL: the keys a checked constraint raised in its error's DETAIL (one array literal).
export
violatingDetail : TsExpr
violatingDetail = kitOf "detailKeys"

||| Violating keys from a read: one key, the composite literal of the violating row's key cells (already their
||| texts), one per key column, at least one by type.
export
violatingRow : List1 a -> TsExpr
violatingRow (_ ::: cols) = EArrow [param "r"] (ECall (kitOf "keyText") [EArray (go 0 (() :: map (const ()) cols))])
  where
    go : Nat -> List () -> List TsExpr
    go _ [] = []
    go i (_ :: rest) = cellOf (local "r") i :: go (S i) rest

-- ---------------------------------------------------------------------------------------------------------------
-- JSON: claims, and an endpoint's body and answer

||| A claim: its member name in the claims record, its JSON path in a verified Clerk payload, its wire type.
public export
record Claim where
  constructor MkClaim
  member : String
  jsonPath : List String
  wire : Wire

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
  jsonRead FromClaims (Text (MkTextFacts bytes _)) v p = kitCall "text" [v, bits64Expr bytes, strings p]
  jsonRead FromBody (Text (MkTextFacts bytes CheckNfc))  v p = kitCall "text" [v, bits64Expr bytes, strings p]
  jsonRead FromBody (Text (MkTextFacts bytes ProvedNfc)) v p = kitCall "textNfc" [v, bits64Expr bytes, strings p]
  jsonRead _ (Bytea bytes)  v p = kitCall "bytea" [v, bits64Expr bytes, strings p]
  jsonRead src (Domain d w) v p = case pattern d of
    Pattern _ => ECall (kitOf "narrow") [jsonRead src w v p, EName (Local (guardName d))]
    NoPattern => jsonRead src w v p
  jsonRead src (Record _ fs) v p =
    kitCall "record" [v, strings p, EArrow [paramFor fs "e", paramFor fs "c"] (EObject (jsonMembers src p fs))]
  jsonRead src (Array w) v p = kitCall "array" [v, strings p, EArrow [param "e", param "c"] (jsonRead src w (local "e") p)]
  jsonRead src (Sum (a ::: as)) v p = kitCall "sum" [v, strings p, EObject (jsonArm src p a :: jsonArms src p as)]
  jsonRead _ (Scalar s) v p = scalarCheck s v (strings p)

  ||| The members of a JSON object `e` (the kit's element parameter) read as `fs`, each path under `p`.
  export
  jsonMembers : JsonSource -> List String -> List (String, Wire) -> List (String, TsExpr)
  jsonMembers _ _ [] = []
  jsonMembers src p ((k, w) :: fs) =
    (k, jsonRead src w (kitCall "member" [local "e", EString k, strings (p ++ [k])]) (p ++ [k])) :: jsonMembers src p fs

  jsonArm : JsonSource -> List String -> (String, List (String, Wire)) -> (String, TsExpr)
  jsonArm src p (tag, fs) =
    (tag, EArrow [paramFor fs "e", paramFor fs "c"] (EObject (("tag", EString tag) :: jsonMembers src p fs)))

  jsonArms : JsonSource -> List String -> List (String, List (String, Wire)) -> List (String, TsExpr)
  jsonArms _ _ [] = []
  jsonArms src p (a :: as) = jsonArm src p a :: jsonArms src p as

mutual
  ||| The JSON writer of a wire type: `R.json.of.<tag>(v)`; composites and sums as objects with every member, arrays
  ||| element-wise. Exact integers and numerics are JSON numbers written from their exact text.
  export
  jsonWrite : Wire -> TsExpr -> TsExpr
  jsonWrite (Domain _ w)   v = jsonWrite w v
  jsonWrite (Record _ fs)  v = ECall (rt ["json", "object"]) [EArray (jsonFields fs v)]
  jsonWrite (Array w)      v =
    ECall (rt ["json", "array"]) [ECall (EProp v "map") [EArrow [param "e"] (jsonWrite w (local "e"))]]
  jsonWrite (Sum (a ::: as)) v = ECall (rt ["json", "sumOf"]) [v, EObject (jsonArmWriter a :: jsonArmWriters as)]
  jsonWrite (Scalar s)     v = ECall (rt ["json", "of", kitTag (Scalar s)]) [v]
  jsonWrite (Text _)       v = ECall (rt ["json", "of", "text"]) [v]
  jsonWrite (Bytea _)      v = ECall (rt ["json", "of", "bytea"]) [v]

  export
  jsonFields : List (String, Wire) -> TsExpr -> List TsExpr
  jsonFields [] _ = []
  jsonFields ((k, w) :: fs) v = EArray [EString k, jsonWrite w (EProp v k)] :: jsonFields fs v

  ||| An arm's object: its `tag` (a JSON string, which a JS string is) and its fields.
  jsonArmWriter : (String, List (String, Wire)) -> (String, TsExpr)
  jsonArmWriter (tag, fs) =
    (tag, EArrow [paramFor fs "a"] (ECall (rt ["json", "object"]) [EArray (EArray [EString "tag", EString tag] :: jsonFields fs (local "a"))]))

  jsonArmWriters : List (String, List (String, Wire)) -> List (String, TsExpr)
  jsonArmWriters [] = []
  jsonArmWriters (a :: as) = jsonArmWriter a :: jsonArmWriters as

||| A record's JSON decoder, under the input's byte budget:
||| `(j) => R.json.decode(max, (c) => c.record(j, [], (e, c) => ({ member: c.<tag>(c.member(e, "member", path), path) })))`.
export
jsonRecordDecoder : Bits64 -> List (String, Wire) -> TsExpr
jsonRecordDecoder maxBytes fs =
  EArrow [param "j"]
    (ECall (rt ["json", "decode"])
       [ bits64Expr maxBytes
       , EArrow [param "c"] (kitCall "record" [local "j", strings [], EArrow [paramFor fs "e", paramFor fs "c"] (EObject (jsonMembers FromBody [] fs))]) ])

||| A record's JSON encoder: `(o) => R.json.object([["member", ...], ...])`.
export
jsonRecordEncoder : List (String, Wire) -> TsExpr
jsonRecordEncoder fs = EArrow [paramFor fs "o"] (ECall (rt ["json", "object"]) [EArray (jsonFields fs (local "o"))])

||| The most bytes a verified Clerk token holds: the edge refuses a longer one before verifying it (docs/edge.md,
||| packages/edge clerk.ts), so a payload's claims are within it.
export
clerkTokenBytes : Bits64
clerkTokenBytes = 4096

||| A role's claims decoder: a verified Clerk payload (`JsonObject`) to the role's typed claims, each claim read at its
||| JSON path by its wire type's reader and refused with that path, under the token's byte bound.
export
claimsDecoder : List Claim -> TsExpr
claimsDecoder cs =
  EArrow [paramFor cs "p"]
    (ECall (rt ["json", "decode"]) [bits64Expr clerkTokenBytes, EArrow [paramFor cs "c"] (EObject (map claimMember cs))])
  where
    claimMember : Claim -> (String, TsExpr)
    claimMember (MkClaim m path w) = (m, jsonRead FromClaims w (kitCall "at" [local "p", strings path]) path)

||| The claims' canonical JSON for the prologue (`grizzle_r.claims`): members in ascending order of their UTF-8 bytes,
||| as docs/desc.md's canonical JSON (`R.json.canonical` writes them without whitespace).
export
claimsJson : List Claim -> TsExpr
claimsJson cs =
  EArrow [paramFor cs "k"] (ECall (rt ["json", "canonical"]) [EArray (map entry (sortBy (\a, b => compare (member a) (member b)) cs))])
  where
    entry : Claim -> TsExpr
    entry (MkClaim m _ w) = EArray [EString m, jsonWrite w (EProp (local "k") m)]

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
  ||| A write: each role's call of its own write function (the role's writer owns it), and its refusals.
  WriteCase : (calls : List1 (String, PreparedSpec WholeInput)) -> List RefusalSpec -> CaseSpec
  ||| A load: its COPYs, each role's call of its own apply function, and its refusals.
  LoadCase  : List1 CopySpec -> (calls : List1 (String, PreparedSpec WholeInput)) -> List RefusalSpec -> CaseSpec
  ||| A watch: its snapshot, the row members of its live key, its relation (`schema.table`), its key columns'
  ||| positions in a pgoutput tuple, and the statement that re-reads rows by changed key.
  WatchCase : PreparedSpec WholeInput -> (liveKey : List1 (String, ScalarWire)) -> (relation : String)
           -> (keyPositions : List1 Nat) -> (refresh : PreparedSpec RefreshInput) -> CaseSpec

||| One program of a generated module: its declaration and (erased) the digest of the IR it was lowered from (the
||| access proofs' index), its export name, its program name, the roles that may run it, its input and
||| output fields, where its result fields come from, its input's byte budget and its case.
public export
record ProgramSpec where
  constructor MkProgramSpec
  programPath : DeclPath
  0 programDigest : Digest
  exportName : String
  programName : String
  roles : List String
  input : List (String, Wire)
  output : List (String, Wire)
  source : RowSource
  maxInputBytes : Bits64
  shape : CaseSpec

||| A role of a login: its name, the PostgreSQL role its calls `SET ROLE` to, its claims.
public export
record RoleSpec where
  constructor MkRoleSpec
  roleName : String
  dbRole : String
  claims : List Claim

||| One plan the elected verifier checks: its statement's name, its PREPARE and EXPLAIN texts, and the plan it is
||| decided against (the chosen plan's nodes as EXPLAIN names them, data `R.kit.verdictOf` reads).
public export
record VerifySpec where
  constructor MkVerifySpec
  verifyStatement : String
  verifyPrepare : String
  verifyExplain : String
  expected : Json

||| A login: its export name, the login role's name, its data members but `name`, `verifier` and `roles`
||| (Emit.Contract's JSON, in the contract's member order; `name` is printed from `loginName`, so the value and its
||| type cannot disagree), the verifier's lock key, record statement and cases, and its roles.
public export
record LoginSpec where
  constructor MkLoginSpec
  loginExport : String
  loginName : String
  loginMembers : List (String, Json)
  verifierLockKey : String
  verifierRecord : Json
  verifyCases : List VerifySpec
  loginRoles : List RoleSpec

||| Whether a program writes: a write or a load (an endpoint's route is a read, a page or a write by type; see
||| Emit.Http's `RouteCase`).
export
caseWrites : CaseSpec -> Bool
caseWrites (WriteCase _ _)  = True
caseWrites (LoadCase _ _ _) = True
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
claimsTypeName : LoginSpec -> RoleSpec -> TsName
claimsTypeName l r = typeNameOf (loginExport l) ("_" ++ capitalized (roleName r) ++ "Claims")

named : TsName -> TsType
named n = TRef (Local n) []

||| A union of string literals, `never` when empty (a write no constraint can refuse has `K = never`).
export
literals : List String -> TsType
literals [] = TNever
literals (x :: xs) = TUnion (TLitString x ::: map TLitString xs)

||| The type of a program's export: `R.Read<I, O, R>`, `R.Page<I, Row, F, R>`, `R.Write<I, O, K, R>`,
||| `R.Load<I, O, K, R>`, `R.Watch<I, Row, R>`, with `I = <Prog>Input`, `Row = <Prog>Row`, a read's `O` its row or
||| a readonly array of rows by cardinality, a write's and a load's `O` the read-back row.
export
programType : ProgramSpec -> TsType
programType p =
  let i = named (inputTypeName p)
      row = named (rowTypeName p)
      rs = literals (roles p)
  in case shape p of
       ReadCase One _         => rtType "Read" [i, row, rs]
       ReadCase Many _        => rtType "Read" [i, TArray row, rs]
       PageCase (KeysetSpec _ _ _) => rtType "Page" [i, row, TLitString "Keyset", rs]
       PageCase (BidirectionalSpec _ _ _ _ _) => rtType "Page" [i, row, TLitString "Bidirectional", rs]
       PageCase (PositionedSpec _ _ _ _) => rtType "Page" [i, row, TLitString "Positioned", rs]
       WriteCase _ refusals   => rtType "Write" [i, row, literals (map constraintId refusals), rs]
       LoadCase _ _ refusals  => rtType "Load" [i, row, literals (map constraintId refusals), rs]
       WatchCase _ _ _ _ _    => rtType "Watch" [i, row, rs]

||| The type of a login's export: `R.Login<"name", { readonly role: R.Role<"role", <Login><Role>Claims>; ... }>`.
export
loginType : LoginSpec -> TsType
loginType l =
  rtType "Login" [TLitString (loginName l), TRecord (map roleField (loginRoles l))]
  where
    roleField : RoleSpec -> TsField
    roleField r = MkTsField (roleName r) (rtType "Role" [TLitString (roleName r), named (claimsTypeName l r)])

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
  s1 == s2 && n1 == n2 && samePattern p1 p2 && kitTag w1 == kitTag w2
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
  foldl (\acc, l => foldl roleRefinements acc (loginRoles l))
        (foldl (\acc, p => fieldRefinements (fieldRefinements acc (input p)) (output p)) (Distinct emptyMap) ps)
        ls
  where
    roleRefinements : Refinements -> RoleSpec -> Refinements
    roleRefinements acc r = foldl (\a, c => refinementsOf a (wire c)) acc (claims r)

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
