<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The strict reader of the compile input: it reads a parsed value node by node,
||| then writes the canonical value of what it read (`Grizzle.Desc.Encode`) and requires it to equal its input, so every
||| rule of the canonical form (members exactly the node's, sets sorted without duplicates, `schemas` in its one order,
||| integers canonical) is held by one writer, never restated here. What the writer cannot restate is checked here: an
||| unknown format or version (`GZ0002`), a missing or mistyped member, an unknown kind, an empty NonEmpty array, an
||| empty name, a malformed literal or path, a layer its root does not reach or a base naming no
||| earlier layer, and a span naming no node or no file (`GZ0001`). Each refusal names the JSON path of its node.
|||
||| The text's own canonicity (no whitespace, member order, string escapes, NFC, safe integers) is Grizzle.Json's
||| `readCanonical`, which the command line's request and `decodeInputBytes` read through.
|||
||| Cost: one pass over the value, one canonical write of it (Grizzle.Desc.Encode's bound) and one parallel walk.
module Grizzle.Desc.Decode

import Data.List
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The reader of the compile input: the envelope's format and version first (`GZ0002` for another), then every node of
||| the description and its sidecars read from their specs by the one decoder (Grizzle.Desc.Wire.Read), each refusal a
||| closed fault at the JSON path of its node (`GZ0001`). What the specs do not state is checked here: the layers'
||| structure (names distinct, each base an earlier layer, the root the last layer and reaching every layer) and every
||| span naming a node of the description and a file of `files`, ascending by node.
|||
||| The text's own canonicity (no whitespace, member order, string escapes, NFC, safe integers) is Grizzle.Json's
||| `readCanonical`, which `decodeInputBytes` reads through. A value the specs accept is written back by the canonical
||| writer and compared with its input, so the layer order (which no spec states) is held too.
module Grizzle.Desc.Decode

import Data.List
import Data.Fin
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
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Base.Bytes
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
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
import Grizzle.Desc.Spec
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Read
import Grizzle.Desc.Wire.Spec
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

%default total

------------------------------------------------------------------------------------------------------------------------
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
-- Faults
------------------------------------------------------------------------------------------------------------------------

||| Why a compile input is none: a node no node of its spec, or a fact across nodes the specs cannot state.
public export
data DescFault : Type where
  ||| A node of the description or a sidecar, refused by its spec.
  InNode : WireFault -> DescFault
  ||| Another format than `grizzle.desc` (GZ0002).
  WrongFormat : (found : String) -> DescFault
  ||| Another version than this reader's (GZ0002).
  WrongVersion : (found : Integer) -> DescFault
  ||| Layers that make no stack (Grizzle.Desc.Ast.LayerFault): a repeated name, a base naming no earlier layer, a layer
  ||| the root does not reach, layers out of their one order.
  InLayers : LayerFault -> DescFault
  ||| The root naming another layer than the last.
  RootNotLast : (last : Name) -> DescFault
  ||| A span naming no node of the description, which has `nodes`.
  SpanNodeOutside : (nodes : Nat) -> DescFault
  ||| A span naming no file of `files`, which has `files`.
  SpanFileOutside : (files : Nat) -> DescFault
  ||| A span not after the span before it.
  SpansNotAscending : DescFault

faultCode : DescFault -> ReadCode
faultCode (WrongFormat _) = UnknownFormat
faultCode (WrongVersion _) = UnknownFormat
faultCode _ = NonCanonical

quoted : List String -> String
quoted ts = fastConcat (intersperse ", " (map quoteJson ts))

refinedText : RefinedText -> String
refinedText IntegerDigits = "an integer's digits"
refinedText DecimalDigits = "a decimal's digits"
refinedText ProjectPathText = "a path from the project root"
refinedText DigestHexText = "a digest's 64 lowercase hexadecimal digits"
refinedText SeparatorText = "one Unicode scalar value but U+0000"

wireMessage : WireFault -> String
wireMessage NotObject = "is not an object"
wireMessage NotArray = "is not an array"
wireMessage NotText = "is not a string"
wireMessage NotInteger = "is not an integer"
wireMessage NotBoolean = "is not a boolean"
wireMessage (MissingMember m) = "has no member " ++ m
wireMessage (ExtraMember m) = "is a member the node does not have: " ++ m
wireMessage (UnknownKind k arms) = "is not a kind of this node: " ++ quoteJson k ++ " (its kinds: " ++ quoted arms ++ ")"
wireMessage (UnknownWord w ws) = "is not one of its words: " ++ quoteJson w ++ " (its words: " ++ quoted ws ++ ")"
wireMessage EmptyName = "is an empty name"
wireMessage OutsideSafeRange = "is outside the safe integer range"
wireMessage NotPositive = "is not at least 1"
wireMessage Negative = "is negative"
wireMessage (Malformed r) = "is not " ++ refinedText r
wireMessage InvalidPatternFlags = "is not [\"u\"] or [\"s\",\"u\"]"
wireMessage EmptyNonEmpty = "is empty, a NonEmpty array"
wireMessage SetOutOfOrder = "is before the element before it, in a set"
wireMessage SetRepeats = "repeats the element before it, in a set"
wireMessage (TupleArity k n) = "holds " ++ show n ++ " values for a heading of " ++ show k
wireMessage NameRepeated = "names an attribute the attribute before it names"

||| A fault's message, written once, here at the boundary.
faultMessage : DescFault -> String
faultMessage (InNode w) = wireMessage w
faultMessage (WrongFormat f) = "is not " ++ formatName ++ ": " ++ f
faultMessage (WrongVersion _) = "is not version " ++ show formatVersion
faultMessage (InLayers (LayerRepeated _ n)) = "names a second layer " ++ n.text
faultMessage (InLayers (BaseNotEarlier _ _ n)) = "names no earlier layer: " ++ n.text
faultMessage (RootNotLast n) = "is not the last layer, " ++ n.text
faultMessage (InLayers (LayerUnreached _ n)) = "is a layer the root does not reach: " ++ n.text
faultMessage (SpanNodeOutside n) = "names no node of the description, which has " ++ show n
faultMessage (SpanFileOutside n) = "names no file of files, which has " ++ show n
faultMessage SpansNotAscending = "is not after the span before it"
faultMessage (InLayers LayersOutOfOrder) = "is not in its one order: each layer after its bases, the least name first among those that may come next"
faultMessage (InLayers BasesMisnamed) = "names bases other than the layers their names name"

------------------------------------------------------------------------------------------------------------------------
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
-- The reading result
------------------------------------------------------------------------------------------------------------------------

||| A compile input read, or why its text is none (Grizzle.Json's Unreadable: its code, the JSON path of the first
||| offending node, relative to the compile input, and a message).
public export
data DescRead = Decoded CompileInput | NotDecoded Unreadable

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A reversed path: the innermost segment first, so a segment is added in O(1).
Here : Type
Here = List JsonSegment

data Reading : Type -> Type where
  Got : a -> Reading a
  Bad : JsonPath -> String -> Reading a

Functor Reading where
  map f (Got x) = Got (f x)
  map _ (Bad p m) = Bad p m

||| Whether path `p` comes before path `q` in the text: an ancestor first, then siblings in canonical order (members
||| by name, elements by position).
before : JsonPath -> JsonPath -> Bool
before [] _ = True
before _ [] = False
before (AtKey a :: p) (AtKey b :: q) = if a == b then before p q else a < b
before (AtIndex a :: p) (AtIndex b :: q) = if a == b then before p q else a < b
before _ _ = True

||| Reading a node's members together refuses at the first offending one in the text, whatever order the node's
||| constructor takes them in.
Applicative Reading where
  pure = Got
  Got f <*> Got x = Got (f x)
  Got _ <*> Bad p m = Bad p m
  Bad p m <*> Got _ = Bad p m
  Bad p m <*> Bad q n = if before q p then Bad q n else Bad p m

Monad Reading where
  Got x >>= f = f x
  Bad p m >>= _ = Bad p m

bad : Here -> String -> Reading a
bad h m = Bad (reverse h) m

-- The fuel of a reading: the value's depth, so a decoder of a recursive node never runs out (each nested read takes
-- one more). `deep` is the refusal of a reading that would, which no value of depth `fuel` reaches.
mutual
  depth : Json -> Nat
  depth (JObject ms) = S (membersDepth ms)
  depth (JArray js) = S (elementsDepth js)
  depth _ = 1

  membersDepth : List (String, Json) -> Nat
  membersDepth [] = Z
  membersDepth ((_, j) :: ms) = max (depth j) (membersDepth ms)

  elementsDepth : List Json -> Nat
  elementsDepth [] = Z
  elementsDepth (j :: js) = max (depth j) (elementsDepth js)

deep : Here -> Reading a
deep h = bad h "nested deeper than the value holds (internal: the reader's fuel is the value's depth)"

------------------------------------------------------------------------------------------------------------------------
-- Leaves
------------------------------------------------------------------------------------------------------------------------

Obj : Type
Obj = List (String, Json)

object : Here -> Json -> Reading Obj
object _ (JObject ms) = Got ms
object h _ = bad h "not an object"

member : Here -> Obj -> String -> Reading Json
member h [] k = bad h ("has no member " ++ k)
member h ((k', j) :: ms) k = if k == k' then Got j else member h ms k

||| The member `k` of an object, read at its own path.
field : Obj -> Here -> String -> (Here -> Json -> Reading a) -> Reading a
field ms h k f = do
  j <- member h ms k
  f (AtKey k :: h) j

string : Here -> Json -> Reading String
string h (JString s) = Got s
string h _ = bad h "not a string"

name : Here -> Json -> Reading Name
name h j = do
  s <- string h j
  case mkName s of
    IsName n => Got n
    EmptyName => bad h "is an empty name"

safeInt : Here -> Json -> Reading SafeInt
safeInt h (JInt n) = case mkSafeInt n of
  IsSafeInt i => Got i
  OutOfRange => bad h "is outside the safe integer range"
safeInt h _ = bad h "not an integer"

positiveInt : Here -> Json -> Reading PositiveInt
positiveInt h j = do
  i <- safeInt h j
  case mkPositiveInt i.value of
    IsPositiveInt p => Got p
    NotPositiveInt => bad h "is not at least 1"

nat : Here -> Json -> Reading Nat
nat h j = do
  i <- safeInt h j
  if i.value < 0 then bad h "is negative" else Got (integerToNat i.value)

bool : Here -> Json -> Reading Bool
bool _ (JBool b) = Got b
bool h _ = bad h "not a boolean"

||| One of a closed list of words, by its text.
word : List a -> (a -> String) -> Here -> Json -> Reading a
word cases text h j = do
  s <- string h j
  pick cases s
  where
    pick : List a -> String -> Reading a
    pick [] s = bad h ("is not one of its words: " ++ s)
    pick (c :: cs) s = if text c == s then Got c else pick cs s

integerText : Here -> Json -> Reading IntegerText
integerText h j = do
  s <- string h j
  case checkBool (isIntegerText s) of
    IsTrue prf => Got (MkIntegerText s prf)
    IsFalse _ => bad h "is not an integer's digits"

decimalText : Here -> Json -> Reading DecimalText
decimalText h j = do
  s <- string h j
  case checkBool (isDecimalText s) of
    IsTrue prf => Got (MkDecimalText s prf)
    IsFalse _ => bad h "is not a decimal's digits"

projectPath : Here -> Json -> Reading ProjectPath
projectPath h j = do
  s <- string h j
  case checkBool (isProjectPath s) of
    IsTrue prf => Got (MkProjectPath s prf)
    IsFalse _ => bad h "is not a path from the project root"

elements : (Here -> Json -> Reading a) -> Here -> Json -> Reading (List a)
elements f h (JArray js) = go 0 js
  where
    go : Nat -> List Json -> Reading (List a)
    go _ [] = Got []
    go i (j :: rest) = [| f (AtIndex i :: h) j :: go (S i) rest |]
elements _ h _ = bad h "not an array"

elementsNE : (Here -> Json -> Reading a) -> Here -> Json -> Reading (NonEmpty a)
elementsNE f h j = do
  xs <- elements f h j
  case xs of
    [] => bad h "is empty, a NonEmpty array"
    (x :: rest) => Got (MkNonEmpty x rest)

kindOf : Here -> Obj -> Reading String
kindOf h ms = field ms h "kind" string

unknownKind : Here -> String -> Reading a
unknownKind h k = bad (AtKey "kind" :: h) ("is not a kind of this node: " ++ k)

------------------------------------------------------------------------------------------------------------------------
-- 2.2 Types
------------------------------------------------------------------------------------------------------------------------

numericPrecision : Here -> Json -> Reading NumericPrecisionDesc
numericPrecision h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "any" => Got PrecisionAny
    "integral" => Got PrecisionIntegral
    "fixed" => [| PrecisionFixed (field ms h "precision" safeInt) (field ms h "scale" safeInt) |]
    _ => unknownKind h k

byteBound : Here -> Json -> Reading ByteBoundDesc
byteBound h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "unbounded" => Got BytesUnbounded
    "atMost" => BytesAtMost <$> field ms h "bytes" safeInt
    _ => unknownKind h k

byteContent : Here -> Json -> Reading ByteContent
byteContent h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "opaque" => Got ContentOpaque
    "utf8" => Got ContentUtf8
    _ => unknownKind h k

enumSubset : Here -> Json -> Reading EnumSubsetDesc
enumSubset h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "every" => Got SubsetEvery
    "some" => SubsetSome <$> field ms h "values" (elementsNE name)
    _ => unknownKind h k

scalarKind : String -> Lookup ScalarKind
scalarKind s = go scalarKinds
  where
    go : List ScalarKind -> Lookup ScalarKind
    go [] = Missing
    go (c :: cs) = if scalarKindText c == s then Found c else go cs

pattern : Here -> Json -> Reading PatternDesc
pattern h j = do
  ms <- object h j
  [| MkPattern (field ms h "source" string) (field ms h "flags" flags) |]
  where
    ||| The flags as a set of `s` and `u`: a flag twice, out of order or a missing `u` writes back otherwise, and is
    ||| refused there.
    flags : Here -> Json -> Reading PatternFlags
    flags h' j' = do
      fs <- elements (word ["s", "u"] id) h' j'
      Got (MkPatternFlags (elem "s" fs))

type : Nat -> Here -> Json -> Reading TypeDesc
type Z h _ = deep h
type (S f) h j = do
  ms <- object h j
  k <- kindOf h ms
  case scalarKind k of
    Found s => Got (TypeScalar s)
    Missing => case k of
      "numeric" => TypeNumeric <$> field ms h "precision" numericPrecision
      "text" => [| TypeText (field ms h "patterns" (elements pattern)) (field ms h "bytes" byteBound) |]
      "range" => TypeRange <$> field ms h "endpoint" (type f)
      "vector" => TypeVector <$> field ms h "dimensions" safeInt
      "bytea" => [| TypeBytea (field ms h "bytes" byteBound) (field ms h "content" byteContent) |]
      "search" => TypeSearch <$> field ms h "configuration" (word [SearchSimple, SearchEnglish] searchConfigText)
      "refinement" => TypeRefinement <$> field ms h "name" name
      "sum" => TypeSum <$> field ms h "name" name
      "enum" => [| TypeEnum (field ms h "name" name) (field ms h "only" enumSubset) |]
      "set" => TypeSet <$> field ms h "enumeration" name
      _ => unknownKind h k

attribute : Nat -> Here -> Json -> Reading AttributeDesc
attribute f h j = do
  ms <- object h j
  [| MkAttribute (field ms h "name" name) (field ms h "type" (type f)) |]

------------------------------------------------------------------------------------------------------------------------
-- 2.5 Expressions
------------------------------------------------------------------------------------------------------------------------

value : Nat -> Here -> Json -> Reading ValueDesc
value f h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "text" => ValueText <$> field ms h "text" string
    "integer" => ValueInteger <$> field ms h "integer" integerText
    "decimal" => ValueDecimal <$> field ms h "decimal" decimalText
    "boolean" => ValueBoolean <$> field ms h "boolean" bool
    "typed" => [| ValueTyped (field ms h "type" (type f)) (field ms h "text" string) |]
    _ => unknownKind h k

mutual
  expr : Nat -> Here -> Json -> Reading ExprDesc
  expr Z h _ = deep h
  expr (S f) h j = do
    ms <- object h j
    k <- kindOf h ms
    case k of
      "attribute" => [| ExprAttribute (field ms h "atom" nat) (field ms h "attribute" name) |]
      "outer" => ExprOuter <$> field ms h "attribute" name
      "param" => ExprParam <$> field ms h "name" name
      "claim" => [| ExprClaim (field ms h "claims" name) (field ms h "attribute" name) |]
      "value" => Got ExprValue
      "field" => ExprField <$> field ms h "attribute" name
      "row" => ExprRow <$> field ms h "attribute" name
      "input" => ExprInput <$> field ms h "attribute" name
      "output" => ExprOutput <$> field ms h "attribute" name
      "element" => Got ExprElement
      "elementAttribute" => ExprElementAttribute <$> field ms h "attribute" name
      "transactionTime" => Got ExprTransactionTime
      "literal" => ExprLiteral <$> field ms h "value" (value f)
      "compute" => [| ExprCompute (field ms h "fn" (word computeFns computeFnText)) (field ms h "args" (elements (expr f))) |]
      "compare" =>
        [| ExprCompare (field ms h "op" (word compareOps compareOpText)) (field ms h "left" (expr f))
                       (field ms h "right" (expr f)) |]
      "and" => ExprAnd <$> field ms h "args" (elementsNE (expr f))
      "or" => ExprOr <$> field ms h "args" (elementsNE (expr f))
      "not" => ExprNot <$> field ms h "arg" (expr f)
      "cond" =>
        [| ExprCond (field ms h "pred" (expr f)) (field ms h "whenTrue" (expr f)) (field ms h "whenFalse" (expr f)) |]
      "between" =>
        [| ExprBetween (field ms h "arg" (expr f)) (field ms h "low" (expr f)) (field ms h "high" (expr f)) |]
      "in" => [| ExprIn (field ms h "arg" (expr f)) (field ms h "values" (elementsNE (value f))) |]
      "cast" => [| ExprCast (field ms h "to" (type f)) (field ms h "arg" (expr f)) |]
      "semijoin" => [| ExprSemijoin (field ms h "source" (source f)) (field ms h "bindings" (elements (binding f))) |]
      "antijoin" => [| ExprAntijoin (field ms h "source" (source f)) (field ms h "bindings" (elements (binding f))) |]
      "call" => [| ExprCall (field ms h "function" name) (field ms h "args" (elements (argument f))) |]
      "constantAt" =>
        [| ExprConstantAt (field ms h "relation" name) (field ms h "attribute" name)
                          (field ms h "key" (elementsNE (expr f))) |]
      "constantHas" => [| ExprConstantHas (field ms h "relation" name) (field ms h "key" (elementsNE (expr f))) |]
      "sumTag" => ExprSumTag <$> field ms h "arg" (expr f)
      "sumAttribute" =>
        [| ExprSumAttribute (field ms h "arg" (expr f)) (field ms h "tag" name) (field ms h "attribute" name) |]
      "sumMake" =>
        [| ExprSumMake (field ms h "sum" name) (field ms h "tag" name) (field ms h "attributes" (elements (argument f))) |]
      "cases" => [| ExprCases (field ms h "subject" (expr f)) (field ms h "arms" (elementsNE (caseArm f))) |]
      _ => unknownKind h k

  binding : Nat -> Here -> Json -> Reading BindingDesc
  binding f h j = do
    ms <- object h j
    [| MkBinding (field ms h "attribute" name) (field ms h "value" (expr f)) |]

  argument : Nat -> Here -> Json -> Reading ArgumentDesc
  argument f h j = do
    ms <- object h j
    [| MkArgument (field ms h "name" name) (field ms h "value" (expr f)) |]

  caseArm : Nat -> Here -> Json -> Reading CaseArmDesc
  caseArm f h j = do
    ms <- object h j
    [| MkCaseArm (field ms h "tag" name) (field ms h "value" (expr f)) |]

  source : Nat -> Here -> Json -> Reading SourceDesc
  source f h j = do
    ms <- object h j
    k <- kindOf h ms
    case k of
      "relation" => SourceRelation <$> field ms h "name" name
      "query" => [| SourceQuery (field ms h "name" name) (field ms h "bind" (elements (argument f))) |]
      "relationParam" => SourceRelationParam <$> field ms h "name" name
      "self" => Got SourceSelf
      "call" => [| SourceCall (field ms h "function" name) (field ms h "args" (elements (argument f))) |]
      _ => unknownKind h k

check : Nat -> Here -> Json -> Reading CheckDesc
check f h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "none" => Got CheckNone
    "check" => CheckPredicate <$> field ms h "predicate" (expr f)
    _ => unknownKind h k

------------------------------------------------------------------------------------------------------------------------
-- 2.2 Refinement, enumerated and sum types
------------------------------------------------------------------------------------------------------------------------

refinement : Nat -> Here -> Json -> Reading RefinementDesc
refinement f h j = do
  ms <- object h j
  [| MkRefinement (field ms h "name" name) (field ms h "base" (type f)) (field ms h "check" (check f)) |]

enumeration : Nat -> Here -> Json -> Reading EnumerationDesc
enumeration _ h j = do
  ms <- object h j
  [| MkEnumeration (field ms h "name" name) (field ms h "values" values) |]
  where
    values : Here -> Json -> Reading EnumValuesDesc
    values h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "ordered" => ValuesOrdered <$> field ms' h' "values" (elementsNE name)
        "unordered" => ValuesUnordered <$> field ms' h' "values" (elementsNE name)
        _ => unknownKind h' k

sumType : Nat -> Here -> Json -> Reading SumTypeDesc
sumType f h j = do
  ms <- object h j
  [| MkSumType (field ms h "name" name) (field ms h "arms" (elementsNE arm)) |]
  where
    arm : Here -> Json -> Reading SumArmDesc
    arm h' j' = do
      ms' <- object h' j'
      [| MkSumArm (field ms' h' "tag" name) (field ms' h' "attributes" (elements (attribute f)))
                  (field ms' h' "check" (check f)) |]

------------------------------------------------------------------------------------------------------------------------
-- 2.6 Relation expressions and queries
------------------------------------------------------------------------------------------------------------------------

cardinality : Here -> Json -> Reading Cardinality
cardinality = word [Many, One] cardinalityText

head : Nat -> Here -> Json -> Reading HeadDesc
head f h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "term" => HeadTerm <$> field ms h "value" (expr f)
    "count" => Got HeadCount
    "aggregate" =>
      [| HeadAggregate (field ms h "fn" (word [AggregateSum, AggregateMean, AggregateMin, AggregateMax] aggregateFnText))
                       (field ms h "arg" (expr f)) |]
    _ => unknownKind h k

projected : Nat -> Here -> Json -> Reading ProjectedDesc
projected f h j = do
  ms <- object h j
  [| MkProjected (field ms h "name" name) (field ms h "head" (head f)) |]

atom : Nat -> Here -> Json -> Reading AtomDesc
atom f h j = do
  ms <- object h j
  [| MkAtom (field ms h "source" (source f)) (field ms h "bindings" (elements (binding f))) |]

rule : Nat -> Here -> Json -> Reading RuleDesc
rule f h j = do
  ms <- object h j
  [| MkRule (field ms h "atoms" (elements (atom f))) (field ms h "selection" (elements (expr f)))
            (field ms h "projection" (elementsNE (projected f))) |]

ordering : Here -> Json -> Reading OrderingDesc
ordering h j = do
  ms <- object h j
  [| MkOrdering (field ms h "attribute" name) (field ms h "direction" (word [Ascending, Descending] directionText)) |]

count : Here -> Json -> Reading CountDesc
count h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "literal" => CountLiteral <$> field ms h "count" safeInt
    "param" => CountParam <$> field ms h "name" name
    _ => unknownKind h k

||| Every tuple of a constant relation holds a value per heading attribute.
arityAt : Here -> Nat -> Nat -> List (List ValueDesc) -> Reading ()
arityAt _ _ _ [] = Got ()
arityAt h k i (t :: ts) =
  if length t == k then arityAt h k (S i) ts
  else bad (AtIndex i :: AtKey "tuples" :: h) ("holds " ++ show (length t) ++ " values for a heading of " ++ show k)

relationExpr : Nat -> Here -> Json -> Reading RelationExprDesc
relationExpr Z h _ = deep h
relationExpr (S f) h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "rules" => RelRules <$> field ms h "arms" (elementsNE (rule f))
    "values" =>
      do heading <- field ms h "heading" (elementsNE (attribute f))
         tuples <- field ms h "tuples" (elements (elements (value f)))
         arityAt h (neLength heading) 0 tuples
         Got (RelValues heading tuples)
    "recursive" =>
      [| RelRecursive (field ms h "heading" (elementsNE (attribute f))) (field ms h "base" (elementsNE (rule f)))
                      (field ms h "inductive" (elementsNE (rule f))) |]
    "nest" =>
      [| RelNest (field ms h "input" (relationExpr f)) (field ms h "name" name) (field ms h "cardinality" cardinality)
                 (field ms h "child" (relationExpr f)) |]
    "order" => [| RelOrder (field ms h "input" (relationExpr f)) (field ms h "by" (elementsNE ordering)) |]
    "take" => [| RelTake (field ms h "input" (relationExpr f)) (field ms h "count" count) |]
    "nearest" =>
      [| RelNearest (field ms h "input" (relationExpr f)) (field ms h "by" name) (field ms h "count" count) |]
    "page" =>
      [| RelPage (field ms h "input" (relationExpr f)) (field ms h "by" (elementsNE ordering))
                 (field ms h "form" (word [PageKeyset, PageBidirectional, PagePositioned] pageFormText)) |]
    _ => unknownKind h k

param : Nat -> Here -> Json -> Reading ParamDesc
param f h j = do
  ms <- object h j
  [| MkParam (field ms h "name" name) (field ms h "type" paramType) |]
  where
    paramType : Here -> Json -> Reading ParamTypeDesc
    paramType h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "scalar" => ParamScalar <$> field ms' h' "type" (type f)
        "relation" => ParamRelation <$> field ms' h' "heading" (elementsNE (attribute f))
        "pattern" => Got ParamPattern
        _ => unknownKind h' k

query : Nat -> Here -> Json -> Reading QueryDesc
query f h j = do
  ms <- object h j
  [| MkQuery (field ms h "name" name) (field ms h "cardinality" cardinality) (field ms h "params" (elements (param f)))
             (field ms h "body" (relationExpr f)) |]

------------------------------------------------------------------------------------------------------------------------
-- 2.3 Relations, 2.4 constraints, lock groups, functions
------------------------------------------------------------------------------------------------------------------------

writing : Nat -> Here -> Json -> Reading WritingDesc
writing f h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "caller" => Got WritingCaller
    "transactionTime" => Got WritingTransactionTime
    "computed" => WritingComputed <$> field ms h "expr" (expr f)
    "position" => WritingPosition <$> field ms h "order" order
    _ => unknownKind h k
  where
    order : Here -> Json -> Reading PositionOrderDesc
    order h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "unordered" => Got PositionUnordered
        "by" => PositionBy <$> field ms' h' "attribute" name
        _ => unknownKind h' k

relation : Nat -> Here -> Json -> Reading RelationDesc
relation f h j = do
  ms <- object h j
  [| MkRelation (field ms h "name" name) (field ms h "key" (elementsNE name)) (field ms h "definition" definition) |]
  where
    writeMode : Here -> Json -> Reading WriteModeDesc
    writeMode h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "insertOnly" => Got WriteInsertOnly
        "mutable" => WriteMutable <$> field ms' h' "lockGroup" name
        _ => unknownKind h' k
    baseAttribute : Here -> Json -> Reading BaseAttributeDesc
    baseAttribute h' j' = do
      ms' <- object h' j'
      [| MkBaseAttribute (field ms' h' "name" name) (field ms' h' "type" (type f)) (field ms' h' "writing" (writing f)) |]
    definition : Here -> Json -> Reading DefinitionDesc
    definition h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "base" =>
          [| DefinitionBase (field ms' h' "writeMode" writeMode) (field ms' h' "attributes" (elementsNE baseAttribute)) |]
        "derived" =>
          [| DefinitionDerived (field ms' h' "heading" (elementsNE (attribute f))) (field ms' h' "body" (relationExpr f)) |]
        _ => unknownKind h' k

side : Nat -> Here -> Json -> Reading SideDesc
side f h j = do
  ms <- object h j
  [| MkSide (field ms h "relation" name) (field ms h "terms" (elementsNE term)) (field ms h "where" (elements (expr f))) |]
  where
    term : Here -> Json -> Reading TermDesc
    term h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "attribute" => TermAttribute <$> field ms' h' "attribute" name
        "overlap" => TermOverlap <$> field ms' h' "attribute" name
        _ => unknownKind h' k

slots : Here -> Json -> Reading SlotsDesc
slots h j = do
  ms <- object h j
  [| MkSlots (field ms h "owner" name) (field ms h "count" name) |]

constraint : Nat -> Here -> Json -> Reading ConstraintDesc
constraint f h j = do
  ms <- object h j
  [| MkConstraint (field ms h "name" name) (field ms h "disclosure" (word [Hidden, Disclosed] disclosureText))
                  (field ms h "rule" rule') |]
  where
    rule' : Here -> Json -> Reading ConstraintRuleDesc
    rule' h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "key" => RuleKey <$> field ms' h' "side" (side f)
        "inclusion" => [| RuleInclusion (field ms' h' "from" (side f)) (field ms' h' "to" (side f)) |]
        "tuple" => [| RuleTuple (field ms' h' "relation" name) (field ms' h' "predicate" (expr f)) |]
        "denial" => RuleDenial <$> field ms' h' "violations" (relationExpr f)
        "firstWriterWinsKey" => RuleFirstWriterWinsKey <$> field ms' h' "relation" name
        "denseSequence" => [| RuleDenseSequence (field ms' h' "relation" name) (field ms' h' "attribute" name) |]
        "sequence" => [| RuleSequence (field ms' h' "member" (side f)) (field ms' h' "slots" slots) |]
        "hierarchy" =>
          [| RuleHierarchy (field ms' h' "member" (side f)) (field ms' h' "slots" slots) (field ms' h' "root" (elementsNE name)) |]
        _ => unknownKind h' k

lockGroup : Nat -> Here -> Json -> Reading LockGroupDesc
lockGroup f h j = do
  ms <- object h j
  [| MkLockGroup (field ms h "name" name) (field ms h "key" (elementsNE (attribute f)))
                 (field ms h "firstInsert" (word [FirstInsertWriteOnce, FirstInsertAny] firstInsertText))
                 (field ms h "locking" (word [LockingKeyed, LockingBulk] lockingText)) |]

fn : Nat -> Here -> Json -> Reading FnDesc
fn f h j = do
  ms <- object h j
  [| MkFn (field ms h "name" name) (field ms h "args" (elements (attribute f))) (field ms h "returns" returns)
          (field ms h "language" (word [LanguageSql, LanguagePlpgsql] languageText))
          (field ms h "volatility" (word [VolatilityImmutable, VolatilityStable, VolatilityVolatile] volatilityText))
          (field ms h "body" string) |]
  where
    returns : Here -> Json -> Reading FnReturnsDesc
    returns h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "scalar" => ReturnsScalar <$> field ms' h' "type" (type f)
        "relation" => [| ReturnsRelation (field ms' h' "heading" (elementsNE (attribute f))) (field ms' h' "rows" positiveInt) |]
        _ => unknownKind h' k

------------------------------------------------------------------------------------------------------------------------
-- 2.7 Update programs, 2.8 access, 2.9 endpoints
------------------------------------------------------------------------------------------------------------------------

change : Nat -> Here -> Json -> Reading ChangeDesc
change f h j = do
  ms <- object h j
  [| MkChange (field ms h "op" (word [ChangeInsert, ChangePut, ChangeUpdate, ChangeDelete] changeOpText))
              (field ms h "relation" name) (field ms h "tuples" tuples) (field ms h "guards" (elements (expr f))) |]
  where
    tuples : Here -> Json -> Reading TuplesDesc
    tuples h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "param" => TuplesParam <$> field ms' h' "name" name
        "expr" => TuplesExpr <$> field ms' h' "body" (relationExpr f)
        _ => unknownKind h' k

readBack : Nat -> Here -> Json -> Reading ReadBackDesc
readBack f h j = do
  ms <- object h j
  [| MkReadBack (field ms h "name" name) (field ms h "body" (relationExpr f)) |]

updateProgram : Nat -> Here -> Json -> Reading UpdateProgramDesc
updateProgram f h j = do
  ms <- object h j
  [| MkUpdateProgram (field ms h "name" name) (field ms h "mode" (word [ModeCall, ModeLoad] programModeText))
                     (field ms h "params" (elements (param f))) (field ms h "changes" (elementsNE (change f)))
                     (field ms h "reads" (elements (readBack f)))
                     (field ms h "expected" (elements expected)) |]
  where
    expected : Here -> Json -> Reading ExpectedDesc
    expected h' j' = do
      ms' <- object h' j'
      [| MkExpected (field ms' h' "constraint" name) (field ms' h' "arm" name) |]

claims : Nat -> Here -> Json -> Reading ClaimsDesc
claims f h j = do
  ms <- object h j
  [| MkClaims (field ms h "name" name) (field ms h "attributes" (elementsNE (attribute f))) (field ms h "source" src) |]
  where
    at : Here -> Json -> Reading TokenAtDesc
    at h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "payload" => Got AtPayload
        "claim" => AtClaim <$> field ms' h' "claim" name
        _ => unknownKind h' k
    src : Here -> Json -> Reading ClaimsSourceDesc
    src h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "token" => SourceToken <$> field ms' h' "at" at
        "attested" => Got SourceAttested
        _ => unknownKind h' k

policy : Nat -> Here -> Json -> Reading PolicyDesc
policy f h j = do
  ms <- object h j
  [| MkPolicy (field ms h "principal" name) (field ms h "relation" name) (field ms h "rule" rule') |]
  where
    tuples : Here -> Json -> Reading PolicyTuplesDesc
    tuples h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "all" => Got PolicyAll
        "where" => PolicyWhere <$> field ms' h' "predicate" (expr f)
        _ => unknownKind h' k
    rule' : Here -> Json -> Reading PolicyRuleDesc
    rule' h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "read" => [| RuleRead (field ms' h' "attributes" (elementsNE name)) (field ms' h' "using" tuples) |]
        "insert" => RuleInsert <$> field ms' h' "check" tuples
        "update" =>
          [| RuleUpdate (field ms' h' "attributes" (elementsNE name)) (field ms' h' "using" tuples)
                        (field ms' h' "check" tuples) |]
        "delete" => RuleDelete <$> field ms' h' "using" tuples
        _ => unknownKind h' k

principal : Here -> Json -> Reading PrincipalDesc
principal h j = do
  ms <- object h j
  [| MkPrincipal (field ms h "name" name) (field ms h "claims" (elements name)) (field ms h "reads" (elements name))
                 (field ms h "updates" (elements name)) (field ms h "releases" (elements release))
                 (field ms h "hiddenReads" (elements name)) |]
  where
    release : Here -> Json -> Reading ReleaseDesc
    release h' j' = do
      ms' <- object h' j'
      [| MkRelease (field ms' h' "relation" name)
                   (field ms' h' "kind" (word [ReleaseGuarded, ReleaseInteractive] releaseKindText)) |]

loginRole : Here -> Json -> Reading LoginRoleDesc
loginRole h j = do
  ms <- object h j
  [| MkLoginRole (field ms h "name" name) (field ms h "principals" (elementsNE name))
                 (field ms h "connections" safeInt) (field ms h "slaMillis" safeInt) |]

visibility : Here -> Json -> Reading Visibility
visibility = word [VisibleModel, VisibleApp, VisibleBoth] visibilityText

tool : Here -> Json -> Reading ToolDesc
tool h j = do
  ms <- object h j
  [| MkTool (field ms h "program" name) (field ms h "title" string) (field ms h "confirm" confirm) (field ms h "ui" ui) |]
  where
    option : Here -> Json -> Reading ConfirmOptionDesc
    option h' j' = do
      ms' <- object h' j'
      [| MkConfirmOption (field ms' h' "value" string) (field ms' h' "title" string) |]
    confirmField : Here -> Json -> Reading ConfirmFieldDesc
    confirmField h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "boolean" => [| FieldBoolean (field ms' h' "name" name) (field ms' h' "title" string)
                                     (field ms' h' "description" string) |]
        "text" => [| FieldText (field ms' h' "name" name) (field ms' h' "title" string)
                               (field ms' h' "description" string) |]
        "choice" => [| FieldChoice (field ms' h' "name" name) (field ms' h' "title" string)
                                   (field ms' h' "description" string) (field ms' h' "options" (elementsNE option)) |]
        _ => unknownKind h' k
    confirm : Here -> Json -> Reading ConfirmDesc
    confirm h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "none" => Got ConfirmNone
        "elicit" => [| ConfirmElicit (field ms' h' "message" string) (field ms' h' "fields" (elements confirmField)) |]
        _ => unknownKind h' k
    ui : Here -> Json -> Reading ToolUiDesc
    ui h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "none" => Got UiNone
        "app" => [| UiApp (field ms' h' "resource" name) (field ms' h' "visibility" visibility) |]
        "viewless" => UiViewless <$> field ms' h' "visibility" visibility
        _ => unknownKind h' k

mcpResource : Here -> Json -> Reading McpResourceDesc
mcpResource h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "text" => [| ResourceText (field ms h "name" name) (field ms h "text" string) |]
    "app" =>
      [| ResourceApp (field ms h "name" name) (field ms h "html" string) (field ms h "csp" csp)
                     (field ms h "border" (word [BorderPrefers, BorderNone] borderText)) |]
    _ => unknownKind h k
  where
    csp : Here -> Json -> Reading CspDesc
    csp h' j' = do
      ms' <- object h' j'
      [| MkCsp (field ms' h' "connect" (elements string)) (field ms' h' "resource" (elements string))
               (field ms' h' "frame" (elements string)) (field ms' h' "baseUri" (elements string)) |]

route : Here -> Json -> Reading RouteDesc
route h j = do
  ms <- object h j
  [| MkRoute (field ms h "method" (word [MethodGet, MethodPost] methodText)) (field ms h "path" string)
             (field ms h "program" name) |]

endpoint : Here -> Json -> Reading EndpointDesc
endpoint h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "mcp" =>
      [| EndpointMcp (field ms h "name" name) (field ms h "title" string) (field ms h "loginRole" name) (field ms h "principal" name)
                     (field ms h "description" string) (field ms h "apps" (word [AppsReads, AppsReadsAndWrites] appsText))
                     (field ms h "tools" (elementsNE tool)) (field ms h "resources" (elements mcpResource)) |]
    "http" =>
      [| EndpointHttp (field ms h "name" name) (field ms h "loginRole" name) (field ms h "principal" name)
                      (field ms h "routes" (elementsNE route)) |]
    _ => unknownKind h k

------------------------------------------------------------------------------------------------------------------------
-- 2.10 den flows
------------------------------------------------------------------------------------------------------------------------

flowType : Nat -> Here -> Json -> Reading FlowTypeDesc
flowType f h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "type" => FlowTypeOf <$> field ms h "type" (type f)
    "values" => FlowTypeValues <$> field ms h "values" (elementsNE name)
    _ => unknownKind h k

flowAttribute : Nat -> Here -> Json -> Reading FlowAttributeDesc
flowAttribute f h j = do
  ms <- object h j
  [| MkFlowAttribute (field ms h "name" name) (field ms h "type" (flowType f)) |]

payload : Nat -> Here -> Json -> Reading PayloadDesc
payload f h j = do
  ms <- object h j
  MkPayload <$> field ms h "attributes" (elements payloadAttribute)
  where
    element : Here -> Json -> Reading ElementDesc
    element h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "value" => ElementValue <$> field ms' h' "type" (flowType f)
        "tuple" => ElementTuple <$> field ms' h' "attributes" (elementsNE (flowAttribute f))
        _ => unknownKind h' k
    taggedArm : Here -> Json -> Reading TaggedArmDesc
    taggedArm h' j' = do
      ms' <- object h' j'
      [| MkTaggedArm (field ms' h' "tag" name) (field ms' h' "attributes" (elements (flowAttribute f))) |]
    payloadAttribute : Here -> Json -> Reading PayloadAttributeDesc
    payloadAttribute h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "flat" => [| PayloadFlat (field ms' h' "name" name) (field ms' h' "type" (flowType f)) |]
        "sequence" => [| PayloadSequence (field ms' h' "name" name) (field ms' h' "element" element) |]
        "tagged" => [| PayloadTagged (field ms' h' "name" name) (field ms' h' "arms" (elementsNE taggedArm)) |]
        _ => unknownKind h' k

errorPayload : Nat -> Here -> Json -> Reading ErrorPayloadDesc
errorPayload f h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "never" => Got ErrorNever
    "payload" => ErrorPayload <$> field ms h "payload" (payload f)
    _ => unknownKind h k

again : Here -> Json -> Reading AgainDesc
again h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "untilSettled" => Got AgainUntilSettled
    "once" => Got AgainOnce
    _ => unknownKind h k

due : Here -> Json -> Reading DueDesc
due h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "spawned" => Got DueSpawned
    "after" => DueAfter <$> field ms h "millis" safeInt
    "at" => DueAt <$> field ms h "attribute" name
    _ => unknownKind h k

commit : Here -> Json -> Reading CommitDesc
commit h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "nothing" => Got CommitNothing
    "through" => [| CommitThrough (field ms h "updateProgram" name) (field ms h "clock" (elements entry)) |]
    _ => unknownKind h k
  where
    entry : Here -> Json -> Reading ClockEntryDesc
    entry h' j' = do
      ms' <- object h' j'
      [| MkClockEntry (field ms' h' "param" name)
                      (field ms' h' "resolution" (word [ResolutionMillis, ResolutionMicros] resolutionText)) |]

flowRead : Nat -> Here -> Json -> Reading FlowReadDesc
flowRead f h j = do
  ms <- object h j
  [| MkFlowRead (field ms h "name" name) (field ms h "query" name) (field ms h "bind" (elements (argument f))) |]

await : Nat -> Here -> Json -> Reading AwaitDesc
await f h j = do
  ms <- object h j
  [| MkAwait (field ms h "relation" name) (field ms h "key" (elementsNE (binding f))) |]

task : Nat -> Here -> Json -> Reading TaskDesc
task f h j = do
  ms <- object h j
  [| MkTask (field ms h "name" name) (field ms h "input" (payload f)) (field ms h "output" (payload f))
            (field ms h "error" (errorPayload f)) (field ms h "reads" (elements (flowRead f)))
            (field ms h "awaits" (elements (await f))) (field ms h "uses" (elements name)) (field ms h "retry" again)
            (field ms h "waits" again) (field ms h "due" due) (field ms h "commit" commit) |]

finish : Nat -> Here -> Json -> Reading FinishDesc
finish f h j = do
  ms <- object h j
  [| MkFinish (field ms h "reads" (elements name)) (field ms h "output" (payload f)) (field ms h "error" (errorPayload f))
              (field ms h "uses" (elements name)) (field ms h "retry" again) (field ms h "waits" again)
              (field ms h "commit" commit) |]

mutual
  spawn : Nat -> Here -> Json -> Reading SpawnDesc
  spawn Z h _ = deep h
  spawn (S f) h j = do
    ms <- object h j
    k <- kindOf h ms
    case k of
      "one" => [| SpawnOne (field ms h "target" name) (field ms h "input" (elements (argument f))) |]
      "each" =>
        [| SpawnEach (field ms h "of" (word [OfInput, OfOutput] spawnOfText)) (field ms h "sequence" name)
                     (field ms h "target" name) (field ms h "input" (elements (argument f))) |]
      "byArm" => [| SpawnByArm (field ms h "attribute" name) (field ms h "arms" (elementsNE (armSpawns f))) |]
      _ => unknownKind h k

  armSpawns : Nat -> Here -> Json -> Reading ArmSpawnsDesc
  armSpawns f h j = do
    ms <- object h j
    [| MkArmSpawns (field ms h "tag" name) (field ms h "spawns" (elements (spawn f))) |]

taskGroup : Nat -> Here -> Json -> Reading TaskGroupDesc
taskGroup f h j = do
  ms <- object h j
  [| MkTaskGroup (field ms h "name" name) (field ms h "input" (payload f)) (field ms h "start" (elements (spawn f)))
                 (field ms h "finish" (finish f)) |]

trigger : Here -> Json -> Reading TriggerDesc
trigger h j = do
  ms <- object h j
  k <- kindOf h ms
  case k of
    "schedule" => [| TriggerSchedule (field ms h "cron" cron) (field ms h "members" (elementsNE name)) |]
    "operator" => Got TriggerOperator
    "app" => Got TriggerApp
    _ => unknownKind h k
  where
    cronField : Here -> Json -> Reading CronFieldDesc
    cronField h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "every" => Got CronEvery
        "at" => CronAt <$> field ms' h' "values" (elementsNE safeInt)
        _ => unknownKind h' k
    cron : Here -> Json -> Reading CronDesc
    cron h' j' = do
      ms' <- object h' j'
      [| MkCron (field ms' h' "minute" cronField) (field ms' h' "hour" cronField) (field ms' h' "dayOfMonth" cronField)
                (field ms' h' "month" cronField) (field ms' h' "dayOfWeek" cronField) |]

root : Nat -> Here -> Json -> Reading RootDesc
root f h j = do
  ms <- object h j
  [| MkRoot (field ms h "name" name) (field ms h "trigger" trigger) (field ms h "source" rootSource)
            (field ms h "input" (payload f)) (field ms h "start" (elements (spawn f))) (field ms h "finish" (finish f))
            (field ms h "exclusive" exclusive) (field ms h "window" window) (field ms h "precondition" precondition) |]
  where
    rootSource : Here -> Json -> Reading RootSourceDesc
    rootSource h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "given" => Got RootGiven
        "derived" => [| RootDerived (field ms' h' "key" (elementsNE (flowAttribute f))) (field ms' h' "query" name) |]
        _ => unknownKind h' k
    exclusive : Here -> Json -> Reading ExclusiveDesc
    exclusive h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "shared" => Got Shared
        "exclusive" =>
          [| Exclusive (field ms' h' "key" (expr f)) (field ms' h' "contended" (word [ContendedSkip, ContendedWait] contendedText)) |]
        _ => unknownKind h' k
    window : Here -> Json -> Reading WindowDesc
    window h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "always" => Got WindowAlways
        "utcHours" => [| WindowUtcHours (field ms' h' "opens" safeInt) (field ms' h' "closes" safeInt) |]
        _ => unknownKind h' k
    precondition : Here -> Json -> Reading PreconditionDesc
    precondition h' j' = do
      ms' <- object h' j'
      k <- kindOf h' ms'
      case k of
        "none" => Got PreconditionNone
        "idle" => PreconditionIdle <$> field ms' h' "flows" (elementsNE name)
        _ => unknownKind h' k

edge : Nat -> Here -> Json -> Reading EdgeDesc
edge f h j = do
  ms <- object h j
  [| MkEdge (field ms h "name" name) (field ms h "from" name) (field ms h "to" name) (field ms h "spawns" (elements (spawn f))) |]

flow : Nat -> Here -> Json -> Reading FlowDesc
flow f h j = do
  ms <- object h j
  [| MkFlow (field ms h "name" name) (field ms h "writer" name) (field ms h "tasks" (elements (task f)))
            (field ms h "groups" (elements (taskGroup f))) (field ms h "roots" (elements (root f)))
            (field ms h "edges" (elements (edge f))) (field ms h "resources" (elements resource))
            (field ms h "pauseHandles" (elements name)) |]
  where
    resource : Here -> Json -> Reading FlowResourceDesc
    resource h' j' = do
      ms' <- object h' j'
      [| MkFlowResource (field ms' h' "name" name) (field ms' h' "seats" safeInt) |]

------------------------------------------------------------------------------------------------------------------------
-- 2.1 The description and its schema layers
------------------------------------------------------------------------------------------------------------------------

schema : Nat -> Here -> Json -> Reading SchemaDesc
schema f h j = do
  ms <- object h j
  [| MkSchema (field ms h "name" name) (field ms h "bases" (elements name))
              (field ms h "refinements" (elements (refinement f))) (field ms h "enumerations" (elements (enumeration f)))
              (field ms h "sums" (elements (sumType f))) (field ms h "relations" (elements (relation f)))
              (field ms h "constraints" (elements (constraint f))) (field ms h "lockGroups" (elements (lockGroup f)))
              (field ms h "functions" (elements (fn f))) (field ms h "claims" (elements (claims f)))
              (field ms h "policies" (elements (policy f))) (field ms h "queries" (elements (query f)))
              (field ms h "updatePrograms" (elements (updateProgram f))) (field ms h "principals" (elements principal))
              (field ms h "loginRoles" (elements loginRole)) (field ms h "endpoints" (elements endpoint))
              (field ms h "flows" (elements (flow f))) |]

description : Nat -> Here -> Json -> Reading SemanticDesc
description f h j = do
  ms <- object h j
  [| MkSemanticDesc (field ms h "root" name) (field ms h "schemas" (elementsNE (schema f))) |]

------------------------------------------------------------------------------------------------------------------------
-- 1. The compile input
------------------------------------------------------------------------------------------------------------------------

||| A span as written, before its node and file are checked against the description and `files`.
nodeSpan : Here -> Json -> Reading NodeSpan
nodeSpan h j = do
  ms <- object h j
  node <- field ms h "node" nat
  file <- field ms h "file" nat
  line <- field ms h "line" nat
  column <- field ms h "column" nat
  case (checkBool (1 <= line), checkBool (1 <= column)) of
    (IsTrue l, IsTrue c) => Got (MkNodeSpan node file line column l c)
    (IsFalse _, _) => bad (AtKey "line" :: h) "is 0, and lines count from 1"
    (_, IsFalse _) => bad (AtKey "column" :: h) "is 0, and columns count from 1"

spanTable : Here -> Json -> Reading SpanTable
spanTable h j = do
  ms <- object h j
  [| MkSpanTable (field ms h "files" (elements projectPath)) (field ms h "spans" (elements nodeSpan)) |]

emitMap : Here -> Json -> Reading EmitMap
emitMap h j = do
  ms <- object h j
  MkEmitMap <$> field ms h "exports" (elements export')
  where
    export' : Here -> Json -> Reading Export
    export' h' j' = do
      ms' <- object h' j'
      k <- field ms' h' "kind" (word exportKinds declKindText)
      case checkBool (isExportKind k) of
        IsTrue prf =>
          [| (\n, m, e => MkExport k prf n m e) (field ms' h' "name" name) (field ms' h' "module" projectPath)
                                                (field ms' h' "export" name) |]
        IsFalse _ => bad (AtKey "kind" :: h') "is not a kind the emit map names"

------------------------------------------------------------------------------------------------------------------------
-- What the canonical writer cannot restate
------------------------------------------------------------------------------------------------------------------------

orElse : Lookup a -> Lookup a -> Lookup a
orElse (Found x) _ = Found x
orElse Missing y = y

-- The first node at which the input differs from its canonical value, and that node's canonical value: the path of
-- the first offending node in the input's order.
mutual
  firstDifference : Here -> Json -> Json -> Lookup (JsonPath, Json)
  firstDifference h (JObject as) (JObject bs) = members h as bs
    where
      members : Here -> List (String, Json) -> List (String, Json) -> Lookup (JsonPath, Json)
      members _ [] [] = Missing
      members h' ((k, a) :: as') ((k', b) :: bs') =
        if k /= k' then Found (reverse h', JObject bs)
        else orElse (firstDifference (AtKey k :: h') a b) (members h' as' bs')
      members h' _ _ = Found (reverse h', JObject bs)
  firstDifference h (JArray as) (JArray bs) = elems 0 as bs
    where
      elems : Nat -> List Json -> List Json -> Lookup (JsonPath, Json)
      elems _ [] [] = Missing
      elems i (a :: as') (b :: bs') = orElse (firstDifference (AtIndex i :: h) a b) (elems (S i) as' bs')
      elems _ _ _ = Found (reverse h, JArray bs)
  firstDifference h (JString a) (JString b) = if a == b then Missing else Found (reverse h, JString b)
  firstDifference h (JInt a) (JInt b) = if a == b then Missing else Found (reverse h, JInt b)
  firstDifference h (JBool a) (JBool b) = if a == b then Missing else Found (reverse h, JBool b)
  firstDifference h _ b = Found (reverse h, b)

||| The value at a path, if the path names one.
valueAt : Json -> JsonPath -> Lookup Json
valueAt j [] = Found j
valueAt (JObject ms) (AtKey k :: rest) = inMembers ms
  where
    inMembers : List (String, Json) -> Lookup Json
    inMembers [] = Missing
    inMembers ((k', v) :: more) = if k == k' then valueAt v rest else inMembers more
valueAt (JArray js) (AtIndex i :: rest) = inElements i js
  where
    inElements : Nat -> List Json -> Lookup Json
    inElements _ [] = Missing
    inElements Z (v :: _) = valueAt v rest
    inElements (S n) (_ :: more) = inElements n more
valueAt _ _ = Missing

||| The longest prefix of a path naming an object of `j`: the node a difference lies in.
nodeOf : Json -> JsonPath -> JsonPath
nodeOf j p = go [] [] j p
  where
    go : JsonPath -> JsonPath -> Json -> JsonPath -> JsonPath
    go best here (JObject ms) [] = reverse here
    go best here _ [] = reverse best
    go best here v@(JObject ms) (AtKey k :: rest) = case valueAt v [AtKey k] of
      Found next => go here (AtKey k :: here) next rest
      Missing => reverse here
    go best here v@(JArray js) (AtIndex i :: rest) = case valueAt v [AtIndex i] of
      Found next => go best (AtIndex i :: here) next rest
      Missing => reverse best
    go best here (JObject _) _ = reverse here
    go best here _ _ = reverse best

canonicalText : Lookup Json -> String
canonicalText (Found v) = printJson v
canonicalText Missing = "(no such node)"

cut : String -> String
cut s = if length s <= 200 then s else substr 0 200 s ++ "..."

||| The layers' structure: names distinct, each base an earlier layer, the root the last layer and
||| reaching every layer. Paths are relative to the compile input.
layers : SemanticDesc -> Reading ()
layers d = do
  let ss = neToList d.schemas
  distinctLayers ss 0 []
  lastIsRoot ss
  reached ss
  where
    at : Nat -> Here
    at i = [AtIndex i, AtKey "schemas", AtKey descriptionMember]

    basesEarlier : Nat -> Nat -> List String -> List Name -> Reading ()
    basesEarlier _ _ _ [] = Got ()
    basesEarlier i b before (n :: ns) =
      if elem n.text before then basesEarlier i (S b) before ns
      else bad (AtIndex b :: AtKey "bases" :: at i) ("names no earlier layer: " ++ n.text)

    distinctLayers : List SchemaDesc -> Nat -> List String -> Reading ()
    distinctLayers [] _ _ = Got ()
    distinctLayers (s :: rest) i before =
      if elem s.name.text before then bad (AtKey "name" :: at i) ("names a second layer " ++ s.name.text)
      else do
        basesEarlier i 0 before s.bases
        distinctLayers rest (S i) (s.name.text :: before)

    lastIsRoot : List SchemaDesc -> Reading ()
    lastIsRoot ss = case reverse ss of
      (s :: _) => if s.name.text == d.root.text then Got ()
                  else bad [AtKey "root", AtKey descriptionMember] ("is not the last layer, " ++ s.name.text)
      [] => Got ()

    basesOf : List SchemaDesc -> String -> List String
    basesOf [] _ = []
    basesOf (s :: rest) n = if s.name.text == n then map (.text) s.bases else basesOf rest n

    ||| The layers the root reaches; fuel: each round adds a layer or ends, so the layers' count suffices.
    reach : Nat -> List SchemaDesc -> List String -> List String -> List String
    reach Z _ seen _ = seen
    reach (S k) ss seen [] = seen
    reach (S k) ss seen (n :: todo) =
      if elem n seen then reach k ss seen todo else reach k ss (n :: seen) (basesOf ss n ++ todo)

    unreached : List String -> Nat -> List SchemaDesc -> Reading ()
    unreached _ _ [] = Got ()
    unreached seen i (s :: rest) =
      if elem s.name.text seen then unreached seen (S i) rest
      else bad (at i) ("is a layer the root does not reach: " ++ s.name.text)

    reached : List SchemaDesc -> Reading ()
    reached ss =
      let n = length ss
      in unreached (reach (S (n * n)) ss [] [d.root.text]) 0 ss

||| Every span names a node of the description and a file of `files`, ascending by node, each node once.
spansValid : Nat -> SpanTable -> Reading ()
spansValid nodes t = go 0 Missing t.spans
  where
    files : Nat
    files = length t.files
    at : Nat -> Here
    at i = [AtIndex i, AtKey "spans", AtKey "spans"]
    go : Nat -> Lookup Nat -> List NodeSpan -> Reading ()
    go _ _ [] = Got ()
    go i previous (s :: rest) =
      if s.node >= nodes then bad (AtKey "node" :: at i) ("names no node of the description, which has " ++ show nodes)
      else if s.file >= files then bad (AtKey "file" :: at i) ("names no file of files, which has " ++ show files)
      else case previous of
        Found p => if s.node <= p then bad (AtKey "node" :: at i) "is not after the span before it"
                   else go (S i) (Found s.node) rest
        Missing => go (S i) (Found s.node) rest
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
refused : JsonPath -> DescFault -> DescRead
refused p f = NotDecoded (MkUnreadable (faultCode f) p (faultMessage f))

||| A refusal is no reading.
export
0 refusedIsNot : {0 i : CompileInput} -> refused p f = Decoded i -> Void
refusedIsNot Refl impossible

||| A reading of the compile input: a value, or a path and a fault.
public export
data Checked : Type -> Type where
  Holds : a -> Checked a
  Fails : JsonPath -> DescFault -> Checked a

public export
bindC : Checked a -> (a -> Checked b) -> Checked b
bindC (Holds x) f = f x
bindC (Fails p e) _ = Fails p e

public export
fromReading : Reading a -> Checked a
fromReading (Got x) = Holds x
fromReading (Bad p e) = Fails p (InNode e)

public export
fails : Here -> DescFault -> Checked a
fails h e = Fails (reverse h) e

------------------------------------------------------------------------------------------------------------------------
-- The sidecars
------------------------------------------------------------------------------------------------------------------------

||| A span as written: its line and column positive, its node and file not yet bounded.
public export
record RawSpan where
  constructor MkRawSpan
  column : PositiveInt
  file : SafeNat
  line : PositiveInt
  node : SafeNat

public export
rawSpanObj : Obj RawSpan
rawSpanObj =
  recordObj (descTs "NodeSpan" ["Where one node was built: its preorder index, its file's index in `files`, and a 1-based line and column."])
    (member "column" (SLeaf LPositive) $ member "file" (SLeaf LSafeNat) $ member "line" (SLeaf LPositive) $ member "node" (SLeaf LSafeNat) none)
    (\[c, f, l, n] => MkRawSpan c f l n) (\(MkRawSpan c f l n) => [c, f, l, n]) (\[_, _, _, _] => Refl)
    (\(MkRawSpan _ _ _ _) => Refl) Refl

||| Whether a span of node `n` follows the span of node `previous`.
public export
spanFollows : Lookup Nat -> Nat -> Bool
spanFollows (Found p) n = p < n
spanFollows Missing _ = True

mutual
  ||| The `i`th span on, after the span of node `previous`: each naming a node of the description's `nodes` and a file
  ||| of `files`, ascending by node.
  public export
  spanList : (nodes, files : Nat) -> Nat -> Lookup Nat -> List RawSpan -> Checked (List (NodeSpan nodes files))
  spanList _ _ _ _ [] = Holds []
  spanList nodes files i previous (r :: rest) =
    spanAt nodes files i previous r (checkBool (r.node.value < nodes)) (checkBool (r.file.value < files)) rest

  ||| The `i`th span, its node and file bounded, then the spans after it.
  public export
  spanAt : (nodes, files : Nat) -> Nat -> Lookup Nat -> (r : RawSpan) -> BoolCheck (r.node.value < nodes)
        -> BoolCheck (r.file.value < files) -> List RawSpan -> Checked (List (NodeSpan nodes files))
  spanAt nodes _ i _ _ (IsFalse _) _ _ = Fails [AtKey "spans", AtKey "spans", AtIndex i, AtKey "node"] (SpanNodeOutside nodes)
  spanAt _ files i _ _ (IsTrue _) (IsFalse _) _ = Fails [AtKey "spans", AtKey "spans", AtIndex i, AtKey "file"] (SpanFileOutside files)
  spanAt nodes files i previous (MkRawSpan c f l n) (IsTrue nb) (IsTrue fb) rest =
    if spanFollows previous n.value
      then bindC (spanList nodes files (S i) (Found n.value) rest) (\ss => Holds (MkNodeSpan n nb f fb l c :: ss))
      else Fails [AtKey "spans", AtKey "spans", AtIndex i, AtKey "node"] SpansNotAscending

export
Uninhabited (Fails p e = Holds x) where
  uninhabited Refl impossible

||| Spans the reader admitted ascend by node.
public export
0 spanListAscends : (nodes, files, i : Nat) -> (prev : Lookup Nat) -> (rs : List RawSpan) -> (ss : List (NodeSpan nodes files))
                 -> spanList nodes files i prev rs = Holds ss -> spansAscend prev ss = True
spanListAscends nodes files i prev [] [] Refl = Refl
spanListAscends nodes files i prev (MkRawSpan c f l n :: rest) ss prf with (checkBool (n.value < nodes))
  spanListAscends nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsFalse _ = absurd prf
  spanListAscends nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsTrue nb with (checkBool (f.value < files))
    spanListAscends nodes files i prev (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsFalse _ = absurd prf
    spanListAscends nodes files i Missing (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb with (spanList nodes files (S i) (Found n.value) rest) proof more
      spanListAscends nodes files i Missing (MkRawSpan c f l n :: rest) _ Refl | IsTrue nb | IsTrue fb | Holds ss' =
        spanListAscends nodes files (S i) (Found n.value) rest ss' more
      spanListAscends nodes files i Missing (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb | Fails _ _ = absurd prf
    spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb with (p < n.value) proof lt
      spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb | True with (spanList nodes files (S i) (Found n.value) rest) proof more
        spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) _ Refl | IsTrue nb | IsTrue fb | True | Holds ss' =
          rewrite lt in spanListAscends nodes files (S i) (Found n.value) rest ss' more
        spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb | True | Fails _ _ = absurd prf
      spanListAscends nodes files i (Found p) (MkRawSpan c f l n :: rest) ss prf | IsTrue nb | IsTrue fb | False = absurd prf

||| The span table from its files and its spans as written: each span bounded and the spans ascending (spanList), the
||| files' order the one their set's reading held.
public export
spansOf : (nodes : Nat) -> Here -> (files : List ProjectPath) -> (raws : List RawSpan) -> Checked (SpanTable nodes)
spansOf nodes h files raws with (spanList nodes (length files) 0 Missing raws) proof e
  spansOf nodes h files raws | Fails p f = Fails p f
  spansOf nodes h files raws | Holds spans = case checkBool (ascendingFrom AtFirst (fileNodes files)) of
    IsTrue ordered => Holds (MkSpanTable files spans ordered (spanListAscends nodes (length files) 0 Missing raws spans e))
    -- the set's reading held its order already: this is its proof, never a refusal
    IsFalse _ => fails (AtKey "files" :: h) (InNode SetOutOfOrder)

||| The span table of a description of `nodes` nodes: `files` a set of paths, `spans` a sequence of spans, ascending by
||| node, each naming a node of the description and a file of `files`.
public export
spanTable : (nodes : Nat) -> Here -> Json -> Checked (SpanTable nodes)
spanTable nodes h (JObject [(k1, fs), (k2, ss)]) =
  if k1 == "files" then
    (if k2 == "spans" then
       bindC (fromReading (decode KnotArms knotShape {v = Outer} (SList Set (SLeaf LProjectPath)) (AtKey "files" :: h) fs)) (\files =>
       bindC (fromReading (decode KnotArms knotShape (SList Sequence (SObj rawSpanObj)) (AtKey "spans" :: h) ss)) (\raws =>
       spansOf nodes h files raws))
     else fails h (InNode (MissingMember "spans")))
  else fails h (InNode (MissingMember "files"))
spanTable _ h (JObject _) = fails h (InNode (MissingMember "files"))
spanTable _ h _ = fails h (InNode NotObject)

------------------------------------------------------------------------------------------------------------------------
-- What the specs do not state
------------------------------------------------------------------------------------------------------------------------

||| A layer fault at its node: the layer, its name or its base (paths relative to the compile input).
public export
layerFails : LayerFault -> Checked a
layerFails f = fails (pathOf f) (InLayers f)
  where
    at : Nat -> Here
    at i = [AtIndex i, AtKey "schemas", AtKey descriptionMember]
    pathOf : LayerFault -> Here
    pathOf (LayerRepeated i _) = AtKey "name" :: at i
    pathOf (BaseNotEarlier i b _) = AtIndex b :: AtKey "bases" :: at i
    pathOf (LayerUnreached i _) = at i
    pathOf LayersOutOfOrder = [AtKey "schemas", AtKey descriptionMember]
    pathOf BasesMisnamed = [AtKey "schemas", AtKey descriptionMember]

||| The top layer's name.
public export
topName : Stack (S n) -> Name
topName (_ :< top) = top.schema.name

||| A stack sealed as a description, its first fault refused.
public export
sealOf : {n : Nat} -> (st : Stack (S n)) -> (r : Lookup LayerFault) -> firstLayerFault st = r
     -> (0 restacks : stackInOrder (itemsOf st) = Right (n ** st)) -> Checked SemanticDesc
sealOf st Missing p rs = Holds (MkSemanticDesc st rs p)
sealOf st (Found f) _ _ = layerFails f

||| The description as written, stacked: its layers in the order written, each base naming an earlier layer, the root
||| the last layer and reaching every layer, the layers in their one order.
public export
stackDesc : RawDesc -> Checked SemanticDesc
stackDesc (MkRawDesc root ss) with (stackInOrder ss) proof e
  stackDesc (MkRawDesc root ss) | Left f = layerFails f
  stackDesc (MkRawDesc root ss) | Right (n ** st) =
    if (topName st).text == root.text then sealOf st (firstLayerFault st) Refl (restackOf ss n st e)
    else fails [AtKey "root", AtKey descriptionMember] (RootNotLast (topName st))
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

------------------------------------------------------------------------------------------------------------------------
-- The reader
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
unknownFormat : JsonPath -> String -> DescRead
unknownFormat p m = NotDecoded (MkUnreadable UnknownFormat p m)

nonCanonical : JsonPath -> String -> DescRead
nonCanonical p m = NotDecoded (MkUnreadable NonCanonical p m)

read : Json -> Reading CompileInput
read j = do
  let f = depth j
  ms <- object [] j
  d <- field ms [] descriptionMember (description f)
  e <- field ms [] "emit" emitMap
  t <- field ms [] "spans" spanTable
  pure (MkCompileInput d t e)

||| Reads a compile input from its parsed value: `GZ0002` for another format or version,
||| `GZ0001` for anything else that is not the canonical value of a compile input of this version.
export
decodeDesc : Json -> DescRead
decodeDesc j@(JObject ms) =
  case lookupKey "format" ms of
    Missing => nonCanonical [] "has no member format"
    Found (JString f) =>
      if f /= formatName then unknownFormat [AtKey "format"] ("is not " ++ formatName ++ ": " ++ f)
      else case lookupKey "version" ms of
        Missing => nonCanonical [] "has no member version"
        Found (JInt v) =>
          if not (isSafeInteger v) then nonCanonical [AtKey "version"] "is outside the safe integer range"
          else if v /= formatVersion then unknownFormat [AtKey "version"] ("is not version " ++ show formatVersion)
          else readCanonical
        Found _ => nonCanonical [AtKey "version"] "is not an integer"
    Found _ => nonCanonical [AtKey "format"] "is not a string"
  where
    lookupKey : String -> List (String, Json) -> Lookup Json
    lookupKey _ [] = Missing
    lookupKey k ((k', v) :: rest) = if k == k' then Found v else lookupKey k rest
    readCanonical : DescRead
    readCanonical = case read j of
      Bad p m => nonCanonical p m
      Got i =>
        let canonical = encodeInputJson i
        in case firstDifference [] j canonical of
             Found (p, _) =>
               let node = nodeOf j p
               in nonCanonical node ("is not canonical; its canonical value is "
                                     ++ cut (canonicalText (valueAt canonical node)))
             Missing => case layers i.description of
               Bad p m => nonCanonical p m
               Got () => case spansValid (objectCount (encodeDescJson i.description)) i.spans of
                 Bad p m => nonCanonical p m
                 Got () => Decoded i
decodeDesc _ = nonCanonical [] "is not an object"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An object of the compile input read at its path, as a reading.
public export
readOf : Obj a -> Here -> Json -> Reading a
readOf o h j = decode KnotArms knotShape (SObj o) h j

||| An object of the compile input read at its path. Opaque, so a proof over a whole compile input never unfolds an
||| object's reader (readObjIs states it).
export
readObj : Obj a -> Here -> Json -> Checked a
readObj o h j = fromReading (readOf o h j)

export
0 readObjIs : (o : Obj a) -> (h : Here) -> (j : Json) -> readObj o h j = fromReading (readOf o h j)
readObjIs o h j = Refl

||| The compile input's members after its envelope, in canonical order: `description`, `emit`, `format`, `spans`,
||| `version`.
public export
input : List (String, Json) -> Checked CompileInput
input [(k1, dj), (k2, ej), (k3, _), (k4, sj), (k5, _)] =
  if andB (k1 == "description") (andB (k2 == "emit") (andB (k3 == "format") (andB (k4 == "spans") (k5 == "version")))) then
  bindC (readObj descriptionObj [AtKey descriptionMember] dj) (\raw => bindC (readObj emitMapObj [AtKey "emit"] ej) (\e =>
  bindC (stackDesc raw) (\d => bindC (spanTable (descNodes d) [AtKey "spans"] sj) (\t => Holds (MkCompileInput d t e)))))
  else Fails [] (InNode (MissingMember (missingOf ["description", "emit", "format", "spans", "version"] [k1, k2, k3, k4, k5])))
  where
    missingOf : List String -> List String -> String
    missingOf (k :: ks) (m :: rest) = if k == m then missingOf ks rest else k
    missingOf (k :: _) [] = k
    missingOf [] _ = "version"
input ms = Fails [] (InNode (MissingMember (missingOf ["description", "emit", "format", "spans", "version"] (map fst ms))))
  where
    missingOf : List String -> List String -> String
    missingOf (k :: ks) (m :: rest) = if k == m then missingOf ks rest else k
    missingOf (k :: _) [] = k
    missingOf [] _ = "version"


||| Reads a compile input from its parsed value: `GZ0002` for another format or version, `GZ0001` for anything else
||| that is not the canonical value of a compile input of this version.
public export
decodeDesc : Json -> DescRead
decodeDesc j@(JObject ms) = case (memberNamed "format" ms, memberNamed "version" ms) of
  (Missing, _) => refused [] (InNode (MissingMember "format"))
  (Found (JString f), v) =>
    if f /= formatName then refused [AtKey "format"] (WrongFormat f)
    else case v of
      Missing => refused [] (InNode (MissingMember "version"))
      Found (JInt n) =>
        if not (isSafeInteger n) then refused [AtKey "version"] (InNode OutsideSafeRange)
        else if n /= formatVersion then refused [AtKey "version"] (WrongVersion n)
        else readInput
      Found _ => refused [AtKey "version"] (InNode NotInteger)
  (Found _, _) => refused [AtKey "format"] (InNode NotText)
  where
    readInput : DescRead
    readInput = case input ms of
      Fails p e => refused p e
      Holds i => Decoded i
decodeDesc _ = refused [] (InNode NotObject)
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

||| Reads a compile input from its bytes: one canonical JSON text (Grizzle.Json.readCanonical refuses whitespace,
||| escapes, member order, strings not NFC and integers outside the safe range at their path), then the compile input.
export
decodeInputBytes : Bytes -> DescRead
decodeInputBytes bs = case readCanonical bs of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  NotCanonical u => NotDecoded u
  Canonical j => decodeDesc j
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  NotCanonical p f => NotDecoded (MkUnreadable NonCanonical p (jsonFaultText f))
  Canonical j => decodeDesc j

||| A description read alone (a committed snapshot holds its installation's): its value, which is canonical
||| (Grizzle.Desc.Canonical: what the spec reads and the layer order admits, Encode.encodeDescJson writes back), else
||| the first node that is not and why.
export
decodeDescription : Json -> Either (JsonPath, String) SemanticDesc
decodeDescription j =
  case bindC (fromReading (decode KnotArms knotShape (SObj descriptionObj) [] j)) (\d =>
       stackDesc d) of
  Fails p e => Left (p, faultMessage e)
  Holds d => Right d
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
