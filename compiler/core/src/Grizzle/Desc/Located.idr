||| Where a value stands in the description, by construction (census class B23).
|||
||| An `At x` is the place of the value `x` in the description's canonical value: minted only at the description's root
||| (`rootAt`) and by a step from its parent's place, one step per member of the wire spec (Grizzle.Desc.Spec), each
||| typed by the constructor whose member it enters (`compareRight : At (ExprCompare op l r) -> At r`). No pass writes a
||| path: a step that does not exist for a value cannot be applied to its place (a tuple constraint's one predicate has
||| no index), so a refusal's place names a node of the description, and its node, the preorder index of the object
||| holding it (Grizzle.Desc.Encode.objectCount's numbering, which the span table's NodeSpan.node counts), is computed
||| from the values the steps passed through, never searched for. The computation is lazy: a pass that refuses
||| nothing pays nothing for it.
|||
||| Steps follow the spec's members: a member that is a knot or an object of its own (`objStep`), a sequence or set of
||| values (`listStep`, whose elements are entered by `places`/`places1`), or a leaf (a name, a word, a number:
||| `leafStep`, which stands at the object holding it, as a refusal of a leaf always did). A member's place counts the
||| objects of the members before it in the canonical order of names, read off its parent's encoding.
|||
||| A place counts a list's elements in the order the value holds them, which is the description's own for a
||| description as read (Desc.Decode refuses a set out of canonical order); an expanded description (den's) is
||| numbered in its own order and carried back to its author's by `renumber`.
module Grizzle.Desc.Located

import Data.List
import Data.Fin
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Desc.Wire.Knot
import Grizzle.Desc.Wire.Order
import Grizzle.Desc.Wire.Spec
import Grizzle.Desc.Wire.Write
import Grizzle.Desc.Encode
import Grizzle.Encoding.Sha256

%default total

------------------------------------------------------------------------------------------------------------------------
-- Places
------------------------------------------------------------------------------------------------------------------------

||| A value's canonical encoding, as the description writes it (Grizzle.Desc.Spec's writers).
public export
interface Encoded a where
  encoding : a -> Json

||| The place of `x` in a description: its path (innermost segment first), and, lazily, the preorder index of the
||| object holding it (x itself when it is an object) and the index the first object inside it takes. Its constructor
||| is this module's: a place is minted at the root or by a step, never written.
export
data At : {0 a : Type} -> (0 x : a) -> Type where
  MkAt : (trail : List JsonSegment) -> (nodes : Lazy (Nat, Nat)) -> At x

||| A refusal's place in the description: its node (the preorder index of the object holding it) and its path. Minted
||| only from a place (`placed`), so its node is one of the description's.
export
record Placed where
  constructor MkPlaced
  node : Nat
  path : JsonPath

||| The place a value's refusal stands at.
export
placed : At x -> Placed
placed (MkAt t ns) = MkPlaced (fst (Force ns)) (reverse t)

||| The preorder index of the object a placed refusal stands at.
export
placedNode : Placed -> Nat
placedNode = (.node)

||| The path of a placed refusal, from the description's root.
export
placedPath : Placed -> JsonPath
placedPath = (.path)

export
Eq Placed where
  a == b = a.node == b.node && a.path == b.path

export
Show Placed where
  show p = "node " ++ show p.node ++ " at " ++ show (length p.path) ++ " segments"

------------------------------------------------------------------------------------------------------------------------
-- The step primitives (this module's own)
------------------------------------------------------------------------------------------------------------------------

-- The objects of the members of an object before member `m`, in the canonical order of names.
before : String -> Json -> Nat
before m (JObject ms) = go ms
  where
    go : List (String, Json) -> Nat
    go [] = Z
    go ((k, j) :: rest) = if compareNames k m == LT then objectCount j + go rest else Z
before _ _ = Z

-- The place a value takes at preorder index `here`, inside the object at `owner`: its own when it is an object.
placeAt : (owner : Nat) -> (here : Nat) -> Json -> (Nat, Nat)
placeAt _ here (JObject _) = (here, S here)
placeAt owner here _ = (owner, here)

-- A member holding a knot or an object: a node of its own.
objStep : Encoded p => {parent : p} -> String -> At parent -> At child
objStep m (MkAt t ns) =
  MkAt (AtKey m :: t) (let here = S (fst (Force ns)) + before m (encoding parent) in (here, S here))

-- A member holding a sequence or a set: it stands at its object, its elements from the index after the members before.
listStep : Encoded p => {parent : p} -> String -> At parent -> At child
listStep m (MkAt t ns) = MkAt (AtKey m :: t) (let o = fst (Force ns) in (o, S o + before m (encoding parent)))

-- A member holding a leaf: it stands at its object.
leafStep : String -> At parent -> At child
leafStep m (MkAt t ns) = MkAt (AtKey m :: t) ns

------------------------------------------------------------------------------------------------------------------------
-- Lists: each element's place, in a view that recurses with the list
------------------------------------------------------------------------------------------------------------------------

||| The places of a list's elements, one per element in order: a pass recursing over the list recurses over its places
||| in step (`go (x :: xs) (PCons a rest) = ...`), so its recursion stays structural.
public export
data Places : List a -> Type where
  PNil : Places []
  PCons : At x -> Places xs -> Places (x :: xs)

||| The places of a non-empty list's elements.
public export
data Places1 : Grizzle.Base.Prelude.NonEmpty a -> Type where
  PFirst : At x -> Places xs -> Places1 (MkNonEmpty x xs)

-- The places of a list's elements, the first taking preorder index `from` inside the object at `owner`.
placesFrom : Encoded a => List JsonSegment -> Lazy (Nat, Nat) -> Nat -> (xs : List a) -> Places xs
placesFrom _ _ _ [] = PNil
placesFrom t ofrom i (x :: xs) =
  PCons (MkAt (AtIndex i :: t) (let (o, f) = Force ofrom in placeAt o f (encoding x)))
       (placesFrom t (let (o, f) = Force ofrom in (o, f + objectCount (encoding x))) (S i) xs)

||| A list's elements, each with its place.
export
withPlaces : (xs : List a) -> Places xs -> List (x : a ** At x)
withPlaces [] PNil = []
withPlaces (x :: xs) (PCons a rest) = (x ** a) :: withPlaces xs rest

||| A non-empty list's elements, each with its place.
export
withPlaces1 : (xs : Grizzle.Base.Prelude.NonEmpty a) -> Places1 xs -> Grizzle.Base.Prelude.NonEmpty (x : a ** At x)
withPlaces1 (MkNonEmpty x xs) (PFirst a rest) = MkNonEmpty (x ** a) (withPlaces xs rest)

------------------------------------------------------------------------------------------------------------------------
-- Expanded descriptions: den's insertions, where the author wrote them
------------------------------------------------------------------------------------------------------------------------

||| An object a lowering inserted into a description it expanded (den's flows: each declaration appended after the
||| author's of its set): its place in the expanded description, its size in objects, and the place of the author's
||| node it stands for. Built only from places, by `insertion`.
export
data Insertion : Type where
  MkInsertion : (from : Lazy Nat) -> (size : Lazy Nat) -> (origin : Lazy Placed) -> Insertion

||| The object `x` inserted at its place in the expanded description, standing for the author's node at `origin`.
export
insertion : Encoded a => {x : a} -> At x -> At origin -> Insertion
insertion (MkAt _ ns) o = MkInsertion (fst (Force ns)) (objectCount (encoding x)) (placed o)

||| A place of an expanded description where its author wrote it: inside an inserted object, the author's node that
||| object stands for; any other node is the author's own, after the objects inserted before it.
export
renumber : List Insertion -> Placed -> Placed
renumber ins p = go ins Z
  where
    go : List Insertion -> Nat -> Placed
    go [] shift = MkPlaced (minus p.node shift) p.path
    go (MkInsertion f s o :: rest) shift =
      if Force f <= p.node && p.node < Force f + Force s then Force o
      else go rest (if Force f + Force s <= p.node then shift + Force s else shift)

------------------------------------------------------------------------------------------------------------------------
-- The root and lists
------------------------------------------------------------------------------------------------------------------------

||| The description's own place: its root object, node 0.
export
rootAt : (d : SemanticDesc) -> At d
rootAt _ = MkAt [] (0, 1)

||| The places of a sequence's or a set's elements.
export
places : Encoded a => {xs : List a} -> At xs -> Places xs
places (MkAt t ns) = placesFrom t ns 0 xs

||| The places of a non-empty sequence's or set's elements.
export
places1 : Encoded a => {xs : Grizzle.Base.Prelude.NonEmpty a} -> At xs -> Places1 xs
places1 {xs = MkNonEmpty y ys} (MkAt t ns) =
  PFirst (MkAt (AtIndex 0 :: t) (let (o, f) = Force ns in placeAt o f (encoding y)))
        (placesFrom t (let (o, f) = Force ns in (o, f + objectCount (encoding y))) 1 ys)

||| A tuple of a constant relation: a sequence of values, no object of its own.
export
Encoded a => Encoded (Vect n a) where
  encoding v = JArray (map encoding (toList v))

||| The places of a tuple's values.
export
tupleValues : Encoded a => {v : Vect n a} -> At v -> Places (toList v)
tupleValues (MkAt t ns) = placesFrom t ns 0 (toList v)

------------------------------------------------------------------------------------------------------------------------
-- Encodings: the knots
------------------------------------------------------------------------------------------------------------------------

export Encoded TypeDesc where encoding = encodeKnot KType
export Encoded NumericPrecisionDesc where encoding = encodeKnot KNumericPrecision
export Encoded ByteBoundDesc where encoding = encodeKnot KByteBound
export Encoded ByteContent where encoding = encodeKnot KByteContent
export Encoded EnumSubsetDesc where encoding = encodeKnot KEnumSubset
export Encoded PatternDesc where encoding = encodeKnot KPattern
export Encoded AttributeDesc where encoding = encodeKnot KAttribute
export Encoded ValueDesc where encoding = encodeKnot KValue
export Encoded ExprDesc where encoding = encodeKnot KExpr
export Encoded BindingDesc where encoding = encodeKnot KBinding
export Encoded ArgumentDesc where encoding = encodeKnot KArgument
export Encoded CaseArmDesc where encoding = encodeKnot KCaseArm
export Encoded SourceDesc where encoding = encodeKnot KSource
export Encoded RowsArgumentDesc where encoding = encodeKnot KRowsArgument
export Encoded RelationExprDesc where encoding = encodeKnot KRelation
export Encoded RuleDesc where encoding = encodeKnot KRule
export Encoded AtomDesc where encoding = encodeKnot KAtom
export Encoded ProjectedDesc where encoding = encodeKnot KProjected
export Encoded HeadDesc where encoding = encodeKnot KHead
export Encoded OrderingDesc where encoding = encodeKnot KOrdering
export Encoded CountDesc where encoding = encodeKnot KCount
export Encoded SpawnDesc where encoding = encodeKnot KSpawn
export Encoded ArmSpawnsDesc where encoding = encodeKnot KArmSpawns

------------------------------------------------------------------------------------------------------------------------
-- Steps: types
------------------------------------------------------------------------------------------------------------------------

export
numericPrecision : {p : NumericPrecisionDesc} -> At (TypeNumeric p) -> At p
numericPrecision = objStep "precision"

export
fixedPrecision : {p, s : SafeInt} -> At (PrecisionFixed p s) -> At p
fixedPrecision = leafStep "precision"

export
fixedScale : {p, s : SafeInt} -> At (PrecisionFixed p s) -> At s
fixedScale = leafStep "scale"

export
atMostBytes : {b : SafeInt} -> At (BytesAtMost b) -> At b
atMostBytes = leafStep "bytes"

export
someValues : {vs : NonEmpty Name} -> At (SubsetSome vs) -> At vs
someValues = listStep "values"

export
textPatterns : {ps : List PatternDesc} -> {b : ByteBoundDesc} -> At (TypeText ps b) -> At ps
textPatterns = listStep "patterns"

export
textBytes : {ps : List PatternDesc} -> {b : ByteBoundDesc} -> At (TypeText ps b) -> At b
textBytes = objStep "bytes"

export
rangeEndpoint : {e : TypeDesc} -> At (TypeRange e) -> At e
rangeEndpoint = objStep "endpoint"

export
vectorDimensions : {d : SafeInt} -> At (TypeVector d) -> At d
vectorDimensions = leafStep "dimensions"

export
byteaBytes : {b : ByteBoundDesc} -> {c : ByteContent} -> At (TypeBytea b c) -> At b
byteaBytes = objStep "bytes"

export
byteaContent : {b : ByteBoundDesc} -> {c : ByteContent} -> At (TypeBytea b c) -> At c
byteaContent = objStep "content"

export
searchConfiguration : {c : SearchConfig} -> At (TypeSearch c) -> At c
searchConfiguration = leafStep "configuration"

export
refinementTypeName : {n : Name} -> At (TypeRefinement n) -> At n
refinementTypeName = leafStep "name"

export
sumTypeName : {n : Name} -> At (TypeSum n) -> At n
sumTypeName = leafStep "name"

export
enumTypeName : {n : Name} -> {o : EnumSubsetDesc} -> At (TypeEnum n o) -> At n
enumTypeName = leafStep "name"

export
enumTypeOnly : {n : Name} -> {o : EnumSubsetDesc} -> At (TypeEnum n o) -> At o
enumTypeOnly = objStep "only"

export
setTypeEnumeration : {e : Name} -> At (TypeSet e) -> At e
setTypeEnumeration = leafStep "enumeration"

export
patternSource : {s : String} -> {f : PatternFlags} -> At (MkPattern s f) -> At s
patternSource = leafStep "source"

export
patternFlags : {s : String} -> {f : PatternFlags} -> At (MkPattern s f) -> At f
patternFlags = leafStep "flags"

export
attributeName : {n : Name} -> {t : TypeDesc} -> At (MkAttribute n t) -> At n
attributeName = leafStep "name"

export
attributeType : {n : Name} -> {t : TypeDesc} -> At (MkAttribute n t) -> At t
attributeType = objStep "type"

------------------------------------------------------------------------------------------------------------------------
-- Steps: values and expressions
------------------------------------------------------------------------------------------------------------------------

export
valueTextText : {t : String} -> At (ValueText t) -> At t
valueTextText = leafStep "text"

export
valueIntegerText : {i : IntegerText} -> At (ValueInteger i) -> At i
valueIntegerText = leafStep "integer"

export
valueDecimalText : {d : DecimalText} -> At (ValueDecimal d) -> At d
valueDecimalText = leafStep "decimal"

export
valueBooleanValue : {b : Bool} -> At (ValueBoolean b) -> At b
valueBooleanValue = leafStep "boolean"

export
typedValueType : {t : TypeDesc} -> {x : String} -> At (ValueTyped t x) -> At t
typedValueType = objStep "type"

export
typedValueText : {t : TypeDesc} -> {x : String} -> At (ValueTyped t x) -> At x
typedValueText = leafStep "text"

export
attributeAtom : {a : SafeNat} -> {n : Name} -> At (ExprAttribute a n) -> At a
attributeAtom = leafStep "atom"

export
attributeAttribute : {a : SafeNat} -> {n : Name} -> At (ExprAttribute a n) -> At n
attributeAttribute = leafStep "attribute"

export
outerAttribute : {n : Name} -> At (ExprOuter n) -> At n
outerAttribute = leafStep "attribute"

export
paramName : {n : Name} -> At (ExprParam n) -> At n
paramName = leafStep "name"

export
claimClaims : {c, a : Name} -> At (ExprClaim c a) -> At c
claimClaims = leafStep "claims"

export
claimAttribute : {c, a : Name} -> At (ExprClaim c a) -> At a
claimAttribute = leafStep "attribute"

export
fieldAttribute : {n : Name} -> At (ExprField n) -> At n
fieldAttribute = leafStep "attribute"

export
rowAttribute : {n : Name} -> At (ExprRow n) -> At n
rowAttribute = leafStep "attribute"

export
inputAttribute : {n : Name} -> At (ExprInput n) -> At n
inputAttribute = leafStep "attribute"

export
outputAttribute : {n : Name} -> At (ExprOutput n) -> At n
outputAttribute = leafStep "attribute"

export
elementAttribute : {n : Name} -> At (ExprElementAttribute n) -> At n
elementAttribute = leafStep "attribute"

export
literalValue : {v : ValueDesc} -> At (ExprLiteral v) -> At v
literalValue = objStep "value"

export
computeFn : {fn : ComputeFn} -> {as : List ExprDesc} -> At (ExprCompute fn as) -> At fn
computeFn = leafStep "fn"

export
computeArgs : {fn : ComputeFn} -> {as : List ExprDesc} -> At (ExprCompute fn as) -> At as
computeArgs = listStep "args"

export
compareOp : {op : CompareOp} -> {l, r : ExprDesc} -> At (ExprCompare op l r) -> At op
compareOp = leafStep "op"

export
compareLeft : {op : CompareOp} -> {l, r : ExprDesc} -> At (ExprCompare op l r) -> At l
compareLeft = objStep "left"

export
compareRight : {op : CompareOp} -> {l, r : ExprDesc} -> At (ExprCompare op l r) -> At r
compareRight = objStep "right"

export
andArgs : {as : NonEmpty ExprDesc} -> At (ExprAnd as) -> At as
andArgs = listStep "args"

export
orArgs : {as : NonEmpty ExprDesc} -> At (ExprOr as) -> At as
orArgs = listStep "args"

export
notArg : {a : ExprDesc} -> At (ExprNot a) -> At a
notArg = objStep "arg"

export
condPred : {p, t, f : ExprDesc} -> At (ExprCond p t f) -> At p
condPred = objStep "pred"

export
condWhenTrue : {p, t, f : ExprDesc} -> At (ExprCond p t f) -> At t
condWhenTrue = objStep "whenTrue"

export
condWhenFalse : {p, t, f : ExprDesc} -> At (ExprCond p t f) -> At f
condWhenFalse = objStep "whenFalse"

export
betweenArg : {a, lo, hi : ExprDesc} -> At (ExprBetween a lo hi) -> At a
betweenArg = objStep "arg"

export
betweenLow : {a, lo, hi : ExprDesc} -> At (ExprBetween a lo hi) -> At lo
betweenLow = objStep "low"

export
betweenHigh : {a, lo, hi : ExprDesc} -> At (ExprBetween a lo hi) -> At hi
betweenHigh = objStep "high"

export
inArg : {a : ExprDesc} -> {vs : NonEmpty ValueDesc} -> At (ExprIn a vs) -> At a
inArg = objStep "arg"

export
inValues : {a : ExprDesc} -> {vs : NonEmpty ValueDesc} -> At (ExprIn a vs) -> At vs
inValues = listStep "values"

export
castTo : {t : TypeDesc} -> {a : ExprDesc} -> At (ExprCast t a) -> At t
castTo = objStep "to"

export
castArg : {t : TypeDesc} -> {a : ExprDesc} -> At (ExprCast t a) -> At a
castArg = objStep "arg"

export
semijoinSource : {s : SourceDesc} -> {bs : List BindingDesc} -> At (ExprSemijoin s bs) -> At s
semijoinSource = objStep "source"

export
semijoinBindings : {s : SourceDesc} -> {bs : List BindingDesc} -> At (ExprSemijoin s bs) -> At bs
semijoinBindings = listStep "bindings"

export
antijoinSource : {s : SourceDesc} -> {bs : List BindingDesc} -> At (ExprAntijoin s bs) -> At s
antijoinSource = objStep "source"

export
antijoinBindings : {s : SourceDesc} -> {bs : List BindingDesc} -> At (ExprAntijoin s bs) -> At bs
antijoinBindings = listStep "bindings"

export
callFunction : {f : Name} -> {as : List ArgumentDesc} -> At (ExprCall f as) -> At f
callFunction = leafStep "function"

export
callArgs : {f : Name} -> {as : List ArgumentDesc} -> At (ExprCall f as) -> At as
callArgs = listStep "args"

export
constantAtRelation : {r, a : Name} -> {k : NonEmpty ExprDesc} -> At (ExprConstantAt r a k) -> At r
constantAtRelation = leafStep "relation"

export
constantAtAttribute : {r, a : Name} -> {k : NonEmpty ExprDesc} -> At (ExprConstantAt r a k) -> At a
constantAtAttribute = leafStep "attribute"

export
constantAtKey : {r, a : Name} -> {k : NonEmpty ExprDesc} -> At (ExprConstantAt r a k) -> At k
constantAtKey = listStep "key"

export
constantHasRelation : {r : Name} -> {k : NonEmpty ExprDesc} -> At (ExprConstantHas r k) -> At r
constantHasRelation = leafStep "relation"

export
constantHasKey : {r : Name} -> {k : NonEmpty ExprDesc} -> At (ExprConstantHas r k) -> At k
constantHasKey = listStep "key"

export
sumTagArg : {a : ExprDesc} -> At (ExprSumTag a) -> At a
sumTagArg = objStep "arg"

export
sumAttributeArg : {a : ExprDesc} -> {t, n : Name} -> At (ExprSumAttribute a t n) -> At a
sumAttributeArg = objStep "arg"

export
sumAttributeTag : {a : ExprDesc} -> {t, n : Name} -> At (ExprSumAttribute a t n) -> At t
sumAttributeTag = leafStep "tag"

export
sumAttributeAttribute : {a : ExprDesc} -> {t, n : Name} -> At (ExprSumAttribute a t n) -> At n
sumAttributeAttribute = leafStep "attribute"

export
sumMakeSum : {s, t : Name} -> {as : List ArgumentDesc} -> At (ExprSumMake s t as) -> At s
sumMakeSum = leafStep "sum"

export
sumMakeTag : {s, t : Name} -> {as : List ArgumentDesc} -> At (ExprSumMake s t as) -> At t
sumMakeTag = leafStep "tag"

export
sumMakeAttributes : {s, t : Name} -> {as : List ArgumentDesc} -> At (ExprSumMake s t as) -> At as
sumMakeAttributes = listStep "attributes"

export
casesSubject : {s : ExprDesc} -> {as : NonEmpty CaseArmDesc} -> At (ExprCases s as) -> At s
casesSubject = objStep "subject"

export
casesArms : {s : ExprDesc} -> {as : NonEmpty CaseArmDesc} -> At (ExprCases s as) -> At as
casesArms = listStep "arms"

export
bindingAttribute : {a : Name} -> {v : ExprDesc} -> At (MkBinding a v) -> At a
bindingAttribute = leafStep "attribute"

export
bindingValue : {a : Name} -> {v : ExprDesc} -> At (MkBinding a v) -> At v
bindingValue = objStep "value"

export
argumentName : {n : Name} -> {v : ExprDesc} -> At (MkArgument n v) -> At n
argumentName = leafStep "name"

export
argumentValue : {n : Name} -> {v : ExprDesc} -> At (MkArgument n v) -> At v
argumentValue = objStep "value"

export
caseArmTag : {t : Name} -> {v : ExprDesc} -> At (MkCaseArm t v) -> At t
caseArmTag = leafStep "tag"

export
caseArmValue : {t : Name} -> {v : ExprDesc} -> At (MkCaseArm t v) -> At v
caseArmValue = objStep "value"

export
sourceRelationName : {n : Name} -> At (SourceRelation n) -> At n
sourceRelationName = leafStep "name"

export
sourceQueryName : {n : Name} -> {bs : List ArgumentDesc} -> {rs : List RowsArgumentDesc} -> At (SourceQuery n bs rs) -> At n
sourceQueryName = leafStep "name"

export
sourceQueryBind : {n : Name} -> {bs : List ArgumentDesc} -> {rs : List RowsArgumentDesc} -> At (SourceQuery n bs rs) -> At bs
sourceQueryBind = listStep "bind"

export
sourceQueryRows : {n : Name} -> {bs : List ArgumentDesc} -> {rs : List RowsArgumentDesc} -> At (SourceQuery n bs rs) -> At rs
sourceQueryRows = listStep "rows"

export
rowsArgumentName : {n, p : Name} -> At (MkRowsArgument n p) -> At n
rowsArgumentName = leafStep "name"

export
rowsArgumentParam : {n, p : Name} -> At (MkRowsArgument n p) -> At p
rowsArgumentParam = leafStep "param"

||| A set-returning builtin's members stand on its source's own node (the wire flattens the call into the source's arm).
export
restText : {t, p : ExprDesc} -> At (SourceBuiltin (BuiltinRest t p)) -> At t
restText = objStep "text"

export
restPrefix : {t, p : ExprDesc} -> At (SourceBuiltin (BuiltinRest t p)) -> At p
restPrefix = objStep "prefix"

export
seriesLow : {l, h : ExprDesc} -> At (SourceBuiltin (BuiltinSeries l h)) -> At l
seriesLow = objStep "low"

export
seriesHigh : {l, h : ExprDesc} -> At (SourceBuiltin (BuiltinSeries l h)) -> At h
seriesHigh = objStep "high"

export
splitText : {t : ExprDesc} -> {s : Separator} -> At (SourceBuiltin (BuiltinSplit t s)) -> At t
splitText = objStep "text"

export
splitSeparator : {t : ExprDesc} -> {s : Separator} -> At (SourceBuiltin (BuiltinSplit t s)) -> At s
splitSeparator = leafStep "separator"

export
splitLastText : {t : ExprDesc} -> {s : Separator} -> At (SourceBuiltin (BuiltinSplitLast t s)) -> At t
splitLastText = objStep "text"

export
splitLastSeparator : {t : ExprDesc} -> {s : Separator} -> At (SourceBuiltin (BuiltinSplitLast t s)) -> At s
splitLastSeparator = leafStep "separator"

export
tokensText : {t : ExprDesc} -> At (SourceBuiltin (BuiltinTokens t)) -> At t
tokensText = objStep "text"

export
sourceLetName : {n : Name} -> At (SourceLet n) -> At n
sourceLetName = leafStep "name"

export
sourceRelationParamName : {n : Name} -> At (SourceRelationParam n) -> At n
sourceRelationParamName = leafStep "name"

export
sourceCallFunction : {f : Name} -> {as : List ArgumentDesc} -> At (SourceCall f as) -> At f
sourceCallFunction = leafStep "function"

export
sourceCallArgs : {f : Name} -> {as : List ArgumentDesc} -> At (SourceCall f as) -> At as
sourceCallArgs = listStep "args"

------------------------------------------------------------------------------------------------------------------------
-- Steps: relation expressions and spawns
------------------------------------------------------------------------------------------------------------------------

export
headTermValue : {v : ExprDesc} -> At (HeadTerm v) -> At v
headTermValue = objStep "value"

export
headAggregateFn : {f : AggregateFn} -> {a : ExprDesc} -> At (HeadAggregate f a) -> At f
headAggregateFn = leafStep "fn"

export
headAggregateArg : {f : AggregateFn} -> {a : ExprDesc} -> At (HeadAggregate f a) -> At a
headAggregateArg = objStep "arg"

export
projectedName : {n : Name} -> {h : HeadDesc} -> At (MkProjected n h) -> At n
projectedName = leafStep "name"

export
projectedHead : {n : Name} -> {h : HeadDesc} -> At (MkProjected n h) -> At h
projectedHead = objStep "head"

export
atomSource : {s : SourceDesc} -> {bs : List BindingDesc} -> At (MkAtom s bs) -> At s
atomSource = objStep "source"

export
atomBindings : {s : SourceDesc} -> {bs : List BindingDesc} -> At (MkAtom s bs) -> At bs
atomBindings = listStep "bindings"

export
ruleAtoms : {as : List AtomDesc} -> {s : List ExprDesc} -> {p : NonEmpty ProjectedDesc} -> At (MkRule as s p) -> At as
ruleAtoms = listStep "atoms"

export
ruleSelection : {as : List AtomDesc} -> {s : List ExprDesc} -> {p : NonEmpty ProjectedDesc} -> At (MkRule as s p) -> At s
ruleSelection = listStep "selection"

export
ruleProjection : {as : List AtomDesc} -> {s : List ExprDesc} -> {p : NonEmpty ProjectedDesc} -> At (MkRule as s p) -> At p
ruleProjection = listStep "projection"

export
orderingAttribute : {a : Name} -> {d : Direction} -> At (MkOrdering a d) -> At a
orderingAttribute = leafStep "attribute"

export
orderingDirection : {a : Name} -> {d : Direction} -> At (MkOrdering a d) -> At d
orderingDirection = leafStep "direction"

export
countLiteral : {n : SafeInt} -> At (CountLiteral n) -> At n
countLiteral = leafStep "count"

export
countParamName : {n : Name} -> At (CountParam n) -> At n
countParamName = leafStep "name"

export
rulesArms : {rs : NonEmpty RuleDesc} -> At (RelRules rs) -> At rs
rulesArms = listStep "arms"

export
relValuesHeading : {h : NonEmpty AttributeDesc} -> {0 o : keysAscend (attributeKeys (neToList h)) = True} -> {ts : List (Vect (neLength h) ValueDesc)} -> At (RelValues h o ts) -> At h
relValuesHeading = listStep "heading"

export
relValuesTuples : {h : NonEmpty AttributeDesc} -> {0 o : keysAscend (attributeKeys (neToList h)) = True} -> {ts : List (Vect (neLength h) ValueDesc)} -> At (RelValues h o ts) -> At ts
relValuesTuples = listStep "tuples"

export
recursiveHeading : {h : NonEmpty AttributeDesc} -> {b, i : NonEmpty RuleDesc} -> At (RelRecursive h b i) -> At h
recursiveHeading = listStep "heading"

export
recursiveBase : {h : NonEmpty AttributeDesc} -> {b, i : NonEmpty RuleDesc} -> At (RelRecursive h b i) -> At b
recursiveBase = listStep "base"

export
recursiveInductive : {h : NonEmpty AttributeDesc} -> {b, i : NonEmpty RuleDesc} -> At (RelRecursive h b i) -> At i
recursiveInductive = listStep "inductive"

export
nestInput : {i, ch : RelationExprDesc} -> {n : Name} -> {c : Cardinality} -> At (RelNest i n c ch) -> At i
nestInput = objStep "input"

export
nestName : {i, ch : RelationExprDesc} -> {n : Name} -> {c : Cardinality} -> At (RelNest i n c ch) -> At n
nestName = leafStep "name"

export
nestCardinality : {i, ch : RelationExprDesc} -> {n : Name} -> {c : Cardinality} -> At (RelNest i n c ch) -> At c
nestCardinality = leafStep "cardinality"

export
nestChild : {i, ch : RelationExprDesc} -> {n : Name} -> {c : Cardinality} -> At (RelNest i n c ch) -> At ch
nestChild = objStep "child"

export
orderInput : {i : RelationExprDesc} -> {by : NonEmpty OrderingDesc} -> At (RelOrder i by) -> At i
orderInput = objStep "input"

export
orderBy : {i : RelationExprDesc} -> {by : NonEmpty OrderingDesc} -> At (RelOrder i by) -> At by
orderBy = listStep "by"

export
takeInput : {i : RelationExprDesc} -> {c : CountDesc} -> At (RelTake i c) -> At i
takeInput = objStep "input"

export
takeCount : {i : RelationExprDesc} -> {c : CountDesc} -> At (RelTake i c) -> At c
takeCount = objStep "count"

export
nearestInput : {i : RelationExprDesc} -> {by : Name} -> {c : CountDesc} -> At (RelNearest i by c) -> At i
nearestInput = objStep "input"

export
nearestBy : {i : RelationExprDesc} -> {by : Name} -> {c : CountDesc} -> At (RelNearest i by c) -> At by
nearestBy = leafStep "by"

export
nearestCount : {i : RelationExprDesc} -> {by : Name} -> {c : CountDesc} -> At (RelNearest i by c) -> At c
nearestCount = objStep "count"

export
pageInput : {i : RelationExprDesc} -> {by : NonEmpty OrderingDesc} -> {f : PageForm} -> At (RelPage i by f) -> At i
pageInput = objStep "input"

export
pageBy : {i : RelationExprDesc} -> {by : NonEmpty OrderingDesc} -> {f : PageForm} -> At (RelPage i by f) -> At by
pageBy = listStep "by"

export
pageFormOf : {i : RelationExprDesc} -> {by : NonEmpty OrderingDesc} -> {f : PageForm} -> At (RelPage i by f) -> At f
pageFormOf = leafStep "form"

export
spawnOneTarget : {t : Name} -> {i : List ArgumentDesc} -> At (SpawnOne t i) -> At t
spawnOneTarget = leafStep "target"

export
spawnOneInput : {t : Name} -> {i : List ArgumentDesc} -> At (SpawnOne t i) -> At i
spawnOneInput = listStep "input"

export
spawnEachOf : {o : SpawnOf} -> {s, t : Name} -> {i : List ArgumentDesc} -> At (SpawnEach o s t i) -> At o
spawnEachOf = leafStep "of"

export
spawnEachSequence : {o : SpawnOf} -> {s, t : Name} -> {i : List ArgumentDesc} -> At (SpawnEach o s t i) -> At s
spawnEachSequence = leafStep "sequence"

export
spawnEachTarget : {o : SpawnOf} -> {s, t : Name} -> {i : List ArgumentDesc} -> At (SpawnEach o s t i) -> At t
spawnEachTarget = leafStep "target"

export
spawnEachInput : {o : SpawnOf} -> {s, t : Name} -> {i : List ArgumentDesc} -> At (SpawnEach o s t i) -> At i
spawnEachInput = listStep "input"

export
spawnByArmAttribute : {a : Name} -> {as : NonEmpty ArmSpawnsDesc} -> At (SpawnByArm a as) -> At a
spawnByArmAttribute = leafStep "attribute"

export
spawnByArmArms : {a : Name} -> {as : NonEmpty ArmSpawnsDesc} -> At (SpawnByArm a as) -> At as
spawnByArmArms = listStep "arms"

export
armSpawnsTag : {t : Name} -> {ss : List SpawnDesc} -> At (MkArmSpawns t ss) -> At t
armSpawnsTag = leafStep "tag"

export
armSpawnsSpawns : {t : Name} -> {ss : List SpawnDesc} -> At (MkArmSpawns t ss) -> At ss
armSpawnsSpawns = listStep "spawns"
------------------------------------------------------------------------------------------------------------------------
-- Encodings: outside the knots
------------------------------------------------------------------------------------------------------------------------

-- 2.2 Refinement, enumerated and sum types
export Encoded CheckDesc where encoding = encodeOut encodeKnot (SObj checkObj)
export Encoded RefinementDesc where encoding = encodeOut encodeKnot (SObj refinementObj)
export Encoded EnumValuesDesc where encoding x = encodeChoice encodeKnot (Sum enumValuesArms) (enumValuesFrom x)
export Encoded EnumerationDesc where encoding = encodeOut encodeKnot (SObj enumerationObj)
export Encoded SumArmDesc where encoding = encodeOut encodeKnot (SObj sumArmObj)
export Encoded SumTypeDesc where encoding = encodeOut encodeKnot (SObj sumTypeObj)

-- 2.6 Queries
export Encoded ParamTypeDesc where encoding x = encodeChoice encodeKnot (Sum paramTypeArms) (paramTypeFrom x)
export Encoded ParamDesc where encoding = encodeOut encodeKnot (SObj paramObj)
export Encoded QueryDesc where encoding = encodeOut encodeKnot (SObj queryObj)
export Encoded SnapshotBodyDesc where encoding = encodeOut encodeKnot (SObj snapshotBodyObj)
export Encoded SnapshotDesc where encoding = encodeOut encodeKnot (SObj snapshotObj)

-- 2.3 Relations
export Encoded ClockingDesc where encoding x = encodeChoice encodeKnot (Sum clockingArms) (clockingFrom x)
export Encoded WriteModeDesc where encoding x = encodeChoice encodeKnot (Sum writeModeArms) (writeModeFrom x)
export Encoded PositionOrderDesc where encoding x = encodeChoice encodeKnot (Sum positionOrderArms) (positionOrderFrom x)
export Encoded WritingDesc where encoding x = encodeChoice encodeKnot (Sum writingArms) (writingFrom x)
export Encoded SequenceWritingDesc where encoding x = encodeChoice encodeKnot (Sum sequenceWritingArms) (sequenceWritingFrom x)
export Encoded BaseAttributeDesc where encoding = encodeOut encodeKnot (SObj baseAttributeObj)
export Encoded ImportSourceDesc where encoding = encodeOut encodeKnot (SObj importSourceObj)
export Encoded DerivedKeyDesc where encoding x = encodeChoice encodeKnot (Sum derivedKeyArms) (derivedKeyFrom x)
export Encoded DefinitionDesc where encoding x = encodeChoice encodeKnot (Sum definitionArms) (definitionFrom x)
export Encoded RelationDesc where encoding = encodeOut encodeKnot (SObj relationObj)

-- 2.4 Constraints, lock groups, functions
export Encoded TermDesc where encoding x = encodeChoice encodeKnot (Sum termArms) (termFrom x)
export Encoded SideDesc where encoding = encodeOut encodeKnot (SObj sideObj)
export Encoded SlotsDesc where encoding = encodeOut encodeKnot (SObj slotsObj)
export Encoded ConstraintRuleDesc where encoding x = encodeChoice encodeKnot (Sum constraintRuleArms) (constraintRuleFrom x)
export Encoded ConstraintDesc where encoding = encodeOut encodeKnot (SObj constraintObj)
export Encoded RetentionDesc where encoding x = encodeChoice encodeKnot (Sum retentionArms) (retentionFrom x)
export Encoded LockGroupDesc where encoding = encodeOut encodeKnot (SObj lockGroupObj)
export Encoded FnReturnsDesc where encoding x = encodeChoice encodeKnot (Sum returnsArms) (returnsFrom x)
export Encoded FnDesc where encoding = encodeOut encodeKnot (SObj fnObj)

-- 2.7 Update programs
export Encoded TuplesDesc where encoding x = encodeChoice encodeKnot (Sum tuplesArms) (tuplesFrom x)
export Encoded BranchDesc where encoding = encodeOut encodeKnot (SObj branchObj)
export Encoded ChangeDesc where encoding = encodeOut encodeKnot (SObj changeObj)
export Encoded LetDesc where encoding = encodeOut encodeKnot (SObj letObj)
export Encoded StratumDesc where encoding = encodeOut encodeKnot (SObj stratumObj)
export Encoded ReadBackDesc where encoding = encodeOut encodeKnot (SObj readBackObj)
export Encoded ExpectedDesc where encoding = encodeOut encodeKnot (SObj expectedObj)
export Encoded UpdateProgramDesc where encoding = encodeOut encodeKnot (SObj updateProgramObj)

-- 2.8 Access
export Encoded TokenAtDesc where encoding x = encodeChoice encodeKnot (Sum tokenAtArms) (tokenAtFrom x)
export Encoded ClaimsSourceDesc where encoding x = encodeChoice encodeKnot (Sum claimsSourceArms) (claimsSourceFrom x)
export Encoded ClaimsDesc where encoding = encodeOut encodeKnot (SObj claimsObj)
export Encoded PolicyTuplesDesc where encoding = encodeOut encodeKnot (SObj policyTuplesObj)
export Encoded PolicyRuleDesc where encoding x = encodeChoice encodeKnot (Sum policyRuleArms) (policyRuleFrom x)
export Encoded PolicyDesc where encoding = encodeOut encodeKnot (SObj policyObj)
export Encoded ReleaseDesc where encoding x = encodeChoice encodeKnot (Sum releaseArms) (releaseFrom x)
export Encoded PrincipalDesc where encoding = encodeOut encodeKnot (SObj principalObj)
export Encoded LoginRoleDesc where encoding = encodeOut encodeKnot (SObj loginRoleObj)
export Encoded PsqlLoginDesc where encoding = encodeOut encodeKnot (SObj psqlLoginObj)
export Encoded RecipientDesc where encoding = encodeOut encodeKnot (SObj recipientObj)
export Encoded PublicationDesc where encoding = encodeOut encodeKnot (SObj publicationObj)
export Encoded WatchDesc where encoding = encodeOut encodeKnot (SObj watchObj)

-- 2.9 Endpoints
export Encoded ToolUiDesc where encoding x = encodeChoice encodeKnot (Sum toolUiArms) (toolUiFrom x)
export Encoded ConfirmOptionDesc where encoding = encodeOut encodeKnot (SObj confirmOptionObj)
export Encoded ConfirmFieldDesc where encoding x = encodeChoice encodeKnot (Sum confirmFieldArms) (confirmFieldFrom x)
export Encoded ConfirmDesc where encoding x = encodeChoice encodeKnot (Sum confirmArms) (confirmFrom x)
export Encoded ToolDesc where encoding = encodeOut encodeKnot (SObj toolObj)
export Encoded SqlToolDesc where encoding = encodeOut encodeKnot (SObj sqlToolObj)
export Encoded CspDesc where encoding = encodeOut encodeKnot (SObj cspObj)
export Encoded McpResourceDesc where encoding x = encodeChoice encodeKnot (Sum resourceArms) (resourceFrom x)
export Encoded PathSegmentDesc where encoding x = encodeChoice encodeKnot (Sum pathSegmentArms) (pathSegmentFrom x)
export Encoded RouteDesc where encoding = encodeOut encodeKnot (SObj routeObj)
export Encoded EndpointDesc where encoding = encodeOut encodeKnot (SObj endpointObj)

-- 2.10 den flows
export Encoded FlowTypeDesc where encoding = encodeOut encodeKnot (SObj flowTypeObj)
export Encoded FlowAttributeDesc where encoding = encodeOut encodeKnot (SObj flowAttributeObj)
export Encoded ElementDesc where encoding x = encodeChoice encodeKnot (Sum elementArms) (elementFrom x)
export Encoded TaggedArmDesc where encoding = encodeOut encodeKnot (SObj taggedArmObj)
export Encoded PayloadAttributeDesc where encoding x = encodeChoice encodeKnot (Sum payloadAttributeArms) (payloadAttributeFrom x)
export Encoded PayloadDesc where encoding = encodeOut encodeKnot (SObj payloadObj)
export Encoded ErrorPayloadDesc where encoding = encodeOut encodeKnot (SObj errorPayloadObj)
export Encoded AgainDesc where encoding = encodeOut encodeKnot (SObj againObj)
export Encoded DueDesc where encoding x = encodeChoice encodeKnot (Sum dueArms) (dueFrom x)
export Encoded ClockEntryDesc where encoding = encodeOut encodeKnot (SObj clockEntryObj)
export Encoded CommitDesc where encoding = encodeOut encodeKnot (SObj commitObj)
export Encoded FlowReadDesc where encoding = encodeOut encodeKnot (SObj flowReadObj)
export Encoded AwaitDesc where encoding = encodeOut encodeKnot (SObj awaitObj)
export Encoded TaskDesc where encoding = encodeOut encodeKnot (SObj taskObj)
export Encoded FinishDesc where encoding = encodeOut encodeKnot (SObj finishObj)
export Encoded TaskGroupDesc where encoding = encodeOut encodeKnot (SObj taskGroupObj)
export Encoded CronFieldDesc where encoding = encodeOut encodeKnot (SObj cronFieldObj)
export Encoded CronDesc where encoding = encodeOut encodeKnot (SObj cronObj)
export Encoded TriggerDesc where encoding x = encodeChoice encodeKnot (Sum triggerArms) (triggerFrom x)
export Encoded RootSourceDesc where encoding x = encodeChoice encodeKnot (Sum rootSourceArms) (rootSourceFrom x)
export Encoded ExclusiveDesc where encoding x = encodeChoice encodeKnot (Sum exclusiveArms) (exclusiveFrom x)
export Encoded WindowDesc where encoding x = encodeChoice encodeKnot (Sum windowArms) (windowFrom x)
export Encoded PreconditionDesc where encoding x = encodeChoice encodeKnot (Sum preconditionArms) (preconditionFrom x)
export Encoded RootDesc where encoding = encodeOut encodeKnot (SObj rootObj)
export Encoded EdgeDesc where encoding = encodeOut encodeKnot (SObj edgeObj)
export Encoded FlowResourceDesc where encoding = encodeOut encodeKnot (SObj flowResourceObj)
export Encoded FlowDesc where encoding = encodeOut encodeKnot (SObj flowObj)

-- 2.1 The schema layers and the description
export Encoded SchemaDesc where encoding = encodeOut encodeKnot (SObj schemaObj)
export Encoded RawDesc where encoding = encodeOut encodeKnot (SObj descriptionObj)
export Encoded SemanticDesc where encoding = encodeDescJson

-- 1. The compile input's sidecars
export Encoded Export where encoding x = encodeChoice encodeKnot (Sum exportArms) (exportFrom x)
export Encoded EmitMap where encoding = encodeOut encodeKnot (SObj emitMapObj)

------------------------------------------------------------------------------------------------------------------------
-- Steps: the description's root
------------------------------------------------------------------------------------------------------------------------

||| The root's name: the root layer's (the description is written as `toRaw d`).
export
descriptionRoot : {d : SemanticDesc} -> At d -> At (rootLayer d).name
descriptionRoot = leafStep "root"

||| The layers, each after its bases, the root last.
export
descriptionSchemas : {d : SemanticDesc} -> At d -> At (layerList d)
descriptionSchemas = listStep "schemas"

------------------------------------------------------------------------------------------------------------------------
-- Steps: the schema layers
------------------------------------------------------------------------------------------------------------------------

export
schemaBases : {s : SchemaDesc} -> At s -> At s.bases
schemaBases = listStep "bases"

export
schemaClaims : {s : SchemaDesc} -> At s -> At s.claims
schemaClaims = listStep "claims"

export
schemaConstraints : {s : SchemaDesc} -> At s -> At s.constraints
schemaConstraints = listStep "constraints"

export
schemaEndpoints : {s : SchemaDesc} -> At s -> At s.endpoints
schemaEndpoints = listStep "endpoints"

export
schemaEnumerations : {s : SchemaDesc} -> At s -> At s.enumerations
schemaEnumerations = listStep "enumerations"

export
schemaFlows : {s : SchemaDesc} -> At s -> At s.flows
schemaFlows = listStep "flows"

export
schemaFunctions : {s : SchemaDesc} -> At s -> At s.functions
schemaFunctions = listStep "functions"

export
schemaLockGroups : {s : SchemaDesc} -> At s -> At s.lockGroups
schemaLockGroups = listStep "lockGroups"

export
schemaLoginRoles : {s : SchemaDesc} -> At s -> At s.loginRoles
schemaLoginRoles = listStep "loginRoles"

export
schemaNameAt : {s : SchemaDesc} -> At s -> At s.name
schemaNameAt = leafStep "name"

export
schemaPolicies : {s : SchemaDesc} -> At s -> At s.policies
schemaPolicies = listStep "policies"

export
schemaPrincipals : {s : SchemaDesc} -> At s -> At s.principals
schemaPrincipals = listStep "principals"

export
schemaPsqlLogins : {s : SchemaDesc} -> At s -> At s.psqlLogins
schemaPsqlLogins = listStep "psqlLogins"

export
schemaPublications : {s : SchemaDesc} -> At s -> At s.publications
schemaPublications = listStep "publications"

export
schemaQueries : {s : SchemaDesc} -> At s -> At s.queries
schemaQueries = listStep "queries"

export
schemaSnapshots : {s : SchemaDesc} -> At s -> At s.snapshots
schemaSnapshots = listStep "snapshots"

export
schemaRefinements : {s : SchemaDesc} -> At s -> At s.refinements
schemaRefinements = listStep "refinements"

export
schemaRelations : {s : SchemaDesc} -> At s -> At s.relations
schemaRelations = listStep "relations"

export
schemaSums : {s : SchemaDesc} -> At s -> At s.sums
schemaSums = listStep "sums"

export
schemaUpdatePrograms : {s : SchemaDesc} -> At s -> At s.updatePrograms
schemaUpdatePrograms = listStep "updatePrograms"

export
schemaWatches : {s : SchemaDesc} -> At s -> At s.watches
schemaWatches = listStep "watches"

------------------------------------------------------------------------------------------------------------------------
-- Steps: refinement, enumerated and sum types
------------------------------------------------------------------------------------------------------------------------

export
checkPredicateAt : {p : ExprDesc} -> At (CheckPredicate p) -> At p
checkPredicateAt = objStep "predicate"

export
refinementBase : {r : RefinementDesc} -> At r -> At r.base
refinementBase = objStep "base"

export
refinementCheck : {r : RefinementDesc} -> At r -> At r.check
refinementCheck = objStep "check"

export
refinementName : {r : RefinementDesc} -> At r -> At r.name
refinementName = leafStep "name"

export
valuesOrderedValues : {vs : NonEmpty Name} -> At (ValuesOrdered vs) -> At vs
valuesOrderedValues = listStep "values"

export
valuesUnorderedValues : {vs : NonEmpty Name} -> At (ValuesUnordered vs) -> At vs
valuesUnorderedValues = listStep "values"

export
enumerationName : {e : EnumerationDesc} -> At e -> At e.name
enumerationName = leafStep "name"

export
enumerationValues : {e : EnumerationDesc} -> At e -> At e.values
enumerationValues = objStep "values"

export
sumArmAttributes : {a : SumArmDesc} -> At a -> At a.attributes
sumArmAttributes = listStep "attributes"

export
sumArmCheck : {a : SumArmDesc} -> At a -> At a.check
sumArmCheck = objStep "check"

export
sumArmTag : {a : SumArmDesc} -> At a -> At a.tag
sumArmTag = leafStep "tag"

export
sumTypeTags : {s : SumTypeDesc} -> At s -> At s.tags
sumTypeTags = leafStep "tags"

export
sumTypeArms : {s : SumTypeDesc} -> At s -> At s.arms
sumTypeArms = listStep "arms"

export
sumTypeNameAt : {s : SumTypeDesc} -> At s -> At s.name
sumTypeNameAt = leafStep "name"

------------------------------------------------------------------------------------------------------------------------
-- Steps: queries
------------------------------------------------------------------------------------------------------------------------

export
paramScalarType : {t : TypeDesc} -> At (ParamScalar t) -> At t
paramScalarType = objStep "type"

export
paramRelationHeading : {h : NonEmpty AttributeDesc} -> At (ParamRelation h) -> At h
paramRelationHeading = listStep "heading"

export
paramNameAt : {p : ParamDesc} -> At p -> At p.name
paramNameAt = leafStep "name"

export
paramTypeAt : {p : ParamDesc} -> At p -> At p.type
paramTypeAt = objStep "type"

export
queryBody : {q : QueryDesc} -> At q -> At q.body
queryBody = objStep "body"

export
queryCardinality : {q : QueryDesc} -> At q -> At q.cardinality
queryCardinality = leafStep "cardinality"

export
queryName : {q : QueryDesc} -> At q -> At q.name
queryName = leafStep "name"

export
queryGates : {q : QueryDesc} -> At q -> At q.gates
queryGates = listStep "gates"

export
queryParams : {q : QueryDesc} -> At q -> At q.params
queryParams = listStep "params"

export
queryScans : {q : QueryDesc} -> At q -> At q.scans
queryScans = listStep "scans"

------------------------------------------------------------------------------------------------------------------------
-- Steps: relations
------------------------------------------------------------------------------------------------------------------------

export
clockUnderGroupLockGroup : {g : Name} -> At (ClockUnderGroup g) -> At g
clockUnderGroupLockGroup = leafStep "lockGroup"

export
writeInsertOnlyClock : {c : ClockingDesc} -> At (WriteInsertOnly c) -> At c
writeInsertOnlyClock = objStep "clock"

export
writeMutableLockGroup : {g : Name} -> At (WriteMutable g) -> At g
writeMutableLockGroup = leafStep "lockGroup"

export
positionByAttribute : {a : Name} -> At (PositionBy a) -> At a
positionByAttribute = leafStep "attribute"

export
writingComputedExpr : {e : ExprDesc} -> At (WritingComputed e) -> At e
writingComputedExpr = objStep "expr"

export
writingAccumulatedStart : {v : ValueDesc} -> At (WritingAccumulated v) -> At v
writingAccumulatedStart = objStep "start"

export
sequencePositionOrder : {o : PositionOrderDesc} -> At (SequencePosition o) -> At o
sequencePositionOrder = objStep "order"

export
baseAttributeName : {a : BaseAttributeDesc} -> At a -> At a.name
baseAttributeName = leafStep "name"

export
baseAttributeType : {a : BaseAttributeDesc} -> At a -> At a.type
baseAttributeType = objStep "type"

export
baseAttributeWriting : {a : BaseAttributeDesc} -> At a -> At a.writing
baseAttributeWriting = objStep "writing"

export
importSourceDefinition : {s : ImportSourceDesc} -> At s -> At s.definition
importSourceDefinition = leafStep "definition"

export
importSourceInstallation : {s : ImportSourceDesc} -> At s -> At s.installation
importSourceInstallation = leafStep "installation"

export
importSourcePublication : {s : ImportSourceDesc} -> At s -> At s.publication
importSourcePublication = leafStep "publication"

export
importSourcePublicationSchema : {s : ImportSourceDesc} -> At s -> At s.publicationSchema
importSourcePublicationSchema = leafStep "publicationSchema"

export
derivedKeyDeclaredAttributes : {as : NonEmpty Name} -> At (DerivedKeyDeclared as) -> At as
derivedKeyDeclaredAttributes = listStep "attributes"

export
definitionBaseAttributes : {k : NonEmpty Name} -> {m : WriteModeDesc} -> {as : NonEmpty BaseAttributeDesc}
                        -> At (DefinitionBase k m as) -> At as
definitionBaseAttributes = listStep "attributes"

export
definitionBaseKey : {k : NonEmpty Name} -> {m : WriteModeDesc} -> {as : NonEmpty BaseAttributeDesc}
                 -> At (DefinitionBase k m as) -> At k
definitionBaseKey = listStep "key"

export
definitionBaseWriteMode : {k : NonEmpty Name} -> {m : WriteModeDesc} -> {as : NonEmpty BaseAttributeDesc}
                       -> At (DefinitionBase k m as) -> At m
definitionBaseWriteMode = objStep "writeMode"

export
definitionDerivedBody : {k : DerivedKeyDesc} -> {h : NonEmpty AttributeDesc} -> {b : RelationExprDesc} -> {g : List ExprDesc}
                     -> At (DefinitionDerived k h b g) -> At b
definitionDerivedBody = objStep "body"

export
definitionDerivedHeading : {k : DerivedKeyDesc} -> {h : NonEmpty AttributeDesc} -> {b : RelationExprDesc} -> {g : List ExprDesc}
                        -> At (DefinitionDerived k h b g) -> At h
definitionDerivedHeading = listStep "heading"

export
definitionDerivedGates : {k : DerivedKeyDesc} -> {h : NonEmpty AttributeDesc} -> {b : RelationExprDesc} -> {g : List ExprDesc}
                      -> At (DefinitionDerived k h b g) -> At g
definitionDerivedGates = listStep "gates"

export
definitionDerivedKey : {k : DerivedKeyDesc} -> {h : NonEmpty AttributeDesc} -> {b : RelationExprDesc} -> {g : List ExprDesc}
                    -> At (DefinitionDerived k h b g) -> At k
definitionDerivedKey = objStep "key"

export
definitionImportedHeading : {k : NonEmpty Name} -> {s : ImportSourceDesc} -> {h : NonEmpty AttributeDesc}
                         -> At (DefinitionImported k s h) -> At h
definitionImportedHeading = listStep "heading"

export
definitionImportedKey : {k : NonEmpty Name} -> {s : ImportSourceDesc} -> {h : NonEmpty AttributeDesc}
                     -> At (DefinitionImported k s h) -> At k
definitionImportedKey = listStep "key"

export
definitionImportedSource : {k : NonEmpty Name} -> {s : ImportSourceDesc} -> {h : NonEmpty AttributeDesc}
                        -> At (DefinitionImported k s h) -> At s
definitionImportedSource = objStep "source"

export
relationDefinition : {r : RelationDesc} -> At r -> At r.definition
relationDefinition = objStep "definition"

export
relationNameAt : {r : RelationDesc} -> At r -> At r.name
relationNameAt = leafStep "name"

------------------------------------------------------------------------------------------------------------------------
-- Steps: constraints, lock groups, functions
------------------------------------------------------------------------------------------------------------------------

export
termAttributeAttribute : {a : Name} -> At (TermAttribute a) -> At a
termAttributeAttribute = leafStep "attribute"

export
termOverlapAttribute : {a : Name} -> At (TermOverlap a) -> At a
termOverlapAttribute = leafStep "attribute"

export
termPredAttribute : {a : Name} -> At (TermPred a) -> At a
termPredAttribute = leafStep "attribute"

export
sideRelation : {s : SideDesc} -> At s -> At s.relation
sideRelation = leafStep "relation"

export
sideTerms : {s : SideDesc} -> At s -> At s.terms
sideTerms = listStep "terms"

||| The wire's `where`: the side's conjuncts.
export
sideWhere : {s : SideDesc} -> At s -> At s.whereConjuncts
sideWhere = listStep "where"

export
slotsCount : {s : SlotsDesc} -> At s -> At s.count
slotsCount = leafStep "count"

export
slotsOwner : {s : SlotsDesc} -> At s -> At s.owner
slotsOwner = leafStep "owner"

export
ruleKeySide : {s : SideDesc} -> At (RuleKey s) -> At s
ruleKeySide = objStep "side"

export
ruleInclusionFrom : {f, t : SideDesc} -> At (RuleInclusion f t) -> At f
ruleInclusionFrom = objStep "from"

export
ruleInclusionTo : {f, t : SideDesc} -> At (RuleInclusion f t) -> At t
ruleInclusionTo = objStep "to"

export
ruleTuplePredicate : {r : Name} -> {p : ExprDesc} -> At (RuleTuple r p) -> At p
ruleTuplePredicate = objStep "predicate"

export
ruleTupleRelation : {r : Name} -> {p : ExprDesc} -> At (RuleTuple r p) -> At r
ruleTupleRelation = leafStep "relation"

export
ruleDenialViolations : {v : RelationExprDesc} -> At (RuleDenial v) -> At v
ruleDenialViolations = objStep "violations"

export
ruleFirstWriterWinsKeyRelation : {r : Name} -> At (RuleFirstWriterWinsKey r) -> At r
ruleFirstWriterWinsKeyRelation = leafStep "relation"

export
ruleDenseSequenceAttribute : {r, a : Name} -> {w : SequenceWritingDesc} -> At (RuleDenseSequence r a w) -> At a
ruleDenseSequenceAttribute = leafStep "attribute"

export
ruleDenseSequenceRelation : {r, a : Name} -> {w : SequenceWritingDesc} -> At (RuleDenseSequence r a w) -> At r
ruleDenseSequenceRelation = leafStep "relation"

export
ruleDenseSequenceWriting : {r, a : Name} -> {w : SequenceWritingDesc} -> At (RuleDenseSequence r a w) -> At w
ruleDenseSequenceWriting = objStep "writing"

export
ruleSequenceMember : {m : SideDesc} -> {s : SlotsDesc} -> {w : SequenceWritingDesc} -> At (RuleSequence m s w) -> At m
ruleSequenceMember = objStep "member"

export
ruleSequenceSlots : {m : SideDesc} -> {s : SlotsDesc} -> {w : SequenceWritingDesc} -> At (RuleSequence m s w) -> At s
ruleSequenceSlots = objStep "slots"

export
ruleSequenceWriting : {m : SideDesc} -> {s : SlotsDesc} -> {w : SequenceWritingDesc} -> At (RuleSequence m s w) -> At w
ruleSequenceWriting = objStep "writing"

export
ruleHierarchyMember : {m : SideDesc} -> {s : SlotsDesc} -> {r : NonEmpty Name} -> {w : SequenceWritingDesc}
                   -> At (RuleHierarchy m s r w) -> At m
ruleHierarchyMember = objStep "member"

export
ruleHierarchyRoot : {m : SideDesc} -> {s : SlotsDesc} -> {r : NonEmpty Name} -> {w : SequenceWritingDesc}
                 -> At (RuleHierarchy m s r w) -> At r
ruleHierarchyRoot = listStep "root"

export
ruleHierarchySlots : {m : SideDesc} -> {s : SlotsDesc} -> {r : NonEmpty Name} -> {w : SequenceWritingDesc}
                  -> At (RuleHierarchy m s r w) -> At s
ruleHierarchySlots = objStep "slots"

export
ruleHierarchyWriting : {m : SideDesc} -> {s : SlotsDesc} -> {r : NonEmpty Name} -> {w : SequenceWritingDesc}
                    -> At (RuleHierarchy m s r w) -> At w
ruleHierarchyWriting = objStep "writing"

export
ruleCountedMember : {m : SideDesc} -> {s : SlotsDesc} -> At (RuleCounted m s) -> At m
ruleCountedMember = objStep "member"

export
ruleCountedSlots : {m : SideDesc} -> {s : SlotsDesc} -> At (RuleCounted m s) -> At s
ruleCountedSlots = objStep "slots"

export
ruleFoldEnd : {f : Name} -> {m : MonoidDesc} -> {s, e : SideDesc} -> At (RuleFold f m s e) -> At e
ruleFoldEnd = objStep "end"

export
ruleFoldFamily : {f : Name} -> {m : MonoidDesc} -> {s, e : SideDesc} -> At (RuleFold f m s e) -> At f
ruleFoldFamily = leafStep "family"

export
ruleFoldMonoid : {f : Name} -> {m : MonoidDesc} -> {s, e : SideDesc} -> At (RuleFold f m s e) -> At m
ruleFoldMonoid = leafStep "monoid"

export
ruleFoldStep : {f : Name} -> {m : MonoidDesc} -> {s, e : SideDesc} -> At (RuleFold f m s e) -> At s
ruleFoldStep = objStep "step"

export
constraintDisclosure : {c : ConstraintDesc} -> At c -> At c.disclosure
constraintDisclosure = leafStep "disclosure"

export
constraintName : {c : ConstraintDesc} -> At c -> At c.name
constraintName = leafStep "name"

export
constraintRuleAt : {c : ConstraintDesc} -> At c -> At c.rule
constraintRuleAt = objStep "rule"

export
retentionErasableBy : {i, b : Name} -> At (RetentionErasable i b) -> At b
retentionErasableBy = leafStep "by"

export
retentionErasableIdentity : {i, b : Name} -> At (RetentionErasable i b) -> At i
retentionErasableIdentity = leafStep "identity"

export
lockGroupFirstInsert : {g : LockGroupDesc} -> At g -> At g.firstInsert
lockGroupFirstInsert = leafStep "firstInsert"

export
lockGroupKey : {g : LockGroupDesc} -> At g -> At g.key
lockGroupKey = listStep "key"

export
lockGroupLocking : {g : LockGroupDesc} -> At g -> At g.locking
lockGroupLocking = leafStep "locking"

export
lockGroupName : {g : LockGroupDesc} -> At g -> At g.name
lockGroupName = leafStep "name"

export
lockGroupRetention : {g : LockGroupDesc} -> At g -> At g.retention
lockGroupRetention = objStep "retention"

export
returnsScalarType : {t : TypeDesc} -> At (ReturnsScalar t) -> At t
returnsScalarType = objStep "type"

export
returnsRelationHeading : {h : NonEmpty AttributeDesc} -> {r : PositiveInt} -> At (ReturnsRelation h r) -> At h
returnsRelationHeading = listStep "heading"

export
returnsRelationRows : {h : NonEmpty AttributeDesc} -> {r : PositiveInt} -> At (ReturnsRelation h r) -> At r
returnsRelationRows = leafStep "rows"

export
fnArgs : {f : FnDesc} -> At f -> At f.args
fnArgs = listStep "args"

export
fnBody : {f : FnDesc} -> At f -> At f.body
fnBody = leafStep "body"

export
fnLanguage : {f : FnDesc} -> At f -> At f.language
fnLanguage = leafStep "language"

export
fnName : {f : FnDesc} -> At f -> At f.name
fnName = leafStep "name"

export
fnReturns : {f : FnDesc} -> At f -> At f.returns
fnReturns = objStep "returns"

export
fnVolatility : {f : FnDesc} -> At f -> At f.volatility
fnVolatility = leafStep "volatility"

------------------------------------------------------------------------------------------------------------------------
-- Steps: update programs
------------------------------------------------------------------------------------------------------------------------

export
tuplesParamName : {n : Name} -> At (TuplesParam n) -> At n
tuplesParamName = leafStep "name"

export
tuplesLetName : {n : Name} -> At (TuplesLet n) -> At n
tuplesLetName = leafStep "name"

export
tuplesExprBody : {b : RelationExprDesc} -> At (TuplesExpr b) -> At b
tuplesExprBody = objStep "body"

export
branchGuards : {b : BranchDesc} -> At b -> At b.guards
branchGuards = listStep "guards"

export
branchTuples : {b : BranchDesc} -> At b -> At b.tuples
branchTuples = objStep "tuples"

export
letName : {l : LetDesc} -> At l -> At l.name
letName = leafStep "name"

export
letBody : {l : LetDesc} -> At l -> At l.body
letBody = objStep "body"

export
stratumLets : {s : StratumDesc} -> At s -> At s.lets
stratumLets = listStep "lets"

export
stratumChanges : {s : StratumDesc} -> At s -> At s.changes
stratumChanges = listStep "changes"

export
changeBranches : {c : ChangeDesc} -> At c -> At c.branches
changeBranches = listStep "branches"

export
changeOpAt : {c : ChangeDesc} -> At c -> At c.op
changeOpAt = leafStep "op"

export
changeRelation : {c : ChangeDesc} -> At c -> At c.relation
changeRelation = leafStep "relation"

export
readBackBody : {r : ReadBackDesc} -> At r -> At r.body
readBackBody = objStep "body"

export
readBackName : {r : ReadBackDesc} -> At r -> At r.name
readBackName = leafStep "name"

export
expectedArm : {e : ExpectedDesc} -> At e -> At e.arm
expectedArm = leafStep "arm"

export
expectedConstraint : {e : ExpectedDesc} -> At e -> At e.constraint
expectedConstraint = leafStep "constraint"

export
updateProgramStrata : {u : UpdateProgramDesc} -> At u -> At u.strata
updateProgramStrata = listStep "strata"

export
updateProgramExpected : {u : UpdateProgramDesc} -> At u -> At u.expected
updateProgramExpected = listStep "expected"

export
updateProgramGates : {u : UpdateProgramDesc} -> At u -> At u.gates
updateProgramGates = listStep "gates"

export
updateProgramMode : {u : UpdateProgramDesc} -> At u -> At u.mode
updateProgramMode = leafStep "mode"

export
updateProgramName : {u : UpdateProgramDesc} -> At u -> At u.name
updateProgramName = leafStep "name"

export
updateProgramParams : {u : UpdateProgramDesc} -> At u -> At u.params
updateProgramParams = listStep "params"

export
updateProgramScans : {u : UpdateProgramDesc} -> At u -> At u.scans
updateProgramScans = listStep "scans"

export
updateProgramReads : {u : UpdateProgramDesc} -> At u -> At u.reads
updateProgramReads = listStep "reads"

------------------------------------------------------------------------------------------------------------------------
-- Steps: access
------------------------------------------------------------------------------------------------------------------------

export
tokenAtClaim : {c : Name} -> At (AtClaim c) -> At c
tokenAtClaim = leafStep "claim"

export
sourceTokenAt : {a : TokenAtDesc} -> At (SourceToken a) -> At a
sourceTokenAt = objStep "at"

export
claimsAttributes : {c : ClaimsDesc} -> At c -> At c.attributes
claimsAttributes = listStep "attributes"

export
claimsName : {c : ClaimsDesc} -> At c -> At c.name
claimsName = leafStep "name"

export
claimsSource : {c : ClaimsDesc} -> At c -> At c.source
claimsSource = objStep "source"

export
policyWherePredicate : {p : ExprDesc} -> At (PolicyWhere p) -> At p
policyWherePredicate = objStep "predicate"

export
ruleReadAttributes : {a : NonEmpty Name} -> {u : PolicyTuplesDesc} -> At (RuleRead a u) -> At a
ruleReadAttributes = listStep "attributes"

export
ruleReadUsing : {a : NonEmpty Name} -> {u : PolicyTuplesDesc} -> At (RuleRead a u) -> At u
ruleReadUsing = objStep "using"

export
ruleInsertCheck : {c : PolicyTuplesDesc} -> At (RuleInsert c) -> At c
ruleInsertCheck = objStep "check"

export
ruleUpdateAttributes : {a : NonEmpty Name} -> {u, c : PolicyTuplesDesc} -> At (RuleUpdate a u c) -> At a
ruleUpdateAttributes = listStep "attributes"

export
ruleUpdateCheck : {a : NonEmpty Name} -> {u, c : PolicyTuplesDesc} -> At (RuleUpdate a u c) -> At c
ruleUpdateCheck = objStep "check"

export
ruleUpdateUsing : {a : NonEmpty Name} -> {u, c : PolicyTuplesDesc} -> At (RuleUpdate a u c) -> At u
ruleUpdateUsing = objStep "using"

export
ruleDeleteUsing : {u : PolicyTuplesDesc} -> At (RuleDelete u) -> At u
ruleDeleteUsing = objStep "using"

export
policyPrincipal : {p : PolicyDesc} -> At p -> At p.principal
policyPrincipal = leafStep "principal"

export
policyRelation : {p : PolicyDesc} -> At p -> At p.relation
policyRelation = leafStep "relation"

export
policyRuleAt : {p : PolicyDesc} -> At p -> At p.rule
policyRuleAt = objStep "rule"

||| A release's relation, in either arm (its kind is its tag, no member).
export
releaseRelation : {r : ReleaseDesc} -> At r -> At r.relation
releaseRelation = leafStep "relation"

export
principalClaims : {p : PrincipalDesc} -> At p -> At p.claims
principalClaims = listStep "claims"

export
principalHiddenReads : {p : PrincipalDesc} -> At p -> At p.hiddenReads
principalHiddenReads = listStep "hiddenReads"

export
principalName : {p : PrincipalDesc} -> At p -> At p.name
principalName = leafStep "name"

export
principalReads : {p : PrincipalDesc} -> At p -> At p.reads
principalReads = listStep "reads"

export
principalReleases : {p : PrincipalDesc} -> At p -> At p.releases
principalReleases = listStep "releases"

export
principalUpdates : {p : PrincipalDesc} -> At p -> At p.updates
principalUpdates = listStep "updates"

export
loginRoleConnections : {l : LoginRoleDesc} -> At l -> At l.connections
loginRoleConnections = leafStep "connections"

export
loginRoleName : {l : LoginRoleDesc} -> At l -> At l.name
loginRoleName = leafStep "name"

export
loginRolePrincipals : {l : LoginRoleDesc} -> At l -> At l.principals
loginRolePrincipals = listStep "principals"

export
loginRoleSlaMillis : {l : LoginRoleDesc} -> At l -> At l.slaMillis
loginRoleSlaMillis = leafStep "slaMillis"

export
psqlLoginConnections : {l : PsqlLoginDesc} -> At l -> At l.connections
psqlLoginConnections = leafStep "connections"

export
psqlLoginName : {l : PsqlLoginDesc} -> At l -> At l.name
psqlLoginName = leafStep "name"

export
psqlLoginPrincipals : {l : PsqlLoginDesc} -> At l -> At l.principals
psqlLoginPrincipals = listStep "principals"

export
recipientInstallation : {r : RecipientDesc} -> At r -> At r.installation
recipientInstallation = leafStep "installation"

export
recipientPrincipal : {r : RecipientDesc} -> At r -> At r.principal
recipientPrincipal = leafStep "principal"

export
publicationAttributes : {p : PublicationDesc} -> At p -> At p.attributes
publicationAttributes = listStep "attributes"

export
publicationName : {p : PublicationDesc} -> At p -> At p.name
publicationName = leafStep "name"

export
publicationRecipients : {p : PublicationDesc} -> At p -> At p.recipients
publicationRecipients = listStep "recipients"

export
publicationRelation : {p : PublicationDesc} -> At p -> At p.relation
publicationRelation = leafStep "relation"

export
watchFreshnessMillis : {w : WatchDesc} -> At w -> At w.freshnessMillis
watchFreshnessMillis = leafStep "freshnessMillis"

export
watchName : {w : WatchDesc} -> At w -> At w.name
watchName = leafStep "name"

export
watchQuery : {w : WatchDesc} -> At w -> At w.query
watchQuery = leafStep "query"

------------------------------------------------------------------------------------------------------------------------
-- Steps: endpoints
------------------------------------------------------------------------------------------------------------------------

export
uiAppResource : {r : Name} -> {v : Visibility} -> At (UiApp r v) -> At r
uiAppResource = leafStep "resource"

export
uiAppVisibility : {r : Name} -> {v : Visibility} -> At (UiApp r v) -> At v
uiAppVisibility = leafStep "visibility"

export
uiViewlessVisibility : {v : Visibility} -> At (UiViewless v) -> At v
uiViewlessVisibility = leafStep "visibility"

export
confirmOptionTitle : {o : ConfirmOptionDesc} -> At o -> At o.title
confirmOptionTitle = leafStep "title"

export
confirmOptionValue : {o : ConfirmOptionDesc} -> At o -> At o.value
confirmOptionValue = leafStep "value"

export
fieldBooleanDescription : {n : Name} -> {t, d : String} -> At (FieldBoolean n t d) -> At d
fieldBooleanDescription = leafStep "description"

export
fieldBooleanName : {n : Name} -> {t, d : String} -> At (FieldBoolean n t d) -> At n
fieldBooleanName = leafStep "name"

export
fieldBooleanTitle : {n : Name} -> {t, d : String} -> At (FieldBoolean n t d) -> At t
fieldBooleanTitle = leafStep "title"

export
fieldTextDescription : {n : Name} -> {t, d : String} -> At (FieldText n t d) -> At d
fieldTextDescription = leafStep "description"

export
fieldTextName : {n : Name} -> {t, d : String} -> At (FieldText n t d) -> At n
fieldTextName = leafStep "name"

export
fieldTextTitle : {n : Name} -> {t, d : String} -> At (FieldText n t d) -> At t
fieldTextTitle = leafStep "title"

export
fieldChoiceDescription : {n : Name} -> {t, d : String} -> {o : NonEmpty ConfirmOptionDesc} -> At (FieldChoice n t d o) -> At d
fieldChoiceDescription = leafStep "description"

export
fieldChoiceName : {n : Name} -> {t, d : String} -> {o : NonEmpty ConfirmOptionDesc} -> At (FieldChoice n t d o) -> At n
fieldChoiceName = leafStep "name"

export
fieldChoiceOptions : {n : Name} -> {t, d : String} -> {o : NonEmpty ConfirmOptionDesc} -> At (FieldChoice n t d o) -> At o
fieldChoiceOptions = listStep "options"

export
fieldChoiceTitle : {n : Name} -> {t, d : String} -> {o : NonEmpty ConfirmOptionDesc} -> At (FieldChoice n t d o) -> At t
fieldChoiceTitle = leafStep "title"

export
confirmElicitFields : {m : String} -> {fs : List ConfirmFieldDesc} -> At (ConfirmElicit m fs) -> At fs
confirmElicitFields = listStep "fields"

export
confirmElicitMessage : {m : String} -> {fs : List ConfirmFieldDesc} -> At (ConfirmElicit m fs) -> At m
confirmElicitMessage = leafStep "message"

export
toolConfirm : {t : ToolDesc} -> At t -> At t.confirm
toolConfirm = objStep "confirm"

export
toolProgram : {t : ToolDesc} -> At t -> At t.program
toolProgram = leafStep "program"

export
toolTitle : {t : ToolDesc} -> At t -> At t.title
toolTitle = leafStep "title"

export
toolUi : {t : ToolDesc} -> At t -> At t.ui
toolUi = objStep "ui"

export
sqlToolAudit : {q : SqlToolDesc} -> At q -> At q.audit
sqlToolAudit = leafStep "audit"

export
sqlToolBudget : {q : SqlToolDesc} -> At q -> At q.budget
sqlToolBudget = leafStep "budget"

export
sqlToolLogin : {q : SqlToolDesc} -> At q -> At q.login
sqlToolLogin = leafStep "login"

export
cspBaseUri : {c : CspDesc} -> At c -> At c.baseUri
cspBaseUri = listStep "baseUri"

export
cspConnect : {c : CspDesc} -> At c -> At c.connect
cspConnect = listStep "connect"

export
cspFrame : {c : CspDesc} -> At c -> At c.frame
cspFrame = listStep "frame"

export
cspResource : {c : CspDesc} -> At c -> At c.resource
cspResource = listStep "resource"

export
resourceTextName : {n : Name} -> {t : String} -> At (ResourceText n t) -> At n
resourceTextName = leafStep "name"

export
resourceTextText : {n : Name} -> {t : String} -> At (ResourceText n t) -> At t
resourceTextText = leafStep "text"

export
resourceAppBorder : {n : Name} -> {h : String} -> {c : CspDesc} -> {b : Border} -> At (ResourceApp n h c b) -> At b
resourceAppBorder = leafStep "border"

export
resourceAppCsp : {n : Name} -> {h : String} -> {c : CspDesc} -> {b : Border} -> At (ResourceApp n h c b) -> At c
resourceAppCsp = objStep "csp"

export
resourceAppHtml : {n : Name} -> {h : String} -> {c : CspDesc} -> {b : Border} -> At (ResourceApp n h c b) -> At h
resourceAppHtml = leafStep "html"

export
resourceAppName : {n : Name} -> {h : String} -> {c : CspDesc} -> {b : Border} -> At (ResourceApp n h c b) -> At n
resourceAppName = leafStep "name"

export
pathLiteralText : {t : Name} -> At (PathLiteral t) -> At t
pathLiteralText = leafStep "text"

export
pathParamName : {n : Name} -> At (PathParam n) -> At n
pathParamName = leafStep "name"

export
routeMethod : {r : RouteDesc} -> At r -> At r.method
routeMethod = leafStep "method"

export
routePath : {r : RouteDesc} -> At r -> At r.path
routePath = listStep "path"

export
routeProgram : {r : RouteDesc} -> At r -> At r.program
routeProgram = leafStep "program"

export
endpointMcpApps : {n : Name} -> {t, d : String} -> {a : Apps} -> {ts : NonEmpty ToolDesc} -> {qs : List SqlToolDesc}
               -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At a
endpointMcpApps = leafStep "apps"

export
endpointMcpDescription : {n : Name} -> {t, d : String} -> {a : Apps} -> {ts : NonEmpty ToolDesc} -> {qs : List SqlToolDesc}
                      -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At d
endpointMcpDescription = leafStep "description"

export
endpointMcpName : {n : Name} -> {t, d : String} -> {a : Apps} -> {ts : NonEmpty ToolDesc} -> {qs : List SqlToolDesc}
               -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At n
endpointMcpName = leafStep "name"

export
endpointMcpResources : {n : Name} -> {t, d : String} -> {a : Apps} -> {ts : NonEmpty ToolDesc} -> {qs : List SqlToolDesc}
                    -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At rs
endpointMcpResources = listStep "resources"

export
endpointMcpSqlTools : {n : Name} -> {t, d : String} -> {a : Apps} -> {ts : NonEmpty ToolDesc} -> {qs : List SqlToolDesc}
                   -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At qs
endpointMcpSqlTools = listStep "sqlTools"

export
endpointMcpTitle : {n : Name} -> {t, d : String} -> {a : Apps} -> {ts : NonEmpty ToolDesc} -> {qs : List SqlToolDesc}
                -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At t
endpointMcpTitle = leafStep "title"

export
endpointMcpTools : {n : Name} -> {t, d : String} -> {a : Apps} -> {ts : NonEmpty ToolDesc} -> {qs : List SqlToolDesc}
                -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At ts
endpointMcpTools = listStep "tools"

export
endpointHttpLoginRole : {n, l, p : Name} -> {rs : NonEmpty RouteDesc} -> At (EndpointHttp n l p rs) -> At l
endpointHttpLoginRole = leafStep "loginRole"

export
endpointHttpName : {n, l, p : Name} -> {rs : NonEmpty RouteDesc} -> At (EndpointHttp n l p rs) -> At n
endpointHttpName = leafStep "name"

export
endpointHttpPrincipal : {n, l, p : Name} -> {rs : NonEmpty RouteDesc} -> At (EndpointHttp n l p rs) -> At p
endpointHttpPrincipal = leafStep "principal"

export
endpointHttpRoutes : {n, l, p : Name} -> {rs : NonEmpty RouteDesc} -> At (EndpointHttp n l p rs) -> At rs
endpointHttpRoutes = listStep "routes"

------------------------------------------------------------------------------------------------------------------------
-- Steps: den flows
------------------------------------------------------------------------------------------------------------------------

export
flowTypeOfType : {t : TypeDesc} -> At (FlowTypeOf t) -> At t
flowTypeOfType = objStep "type"

export
flowTypeValuesValues : {vs : NonEmpty Name} -> At (FlowTypeValues vs) -> At vs
flowTypeValuesValues = listStep "values"

export
flowAttributeName : {a : FlowAttributeDesc} -> At a -> At a.name
flowAttributeName = leafStep "name"

export
flowAttributeType : {a : FlowAttributeDesc} -> At a -> At a.type
flowAttributeType = objStep "type"

export
elementValueType : {t : FlowTypeDesc} -> At (ElementValue t) -> At t
elementValueType = objStep "type"

export
elementTupleAttributes : {as : NonEmpty FlowAttributeDesc} -> At (ElementTuple as) -> At as
elementTupleAttributes = listStep "attributes"

export
taggedArmAttributes : {a : TaggedArmDesc} -> At a -> At a.attributes
taggedArmAttributes = listStep "attributes"

export
taggedArmTag : {a : TaggedArmDesc} -> At a -> At a.tag
taggedArmTag = leafStep "tag"

export
payloadFlatName : {n : Name} -> {t : FlowTypeDesc} -> At (PayloadFlat n t) -> At n
payloadFlatName = leafStep "name"

export
payloadFlatType : {n : Name} -> {t : FlowTypeDesc} -> At (PayloadFlat n t) -> At t
payloadFlatType = objStep "type"

export
payloadSequenceElement : {n : Name} -> {e : ElementDesc} -> At (PayloadSequence n e) -> At e
payloadSequenceElement = objStep "element"

export
payloadSequenceName : {n : Name} -> {e : ElementDesc} -> At (PayloadSequence n e) -> At n
payloadSequenceName = leafStep "name"

export
payloadTaggedArms : {n : Name} -> {as : NonEmpty TaggedArmDesc} -> At (PayloadTagged n as) -> At as
payloadTaggedArms = listStep "arms"

export
payloadTaggedName : {n : Name} -> {as : NonEmpty TaggedArmDesc} -> At (PayloadTagged n as) -> At n
payloadTaggedName = leafStep "name"

export
payloadAttributes : {p : PayloadDesc} -> At p -> At p.attributes
payloadAttributes = listStep "attributes"

export
errorPayloadPayload : {p : PayloadDesc} -> At (ErrorPayload p) -> At p
errorPayloadPayload = objStep "payload"

export
dueAfterMillis : {m : SafeInt} -> At (DueAfter m) -> At m
dueAfterMillis = leafStep "millis"

export
dueAtAttribute : {a : Name} -> At (DueAt a) -> At a
dueAtAttribute = leafStep "attribute"

export
clockEntryParam : {c : ClockEntryDesc} -> At c -> At c.param
clockEntryParam = leafStep "param"

export
clockEntryResolution : {c : ClockEntryDesc} -> At c -> At c.resolution
clockEntryResolution = leafStep "resolution"

export
commitThroughClock : {u : Name} -> {c : List ClockEntryDesc} -> At (CommitThrough u c) -> At c
commitThroughClock = listStep "clock"

export
commitThroughUpdateProgram : {u : Name} -> {c : List ClockEntryDesc} -> At (CommitThrough u c) -> At u
commitThroughUpdateProgram = leafStep "updateProgram"

export
flowReadBind : {r : FlowReadDesc} -> At r -> At r.bind
flowReadBind = listStep "bind"

export
flowReadName : {r : FlowReadDesc} -> At r -> At r.name
flowReadName = leafStep "name"

export
flowReadQuery : {r : FlowReadDesc} -> At r -> At r.query
flowReadQuery = leafStep "query"

export
awaitKey : {a : AwaitDesc} -> At a -> At a.key
awaitKey = listStep "key"

export
awaitRelation : {a : AwaitDesc} -> At a -> At a.relation
awaitRelation = leafStep "relation"

export
taskAwaits : {t : TaskDesc} -> At t -> At t.awaits
taskAwaits = listStep "awaits"

export
taskCommit : {t : TaskDesc} -> At t -> At t.commit
taskCommit = objStep "commit"

export
taskDue : {t : TaskDesc} -> At t -> At t.due
taskDue = objStep "due"

export
taskError : {t : TaskDesc} -> At t -> At t.error
taskError = objStep "error"

export
taskInput : {t : TaskDesc} -> At t -> At t.input
taskInput = objStep "input"

export
taskName : {t : TaskDesc} -> At t -> At t.name
taskName = leafStep "name"

export
taskOutput : {t : TaskDesc} -> At t -> At t.output
taskOutput = objStep "output"

export
taskReads : {t : TaskDesc} -> At t -> At t.reads
taskReads = listStep "reads"

export
taskRetry : {t : TaskDesc} -> At t -> At t.retry
taskRetry = objStep "retry"

export
taskUses : {t : TaskDesc} -> At t -> At t.uses
taskUses = listStep "uses"

export
taskWaits : {t : TaskDesc} -> At t -> At t.waits
taskWaits = objStep "waits"

export
finishCommit : {f : FinishDesc} -> At f -> At f.commit
finishCommit = objStep "commit"

export
finishError : {f : FinishDesc} -> At f -> At f.error
finishError = objStep "error"

export
finishOutput : {f : FinishDesc} -> At f -> At f.output
finishOutput = objStep "output"

export
finishReads : {f : FinishDesc} -> At f -> At f.reads
finishReads = listStep "reads"

export
finishRetry : {f : FinishDesc} -> At f -> At f.retry
finishRetry = objStep "retry"

export
finishUses : {f : FinishDesc} -> At f -> At f.uses
finishUses = listStep "uses"

export
finishWaits : {f : FinishDesc} -> At f -> At f.waits
finishWaits = objStep "waits"

export
taskGroupFinish : {g : TaskGroupDesc} -> At g -> At g.finish
taskGroupFinish = objStep "finish"

export
taskGroupInput : {g : TaskGroupDesc} -> At g -> At g.input
taskGroupInput = objStep "input"

export
taskGroupName : {g : TaskGroupDesc} -> At g -> At g.name
taskGroupName = leafStep "name"

export
taskGroupStart : {g : TaskGroupDesc} -> At g -> At g.start
taskGroupStart = listStep "start"

export
cronAtValues : {vs : NonEmpty SafeInt} -> At (CronAt vs) -> At vs
cronAtValues = listStep "values"

export
cronDayOfMonth : {c : CronDesc} -> At c -> At c.dayOfMonth
cronDayOfMonth = objStep "dayOfMonth"

export
cronDayOfWeek : {c : CronDesc} -> At c -> At c.dayOfWeek
cronDayOfWeek = objStep "dayOfWeek"

export
cronHour : {c : CronDesc} -> At c -> At c.hour
cronHour = objStep "hour"

export
cronMinute : {c : CronDesc} -> At c -> At c.minute
cronMinute = objStep "minute"

export
cronMonth : {c : CronDesc} -> At c -> At c.month
cronMonth = objStep "month"

export
triggerScheduleCron : {c : CronDesc} -> {m : NonEmpty Name} -> At (TriggerSchedule c m) -> At c
triggerScheduleCron = objStep "cron"

export
triggerScheduleMembers : {c : CronDesc} -> {m : NonEmpty Name} -> At (TriggerSchedule c m) -> At m
triggerScheduleMembers = listStep "members"

export
rootDerivedKey : {k : NonEmpty FlowAttributeDesc} -> {q : Name} -> At (RootDerived k q) -> At k
rootDerivedKey = listStep "key"

export
rootDerivedQuery : {k : NonEmpty FlowAttributeDesc} -> {q : Name} -> At (RootDerived k q) -> At q
rootDerivedQuery = leafStep "query"

export
exclusiveContended : {k : ExprDesc} -> {c : Contended} -> At (Exclusive k c) -> At c
exclusiveContended = leafStep "contended"

export
exclusiveKey : {k : ExprDesc} -> {c : Contended} -> At (Exclusive k c) -> At k
exclusiveKey = objStep "key"

export
windowUtcHoursCloses : {o, c : SafeInt} -> At (WindowUtcHours o c) -> At c
windowUtcHoursCloses = leafStep "closes"

export
windowUtcHoursOpens : {o, c : SafeInt} -> At (WindowUtcHours o c) -> At o
windowUtcHoursOpens = leafStep "opens"

export
preconditionIdleFlows : {fs : NonEmpty Name} -> At (PreconditionIdle fs) -> At fs
preconditionIdleFlows = listStep "flows"

export
rootExclusive : {r : RootDesc} -> At r -> At r.exclusive
rootExclusive = objStep "exclusive"

export
rootFinish : {r : RootDesc} -> At r -> At r.finish
rootFinish = objStep "finish"

export
rootInput : {r : RootDesc} -> At r -> At r.input
rootInput = objStep "input"

export
rootName : {r : RootDesc} -> At r -> At r.name
rootName = leafStep "name"

export
rootPrecondition : {r : RootDesc} -> At r -> At r.precondition
rootPrecondition = objStep "precondition"

export
rootSourceAt : {r : RootDesc} -> At r -> At r.source
rootSourceAt = objStep "source"

export
rootStart : {r : RootDesc} -> At r -> At r.start
rootStart = listStep "start"

export
rootTrigger : {r : RootDesc} -> At r -> At r.trigger
rootTrigger = objStep "trigger"

export
rootWindow : {r : RootDesc} -> At r -> At r.window
rootWindow = objStep "window"

export
edgeFrom : {e : EdgeDesc} -> At e -> At e.from
edgeFrom = leafStep "from"

export
edgeName : {e : EdgeDesc} -> At e -> At e.name
edgeName = leafStep "name"

export
edgeSpawns : {e : EdgeDesc} -> At e -> At e.spawns
edgeSpawns = listStep "spawns"

export
edgeTo : {e : EdgeDesc} -> At e -> At e.to
edgeTo = leafStep "to"

export
flowResourceName : {r : FlowResourceDesc} -> At r -> At r.name
flowResourceName = leafStep "name"

export
flowResourceSeats : {r : FlowResourceDesc} -> At r -> At r.seats
flowResourceSeats = leafStep "seats"

export
flowEdges : {f : FlowDesc} -> At f -> At f.edges
flowEdges = listStep "edges"

export
flowGroups : {f : FlowDesc} -> At f -> At f.groups
flowGroups = listStep "groups"

export
flowName : {f : FlowDesc} -> At f -> At f.name
flowName = leafStep "name"

export
flowPauseHandles : {f : FlowDesc} -> At f -> At f.pauseHandles
flowPauseHandles = listStep "pauseHandles"

export
flowResources : {f : FlowDesc} -> At f -> At f.resources
flowResources = listStep "resources"

export
flowRoots : {f : FlowDesc} -> At f -> At f.roots
flowRoots = listStep "roots"

export
flowTasks : {f : FlowDesc} -> At f -> At f.tasks
flowTasks = listStep "tasks"

export
flowWriter : {f : FlowDesc} -> At f -> At f.writer
flowWriter = leafStep "writer"

------------------------------------------------------------------------------------------------------------------------
-- Steps: the compile input's sidecars
------------------------------------------------------------------------------------------------------------------------

||| An export's `export` member: the identifier its module exports it by.
export
exportExport : {x : Export} -> At x -> At x.exportName
exportExport = leafStep "export"

||| An export's `module` member.
export
exportModule : {x : Export} -> At x -> At x.modulePath
exportModule = leafStep "module"

export
exportNameAt : {x : Export} -> At x -> At x.name
exportNameAt = leafStep "name"

export
emitMapExports : {m : EmitMap} -> At m -> At m.exports
emitMapExports = listStep "exports"

------------------------------------------------------------------------------------------------------------------------
-- Steps: snapshots
------------------------------------------------------------------------------------------------------------------------

export
snapshotNameAt : {s : SnapshotDesc} -> At s -> At s.name
snapshotNameAt = leafStep "name"

export
snapshotParams : {s : SnapshotDesc} -> At s -> At s.params
snapshotParams = listStep "params"

export
snapshotBodies : {s : SnapshotDesc} -> At s -> At s.bodies
snapshotBodies = listStep "bodies"

export
snapshotBodyName : {b : SnapshotBodyDesc} -> At b -> At b.name
snapshotBodyName = leafStep "name"

export
snapshotBodyCardinality : {b : SnapshotBodyDesc} -> At b -> At b.cardinality
snapshotBodyCardinality = leafStep "cardinality"

export
snapshotBodyRelation : {b : SnapshotBodyDesc} -> At b -> At b.body
snapshotBodyRelation = objStep "body"
