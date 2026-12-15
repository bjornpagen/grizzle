||| The Idris API's attribute types and named types. `FieldType t` refines the `Ty` (the type index) a heading
||| states with what the description holds beside it (a text's patterns and byte bound, a numeric's typmod); a named
||| type's `FieldType` carries the type's declaration, so a description finds every refinement, enumerated and sum type
||| by reach from what uses it, as the TypeScript API does (no layer lists a type). `typeDesc` is a type's one
||| description.
|||
||| The TypeScript API's names, as Idris spells them: `g.str.bytes(200)` is `Str.bytes 200`, `g.int4` is `int4`,
||| `g.refinement("UserId", base)` is `refinement "UserId" base`, `Kind.value.x` is `value Kind "x"`, `Kind.one` is
||| `one Kind`.
|||
||| Names and integers an author writes are checked when the description is built (`nameOf`, `safeOf`). Every builder
||| returns `Outcome`, the engine's one result type, so the Idris writer reports every refusal at its declaration.
module Grizzle.Edsl.Type

import Data.List
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Ice
import Grizzle.Desc.Ast
import Grizzle.Regex.Ir
import Grizzle.Edsl.Regex
import Grizzle.Edsl.Macro

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Building in Outcome

||| Both, combined.
export
lift2 : (a -> b -> c) -> Outcome a -> Outcome b -> Outcome c
lift2 f x y = mapOutcome (\(u, v) => f u v) (both x y)

||| Applies a built function to a built argument, every refusal of both kept.
export
apO : Outcome (a -> b) -> Outcome a -> Outcome b
apO f x = mapOutcome (\(g, y) => g y) (both f x)

export infixl 4 <**>

export
(<**>) : Outcome (a -> b) -> Outcome a -> Outcome b
(<**>) = apO

export
lift3 : (a -> b -> c -> d) -> Outcome a -> Outcome b -> Outcome c -> Outcome d
lift3 f x y z = lift2 (\u, (v, w) => f u v w) x (both y z)

||| Every element built, every refusal kept.
export
gatherNE : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
gatherNE f (MkNonEmpty x xs) = lift2 MkNonEmpty (f x) (gatherAll f xs)

||| A refusal at a declaration.
export
refuseAt : DeclPath -> RefusalKind -> Outcome a
refuseAt at k = Refused (MkNonEmpty (MkRefusal (InDeclaration at) k) [])

-- The first name a list holds twice.
firstTwice : Eq a => List a -> Lookup a
firstTwice [] = Missing
firstTwice (n :: ns) = if elem n ns then Found n else firstTwice ns

||| Names refused at the declaration if one stands twice (a program's parameters and read-backs, a side's terms).
export
distinctAttributes : DeclPath -> List String -> Outcome ()
distinctAttributes at names = case firstTwice names of
  Missing => Done ()
  Found n => refuseAt at (DuplicateAttribute (declName at) n)

||| An author's name, refused at its declaration if empty (`what` names its bearer with its article: "a relation",
||| "an attribute").
export
nameOf : DeclPath -> (what : NameBearer) -> String -> Outcome Name
nameOf at what s = case mkName s of
  IsName n => Done n
  EmptyName => refuseAt at (NothingGiven (NameOfBearer what))

||| An author's integer, refused at its declaration outside the format's range.
export
safeOf : DeclPath -> (what : LiteralSite) -> Integer -> Outcome SafeInt
safeOf at what n = case mkSafeInt n of
  IsSafeInt i => Done i
  OutOfRange => refuseAt at (InvalidLiteral what (IntegerOutsideSafeRange n))

-- A 32-bit integer as the description's integer: every one is in its safe range, so a refusal is the writer's bug.
safe32 : Integer -> Outcome SafeInt
safe32 n = case mkSafeInt n of
  IsSafeInt i => Done i
  OutOfRange => Internal (MkIce InEdsl (Unadmitted (AdmittedRange WholeInstallation)))

export
safeBits32 : Bits32 -> Outcome SafeInt
safeBits32 b = safe32 (cast b)

export
safeInt32 : Int32 -> Outcome SafeInt
safeInt32 i = safe32 (cast i)

-- ---------------------------------------------------------------------------------------------------------------
-- Named types as reach finds them

||| A named type's description node.
public export
data TypeNode : Type where
  NodeRefinement : RefinementDesc -> TypeNode
  NodeEnumeration : EnumerationDesc -> TypeNode
  NodeSum : SumTypeDesc -> TypeNode

||| A declared type, as a description reaches it: its qualified name (the layer it is placed in and its name), its kind,
||| its description, and the types its own declaration reaches (a refinement's base, a sum's arms).
public export
record TypeDecl where
  constructor MkTypeDecl
  typeQual : QualName
  typeKind : DeclKind
  typeNode : Outcome TypeNode
  typeReaches : List TypeDecl

-- ---------------------------------------------------------------------------------------------------------------
-- Attribute types

||| The types a range is over: PostgreSQL 19's built-in range types' subtypes.
public export
data RangeEndpoint : RangeBase -> Type where
  OverInt4 : RangeEndpoint RangeInt4
  OverInt8 : RangeEndpoint RangeInt8
  OverNumeric : RangeEndpoint RangeNumeric
  OverDate : RangeEndpoint RangeDate
  OverTimestamp : RangeEndpoint RangeTimestamp

||| Which values of an enumerated type an attribute holds: every one, or some (at least one).
public export
data EnumOnly : Type where
  EveryValue : EnumOnly
  OnlyValues : NonEmpty String -> EnumOnly

mutual
  ||| An attribute's type: the `Ty` its heading states, refined by what the description holds beside it.
  public export
  data FieldType : Ty -> Type where
    FBool : FieldType EBool
    FInt2 : FieldType EInt2
    FInt4 : FieldType EInt4
    FInt8 : FieldType EInt8
    FNatural : FieldType ENatural
    FFloat4 : FieldType EFloat4
    FFloat8 : FieldType EFloat8
    FMoney : FieldType EMoney
    FDate : FieldType EDate
    FTimestamp : FieldType ETimestamp
    FUuid : FieldType EUuid
    ||| A bytea within the byte bound, any bytes or a valid UTF-8 encoding, stored exactly as given.
    FBytea : (bytes : MaxBytes) -> (content : ByteContent) -> FieldType EBytea
    FSha256 : FieldType ESha256
    FInet : FieldType EInet
    FCidr : FieldType ECidr
    ||| numeric with no typmod: every numeric value.
    FNumeric : FieldType (ENumeric NumericAny)
    ||| A numeric holding only integers, of any size.
    FIntegral : FieldType (ENumeric NumericIntegral)
    ||| numeric(precision, scale).
    FNumericFixed : (p : Bits32) -> (s : Int32) -> {auto 0 ok : validTypmod p s = True} -> FieldType (ENumeric (NumericFixed p s ok))
    ||| Text matching every pattern (each a `regex`), within the byte bound; NFC always.
    FText : (patterns : List Pattern) -> (bytes : MaxBytes) -> FieldType EText
    FRange : RangeEndpoint b -> FieldType (ERange b)
    FVector : (dims : Bits32) -> {auto 0 ok : validDims dims = True} -> FieldType (EVector dims ok)
    FSearch : (config : SearchConfig) -> FieldType (ESearch config)
    ||| A refinement type, by its declaration.
    FRefinement : {0 b : Ty} -> Refinement q b -> FieldType (ERefinement q)
    ||| A sum type, by its declaration.
    FSum : SumType q -> FieldType (ESum q)
    ||| An enumerated type's values (every one, or some), by its declaration.
    FEnum : {0 vs : List String} -> Enumeration q st vs -> EnumOnly -> FieldType (EEnum q st)
    ||| A set of an enumerated type's values.
    FSet : {0 st : OrderState} -> {0 vs : List String} -> Enumeration q st vs -> FieldType (ESet q)

  ||| A refinement type `{ x : base | check }`: its base type (the literals it takes are the base's), and its
  ||| declaration.
  public export
  record Refinement (0 q : QualName) (0 b : Ty) where
    constructor MkRefinementDecl
    refinementBase : FieldType b
    refinementDecl : TypeDecl

  ||| An enumerated type, its values `vs` as written (ordered or unordered `st`).
  public export
  record Enumeration (0 q : QualName) (0 st : OrderState) (0 vs : List String) where
    constructor MkEnumerationDecl
    enumerationDecl : TypeDecl

  ||| A sum type: one of its arms, each its tag and attributes.
  public export
  record SumType (0 q : QualName) where
    constructor MkSumTypeDecl
    sumDecl : TypeDecl

||| An attribute type of some `Ty`: an element of a list of attributes whose types differ.
public export
data AnyType : Type where
  MkAnyType : FieldType t -> AnyType

||| The named types a field type reaches: its own declaration, if it is one.
export
typeDecls : FieldType t -> List TypeDecl
typeDecls (FRefinement r) = [refinementDecl r]
typeDecls (FSum s) = [sumDecl s]
typeDecls (FEnum e _) = [enumerationDecl e]
typeDecls (FSet e) = [enumerationDecl e]
typeDecls _ = []

-- The TypeScript API's scalar types, by its names.

public export
bool : FieldType EBool
bool = FBool

public export
int2 : FieldType EInt2
int2 = FInt2

public export
int4 : FieldType EInt4
int4 = FInt4

public export
int8 : FieldType EInt8
int8 = FInt8

public export
natural : FieldType ENatural
natural = FNatural

public export
float4 : FieldType EFloat4
float4 = FFloat4

public export
float8 : FieldType EFloat8
float8 = FFloat8

public export
money : FieldType EMoney
money = FMoney

public export
date : FieldType EDate
date = FDate

public export
timestamp : FieldType ETimestamp
timestamp = FTimestamp

public export
uuid : FieldType EUuid
uuid = FUuid

public export
sha256 : FieldType ESha256
sha256 = FSha256

public export
inet : FieldType EInet
inet = FInet

public export
cidr : FieldType ECidr
cidr = FCidr

||| numeric with no typmod, which holds every numeric value.
public export
numeric : FieldType (ENumeric NumericAny)
numeric = FNumeric

||| numeric holding only integers, of any size.
public export
integral : FieldType (ENumeric NumericIntegral)
integral = FIntegral

||| numeric(precision, scale), within PostgreSQL's typmod bounds by proof.
public export
numericOf : (p : Bits32) -> (s : Int32) -> {auto 0 ok : validTypmod p s = True} -> FieldType (ENumeric (NumericFixed p s ok))
numericOf p s = FNumericFixed p s

public export
range : RangeEndpoint b -> FieldType (ERange b)
range = FRange

||| A vector of `dims` dimensions, within pgvector's bound by proof.
public export
vector : (dims : Bits32) -> {auto 0 ok : validDims dims = True} -> FieldType (EVector dims ok)
vector dims = FVector dims

public export
search : (config : SearchConfig) -> FieldType (ESearch config)
search = FSearch

||| Text types: any text, by byte bound, matching a pattern, or both. Every text is NFC.
namespace Str
  public export
  anyText : FieldType EText
  anyText = FText [] NoMaxBytes

  ||| `Str.bytes 200`: text of at most 200 UTF-8 bytes.
  public export
  bytes : Nat -> FieldType EText
  bytes n = FText [] (AtMostBytes n)

  ||| `Str.matching (regex "^i_[0-9a-z]{1,32}$")`.
  public export
  matching : Pattern -> FieldType EText
  matching p = FText [p] NoMaxBytes

  public export
  matchingWithin : Pattern -> Nat -> FieldType EText
  matchingWithin p n = FText [p] (AtMostBytes n)

||| Byte strings: any bytes, any bytes within a byte bound, or a valid UTF-8 encoding within one.
namespace Bytea
  public export
  anyBytes : FieldType EBytea
  anyBytes = FBytea NoMaxBytes ContentOpaque

  public export
  bytes : Nat -> FieldType EBytea
  bytes n = FBytea (AtMostBytes n) ContentOpaque

  public export
  utf8 : Nat -> FieldType EBytea
  utf8 n = FBytea (AtMostBytes n) ContentUtf8

||| The description's patterns: each pattern's source, read as the description's reader reads it (under either flag),
||| and its flags; a source the reader refuses is refused here, at the type's declaration.
export
patternDescs : DeclPath -> List Pattern -> Outcome (List PatternDesc)
patternDescs at = gatherAll one
  where
    one : Pattern -> Outcome PatternDesc
    one p = case checkBool (isSourceText (source p)) of
      IsTrue ok => Done (Grizzle.Desc.Ast.MkPattern (MkPatternSource (source p) ok) (flags p))
      IsFalse no => refuseAt at (PatternRefused (source p) (sourceFault (source p) no))

export
boundDesc : DeclPath -> MaxBytes -> Outcome ByteBoundDesc
boundDesc _ NoMaxBytes = Done BytesUnbounded
boundDesc at (AtMostBytes n) = mapOutcome BytesAtMost (safeOf at LiteralByteBound (natToInteger n))

subsetDesc : DeclPath -> EnumOnly -> Outcome EnumSubsetDesc
subsetDesc _ EveryValue = Done SubsetEvery
subsetDesc at (OnlyValues vs) = mapOutcome SubsetSome (gatherNE (nameOf at BearsEnumeratedValue) vs)

endpointDesc : RangeEndpoint b -> TypeDesc
endpointDesc OverInt4 = TypeScalar ScalarInt4
endpointDesc OverInt8 = TypeScalar ScalarInt8
endpointDesc OverNumeric = TypeNumeric PrecisionAny
endpointDesc OverDate = TypeScalar ScalarDate
endpointDesc OverTimestamp = TypeScalar ScalarTimestamp

declNameOf : DeclPath -> TypeDecl -> Outcome Name
declNameOf at d = nameOf at BearsNamedType (name (typeQual d)).userNameText

||| The description of an attribute type; `at` is the declaration it stands in, where its refusals are reported.
export
typeDesc : DeclPath -> FieldType t -> Outcome TypeDesc
typeDesc _ FBool = Done (TypeScalar ScalarBool)
typeDesc _ FInt2 = Done (TypeScalar ScalarInt2)
typeDesc _ FInt4 = Done (TypeScalar ScalarInt4)
typeDesc _ FInt8 = Done (TypeScalar ScalarInt8)
typeDesc _ FNatural = Done (TypeScalar ScalarNatural)
typeDesc _ FFloat4 = Done (TypeScalar ScalarFloat4)
typeDesc _ FFloat8 = Done (TypeScalar ScalarFloat8)
typeDesc _ FMoney = Done (TypeScalar ScalarMoney)
typeDesc _ FDate = Done (TypeScalar ScalarDate)
typeDesc _ FTimestamp = Done (TypeScalar ScalarTimestamp)
typeDesc _ FUuid = Done (TypeScalar ScalarUuid)
typeDesc at (FBytea bytes content) = mapOutcome (\b => TypeBytea b content) (boundDesc at bytes)
typeDesc _ FSha256 = Done (TypeScalar ScalarSha256)
typeDesc _ FInet = Done (TypeScalar ScalarInet)
typeDesc _ FCidr = Done (TypeScalar ScalarCidr)
typeDesc _ FNumeric = Done (TypeNumeric PrecisionAny)
typeDesc _ FIntegral = Done (TypeNumeric PrecisionIntegral)
typeDesc _ (FNumericFixed p s) = lift2 (\dp, ds => TypeNumeric (PrecisionFixed dp ds)) (safeBits32 p) (safeInt32 s)
<<<<<<< 54e92009e35794fd20c088d53537146b011776c1:compiler/src/Grizzle/Edsl/Type.idr
typeDesc at (FText ps bytes) = mapOutcome (TypeText (patternDescs ps)) (boundDesc at bytes)
typeDesc _ (FRange e) = Done (TypeRange AnyExtent (endpointDesc e))
=======
typeDesc at (FText ps bytes) = lift2 TypeText (patternDescs at ps) (boundDesc at bytes)
typeDesc _ (FRange e) = Done (TypeRange (endpointDesc e))
>>>>>>> 11c448151cafbcaf08ee0862f5bf6e790b593101:compiler/edsl/src/Grizzle/Edsl/Type.idr
typeDesc _ (FVector d) = mapOutcome TypeVector (safeBits32 d)
typeDesc _ (FSearch c) = Done (TypeSearch c)
typeDesc at (FRefinement r) = mapOutcome TypeRefinement (declNameOf at (refinementDecl r))
typeDesc at (FSum s) = mapOutcome TypeSum (declNameOf at (sumDecl s))
typeDesc at (FEnum e only) = lift2 TypeEnum (declNameOf at (enumerationDecl e)) (subsetDesc at only)
typeDesc at (FSet e) = mapOutcome TypeSet (declNameOf at (enumerationDecl e))

||| An attribute of a sum arm, a claims record, a parameter list or a stated heading: its name and type.
export
attributeDesc : DeclPath -> String -> FieldType t -> Outcome AttributeDesc
attributeDesc at s t = lift2 MkAttribute (nameOf at BearsAttribute s) (typeDesc at t)

-- ---------------------------------------------------------------------------------------------------------------
-- A heading's attributes with their description types

||| One `FieldType` per attribute of a heading, in its order: a parameter list, a claims record, a function's arguments
||| or tuples, a relation parameter's heading. Indexed by the heading's attributes, so a type can only refine the
||| `Ty` the heading states, and the names are the heading's, distinct by its proof. Written as a list:
||| `[Str.bytes 200, int4]`.
public export
data TypeSpecs : List Attr -> Type where
  Nil : TypeSpecs []
  (::) : FieldType t -> TypeSpecs as -> TypeSpecs (MkAttr nm t :: as)

||| The attributes, as the description states them, in the heading's order.
export
attributeDescs : DeclPath -> {as : List Attr} -> TypeSpecs as -> Outcome (List AttributeDesc)
attributeDescs _ [] = Done []
attributeDescs at {as = MkAttr nm _ :: _} (t :: rest) =
  lift2 (::) (attributeDesc at nm t) (attributeDescs at rest)

||| The same, for a non-empty heading.
export
attributeDescsNE :
  DeclPath -> {a : Attr} -> {as : List Attr} -> TypeSpecs (a :: as) -> Outcome (NonEmpty AttributeDesc)
attributeDescsNE at {a = MkAttr nm _} (t :: rest) =
  lift2 MkNonEmpty (attributeDesc at nm t) (attributeDescs at rest)

||| The named types a heading's types reach.
export
specsTypes : TypeSpecs as -> List TypeDecl
specsTypes [] = []
specsTypes (t :: rest) = typeDecls t ++ specsTypes rest
