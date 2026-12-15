||| The Idris API's attribute types and the description's names. `FieldType t` refines the `ScalarTy` (the type index) a
||| heading states with what the description holds beside it (a text's patterns and byte bound, a numeric's typmod, a
||| refinement's name); `typeDesc` is its one description.
|||
||| Names and integers an author writes are checked when the description is built (`nameOf`, `safeOf`): Idris checks a
||| `{default}` proof once, at its definition, so a caller's literal cannot be proved there, and `auto` is not used.
||| Every builder returns `Outcome`, the engine's one result type, so the Idris writer reports every refusal at its
||| declaration and defines no result type of its own.
module Grizzle.Edsl.Type

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Regex.Ir
import Grizzle.Edsl.Regex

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
firstTwice : List String -> Lookup String
firstTwice [] = Missing
firstTwice (n :: ns) = if elem n ns then Found n else firstTwice ns

||| Names refused at the declaration if one stands twice (a program's parameters and read-backs; a heading's are
||| distinct by its proof).
export
distinctAttributes : DeclPath -> List String -> Outcome ()
distinctAttributes at names = case firstTwice names of
  Missing => Done ()
  Found n => refuseAt at (DuplicateAttribute (declName at) n)

||| An author's name, refused at its declaration if empty (`what` names its bearer with its article: "a relation",
||| "an attribute").
export
nameOf : DeclPath -> (what : String) -> String -> Outcome Name
nameOf at what s = case mkName s of
  IsName n => Done n
  EmptyName => refuseAt at (NothingGiven ("the name of " ++ what))

||| An author's integer, refused at its declaration outside the format's range.
export
safeOf : DeclPath -> (what : String) -> Integer -> Outcome SafeInt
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
-- Attribute types

||| The types a range is over: PostgreSQL 19's built-in range types' subtypes.
public export
data RangeEndpoint : ScalarTy -> Type where
  OverInt4 : RangeEndpoint TyInt4
  OverInt8 : RangeEndpoint TyInt8
  OverNumeric : RangeEndpoint (TyNumeric NumericAny)
  OverDate : RangeEndpoint TyDate
  OverTimestamp : RangeEndpoint TyTimestamp

||| Which values of an enumerated type an attribute holds: every one, or some (at least one).
public export
data EnumOnly : Type where
  EveryValue : EnumOnly
  OnlyValues : NonEmpty String -> EnumOnly

||| An attribute's type: the `ScalarTy` its heading states, refined by what the description holds beside it.
public export
data FieldType : ScalarTy -> Type where
  FBool : FieldType TyBool
  FInt2 : FieldType TyInt2
  FInt4 : FieldType TyInt4
  FInt8 : FieldType TyInt8
  FNatural : FieldType TyNatural
  FFloat4 : FieldType TyFloat4
  FFloat8 : FieldType TyFloat8
  FMoney : FieldType TyMoney
  FDate : FieldType TyDate
  FTimestamp : FieldType TyTimestamp
  FUuid : FieldType TyUuid
  ||| A bytea within the byte bound, any bytes or a valid UTF-8 encoding, stored exactly as given.
  FBytea : (bytes : MaxBytes) -> (content : ByteContent) -> FieldType TyBytea
  FSha256 : FieldType TySha256
  FInet : FieldType TyInet
  FCidr : FieldType TyCidr
  ||| numeric with no typmod: every numeric value.
  FNumeric : FieldType (TyNumeric NumericAny)
  ||| A numeric holding only integers, of any size (the TypeScript API's `g.integral`).
  FIntegral : FieldType (TyNumeric NumericIntegral)
  ||| numeric(precision, scale).
  FNumericFixed : (p : Bits32) -> (s : Int32) -> {auto 0 ok : validTypmod p s = True} -> FieldType (TyNumeric (NumericFixed p s ok))
  ||| Text matching every pattern (each a `regexLit`), within the byte bound; NFC always.
  FText : (patterns : List Pattern) -> (bytes : MaxBytes) -> FieldType TyText
  FRange : RangeEndpoint t -> FieldType (TyRange t)
  FVector : (dims : Bits32) -> {auto 0 ok : validDims dims = True} -> FieldType (TyVector dims ok)
  FSearch : (config : SearchConfig) -> FieldType (TySearch config)
  ||| A refinement, sum or enumerated type, or a set of an enumerated type's values, by its qualified name; the
  ||| description names it by its name alone (names are unique per kind across a description).
  FRefinement : (q : QualName) -> FieldType (TyRefinement q)
  FSum : (q : QualName) -> FieldType (TySum q)
  FEnum : (q : QualName) -> (st : OrderState) -> (only : EnumOnly) -> FieldType (TyEnum q st)
  FSet : (q : QualName) -> FieldType (TySet q)

||| An attribute type of some `ScalarTy`: an element of a list of attributes whose types differ.
public export
data AnyType : Type where
  MkAnyType : FieldType t -> AnyType

||| Any text (NFC).
public export
anyText : FieldType TyText
anyText = FText [] NoMaxBytes

||| `textBytes 200`: text of at most 200 UTF-8 bytes.
public export
textBytes : Nat -> FieldType TyText
textBytes n = FText [] (AtMostBytes n)

||| The description's patterns: each pattern's source and flags.
export
patternDescs : List Pattern -> List PatternDesc
patternDescs [] = []
patternDescs (p :: ps) = Grizzle.Desc.Ast.MkPattern (source p) (flags p) :: patternDescs ps

boundDesc : DeclPath -> MaxBytes -> Outcome ByteBoundDesc
boundDesc _ NoMaxBytes = Done BytesUnbounded
boundDesc at (AtMostBytes n) = mapOutcome BytesAtMost (safeOf at "a text's byte bound" (natToInteger n))

qualDesc : DeclPath -> String -> QualName -> Outcome Name
qualDesc at what q = nameOf at what (name q)

subsetDesc : DeclPath -> EnumOnly -> Outcome EnumSubsetDesc
subsetDesc _ EveryValue = Done SubsetEvery
subsetDesc at (OnlyValues vs) = mapOutcome SubsetSome (gatherNE (nameOf at "an enumerated type's value") vs)

endpointDesc : RangeEndpoint t -> TypeDesc
endpointDesc OverInt4 = TypeScalar ScalarInt4
endpointDesc OverInt8 = TypeScalar ScalarInt8
endpointDesc OverNumeric = TypeNumeric PrecisionAny
endpointDesc OverDate = TypeScalar ScalarDate
endpointDesc OverTimestamp = TypeScalar ScalarTimestamp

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
typeDesc at (FText ps bytes) = mapOutcome (TypeText (patternDescs ps)) (boundDesc at bytes)
typeDesc _ (FRange e) = Done (TypeRange (endpointDesc e))
typeDesc _ (FVector d) = mapOutcome TypeVector (safeBits32 d)
typeDesc _ (FSearch c) = Done (TypeSearch c)
typeDesc at (FRefinement q) = mapOutcome TypeRefinement (qualDesc at "a refinement type" q)
typeDesc at (FSum q) = mapOutcome TypeSum (qualDesc at "a sum type" q)
typeDesc at (FEnum q _ only) = lift2 TypeEnum (qualDesc at "an enumerated type" q) (subsetDesc at only)
typeDesc at (FSet q) = mapOutcome TypeSet (qualDesc at "an enumerated type" q)

||| An attribute of a sum arm, a claims record, a parameter list or a stated heading: its name and type.
export
attributeDesc : DeclPath -> String -> FieldType t -> Outcome AttributeDesc
attributeDesc at s t = lift2 MkAttribute (nameOf at "an attribute" s) (typeDesc at t)

-- ---------------------------------------------------------------------------------------------------------------
-- A heading's attributes with their description types

||| One `FieldType` per attribute of a heading, in its order: a parameter list, a claims declaration, a derived
||| relation's or a relation parameter's heading. Indexed by the heading's attributes, so a type can only refine the
||| `ScalarTy` the heading states, and the names are the heading's, distinct by its proof.
public export
data TypeSpecs : List Attribute -> Type where
  NoTypes : TypeSpecs []
  TypeSpec : FieldType t -> TypeSpecs as -> TypeSpecs (MkAttribute nm t :: as)

export infixr 5 &&:

||| `FInt4 &&: anyText &&: NoTypes`.
public export
(&&:) : FieldType t -> TypeSpecs as -> TypeSpecs (MkAttribute nm t :: as)
(&&:) = TypeSpec

||| The attributes, as the description states them, in the heading's order.
export
attributeDescs : DeclPath -> {as : List Attribute} -> TypeSpecs as -> Outcome (List AttributeDesc)
attributeDescs _ NoTypes = Done []
attributeDescs at {as = MkAttribute nm _ :: _} (TypeSpec t rest) =
  lift2 (::) (attributeDesc at nm t) (attributeDescs at rest)

||| The same, for a non-empty heading.
export
attributeDescsNE :
  DeclPath -> {a : Attribute} -> {as : List Attribute} -> TypeSpecs (a :: as) -> Outcome (NonEmpty AttributeDesc)
attributeDescsNE at {a = MkAttribute nm _} (TypeSpec t rest) =
  lift2 MkNonEmpty (attributeDesc at nm t) (attributeDescs at rest)

||| A heading's attributes that must be at least one (`what` names the heading for the refusal).
export
nonEmptyAttributes : DeclPath -> (what : String) -> {as : List Attribute} -> TypeSpecs as -> Outcome (NonEmpty AttributeDesc)
nonEmptyAttributes at what NoTypes = refuseAt at (NothingGiven what)
nonEmptyAttributes at _ ts@(TypeSpec _ _) = attributeDescsNE at ts
