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
import Grizzle.PgAxiom
import Grizzle.Refusal
import Data.Vect
import Data.Fin
import Decidable.Equality
import Grizzle.Sql.Ast
import Grizzle.Name
import Grizzle.Emit.Contract
import Grizzle.Program
import public Grizzle.Sql.PlPgSql
import Grizzle.Json
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Names

||| Which of a program's types a name derives: its input's, its row's, or a load's scalars' and one document's.
public export
data ProgramPart = PartInput | PartRow | PartParams | PartDocument

||| A TypeScript declaration a module derives from declared names, a closed set: a program's input and row types (by
||| its export name), a role's claims type (by its login's export name and the role's name), a pattern refinement
||| type's guard (by its name).
public export
data DerivedName : Type where
  ProgramType  : (program : String) -> ProgramPart -> DerivedName
  RoleClaims   : (login, role : String) -> DerivedName
  DomainGuard  : (domain : String) -> DerivedName

||| A derived name's spelling: its declared names verbatim, each followed by `$`, then its kind's tag
||| (`titles$Input`, `web$author$Claims`, `ItemId$Guard`). Injective: a declared name holds no `$` (the checker's
||| naming rule), so the `$`s split a spelling back into its names and its tag, and the tags are distinct; no case is
||| folded; and no declared name, which holds no `$`, spells a derived one.
public export
derivedText : DerivedName -> String
derivedText (ProgramType p PartInput) = p ++ "$Input"
derivedText (ProgramType p PartRow) = p ++ "$Row"
derivedText (ProgramType p PartParams) = p ++ "$Params"
derivedText (ProgramType p PartDocument) = p ++ "$Document"
derivedText (RoleClaims l r) = l ++ "$" ++ r ++ "$Claims"
derivedText (DomainGuard d) = d ++ "$Guard"

export
derivedName : DerivedName -> TsName
derivedName d = tsIdent (derivedText d)

||| A codec's fixed parameters, a closed set, each spelled once: `a` a sum arm, `d` an error's DETAIL, `e` an element,
||| `f` a composite's fields, `i` an input, `j` a JSON body, `k` claims, `o` an output, `p` a payload, `q` an element's
||| path, `r` a row, `rows` every row, `t` a key's text, `v` a value, `l` a nested read's level, `levels` a snapshot's levels
||| by body, `n` a row's position in
||| it, `documents` a load's documents (`c`, the kit, is TsAst's `EKitArrow`'s alone).
public export
data CodecParam = PArm | PDetail | PElem | PFields | PInput | PJson | PClaims | POut | PPayload | PPath | PRow
                | PRows | PText | PValue | PLevel | PIndex | PLevels | PDocuments

||| A parameter's name, each a name by its literal's proof.
public export
param : CodecParam -> TsName
param PArm     = tsNameLit "a"
param PDetail  = tsNameLit "d"
param PElem    = tsNameLit "e"
param PFields  = tsNameLit "f"
param PInput   = tsNameLit "i"
param PJson    = tsNameLit "j"
param PClaims  = tsNameLit "k"
param POut     = tsNameLit "o"
param PPayload = tsNameLit "p"
param PPath    = tsNameLit "q"
param PRow     = tsNameLit "r"
param PRows    = tsNameLit "rows"
param PText    = tsNameLit "t"
param PValue   = tsNameLit "v"
param PLevel   = tsNameLit "l"
param PIndex   = tsNameLit "n"
param PLevels  = tsNameLit "levels"
param PDocuments = tsNameLit "documents"

||| A parameter its arrow never reads: `_x`, which `noUnusedParameters` admits.
export
unread : CodecParam -> TsName
unread PArm     = tsNameLit "_a"
unread PDetail  = tsNameLit "_d"
unread PElem    = tsNameLit "_e"
unread PFields  = tsNameLit "_f"
unread PInput   = tsNameLit "_i"
unread PJson    = tsNameLit "_j"
unread PClaims  = tsNameLit "_k"
unread POut     = tsNameLit "_o"
unread PPayload = tsNameLit "_p"
unread PPath    = tsNameLit "_q"
unread PRow     = tsNameLit "_r"
unread PRows    = tsNameLit "_rows"
unread PText    = tsNameLit "_t"
unread PValue   = tsNameLit "_v"
unread PLevel   = tsNameLit "_l"
unread PIndex   = tsNameLit "_n"
unread PLevels  = tsNameLit "_levels"
unread PDocuments = tsNameLit "_documents"

public export
local : CodecParam -> TsExpr
local p = EName (param p)

||| A generated export's value: `R.frozen(e)`, the runtime's deep freeze typed as the identity, so the value's object
||| literal keeps its contextual type (an arrow's parameters are typed by the export's declared type; `Object.freeze`
||| would type them `any` and widen literal members).
public export
frozen : TsExpr -> TsExpr
frozen e = ERun Frozen [e]

||| A path's keys as the array of texts a refusal carries (`["a", "b"]`).
public export
keyStrings : List PropKey -> TsExpr
keyStrings ks = EArray (map (EString . keyText) ks)

||| A sum cell's physical slots (Logical.SumCell): for each slot in composite column order, the single arm handle bound
||| to it (`"Circle"`) or the array of handles sharing that physical slot (`["edit-rejected", "retire-rejected"]`).
||| Single-arm slots emit plain strings so existing schemas keep byte-identical codecs and contract ids.
sumSlots : List (List PropKey) -> TsExpr
sumSlots slots = EArray (map oneSlot slots)
  where
    oneSlot : List PropKey -> TsExpr
    oneSlot [k] = EString (keyText k)
    oneSlot ks = keyStrings ks

public export
natExpr : Nat -> TsExpr
natExpr n = EInteger (natToInteger n)

public export
bits64Expr : Bits64 -> TsExpr
bits64Expr b = EInteger (cast b)

||| The expression an input path names under `root` (`i.a.b`).
public export
pathOf : TsExpr -> List PropKey -> TsExpr
pathOf = foldl EProp

-- ---------------------------------------------------------------------------------------------------------------
-- Types: one TypeScript type per wire type

||| A scalar's TypeScript type: exact integers `bigint`, numerics their canonical decimal text, digests `R.Sha256`,
||| transaction-time timestamps `bigint` epoch microseconds, dates `number` epoch days, bytes `Uint8Array`; network
||| addresses and money their PostgreSQL text.
public export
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
scalarType WInt4Range = TRecord [MkTsField (propKey "start") TNumber, MkTsField (propKey "end") TNumber]
scalarType WInt8Range = TRecord [MkTsField (propKey "start") TBigint, MkTsField (propKey "end") TBigint]
scalarType WDateRange = TRecord [MkTsField (propKey "start") TNumber, MkTsField (propKey "end") TNumber]
scalarType WTstzRange = TRecord [MkTsField (propKey "start") TBigint, MkTsField (propKey "end") TBigint]
scalarType WUuid      = TString
scalarType WInet      = TString
scalarType WCidr      = TString
scalarType WMoney     = TString
scalarType WSha256    = TRun TySha256 []

||| A domain's TypeScript type: its alias by name (Emit.Dts declares `export type <Name> = R.Pattern<"...">` for a
||| pattern domain, its base type otherwise), so tsc evaluates each pattern once, wherever the domain is used.
public export
domainType : DomainRef -> TsType
domainType d = TRef (tsIdent d.decl.name.userNameText) []

||| A union of string literals, `never` when empty (an uninhabited enumeration's handles).
public export
literals : List String -> TsType
literals [] = TNever
literals (x :: xs) = TUnion (TLitString x ::: map TLitString xs)

||| Whether a wire type is printed for a caller's input (a vector accepts `R.VectorInput`, either `Float32Array` or
||| `ReadonlyArray<number>`) or for a decoded row's output (`ReadonlyArray<number>`, what `R.wire.vector` answers).
public export
data WireDir = InputWire | OutputWire

mutual
  ||| The TypeScript type of a wire value in direction `dir`. Composites and sums print inline here; Emit.Dts names the
  ||| composites of a program's input and output (`<Prog>Input`, `<Prog>Row` and their members) and refers to them by name.
  public export
  wireTypeOf : WireDir -> Wire -> TsType
  wireTypeOf _ (Scalar s)         = scalarType s
  wireTypeOf _ (Text _)           = TString
  wireTypeOf _ (Bytea _ _)        = TBytes
  wireTypeOf InputWire  (Vector _ _ _) = TRun TyVectorInput []
  wireTypeOf OutputWire (Vector _ _ _) = TArray TNumber
  wireTypeOf _ (Domain d _)       = domainType d
  wireTypeOf dir (Record fs)      = TRecord (fieldTypesOf dir fs)
  wireTypeOf dir (Array w)        = TArray (wireTypeOf dir w)
  wireTypeOf dir (Sum _ _ (a ::: as)) = TUnion (armTypeOf dir a ::: armTypesOf dir as)
  wireTypeOf _ (EnumCodes _ hs)   = literals (map (keyText . snd) hs)
  wireTypeOf _ (EnumSet _ hs)     = TArray (literals (map (keyText . snd) hs))

  public export
  fieldTypesOf : WireDir -> List (PropKey, Wire) -> List TsField
  fieldTypesOf _ [] = []
  fieldTypesOf dir ((k, w) :: fs) = MkTsField k (wireTypeOf dir w) :: fieldTypesOf dir fs

  armTypeOf : WireDir -> (PropKey, List (PropKey, Wire)) -> TsType
  armTypeOf dir (tag, fs) = TRecord (MkTsField "tag" (TLitString (keyText tag)) :: fieldTypesOf dir fs)

  armTypesOf : WireDir -> List (PropKey, List (PropKey, Wire)) -> List TsType
  armTypesOf _ [] = []
  armTypesOf dir (a :: as) = armTypeOf dir a :: armTypesOf dir as

||| The TypeScript type of a wire value on an input (and for a refinement alias).
public export
wireType : Wire -> TsType
wireType = wireTypeOf InputWire

||| The TypeScript type of a wire value decoded on an output row.
public export
outputWireType : Wire -> TsType
outputWireType = wireTypeOf OutputWire

export
fieldTypes : List (PropKey, Wire) -> List TsField
fieldTypes = fieldTypesOf InputWire

export
outputFieldTypes : List (PropKey, Wire) -> List TsField
outputFieldTypes = fieldTypesOf OutputWire

||| A scalar wire: a scalar, a text, bytes, a vector, or a refinement type over one. What a key member and a COPY column are by
||| type, so a composite, array or sum key or column cannot be stated.
public export
data ScalarWire : Type where
  ScalarOf  : WireScalar -> ScalarWire
  TextOf    : TextFacts -> ScalarWire
  ByteaOf   : (maxBytes : Bits64) -> ByteContent -> ScalarWire
  VectorOf  : (dimensions : Bits32) -> (0 ok : validDims dimensions = True) -> VectorNorm -> ScalarWire
  DomainOf  : DomainRef -> ScalarWire -> ScalarWire

||| A scalar wire as the wire it is.
export
scalarWire : ScalarWire -> Wire
scalarWire (ScalarOf s)      = Scalar s
scalarWire (TextOf f)        = Text f
scalarWire (ByteaOf b c)     = Bytea b c
scalarWire (VectorOf d ok n) = Vector d ok n
scalarWire (DomainOf d w)    = Domain d (scalarWire w)

||| A wire read as a scalar wire, or the kind it is instead (the adapter's one check, naming what it met).
public export
data ScalarRead : Type where
  IsScalar  : ScalarWire -> ScalarRead
  NotScalar : (kind : NonScalarWire) -> ScalarRead

export
readScalar : Wire -> ScalarRead
readScalar (Scalar s)      = IsScalar (ScalarOf s)
readScalar (Text f)        = IsScalar (TextOf f)
readScalar (Bytea b c)     = IsScalar (ByteaOf b c)
readScalar (Vector d ok n) = IsScalar (VectorOf d ok n)
readScalar (Domain d w)    = case readScalar w of
  IsScalar sw => IsScalar (DomainOf d sw)
  NotScalar k => NotScalar k
readScalar (Record _) = NotScalar WireComposite
readScalar (Array _)    = NotScalar WireArray
readScalar (Sum _ _ _)  = NotScalar WireSum
readScalar (EnumCodes _ _) = NotScalar WireEnumeration
readScalar (EnumSet _ _) = NotScalar WireSet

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
fixedOf WInt4Range = TagInt4Range
fixedOf WInt8Range = TagInt8Range
fixedOf WDateRange = TagDateRange
fixedOf WTstzRange = TagTimestampRange
fixedOf WUuid      = TagUuid
fixedOf WInet      = TagInet
fixedOf WCidr      = TagCidr
fixedOf WMoney     = TagMoney
fixedOf WSha256    = TagSha256

||| A scalar wire's tag in every kit.
public export
readTagOf : ScalarWire -> ReadTag
readTagOf (ScalarOf s)     = Fixed (fixedOf s)
readTagOf (TextOf _)       = ReadText
readTagOf (ByteaOf _ _)    = ReadBytea
readTagOf (VectorOf _ _ _) = ReadVector
readTagOf (DomainOf _ w)   = readTagOf w

||| An enumerated type's live handles by their codes' texts (`R.kit.handleOf`'s names): `{ "0": "a", "2": "c" }`.
export
handleNames : List (Nat, PropKey) -> TsExpr
handleNames hs = EObject (map (\(c, h) => (propKey (show c), EString (keyText h))) hs)

||| An enumerated type's live codes by their handles (`c.handle`'s codes): `{ a: 0, c: 2 }`.
export
handleCodes : List (Nat, PropKey) -> TsExpr
handleCodes hs = EObject (map (\(c, h) => (h, natExpr c)) hs)

-- ---------------------------------------------------------------------------------------------------------------
-- Decoders: a row's text cells to fixed-shape object literals

cellOf : TsExpr -> Nat -> TsExpr
cellOf row i = ERun KitAt [row, natExpr i]

||| A parameter that may go unread: an arrow over fields that may be none (a sum arm with no field, an empty heading) names its
||| parameter `_x` when it reads nothing, which `noUnusedParameters` admits.
public export
paramFor : List a -> CodecParam -> TsName
paramFor [] p = unread p
paramFor _  p = param p

||| An arrow handed a kit over fields that may be none reads its kit only when there is a field.
public export
kitUseFor : List a -> KitUse
kitUseFor [] = IgnoresKit
kitUseFor _  = UsesKit

||| A pattern refinement type's guard, declared once per module (Emit.Js `DLocal`): `<Name>$Guard`.
export
guardName : DomainRef -> TsName
guardName d = derivedName (DomainGuard d.decl.name.userNameText)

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
  readCell (Vector _ _ _)   cell = ERun (WireRead ReadVector) [cell]
  readCell (Record fs)    cell =
    ERun KitComposite [cell, EArrow [paramFor fs PFields] (EObject (readFields fs (local PFields)))]
  readCell (Array w)        cell =
    EMap (ERun WireArray [cell]) (EArrow [param PElem] (readCell w (local PElem)))
  readCell (Sum hs sls (a ::: as)) cell = ERun KitSum [cell, handleNames (forget hs), sumSlots sls, EObject (armReader a :: armReaders as)]
  readCell (EnumCodes _ hs)    cell = ERun KitHandleOf [cell, handleNames hs]
  readCell (EnumSet _ hs)      cell = ERun KitHandleSetOf [cell, handleNames hs]

  ||| The members of `fields`, member n read from cell n of `row` (an expression of `Cells`).
  export
  readFields : List (PropKey, Wire) -> TsExpr -> List (PropKey, TsExpr)
  readFields fs row = go 0 fs
    where
      go : Nat -> List (PropKey, Wire) -> List (PropKey, TsExpr)
      go _ [] = []
      go i ((k, w) :: rest) = (k, readCell w (cellOf row i)) :: go (S i) rest

  ||| An arm's reader: the arm's fields, the sum's fields after its tag.
  armReader : (PropKey, List (PropKey, Wire)) -> (PropKey, TsExpr)
  armReader (tag, fs) = (tag, EArrow [paramFor fs PArm] (EObject (("tag", EString (keyText tag)) :: readFields fs (local PArm))))

  armReaders : List (PropKey, List (PropKey, Wire)) -> List (PropKey, TsExpr)
  armReaders [] = []
  armReaders (a :: as) = armReader a :: armReaders as

armCellOf : TsExpr -> Nat -> TsExpr
armCellOf row i = ERun KitArmCell [row, natExpr i]

||| The fields of a committed outcome arm, member n read as the single element of array cell `start + n` of `row`
||| (`R.kit.armCell(row, col)`): the winning arm's columns hold 1-element arrays, every other arm's hold `{}`.
export
readArmFieldsFrom : Nat -> List (PropKey, Wire) -> TsExpr -> List (PropKey, TsExpr)
readArmFieldsFrom _ [] _ = []
readArmFieldsFrom i ((k, w) :: rest) row = (k, readCell w (armCellOf row i)) :: readArmFieldsFrom (S i) rest row

||| Where a result row's fields come from: one column per field, or one composite column holding them all (a write's
||| read-back, a load's apply result).
public export
data RowSource : Type where
  Columns   : RowSource
  OneRecord : RowSource

||| One row's decoder: `(r) => ({ ... })`, what `Page.decode` is.
export
rowDecoder : RowSource -> List (PropKey, Wire) -> TsExpr
rowDecoder Columns   fs = EArrow [paramFor fs PRow] (EObject (readFields fs (local PRow)))
rowDecoder OneRecord fs =
  EArrow [param PRow]
    (ERun KitComposite [cellOf (local PRow) 0, EArrow [paramFor fs PFields] (EObject (readFields fs (local PFields)))])

||| A read's decoder over every row: `R.kit.one(rows, f)` (exactly one row, else a defect) or `rows.map(f)` (the
||| rows in result-key order, which the statement's ORDER BY fixed).
export
rowsDecoder : Cardinality -> RowSource -> List (PropKey, Wire) -> TsExpr
rowsDecoder One  src fs = EArrow [param PRows] (ERun KitOne [local PRows, rowDecoder src fs])
rowsDecoder Many src fs = EArrow [param PRows] (EMap (local PRows) (rowDecoder src fs))
rowsDecoder AtLeastOne src fs = EArrow [param PRows] (ERun KitNonEmpty [local PRows, rowDecoder src fs])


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
  Static : List PropKey -> MemberPath
  Under  : TsName -> List PropKey -> MemberPath

public export
pathExpr : MemberPath -> TsExpr
pathExpr (Static p)  = keyStrings p
pathExpr (Under q p) = case p of
  [] => EName q
  _  => EConcat (EName q) (keyStrings p)

child : MemberPath -> PropKey -> MemberPath
child (Static p)  k = Static (p ++ [k])
child (Under q p) k = Under q (p ++ [k])

||| A scalar's check on any kit: a text by its byte bound and, unless the compiler proved it NFC-closed, NFC
||| (`c.text`; `c.textNfc` checks the bound alone), bytes by their bound and content, a vector by its dimensions and
||| `NonZeroVectors` norm, or a fixed scalar by its tag.
public export
data ScalarCall : Kit -> Type where
  Bounded     : Method k 3 -> Bits64 -> ScalarCall k
  BytesCall   : Bits64 -> ByteContent -> ScalarCall k
  ||| A numeric of a declared typmod: `c.numeric(value, precision, scale, path)`.
  NumericCall : (precision : Bits32) -> (scale : Int32) -> ScalarCall k
  ||| A pgvector `vector(dimensions)`: `c.vector(value, dims, path)` or `c.vectorNonZero(value, dims, path)`.
  VectorCall  : Method k 3 -> (dimensions : Bits32) -> ScalarCall k
  FixedCall   : FixedTag -> ScalarCall k

public export
scalarCall : ScalarWire -> ScalarCall k
scalarCall (TextOf (MkTextFacts bytes CheckNfc _))  = Bounded MText bytes
scalarCall (TextOf (MkTextFacts bytes ProvedNfc _)) = Bounded MTextNfc bytes
scalarCall (ByteaOf bytes content) = BytesCall bytes content
scalarCall (VectorOf dims _ AnyVector)     = VectorCall MVector dims
scalarCall (VectorOf dims _ NonZeroVector) = VectorCall MVectorNonZero dims
scalarCall (ScalarOf (WNumeric (NumericFixed p sc _))) = NumericCall p sc
scalarCall (ScalarOf s)    = FixedCall (fixedOf s)
scalarCall (DomainOf _ w)  = scalarCall w

public export
byteCall : Method k 4 -> Bits64 -> ByteContent -> TsExpr -> MemberPath -> TsExpr
byteCall method bytes content v p = EKit method [v, bits64Expr bytes, kind content, pathExpr p]
  where
    kind : ByteContent -> TsExpr
    kind ContentUtf8 = EString "utf8"
    kind ContentOpaque = EString "opaque"

||| A scalar's check and value on an encoder's or a JSON reader's kit, which check every fixed scalar
||| (`c.<tag>(value, path)`). Every byte counts toward the input's budget, which `R.kit.encode` and `R.json.decode` hold.
public export
writeScalar : (k : Kit) -> (0 _ : NotCopy k) -> ScalarWire -> TsExpr -> MemberPath -> TsExpr
writeScalar k nc w v p = case scalarCall {k} w of
  Bounded m bytes   => EKit m [v, bits64Expr bytes, pathExpr p]
  BytesCall b c     => byteCall (MBytea {k}) b c v p
  NumericCall pr sc => EKit {k} MNumeric [v, EInteger (cast pr), EInteger (cast sc), pathExpr p]
  VectorCall m dims => EKit m [v, EInteger (cast dims), pathExpr p]
  FixedCall t       => EKit (MScalar t (EveryScalar nc)) [v, pathExpr p]

||| A COPY column's check and binary form (`c.<tag>(value, path)` on CopyCheck), under the budget `R.kit.copy` holds; a
||| fixed scalar the runtime writes in no binary form (money) is refused naming its type and column, never an internal
||| error.
public export
copyScalar : ScalarWire -> TsExpr -> MemberPath -> Outcome TsExpr
copyScalar w v p = case scalarCall {k = CopyKit} w of
  Bounded m bytes   => Done (EKit m [v, bits64Expr bytes, pathExpr p])
  BytesCall b c     => Done (byteCall (MBytea {k = CopyKit}) b c v p)
  NumericCall pr sc => Done (EKit {k = CopyKit} MNumeric [v, EInteger (cast pr), EInteger (cast sc), pathExpr p])
  VectorCall m dims => Done (EKit m [v, EInteger (cast dims), pathExpr p])
  FixedCall t       => case binaryWriter t of
    Writes b     => Done (EKit (MScalar t (Binary b)) [v, pathExpr p])
    NoBinary     => Refused (neSingleton (MkRefusal (InDescription []) (NotImplemented (CopiedWithoutBinaryForm (fixedSpelling t) (memberColumn p)))))
  where
    propNames : List PropKey -> List Name
    propNames [] = []
    propNames (k :: ks) = case mkName (keyText k) of
      IsName n => n :: propNames ks
      EmptyName => propNames ks
    memberColumn : MemberPath -> List Name
    memberColumn (Static ks) = propNames ks
    memberColumn (Under _ ks) = propNames ks
    -- The spelling of the type a fixed tag writes, for the refusal naming it.
    fixedSpelling : FixedTag -> TypeSpelling
    fixedSpelling TagBool = SpellBool
    fixedSpelling TagInt2 = SpellInt2
    fixedSpelling TagInt4 = SpellInt4
    fixedSpelling TagInt8 = SpellInt8
    fixedSpelling TagNatural = SpellNatural
    fixedSpelling TagFloat4 = SpellFloat4
    fixedSpelling TagFloat8 = SpellFloat8
    fixedSpelling TagNumeric = SpellNumeric NumericAny
    fixedSpelling TagNumericIntegral = SpellNumeric NumericIntegral
    fixedSpelling TagTimestamp = SpellTimestamp
    fixedSpelling TagDate = SpellDate
    fixedSpelling TagInt4Range = SpellRange (RangeSpellBuiltin RangeInt4)
    fixedSpelling TagInt8Range = SpellRange (RangeSpellBuiltin RangeInt8)
    fixedSpelling TagDateRange = SpellRange (RangeSpellBuiltin RangeDate)
    fixedSpelling TagTimestampRange = SpellRange (RangeSpellBuiltin RangeTimestamp)
    fixedSpelling TagUuid = SpellUuid
    fixedSpelling TagInet = SpellInet
    fixedSpelling TagCidr = SpellCidr
    fixedSpelling TagMoney = SpellMoney
    fixedSpelling TagSha256 = SpellSha256

||| Where a COPY value goes: a stage table's own column (a vector in pgvector's binary `vector_recv` form), or an
||| element of a staged sum arm's array column (a vector as UTF-8 `[x1,x2,...]` text inside a `text[]` array, because
||| pgvector's extension OID is not fixed across databases).
public export
data CopySite : Type where
  AsColumn   : CopySite
  InArmArray : CopySite

||| A COPY scalar's check and binary form at `site`: stage columns write vectors in pgvector binary `vector_recv`
||| form (`copyScalar`), while sum arm array elements write vectors as UTF-8 `[x1,x2,...]` text for the staged `text[]`
||| column (`c.vectorText` / `c.vectorNonZeroText`).
public export
copyScalarAt : CopySite -> ScalarWire -> TsExpr -> MemberPath -> Outcome TsExpr
copyScalarAt InArmArray (DomainOf _ w) v p = copyScalarAt InArmArray w v p
copyScalarAt InArmArray (VectorOf dims _ AnyVector) v p = Done (EKit MVectorText [v, EInteger (cast dims), pathExpr p])
copyScalarAt InArmArray (VectorOf dims _ NonZeroVector) v p = Done (EKit MVectorNonZeroText [v, EInteger (cast dims), pathExpr p])
copyScalarAt _ w v p = copyScalar w v p

mutual
  ||| One member's check and parameter text on an encoder's kit: a scalar's (`writeScalar`), but bytes and a digest
  ||| inside a literal are their `\\x` text (`c.byteaText`, `c.sha256Text`). A composite is the literal of its fields'
  ||| texts, an array of its elements' (`c.array` hands each element its path), a sum of its tag and its arm's fields
  ||| (`c.sumOf` dispatches on the value's tag). Every refusal carries the member's path.
  public export
  writeParam : ValueSite -> Wire -> TsExpr -> MemberPath -> TsExpr
  writeParam InLiteral (Bytea b c)      v p = byteCall MByteaText b c v p
  writeParam InLiteral (Scalar WSha256) v p = EKit MSha256Text [v, pathExpr p]
  writeParam _ (Text f)          v p = writeScalar EncodeKit EncodeNotCopy (TextOf f) v p
  writeParam AsParam (Bytea b c) v p = writeScalar EncodeKit EncodeNotCopy (ByteaOf b c) v p
  writeParam _ (Vector d ok n)   v p = writeScalar EncodeKit EncodeNotCopy (VectorOf d ok n) v p
  writeParam _ (Scalar s)        v p = writeScalar EncodeKit EncodeNotCopy (ScalarOf s) v p
  writeParam pl (Domain _ w)    v p = writeParam pl w v p
  writeParam _ (Record fs)    v p = EKit MRecord [EArray (writeFields p fs v)]
  writeParam _ (Array w)        v p =
    EKit MArray
      [v, pathExpr p, EKitArrow [param PValue] UsesKit [param PPath] (writeParam InLiteral w (local PValue) (Under (param PPath) []))]
  writeParam _ (Sum hs sls (a ::: as)) v p = EKit MSumOf [v, handleCodes (forget hs), sumSlots sls, EObject (armWriter p a :: armWriters p as)]
  writeParam _ (EnumCodes _ hs)    v p = EKit {k = EncodeKit} MHandle [v, handleCodes hs, pathExpr p]
  writeParam _ (EnumSet _ hs)      v p = EKit {k = EncodeKit} MHandleSet [v, handleCodes hs, pathExpr p]

  ||| A composite's fields, each in a literal, its path the composite's and the field's name.
  public export
  writeFields : MemberPath -> List (PropKey, Wire) -> TsExpr -> List TsExpr
  writeFields _ [] _ = []
  writeFields p ((k, w) :: fs) v = writeParam InLiteral w (EProp v k) (child p k) :: writeFields p fs v

  armWriter : MemberPath -> (PropKey, List (PropKey, Wire)) -> (PropKey, TsExpr)
  armWriter p (tag, fs) = (tag, EKitArrow [paramFor fs PArm] (kitUseFor fs) [] (EArray (writeFields p fs (local PArm))))

  armWriters : MemberPath -> List (PropKey, List (PropKey, Wire)) -> List (PropKey, TsExpr)
  armWriters _ [] = []
  armWriters p (a :: as) = armWriter p a :: armWriters p as

||| Where a prepared statement's input members live: the call's input itself, a page call's `input` member, or a nested
||| read's child statement's `input` member (beside its `parents`, its parent level's rows).
public export
data InputRoot : Type where
  WholeInput   : InputRoot
  PageInput    : InputRoot
  ChildInput   : InputRoot

rootExpr : InputRoot -> TsExpr
rootExpr WholeInput   = local PInput
rootExpr PageInput    = EProp (local PInput) "input"
rootExpr ChildInput   = EProp (local PInput) "input"

||| One member of a program's input: a field of its wire, or a relation input (its fields, in its heading's order), which a
||| statement binds as one array a field (`c.columns`, the statement unnesting them together) and a load streams by COPY.
||| A program states each member once; every statement parameter that reads one names it by its position
||| (`FromInput`), so no parameter can restate a member's path or wire differently.
public export
data InputMember = FieldInput PropKey Wire | RowsInput PropKey (List (PropKey, Wire))

export
memberName : InputMember -> PropKey
memberName (FieldInput n _) = n
memberName (RowsInput n _) = n

||| A member's wire as the input's type states it: a relation input is an array of its rows.
export
memberWire : InputMember -> Wire
memberWire (FieldInput _ w) = w
memberWire (RowsInput _ fs) = Array (Record fs)

||| How many `$n` a member binds: one, a field or a relation input (one array of its row type, ROW-ABI).
export
memberWidth : InputMember -> Nat
memberWidth (FieldInput _ _) = 1
memberWidth (RowsInput _ _) = 1

||| Each member's width, by position.
export
widthsOf : (ms : List InputMember) -> Vect (length ms) Nat
widthsOf [] = []
widthsOf (m :: ms) = memberWidth m :: widthsOf ms

||| An input's members as `(name, wire)`, in order (the `<Prog>Input` type's fields).
export
inputFields : List InputMember -> List (PropKey, Wire)
inputFields = map (\m => (memberName m, memberWire m))

||| One `$n`, indexed by the program's input length `k` and by where the statement's input lives, so a page's own
||| parameter cannot be stated in another statement: input member `i` (by position, the member itself the one source of
||| its path and wire); a page's size + 1, part k of its cursor or its start position.
public export
data RootParam : Nat -> InputRoot -> Type where
  FromInput    : Fin k -> RootParam k root
  LimitPlusOne : RootParam k PageInput
  CursorPart   : (index : Nat) -> (totalParts : Nat) -> ScalarWire -> RootParam k PageInput
  PositionFrom : Int64 -> RootParam k PageInput
  ||| A child statement's parent columns: one array a column, each the column (by its position in the parent's rows)
  ||| over every parent row, in order.
  FromParents  : List1 Nat -> RootParam k ChildInput

||| How many `$n` a parameter binds: an input member its width, a page's own parameter one.
export
paramWidth : Vect k Nat -> RootParam k root -> Nat
paramWidth ws (FromInput i) = index i ws
paramWidth _ LimitPlusOne = 1
paramWidth _ (CursorPart _ _ _) = 1
paramWidth _ (PositionFrom _) = 1
paramWidth _ (FromParents cs) = length (forget cs)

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

||| An input's field members in order, each its statement's next `$n`, its relation inputs bound by none: a load's
||| apply call's parameters, its scalars, which its call binds once beside the documents it stages.
export
fieldMembers : (ms : List InputMember) -> List (RootParam (length ms) root)
fieldMembers ms = map FromInput (fieldsOf ms)
  where
    fieldsOf : (xs : List InputMember) -> List (Fin (length xs))
    fieldsOf [] = []
    fieldsOf (FieldInput _ _ :: xs) = FZ :: map FS (fieldsOf xs)
    fieldsOf (RowsInput _ _ :: xs) = map FS (fieldsOf xs)

wireOfScalar : ScalarWire -> Wire
wireOfScalar (ScalarOf s)      = Scalar s
wireOfScalar (TextOf f)        = Text f
wireOfScalar (ByteaOf b c)     = Bytea b c
wireOfScalar (VectorOf d ok n) = Vector d ok n
wireOfScalar (DomainOf _ w)    = wireOfScalar w

||| A parameter's writers (`c.rows`, a relation input's one array of its row type; `c.limit`,
||| `c.after`, `c.position`): the server resolves each one's type from the statement's or function's signature.
export
paramExpr : {root : InputRoot} -> (ms : List InputMember) -> RootParam (length ms) root -> ParamItem
paramExpr ms (FromInput i) = case index' ms i of
  FieldInput n w => OneParam (writeParam AsParam w (pathOf (rootExpr root) [n]) (Static [n]))
  RowsInput n fs =>
    OneParam (EKit MRows
      [ pathOf (rootExpr root) [n], keyStrings [n]
      , EKitArrow [paramFor fs PElem] (kitUseFor fs) [paramFor fs PPath] (EArray (writeFields (Under (param PPath) []) fs (local PElem))) ])
paramExpr _ LimitPlusOne             = OneParam (EKit MLimit [EProp (local PInput) "size"])
paramExpr _ (CursorPart k totalParts w) =
  OneParam (EKit MAfter
    [ EProp (local PInput) "from"
    , natExpr k
    , natExpr totalParts
    , EKitArrow [param PText] UsesKit [param PPath]
        (writeParam InLiteral (wireOfScalar w) (ERun (WireRead (readTagOf w)) [local PText]) (Under (param PPath) [])) ])
paramExpr _ (PositionFrom f)         = OneParam (EKit MPosition [EProp (local PInput) "from", EBigint (cast f)])
paramExpr _ (FromParents cs)         = SpreadParams (EKit MParents [EProp (local PInput) "parents", EArray (map natExpr (forget cs))])

||| A prepared statement's encoder: `(i) => R.kit.encode(max, (c) => [$1, $2, ...])`, refusing with the member's
||| path, the input's byte budget held across every writer. A statement with no parameters takes `R.kit.noParams`
||| (an encoder that reads nothing names no parameter, which `noUnusedParameters` refuses).
export
preparedEncoder : {root : InputRoot} -> Bits64 -> (ms : List InputMember) -> List (RootParam (length ms) root) -> TsExpr
preparedEncoder _        _  [] = ERunValue NoParams
preparedEncoder maxBytes ms ps =
  EArrow [param PInput] (ERun KitEncode [bits64Expr maxBytes, EKitArrow [] UsesKit [] (EParams (map (paramExpr ms) ps))])

||| What a staged array of a sum's arm field holds per element: a scalar's binary form, an enumeration's code, a set's
||| array literal text, or a nested sum's tag code.
public export
data ElementWire : Type where
  ElementScalar    : ScalarWire -> ElementWire
  ElementHandle    : (handles : List (Nat, PropKey)) -> ElementWire
  ElementHandleSet : (handles : List (Nat, PropKey)) -> ElementWire
  ElementSumTag    : (tags : List1 (Nat, PropKey)) -> ElementWire

||| One column a load's COPY writes for each row of its relation input, past the stage's own `__o`, `__document` and
||| `__settled` (Lower.LoadStage lays them out; packages/run's `kit.copy` writes those three): a scalar field its own
||| column; an enumeration's field its code (int2); a set field its canonical ascending int2[]; a sum field its tag's
||| code (int2), then one array per leaf field of each arm with fields (recursively flattening nested sums through
||| `steps` into `int2[]` tags and 1-D leaf arrays), in the wire's order, holding the field where every enclosing arm
||| along `steps` is active and nothing otherwise, its elements of the built-in type `oid` (the stage column's element
||| type, so COPY reads exactly that array type).
public export
data CopyCell : Type where
  CopyScalar    : (field : PropKey) -> ScalarWire -> CopyCell
  CopyHandle    : (field : PropKey) -> (handles : List (Nat, PropKey)) -> CopyCell
  CopyHandleSet : (field : PropKey) -> (handles : List (Nat, PropKey)) -> CopyCell
  CopySumTag    : (field : PropKey) -> (tags : List1 (Nat, PropKey)) -> CopyCell
  CopySumField  : (steps : List1 (PropKey, PropKey)) -> (armField : PropKey) -> ElementWire -> (oid : Bits32) -> CopyCell

||| A built-in type's OID, fixed by PostgreSQL's catalog (pg_type.dat): what a binary array names its elements by.
export
builtinOid : BuiltinType -> Bits32
builtinOid TBool = 16
builtinOid TInt2 = 21
builtinOid TInt4 = 23
builtinOid TInt8 = 20
builtinOid TFloat4 = 700
builtinOid TFloat8 = 701
builtinOid TNumeric = 1700
builtinOid TMoney = 790
builtinOid TText = 25
builtinOid TBytea = 17
builtinOid TUuid = 2950
builtinOid TDate = 1082
builtinOid TTime = 1083
builtinOid TTimestamp = 1114
builtinOid TTimestamptz = 1184
builtinOid TInterval = 1186
builtinOid TJson = 114
builtinOid TJsonb = 3802
builtinOid TXml = 142
builtinOid TTsvector = 3614
builtinOid TTsquery = 3615
builtinOid TInet = 869
builtinOid TCidr = 650
builtinOid TOid = 26
builtinOid TXid8 = 5069
builtinOid TTid = 27
builtinOid TPgSnapshot = 5038
builtinOid TPgLsn = 3220
builtinOid TInt4Range = 3904
builtinOid TInt8Range = 3926
builtinOid TNumRange = 3906
builtinOid TDateRange = 3912
builtinOid TTsRange = 3908
builtinOid TTstzRange = 3910
builtinOid TInt4Multirange = 4451
builtinOid TInt8Multirange = 4536
builtinOid TNumMultirange = 4532
builtinOid TDateMultirange = 4535
builtinOid TTsMultirange = 4533
builtinOid TTstzMultirange = 4534
builtinOid TRegconfig = 3734

||| A load's COPY encoder of one stage: `(documents) => R.kit.copy(documents, (i) => i.<member>, ["<member>"], max,
||| (e, c, q) => [cells])`, the PGCOPY binary stream of every document's rows of the relation input `member`, one tuple a
||| row, its cells in the stage's column order (`kit.copy` numbers `__o` and `__document` and writes `__settled` false),
||| each document under its own byte budget, each refusal at its document's, row's and field's path.
export
copyEncoder : Bits64 -> PropKey -> List1 CopyCell -> Outcome TsExpr
copyEncoder maxBytes member cs =
  mapOutcome
    (\cells => EArrow [param PDocuments]
       (ERun KitCopy
          [ local PDocuments, EArrow [param PInput] (EProp (local PInput) member), keyStrings [member], bits64Expr maxBytes
          , EKitArrow [param PElem] UsesKit [param PPath] (EArray cells) ]))
    (gatherAll cell (forget cs))
  where
    at : List PropKey -> MemberPath
    at ks = Under (param PPath) ks
    element : ElementWire -> TsExpr -> List PropKey -> Outcome TsExpr
    element (ElementScalar w) v ks = copyScalarAt InArmArray w v (at ks)
    element (ElementHandle hs) v ks = Done (EKit {k = CopyKit} MHandle [v, handleCodes hs, pathExpr (at ks)])
    element (ElementHandleSet hs) v ks = Done (EKit {k = CopyKit} MHandleSetText [v, handleCodes hs, pathExpr (at ks)])
    element (ElementSumTag hs) v ks = Done (EKit {k = CopyKit} MHandle [EProp v "tag", handleCodes (forget hs), pathExpr (at (ks ++ ["tag"]))])
    nestSteps : TsExpr -> List PropKey -> (PropKey, PropKey) -> List (PropKey, PropKey) -> PropKey -> ElementWire -> Bits32 -> Outcome TsExpr
    nestSteps recv pathPrefix (k, arm) [] f el oid =
      mapOutcome
        (\e => EKit MArmField [EProp recv k, EString (keyText arm), EInteger (cast oid), EKitArrow [param PArm] UsesKit [] e])
        (element el (EProp (local PArm) f) (pathPrefix ++ [k, f]))
    nestSteps recv pathPrefix (k, arm) (next :: rest) f el oid =
      mapOutcome
        (\inner => EKit MArmIn [EProp recv k, EString (keyText arm), EInteger (cast oid), EKitArrow [param PArm] UsesKit [] inner])
        (nestSteps (local PArm) (pathPrefix ++ [k]) next rest f el oid)
    cell : CopyCell -> Outcome TsExpr
    cell (CopyScalar k w) = copyScalar w (EProp (local PElem) k) (at [k])
    cell (CopyHandle k hs) = Done (EKit {k = CopyKit} MHandle [EProp (local PElem) k, handleCodes hs, pathExpr (at [k])])
    cell (CopyHandleSet k hs) = Done (EKit {k = CopyKit} MHandleSet [EProp (local PElem) k, handleCodes hs, pathExpr (at [k])])
    cell (CopySumTag k hs) = Done (EKit {k = CopyKit} MHandle [EProp (EProp (local PElem) k) "tag", handleCodes (forget hs), pathExpr (at [k, "tag"])])
    cell (CopySumField (step0 ::: stepsRest) f el oid) = nestSteps (local PElem) [] step0 stepsRest f el oid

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
keyEncoder : List1 (PropKey, ScalarWire) -> TsExpr
keyEncoder key = EArrow [param PRow] (ERun KitCursor [EArray (map (\(k, w) => keyPart w (EProp (local PRow) k)) (forget key))])

||| Violating keys from DETAIL, each typed by its key's columns: `(d) => R.kit.detailKeys(d).map((t) => R.kit.composite(t, …))`,
||| the keys a refusal raised in its error's DETAIL (one array literal of their composite texts), each read as a composite
||| of its columns by their wires.
export
violatingDetail : List1 (PropKey, Wire) -> TsExpr
violatingDetail ks =
  EArrow [param PDetail]
    (EMap (ERun KitDetailKeys [local PDetail]) (EArrow [param PText] (readCell (Record (forget ks)) (local PText))))

||| Violating keys from a read: one key per row, its key columns' cells read by their wires.
export
violatingRow : List1 (PropKey, Wire) -> TsExpr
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
sourceMember : ClaimSource -> PropKey
sourceMember FromToken    = "token"
sourceMember FromAttested = "attested"

||| A claim's wire: a scalar wire (a scalar, a text, bytes or a refinement type over one), or an enumeration's, its
||| live handles with their codes: the token carries a handle, the claims' JSON its code (a JSON number), which the
||| claim's accessor casts to the claim's domain over the enumerated type, so the domain's CHECK holds it live.
public export
data ClaimWire : Type where
  ClaimScalar : ScalarWire -> ClaimWire
  ClaimHandle : List (Nat, PropKey) -> ClaimWire

||| A claim's wire as the wire it is: its TypeScript type and refinements are that wire's.
export
claimWireType : ClaimWire -> TsType
claimWireType (ClaimScalar w) = wireType (scalarWire w)
claimWireType (ClaimHandle hs) = literals (map (keyText . snd) hs)

||| A claim, by its member name in the claims record (a role's `TotalMap`, so each name once): its source, its JSON
||| path under that source's member, and its wire, so the claims' canonical JSON is flat by type. The path names at least the attribute, so a claim never reads its source's
||| whole member.
public export
record Claim where
  constructor MkClaim
  source : ClaimSource
  jsonPath : List1 PropKey
  wire : ClaimWire

mutual
  ||| The JSON reader of a wire type: `c.<tag>(json, path)`, refusing with the member's whole path (strict: a number
  ||| is read from its text, a text is checked as its parameter would be). Composites and sums read their members, an
  ||| array its elements. A pattern refinement type's text is narrowed by `R.kit.narrow` and the module's guard.
  export
  jsonRead : Wire -> TsExpr -> List PropKey -> TsExpr
  jsonRead (Text f) v p = writeScalar JsonKit JsonNotCopy (TextOf f) v (Static p)
  jsonRead (Bytea b c)    v p = writeScalar JsonKit JsonNotCopy (ByteaOf b c) v (Static p)
  jsonRead (Vector d ok n) v p = writeScalar JsonKit JsonNotCopy (VectorOf d ok n) v (Static p)
  jsonRead (Domain d w) v p = case pattern d of
    Pattern _ => ERun KitNarrow [jsonRead w v p, EName (guardName d)]
    NoPattern => jsonRead w v p
  jsonRead (Record fs) v p =
    EKit JRecord [v, keyStrings p, EKitArrow [paramFor fs PElem] (kitUseFor fs) [] (EObject (jsonMembers p fs))]
  jsonRead (Array w) v p = EKit JArray [v, keyStrings p, EKitArrow [param PElem] UsesKit [] (jsonRead w (local PElem) p)]
  jsonRead (Sum _ _ (a ::: as)) v p = EKit JSum [v, keyStrings p, EObject (jsonArm p a :: jsonArms p as)]
  jsonRead (Scalar s) v p = writeScalar JsonKit JsonNotCopy (ScalarOf s) v (Static p)
  jsonRead (EnumCodes _ hs) v p = EKit {k = JsonKit} MHandle [v, handleCodes hs, keyStrings p]
  jsonRead (EnumSet _ hs) v p = EKit {k = JsonKit} MHandleSet [v, handleCodes hs, keyStrings p]

  ||| The members of a JSON object `e` (the kit's element parameter) read as `fs`, each path under `p`.
  export
  jsonMembers : List PropKey -> List (PropKey, Wire) -> List (PropKey, TsExpr)
  jsonMembers _ [] = []
  jsonMembers p ((k, w) :: fs) =
    (k, jsonRead w (EKit JMember [local PElem, EString (keyText k), keyStrings p]) (p ++ [k])) :: jsonMembers p fs

  jsonArm : List PropKey -> (PropKey, List (PropKey, Wire)) -> (PropKey, TsExpr)
  jsonArm p (tag, fs) =
    (tag, EKitArrow [paramFor fs PElem] (kitUseFor fs) [] (EObject (("tag", EString (keyText tag)) :: jsonMembers p fs)))

  jsonArms : List PropKey -> List (PropKey, List (PropKey, Wire)) -> List (PropKey, TsExpr)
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
    ERun JsonList [EMap v (EArrow [param PElem] (jsonWrite w (local PElem)))]
  jsonWrite (Sum _ _ (a ::: as)) v = ERun JsonSumOf [v, EObject (jsonArmWriter a :: jsonArmWriters as)]
  jsonWrite (Scalar s)     v = ERun (JsonOf (Fixed (fixedOf s))) [v]
  jsonWrite (Text _)       v = ERun (JsonOf ReadText) [v]
  jsonWrite (Bytea _ _)    v = ERun (JsonOf ReadBytea) [v]
  jsonWrite (Vector _ _ _) v = ERun (JsonOf ReadVector) [v]
  jsonWrite (EnumCodes _ _)   v = ERun (JsonOf ReadText) [v]
  jsonWrite (EnumSet _ _)     v = ERun JsonList [EMap v (EArrow [param PElem] (ERun (JsonOf ReadText) [local PElem]))]

  export
  jsonFields : List (PropKey, Wire) -> TsExpr -> List TsExpr
  jsonFields [] _ = []
  jsonFields ((k, w) :: fs) v = EArray [EString (keyText k), jsonWrite w (EProp v k)] :: jsonFields fs v

  ||| An arm's object: its `tag` (a JSON string, which a JS string is) and its fields.
  jsonArmWriter : (PropKey, List (PropKey, Wire)) -> (PropKey, TsExpr)
  jsonArmWriter (tag, fs) =
    (tag, EArrow [paramFor fs PArm] (ERun JsonObject [EArray (EArray [EString "tag", EString (keyText tag)] :: jsonFields fs (local PArm))]))

  jsonArmWriters : List (PropKey, List (PropKey, Wire)) -> List (PropKey, TsExpr)
  jsonArmWriters [] = []
  jsonArmWriters (a :: as) = jsonArmWriter a :: jsonArmWriters as

||| A claim's JSON reader: its scalar wire's, but a claim text is NFC-checked here whatever its refinement type proves,
||| since a verified token's claims are bound as no statement's domain parameter (a body's texts are checked by PostgreSQL
||| when the call binds them: the domain CHECK, DomainRefused).
claimRead : ScalarWire -> TsExpr -> List PropKey -> TsExpr
claimRead (TextOf (MkTextFacts bytes _ _)) v p = EKit {k = JsonKit} MText [v, bits64Expr bytes, keyStrings p]
claimRead (DomainOf d w) v p = case pattern d of
  Pattern _ => ERun KitNarrow [claimRead w v p, EName (guardName d)]
  NoPattern => claimRead w v p
claimRead w@(ScalarOf _)     v p = writeScalar JsonKit JsonNotCopy w v (Static p)
claimRead w@(ByteaOf _ _)    v p = writeScalar JsonKit JsonNotCopy w v (Static p)
claimRead w@(VectorOf _ _ _) v p = writeScalar JsonKit JsonNotCopy w v (Static p)

||| A claim's reader: its scalar wire's, or an enumeration's handle (`c.handle`, one of its live handles).
claimWireRead : ClaimWire -> TsExpr -> List PropKey -> TsExpr
claimWireRead (ClaimScalar w) v p = claimRead w v p
claimWireRead (ClaimHandle hs) v p = EKit {k = JsonKit} MHandle [v, handleCodes hs, keyStrings p]

||| A record's JSON decoder, under the input's byte budget:
||| `(j) => R.json.decode(max, (c) => c.record(j, [], (e, c) => ({ member: c.<tag>(c.member(e, "member", path), path) })))`.
export
jsonRecordDecoder : Bits64 -> List (PropKey, Wire) -> TsExpr
jsonRecordDecoder maxBytes fs =
  EArrow [param PJson]
    (ERun JsonDecode
       [ bits64Expr maxBytes
       , EKitArrow [] UsesKit [] (EKit JRecord [local PJson, keyStrings [], EKitArrow [paramFor fs PElem] (kitUseFor fs) [] (EObject (jsonMembers [] fs))]) ])

||| A record's JSON encoder: `(o) => R.json.object([["member", ...], ...])`.
export
jsonRecordEncoder : List (PropKey, Wire) -> TsExpr
jsonRecordEncoder fs = EArrow [paramFor fs POut] (ERun JsonObject [EArray (jsonFields fs (local POut))])


||| The most bytes a verified Clerk token holds: the edge refuses a longer one before verifying it (docs/edge.md,
||| packages/edge clerk.ts), so a payload's claims are within it.
export
clerkTokenBytes : Bits64
clerkTokenBytes = 4096

||| One arm of a claims sum a role holds: its name (the decoded claims' `tag`), the claims it alone carries, and each
||| sum's `arm` member it fixes (a role holding two sums decodes a combination of one arm of each) with that sum's arm
||| name, which the prologue's JSON states beside the claims the token carried.
public export
record ClaimsArm where
  constructor MkClaimsArm
  armName : String
  armClaims : TotalMap PropKey Claim
  armNames : List (PropKey, String)

||| A role's claims: those every call holds, and the arms of its claims sum (none: a product, decoded as one record),
||| each in the order the decoder tries them (Check.Catalogue's ClaimsArms, the first whose every member reads).
public export
data RoleClaimSet = ProductRole (TotalMap PropKey Claim) | SumRole (TotalMap PropKey Claim) (List1 ClaimsArm)

||| Every claim a role may hold, each once: the common ones and every arm's.
public export
everyClaim : RoleClaimSet -> List (PropKey, Claim)
everyClaim (ProductRole cs) = mapToList cs
everyClaim (SumRole cs as) = mapToList cs ++ concatMap (mapToList . (.armClaims)) (forget as)

||| Whether any claim a role may read comes from the server's attestation (`FromAttested`), in its common claims or any
||| arm of a claims sum.
public export
roleReadsAttestation : RoleClaimSet -> Bool
roleReadsAttestation cs = any (\(_, c) => case c.source of { FromAttested => True; FromToken => False }) (everyClaim cs)

-- One claim read from the payload, at its source's member and JSON path.
claimMember : (PropKey, Claim) -> (PropKey, TsExpr)
claimMember (m, MkClaim src path w) =
  let at = sourceMember src :: forget path in
  (m, claimWireRead w (EKit JAt [local PPayload, keyStrings at]) at)

||| A role's claims decoder: the edge's principal payload (`JsonObject`, `{ token, attested }`) to the role's typed
||| claims, each claim read at its source's member and JSON path by its wire type's reader and refused with that path,
||| under the token's byte bound. A sum's claims are decided once (`c.firstArm`): the first arm whose every member reads,
||| its value `{ tag, ...common, ...its own }` (the kit tags it by the arm's name), so a member of another arm is never
||| present and none is maybe.
export
claimsDecoder : RoleClaimSet -> TsExpr
claimsDecoder (ProductRole claims) =
  let cs = mapToList claims in
  EArrow [paramFor cs PPayload]
    (ERun JsonDecode [bits64Expr clerkTokenBytes, EKitArrow [] (kitUseFor cs) [] (EObject (map claimMember cs))])
claimsDecoder (SumRole claims arms) =
  EArrow [param PPayload]
    (ERun JsonDecode [bits64Expr clerkTokenBytes, EKitArrow [] UsesKit [] (EKit JFirstArm [EArray (map armReader (forget arms))])])
  where
    armReader : ClaimsArm -> TsExpr
    armReader a =
      let cs = mapToList claims ++ mapToList a.armClaims in
      EArray [EString a.armName, EKitArrow [] (kitUseFor cs) [] (EObject (map claimMember cs))]

-- A claim's canonical JSON entry, read off `v`.
claimEntry : TsExpr -> (PropKey, Claim) -> TsExpr
claimEntry v (m, MkClaim _ _ w) = EArray [EString (keyText m), entry w]
  where
    -- a handle's entry is its code, a JSON number (`R.json.code`), which the accessor casts to the claim's domain
    entry : ClaimWire -> TsExpr
    entry (ClaimScalar s) = ERun (JsonOf (readTagOf s)) [EProp v m]
    entry (ClaimHandle hs) = ERun JsonCode [EProp v m, handleCodes hs]

||| The claims' canonical JSON for the prologue (`grizzle_r.claims`): members in ascending order of their UTF-8 bytes
||| (the map's own order, code points ordering as UTF-8 bytes do), as docs/desc.md's canonical JSON
||| (`R.json.canonical` writes them without whitespace). A sum's is its decoded arm's (`R.json.canonicalArm`, dispatched
||| by `tag`): the common members, that arm's own (never another arm's) and each sum's `arm`, the name of its decoded arm.
export
claimsJson : RoleClaimSet -> TsExpr
claimsJson (ProductRole claims) =
  let cs = mapToList claims in
  EArrow [paramFor cs PClaims] (ERun JsonCanonical [EArray (map (claimEntry (local PClaims)) cs)])
claimsJson (SumRole claims arms) =
  EArrow [param PClaims] (ERun JsonCanonicalArm [local PClaims, EObject (map armWriter (forget arms))])
  where
    armWriter : ClaimsArm -> (PropKey, TsExpr)
    armWriter a =
      let cs = mapToList claims ++ mapToList a.armClaims in
      (propKey a.armName, EArrow [paramFor cs PArm]
        (EArray (map (claimEntry (local PArm)) cs ++ map (\(m, n) => EArray [EString (keyText m), EString n]) a.armNames)))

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
    members : List (String, Json) -> List (PropKey, TsExpr)
    members [] = []
    members ((k, v) :: rest) = (propKey k, jsonExpr v) :: members rest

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
record PreparedSpec (0 ev : Evidence) (k : Nat) (root : InputRoot) where
  constructor MkPreparedSpec
  statement : Stmt ev
  params : List (RootParam k root)
  ||| Each input member's width (how many `$n` it binds), by position.
  0 widths : Vect k Nat
  0 arity : paramsWidth widths params = length (stmtParams statement)

||| A prepared statement whose parameters bind exactly as many `$n` as its statement has parameter types (a relation
||| input one a field); any other count is an internal error. Its text states no `$n` past them: a statement's body is
||| indexed by its parameters (Program.Stmt).
export
preparedOf : Stmt ev -> (ms : List InputMember) -> (ps : List (RootParam (length ms) root))
          -> Outcome (PreparedSpec ev (length ms) root)
preparedOf st ms ps = case decEq (paramsWidth (widthsOf ms) ps) (length (stmtParams st)) of
  Yes ok => Done (MkPreparedSpec st ps (widthsOf ms) ok)
  No _ => Internal (MkIce InEmitCodecs (LengthsDiffer PairStatementParameters WholeInstallation))

||| A page's statements, one per start (docs/generated-module.md "Page").
||| Each form with its cursor: a keyset page's key (at least one member, each a scalar wire); a positioned page's cursor
||| is its next position, the runtime's own (its start and its rows), which no row carries.
public export
data PageSpec : (0 ev : Evidence) -> Nat -> Type where
  KeysetSpec        : (first, after : PreparedSpec ev k PageInput) -> (cursor : List1 (PropKey, ScalarWire)) -> PageSpec ev k
  BidirectionalSpec : (first, after, last, before : PreparedSpec ev k PageInput) -> (cursor : List1 (PropKey, ScalarWire))
                   -> PageSpec ev k
  PositionedSpec    : (at : PreparedSpec ev k PageInput) -> PageSpec ev k

||| One COPY of a load: its staging table and columns (Program's StagingTableCopy, which prints the COPY statement and its
||| columns' JSON) and the relation input it streams (by position), whose fields its encoder writes as the stage's
||| columns lay them out (Emit.Js copyFields' CopyCells).
public export
record CopySpec (k : Nat) where
  constructor MkCopySpec
  table : StagingTableCopy
  from : Fin k

||| A refusal can supply keys in DETAIL or through a read. Native PERIOD and column errors identify the constraint only.
public export
data ViolatingSpec : (0 ev : Evidence) -> Nat -> Type where
  ViolatingColumn     : (relation : QualName) -> ViolatingSpec ev k
  ViolatingPeriod     : (child : QualName) -> ViolatingSpec ev k
  ViolatingFromDetail : ViolatingSpec ev k
  ViolatingFromRead   : PreparedSpec ev k WholeInput -> ViolatingSpec ev k

||| How an expected non-committed outcome arm originates:
||| - `FromConstraint constraint sqlstate`: a schema constraint violated during/after DML (`23505`, `23503`, `23514`, `23P01`),
|||   answering `{ tag: arm }` in `R.write` and on HTTP either 200 `{ tag: arm }` or 4xx `{ _tag: "ExpectedRefusal", code: arm, constraint }`.
||| - `FromOutcomeArm`: a pre-state refused or unchanged outcome arm evaluated before the first change under locks,
|||   raising `GZ006` (`SqlOutcomeRefused`) with the arm's name in `CONSTRAINT`, answering `{ tag: arm }` in `R.write`
|||   and on HTTP either 200 `{ tag: arm }` (unchanged) or 4xx `{ _tag: "OutcomeRefusal", code: arm }` (refused).
public export
data ExpectedOrigin
  = FromConstraint SqlIdent SqlState
  | FromOutcomeArm

public export
Eq ExpectedOrigin where
  FromConstraint c1 s1 == FromConstraint c2 s2 = c1 == c2 && s1 == s2
  FromOutcomeArm == FromOutcomeArm = True
  _ == _ = False

public export
record ExpectedArmSpec where
  constructor MkExpectedArmSpec
  origin : ExpectedOrigin
  arm : IdentName
  status : ExpectedStatus

||| One committed outcome arm of a write program (flat post-state query, at most one tuple; last arm proved total).
||| Function OUT layout when `ArmedCommit arms` is used (per SEAM-2.4-CORRECTION):
|||   `o__0` = xid8 commit mark,
|||   `o__1` = int2 0-based winning arm index (`0 .. length arms - 1`),
|||   `o__2 .. o__(1 + totalArmCols)` = each arm's columns typed `T[]` in arm order and field order (1-element array
|||     on the winning arm, empty array `{}` on every non-winning arm; never NULL),
|||   `o__(2 + totalArmCols) ..` = read-back array columns (same `kit.backRead` layout as `PlainCommit`).
public export
record CommittedArmSpec where
  constructor MkCommittedArmSpec
  arm : IdentName
  output : List (PropKey, Wire)

||| How a write program's committed call answers:
||| - `PlainCommit`: no committed outcome arms; bare `<prog>$Row` when `expected` is empty, or `{ tag: "committed", row }`
|||   when `expected` is non-empty (unchanged for every program stating no committed outcome arm).
||| - `ArmedCommit arms`: one or more committed outcome arms; the first hit answers `{ tag: "<arm>", ...fields, row }`
|||   and the program's compiled value states `commitTags`.
public export
data CommitShape : Type where
  PlainCommit : CommitShape
  ArmedCommit : List1 CommittedArmSpec -> CommitShape

||| Whether an expected arm originates from a pre-state outcome arm (`GZ006`).
public export
isOutcomeArmOrigin : ExpectedOrigin -> Bool
isOutcomeArmOrigin FromOutcomeArm = True
isOutcomeArmOrigin (FromConstraint _ _) = False

||| Whether an expected arm originates from a schema constraint violation.
public export
isConstraintOrigin : ExpectedOrigin -> Bool
isConstraintOrigin (FromConstraint _ _) = True
isConstraintOrigin FromOutcomeArm = False

||| Whether two expected origins carry the same wire refusal shape (for OpenAPI deduplication: same constraint name
||| regardless of SQLSTATE, or both from pre-state outcome arms).
public export
sameRefusalOrigin : ExpectedOrigin -> ExpectedOrigin -> Bool
sameRefusalOrigin (FromConstraint c1 _) (FromConstraint c2 _) = c1 == c2
sameRefusalOrigin FromOutcomeArm FromOutcomeArm = True
sameRefusalOrigin _ _ = False

||| Total scalar columns across all committed arms (`o__2 .. o__(1 + totalArmCols)`).
public export
totalArmCols : List1 CommittedArmSpec -> Nat
totalArmCols cs = sum (map (length . (.output)) (forget cs))

||| Each committed arm paired with its 0-based arm index and starting OUT column (from `o__2`).
public export
committedArmSlots : List1 CommittedArmSpec -> List1 (Nat, Nat, CommittedArmSpec)
committedArmSlots (c0 ::: rest) = (0, 2, c0) ::: go 1 (2 + length c0.output) rest
  where
    go : Nat -> Nat -> List CommittedArmSpec -> List (Nat, Nat, CommittedArmSpec)
    go _ _ [] = []
    go idx col (c :: cs) = (idx, col, c) :: go (S idx) (col + length c.output) cs

public export
record RefusalSpec (0 ev : Evidence) (k : Nat) where
  constructor MkRefusalSpec
  sqlstate : SqlState
  constraintName : String
  constraintId : String
  ||| The constraint's key: the columns a violating row is named by, each with its wire.
  key : List1 (PropKey, Wire)
  violating : ViolatingSpec ev k

||| A nested level's child as its rows decode: its field of its parent's row, its cardinality, its rows' wires and its
||| own children. A read's child (ChildSpec's shape) and a write's read-back's child decode alike.
public export
data ChildShape : Type where
  MkChildShape : (field : PropKey) -> Cardinality -> (output : List (PropKey, Wire)) -> List ChildShape -> ChildShape

||| A write's read-back as its module states it: its field of the write's outcome, its rows' wires and its children.
||| Its rows are answered by the write function itself, in the call's one row: each column an array of its values, after
||| the commit mark and the read-backs before it (Lower.Program), then each child's (its parent row's ordinal first,
||| then its columns), depth first, so the module reads its rows and its children's from the call's row.
public export
record ReadBackSpec where
  constructor MkReadBackSpec
  readKey : PropKey
  output : List (PropKey, Wire)
  children : List ChildShape

||| A nested read's child as its module states it: its field of its parent's row, its cardinality (a Many child an array
||| of its rows, a One child its one row itself, never absent), its prepared statement (over the call's input and its
||| parent level's rows, each answered row led by its parent row's ordinal), its rows' wires and its own children.
public export
data ChildSpec : (0 ev : Evidence) -> Nat -> Type where
  MkChildSpec : (field : PropKey) -> Cardinality -> PreparedSpec ev k ChildInput -> (output : List (PropKey, Wire))
             -> List (ChildSpec ev k) -> ChildSpec ev k

||| Each child's shape, its children's within it.
export
shapesOf : List (ChildSpec ev k) -> List ChildShape
shapesOf [] = []
shapesOf (MkChildSpec key card _ out grand :: rest) = MkChildShape key card out (shapesOf grand) :: shapesOf rest

||| Each child at its field of its parent's row as a wire, as the module delivers it: a One child its row, any other an
||| array of its rows, each its fields, then its children's.
export
childWires : List ChildShape -> List (PropKey, Wire)
childWires [] = []
childWires (MkChildShape key One out grand :: more) = (key, Record (out ++ childWires grand)) :: childWires more
childWires (MkChildShape key _ out grand :: more) = (key, Array (Record (out ++ childWires grand))) :: childWires more

||| One relation input's fields feeding a distinct lock group: the relation input's index among the program's
||| inputs and the row field names (in lock-key slot order) whose tuple identifies the lock key.
public export
record CallFootprintSource (k : Nat) where
  constructor MkCallFootprintSource
  input : Fin k
  fields : NonEmpty PropKey

||| A write's or load's lock footprint as its caller packs a batch (Grizzle.LockTable): `fixed`, the entries one call's
||| transaction takes in the shared lock table whatever its relation inputs' sizes, per relation input (by its index
||| among the program's inputs) the linear upper bound `perRow` one of its rows adds, and `groups`, the distinct-key
||| lock groups whose sources share one lock group tag and constant key slots (so PostgreSQL's `SELECT DISTINCT ON`
||| deduplicates across all rows, sibling inputs, and staged load documents). A split read's rows no caller knows:
||| the function's lock statement admits those itself (GZ005 lock_share_exceeded, before its first lock).
public export
record CallFootprint (k : Nat) where
  constructor MkCallFootprint
  fixed : Nat
  perRow : List (Fin k, Nat)
  groups : List (NonEmpty (CallFootprintSource k))

||| A snapshot's body as its rows decode: its field of the snapshot's result, its cardinality, its rows' wires and its
||| children's shapes (shared across every role of a per-role snapshot).
public export
record BodyShape where
  constructor MkBodyShape
  bodyKey : PropKey
  cardinality : Cardinality
  output : List (PropKey, Wire)
  children : List ChildShape

||| A snapshot's body as its module states it: its field of the snapshot's result, its read's cardinality, statement (over
||| the snapshot's whole input) and children, as a read's case holds them, and its rows' wires. Every body runs in the
||| snapshot's one transaction, at one snapshot.
public export
record BodySpec (0 ev : Evidence) (k : Nat) where
  constructor MkBodySpec
  bodyKey : PropKey
  cardinality : Cardinality
  prepared : PreparedSpec ev k WholeInput
  children : List (ChildSpec ev k)
  output : List (PropKey, Wire)

||| A snapshot body's shape (field, cardinality, output wires and children's shapes).
export
bodyShape : BodySpec ev k -> BodyShape
bodyShape b = MkBodyShape b.bodyKey b.cardinality b.output (shapesOf b.children)

||| What a program is, by its case, with what each case alone holds, including the roles that may run it (each once in
||| the map: unit for a shared-statement case, or each role's own prepared call for a per-role case, so a role without
||| a call or a call without a role is not expressible).
public export
data CaseSpec : (0 ev : Evidence) -> Nat -> Type where
  ||| A read: its cardinality, its statement, its children (each run after its parents' rows; none for a flat read) and
  ||| the roles that may run it.
  ReadCase  : Cardinality -> PreparedSpec ev k WholeInput -> List (ChildSpec ev k) -> TotalMap UserName () -> CaseSpec ev k
  ||| A flat read whose statement is each role's own: it reads an imported relation, which each principal reads through
  ||| its own barrier view.
  RoleReadCase : Cardinality -> TotalMap UserName (PreparedSpec ev k WholeInput) -> CaseSpec ev k
  ||| A page: its statements (one per start), its children (each run after the page's rows; none for a flat page) and
  ||| the roles that may run it.
  PageCase  : PageSpec ev k -> List (ChildSpec ev k) -> TotalMap UserName () -> CaseSpec ev k
  ||| A write: its refusals, its read-backs, its lock footprint, its expected non-committed arms (constraint and
  ||| pre-state outcome arms), its committed outcome shape, and each role's call of its own write function.
  WriteCase : List (RefusalSpec ev k) -> List ReadBackSpec -> CallFootprint k -> List ExpectedArmSpec
           -> CommitShape -> TotalMap UserName (PreparedSpec ev k WholeInput) -> CaseSpec ev k
  ||| A load: its COPYs, its refusals, its lock footprint, the expected conflicts it answers itself and each role's call
  ||| of its own apply function (a prepared call binding the load's scalars once, its field members in order
  ||| (`fieldMembers`), and no relation input, which its COPYs stage).
  LoadCase  : List1 (CopySpec k) -> List (RefusalSpec ev k) -> CallFootprint k -> List ExpectedArmSpec
           -> TotalMap UserName (PreparedSpec ev k WholeInput) -> CaseSpec ev k
  ||| A snapshot: its bodies (each a read, every one run in one READ ONLY REPEATABLE READ transaction) and the roles
  ||| that may run it.
  SnapshotCase : List1 (BodySpec ev k) -> TotalMap UserName () -> CaseSpec ev k
  ||| A snapshot whose bodies are each role's own: at least one body reads an imported relation, which each principal
  ||| reads through its own barrier view. Every role's bodies share `shapes` and run in one READ ONLY REPEATABLE READ
  ||| transaction under that role.
  RoleSnapshotCase : List1 BodyShape -> TotalMap UserName (List1 (BodySpec ev k)) -> CaseSpec ev k

||| A child's rows of one parent row as its cardinality delivers them: `R.kit.many` (an array) or `R.kit.single` (the
||| row itself; a count other than one is the runtime's typed defect).
childRun : Cardinality -> RMember 4
childRun One  = KitSingle
childRun Many = KitMany
childRun AtLeastOne = KitSome

mutual
  ||| A nested row's object: its fields read off `r`, then each child (the `j`th of the level `l`) at its field, its
  ||| rows of the row at `ix`.
  nodeObject : List (PropKey, Wire) -> List ChildShape -> TsExpr -> TsExpr
  nodeObject fs kids ix = EObject (readFields fs (local PRow) ++ childFields 0 kids ix)

  childFields : Integer -> List ChildShape -> TsExpr -> List (PropKey, TsExpr)
  childFields _ [] _ = []
  childFields j (MkChildShape key card out kids :: rest) ix =
    (key, ERun (childRun card) [local PLevel, EInteger j, ix, childRow out kids]) :: childFields (j + 1) rest ix

  ||| A child's row decoder: `(r) => ({ ... })`, or with children of its own `(r, n, l) => ({ ... })`, `n` its position
  ||| in its level `l`.
  childRow : List (PropKey, Wire) -> List ChildShape -> TsExpr
  childRow out [] = rowDecoder Columns out
  childRow out kids@(_ :: _) = EArrow [paramFor out PRow, param PIndex, param PLevel] (nodeObject out kids (local PIndex))

||| A flat read's rows of the level `level` decoded: its one row (`R.kit.one`, exactly one, else a defect) or its rows in
||| result-key order. A read's decoder of no children and each of a snapshot's bodies decode a level by it.
export
levelDecoder : Cardinality -> List (PropKey, Wire) -> (level : TsExpr) -> TsExpr
levelDecoder One fs level = ERun KitOne [EProp level "rows", rowDecoder Columns fs]
levelDecoder Many fs level = EMap (EProp level "rows") (rowDecoder Columns fs)
levelDecoder AtLeastOne fs level = ERun KitNonEmpty [EProp level "rows", rowDecoder Columns fs]

||| A page's row decoder, `Page.decode`: a flat page's `(r) => ({ ... })`; a nested page's `(r, n, l) => ({ ... })`, `n`
||| the row's position in the page's level `l`, each child at its field, its rows of row `n` (childRow).
export
pageDecoder : RowSource -> List (PropKey, Wire) -> List ChildShape -> TsExpr
pageDecoder src fs [] = rowDecoder src fs
pageDecoder _ fs kids@(_ :: _) = childRow fs kids

||| A read's decoder over its rows and its children's (`l`, the runtime's Level): its one row (`R.kit.one`, exactly one,
||| else a defect) or its rows in result-key order, each with its children by their cardinalities.
export
readDecoder : Cardinality -> List (PropKey, Wire) -> List ChildShape -> TsExpr
readDecoder card fs [] = EArrow [param PLevel] (levelDecoder card fs (local PLevel))
readDecoder One fs kids@(_ :: _) =
  EArrow [param PLevel] (ERun KitOne [EProp (local PLevel) "rows", EArrow [paramFor fs PRow] (nodeObject fs kids (EInteger 0))])
readDecoder Many fs kids@(_ :: _) =
  EArrow [param PLevel] (EMap (EProp (local PLevel) "rows") (EArrow [paramFor fs PRow, param PIndex] (nodeObject fs kids (local PIndex))))
readDecoder AtLeastOne fs kids@(_ :: _) =
  EArrow [param PLevel] (ERun KitNonEmpty [EProp (local PLevel) "rows", EArrow [paramFor fs PRow, param PIndex] (nodeObject fs kids (local PIndex))])

mutual
  ||| A read's rows as their type states them, by its cardinality: a Many read's a readonly array of its rows, a One
  ||| read's its row, each row its fields and its children's (a nested read's child, a snapshot's body).
  export
  deliveredType : Cardinality -> List (PropKey, Wire) -> List (ChildSpec ev k) -> TsType
  deliveredType One out kids = TRecord (outputFieldTypes out ++ childFieldTypes kids)
  deliveredType Many out kids = TArray (TRecord (outputFieldTypes out ++ childFieldTypes kids))
  deliveredType AtLeastOne out kids = TRun TyNonEmpty [TRecord (outputFieldTypes out ++ childFieldTypes kids)]

  ||| A nested read's child fields as its row type states them: each child at its field, its rows delivered by its
  ||| cardinality.
  export
  childFieldTypes : List (ChildSpec ev k) -> List TsField
  childFieldTypes [] = []
  childFieldTypes (MkChildSpec key card _ out kids :: rest) = MkTsField key (deliveredType card out kids) :: childFieldTypes rest

mutual
  ||| A read's rows as their type states them, by its cardinality and its children's shapes.
  export
  deliveredShapeType : Cardinality -> List (PropKey, Wire) -> List ChildShape -> TsType
  deliveredShapeType One out kids = TRecord (outputFieldTypes out ++ childShapeFieldTypes kids)
  deliveredShapeType Many out kids = TArray (TRecord (outputFieldTypes out ++ childShapeFieldTypes kids))
  deliveredShapeType AtLeastOne out kids = TRun TyNonEmpty [TRecord (outputFieldTypes out ++ childShapeFieldTypes kids)]

  ||| A nested read's child shapes as its row type states them: each child at its field, its rows delivered by its
  ||| cardinality.
  export
  childShapeFieldTypes : List ChildShape -> List TsField
  childShapeFieldTypes [] = []
  childShapeFieldTypes (MkChildShape key card out kids :: rest) = MkTsField key (deliveredShapeType card out kids) :: childShapeFieldTypes rest

||| A nested read's row as JSON: its fields, then each child at its field, a Many child's rows a list, a One child's row
||| an object.
export
nestedJsonEncoder : List (PropKey, Wire) -> List (ChildSpec ev k) -> TsExpr
nestedJsonEncoder fs [] = jsonRecordEncoder fs
nestedJsonEncoder fs kids@(_ :: _) = EArrow [param POut] (nodeJson fs kids (local POut))
  where
    mutual
      nodeJson : List (PropKey, Wire) -> List (ChildSpec ev k) -> TsExpr -> TsExpr
      nodeJson out grand v = ERun JsonObject [EArray (jsonFields out v ++ kidsJson grand v)]

      kidsJson : List (ChildSpec ev k) -> TsExpr -> List TsExpr
      kidsJson [] _ = []
      kidsJson (MkChildSpec key One _ out grand :: rest) v =
        EArray [EString (keyText key), nodeJson out grand (EProp v key)] :: kidsJson rest v
      kidsJson (MkChildSpec key Many _ out grand :: rest) v =
        EArray [EString (keyText key), ERun JsonList [EMap (EProp v key) (EArrow [param PElem] (nodeJson out grand (local PElem)))]]
          :: kidsJson rest v
      kidsJson (MkChildSpec key AtLeastOne _ out grand :: rest) v =
        EArray [EString (keyText key), ERun JsonList [EMap (EProp v key) (EArrow [param PElem] (nodeJson out grand (local PElem)))]]
          :: kidsJson rest v

||| A snapshot's result as JSON: a closed object with one member per body, a `One` body its nested row object, a `Many`
||| or `AtLeastOne` body a JSON array of its nested row objects.
export
snapshotJsonEncoder : List1 BodyShape -> TsExpr
snapshotJsonEncoder shapes = EArrow [param POut] (ERun JsonObject [EArray (map bodyJson (forget shapes))])
  where
    mutual
      nodeShapeJson : List (PropKey, Wire) -> List ChildShape -> TsExpr -> TsExpr
      nodeShapeJson out grand v = ERun JsonObject [EArray (jsonFields out v ++ childShapesJson grand v)]

      childShapesJson : List ChildShape -> TsExpr -> List TsExpr
      childShapesJson [] _ = []
      childShapesJson (MkChildShape key One out grand :: rest) v =
        EArray [EString (keyText key), nodeShapeJson out grand (EProp v key)] :: childShapesJson rest v
      childShapesJson (MkChildShape key Many out grand :: rest) v =
        EArray [EString (keyText key), ERun JsonList [EMap (EProp v key) (rowArrow out grand)]]
          :: childShapesJson rest v
      childShapesJson (MkChildShape key AtLeastOne out grand :: rest) v =
        EArray [EString (keyText key), ERun JsonList [EMap (EProp v key) (rowArrow out grand)]]
          :: childShapesJson rest v

      rowArrow : List (PropKey, Wire) -> List ChildShape -> TsExpr
      rowArrow out grand =
        let p = if isNil out && isNil grand then unread PElem else param PElem in
        EArrow [p] (nodeShapeJson out grand (local PElem))

    bodyJson : BodyShape -> TsExpr
    bodyJson (MkBodyShape key One out kids) =
      EArray [EString (keyText key), nodeShapeJson out kids (EProp (local POut) key)]
    bodyJson (MkBodyShape key Many out kids) =
      EArray [EString (keyText key), ERun JsonList [EMap (EProp (local POut) key) (rowArrow out kids)]]
    bodyJson (MkBodyShape key AtLeastOne out kids) =
      EArray [EString (keyText key), ERun JsonList [EMap (EProp (local POut) key) (rowArrow out kids)]]

||| What a call runs after its prologue and before its own statements: nothing, or its gate statement,
||| `SELECT <internals>.gate(<its gates over the read side's claim accessors>)`, which refuses the call (GZ004,
||| NotPermitted) before any of its statements runs. A read's or a page's; a write's gates run inside its function.
public export
data CallGate : (0 ev : Evidence) -> Type where
  Ungated : CallGate ev
  GatedBy : Stmt ev -> CallGate ev

||| Whether a caller is admitted to a program, as its role's admission statement reads it: always (an ungated program),
||| or where the conjunction of its gates over the read side's claim accessors holds. A read's call gate is
||| `SELECT <internals>.gate(<this conjunction>)` and a role's admission statement selects it as one column, both
||| printed from this one term (Lower.Program), so the list of a role's admitted programs and the refusals of its calls
||| cannot disagree; a write's function checks the same gates over the writer side's accessors.
public export
data Admission : Type where
  Open : Admission
  GatedOn : SqlExpr 0 NotNull -> Admission

||| A role's admission of every program it serves, by one statement: every program open (no statement), or the open
||| programs and one read-only statement (its JSON, Emit.Contract's) selecting, per gated program in order, whether the
||| caller's claims meet its gates (R.admittedAll).
public export
data RoleAdmission : Type where
  AllOpen : (openNames : List DeclPath) -> RoleAdmission
  Batched : (openNames : List DeclPath) -> (statement : Json) -> (gated : List1 DeclPath) -> RoleAdmission

||| One program of a generated module: its declaration (its program name is the declaration's) and (erased) the digest
||| of the IR it was lowered from (the access proofs' index), its export name, its input's members (each once; every
||| statement parameter that reads one names it by position) and output fields, where its result fields come from, its
||| input's byte budget, and its case (which carries the roles that may run it, each once, with each role's own call
||| for per-role cases).
public export
record ProgramSpec (0 ev : Evidence) where
  constructor MkProgramSpec
  programPath : DeclPath
  0 programDigest : Digest
  exportName : String
  input : List InputMember
  output : List (PropKey, Wire)
  source : RowSource
  maxInputBytes : Bits64
  shape : CaseSpec ev (length input)
  gate : CallGate ev
  admission : Admission

||| Each caller pattern of an input (a member, or a relation member's field, whose wire is a pattern's source), in
||| input order: its constraint as the write function's pattern guard raises it (`pattern <param>`, `pattern
||| <param>.<attribute>`), and its path in the input.
export
inputPatterns : List InputMember -> List (String, List1 String)
inputPatterns = concatMap one
  where
    isPattern : Wire -> Bool
    isPattern (Text f) = case f.role of { PatternSource => True; PlainText => False }
    isPattern _ = False
    one : InputMember -> List (String, List1 String)
    one (FieldInput n w) = if isPattern w then [("pattern " ++ keyText n, keyText n ::: [])] else []
    one (RowsInput n fs) =
      concatMap (\(a, w) => if isPattern w then [("pattern " ++ keyText n ++ "." ++ keyText a, keyText n ::: [keyText a])] else []) fs

||| A program's name: its declaration's.
export
programName : (ProgramSpec ev) -> String
programName p = p.programPath.declName.name.userNameText

||| The names of the roles that may run a case, ascending.
export
caseRoleNames : CaseSpec ev k -> List UserName
caseRoleNames (ReadCase _ _ _ rs) = mapKeys rs
caseRoleNames (RoleReadCase _ cs) = mapKeys cs
caseRoleNames (PageCase _ _ rs) = mapKeys rs
caseRoleNames (WriteCase _ _ _ _ _ cs) = mapKeys cs
caseRoleNames (LoadCase _ _ _ _ cs) = mapKeys cs
caseRoleNames (SnapshotCase _ rs) = mapKeys rs
caseRoleNames (RoleSnapshotCase _ cs) = mapKeys cs

||| The names of the roles that may run a program, ascending.
export
roleNames : (ProgramSpec ev) -> List UserName
roleNames p = caseRoleNames p.shape

||| A role of a login, by its name (the login's `TotalMap`): the PostgreSQL role its calls `SET ROLE` to, its claims.
public export
record RoleSpec where
  constructor MkRoleSpec
  dbRole : SqlIdent
  claims : RoleClaimSet
  admission : RoleAdmission

||| A login as the module states it: Program's Login (its declared and PostgreSQL names, its members, its verifier's
||| statements and cases, its roles) and each of its roles' claims, in the login's role order (empty for a role that
||| reads none), so every role has its claims and no claims stand for a role the login lacks. Every member the module
||| prints is read from the Login, so the module and the login's data file (Emit.Contract.loginJson) cannot disagree.
public export
record LoginSpec where
  constructor MkLoginSpec
  login : Login
  roleClaims : Vect (length login.roles) RoleClaimSet
  roleAdmissions : Vect (length login.roles) RoleAdmission

||| Each of a login's roles' facts (its claims, its admission), by the role, in the roles' order.
export
claimsPerRole : (rs : List RoleBinding) -> (RoleBinding -> a) -> Vect (length rs) a
claimsPerRole [] _ = []
claimsPerRole (r :: rs) f = f r :: claimsPerRole rs f

||| The login's export name: its declared name.
export
loginExport : LoginSpec -> String
loginExport l = identNameText l.login.declared

||| The login role's name, the role the runtime connects as.
export
loginName : LoginSpec -> String
loginName l = identText l.login.name

||| The login's members but `name`, `verifier` and `roles`, as the contract states them (Emit.Contract.loginMembers).
export
loginDataMembers : LoginSpec -> List (String, Json)
loginDataMembers l = loginMembers l.login

||| The verifier's record statement.
export
verifierRecordJson : LoginSpec -> Json
verifierRecordJson l = statementJson l.login.recordVerdict

||| Each role the login serves, by its name: its read role, its claims (none when it reads none) and its admission.
export
loginRoles : LoginSpec -> TotalMap UserName RoleSpec
loginRoles l = mapFromList (withClaims l.login.roles l.roleClaims l.roleAdmissions)
  where
    withClaims : (rs : List RoleBinding) -> Vect (length rs) RoleClaimSet -> Vect (length rs) RoleAdmission -> List (UserName, RoleSpec)
    withClaims [] [] [] = []
    withClaims (r :: rs) (c :: cs) (a :: as) = (identUser r.role, MkRoleSpec r.dbRole c a) :: withClaims rs cs as

||| Whether `role` on login `l` reads any attested claim (ClaimSource `FromAttested`).
export
loginRoleAttested : LoginSpec -> UserName -> Bool
loginRoleAttested l role = case lookupMap role (loginRoles l) of
  Found r => roleReadsAttestation r.claims
  Missing => False

||| Restrict a case's roles (and per-role calls) to those present in `allowed`; `Missing` when no role remains.
export
restrictCaseRoles : TotalMap UserName a -> CaseSpec ev k -> Lookup (CaseSpec ev k)
restrictCaseRoles allowed (ReadCase card ps kids rs) =
  case filter (\(r, _) => memberMap r allowed) (mapToList rs) of
    [] => Missing
    kept@(_ :: _) => Found (ReadCase card ps kids (mapFromList kept))
restrictCaseRoles allowed (RoleReadCase card cs) =
  case filter (\(r, _) => memberMap r allowed) (mapToList cs) of
    [] => Missing
    kept@(_ :: _) => Found (RoleReadCase card (mapFromList kept))
restrictCaseRoles allowed (PageCase form kids rs) =
  case filter (\(r, _) => memberMap r allowed) (mapToList rs) of
    [] => Missing
    kept@(_ :: _) => Found (PageCase form kids (mapFromList kept))
restrictCaseRoles allowed (WriteCase rs bs fp arms csh cs) =
  case filter (\(r, _) => memberMap r allowed) (mapToList cs) of
    [] => Missing
    kept@(_ :: _) => Found (WriteCase rs bs fp arms csh (mapFromList kept))
restrictCaseRoles allowed (LoadCase copies rs fp arms cs) =
  case filter (\(r, _) => memberMap r allowed) (mapToList cs) of
    [] => Missing
    kept@(_ :: _) => Found (LoadCase copies rs fp arms (mapFromList kept))
restrictCaseRoles allowed (SnapshotCase bs rs) =
  case filter (\(r, _) => memberMap r allowed) (mapToList rs) of
    [] => Missing
    kept@(_ :: _) => Found (SnapshotCase bs (mapFromList kept))
restrictCaseRoles allowed (RoleSnapshotCase sh cs) =
  case filter (\(r, _) => memberMap r allowed) (mapToList cs) of
    [] => Missing
    kept@(_ :: _) => Found (RoleSnapshotCase sh (mapFromList kept))

||| Restrict a program's runtime roles (and per-role calls) to those present in `allowed`; `Missing` when no role of
||| `p` is in `allowed` (such as a program granted exclusively to `g.psqlLogin` principals, which carry no JS/TS login
||| role binding).
export
programForRoles : TotalMap UserName a -> ProgramSpec ev -> Lookup (ProgramSpec ev)
programForRoles allowed p = mapLookup (\sh => { shape := sh } p) (restrictCaseRoles allowed p.shape)

||| Index every principal role served by at least one `g.loginRole` (`LoginSpec`) to the non-empty list of PostgreSQL
||| login role names (`l__...`) serving it.
export
loginRoleIndex : List LoginSpec -> TotalMap UserName (List1 String)
loginRoleIndex = foldl addLogin emptyMap
  where
    addLogin : TotalMap UserName (List1 String) -> LoginSpec -> TotalMap UserName (List1 String)
    addLogin m l =
      let name = loginName l in
      foldl (\acc, r => insertWithMap (\(x ::: xs), ys => x ::: (xs ++ forget ys)) r (name ::: []) acc) m (mapKeys (loginRoles l))

||| Keep only the programs served by at least one login role in `ls`, restricting each program's roles (and per-role
||| calls) to the roles held by `ls`.
export
programsForLogins : List LoginSpec -> List (ProgramSpec ev) -> List (ProgramSpec ev)
programsForLogins ls ps =
  let idx = loginRoleIndex ls in
  concatMap (\p => case programForRoles idx p of { Found p' => [p']; Missing => [] }) ps

||| Whether a program writes: a write or a load (an endpoint's route is a read, a page or a write by type; see
||| Emit.Http's `RouteCase`).
public export
caseWrites : CaseSpec ev k -> Bool
caseWrites (WriteCase _ _ _ _ _ _) = True
caseWrites (LoadCase _ _ _ _ _)  = True
caseWrites _                     = False

-- ---------------------------------------------------------------------------------------------------------------
-- The names and types Emit.Dts declares and Emit.Js's values are typed by

||| `<prog>$Input`, `<prog>$Row`, `<login>$<role>$Claims` (derivedName: injective, so no two declarations print one
||| name).
export
inputTypeName : (ProgramSpec ev) -> TsName
inputTypeName p = derivedName (ProgramType (exportName p) PartInput)

export
rowTypeName : (ProgramSpec ev) -> TsName
rowTypeName p = derivedName (ProgramType (exportName p) PartRow)

||| A load's `<prog>$Params`, its scalars, which a call binds once, and `<prog>$Document`, one document's relation inputs.
export
paramsTypeName : (ProgramSpec ev) -> TsName
paramsTypeName p = derivedName (ProgramType (exportName p) PartParams)

export
documentTypeName : (ProgramSpec ev) -> TsName
documentTypeName p = derivedName (ProgramType (exportName p) PartDocument)

export
claimsTypeName : LoginSpec -> (role : UserName) -> TsName
claimsTypeName l r = derivedName (RoleClaims (loginExport l) r.userNameText)

named : TsName -> TsType
named n = TRef n []

||| The type of a program's export: `R.Read<I, O, L, R>`, `R.Page<I, Row, F, L, R>`, `R.Write<I, O, Ks, L, R, W>`,
||| `R.Load<P, D, A, Ks, L, R, W>` (P its scalars, D one document, A its expected arms' answers, Ks each refusal's constraint
||| id with its key's type, W the literal tuple of den flows a committed call wakes), `R.Snapshot<I, O, L, R>`, L the logins
||| that serve it, by name (O its bodies' results by
||| name, its Row), with `I = <Prog>Input`, `Row = <Prog>Row`, a read's `O` its row or
||| a readonly array of rows by cardinality, a write's `O` the read-back row.
export
programType : (ProgramSpec ev) -> List1 String -> List Name -> TsType
programType p logins wakes =
  let i = named (inputTypeName p)
      row = named (rowTypeName p)
      ls = literals (forget logins)
      rs = literals (map (.userNameText) (roleNames p))
      ws = TTuple (map (\n => TLitString n.text) wakes)
  in case shape p of
       ReadCase One _ _ _      => TRun TyRead [i, row, ls, rs]
       ReadCase Many _ _ _     => TRun TyRead [i, TArray row, ls, rs]
       ReadCase AtLeastOne _ _ _ => TRun TyRead [i, TRun TyNonEmpty [row], ls, rs]
       RoleReadCase One _      => TRun TyRoleRead [i, row, ls, rs]
       RoleReadCase Many _     => TRun TyRoleRead [i, TArray row, ls, rs]
       RoleReadCase AtLeastOne _ => TRun TyRoleRead [i, TRun TyNonEmpty [row], ls, rs]
       PageCase (KeysetSpec _ _ _) _ _ => TRun TyPage [i, row, TLitString "Keyset", ls, rs]
       PageCase (BidirectionalSpec _ _ _ _ _) _ _ => TRun TyPage [i, row, TLitString "Bidirectional", ls, rs]
       PageCase (PositionedSpec _) _ _ => TRun TyPage [i, row, TLitString "Positioned", ls, rs]
       WriteCase refusals _ _ [] PlainCommit _ => TRun TyWrite [i, row, refusalKeys refusals, ls, rs, ws]
       -- a program answering expected conflicts or committed outcome arms:
       WriteCase refusals _ _ (a :: as) PlainCommit _ =>
         TRun TyWrite [ i, TUnion (TRecord [MkTsField (propKey "tag") (TLitString "committed"), MkTsField (propKey "row") row]
                                  ::: map (\arm => TRecord [MkTsField (propKey "tag") (TLitString (identNameText arm))]) (nub (map (.arm) (a :: as))))
                      , refusalKeys refusals, ls, rs, ws]
       WriteCase refusals _ _ arms (ArmedCommit cs) _ =>
         let committedArm = \c => TRecord (MkTsField (propKey "tag") (TLitString (identNameText c.arm))
                                           :: map (\(k, w) => MkTsField k (outputWireType w)) c.output
                                           ++ [MkTsField (propKey "row") row])
             committed = map committedArm cs
             nonCommitted = map (\arm => TRecord [MkTsField (propKey "tag") (TLitString (identNameText arm))]) (nub (map (.arm) arms)) in
         TRun TyWrite [i, TUnion (committed.head ::: (committed.tail ++ nonCommitted)), refusalKeys refusals, ls, rs, ws]
       -- a load: its scalars, one document, each expected arm's answer (`never` when none) and its refusals
       LoadCase _ refusals _ arms _ =>
         TRun TyLoad [named (paramsTypeName p), named (documentTypeName p), armAnswers arms, refusalKeys refusals, ls, rs, ws]
       SnapshotCase _ _        => TRun TySnapshot [i, row, ls, rs]
       RoleSnapshotCase _ _    => TRun TyRoleSnapshot [i, row, ls, rs]
  where
    -- Each refusal's constraint id with its key's type: `{ readonly "<id>": { readonly <column>: <type>; ... }; ... }`.
    refusalKeys : List (RefusalSpec ev k) -> TsType
    refusalKeys rs = TRecord (map (\r => MkTsField (propKey r.constraintId) (TRecord (map (\(c, w) => MkTsField c (outputWireType w)) (forget r.key)))) rs)
    -- Each expected arm's answer, `{ readonly tag: "<arm>" }`, a union; `never` for a load answering none.
    armAnswers : List ExpectedArmSpec -> TsType
    armAnswers [] = TNever
    armAnswers arms@(_ :: _) = case nub (map (.arm) arms) of
      [] => TNever
      (x :: xs) => TUnion (map (\arm => TRecord [MkTsField (propKey "tag") (TLitString (identNameText arm))]) (x ::: xs))

||| The type of a login's export: `R.Login<"name", { readonly role: R.Role<"name", "role", <Login><Role>Claims, true | false>; ... }>`.
export
loginType : LoginSpec -> TsType
loginType l =
  TRun TyLogin [TLitString (loginName l), TRecord (map roleField (mapToList (loginRoles l)))]
  where
    roleField : (UserName, RoleSpec) -> TsField
    roleField (r, spec) =
      MkTsField (propKey r.userNameText)
        (TRun TyRole [TLitString (loginName l), TLitString r.userNameText, named (claimsTypeName l r), TLitBool (roleReadsAttestation spec.claims)])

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
sameDeclaration a b = a.decl == b.decl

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
  refinementsOf acc (Sum _ _ ((_, fs) ::: as)) = armRefinements (fieldRefinements acc fs) as
  refinementsOf acc (Scalar _)     = acc
  refinementsOf acc (Text _)       = acc
  refinementsOf acc (Bytea _ _)    = acc
  refinementsOf acc (Vector _ _ _) = acc
  refinementsOf acc (EnumCodes _ _)   = acc
  refinementsOf acc (EnumSet _ _)     = acc

  export
  fieldRefinements : Refinements -> List (PropKey, Wire) -> Refinements
  fieldRefinements acc [] = acc
  fieldRefinements acc ((_, w) :: fs) = fieldRefinements (refinementsOf acc w) fs

  armRefinements : Refinements -> List (PropKey, List (PropKey, Wire)) -> Refinements
  armRefinements acc [] = acc
  armRefinements acc ((_, fs) :: rest) = armRefinements (fieldRefinements acc fs) rest

||| The refinement types a claim names: its scalar wire's (an enumeration's handle names none).
claimRefinements : Refinements -> ClaimWire -> Refinements
claimRefinements acc (ClaimScalar w) = refinementsOf acc (scalarWire w)
claimRefinements acc (ClaimHandle _) = acc

||| The refinement types a module's programs (their inputs, outputs, nested children, snapshot bodies, write read-backs and
||| refusal keys) and claims name, each once, in guard-name order; two of one guard are the engine's own fault
||| (Check.Codebook keeps refinement names apart across layers).
export
moduleRefinements : List (ProgramSpec ev) -> List LoginSpec -> Outcome (List (DomainRef, Wire))
moduleRefinements ps ls = case gathered of
  Distinct m => Done (map snd (mapToList m))
  NameShared => Internal (MkIce InEmitCodecs (TwoWhereOne TwiceRefinementName WholeInstallation))
  where
    roleRefinements : Refinements -> RoleSpec -> Refinements
    roleRefinements acc r = foldl (\a, (_, c) => claimRefinements a (wire c)) acc (everyClaim (claims r))

    refusalRefinements : Refinements -> List (RefusalSpec ev k) -> Refinements
    refusalRefinements acc [] = acc
    refusalRefinements acc (r :: rs) = refusalRefinements (fieldRefinements acc (forget r.key)) rs

    childShapeRefinements : Refinements -> List ChildShape -> Refinements
    childShapeRefinements acc [] = acc
    childShapeRefinements acc (MkChildShape _ _ out grand :: rest) =
      childShapeRefinements (childShapeRefinements (fieldRefinements acc out) grand) rest

    childRefinements : Refinements -> List (ChildSpec ev k) -> Refinements
    childRefinements acc [] = acc
    childRefinements acc (MkChildSpec _ _ _ out grand :: rest) =
      childRefinements (childRefinements (fieldRefinements acc out) grand) rest

    readBackRefinements : Refinements -> List ReadBackSpec -> Refinements
    readBackRefinements acc [] = acc
    readBackRefinements acc (b :: bs) =
      readBackRefinements (childShapeRefinements (fieldRefinements acc b.output) b.children) bs

    bodyRefinements : Refinements -> List (BodySpec ev k) -> Refinements
    bodyRefinements acc [] = acc
    bodyRefinements acc (b :: bs) =
      bodyRefinements (childRefinements (fieldRefinements acc b.output) b.children) bs

    bodyShapeRefinements : Refinements -> List BodyShape -> Refinements
    bodyShapeRefinements acc [] = acc
    bodyShapeRefinements acc (b :: bs) =
      bodyShapeRefinements (childShapeRefinements (fieldRefinements acc b.output) b.children) bs

    caseRefinements : Refinements -> CaseSpec ev k -> Refinements
    caseRefinements acc (ReadCase _ _ kids _) = childRefinements acc kids
    caseRefinements acc (RoleReadCase _ _) = acc
    caseRefinements acc (PageCase _ kids _) = childRefinements acc kids
    caseRefinements acc (WriteCase refusals backs _ _ commitShape _) =
      let armRefinements = case commitShape of
            PlainCommit => acc
            ArmedCommit cs => foldl (\a, c => fieldRefinements a c.output) acc (forget cs) in
      readBackRefinements (refusalRefinements armRefinements refusals) backs
    caseRefinements acc (LoadCase _ refusals _ _ _) = refusalRefinements acc refusals
    caseRefinements acc (SnapshotCase bodies _) = bodyRefinements acc (forget bodies)
    caseRefinements acc (RoleSnapshotCase shapes _) = bodyShapeRefinements acc (forget shapes)

    programRefinements : Refinements -> ProgramSpec ev -> Refinements
    programRefinements acc p =
      caseRefinements (fieldRefinements (fieldRefinements acc (inputFields (input p))) (output p)) (shape p)

    gathered : Refinements
    gathered =
      foldl (\acc, l => foldl roleRefinements acc (map snd (mapToList (loginRoles l))))
            (foldl programRefinements (Distinct emptyMap) ps)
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
  paramTextBytes (Vector d _ _) = 2 + 24 * cast d
  paramTextBytes (Domain _ w)   = paramTextBytes w
  paramTextBytes (Scalar WBool)      = 1
  paramTextBytes (Scalar WInt2)      = 6
  paramTextBytes (Scalar WInt4)      = 11
  paramTextBytes (Scalar WInt8)      = 20
  paramTextBytes (Scalar WNatural)   = 19
  paramTextBytes (Scalar WFloat4)    = 15
  paramTextBytes (Scalar WFloat8)    = 24
  paramTextBytes (Scalar (WNumeric _)) = cast pgNumericMaxIntegerDigits + cast pgNumericMaxFractionDigits + 2   -- 131072 digits before the point, 16383 after, sign and point
  paramTextBytes (Scalar WTimestamp) = 32   -- six-digit years and " BC": 294276-12-31 23:59:59.999999 BC
  paramTextBytes (Scalar WInt4Range) = 25   -- [-2147483648,-2147483647)
  paramTextBytes (Scalar WInt8Range) = 43   -- [-9223372036854775808,-9223372036854775807)
  paramTextBytes (Scalar WDateRange) = 39   -- two quoted dates of at most 16 bytes and the three delimiters
  paramTextBytes (Scalar WTstzRange) = 71   -- two quoted timestamps of at most 32 bytes and the three delimiters
  paramTextBytes (Scalar WDate)      = 16   -- seven-digit years and " BC": 5874897-12-31 BC
  paramTextBytes (Scalar WUuid)      = 36
  paramTextBytes (Scalar WInet)      = 43
  paramTextBytes (Scalar WCidr)      = 43
  paramTextBytes (Scalar WMoney)     = 28
  paramTextBytes (Scalar WSha256)    = 66
  paramTextBytes (Record fs)  = 2 + fieldTextBytes fs
  paramTextBytes (Array _)      = 2
  paramTextBytes (Sum _ _ _)    = 2
  paramTextBytes (EnumCodes _ _)   = 5   -- a code is a smallint of at least 0
  paramTextBytes (EnumSet _ hs)    = 2 + length hs * 8

  fieldTextBytes : List (PropKey, Wire) -> Nat
  fieldTextBytes [] = 0
  fieldTextBytes ((_, w) :: fs) = 3 + 2 * paramTextBytes w + fieldTextBytes fs

mutual
  ||| The JSON bytes one value holds beyond what its parameter text is charged (its structure: quotes, braces, keys,
  ||| colons and commas), arrays counting only their brackets (each element is charged on its own).
  export
  jsonOverhead : Wire -> Nat
  jsonOverhead (Record fs)  = 2 + fieldsOverhead fs
  jsonOverhead (Sum _ _ (a ::: as)) = max (armOverhead a) (armsOverhead as)
  jsonOverhead (Array _)      = 2
  jsonOverhead (Domain _ w)   = jsonOverhead w
  jsonOverhead _              = 2

  fieldsOverhead : List (PropKey, Wire) -> Nat
  fieldsOverhead [] = 0
  fieldsOverhead ((k, w) :: fs) = length (keyText k) + 4 + jsonOverhead w + fieldsOverhead fs

  armOverhead : (PropKey, List (PropKey, Wire)) -> Nat
  armOverhead (tag, fs) = 2 + 10 + length (keyText tag) + fieldsOverhead fs   -- {"tag":"<tag>",...}

  armsOverhead : List (PropKey, List (PropKey, Wire)) -> Nat
  armsOverhead [] = 0
  armsOverhead (a :: as) = max (armOverhead a) (armsOverhead as)

mutual
  ||| Every array element's JSON overhead inside a value: what each element adds beyond its charged text (its comma
  ||| included). Each element is charged at least 2 budget bytes (its literal's own punctuation, which the kit
  ||| charges), which bounds how many there can be.
  elementOverheads : Wire -> List Nat
  elementOverheads (Array w)      = (jsonOverhead w + 1) :: elementOverheads w
  elementOverheads (EnumSet _ hs) = [foldl (\acc, (_, h) => max acc (length (keyText h))) 0 hs + 3]
  elementOverheads (Record fs)  = fieldsElements fs
  elementOverheads (Sum _ _ ((_, fs) ::: as)) = fieldsElements fs ++ armsElements as
  elementOverheads (Domain _ w)   = elementOverheads w
  elementOverheads _              = []

  fieldsElements : List (PropKey, Wire) -> List Nat
  fieldsElements [] = []
  fieldsElements ((_, w) :: fs) = elementOverheads w ++ fieldsElements fs

  armsElements : List (PropKey, List (PropKey, Wire)) -> List Nat
  armsElements [] = []
  armsElements ((_, fs) :: as) = fieldsElements fs ++ armsElements as

||| The most bytes a JSON body holding an input within `maxBytes` can hold, so the edge's body bound never refuses a
||| body the encoder admits: each charged byte is at most 6 JSON bytes (a `\u` escape; base64 and numbers expand
||| less), each element adds at most its overhead per 2 charged bytes, and the input's own object adds its fixed
||| structure. A relation input (`rows`) is an array of its rows' composites. `extra` is a page request's envelope.
export
maxBodyBytes : (maxBytes : Bits64) -> (input : List (PropKey, Wire)) -> (extra : Nat) -> Bits64
maxBodyBytes maxBytes fs extra =
  let budget = the Integer (cast maxBytes)
      perElement = the Integer (cast (foldl max 0 (fieldsElements fs)))
  in cast (2 + cast (fieldsOverhead fs) + cast extra + 6 * budget + perElement * ((budget + 1) `div` 2))

||| A page request's envelope around its input: `{"input":…,"size":<int>,"from":{"tag":"Before","cursor":"…"}}`, the
||| cursor base64url of its key parts' array literal (each part quoted, escaped at most twice over, comma-separated).
export
pageEnvelopeBytes : List (PropKey, ScalarWire) -> Nat
pageEnvelopeBytes cursorKey =
  let literal = 2 + sum (map (\(_, w) => 3 + 2 * paramTextBytes (scalarWire w)) cursorKey)
  in length "{\"input\":,\"size\":,\"from\":{\"tag\":\"Before\",\"cursor\":\"\"}}" + 20 + 4 * cast ((the Integer (cast (literal + 2))) `div` 3)

mutual
  ||| Whether a sum arm anywhere in a wire has a field named `tag`, which would overwrite the arm's discriminant in the
  ||| generated object (an ICE: Check.Schema refuses it).
  export
  armShadowsTag : Wire -> Bool
  armShadowsTag (Domain _ w)  = armShadowsTag w
  armShadowsTag (Record fs) = fieldsShadowTag fs
  armShadowsTag (Array w)     = armShadowsTag w
  armShadowsTag (Sum _ _ ((_, fs) ::: as)) = elem "tag" (map fst fs) || fieldsShadowTag fs || armsShadowTag as
  armShadowsTag (Scalar _)    = False
  armShadowsTag (Text _)      = False
  armShadowsTag (Bytea _ _)   = False
  armShadowsTag (Vector _ _ _) = False
  armShadowsTag (EnumCodes _ _)  = False
  armShadowsTag (EnumSet _ _)    = False

  export
  fieldsShadowTag : List (PropKey, Wire) -> Bool
  fieldsShadowTag [] = False
  fieldsShadowTag ((_, w) :: fs) = armShadowsTag w || fieldsShadowTag fs

  armsShadowTag : List (PropKey, List (PropKey, Wire)) -> Bool
  armsShadowTag [] = False
  armsShadowTag ((_, fs) :: as) = elem "tag" (map fst fs) || fieldsShadowTag fs || armsShadowTag as

||| Whether any committed outcome arm has a field named `tag` or a nested sum arm shadowing `tag`.
public export
commitShapeShadowsTag : CommitShape -> Bool
commitShapeShadowsTag PlainCommit = False
commitShapeShadowsTag (ArmedCommit cs) =
  any (\c => elem "tag" (map fst c.output) || fieldsShadowTag c.output) (forget cs)
