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
||| Steps follow the spec's members: each is `shapeStep` over a shape of the spec (a knot's, an object's, or an inline
||| sum's), the choice that builds the step's parent, and a `ShapeMember` naming one member of the arm it picks, so a
||| step names only a member its spec has and enters only the value that member holds. A member that is a knot or an
||| object is a node of its own; a sequence or a set (whose elements are entered by `places`/`places1`) or a leaf (a
||| name, a word, a number) stands at the object holding it, as a refusal of a leaf always did. A member's place counts
||| the objects of the members before it in the spec's field order, which is the canonical order of names.
|||
||| Every member of every arm of every shape has its named step in Grizzle.Desc.Located.Tables, whose tables are total
||| over the spec: a member, an arm, a knot or an object type added to the spec without its step fails core's build.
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
-- The step primitives: a member of the spec, its place derived from the spec alone
------------------------------------------------------------------------------------------------------------------------

||| A member of an object's fields holding a value of type `t`, by its position in the spec's field order: `MKind`
||| passes an arm's `kind`, which holds no value.
public export
data Member : {0 v : Stratum} -> {0 h : HasKind} -> {0 ts : List Type} -> Fields v h ts -> Type -> Type where
  MHere : {0 n : WireName} -> {0 d : DescTsDoc} -> {0 s : Spec v t} -> {0 fs : Fields v h ts} -> Member (FMember n d s fs) t
  MThere : {0 n : WireName} -> {0 d : DescTsDoc} -> {0 s : Spec v u} -> {0 fs : Fields v h ts} -> Member fs t -> Member (FMember n d s fs) t
  MKind : {0 fs : Fields v NoKind ts} -> Member fs t -> Member (FKind fs) t

||| A member of the arm a choice picks, by the arm's position among the sum's arms.
public export
data ArmMember : Arms v a tss -> Choice tss -> Type -> Type where
  ArmLast : {0 arm : ArmSpec v a ts} -> Member arm.fields t -> ArmMember (ALast arm) (Here hs) t
  ArmHere : {0 arm : ArmSpec v a ts} -> Member arm.fields t -> ArmMember (ACons arm rest) (Here hs) t
  ArmThere : ArmMember rest c t -> ArmMember (ACons arm rest) (There c) t

||| A member of a shape: of a record's fields, or of the arm a choice picks.
public export
data ShapeMember : Shape v a tss -> Choice tss -> Type -> Type where
  InRecord : {0 fs : Fields v NoKind ts} -> Member fs t -> ShapeMember (Record fs b) (Here hs) t
  InArm : ArmMember as c t -> ShapeMember (Sum as) c t

||| The value a member names among its object's values.
public export
valueAt : {fs : Fields v h ts} -> Member fs t -> All ts -> t
valueAt {fs = FMember _ _ _ _} MHere (x :: _) = x
valueAt {fs = FMember _ _ _ _} (MThere m) (_ :: xs) = valueAt m xs
valueAt {fs = FKind _} (MKind m) xs = valueAt m xs

||| The value a member of a shape names, in the arm its choice picks.
public export
memberValue : {sh : Shape v a tss} -> {c : Choice tss} -> ShapeMember sh c t -> t
memberValue {sh = Record fs _} {c = Here hs} (InRecord m) = valueAt m hs
memberValue {sh = Sum as} (InArm m) = go m
  where
    go : {as' : Arms v a uss} -> {c' : Choice uss} -> ArmMember as' c' t -> t
    go {as' = ALast arm} {c' = Here hs} (ArmLast m') = valueAt m' hs
    go {as' = ACons arm _} {c' = Here hs} (ArmHere m') = valueAt m' hs
    go {as' = ACons _ rest} {c' = There c''} (ArmThere m') = go m'

-- A spec's value encoded, in its stratum.
encodeAt : {v : Stratum} -> Spec v a -> a -> Json
encodeAt {v = Inner} s x = encodeIn s x
encodeAt {v = Outer} s x = encodeOut encodeKnot s x

-- Where a member stands: a node of its own (a knot or an object), or at the object holding it (a list or a leaf).
data Stands = OwnNode | AtParent

stands : Spec v a -> Stands
stands (SLeaf _) = AtParent
stands (SList _ _) = AtParent
stands (SList1 _ _) = AtParent
stands (SKnot _) = OwnNode
stands (SObj _) = OwnNode

-- A member's name, where it stands, and the objects of the members before it.
facts : {v : Stratum} -> {fs : Fields v h ts} -> Member fs t -> All ts -> (WireName, Stands, Nat)
facts {fs = FMember n _ s _} MHere _ = (n, stands s, 0)
facts {fs = FMember _ _ s _} (MThere m) (x :: xs) = let (k, d, c) = facts m xs in (k, d, objectCount (encodeAt s x) + c)
facts {fs = FKind _} (MKind m) xs = facts m xs

-- The facts of a member of the arm a choice picks.
shapeFacts : {v : Stratum} -> {sh : Shape v a tss} -> {c : Choice tss} -> ShapeMember sh c t -> (WireName, Stands, Nat)
shapeFacts {sh = Record fs _} {c = Here hs} (InRecord m) = facts m hs
shapeFacts {sh = Sum as} (InArm m) = go m
  where
    go : {as' : Arms v a uss} -> {c' : Choice uss} -> ArmMember as' c' t -> (WireName, Stands, Nat)
    go {as' = ALast arm} {c' = Here hs} (ArmLast m') = facts m' hs
    go {as' = ACons arm _} {c' = Here hs} (ArmHere m') = facts m' hs
    go {as' = ACons _ rest} {c' = There c''} (ArmThere m') = go m'

||| The place of a member of the value a shape and a choice build: its name, and whether it is a node of its own, read
||| off the spec, and the objects before it counted from the values the choice holds. A step names only a member the
||| spec has, and enters only the value that member holds.
export
shapeStep : {v : Stratum} -> (sh : Shape v a tss) -> (c : Choice tss) -> (m : ShapeMember sh c t)
         -> At (injectOf sh c) -> At (memberValue m)
shapeStep sh c m (MkAt tr ns) =
  let (k, d, n) = shapeFacts m in
  MkAt (AtKey k.text :: tr) (let o = fst (Force ns) in case d of
    OwnNode => (S o + n, S (S o + n))
    AtParent => (o, S o + n))

||| The type of a list's element at a position.
public export
TyAt : (ts : List Type) -> Fin (length ts) -> Type
TyAt (t :: _) FZ = t
TyAt (_ :: ts) (FS i) = TyAt ts i

||| The value of a list of values at a position.
public export
indexAll : {ts : List Type} -> (i : Fin (length ts)) -> All ts -> TyAt ts i
indexAll {ts = _ :: _} FZ (x :: _) = x
indexAll {ts = _ :: _} (FS i) (_ :: xs) = indexAll i xs

||| A step into member `i` of arm `a` of a shape: from the place of the value the arm's values build to the member's.
public export
StepInto : {tss : List (List Type)} -> (sh : Shape v x tss) -> (a : Fin (length tss)) -> Fin (length (ArmAt tss a)) -> Type
StepInto sh a i = (hs : All (ArmAt tss a)) -> At (injectOf sh (pick a hs)) -> At (indexAll i hs)

||| A step into every member of every arm of a shape: a table of this type, total with no catch-all clause, names one
||| step per member, so a member, an arm or a shape added to the spec without its step leaves a case uncovered.
public export
Exhaustive : {tss : List (List Type)} -> Shape v x tss -> Type
Exhaustive sh = (a : Fin (length tss)) -> (i : Fin (length (ArmAt tss a))) -> StepInto sh a i

-- The place a value takes at preorder index `here`, inside the object at `owner`: its own when it is an object.
placeAt : (owner : Nat) -> (here : Nat) -> Json -> (Nat, Nat)
placeAt _ here (JObject _) = (here, S here)
placeAt owner here _ = (owner, here)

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
numericPrecision = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [p])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
fixedPrecision : {p, s : SafeInt} -> At (PrecisionFixed p s) -> At p
fixedPrecision = shapeStep (knotShape KNumericPrecision)
  (There $ There $ Here [p, s])
  (InArm $ ArmThere $ ArmThere $ ArmLast $ MKind MHere)

export
fixedScale : {p, s : SafeInt} -> At (PrecisionFixed p s) -> At s
fixedScale = shapeStep (knotShape KNumericPrecision)
  (There $ There $ Here [p, s])
  (InArm $ ArmThere $ ArmThere $ ArmLast $ MKind $ MThere MHere)

export
atMostBytes : {b : SafeInt} -> At (BytesAtMost b) -> At b
atMostBytes = shapeStep (knotShape KByteBound) (There (Here [b])) (InArm (ArmThere (ArmHere MHere)))

export
besideFields : {fs : NonEmpty TypeDesc} -> At (BytesBeside fs) -> At fs
besideFields = shapeStep (knotShape KByteBound) (There (There (Here [fs]))) (InArm (ArmThere (ArmThere (ArmLast (MHere)))))

export
someValues : {vs : NonEmpty Name} -> At (SubsetSome vs) -> At vs
someValues = shapeStep (knotShape KEnumSubset) (There (Here [vs])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
textPatterns : {ps : List PatternDesc} -> {b : ByteBoundDesc} -> At (TypeText ps b) -> At ps
textPatterns = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ Here [b, ps])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)

export
textBytes : {ps : List PatternDesc} -> {b : ByteBoundDesc} -> At (TypeText ps b) -> At b
textBytes = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ Here [b, ps])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
rangeEndpoint : {e : TypeDesc} -> At (TypeRange e) -> At e
rangeEndpoint = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ Here [e])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
vectorDimensions : {d : SafeInt} -> At (TypeVector d) -> At d
vectorDimensions = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ Here [d])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
byteaBytes : {b : ByteBoundDesc} -> {c : ByteContent} -> At (TypeBytea b c) -> At b
byteaBytes = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ Here [b, c])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
byteaContent : {b : ByteBoundDesc} -> {c : ByteContent} -> At (TypeBytea b c) -> At c
byteaContent = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ Here [b, c])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere MHere)

export
searchConfiguration : {c : SearchConfig} -> At (TypeSearch c) -> At c
searchConfiguration = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ Here [c])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
refinementTypeName : {n : Name} -> At (TypeRefinement n) -> At n
refinementTypeName = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ Here [n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmHere $ MKind MHere)

export
sumTypeName : {n : Name} -> At (TypeSum n) -> At n
sumTypeName = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ Here [n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmHere $ MKind MHere)

export
enumTypeName : {n : Name} -> {o : EnumSubsetDesc} -> At (TypeEnum n o) -> At n
enumTypeName = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ Here [n, o])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
enumTypeOnly : {n : Name} -> {o : EnumSubsetDesc} -> At (TypeEnum n o) -> At o
enumTypeOnly = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ Here [n, o])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmHere $ MKind $ MThere MHere)

export
setTypeEnumeration : {e : Name} -> At (TypeSet e) -> At e
setTypeEnumeration = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
patternTypeFlags : {fs : List MatchFlag} -> At (TypePattern fs) -> At fs
patternTypeFlags = shapeStep (knotShape KType)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [fs])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
patternSource : {s : PatternSource} -> {f : PatternFlags} -> At (MkPattern s f) -> At s
patternSource = shapeStep (knotShape KPattern) (Here [f, s]) (InRecord (MThere MHere))

export
patternFlags : {s : PatternSource} -> {f : PatternFlags} -> At (MkPattern s f) -> At f
patternFlags = shapeStep (knotShape KPattern) (Here [f, s]) (InRecord MHere)

export
attributeName : {n : Name} -> {t : TypeDesc} -> At (MkAttribute n t) -> At n
attributeName = shapeStep (knotShape KAttribute) (Here [n, t]) (InRecord MHere)

export
attributeType : {n : Name} -> {t : TypeDesc} -> At (MkAttribute n t) -> At t
attributeType = shapeStep (knotShape KAttribute) (Here [n, t]) (InRecord (MThere MHere))

------------------------------------------------------------------------------------------------------------------------
-- Steps: values and expressions
------------------------------------------------------------------------------------------------------------------------

export
valueTextText : {t : PgText} -> At (ValueText t) -> At t
valueTextText = shapeStep (knotShape KValue) (Here [t]) (InArm (ArmHere (MKind MHere)))

export
valueIntegerText : {i : IntegerText} -> At (ValueInteger i) -> At i
valueIntegerText = shapeStep (knotShape KValue) (There (Here [i])) (InArm (ArmThere (ArmHere MHere)))

export
valueDecimalText : {d : DecimalText} -> At (ValueDecimal d) -> At d
valueDecimalText = shapeStep (knotShape KValue) (There (There (Here [d]))) (InArm (ArmThere (ArmThere (ArmHere MHere))))

export
valueBooleanValue : {b : Bool} -> At (ValueBoolean b) -> At b
valueBooleanValue = shapeStep (knotShape KValue)
  (There $ There $ There $ Here [b])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
attributeAtom : {a : SafeNat} -> {n : Name} -> At (ExprAttribute a n) -> At a
attributeAtom = shapeStep (knotShape KExpr) (Here [a, n]) (InArm (ArmHere MHere))

export
attributeAttribute : {a : SafeNat} -> {n : Name} -> At (ExprAttribute a n) -> At n
attributeAttribute = shapeStep (knotShape KExpr) (Here [a, n]) (InArm (ArmHere (MThere MHere)))

export
outerAttribute : {n : Name} -> At (ExprOuter n) -> At n
outerAttribute = shapeStep (knotShape KExpr) (There (Here [n])) (InArm (ArmThere (ArmHere MHere)))

export
paramName : {n : Name} -> At (ExprParam n) -> At n
paramName = shapeStep (knotShape KExpr) (There (There (Here [n]))) (InArm (ArmThere (ArmThere (ArmHere (MKind MHere)))))

export
claimClaims : {c, a : Name} -> At (ExprClaim c a) -> At c
claimClaims = shapeStep (knotShape KExpr)
  (There $ There $ There $ Here [a, c])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere MHere)

export
claimAttribute : {c, a : Name} -> At (ExprClaim c a) -> At a
claimAttribute = shapeStep (knotShape KExpr)
  (There $ There $ There $ Here [a, c])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
fieldAttribute : {n : Name} -> At (ExprField n) -> At n
fieldAttribute = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ Here [n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
rowAttribute : {n : Name} -> At (ExprRow n) -> At n
rowAttribute = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ Here [n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
inputAttribute : {n : Name} -> At (ExprInput n) -> At n
inputAttribute = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ Here [n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
outputAttribute : {n : Name} -> At (ExprOutput n) -> At n
outputAttribute = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ Here [n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
elementAttribute : {n : Name} -> At (ExprElementAttribute n) -> At n
elementAttribute = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmHere MHere)

export
literalValue : {v : ValueDesc} -> At (ExprLiteral v) -> At v
literalValue = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [v])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
computeFn : {fn : ComputeFn} -> {as : List ExprDesc} -> At (ExprCompute fn as) -> At fn
computeFn = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [as, fn])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere MHere)

export
computeArgs : {fn : ComputeFn} -> {as : List ExprDesc} -> At (ExprCompute fn as) -> At as
computeArgs = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [as, fn])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
compareOp : {op : CompareOp} -> {l, r : ExprDesc} -> At (ExprCompare op l r) -> At op
compareOp = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [l, op, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind $ MThere MHere)

export
compareLeft : {op : CompareOp} -> {l, r : ExprDesc} -> At (ExprCompare op l r) -> At l
compareLeft = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [l, op, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
compareRight : {op : CompareOp} -> {l, r : ExprDesc} -> At (ExprCompare op l r) -> At r
compareRight = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [l, op, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind $ MThere $ MThere MHere)

export
andArgs : {as : NonEmpty ExprDesc} -> At (ExprAnd as) -> At as
andArgs = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ Here [as])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
orArgs : {as : NonEmpty ExprDesc} -> At (ExprOr as) -> At as
orArgs = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ Here [as])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
notArg : {a : ExprDesc} -> At (ExprNot a) -> At a
notArg = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ Here [a])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
condPred : {p, t, f : ExprDesc} -> At (ExprCond p t f) -> At p
condPred = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ Here [p, f, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
condWhenTrue : {p, t, f : ExprDesc} -> At (ExprCond p t f) -> At t
condWhenTrue = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ Here [p, f, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind $ MThere $
   MThere MHere)

export
condWhenFalse : {p, t, f : ExprDesc} -> At (ExprCond p t f) -> At f
condWhenFalse = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ Here [p, f, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind $
   MThere MHere)

export
betweenArg : {a, lo, hi : ExprDesc} -> At (ExprBetween a lo hi) -> At a
betweenArg = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ Here [a, hi, lo])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
betweenLow : {a, lo, hi : ExprDesc} -> At (ExprBetween a lo hi) -> At lo
betweenLow = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ Here [a, hi, lo])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $
   MThere $ MKind MHere)

export
betweenHigh : {a, lo, hi : ExprDesc} -> At (ExprBetween a lo hi) -> At hi
betweenHigh = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ Here [a, hi, lo])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MThere MHere)

export
inArg : {a : ExprDesc} -> {vs : NonEmpty ValueDesc} -> At (ExprIn a vs) -> At a
inArg = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ Here [a, vs])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmHere MHere)

export
inValues : {a : ExprDesc} -> {vs : NonEmpty ValueDesc} -> At (ExprIn a vs) -> At vs
inValues = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ Here [a, vs])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmHere $ MThere $ MKind MHere)

export
castTo : {t : TypeDesc} -> {a : ExprDesc} -> At (ExprCast t a) -> At t
castTo = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ Here [a, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmHere $ MThere $ MKind MHere)

export
castArg : {t : TypeDesc} -> {a : ExprDesc} -> At (ExprCast t a) -> At a
castArg = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ Here [a, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmHere MHere)

export
semijoinSource : {s : SourceDesc} -> {bs : List BindingDesc} -> At (ExprSemijoin s bs) -> At s
semijoinSource = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ Here [bs, s])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)

export
semijoinBindings : {s : SourceDesc} -> {bs : List BindingDesc} -> At (ExprSemijoin s bs) -> At bs
semijoinBindings = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ Here [bs, s])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmHere MHere)

export
antijoinSource : {s : SourceDesc} -> {bs : List BindingDesc} -> At (ExprAntijoin s bs) -> At s
antijoinSource = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [bs, s])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)

export
antijoinBindings : {s : SourceDesc} -> {bs : List BindingDesc} -> At (ExprAntijoin s bs) -> At bs
antijoinBindings = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [bs, s])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
callFunction : {f : Name} -> {as : List ArgumentDesc} -> At (ExprCall f as) -> At f
callFunction = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [as, f])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere MHere)

export
callArgs : {f : Name} -> {as : List ArgumentDesc} -> At (ExprCall f as) -> At as
callArgs = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [as, f])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
constantAtRelation : {r, a : Name} -> {k : NonEmpty ExprDesc} -> At (ExprConstantAt r a k) -> At r
constantAtRelation = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [a, k, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MThere $ MKind MHere)

export
constantAtAttribute : {r, a : Name} -> {k : NonEmpty ExprDesc} -> At (ExprConstantAt r a k) -> At a
constantAtAttribute = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [a, k, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
constantAtKey : {r, a : Name} -> {k : NonEmpty ExprDesc} -> At (ExprConstantAt r a k) -> At k
constantAtKey = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [a, k, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere MHere)

export
constantHasRelation : {r : Name} -> {k : NonEmpty ExprDesc} -> At (ExprConstantHas r k) -> At r
constantHasRelation = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [k, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)

export
constantHasKey : {r : Name} -> {k : NonEmpty ExprDesc} -> At (ExprConstantHas r k) -> At k
constantHasKey = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [k, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
sumTagArg : {a : ExprDesc} -> At (ExprSumTag a) -> At a
sumTagArg = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [a])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
sumAttributeArg : {a : ExprDesc} -> {t, n : Name} -> At (ExprSumAttribute a t n) -> At a
sumAttributeArg = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [a, n, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
sumAttributeTag : {a : ExprDesc} -> {t, n : Name} -> At (ExprSumAttribute a t n) -> At t
sumAttributeTag = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [a, n, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MThere $
   MKind MHere)

export
sumAttributeAttribute : {a : ExprDesc} -> {t, n : Name} -> At (ExprSumAttribute a t n) -> At n
sumAttributeAttribute = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [a, n, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere MHere)

export
sumMakeSum : {s, t : Name} -> {as : List ArgumentDesc} -> At (ExprSumMake s t as) -> At s
sumMakeSum = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ Here [as, s, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $
   MKind MHere)

export
sumMakeTag : {s, t : Name} -> {as : List ArgumentDesc} -> At (ExprSumMake s t as) -> At t
sumMakeTag = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ Here [as, s, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $
   MKind $ MThere MHere)

export
sumMakeAttributes : {s, t : Name} -> {as : List ArgumentDesc} -> At (ExprSumMake s t as) -> At as
sumMakeAttributes = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ Here [as, s, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
casesSubject : {s : ExprDesc} -> {as : NonEmpty CaseArmDesc} -> At (ExprCases s as) -> At s
casesSubject = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ Here [as, s])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmLast $ MThere $ MKind MHere)

export
casesArms : {s : ExprDesc} -> {as : NonEmpty CaseArmDesc} -> At (ExprCases s as) -> At as
casesArms = shapeStep (knotShape KExpr)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   There $ There $ Here [as, s])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmLast MHere)

export
bindingAttribute : {a : Name} -> {v : ExprDesc} -> At (MkBinding a v) -> At a
bindingAttribute = shapeStep (knotShape KBinding) (Here [a, v]) (InRecord MHere)

export
bindingValue : {a : Name} -> {v : ExprDesc} -> At (MkBinding a v) -> At v
bindingValue = shapeStep (knotShape KBinding) (Here [a, v]) (InRecord (MThere MHere))

export
argumentName : {n : Name} -> {v : ExprDesc} -> At (MkArgument n v) -> At n
argumentName = shapeStep (knotShape KArgument) (Here [n, v]) (InRecord MHere)

export
argumentValue : {n : Name} -> {v : ExprDesc} -> At (MkArgument n v) -> At v
argumentValue = shapeStep (knotShape KArgument) (Here [n, v]) (InRecord (MThere MHere))

export
caseArmTag : {t : Name} -> {v : ExprDesc} -> At (MkCaseArm t v) -> At t
caseArmTag = shapeStep (knotShape KCaseArm) (Here [t, v]) (InRecord MHere)

export
caseArmValue : {t : Name} -> {v : ExprDesc} -> At (MkCaseArm t v) -> At v
caseArmValue = shapeStep (knotShape KCaseArm) (Here [t, v]) (InRecord (MThere MHere))

export
sourceRelationName : {n : Name} -> At (SourceRelation n) -> At n
sourceRelationName = shapeStep (knotShape KSource) (Here [n]) (InArm (ArmHere (MKind MHere)))

export
sourceQueryName : {n : Name} -> {bs : List ArgumentDesc} -> {rs : List RowsArgumentDesc} -> At (SourceQuery n bs rs) -> At n
sourceQueryName = shapeStep (knotShape KSource)
  (There $ Here [bs, n, rs])
  (InArm $ ArmThere $ ArmHere $ MThere $ MKind MHere)

export
sourceQueryBind : {n : Name} -> {bs : List ArgumentDesc} -> {rs : List RowsArgumentDesc} -> At (SourceQuery n bs rs) -> At bs
sourceQueryBind = shapeStep (knotShape KSource) (There (Here [bs, n, rs])) (InArm (ArmThere (ArmHere MHere)))

export
sourceQueryRows : {n : Name} -> {bs : List ArgumentDesc} -> {rs : List RowsArgumentDesc} -> At (SourceQuery n bs rs) -> At rs
sourceQueryRows = shapeStep (knotShape KSource)
  (There $ Here [bs, n, rs])
  (InArm $ ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)

export
rowsArgumentName : {n : Name} -> {v : RelationExprDesc} -> At (MkRowsArgument n v) -> At n
rowsArgumentName = shapeStep (knotShape KRowsArgument) (Here [n, v]) (InRecord MHere)

export
rowsArgumentValue : {n : Name} -> {v : RelationExprDesc} -> At (MkRowsArgument n v) -> At v
rowsArgumentValue = shapeStep (knotShape KRowsArgument) (Here [n, v]) (InRecord (MThere MHere))

||| A set-returning builtin's members stand on its source's own node (the wire flattens the call into the source's arm).
export
restText : {t, p : ExprDesc} -> At (SourceBuiltin (BuiltinRest t p)) -> At t
restText = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ Here [p, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind $ MThere MHere)

export
restPrefix : {t, p : ExprDesc} -> At (SourceBuiltin (BuiltinRest t p)) -> At p
restPrefix = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ Here [p, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
seriesLow : {l, h : ExprDesc} -> At (SourceBuiltin (BuiltinSeries l h)) -> At l
seriesLow = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ Here [h, l])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)

export
seriesHigh : {l, h : ExprDesc} -> At (SourceBuiltin (BuiltinSeries l h)) -> At h
seriesHigh = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ Here [h, l])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
splitText : {t : ExprDesc} -> {s : Separator} -> At (SourceBuiltin (BuiltinSplit t s)) -> At t
splitText = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ There $ Here [s, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind $
   MThere MHere)

export
splitSeparator : {t : ExprDesc} -> {s : Separator} -> At (SourceBuiltin (BuiltinSplit t s)) -> At s
splitSeparator = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ There $ Here [s, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind MHere)

export
splitLastText : {t : ExprDesc} -> {s : Separator} -> At (SourceBuiltin (BuiltinSplitLast t s)) -> At t
splitLastText = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [s, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind $ MThere MHere)

export
splitLastSeparator : {t : ExprDesc} -> {s : Separator} -> At (SourceBuiltin (BuiltinSplitLast t s)) -> At s
splitLastSeparator = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [s, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind MHere)

export
tokensText : {t : ExprDesc} -> At (SourceBuiltin (BuiltinTokens t)) -> At t
tokensText = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmHere $ MKind MHere)

export
sourceAddedRelation : {r : Name} -> At (SourceAdded r) -> At r
sourceAddedRelation = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmHere $ MKind MHere)

export
sourceSumArmCell : {c : ExprDesc} -> {t : Name} -> At (SourceSumArm c t) -> At c
sourceSumArmCell = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [c, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmHere MHere)

export
sourceSumArmTag : {c : ExprDesc} -> {t : Name} -> At (SourceSumArm c t) -> At t
sourceSumArmTag = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [c, t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)

export
sourceRequestRoot : {r : Name} -> At (SourceRequest r) -> At r
sourceRequestRoot = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
sourceRequestSequenceField : {r : Name} -> {f : Name} -> At (SourceRequestSequence r f) -> At f
sourceRequestSequenceField = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [f, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmLast MHere)

export
sourceRequestSequenceRoot : {r : Name} -> {f : Name} -> At (SourceRequestSequence r f) -> At r
sourceRequestSequenceRoot = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [f, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmLast $ MThere $ MKind MHere)

export
sourceLetName : {n : Name} -> At (SourceLet n) -> At n
sourceLetName = shapeStep (knotShape KSource)
  (There $ There $ There $ Here [n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
sourceRelationParamName : {n : Name} -> At (SourceRelationParam n) -> At n
sourceRelationParamName = shapeStep (knotShape KSource)
  (There $ There $ Here [n])
  (InArm $ ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
sourceCallFunction : {f : Name} -> {as : List ArgumentDesc} -> At (SourceCall f as) -> At f
sourceCallFunction = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ Here [as, f])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere MHere)

export
sourceCallArgs : {f : Name} -> {as : List ArgumentDesc} -> At (SourceCall f as) -> At as
sourceCallArgs = shapeStep (knotShape KSource)
  (There $ There $ There $ There $ There $ Here [as, f])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

------------------------------------------------------------------------------------------------------------------------
-- Steps: relation expressions and spawns
------------------------------------------------------------------------------------------------------------------------

export
headTermValue : {v : ExprDesc} -> At (HeadTerm v) -> At v
headTermValue = shapeStep (knotShape KHead) (Here [v]) (InArm (ArmHere (MKind MHere)))

export
headAggregateFn : {f : AggregateFn} -> {a : ExprDesc} -> At (HeadAggregate f a) -> At f
headAggregateFn = shapeStep (knotShape KHead)
  (There $ There $ There $ Here [a, f])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmLast $ MThere MHere)

export
headAggregateArg : {f : AggregateFn} -> {a : ExprDesc} -> At (HeadAggregate f a) -> At a
headAggregateArg = shapeStep (knotShape KHead)
  (There $ There $ There $ Here [a, f])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmLast MHere)

export
projectedName : {n : Name} -> {h : HeadDesc} -> At (MkProjected n h) -> At n
projectedName = shapeStep (knotShape KProjected) (Here [h, n]) (InRecord (MThere MHere))

export
projectedHead : {n : Name} -> {h : HeadDesc} -> At (MkProjected n h) -> At h
projectedHead = shapeStep (knotShape KProjected) (Here [h, n]) (InRecord MHere)

export
atomSource : {s : SourceDesc} -> {bs : List BindingDesc} -> At (MkAtom s bs) -> At s
atomSource = shapeStep (knotShape KAtom) (Here [bs, s]) (InRecord (MThere MHere))

export
atomBindings : {s : SourceDesc} -> {bs : List BindingDesc} -> At (MkAtom s bs) -> At bs
atomBindings = shapeStep (knotShape KAtom) (Here [bs, s]) (InRecord MHere)

export
ruleAtoms : {as : List AtomDesc} -> {s : List ExprDesc} -> {p : NonEmpty ProjectedDesc} -> At (MkRule as s p) -> At as
ruleAtoms = shapeStep (knotShape KRule) (Here [as, p, s]) (InRecord MHere)

export
ruleSelection : {as : List AtomDesc} -> {s : List ExprDesc} -> {p : NonEmpty ProjectedDesc} -> At (MkRule as s p) -> At s
ruleSelection = shapeStep (knotShape KRule) (Here [as, p, s]) (InRecord (MThere (MThere MHere)))

export
ruleProjection : {as : List AtomDesc} -> {s : List ExprDesc} -> {p : NonEmpty ProjectedDesc} -> At (MkRule as s p) -> At p
ruleProjection = shapeStep (knotShape KRule) (Here [as, p, s]) (InRecord (MThere MHere))

export
orderingAttribute : {a : Name} -> {d : Direction} -> At (MkOrdering a d) -> At a
orderingAttribute = shapeStep (knotShape KOrdering) (Here [a, d]) (InRecord MHere)

export
orderingDirection : {a : Name} -> {d : Direction} -> At (MkOrdering a d) -> At d
orderingDirection = shapeStep (knotShape KOrdering) (Here [a, d]) (InRecord (MThere MHere))

export
countLiteral : {n : SafeInt} -> At (CountLiteral n) -> At n
countLiteral = shapeStep (knotShape KCount) (Here [n]) (InArm (ArmHere MHere))

export
countParamName : {n : Name} -> At (CountParam n) -> At n
countParamName = shapeStep (knotShape KCount) (There (Here [n])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
rulesArms : {rs : NonEmpty RuleDesc} -> At (RelRules rs) -> At rs
rulesArms = shapeStep (knotShape KRelation) (Here [rs]) (InArm (ArmHere MHere))

||| A constant relation's body: the wire flattens the body's members into the arm, so the body stands at the arm's node.
export
relValuesBody : {h : NonEmpty AttributeDesc} -> {0 o : keysAscend (attributeKeys (neToList h)) = True}
             -> {ts : List (Vect (neLength h) ValueDesc)} -> At (RelValues h o ts) -> At (MkValuesBody h o ts)
relValuesBody (MkAt t ns) = MkAt t ns

-- The members of FValues that hold a list, which no `Member` reaches (FValues reads the body as one value).
data ValuesMember = ValuesHeading | ValuesTuples

valuesName : ValuesMember -> WireName
valuesName ValuesHeading = wire "heading"
valuesName ValuesTuples = wire "tuples"

-- FValues' members are the heading, the kind and the tuples, in this (canonical) order: a spec change to them breaks
-- this, and with it `valuesBefore`.
0 valuesNames : fieldNames FValues = [(valuesName ValuesHeading).text, "kind", (valuesName ValuesTuples).text]
valuesNames = Refl

-- The objects of the body's members before member `m` (valuesNames' order): none before the heading; the heading's
-- attributes before the tuples (the kind, a text, holds none).
valuesBefore : ValuesMember -> ValuesBody -> Nat
valuesBefore ValuesHeading _ = Z
valuesBefore ValuesTuples (MkValuesBody (MkNonEmpty a as) _ _) = objectCount (JArray (encodeAttribute a :: encodeHeading as))

-- A list member of a constant relation's body, at the body's object: its path segment is the member's name.
valuesStep : {parent : ValuesBody} -> ValuesMember -> At parent -> At child
valuesStep m (MkAt t ns) = MkAt (AtKey (valuesName m).text :: t) (let o = fst (Force ns) in (o, S o + valuesBefore m parent))

export
relValuesHeading : {b : ValuesBody} -> At b -> At b.heading
relValuesHeading = valuesStep ValuesHeading

export
relValuesTuples : {b : ValuesBody} -> At b -> At b.tuples
relValuesTuples = valuesStep ValuesTuples


export
recursiveHeading : {h : NonEmpty AttributeDesc} -> {b, i : NonEmpty RuleDesc} -> At (RelRecursive h b i) -> At h
recursiveHeading = shapeStep (knotShape KRelation)
  (There $ There $ Here [b, h, i])
  (InArm $ ArmThere $ ArmThere $ ArmHere $ MThere MHere)

export
recursiveBase : {h : NonEmpty AttributeDesc} -> {b, i : NonEmpty RuleDesc} -> At (RelRecursive h b i) -> At b
recursiveBase = shapeStep (knotShape KRelation)
  (There $ There $ Here [b, h, i])
  (InArm $ ArmThere $ ArmThere $ ArmHere MHere)

export
recursiveInductive : {h : NonEmpty AttributeDesc} -> {b, i : NonEmpty RuleDesc} -> At (RelRecursive h b i) -> At i
recursiveInductive = shapeStep (knotShape KRelation)
  (There $ There $ Here [b, h, i])
  (InArm $ ArmThere $ ArmThere $ ArmHere $ MThere $ MThere MHere)

export
nestInput : {i, ch : RelationExprDesc} -> {n : Name} -> {c : Cardinality} -> At (RelNest i n c ch) -> At i
nestInput = shapeStep (knotShape KRelation)
  (There $ There $ There $ Here [c, ch, i, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MThere MHere)

export
nestName : {i, ch : RelationExprDesc} -> {n : Name} -> {c : Cardinality} -> At (RelNest i n c ch) -> At n
nestName = shapeStep (knotShape KRelation)
  (There $ There $ There $ Here [c, ch, i, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MThere $ MThere $ MKind MHere)

export
nestCardinality : {i, ch : RelationExprDesc} -> {n : Name} -> {c : Cardinality} -> At (RelNest i n c ch) -> At c
nestCardinality = shapeStep (knotShape KRelation)
  (There $ There $ There $ Here [c, ch, i, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
nestChild : {i, ch : RelationExprDesc} -> {n : Name} -> {c : Cardinality} -> At (RelNest i n c ch) -> At ch
nestChild = shapeStep (knotShape KRelation)
  (There $ There $ There $ Here [c, ch, i, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere MHere)

export
orderInput : {i : RelationExprDesc} -> {by : NonEmpty OrderingDesc} -> At (RelOrder i by) -> At i
orderInput = shapeStep (knotShape KRelation)
  (There $ There $ There $ There $ Here [by, i])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere MHere)

export
orderBy : {i : RelationExprDesc} -> {by : NonEmpty OrderingDesc} -> At (RelOrder i by) -> At by
orderBy = shapeStep (knotShape KRelation)
  (There $ There $ There $ There $ Here [by, i])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
takeInput : {i : RelationExprDesc} -> {c : CountDesc} -> At (RelTake i c) -> At i
takeInput = shapeStep (knotShape KRelation)
  (There $ There $ There $ There $ There $ Here [c, i])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere MHere)

export
takeCount : {i : RelationExprDesc} -> {c : CountDesc} -> At (RelTake i c) -> At c
takeCount = shapeStep (knotShape KRelation)
  (There $ There $ There $ There $ There $ Here [c, i])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
nearestInput : {i : RelationExprDesc} -> {by : Name} -> {c : CountDesc} -> At (RelNearest i by c) -> At i
nearestInput = shapeStep (knotShape KRelation)
  (There $ There $ There $ There $ There $ There $ Here [by, c, i])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MThere MHere)

export
nearestBy : {i : RelationExprDesc} -> {by : Name} -> {c : CountDesc} -> At (RelNearest i by c) -> At by
nearestBy = shapeStep (knotShape KRelation)
  (There $ There $ There $ There $ There $ There $ Here [by, c, i])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
nearestCount : {i : RelationExprDesc} -> {by : Name} -> {c : CountDesc} -> At (RelNearest i by c) -> At c
nearestCount = shapeStep (knotShape KRelation)
  (There $ There $ There $ There $ There $ There $ Here [by, c, i])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere MHere)

export
pageInput : {i : RelationExprDesc} -> {by : NonEmpty OrderingDesc} -> {f : PageForm} -> At (RelPage i by f) -> At i
pageInput = shapeStep (knotShape KRelation)
  (There $ There $ There $ There $ There $ There $ There $ Here [by, f, i])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmLast $ MThere $ MThere MHere)

export
pageBy : {i : RelationExprDesc} -> {by : NonEmpty OrderingDesc} -> {f : PageForm} -> At (RelPage i by f) -> At by
pageBy = shapeStep (knotShape KRelation)
  (There $ There $ There $ There $ There $ There $ There $ Here [by, f, i])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmLast MHere)

export
pageFormOf : {i : RelationExprDesc} -> {by : NonEmpty OrderingDesc} -> {f : PageForm} -> At (RelPage i by f) -> At f
pageFormOf = shapeStep (knotShape KRelation)
  (There $ There $ There $ There $ There $ There $ There $ Here [by, f, i])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmLast $ MThere MHere)

export
spawnOneTarget : {t : Name} -> {i : List ArgumentDesc} -> At (SpawnOne t i) -> At t
spawnOneTarget = shapeStep (knotShape KSpawn) (Here [i, t]) (InArm (ArmHere (MThere (MKind MHere))))

export
spawnOneInput : {t : Name} -> {i : List ArgumentDesc} -> At (SpawnOne t i) -> At i
spawnOneInput = shapeStep (knotShape KSpawn) (Here [i, t]) (InArm (ArmHere MHere))

export
spawnEachOf : {o : SpawnOf} -> {s, t : Name} -> {i : List ArgumentDesc} -> At (SpawnEach o s t i) -> At o
spawnEachOf = shapeStep (knotShape KSpawn)
  (There $ Here [i, o, s, t])
  (InArm $ ArmThere $ ArmHere $ MThere $ MKind MHere)

export
spawnEachSequence : {o : SpawnOf} -> {s, t : Name} -> {i : List ArgumentDesc} -> At (SpawnEach o s t i) -> At s
spawnEachSequence = shapeStep (knotShape KSpawn)
  (There $ Here [i, o, s, t])
  (InArm $ ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)

export
spawnEachTarget : {o : SpawnOf} -> {s, t : Name} -> {i : List ArgumentDesc} -> At (SpawnEach o s t i) -> At t
spawnEachTarget = shapeStep (knotShape KSpawn)
  (There $ Here [i, o, s, t])
  (InArm $ ArmThere $ ArmHere $ MThere $ MKind $ MThere $ MThere MHere)

export
spawnEachInput : {o : SpawnOf} -> {s, t : Name} -> {i : List ArgumentDesc} -> At (SpawnEach o s t i) -> At i
spawnEachInput = shapeStep (knotShape KSpawn) (There (Here [i, o, s, t])) (InArm (ArmThere (ArmHere MHere)))

export
spawnByArmAttribute : {a : Name} -> {as : NonEmpty ArmSpawnsDesc} -> At (SpawnByArm a as) -> At a
spawnByArmAttribute = shapeStep (knotShape KSpawn)
  (There $ There $ Here [as, a])
  (InArm $ ArmThere $ ArmThere $ ArmLast $ MThere MHere)

export
spawnByArmArms : {a : Name} -> {as : NonEmpty ArmSpawnsDesc} -> At (SpawnByArm a as) -> At as
spawnByArmArms = shapeStep (knotShape KSpawn)
  (There $ There $ Here [as, a])
  (InArm $ ArmThere $ ArmThere $ ArmLast MHere)

export
armSpawnsTag : {t : Name} -> {ss : List SpawnDesc} -> At (MkArmSpawns t ss) -> At t
armSpawnsTag = shapeStep (knotShape KArmSpawns) (Here [ss, t]) (InRecord (MThere MHere))

export
armSpawnsSpawns : {t : Name} -> {ss : List SpawnDesc} -> At (MkArmSpawns t ss) -> At ss
armSpawnsSpawns = shapeStep (knotShape KArmSpawns) (Here [ss, t]) (InRecord MHere)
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
export Encoded PremiseDesc where encoding x = encodeChoice encodeKnot (Sum premiseArms) (premiseFrom x)
export Encoded SnapshotBodyDesc where encoding = encodeOut encodeKnot (SObj snapshotBodyObj)
export Encoded SnapshotDesc where encoding = encodeOut encodeKnot (SObj snapshotObj)

-- 2.3 Relations
export Encoded ClockingDesc where encoding x = encodeChoice encodeKnot (Sum clockingArms) (clockingFrom x)
export Encoded WriteModeDesc where encoding x = encodeChoice encodeKnot (Sum writeModeArms) (writeModeFrom x)
export Encoded PositionOrderDesc where encoding x = encodeChoice encodeKnot (Sum positionOrderArms) (positionOrderFrom x)
export Encoded WritingDesc where encoding x = encodeChoice encodeKnot (Sum writingArms) (writingFrom x)
export Encoded SequenceWritingDesc where encoding x = encodeChoice encodeKnot (Sum sequenceWritingArms) (sequenceWritingFrom x)
export Encoded BaseAttributeDesc where encoding = encodeOut encodeKnot (SObj baseAttributeObj)
export Encoded ImportPinDesc where encoding x = encodeChoice encodeKnot (Sum importPinArms) (importPinFrom x)
export Encoded ImportSourceDesc where encoding = encodeOut encodeKnot (SObj importSourceObj)
export Encoded DerivedKeyDesc where encoding x = encodeChoice encodeKnot (Sum derivedKeyArms) (derivedKeyFrom x)
export Encoded DefinitionDesc where encoding x = encodeChoice encodeKnot (Sum definitionArms) (definitionFrom x)
export Encoded RelationDesc where encoding = encodeOut encodeKnot (SObj relationObj)

-- 2.4 Constraints, lock groups, functions
export Encoded TermDesc where encoding x = encodeChoice encodeKnot (Sum termArms) (termFrom x)
export Encoded SideDesc where encoding = encodeOut encodeKnot (SObj sideObj)
export Encoded SlotsDesc where encoding = encodeOut encodeKnot (SObj slotsObj)
export Encoded ForeignRootTargetDesc where encoding x = encodeChoice encodeKnot (Sum foreignRootTargetArms) (foreignRootTargetFrom x)
export Encoded ConstraintRuleDesc where encoding x = encodeChoice encodeKnot (Sum constraintRuleArms) (constraintRuleFrom x)
export Encoded ConstraintDesc where encoding = encodeOut encodeKnot (SObj constraintObj)
export Encoded Locking where encoding x = encodeChoice encodeKnot (Sum lockingArms) (lockingFrom x)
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
export Encoded OutcomeArmKindDesc where encoding x = encodeChoice encodeKnot (Sum outcomeArmKindArms) (outcomeArmKindFrom x)
export Encoded OutcomeArmDesc where encoding = encodeOut encodeKnot (SObj outcomeArmObj)
export Encoded UpdateProgramDesc where encoding = encodeOut encodeKnot (SObj updateProgramObj)

-- 2.8 Access
export Encoded TokenAtDesc where encoding x = encodeChoice encodeKnot (Sum tokenAtArms) (tokenAtFrom x)
export Encoded ClaimsSourceDesc where encoding x = encodeChoice encodeKnot (Sum claimsSourceArms) (claimsSourceFrom x)
export Encoded ClaimsDesc where encoding = encodeOut encodeKnot (SObj claimsObj)
export Encoded PolicyTuplesDesc where encoding = encodeOut encodeKnot (SObj policyTuplesObj)
export Encoded PolicyDesc where encoding = encodeOut encodeKnot (SObj policyObj)
export Encoded ReleaseDesc where encoding x = encodeChoice encodeKnot (Sum releaseArms) (releaseFrom x)
export Encoded ScopeThroughDesc where encoding x = encodeChoice encodeKnot (Sum scopeThroughArms) (scopeThroughFrom x)
export Encoded ScopeDesc where encoding = encodeOut encodeKnot (SObj scopeObj)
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
export Encoded QueryPresenceDesc where encoding x = encodeChoice encodeKnot (Sum queryPresenceArms) (queryPresenceFrom x)
export Encoded QueryParamDesc where encoding = encodeOut encodeKnot (SObj queryParamObj)
export Encoded ValidatorTargetDesc where encoding = encodeOut encodeKnot (SObj validatorTargetObj)
export Encoded RouteCacheDesc where encoding = encodeOut encodeKnot (SObj routeCacheObj)
export Encoded IfMatchDesc where encoding = encodeOut encodeKnot (SObj ifMatchObj)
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
export Encoded FlowRowsDesc where encoding = encodeOut encodeKnot (SObj flowRowsObj)
export Encoded FlowReadDesc where encoding = encodeOut encodeKnot (SObj flowReadObj)
export Encoded KeyedRowDesc where encoding = encodeOut encodeKnot (SObj keyedRowObj)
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
export Encoded PgSchemaBinding where encoding = encodeOut encodeKnot (SObj pgSchemaBindingObj)
export Encoded RawDesc where encoding = encodeOut encodeKnot (SObj descriptionObj)
export Encoded MappedRawDesc where encoding = encodeOut encodeKnot (SObj mappedDescriptionObj)
export Encoded SemanticDesc where encoding = encodeDescJson

-- 1. The compile input's sidecars
export Encoded Export where encoding x = encodeChoice encodeKnot (Sum exportArms) (exportFrom x)
export Encoded EmitMap where encoding = encodeOut encodeKnot (SObj emitMapObj)

------------------------------------------------------------------------------------------------------------------------
-- Steps: the description's root
------------------------------------------------------------------------------------------------------------------------

export
pgSchemaBindingLayer : {b : PgSchemaBinding} -> At b -> At b.layer
pgSchemaBindingLayer {b = MkPgSchemaBinding l p} = shapeStep pgSchemaBindingObj.shape (Here [l, p]) (InRecord MHere)

export
pgSchemaBindingPgSchema : {b : PgSchemaBinding} -> At b -> At b.pgSchema
pgSchemaBindingPgSchema {b = MkPgSchemaBinding l p} = shapeStep pgSchemaBindingObj.shape (Here [l, p]) (InRecord (MThere MHere))

||| The description as written: its root's name.
export
rawRoot : {r : RawDesc} -> At r -> At r.root
rawRoot {r = MkRawDesc n ss} = shapeStep descriptionObj.shape (Here [n, ss]) (InRecord MHere)

||| The description as written: its layers.
export
rawSchemas : {r : RawDesc} -> At r -> At r.schemas
rawSchemas {r = MkRawDesc n ss} = shapeStep descriptionObj.shape (Here [n, ss]) (InRecord (MThere MHere))

||| A mapped description as written: its pgSchema bindings.
export
mappedRawPgSchemas : {r : MappedRawDesc} -> At r -> At r.pgSchemas
mappedRawPgSchemas {r = MkMappedRawDesc bs n ss} = shapeStep mappedDescriptionObj.shape (Here [bs, n, ss]) (InRecord MHere)

||| A mapped description as written: its root's name.
export
mappedRawRoot : {r : MappedRawDesc} -> At r -> At r.root
mappedRawRoot {r = MkMappedRawDesc bs n ss} = shapeStep mappedDescriptionObj.shape (Here [bs, n, ss]) (InRecord (MThere MHere))

||| A mapped description as written: its layers.
export
mappedRawSchemas : {r : MappedRawDesc} -> At r -> At r.schemas
mappedRawSchemas {r = MkMappedRawDesc bs n ss} = shapeStep mappedDescriptionObj.shape (Here [bs, n, ss]) (InRecord (MThere (MThere MHere)))

-- The description is written as `toRaw d` (when OwnPgSchemas) or `MkMappedRawDesc bs ...` (when MappedPgSchemas bs).
rawOf : {0 d : SemanticDesc} -> At d -> At (toRaw d)
rawOf (MkAt t ns) = MkAt t ns

mappedRawOf : {0 d : SemanticDesc} -> (bs : NonEmpty PgSchemaBinding) -> At d -> At (MkMappedRawDesc bs (rootLayer d).name (layerList d))
mappedRawOf _ (MkAt t ns) = MkAt t ns

||| The root's name: the root layer's.
export
descriptionRoot : {d : SemanticDesc} -> At d -> At (rootLayer d).name
descriptionRoot {d} a = case pgLayout d of
  OwnPgSchemas => rawRoot (rawOf a)
  MappedPgSchemas bs => mappedRawRoot (mappedRawOf bs a)

||| The layers, each after its bases, the root last.
export
descriptionSchemas : {d : SemanticDesc} -> At d -> At (layerList d)
descriptionSchemas {d} a = case pgLayout d of
  OwnPgSchemas => rawSchemas (rawOf a)
  MappedPgSchemas bs => mappedRawSchemas (mappedRawOf bs a)


------------------------------------------------------------------------------------------------------------------------
-- Steps: the schema layers
------------------------------------------------------------------------------------------------------------------------

export
schemaBases : {s : SchemaDesc} -> At s -> At s.bases
schemaBases {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord MHere)

export
schemaClaims : {s : SchemaDesc} -> At s -> At s.claims
schemaClaims {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere MHere)

export
schemaConstraints : {s : SchemaDesc} -> At s -> At s.constraints
schemaConstraints {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} =
  shapeStep schemaObj.shape
    (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
    (InRecord $ MThere $ MThere MHere)

export
schemaEndpoints : {s : SchemaDesc} -> At s -> At s.endpoints
schemaEndpoints {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
schemaEnumerations : {s : SchemaDesc} -> At s -> At s.enumerations
schemaEnumerations {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} =
  shapeStep schemaObj.shape
    (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
    (InRecord $ MThere $ MThere $ MThere $ MThere MHere)

export
schemaFlows : {s : SchemaDesc} -> At s -> At s.flows
schemaFlows {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
schemaFunctions : {s : SchemaDesc} -> At s -> At s.functions
schemaFunctions {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
schemaLockGroups : {s : SchemaDesc} -> At s -> At s.lockGroups
schemaLockGroups {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
schemaLoginRoles : {s : SchemaDesc} -> At s -> At s.loginRoles
schemaLoginRoles {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
schemaNameAt : {s : SchemaDesc} -> At s -> At s.name
schemaNameAt {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
schemaPolicies : {s : SchemaDesc} -> At s -> At s.policies
schemaPolicies {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
schemaPrincipals : {s : SchemaDesc} -> At s -> At s.principals
schemaPrincipals {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
schemaPsqlLogins : {s : SchemaDesc} -> At s -> At s.psqlLogins
schemaPsqlLogins {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $
   MThere MHere)

export
schemaPublications : {s : SchemaDesc} -> At s -> At s.publications
schemaPublications {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} =
  shapeStep schemaObj.shape
    (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
    (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $
     MThere $ MThere MHere)

export
schemaQueries : {s : SchemaDesc} -> At s -> At s.queries
schemaQueries {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $
   MThere $ MThere $ MThere MHere)

export
schemaSnapshots : {s : SchemaDesc} -> At s -> At s.snapshots
schemaSnapshots {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $
   MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
schemaRefinements : {s : SchemaDesc} -> At s -> At s.refinements
schemaRefinements {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} =
  shapeStep schemaObj.shape
    (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
    (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $
     MThere $ MThere $ MThere $ MThere MHere)

export
schemaRelations : {s : SchemaDesc} -> At s -> At s.relations
schemaRelations {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $
   MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
schemaSums : {s : SchemaDesc} -> At s -> At s.sums
schemaSums {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $
   MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
schemaUpdatePrograms : {s : SchemaDesc} -> At s -> At s.updatePrograms
schemaUpdatePrograms {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} =
  shapeStep schemaObj.shape
    (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
    (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $
     MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
schemaWatches : {s : SchemaDesc} -> At s -> At s.watches
schemaWatches {s = MkSchema n b re enu su rel co lg fu cl po q sn up pr lr ps pu en fl w} = shapeStep schemaObj.shape
  (Here [b, cl, co, en, enu, fl, fu, lg, lr, n, po, pr, ps, pu, q, re, rel, sn, su, up, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $
   MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

------------------------------------------------------------------------------------------------------------------------
-- Steps: refinement, enumerated and sum types
------------------------------------------------------------------------------------------------------------------------

export
checkPredicateAt : {p : ExprDesc} -> At (CheckPredicate p) -> At p
checkPredicateAt = shapeStep (Sum checkArms) (There (Here [p])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
refinementBase : {r : RefinementDesc} -> At r -> At r.base
refinementBase {r = MkRefinement n b c} = shapeStep refinementObj.shape (Here [b, c, n]) (InRecord MHere)

export
refinementCheck : {r : RefinementDesc} -> At r -> At r.check
refinementCheck {r = MkRefinement n b c} = shapeStep refinementObj.shape (Here [b, c, n]) (InRecord (MThere MHere))

export
refinementName : {r : RefinementDesc} -> At r -> At r.name
refinementName {r = MkRefinement n b c} = shapeStep refinementObj.shape
  (Here [b, c, n])
  (InRecord $ MThere $ MThere MHere)

export
valuesOrderedValues : {vs : List Name} -> At (ValuesOrdered vs) -> At vs
valuesOrderedValues = shapeStep (Sum enumValuesArms) (Here [vs]) (InArm (ArmHere (MKind MHere)))

export
valuesUnorderedValues : {vs : List Name} -> At (ValuesUnordered vs) -> At vs
valuesUnorderedValues = shapeStep (Sum enumValuesArms) (There (Here [vs])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
enumerationName : {e : EnumerationDesc} -> At e -> At e.name
enumerationName {e = MkEnumeration n v} = shapeStep enumerationObj.shape (Here [n, v]) (InRecord MHere)

export
enumerationValues : {e : EnumerationDesc} -> At e -> At e.values
enumerationValues {e = MkEnumeration n v} = shapeStep enumerationObj.shape (Here [n, v]) (InRecord (MThere MHere))

export
sumArmAttributes : {a : SumArmDesc} -> At a -> At a.attributes
sumArmAttributes {a = MkSumArm t as c} = shapeStep sumArmObj.shape (Here [as, c, t]) (InRecord MHere)

export
sumArmCheck : {a : SumArmDesc} -> At a -> At a.check
sumArmCheck {a = MkSumArm t as c} = shapeStep sumArmObj.shape (Here [as, c, t]) (InRecord (MThere MHere))

export
sumArmTag : {a : SumArmDesc} -> At a -> At a.tag
sumArmTag {a = MkSumArm t as c} = shapeStep sumArmObj.shape (Here [as, c, t]) (InRecord (MThere (MThere MHere)))

export
sumTypeTags : {s : SumTypeDesc} -> At s -> At s.tags
sumTypeTags {s = MkSumType n t as} = shapeStep sumTypeObj.shape (Here [as, n, t]) (InRecord (MThere (MThere MHere)))

export
sumTypeArms : {s : SumTypeDesc} -> At s -> At s.arms
sumTypeArms {s = MkSumType n t as} = shapeStep sumTypeObj.shape (Here [as, n, t]) (InRecord MHere)

export
sumTypeNameAt : {s : SumTypeDesc} -> At s -> At s.name
sumTypeNameAt {s = MkSumType n t as} = shapeStep sumTypeObj.shape (Here [as, n, t]) (InRecord (MThere MHere))

------------------------------------------------------------------------------------------------------------------------
-- Steps: queries
------------------------------------------------------------------------------------------------------------------------

export
paramScalarType : {t : TypeDesc} -> At (ParamScalar t) -> At t
paramScalarType = shapeStep (Sum paramTypeArms) (Here [t]) (InArm (ArmHere (MKind MHere)))

export
paramRelationHeading : {h : NonEmpty AttributeDesc} -> At (ParamRelation h) -> At h
paramRelationHeading = shapeStep (Sum paramTypeArms) (There (Here [h])) (InArm (ArmThere (ArmLast MHere)))

export
paramNameAt : {p : ParamDesc} -> At p -> At p.name
paramNameAt {p = MkParam n t} = shapeStep paramObj.shape (Here [n, t]) (InRecord MHere)

export
paramTypeAt : {p : ParamDesc} -> At p -> At p.type
paramTypeAt {p = MkParam n t} = shapeStep paramObj.shape (Here [n, t]) (InRecord (MThere MHere))

export
queryBody : {q : QueryDesc} -> At q -> At q.body
queryBody {q = MkQuery n c ps b g sc pr} = shapeStep queryObj.shape
  (Here [b, c, g, n, ps, pr, sc])
  (InRecord $ MHere)

export
queryCardinality : {q : QueryDesc} -> At q -> At q.cardinality
queryCardinality {q = MkQuery n c ps b g sc pr} = shapeStep queryObj.shape
  (Here [b, c, g, n, ps, pr, sc])
  (InRecord $ MThere $ MHere)

export
queryGates : {q : QueryDesc} -> At q -> At q.gates
queryGates {q = MkQuery n c ps b g sc pr} = shapeStep queryObj.shape
  (Here [b, c, g, n, ps, pr, sc])
  (InRecord $ MThere $ MThere $ MHere)

export
queryName : {q : QueryDesc} -> At q -> At q.name
queryName {q = MkQuery n c ps b g sc pr} = shapeStep queryObj.shape
  (Here [b, c, g, n, ps, pr, sc])
  (InRecord $ MThere $ MThere $ MThere $ MHere)

export
queryParams : {q : QueryDesc} -> At q -> At q.params
queryParams {q = MkQuery n c ps b g sc pr} = shapeStep queryObj.shape
  (Here [b, c, g, n, ps, pr, sc])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MHere)

export
queryPremise : {q : QueryDesc} -> At q -> At q.premise
queryPremise {q = MkQuery n c ps b g sc pr} = shapeStep queryObj.shape
  (Here [b, c, g, n, ps, pr, sc])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MHere)

export
queryScans : {q : QueryDesc} -> At q -> At q.scans
queryScans {q = MkQuery n c ps b g sc pr} = shapeStep queryObj.shape
  (Here [b, c, g, n, ps, pr, sc])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MHere)

------------------------------------------------------------------------------------------------------------------------
-- Steps: relations
------------------------------------------------------------------------------------------------------------------------

export
clockUnderGroupLockGroup : {g : Name} -> At (ClockUnderGroup g) -> At g
clockUnderGroupLockGroup = shapeStep (Sum clockingArms) (There (Here [g])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
writeInsertOnlyClock : {c : ClockingDesc} -> At (WriteInsertOnly c) -> At c
writeInsertOnlyClock = shapeStep (Sum writeModeArms) (Here [c]) (InArm (ArmHere MHere))

export
writeMutableLockGroup : {g : Name} -> At (WriteMutable g) -> At g
writeMutableLockGroup = shapeStep (Sum writeModeArms) (There (Here [g])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
positionByAttribute : {a : Name} -> At (PositionBy a) -> At a
positionByAttribute = shapeStep (Sum positionOrderArms) (There (Here [a])) (InArm (ArmThere (ArmLast MHere)))

export
writingComputedExpr : {e : ExprDesc} -> At (WritingComputed e) -> At e
writingComputedExpr = shapeStep (Sum writingArms)
  (There $ There $ There $ Here [e])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
writingAccumulatedStart : {v : ValueDesc} -> At (WritingAccumulated v) -> At v
writingAccumulatedStart = shapeStep (Sum writingArms)
  (There $ There $ There $ There $ There $ Here [v])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmLast $ MKind MHere)

export
sequencePositionOrder : {o : PositionOrderDesc} -> At (SequencePosition o) -> At o
sequencePositionOrder = shapeStep (Sum sequenceWritingArms)
  (There $ Here [o])
  (InArm $ ArmThere $ ArmLast $ MKind MHere)

export
baseAttributeName : {a : BaseAttributeDesc} -> At a -> At a.name
baseAttributeName {a = MkBaseAttribute n t w} = shapeStep baseAttributeObj.shape (Here [n, t, w]) (InRecord MHere)

export
baseAttributeType : {a : BaseAttributeDesc} -> At a -> At a.type
baseAttributeType {a = MkBaseAttribute n t w} = shapeStep baseAttributeObj.shape
  (Here [n, t, w])
  (InRecord $ MThere MHere)

export
baseAttributeWriting : {a : BaseAttributeDesc} -> At a -> At a.writing
baseAttributeWriting {a = MkBaseAttribute n t w} = shapeStep baseAttributeObj.shape
  (Here [n, t, w])
  (InRecord $ MThere $ MThere MHere)

export
importSourceDefinition : {s : ImportSourceDesc} -> At s -> At s.definition
importSourceDefinition {s = MkImportSource i s0 p d} = shapeStep importSourceObj.shape
  (Here [d, i, p, s0])
  (InRecord MHere)

export
importSourceInstallation : {s : ImportSourceDesc} -> At s -> At s.installation
importSourceInstallation {s = MkImportSource i s0 p d} = shapeStep importSourceObj.shape
  (Here [d, i, p, s0])
  (InRecord $ MThere MHere)

export
importSourcePublication : {s : ImportSourceDesc} -> At s -> At s.publication
importSourcePublication {s = MkImportSource i s0 p d} = shapeStep importSourceObj.shape
  (Here [d, i, p, s0])
  (InRecord $ MThere $ MThere MHere)

export
importSourcePublicationSchema : {s : ImportSourceDesc} -> At s -> At s.publicationSchema
importSourcePublicationSchema {s = MkImportSource i s0 p d} = shapeStep importSourceObj.shape
  (Here [d, i, p, s0])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
importPinPinnedDigest : {d : Digest} -> At (PinnedDigest d) -> At d
importPinPinnedDigest = shapeStep (Sum importPinArms) (There (Here [d])) (InArm (ArmThere (ArmLast MHere)))

export
derivedKeyDeclaredAttributes : {as : NonEmpty Name} -> At (DerivedKeyDeclared as) -> At as
derivedKeyDeclaredAttributes = shapeStep (Sum derivedKeyArms) (There (Here [as])) (InArm (ArmThere (ArmLast MHere)))

export
definitionBaseAttributes : {k : NonEmpty Name} -> {m : WriteModeDesc} -> {as : NonEmpty BaseAttributeDesc}
                        -> At (DefinitionBase k m as) -> At as
definitionBaseAttributes = shapeStep (Sum definitionArms) (Here [as, k, m]) (InArm (ArmHere MHere))

export
definitionBaseKey : {k : NonEmpty Name} -> {m : WriteModeDesc} -> {as : NonEmpty BaseAttributeDesc}
                 -> At (DefinitionBase k m as) -> At k
definitionBaseKey = shapeStep (Sum definitionArms) (Here [as, k, m]) (InArm (ArmHere (MThere MHere)))

export
definitionBaseWriteMode : {k : NonEmpty Name} -> {m : WriteModeDesc} -> {as : NonEmpty BaseAttributeDesc}
                       -> At (DefinitionBase k m as) -> At m
definitionBaseWriteMode = shapeStep (Sum definitionArms)
  (Here [as, k, m])
  (InArm $ ArmHere $ MThere $ MThere $ MKind MHere)

export
definitionDerivedBody : {k : DerivedKeyDesc} -> {h : NonEmpty AttributeDesc} -> {b : RelationExprDesc} -> {g : List ExprDesc}
                     -> At (DefinitionDerived k h b g) -> At b
definitionDerivedBody = shapeStep (Sum definitionArms) (There (Here [b, g, h, k])) (InArm (ArmThere (ArmHere MHere)))

export
definitionDerivedHeading : {k : DerivedKeyDesc} -> {h : NonEmpty AttributeDesc} -> {b : RelationExprDesc} -> {g : List ExprDesc}
                        -> At (DefinitionDerived k h b g) -> At h
definitionDerivedHeading = shapeStep (Sum definitionArms)
  (There $ Here [b, g, h, k])
  (InArm $ ArmThere $ ArmHere $ MThere $ MThere MHere)

export
definitionDerivedGates : {k : DerivedKeyDesc} -> {h : NonEmpty AttributeDesc} -> {b : RelationExprDesc} -> {g : List ExprDesc}
                      -> At (DefinitionDerived k h b g) -> At g
definitionDerivedGates = shapeStep (Sum definitionArms)
  (There $ Here [b, g, h, k])
  (InArm $ ArmThere $ ArmHere $ MThere MHere)

export
definitionDerivedKey : {k : DerivedKeyDesc} -> {h : NonEmpty AttributeDesc} -> {b : RelationExprDesc} -> {g : List ExprDesc}
                    -> At (DefinitionDerived k h b g) -> At k
definitionDerivedKey = shapeStep (Sum definitionArms)
  (There $ Here [b, g, h, k])
  (InArm $ ArmThere $ ArmHere $ MThere $ MThere $ MThere MHere)

export
definitionImportedHeading : {k : NonEmpty Name} -> {s : ImportSourceDesc} -> {h : NonEmpty AttributeDesc}
                         -> At (DefinitionImported k s h) -> At h
definitionImportedHeading = shapeStep (Sum definitionArms)
  (There $ There $ Here [h, k, s])
  (InArm $ ArmThere $ ArmThere $ ArmLast MHere)

export
definitionImportedKey : {k : NonEmpty Name} -> {s : ImportSourceDesc} -> {h : NonEmpty AttributeDesc}
                     -> At (DefinitionImported k s h) -> At k
definitionImportedKey = shapeStep (Sum definitionArms)
  (There $ There $ Here [h, k, s])
  (InArm $ ArmThere $ ArmThere $ ArmLast $ MThere MHere)

export
definitionImportedSource : {k : NonEmpty Name} -> {s : ImportSourceDesc} -> {h : NonEmpty AttributeDesc}
                        -> At (DefinitionImported k s h) -> At s
definitionImportedSource = shapeStep (Sum definitionArms)
  (There $ There $ Here [h, k, s])
  (InArm $ ArmThere $ ArmThere $ ArmLast $ MThere $ MThere $ MKind MHere)

export
relationDefinition : {r : RelationDesc} -> At r -> At r.definition
relationDefinition {r = MkRelation n d} = shapeStep relationObj.shape (Here [d, n]) (InRecord MHere)

export
relationNameAt : {r : RelationDesc} -> At r -> At r.name
relationNameAt {r = MkRelation n d} = shapeStep relationObj.shape (Here [d, n]) (InRecord (MThere MHere))

------------------------------------------------------------------------------------------------------------------------
-- Steps: constraints, lock groups, functions
------------------------------------------------------------------------------------------------------------------------

export
termAttributeAttribute : {a : Name} -> At (TermAttribute a) -> At a
termAttributeAttribute = shapeStep (Sum termArms) (Here [a]) (InArm (ArmHere MHere))

export
termOverlapAttribute : {a : Name} -> At (TermOverlap a) -> At a
termOverlapAttribute = shapeStep (Sum termArms) (There (Here [a])) (InArm (ArmThere (ArmHere MHere)))

export
termPredAttribute : {a : Name} -> At (TermPred a) -> At a
termPredAttribute = shapeStep (Sum termArms) (There (There (Here [a]))) (InArm (ArmThere (ArmThere (ArmHere MHere))))

export
termSumFieldAttribute : {a, t, f : Name} -> At (TermSumField a t f) -> At a
termSumFieldAttribute = shapeStep (Sum termArms) (There (There (There (Here [a, f, t])))) (InArm (ArmThere (ArmThere (ArmThere (ArmLast MHere)))))

export
termSumFieldField : {a, t, f : Name} -> At (TermSumField a t f) -> At f
termSumFieldField = shapeStep (Sum termArms) (There (There (There (Here [a, f, t])))) (InArm (ArmThere (ArmThere (ArmThere (ArmLast (MThere MHere))))))

export
termSumFieldTag : {a, t, f : Name} -> At (TermSumField a t f) -> At t
termSumFieldTag = shapeStep (Sum termArms) (There (There (There (Here [a, f, t])))) (InArm (ArmThere (ArmThere (ArmThere (ArmLast (MThere (MThere (MKind MHere))))))))

export
sideRelation : {s : SideDesc} -> At s -> At s.relation
sideRelation {s = MkSide r t w} = shapeStep sideObj.shape (Here [r, t, w]) (InRecord MHere)

export
sideTerms : {s : SideDesc} -> At s -> At s.terms
sideTerms {s = MkSide r t w} = shapeStep sideObj.shape (Here [r, t, w]) (InRecord (MThere MHere))

||| The wire's `where`: the side's conjuncts.
export
sideWhere : {s : SideDesc} -> At s -> At s.whereConjuncts
sideWhere {s = MkSide r t w} = shapeStep sideObj.shape (Here [r, t, w]) (InRecord (MThere (MThere MHere)))

export
slotsCount : {s : SlotsDesc} -> At s -> At s.count
slotsCount {s = MkSlots o c} = shapeStep slotsObj.shape (Here [c, o]) (InRecord MHere)

export
slotsOwner : {s : SlotsDesc} -> At s -> At s.owner
slotsOwner {s = MkSlots o c} = shapeStep slotsObj.shape (Here [c, o]) (InRecord (MThere MHere))

export
ruleKeySide : {s : SideDesc} -> At (RuleKey s) -> At s
ruleKeySide = shapeStep (Sum constraintRuleArms) (Here [s]) (InArm (ArmHere (MKind MHere)))

export
ruleInclusionFrom : {f, t : SideDesc} -> At (RuleInclusion f t) -> At f
ruleInclusionFrom = shapeStep (Sum constraintRuleArms) (There (Here [f, t])) (InArm (ArmThere (ArmHere MHere)))

export
ruleInclusionTo : {f, t : SideDesc} -> At (RuleInclusion f t) -> At t
ruleInclusionTo = shapeStep (Sum constraintRuleArms)
  (There $ Here [f, t])
  (InArm $ ArmThere $ ArmHere $ MThere $ MKind MHere)

export
ruleTuplePredicate : {r : Name} -> {p : ExprDesc} -> At (RuleTuple r p) -> At p
ruleTuplePredicate = shapeStep (Sum constraintRuleArms)
  (There $ There $ Here [p, r])
  (InArm $ ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
ruleTupleRelation : {r : Name} -> {p : ExprDesc} -> At (RuleTuple r p) -> At r
ruleTupleRelation = shapeStep (Sum constraintRuleArms)
  (There $ There $ Here [p, r])
  (InArm $ ArmThere $ ArmThere $ ArmHere $ MKind $ MThere MHere)

export
ruleDenialViolations : {v : RelationExprDesc} -> At (RuleDenial v) -> At v
ruleDenialViolations = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ Here [v])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
ruleFirstWriterWinsKeyRelation : {r : Name} -> At (RuleFirstWriterWinsKey r) -> At r
ruleFirstWriterWinsKeyRelation = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ Here [r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
ruleDenseSequenceAttribute : {r, a : Name} -> {w : SequenceWritingDesc} -> At (RuleDenseSequence r a w) -> At a
ruleDenseSequenceAttribute = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ Here [a, r, w])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
ruleDenseSequenceRelation : {r, a : Name} -> {w : SequenceWritingDesc} -> At (RuleDenseSequence r a w) -> At r
ruleDenseSequenceRelation = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ Here [a, r, w])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)

export
ruleDenseSequenceWriting : {r, a : Name} -> {w : SequenceWritingDesc} -> At (RuleDenseSequence r a w) -> At w
ruleDenseSequenceWriting = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ Here [a, r, w])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)

export
ruleSequenceMember : {m : SideDesc} -> {s : SlotsDesc} -> {w : SequenceWritingDesc} -> At (RuleSequence m s w) -> At m
ruleSequenceMember = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ Here [m, s, w])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
ruleSequenceSlots : {m : SideDesc} -> {s : SlotsDesc} -> {w : SequenceWritingDesc} -> At (RuleSequence m s w) -> At s
ruleSequenceSlots = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ Here [m, s, w])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind $ MThere MHere)

export
ruleSequenceWriting : {m : SideDesc} -> {s : SlotsDesc} -> {w : SequenceWritingDesc} -> At (RuleSequence m s w) -> At w
ruleSequenceWriting = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ Here [m, s, w])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind $ MThere $ MThere MHere)

export
ruleHierarchyMember : {m : SideDesc} -> {s : SlotsDesc} -> {r : NonEmpty Name} -> {w : SequenceWritingDesc}
                   -> At (RuleHierarchy m s r w) -> At m
ruleHierarchyMember = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ Here [m, r, s, w])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind MHere)

export
ruleHierarchyRoot : {m : SideDesc} -> {s : SlotsDesc} -> {r : NonEmpty Name} -> {w : SequenceWritingDesc}
                 -> At (RuleHierarchy m s r w) -> At r
ruleHierarchyRoot = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ Here [m, r, s, w])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind $ MThere MHere)

export
ruleHierarchySlots : {m : SideDesc} -> {s : SlotsDesc} -> {r : NonEmpty Name} -> {w : SequenceWritingDesc}
                  -> At (RuleHierarchy m s r w) -> At s
ruleHierarchySlots = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ Here [m, r, s, w])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind $ MThere $
   MThere MHere)

export
ruleHierarchyWriting : {m : SideDesc} -> {s : SlotsDesc} -> {r : NonEmpty Name} -> {w : SequenceWritingDesc}
                    -> At (RuleHierarchy m s r w) -> At w
ruleHierarchyWriting = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ Here [m, r, s, w])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MKind $ MThere $
   MThere $ MThere MHere)

export
ruleCountedMember : {m : SideDesc} -> {s : SlotsDesc} -> At (RuleCounted m s) -> At m
ruleCountedMember = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [m, s])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind MHere)

export
ruleCountedSlots : {m : SideDesc} -> {s : SlotsDesc} -> At (RuleCounted m s) -> At s
ruleCountedSlots = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [m, s])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind $ MThere MHere)

export
ruleErasableLinkColumns : {g, r : Name} -> {c : NonEmpty Name} -> At (RuleErasableLink g r c) -> At c
ruleErasableLinkColumns = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [c, g, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
ruleErasableLinkLockGroup : {g, r : Name} -> {c : NonEmpty Name} -> At (RuleErasableLink g r c) -> At g
ruleErasableLinkLockGroup = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [c, g, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MThere $ MKind MHere)

export
ruleErasableLinkRelation : {g, r : Name} -> {c : NonEmpty Name} -> At (RuleErasableLink g r c) -> At r
ruleErasableLinkRelation = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [c, g, r])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MThere $ MKind $ MThere MHere)

export
foreignRootTargetProgram : {p : Name} -> At (ForeignRootProgram p) -> At p
foreignRootTargetProgram = shapeStep (Sum foreignRootTargetArms) (Here [p]) (InArm (ArmHere (MKind MHere)))

export
foreignRootTargetPrincipal : {p : Name} -> At (ForeignRootPrincipal p) -> At p
foreignRootTargetPrincipal = shapeStep (Sum foreignRootTargetArms) (There (Here [p])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
ruleEraseGuardBlocker : {g : Name} -> {b : SideDesc} -> At (RuleEraseGuard g b) -> At b
ruleEraseGuardBlocker = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [b, g])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
ruleEraseGuardLockGroup : {g : Name} -> {b : SideDesc} -> At (RuleEraseGuard g b) -> At g
ruleEraseGuardLockGroup = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [b, g])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MThere $ MKind MHere)

export
ruleActionBudgetLockScope : {p : Name} -> {mt, mi, mh, mu, mm, ms : SafeNat} -> {mg : MaxGrowthDesc} -> {ls : LockScopeDesc}
                         -> At (RuleActionBudget p mt mi mh mg mu mm ms ls) -> At ls
ruleActionBudgetLockScope = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [ls, mg, mh, mi, mm, ms, mt, mu, p])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind MHere)

export
ruleActionBudgetMaxGrowth : {p : Name} -> {mt, mi, mh, mu, mm, ms : SafeNat} -> {mg : MaxGrowthDesc} -> {ls : LockScopeDesc}
                         -> At (RuleActionBudget p mt mi mh mg mu mm ms ls) -> At mg
ruleActionBudgetMaxGrowth = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [ls, mg, mh, mi, mm, ms, mt, mu, p])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind $ MThere MHere)

export
ruleActionBudgetMaxHeapFetches : {p : Name} -> {mt, mi, mh, mu, mm, ms : SafeNat} -> {mg : MaxGrowthDesc} -> {ls : LockScopeDesc}
                              -> At (RuleActionBudget p mt mi mh mg mu mm ms ls) -> At mh
ruleActionBudgetMaxHeapFetches = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [ls, mg, mh, mi, mm, ms, mt, mu, p])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind $ MThere $ MThere MHere)

export
ruleActionBudgetMaxIndexSeeks : {p : Name} -> {mt, mi, mh, mu, mm, ms : SafeNat} -> {mg : MaxGrowthDesc} -> {ls : LockScopeDesc}
                             -> At (RuleActionBudget p mt mi mh mg mu mm ms ls) -> At mi
ruleActionBudgetMaxIndexSeeks = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [ls, mg, mh, mi, mm, ms, mt, mu, p])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind $ MThere $ MThere $ MThere MHere)

export
ruleActionBudgetMaxMaterializations : {p : Name} -> {mt, mi, mh, mu, mm, ms : SafeNat} -> {mg : MaxGrowthDesc} -> {ls : LockScopeDesc}
                                   -> At (RuleActionBudget p mt mi mh mg mu mm ms ls) -> At mm
ruleActionBudgetMaxMaterializations = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [ls, mg, mh, mi, mm, ms, mt, mu, p])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind $ MThere $ MThere $ MThere $ MThere MHere)

export
ruleActionBudgetMaxStatements : {p : Name} -> {mt, mi, mh, mu, mm, ms : SafeNat} -> {mg : MaxGrowthDesc} -> {ls : LockScopeDesc}
                             -> At (RuleActionBudget p mt mi mh mg mu mm ms ls) -> At ms
ruleActionBudgetMaxStatements = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [ls, mg, mh, mi, mm, ms, mt, mu, p])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
ruleActionBudgetMaxTrips : {p : Name} -> {mt, mi, mh, mu, mm, ms : SafeNat} -> {mg : MaxGrowthDesc} -> {ls : LockScopeDesc}
                        -> At (RuleActionBudget p mt mi mh mg mu mm ms ls) -> At mt
ruleActionBudgetMaxTrips = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [ls, mg, mh, mi, mm, ms, mt, mu, p])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
ruleActionBudgetMaxUnboundedPasses : {p : Name} -> {mt, mi, mh, mu, mm, ms : SafeNat} -> {mg : MaxGrowthDesc} -> {ls : LockScopeDesc}
                                  -> At (RuleActionBudget p mt mi mh mg mu mm ms ls) -> At mu
ruleActionBudgetMaxUnboundedPasses = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [ls, mg, mh, mi, mm, ms, mt, mu, p])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
ruleActionBudgetProgram : {p : Name} -> {mt, mi, mh, mu, mm, ms : SafeNat} -> {mg : MaxGrowthDesc} -> {ls : LockScopeDesc}
                       -> At (RuleActionBudget p mt mi mh mg mu mm ms ls) -> At p
ruleActionBudgetProgram = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [ls, mg, mh, mi, mm, ms, mt, mu, p])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MKind $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
ruleNoForeignRootTarget : {t : ForeignRootTargetDesc} -> At (RuleNoForeignRoot t) -> At t
ruleNoForeignRootTarget = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [t])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmLast $
   MKind MHere)

export
ruleFoldEnd : {f : Name} -> {m : MonoidDesc} -> {s, e : SideDesc} -> At (RuleFold f m s e) -> At e
ruleFoldEnd = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ Here [e, f, m, s])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)

export
ruleFoldFamily : {f : Name} -> {m : MonoidDesc} -> {s, e : SideDesc} -> At (RuleFold f m s e) -> At f
ruleFoldFamily = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ Here [e, f, m, s])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MThere MHere)

export
ruleFoldMonoid : {f : Name} -> {m : MonoidDesc} -> {s, e : SideDesc} -> At (RuleFold f m s e) -> At m
ruleFoldMonoid = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ Here [e, f, m, s])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $
   MThere $ MKind MHere)

export
ruleFoldStep : {f : Name} -> {m : MonoidDesc} -> {s, e : SideDesc} -> At (RuleFold f m s e) -> At s
ruleFoldStep = shapeStep (Sum constraintRuleArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ Here [e, f, m, s])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $
   MThere $ MKind $ MThere MHere)

export
constraintDisclosure : {c : ConstraintDesc} -> At c -> At c.disclosure
constraintDisclosure {c = MkConstraint n d r} = shapeStep constraintObj.shape (Here [d, n, r]) (InRecord MHere)

export
constraintName : {c : ConstraintDesc} -> At c -> At c.name
constraintName {c = MkConstraint n d r} = shapeStep constraintObj.shape (Here [d, n, r]) (InRecord (MThere MHere))

export
constraintRuleAt : {c : ConstraintDesc} -> At c -> At c.rule
constraintRuleAt {c = MkConstraint n d r} = shapeStep constraintObj.shape
  (Here [d, n, r])
  (InRecord $ MThere $ MThere MHere)

export
lockingBulkBy : {b : NonEmpty Name} -> At (LockingBulk b) -> At b
lockingBulkBy = shapeStep (Sum lockingArms) (There (Here [b])) (InArm (ArmThere (ArmLast MHere)))

export
retentionErasableBy : {i, b : Name} -> At (RetentionErasable i b) -> At b
retentionErasableBy = shapeStep (Sum retentionArms) (There (Here [b, i])) (InArm (ArmThere (ArmLast MHere)))

export
retentionErasableIdentity : {i, b : Name} -> At (RetentionErasable i b) -> At i
retentionErasableIdentity = shapeStep (Sum retentionArms)
  (There $ Here [b, i])
  (InArm $ ArmThere $ ArmLast $ MThere MHere)

export
lockGroupFirstInsert : {g : LockGroupDesc} -> At g -> At g.firstInsert
lockGroupFirstInsert {g = MkLockGroup n k f l r} = shapeStep lockGroupObj.shape (Here [f, k, l, n, r]) (InRecord MHere)

export
lockGroupKey : {g : LockGroupDesc} -> At g -> At g.key
lockGroupKey {g = MkLockGroup n k f l r} = shapeStep lockGroupObj.shape (Here [f, k, l, n, r]) (InRecord (MThere MHere))

export
lockGroupLocking : {g : LockGroupDesc} -> At g -> At g.locking
lockGroupLocking {g = MkLockGroup n k f l r} = shapeStep lockGroupObj.shape
  (Here [f, k, l, n, r])
  (InRecord $ MThere $ MThere MHere)

export
lockGroupName : {g : LockGroupDesc} -> At g -> At g.name
lockGroupName {g = MkLockGroup n k f l r} = shapeStep lockGroupObj.shape
  (Here [f, k, l, n, r])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
lockGroupRetention : {g : LockGroupDesc} -> At g -> At g.retention
lockGroupRetention {g = MkLockGroup n k f l r} = shapeStep lockGroupObj.shape
  (Here [f, k, l, n, r])
  (InRecord $ MThere $ MThere $ MThere $ MThere MHere)

export
returnsScalarType : {t : TypeDesc} -> At (ReturnsScalar t) -> At t
returnsScalarType = shapeStep (Sum returnsArms) (Here [t]) (InArm (ArmHere (MKind MHere)))

export
returnsRelationHeading : {h : NonEmpty AttributeDesc} -> {r : PositiveInt} -> At (ReturnsRelation h r) -> At h
returnsRelationHeading = shapeStep (Sum returnsArms) (There (Here [h, r])) (InArm (ArmThere (ArmLast MHere)))

export
returnsRelationRows : {h : NonEmpty AttributeDesc} -> {r : PositiveInt} -> At (ReturnsRelation h r) -> At r
returnsRelationRows = shapeStep (Sum returnsArms)
  (There $ Here [h, r])
  (InArm $ ArmThere $ ArmLast $ MThere $ MKind MHere)

export
fnArgs : {f : FnDesc} -> At f -> At f.args
fnArgs {f = MkFn n a r l v b} = shapeStep fnObj.shape (Here [a, b, l, n, r, v]) (InRecord MHere)

export
fnBody : {f : FnDesc} -> At f -> At f.body
fnBody {f = MkFn n a r l v b} = shapeStep fnObj.shape (Here [a, b, l, n, r, v]) (InRecord (MThere MHere))

export
fnLanguage : {f : FnDesc} -> At f -> At f.language
fnLanguage {f = MkFn n a r l v b} = shapeStep fnObj.shape (Here [a, b, l, n, r, v]) (InRecord (MThere (MThere MHere)))

export
fnName : {f : FnDesc} -> At f -> At f.name
fnName {f = MkFn n a r l v b} = shapeStep fnObj.shape
  (Here [a, b, l, n, r, v])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
fnReturns : {f : FnDesc} -> At f -> At f.returns
fnReturns {f = MkFn n a r l v b} = shapeStep fnObj.shape
  (Here [a, b, l, n, r, v])
  (InRecord $ MThere $ MThere $ MThere $ MThere MHere)

export
fnVolatility : {f : FnDesc} -> At f -> At f.volatility
fnVolatility {f = MkFn n a r l v b} = shapeStep fnObj.shape
  (Here [a, b, l, n, r, v])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

------------------------------------------------------------------------------------------------------------------------
-- Steps: update programs
------------------------------------------------------------------------------------------------------------------------

export
tuplesParamName : {n : Name} -> At (TuplesParam n) -> At n
tuplesParamName = shapeStep (Sum tuplesArms) (Here [n]) (InArm (ArmHere (MKind MHere)))

export
tuplesLetName : {n : Name} -> At (TuplesLet n) -> At n
tuplesLetName = shapeStep (Sum tuplesArms) (There (Here [n])) (InArm (ArmThere (ArmHere (MKind MHere))))

export
tuplesExprBody : {b : RelationExprDesc} -> At (TuplesExpr b) -> At b
tuplesExprBody = shapeStep (Sum tuplesArms) (There (There (Here [b]))) (InArm (ArmThere (ArmThere (ArmLast MHere))))

export
branchGuards : {b : BranchDesc} -> At b -> At b.guards
branchGuards {b = MkBranchDesc t g} = shapeStep branchObj.shape (Here [g, t]) (InRecord MHere)

export
branchTuples : {b : BranchDesc} -> At b -> At b.tuples
branchTuples {b = MkBranchDesc t g} = shapeStep branchObj.shape (Here [g, t]) (InRecord (MThere MHere))

export
letName : {l : LetDesc} -> At l -> At l.name
letName {l = MkLetDesc n b} = shapeStep letObj.shape (Here [b, n]) (InRecord (MThere MHere))

export
letBody : {l : LetDesc} -> At l -> At l.body
letBody {l = MkLetDesc n b} = shapeStep letObj.shape (Here [b, n]) (InRecord MHere)

export
stratumLets : {s : StratumDesc} -> At s -> At s.lets
stratumLets {s = MkStratumDesc l c} = shapeStep stratumObj.shape (Here [c, l]) (InRecord (MThere MHere))

export
stratumChanges : {s : StratumDesc} -> At s -> At s.changes
stratumChanges {s = MkStratumDesc l c} = shapeStep stratumObj.shape (Here [c, l]) (InRecord MHere)

export
changeBranches : {c : ChangeDesc} -> At c -> At c.branches
changeBranches {c = MkChange o r b} = shapeStep changeObj.shape (Here [b, o, r]) (InRecord MHere)

export
changeOpAt : {c : ChangeDesc} -> At c -> At c.op
changeOpAt {c = MkChange o r b} = shapeStep changeObj.shape (Here [b, o, r]) (InRecord (MThere MHere))

export
changeTarget : {c : ChangeDesc} -> At c -> At c.target
changeTarget {c = MkChange o r b} = shapeStep changeObj.shape (Here [b, o, r]) (InRecord (MThere (MThere MHere)))

export
targetRelationName : {n : Name} -> At (TargetRelation n) -> At n
targetRelationName = shapeStep (Sum changeTargetArms) (Here [n]) (InArm (ArmHere (MKind MHere)))

export
targetRequestRoot : {r : Name} -> At (TargetRequest r) -> At r
targetRequestRoot = shapeStep (Sum changeTargetArms) (There (Here [r])) (InArm (ArmThere (ArmHere (MKind MHere))))

export
targetRequestSequenceField : {r, f : Name} -> At (TargetRequestSequence r f) -> At f
targetRequestSequenceField = shapeStep (Sum changeTargetArms) (There (There (Here [f, r]))) (InArm (ArmThere (ArmThere (ArmLast MHere))))

export
targetRequestSequenceRoot : {r, f : Name} -> At (TargetRequestSequence r f) -> At r
targetRequestSequenceRoot = shapeStep (Sum changeTargetArms) (There (There (Here [f, r]))) (InArm (ArmThere (ArmThere (ArmLast (MThere (MKind MHere))))))

export
readBackBody : {r : ReadBackDesc} -> At r -> At r.body
readBackBody {r = MkReadBack n b} = shapeStep readBackObj.shape (Here [b, n]) (InRecord MHere)

export
readBackName : {r : ReadBackDesc} -> At r -> At r.name
readBackName {r = MkReadBack n b} = shapeStep readBackObj.shape (Here [b, n]) (InRecord (MThere MHere))

export
expectedArm : {e : ExpectedDesc} -> At e -> At e.arm
expectedArm {e = MkExpected c a s} = shapeStep expectedObj.shape (Here [a, c, s]) (InRecord MHere)

export
expectedConstraint : {e : ExpectedDesc} -> At e -> At e.constraint
expectedConstraint {e = MkExpected c a s} = shapeStep expectedObj.shape (Here [a, c, s]) (InRecord (MThere MHere))

export
expectedStatus : {e : ExpectedDesc} -> At e -> At e.status
expectedStatus {e = MkExpected c a s} = shapeStep expectedObj.shape (Here [a, c, s]) (InRecord (MThere (MThere MHere)))

export
updateProgramStrata : {u : UpdateProgramDesc} -> At u -> At u.strata
updateProgramStrata {u = MkUpdateProgram n m p c r e g o} = shapeStep updateProgramObj.shape
  (Here [e, g, m, n, o, p, r, c])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
updateProgramExpected : {u : UpdateProgramDesc} -> At u -> At u.expected
updateProgramExpected {u = MkUpdateProgram n m p c r e g o} = shapeStep updateProgramObj.shape
  (Here [e, g, m, n, o, p, r, c])
  (InRecord MHere)

export
updateProgramGates : {u : UpdateProgramDesc} -> At u -> At u.gates
updateProgramGates {u = MkUpdateProgram n m p c r e g o} = shapeStep updateProgramObj.shape
  (Here [e, g, m, n, o, p, r, c])
  (InRecord $ MThere MHere)

export
updateProgramMode : {u : UpdateProgramDesc} -> At u -> At u.mode
updateProgramMode {u = MkUpdateProgram n m p c r e g o} = shapeStep updateProgramObj.shape
  (Here [e, g, m, n, o, p, r, c])
  (InRecord $ MThere $ MThere MHere)

export
updateProgramName : {u : UpdateProgramDesc} -> At u -> At u.name
updateProgramName {u = MkUpdateProgram n m p c r e g o} = shapeStep updateProgramObj.shape
  (Here [e, g, m, n, o, p, r, c])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
updateProgramParams : {u : UpdateProgramDesc} -> At u -> At u.params
updateProgramParams {u = MkUpdateProgram n m p c r e g o} = shapeStep updateProgramObj.shape
  (Here [e, g, m, n, o, p, r, c])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
updateProgramReads : {u : UpdateProgramDesc} -> At u -> At u.reads
updateProgramReads {u = MkUpdateProgram n m p c r e g o} = shapeStep updateProgramObj.shape
  (Here [e, g, m, n, o, p, r, c])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
updateProgramOutcome : {u : UpdateProgramDesc} -> At u -> At u.outcome
updateProgramOutcome {u = MkUpdateProgram n m p c r e g o} = shapeStep updateProgramObj.shape
  (Here [e, g, m, n, o, p, r, c])
  (InRecord $ MThere $ MThere $ MThere $ MThere MHere)

export
outcomeArmKindRefusedPolarity : {p : ArmPolarity} -> {s : RefusalStatus} -> At (ArmRefused p s) -> At p
outcomeArmKindRefusedPolarity = shapeStep (Sum outcomeArmKindArms) (There (Here [p, s])) (InArm (ArmThere (ArmHere (MKind MHere))))

export
outcomeArmKindRefusedStatus : {p : ArmPolarity} -> {s : RefusalStatus} -> At (ArmRefused p s) -> At s
outcomeArmKindRefusedStatus = shapeStep (Sum outcomeArmKindArms) (There (Here [p, s])) (InArm (ArmThere (ArmHere (MKind (MThere MHere)))))

export
outcomeArmKindUnchangedPolarity : {p : ArmPolarity} -> At (ArmUnchanged p) -> At p
outcomeArmKindUnchangedPolarity = shapeStep (Sum outcomeArmKindArms) (There (There (Here [p]))) (InArm (ArmThere (ArmThere (ArmLast (MKind MHere)))))

export
outcomeArmName : {a : OutcomeArmDesc} -> At a -> At a.arm
outcomeArmName {a = MkOutcomeArm n b k} = shapeStep outcomeArmObj.shape (Here [n, b, k]) (InRecord MHere)

export
outcomeArmBody : {a : OutcomeArmDesc} -> At a -> At a.body
outcomeArmBody {a = MkOutcomeArm n b k} = shapeStep outcomeArmObj.shape (Here [n, b, k]) (InRecord (MThere MHere))

export
outcomeArmKind : {a : OutcomeArmDesc} -> At a -> At a.kind
outcomeArmKind {a = MkOutcomeArm n b k} = shapeStep outcomeArmObj.shape (Here [n, b, k]) (InRecord (MThere (MThere MHere)))

------------------------------------------------------------------------------------------------------------------------
-- Steps: access
------------------------------------------------------------------------------------------------------------------------

export
tokenAtClaim : {c : Name} -> At (AtClaim c) -> At c
tokenAtClaim = shapeStep (Sum tokenAtArms) (There (Here [c])) (InArm (ArmThere (ArmLast MHere)))

export
sourceTokenAt : {a : TokenAtDesc} -> At (SourceToken a) -> At a
sourceTokenAt = shapeStep (Sum claimsSourceArms) (Here [a]) (InArm (ArmHere MHere))

export
claimArmAttributes : {a : ClaimArmDesc} -> At a -> At a.attributes
claimArmAttributes {a = MkClaimArm n as} = shapeStep claimArmObj.shape (Here [as, n]) (InRecord MHere)

export
claimArmName : {a : ClaimArmDesc} -> At a -> At a.name
claimArmName {a = MkClaimArm n as} = shapeStep claimArmObj.shape (Here [as, n]) (InRecord (MThere MHere))

export
claimsShapeArmsAt : {xs : NonEmpty ClaimArmDesc} -> At (ClaimsSum xs) -> At xs
claimsShapeArmsAt = shapeStep (Sum claimsShapeArms) (There (Here [xs])) (InArm (ArmThere (ArmLast MHere)))

export
claimsAttributes : {c : ClaimsDesc} -> At c -> At c.attributes
claimsAttributes {c = MkClaims n a h s} = shapeStep claimsObj.shape (Here [a, n, h, s]) (InRecord MHere)

export
claimsName : {c : ClaimsDesc} -> At c -> At c.name
claimsName {c = MkClaims n a h s} = shapeStep claimsObj.shape (Here [a, n, h, s]) (InRecord (MThere MHere))

export
claimsShape : {c : ClaimsDesc} -> At c -> At c.shape
claimsShape {c = MkClaims n a h s} = shapeStep claimsObj.shape (Here [a, n, h, s]) (InRecord (MThere (MThere MHere)))

export
claimsSource : {c : ClaimsDesc} -> At c -> At c.source
claimsSource {c = MkClaims n a h s} = shapeStep claimsObj.shape (Here [a, n, h, s]) (InRecord (MThere (MThere (MThere MHere))))

export
policyAdmitsPredicate : {p : ExprDesc} -> At (PolicyAdmitsWrites p) -> At p
policyAdmitsPredicate = shapeStep (Sum policyTuplesArms) (Here [p]) (InArm (ArmHere (MKind MHere)))

export
policyWherePredicate : {p : ExprDesc} -> At (PolicyWhere p) -> At p
policyWherePredicate = shapeStep (Sum policyTuplesArms) (There (There (Here [p]))) (InArm (ArmThere (ArmThere (ArmLast (MKind MHere)))))

export
policyPrincipal : {p : PolicyDesc} -> At p -> At p.principal
policyPrincipal {p = MkPolicy p0 r u} = shapeStep policyObj.shape (Here [p0, r, u]) (InRecord MHere)

export
policyRelation : {p : PolicyDesc} -> At p -> At p.relation
policyRelation {p = MkPolicy p0 r u} = shapeStep policyObj.shape (Here [p0, r, u]) (InRecord (MThere MHere))

export
policyRowsAt : {p : PolicyDesc} -> At p -> At p.rows
policyRowsAt {p = MkPolicy p0 r u} = shapeStep policyObj.shape (Here [p0, r, u]) (InRecord (MThere (MThere MHere)))

||| A release's relation, in either arm (its kind is its tag, no member).
export
releaseRelation : {r : ReleaseDesc} -> At r -> At r.relation
releaseRelation {r = MkRelease r0 ReleaseGuarded} = shapeStep (Sum releaseArms)
  (Here [r0])
  (InArm $ ArmHere $ MKind MHere)
releaseRelation {r = MkRelease r0 ReleaseInteractive} = shapeStep (Sum releaseArms)
  (There $ Here [r0])
  (InArm $ ArmThere $ ArmLast $ MKind MHere)

export
principalClaims : {p : PrincipalDesc} -> At p -> At p.claims
principalClaims {p = MkPrincipal n c r u l h q sc o} = shapeStep principalObj.shape
  (Here [c, h, n, o, r, l, q, sc, u])
  (InRecord MHere)

export
principalHiddenReads : {p : PrincipalDesc} -> At p -> At p.hiddenReads
principalHiddenReads {p = MkPrincipal n c r u l h q sc o} = shapeStep principalObj.shape
  (Here [c, h, n, o, r, l, q, sc, u])
  (InRecord $ MThere MHere)

export
principalName : {p : PrincipalDesc} -> At p -> At p.name
principalName {p = MkPrincipal n c r u l h q sc o} = shapeStep principalObj.shape
  (Here [c, h, n, o, r, l, q, sc, u])
  (InRecord $ MThere $ MThere MHere)

export
principalOpens : {p : PrincipalDesc} -> At p -> At p.opens
principalOpens {p = MkPrincipal n c r u l h q sc o} = shapeStep principalObj.shape
  (Here [c, h, n, o, r, l, q, sc, u])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
principalReads : {p : PrincipalDesc} -> At p -> At p.reads
principalReads {p = MkPrincipal n c r u l h q sc o} = shapeStep principalObj.shape
  (Here [c, h, n, o, r, l, q, sc, u])
  (InRecord $ MThere $ MThere $ MThere $ MThere MHere)

export
principalReleases : {p : PrincipalDesc} -> At p -> At p.releases
principalReleases {p = MkPrincipal n c r u l h q sc o} = shapeStep principalObj.shape
  (Here [c, h, n, o, r, l, q, sc, u])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
principalRequests : {p : PrincipalDesc} -> At p -> At p.requests
principalRequests {p = MkPrincipal n c r u l h q sc o} = shapeStep principalObj.shape
  (Here [c, h, n, o, r, l, q, sc, u])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
principalScopes : {p : PrincipalDesc} -> At p -> At p.scopes
principalScopes {p = MkPrincipal n c r u l h q sc o} = shapeStep principalObj.shape
  (Here [c, h, n, o, r, l, q, sc, u])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
principalUpdates : {p : PrincipalDesc} -> At p -> At p.updates
principalUpdates {p = MkPrincipal n c r u l h q sc o} = shapeStep principalObj.shape
  (Here [c, h, n, o, r, l, q, sc, u])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
scopeAttribute : {s : ScopeDesc} -> At s -> At s.attribute
scopeAttribute {s = MkScope r c a t} = shapeStep scopeObj.shape (Here [a, c, r, t]) (InRecord MHere)

export
scopeClaims : {s : ScopeDesc} -> At s -> At s.claims
scopeClaims {s = MkScope r c a t} = shapeStep scopeObj.shape (Here [a, c, r, t]) (InRecord (MThere MHere))

export
scopeRefinement : {s : ScopeDesc} -> At s -> At s.refinement
scopeRefinement {s = MkScope r c a t} = shapeStep scopeObj.shape (Here [a, c, r, t]) (InRecord (MThere (MThere MHere)))

export
scopeThrough : {s : ScopeDesc} -> At s -> At s.through
scopeThrough {s = MkScope r c a t} = shapeStep scopeObj.shape (Here [a, c, r, t]) (InRecord (MThere (MThere (MThere MHere))))

export
throughRelation : {r, s, t : Name} -> At (ThroughMapping r s t) -> At r
throughRelation = shapeStep (Sum scopeThroughArms) (There (Here [r, s, t])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
throughSource : {r, s, t : Name} -> At (ThroughMapping r s t) -> At s
throughSource = shapeStep (Sum scopeThroughArms) (There (Here [r, s, t])) (InArm (ArmThere (ArmLast (MKind (MThere MHere)))))

export
throughTarget : {r, s, t : Name} -> At (ThroughMapping r s t) -> At t
throughTarget = shapeStep (Sum scopeThroughArms) (There (Here [r, s, t])) (InArm (ArmThere (ArmLast (MKind (MThere (MThere MHere))))))

export
loginRoleConnections : {l : LoginRoleDesc} -> At l -> At l.connections
loginRoleConnections {l = MkLoginRole n p c s} = shapeStep loginRoleObj.shape (Here [c, n, p, s]) (InRecord MHere)

export
loginRoleName : {l : LoginRoleDesc} -> At l -> At l.name
loginRoleName {l = MkLoginRole n p c s} = shapeStep loginRoleObj.shape (Here [c, n, p, s]) (InRecord (MThere MHere))

export
loginRolePrincipals : {l : LoginRoleDesc} -> At l -> At l.principals
loginRolePrincipals {l = MkLoginRole n p c s} = shapeStep loginRoleObj.shape
  (Here [c, n, p, s])
  (InRecord $ MThere $ MThere MHere)

export
loginRoleSlaMillis : {l : LoginRoleDesc} -> At l -> At l.slaMillis
loginRoleSlaMillis {l = MkLoginRole n p c s} = shapeStep loginRoleObj.shape
  (Here [c, n, p, s])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
psqlLoginConnections : {l : PsqlLoginDesc} -> At l -> At l.connections
psqlLoginConnections {l = MkPsqlLogin n p c t} = shapeStep psqlLoginObj.shape (Here [c, n, p, t]) (InRecord MHere)

export
psqlLoginName : {l : PsqlLoginDesc} -> At l -> At l.name
psqlLoginName {l = MkPsqlLogin n p c t} = shapeStep psqlLoginObj.shape (Here [c, n, p, t]) (InRecord (MThere MHere))

export
psqlLoginPrincipals : {l : PsqlLoginDesc} -> At l -> At l.principals
psqlLoginPrincipals {l = MkPsqlLogin n p c t} = shapeStep psqlLoginObj.shape
  (Here [c, n, p, t])
  (InRecord $ MThere $ MThere MHere)

export
psqlLoginStatementTimeoutMillis : {l : PsqlLoginDesc} -> At l -> At l.statementTimeoutMillis
psqlLoginStatementTimeoutMillis {l = MkPsqlLogin n p c t} = shapeStep psqlLoginObj.shape
  (Here [c, n, p, t])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
recipientInstallation : {r : RecipientDesc} -> At r -> At r.installation
recipientInstallation {r = MkRecipient i p} = shapeStep recipientObj.shape (Here [i, p]) (InRecord MHere)

export
recipientPrincipal : {r : RecipientDesc} -> At r -> At r.principal
recipientPrincipal {r = MkRecipient i p} = shapeStep recipientObj.shape (Here [i, p]) (InRecord (MThere MHere))

export
publicationAttributes : {p : PublicationDesc} -> At p -> At p.attributes
publicationAttributes {p = MkPublication n r a rs} = shapeStep publicationObj.shape
  (Here [a, n, rs, r])
  (InRecord MHere)

export
publicationName : {p : PublicationDesc} -> At p -> At p.name
publicationName {p = MkPublication n r a rs} = shapeStep publicationObj.shape
  (Here [a, n, rs, r])
  (InRecord $ MThere MHere)

export
publicationRecipients : {p : PublicationDesc} -> At p -> At p.recipients
publicationRecipients {p = MkPublication n r a rs} = shapeStep publicationObj.shape
  (Here [a, n, rs, r])
  (InRecord $ MThere $ MThere MHere)

export
publicationRelation : {p : PublicationDesc} -> At p -> At p.relation
publicationRelation {p = MkPublication n r a rs} = shapeStep publicationObj.shape
  (Here [a, n, rs, r])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
watchFreshnessMillis : {w : WatchDesc} -> At w -> At w.freshnessMillis
watchFreshnessMillis {w = MkWatch n q f} = shapeStep watchObj.shape (Here [f, n, q]) (InRecord MHere)

export
watchName : {w : WatchDesc} -> At w -> At w.name
watchName {w = MkWatch n q f} = shapeStep watchObj.shape (Here [f, n, q]) (InRecord (MThere MHere))

export
watchQuery : {w : WatchDesc} -> At w -> At w.query
watchQuery {w = MkWatch n q f} = shapeStep watchObj.shape (Here [f, n, q]) (InRecord (MThere (MThere MHere)))

------------------------------------------------------------------------------------------------------------------------
-- Steps: endpoints
------------------------------------------------------------------------------------------------------------------------

export
uiAppResource : {r : Name} -> {v : Visibility} -> At (UiApp r v) -> At r
uiAppResource = shapeStep (Sum toolUiArms) (There (Here [r, v])) (InArm (ArmThere (ArmHere (MKind MHere))))

export
uiAppVisibility : {r : Name} -> {v : Visibility} -> At (UiApp r v) -> At v
uiAppVisibility = shapeStep (Sum toolUiArms) (There (Here [r, v])) (InArm (ArmThere (ArmHere (MKind (MThere MHere)))))

export
uiViewlessVisibility : {v : Visibility} -> At (UiViewless v) -> At v
uiViewlessVisibility = shapeStep (Sum toolUiArms)
  (There $ There $ Here [v])
  (InArm $ ArmThere $ ArmThere $ ArmLast $ MKind MHere)

export
confirmOptionTitle : {o : ConfirmOptionDesc} -> At o -> At o.title
confirmOptionTitle {o = MkConfirmOption v t} = shapeStep confirmOptionObj.shape (Here [t, v]) (InRecord MHere)

export
confirmOptionValue : {o : ConfirmOptionDesc} -> At o -> At o.value
confirmOptionValue {o = MkConfirmOption v t} = shapeStep confirmOptionObj.shape (Here [t, v]) (InRecord (MThere MHere))

export
fieldBooleanDescription : {n : Name} -> {t, d : Wording} -> At (FieldBoolean n t d) -> At d
fieldBooleanDescription = shapeStep (Sum confirmFieldArms) (Here [d, n, t]) (InArm (ArmHere MHere))

export
fieldBooleanName : {n : Name} -> {t, d : Wording} -> At (FieldBoolean n t d) -> At n
fieldBooleanName = shapeStep (Sum confirmFieldArms) (Here [d, n, t]) (InArm (ArmHere (MThere (MKind MHere))))

export
fieldBooleanTitle : {n : Name} -> {t, d : Wording} -> At (FieldBoolean n t d) -> At t
fieldBooleanTitle = shapeStep (Sum confirmFieldArms) (Here [d, n, t]) (InArm (ArmHere (MThere (MKind (MThere MHere)))))

export
fieldTextDescription : {n : Name} -> {t, d : Wording} -> At (FieldText n t d) -> At d
fieldTextDescription = shapeStep (Sum confirmFieldArms) (There (Here [d, n, t])) (InArm (ArmThere (ArmHere MHere)))

export
fieldTextName : {n : Name} -> {t, d : Wording} -> At (FieldText n t d) -> At n
fieldTextName = shapeStep (Sum confirmFieldArms)
  (There $ Here [d, n, t])
  (InArm $ ArmThere $ ArmHere $ MThere $ MKind MHere)

export
fieldTextTitle : {n : Name} -> {t, d : Wording} -> At (FieldText n t d) -> At t
fieldTextTitle = shapeStep (Sum confirmFieldArms)
  (There $ Here [d, n, t])
  (InArm $ ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)

export
fieldChoiceDescription : {n : Name} -> {t, d : Wording} -> {o : NonEmpty ConfirmOptionDesc} -> At (FieldChoice n t d o) -> At d
fieldChoiceDescription = shapeStep (Sum confirmFieldArms)
  (There $ There $ Here [d, n, o, t])
  (InArm $ ArmThere $ ArmThere $ ArmLast MHere)

export
fieldChoiceName : {n : Name} -> {t, d : Wording} -> {o : NonEmpty ConfirmOptionDesc} -> At (FieldChoice n t d o) -> At n
fieldChoiceName = shapeStep (Sum confirmFieldArms)
  (There $ There $ Here [d, n, o, t])
  (InArm $ ArmThere $ ArmThere $ ArmLast $ MThere $ MKind MHere)

export
fieldChoiceOptions : {n : Name} -> {t, d : Wording} -> {o : NonEmpty ConfirmOptionDesc} -> At (FieldChoice n t d o) -> At o
fieldChoiceOptions = shapeStep (Sum confirmFieldArms)
  (There $ There $ Here [d, n, o, t])
  (InArm $ ArmThere $ ArmThere $ ArmLast $ MThere $ MKind $ MThere MHere)

export
fieldChoiceTitle : {n : Name} -> {t, d : Wording} -> {o : NonEmpty ConfirmOptionDesc} -> At (FieldChoice n t d o) -> At t
fieldChoiceTitle = shapeStep (Sum confirmFieldArms)
  (There $ There $ Here [d, n, o, t])
  (InArm $ ArmThere $ ArmThere $ ArmLast $ MThere $ MKind $ MThere $ MThere MHere)

export
confirmElicitFields : {m : Wording} -> {fs : List ConfirmFieldDesc} -> At (ConfirmElicit m fs) -> At fs
confirmElicitFields = shapeStep (Sum confirmArms) (There (Here [fs, m])) (InArm (ArmThere (ArmLast MHere)))

export
confirmElicitMessage : {m : Wording} -> {fs : List ConfirmFieldDesc} -> At (ConfirmElicit m fs) -> At m
confirmElicitMessage = shapeStep (Sum confirmArms)
  (There $ Here [fs, m])
  (InArm $ ArmThere $ ArmLast $ MThere $ MKind MHere)

export
toolConfirm : {t : ToolDesc} -> At t -> At t.confirm
toolConfirm {t = MkTool p t0 c u} = shapeStep toolObj.shape (Here [c, p, t0, u]) (InRecord MHere)

export
toolProgram : {t : ToolDesc} -> At t -> At t.program
toolProgram {t = MkTool p t0 c u} = shapeStep toolObj.shape (Here [c, p, t0, u]) (InRecord (MThere MHere))

export
toolTitle : {t : ToolDesc} -> At t -> At t.title
toolTitle {t = MkTool p t0 c u} = shapeStep toolObj.shape (Here [c, p, t0, u]) (InRecord (MThere (MThere MHere)))

export
toolUi : {t : ToolDesc} -> At t -> At t.ui
toolUi {t = MkTool p t0 c u} = shapeStep toolObj.shape (Here [c, p, t0, u]) (InRecord (MThere (MThere (MThere MHere))))

export
sqlToolAudit : {q : SqlToolDesc} -> At q -> At q.audit
sqlToolAudit {q = MkSqlTool l b a} = shapeStep sqlToolObj.shape (Here [a, b, l]) (InRecord MHere)

export
sqlToolBudget : {q : SqlToolDesc} -> At q -> At q.budget
sqlToolBudget {q = MkSqlTool l b a} = shapeStep sqlToolObj.shape (Here [a, b, l]) (InRecord (MThere MHere))

export
sqlToolLogin : {q : SqlToolDesc} -> At q -> At q.login
sqlToolLogin {q = MkSqlTool l b a} = shapeStep sqlToolObj.shape (Here [a, b, l]) (InRecord (MThere (MThere MHere)))

export
cspBaseUri : {c : CspDesc} -> At c -> At c.baseUri
cspBaseUri {c = MkCsp c0 r f b cs rs fs bs} = shapeStep cspObj.shape (Here [b, bs, c0, cs, f, fs, r, rs]) (InRecord MHere)

export
cspBaseUriSettings : {c : CspDesc} -> At c -> At c.baseUriSettings
cspBaseUriSettings {c = MkCsp c0 r f b cs rs fs bs} = shapeStep cspObj.shape (Here [b, bs, c0, cs, f, fs, r, rs]) (InRecord (MThere MHere))

export
cspConnect : {c : CspDesc} -> At c -> At c.connect
cspConnect {c = MkCsp c0 r f b cs rs fs bs} = shapeStep cspObj.shape
  (Here [b, bs, c0, cs, f, fs, r, rs])
  (InRecord $ MThere $ MThere MHere)

export
cspConnectSettings : {c : CspDesc} -> At c -> At c.connectSettings
cspConnectSettings {c = MkCsp c0 r f b cs rs fs bs} = shapeStep cspObj.shape
  (Here [b, bs, c0, cs, f, fs, r, rs])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
cspFrame : {c : CspDesc} -> At c -> At c.frame
cspFrame {c = MkCsp c0 r f b cs rs fs bs} = shapeStep cspObj.shape
  (Here [b, bs, c0, cs, f, fs, r, rs])
  (InRecord $ MThere $ MThere $ MThere $ MThere MHere)

export
cspFrameSettings : {c : CspDesc} -> At c -> At c.frameSettings
cspFrameSettings {c = MkCsp c0 r f b cs rs fs bs} = shapeStep cspObj.shape
  (Here [b, bs, c0, cs, f, fs, r, rs])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
cspResource : {c : CspDesc} -> At c -> At c.resource
cspResource {c = MkCsp c0 r f b cs rs fs bs} = shapeStep cspObj.shape
  (Here [b, bs, c0, cs, f, fs, r, rs])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
cspResourceSettings : {c : CspDesc} -> At c -> At c.resourceSettings
cspResourceSettings {c = MkCsp c0 r f b cs rs fs bs} = shapeStep cspObj.shape
  (Here [b, bs, c0, cs, f, fs, r, rs])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
resourceTextName : {n : Name} -> {t : PgText} -> At (ResourceText n t) -> At n
resourceTextName = shapeStep (Sum resourceArms) (Here [n, t]) (InArm (ArmHere (MKind MHere)))

export
resourceTextText : {n : Name} -> {t : PgText} -> At (ResourceText n t) -> At t
resourceTextText = shapeStep (Sum resourceArms) (Here [n, t]) (InArm (ArmHere (MKind (MThere MHere))))

export
resourceAppBorder : {n : Name} -> {h : Document} -> {c : CspDesc} -> {b : Border} -> At (ResourceApp n h c b) -> At b
resourceAppBorder = shapeStep (Sum resourceArms) (There (Here [b, c, h, n])) (InArm (ArmThere (ArmLast MHere)))

export
resourceAppCsp : {n : Name} -> {h : Document} -> {c : CspDesc} -> {b : Border} -> At (ResourceApp n h c b) -> At c
resourceAppCsp = shapeStep (Sum resourceArms) (There (Here [b, c, h, n])) (InArm (ArmThere (ArmLast (MThere MHere))))

export
resourceAppHtml : {n : Name} -> {h : Document} -> {c : CspDesc} -> {b : Border} -> At (ResourceApp n h c b) -> At h
resourceAppHtml = shapeStep (Sum resourceArms)
  (There $ Here [b, c, h, n])
  (InArm $ ArmThere $ ArmLast $ MThere $ MThere MHere)

export
resourceAppName : {n : Name} -> {h : Document} -> {c : CspDesc} -> {b : Border} -> At (ResourceApp n h c b) -> At n
resourceAppName = shapeStep (Sum resourceArms)
  (There $ Here [b, c, h, n])
  (InArm $ ArmThere $ ArmLast $ MThere $ MThere $ MThere $ MKind MHere)

export
pathLiteralText : {t : Name} -> At (PathLiteral t) -> At t
pathLiteralText = shapeStep (Sum pathSegmentArms) (Here [t]) (InArm (ArmHere (MKind MHere)))

export
pathParamName : {n : Name} -> At (PathParam n) -> At n
pathParamName = shapeStep (Sum pathSegmentArms) (There (Here [n])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
queryDefaultedValue : {v : PgText} -> At (QueryDefaulted v) -> At v
queryDefaultedValue = shapeStep (Sum queryPresenceArms) (There (Here [v])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
queryParamName : {q : QueryParamDesc} -> At q -> At q.name
queryParamName {q = MkQueryParam n p pr} = shapeStep queryParamObj.shape (Here [n, p, pr]) (InRecord MHere)

export
queryParamParam : {q : QueryParamDesc} -> At q -> At q.param
queryParamParam {q = MkQueryParam n p pr} = shapeStep queryParamObj.shape (Here [n, p, pr]) (InRecord (MThere MHere))

export
queryParamPresence : {q : QueryParamDesc} -> At q -> At q.presence
queryParamPresence {q = MkQueryParam n p pr} = shapeStep queryParamObj.shape (Here [n, p, pr]) (InRecord (MThere (MThere MHere)))

export
validatorBodyName : {b : Name} -> At (ValidatorBody b) -> At b
validatorBodyName = shapeStep (Sum validatorTargetArms) (There (Here [b])) (InArm (ArmThere (ArmLast MHere)))

export
cachePrivateMaxAgeSeconds : {s : PositiveInt} -> At (CachePrivateMaxAge s) -> At s
cachePrivateMaxAgeSeconds = shapeStep (Sum routeCacheArms) (There (There (Here [s]))) (InArm (ArmThere (ArmThere (ArmHere (MKind MHere)))))

export
cacheValidatorParam : {p, sf, mf : Name} -> {t : ValidatorTargetDesc} -> At (CacheValidator p t sf mf) -> At p
cacheValidatorParam = shapeStep (Sum routeCacheArms) (There (There (There (There (Here [p, mf, sf, t]))))) (InArm (ArmThere (ArmThere (ArmThere (ArmThere (ArmLast MHere))))))

export
cacheValidatorMatched : {p, sf, mf : Name} -> {t : ValidatorTargetDesc} -> At (CacheValidator p t sf mf) -> At mf
cacheValidatorMatched = shapeStep (Sum routeCacheArms) (There (There (There (There (Here [p, mf, sf, t]))))) (InArm (ArmThere (ArmThere (ArmThere (ArmThere (ArmLast (MThere (MKind MHere))))))))

export
cacheValidatorStamp : {p, sf, mf : Name} -> {t : ValidatorTargetDesc} -> At (CacheValidator p t sf mf) -> At sf
cacheValidatorStamp = shapeStep (Sum routeCacheArms) (There (There (There (There (Here [p, mf, sf, t]))))) (InArm (ArmThere (ArmThere (ArmThere (ArmThere (ArmLast (MThere (MKind (MThere MHere)))))))))

export
cacheValidatorTarget : {p, sf, mf : Name} -> {t : ValidatorTargetDesc} -> At (CacheValidator p t sf mf) -> At t
cacheValidatorTarget = shapeStep (Sum routeCacheArms) (There (There (There (There (Here [p, mf, sf, t]))))) (InArm (ArmThere (ArmThere (ArmThere (ArmThere (ArmLast (MThere (MKind (MThere (MThere MHere))))))))))

export
ifMatchParamName : {n : Name} -> At (IfMatchParam n) -> At n
ifMatchParamName = shapeStep (Sum ifMatchArms) (There (Here [n])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
routeCache : {r : RouteDesc} -> At r -> At r.cache
routeCache {r = MkRoute c im m pa pr q s} = shapeStep routeObj.shape (Here [c, im, m, pa, pr, q, s]) (InRecord MHere)

export
routeIfMatch : {r : RouteDesc} -> At r -> At r.ifMatch
routeIfMatch {r = MkRoute c im m pa pr q s} = shapeStep routeObj.shape (Here [c, im, m, pa, pr, q, s]) (InRecord (MThere MHere))

export
routeMethod : {r : RouteDesc} -> At r -> At r.method
routeMethod {r = MkRoute c im m pa pr q s} = shapeStep routeObj.shape (Here [c, im, m, pa, pr, q, s]) (InRecord (MThere (MThere MHere)))

export
routePath : {r : RouteDesc} -> At r -> At r.path
routePath {r = MkRoute c im m pa pr q s} = shapeStep routeObj.shape (Here [c, im, m, pa, pr, q, s]) (InRecord (MThere (MThere (MThere MHere))))

export
routeProgram : {r : RouteDesc} -> At r -> At r.program
routeProgram {r = MkRoute c im m pa pr q s} = shapeStep routeObj.shape (Here [c, im, m, pa, pr, q, s]) (InRecord (MThere (MThere (MThere (MThere MHere)))))

export
routeQuery : {r : RouteDesc} -> At r -> At r.query
routeQuery {r = MkRoute c im m pa pr q s} = shapeStep routeObj.shape (Here [c, im, m, pa, pr, q, s]) (InRecord (MThere (MThere (MThere (MThere (MThere MHere))))))

export
routeStatus : {r : RouteDesc} -> At r -> At r.status
routeStatus {r = MkRoute c im m pa pr q s} = shapeStep routeObj.shape (Here [c, im, m, pa, pr, q, s]) (InRecord (MThere (MThere (MThere (MThere (MThere (MThere MHere)))))))

export
endpointMcpApps : {n : Name} -> {t, d : Wording} -> {a : Apps} -> {ts : List ToolDesc} -> {qs : List SqlToolDesc}
               -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At a
endpointMcpApps = shapeStep (Sum endpointArms) (Here [a, d, n, rs, qs, t, ts]) (InArm (ArmHere MHere))

export
endpointMcpDescription : {n : Name} -> {t, d : Wording} -> {a : Apps} -> {ts : List ToolDesc} -> {qs : List SqlToolDesc}
                      -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At d
endpointMcpDescription = shapeStep (Sum endpointArms) (Here [a, d, n, rs, qs, t, ts]) (InArm (ArmHere (MThere MHere)))

export
endpointMcpName : {n : Name} -> {t, d : Wording} -> {a : Apps} -> {ts : List ToolDesc} -> {qs : List SqlToolDesc}
               -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At n
endpointMcpName = shapeStep (Sum endpointArms)
  (Here [a, d, n, rs, qs, t, ts])
  (InArm $ ArmHere $ MThere $ MThere $ MKind MHere)

export
endpointMcpResources : {n : Name} -> {t, d : Wording} -> {a : Apps} -> {ts : List ToolDesc} -> {qs : List SqlToolDesc}
                    -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At rs
endpointMcpResources = shapeStep (Sum endpointArms)
  (Here [a, d, n, rs, qs, t, ts])
  (InArm $ ArmHere $ MThere $ MThere $ MKind $ MThere MHere)

export
endpointMcpSqlTools : {n : Name} -> {t, d : Wording} -> {a : Apps} -> {ts : List ToolDesc} -> {qs : List SqlToolDesc}
                   -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At qs
endpointMcpSqlTools = shapeStep (Sum endpointArms)
  (Here [a, d, n, rs, qs, t, ts])
  (InArm $ ArmHere $ MThere $ MThere $ MKind $ MThere $ MThere MHere)

export
endpointMcpTitle : {n : Name} -> {t, d : Wording} -> {a : Apps} -> {ts : List ToolDesc} -> {qs : List SqlToolDesc}
                -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At t
endpointMcpTitle = shapeStep (Sum endpointArms)
  (Here [a, d, n, rs, qs, t, ts])
  (InArm $ ArmHere $ MThere $ MThere $ MKind $ MThere $ MThere $ MThere MHere)

export
endpointMcpTools : {n : Name} -> {t, d : Wording} -> {a : Apps} -> {ts : List ToolDesc} -> {qs : List SqlToolDesc}
                -> {rs : List McpResourceDesc} -> At (EndpointMcp n t d a ts qs rs) -> At ts
endpointMcpTools = shapeStep (Sum endpointArms)
  (Here [a, d, n, rs, qs, t, ts])
  (InArm $ ArmHere $ MThere $ MThere $ MKind $ MThere $ MThere $ MThere $ MThere MHere)

export
endpointHttpLoginRole : {n, l, p : Name} -> {rs : NonEmpty RouteDesc} -> At (EndpointHttp n l p rs) -> At l
endpointHttpLoginRole = shapeStep (Sum endpointArms)
  (There $ Here [l, n, p, rs])
  (InArm $ ArmThere $ ArmLast $ MKind MHere)

export
endpointHttpName : {n, l, p : Name} -> {rs : NonEmpty RouteDesc} -> At (EndpointHttp n l p rs) -> At n
endpointHttpName = shapeStep (Sum endpointArms)
  (There $ Here [l, n, p, rs])
  (InArm $ ArmThere $ ArmLast $ MKind $ MThere MHere)

export
endpointHttpPrincipal : {n, l, p : Name} -> {rs : NonEmpty RouteDesc} -> At (EndpointHttp n l p rs) -> At p
endpointHttpPrincipal = shapeStep (Sum endpointArms)
  (There $ Here [l, n, p, rs])
  (InArm $ ArmThere $ ArmLast $ MKind $ MThere $ MThere MHere)

export
endpointHttpRoutes : {n, l, p : Name} -> {rs : NonEmpty RouteDesc} -> At (EndpointHttp n l p rs) -> At rs
endpointHttpRoutes = shapeStep (Sum endpointArms)
  (There $ Here [l, n, p, rs])
  (InArm $ ArmThere $ ArmLast $ MKind $ MThere $ MThere $ MThere MHere)

------------------------------------------------------------------------------------------------------------------------
-- Steps: den flows
------------------------------------------------------------------------------------------------------------------------

export
flowTypeOfType : {t : TypeDesc} -> At (FlowTypeOf t) -> At t
flowTypeOfType = shapeStep (Sum flowTypeArms) (Here [t]) (InArm (ArmHere (MKind MHere)))

export
flowTypeValuesValues : {vs : NonEmpty Name} -> At (FlowTypeValues vs) -> At vs
flowTypeValuesValues = shapeStep (Sum flowTypeArms) (There (Here [vs])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
flowAttributeName : {a : FlowAttributeDesc} -> At a -> At a.name
flowAttributeName {a = MkFlowAttribute n t} = shapeStep flowAttributeObj.shape (Here [n, t]) (InRecord MHere)

export
flowAttributeType : {a : FlowAttributeDesc} -> At a -> At a.type
flowAttributeType {a = MkFlowAttribute n t} = shapeStep flowAttributeObj.shape (Here [n, t]) (InRecord (MThere MHere))

export
elementValueType : {t : FlowTypeDesc} -> At (ElementValue t) -> At t
elementValueType = shapeStep (Sum elementArms) (Here [t]) (InArm (ArmHere (MKind MHere)))

export
elementTupleAttributes : {as : NonEmpty FlowAttributeDesc} -> At (ElementTuple as) -> At as
elementTupleAttributes = shapeStep (Sum elementArms) (There (Here [as])) (InArm (ArmThere (ArmLast MHere)))

export
taggedArmAttributes : {a : TaggedArmDesc} -> At a -> At a.attributes
taggedArmAttributes {a = MkTaggedArm t as} = shapeStep taggedArmObj.shape (Here [as, t]) (InRecord MHere)

export
taggedArmTag : {a : TaggedArmDesc} -> At a -> At a.tag
taggedArmTag {a = MkTaggedArm t as} = shapeStep taggedArmObj.shape (Here [as, t]) (InRecord (MThere MHere))

export
payloadFlatName : {n : Name} -> {t : FlowTypeDesc} -> At (PayloadFlat n t) -> At n
payloadFlatName = shapeStep (Sum payloadAttributeArms) (Here [n, t]) (InArm (ArmHere (MKind MHere)))

export
payloadFlatType : {n : Name} -> {t : FlowTypeDesc} -> At (PayloadFlat n t) -> At t
payloadFlatType = shapeStep (Sum payloadAttributeArms) (Here [n, t]) (InArm (ArmHere (MKind (MThere MHere))))

export
payloadSequenceElement : {n : Name} -> {e : ElementDesc} -> At (PayloadSequence n e) -> At e
payloadSequenceElement = shapeStep (Sum payloadAttributeArms) (There (Here [e, n])) (InArm (ArmThere (ArmHere MHere)))

export
payloadSequenceName : {n : Name} -> {e : ElementDesc} -> At (PayloadSequence n e) -> At n
payloadSequenceName = shapeStep (Sum payloadAttributeArms)
  (There $ Here [e, n])
  (InArm $ ArmThere $ ArmHere $ MThere $ MKind MHere)

export
payloadTaggedArms : {n : Name} -> {as : NonEmpty TaggedArmDesc} -> At (PayloadTagged n as) -> At as
payloadTaggedArms = shapeStep (Sum payloadAttributeArms)
  (There $ There $ Here [as, n])
  (InArm $ ArmThere $ ArmThere $ ArmLast MHere)

export
payloadTaggedName : {n : Name} -> {as : NonEmpty TaggedArmDesc} -> At (PayloadTagged n as) -> At n
payloadTaggedName = shapeStep (Sum payloadAttributeArms)
  (There $ There $ Here [as, n])
  (InArm $ ArmThere $ ArmThere $ ArmLast $ MThere $ MKind MHere)

export
payloadAttributes : {p : PayloadDesc} -> At p -> At p.attributes
payloadAttributes {p = MkPayload as} = shapeStep payloadObj.shape (Here [as]) (InRecord MHere)

export
errorPayloadPayload : {p : PayloadDesc} -> At (ErrorPayload p) -> At p
errorPayloadPayload = shapeStep (Sum errorPayloadArms) (There (Here [p])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
dueAfterMillis : {m : SafeInt} -> At (DueAfter m) -> At m
dueAfterMillis = shapeStep (Sum dueArms) (There (Here [m])) (InArm (ArmThere (ArmHere (MKind MHere))))

export
dueAtAttribute : {a : Name} -> At (DueAt a) -> At a
dueAtAttribute = shapeStep (Sum dueArms) (There (There (Here [a]))) (InArm (ArmThere (ArmThere (ArmLast MHere))))

export
clockEntryParam : {c : ClockEntryDesc} -> At c -> At c.param
clockEntryParam {c = MkClockEntry p r} = shapeStep clockEntryObj.shape (Here [p, r]) (InRecord MHere)

export
clockEntryResolution : {c : ClockEntryDesc} -> At c -> At c.resolution
clockEntryResolution {c = MkClockEntry p r} = shapeStep clockEntryObj.shape (Here [p, r]) (InRecord (MThere MHere))

export
conflictArm : {c : ConflictDesc} -> At c -> At c.arm
conflictArm {c = MkConflict a e} = shapeStep conflictObj.shape (Here [a, e]) (InRecord MHere)

export
conflictEnd : {c : ConflictDesc} -> At c -> At c.end
conflictEnd {c = MkConflict a e} = shapeStep conflictObj.shape (Here [a, e]) (InRecord (MThere MHere))

export
commitThroughClock : {u : Name} -> {c : List ClockEntryDesc} -> {cf : List ConflictDesc} -> At (CommitThrough u c cf) -> At c
commitThroughClock = shapeStep (Sum commitArms) (There (Here [c, cf, u])) (InArm (ArmThere (ArmLast MHere)))

export
commitThroughConflicts : {u : Name} -> {c : List ClockEntryDesc} -> {cf : List ConflictDesc} -> At (CommitThrough u c cf) -> At cf
commitThroughConflicts = shapeStep (Sum commitArms) (There (Here [c, cf, u])) (InArm (ArmThere (ArmLast (MThere MHere))))

export
commitThroughUpdateProgram : {u : Name} -> {c : List ClockEntryDesc} -> {cf : List ConflictDesc} -> At (CommitThrough u c cf) -> At u
commitThroughUpdateProgram = shapeStep (Sum commitArms)
  (There $ Here [c, cf, u])
  (InArm $ ArmThere $ ArmLast $ MThere $ MThere $ MKind MHere)

export
flowRowsParam : {r : FlowRowsDesc} -> At r -> At r.param
flowRowsParam {r = MkFlowRows p s t} = shapeStep flowRowsObj.shape (Here [p, s, t]) (InRecord MHere)

export
flowRowsSequence : {r : FlowRowsDesc} -> At r -> At r.sequence
flowRowsSequence {r = MkFlowRows p s t} = shapeStep flowRowsObj.shape (Here [p, s, t]) (InRecord (MThere MHere))

export
flowRowsTuple : {r : FlowRowsDesc} -> At r -> At r.tuple
flowRowsTuple {r = MkFlowRows p s t} = shapeStep flowRowsObj.shape (Here [p, s, t]) (InRecord (MThere (MThere MHere)))

export
flowReadBind : {r : FlowReadDesc} -> At r -> At r.bind
flowReadBind {r = MkFlowRead n q b rs} = shapeStep flowReadObj.shape (Here [b, n, q, rs]) (InRecord MHere)

export
flowReadName : {r : FlowReadDesc} -> At r -> At r.name
flowReadName {r = MkFlowRead n q b rs} = shapeStep flowReadObj.shape (Here [b, n, q, rs]) (InRecord (MThere MHere))

export
flowReadQuery : {r : FlowReadDesc} -> At r -> At r.query
flowReadQuery {r = MkFlowRead n q b rs} = shapeStep flowReadObj.shape (Here [b, n, q, rs]) (InRecord (MThere (MThere MHere)))

export
flowReadRows : {r : FlowReadDesc} -> At r -> At r.rows
flowReadRows {r = MkFlowRead n q b rs} = shapeStep flowReadObj.shape (Here [b, n, q, rs]) (InRecord (MThere (MThere (MThere MHere))))

export
keyedRowKey : {a : KeyedRowDesc} -> At a -> At a.key
keyedRowKey {a = MkKeyedRow r k} = shapeStep keyedRowObj.shape (Here [k, r]) (InRecord MHere)

export
keyedRowRelation : {a : KeyedRowDesc} -> At a -> At a.relation
keyedRowRelation {a = MkKeyedRow r k} = shapeStep keyedRowObj.shape (Here [k, r]) (InRecord (MThere MHere))

export
taskAwaits : {t : TaskDesc} -> At t -> At t.awaits
taskAwaits {t = MkTask n i o e r aw fo u re w d c} = shapeStep taskObj.shape
  (Here [aw, c, d, e, fo, i, n, o, r, re, u, w])
  (InRecord MHere)

export
taskCommit : {t : TaskDesc} -> At t -> At t.commit
taskCommit {t = MkTask n i o e r aw fo u re w d c} = shapeStep taskObj.shape
  (Here [aw, c, d, e, fo, i, n, o, r, re, u, w])
  (InRecord $ MThere $ MHere)

export
taskDue : {t : TaskDesc} -> At t -> At t.due
taskDue {t = MkTask n i o e r aw fo u re w d c} = shapeStep taskObj.shape
  (Here [aw, c, d, e, fo, i, n, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MHere)

export
taskError : {t : TaskDesc} -> At t -> At t.error
taskError {t = MkTask n i o e r aw fo u re w d c} = shapeStep taskObj.shape
  (Here [aw, c, d, e, fo, i, n, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere $ MHere)

export
taskFounded : {t : TaskDesc} -> At t -> At t.founded
taskFounded {t = MkTask n i o e r aw fo u re w d c} = shapeStep taskObj.shape
  (Here [aw, c, d, e, fo, i, n, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MHere)

export
taskInput : {t : TaskDesc} -> At t -> At t.input
taskInput {t = MkTask n i o e r aw fo u re w d c} = shapeStep taskObj.shape
  (Here [aw, c, d, e, fo, i, n, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MHere)

export
taskName : {t : TaskDesc} -> At t -> At t.name
taskName {t = MkTask n i o e r aw fo u re w d c} = shapeStep taskObj.shape
  (Here [aw, c, d, e, fo, i, n, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MHere)

export
taskOutput : {t : TaskDesc} -> At t -> At t.output
taskOutput {t = MkTask n i o e r aw fo u re w d c} = shapeStep taskObj.shape
  (Here [aw, c, d, e, fo, i, n, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MHere)

export
taskReads : {t : TaskDesc} -> At t -> At t.reads
taskReads {t = MkTask n i o e r aw fo u re w d c} = shapeStep taskObj.shape
  (Here [aw, c, d, e, fo, i, n, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MHere)

export
taskRetry : {t : TaskDesc} -> At t -> At t.retry
taskRetry {t = MkTask n i o e r aw fo u re w d c} = shapeStep taskObj.shape
  (Here [aw, c, d, e, fo, i, n, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MHere)

export
taskUses : {t : TaskDesc} -> At t -> At t.uses
taskUses {t = MkTask n i o e r aw fo u re w d c} = shapeStep taskObj.shape
  (Here [aw, c, d, e, fo, i, n, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MHere)

export
taskWaits : {t : TaskDesc} -> At t -> At t.waits
taskWaits {t = MkTask n i o e r aw fo u re w d c} = shapeStep taskObj.shape
  (Here [aw, c, d, e, fo, i, n, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MHere)

export
finishCommit : {f : FinishDesc} -> At f -> At f.commit
finishCommit {f = MkFinish r o e u re w c} = shapeStep finishObj.shape (Here [c, e, o, r, re, u, w]) (InRecord MHere)

export
finishError : {f : FinishDesc} -> At f -> At f.error
finishError {f = MkFinish r o e u re w c} = shapeStep finishObj.shape
  (Here [c, e, o, r, re, u, w])
  (InRecord $ MThere MHere)

export
finishOutput : {f : FinishDesc} -> At f -> At f.output
finishOutput {f = MkFinish r o e u re w c} = shapeStep finishObj.shape
  (Here [c, e, o, r, re, u, w])
  (InRecord $ MThere $ MThere MHere)

export
finishReads : {f : FinishDesc} -> At f -> At f.reads
finishReads {f = MkFinish r o e u re w c} = shapeStep finishObj.shape
  (Here [c, e, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
finishRetry : {f : FinishDesc} -> At f -> At f.retry
finishRetry {f = MkFinish r o e u re w c} = shapeStep finishObj.shape
  (Here [c, e, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere MHere)

export
finishUses : {f : FinishDesc} -> At f -> At f.uses
finishUses {f = MkFinish r o e u re w c} = shapeStep finishObj.shape
  (Here [c, e, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
finishWaits : {f : FinishDesc} -> At f -> At f.waits
finishWaits {f = MkFinish r o e u re w c} = shapeStep finishObj.shape
  (Here [c, e, o, r, re, u, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
taskGroupFinish : {g : TaskGroupDesc} -> At g -> At g.finish
taskGroupFinish {g = MkTaskGroup n i s f} = shapeStep taskGroupObj.shape (Here [f, i, n, s]) (InRecord MHere)

export
taskGroupInput : {g : TaskGroupDesc} -> At g -> At g.input
taskGroupInput {g = MkTaskGroup n i s f} = shapeStep taskGroupObj.shape (Here [f, i, n, s]) (InRecord (MThere MHere))

export
taskGroupName : {g : TaskGroupDesc} -> At g -> At g.name
taskGroupName {g = MkTaskGroup n i s f} = shapeStep taskGroupObj.shape
  (Here [f, i, n, s])
  (InRecord $ MThere $ MThere MHere)

export
taskGroupStart : {g : TaskGroupDesc} -> At g -> At g.start
taskGroupStart {g = MkTaskGroup n i s f} = shapeStep taskGroupObj.shape
  (Here [f, i, n, s])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
cronAtValues : {vs : NonEmpty SafeInt} -> At (CronAt vs) -> At vs
cronAtValues = shapeStep (Sum cronFieldArms) (There (Here [vs])) (InArm (ArmThere (ArmLast (MKind MHere))))

export
cronDayOfMonth : {c : CronDesc} -> At c -> At c.dayOfMonth
cronDayOfMonth {c = MkCron mi h dm mo dw} = shapeStep cronObj.shape (Here [dm, dw, h, mi, mo]) (InRecord MHere)

export
cronDayOfWeek : {c : CronDesc} -> At c -> At c.dayOfWeek
cronDayOfWeek {c = MkCron mi h dm mo dw} = shapeStep cronObj.shape (Here [dm, dw, h, mi, mo]) (InRecord (MThere MHere))

export
cronHour : {c : CronDesc} -> At c -> At c.hour
cronHour {c = MkCron mi h dm mo dw} = shapeStep cronObj.shape
  (Here [dm, dw, h, mi, mo])
  (InRecord $ MThere $ MThere MHere)

export
cronMinute : {c : CronDesc} -> At c -> At c.minute
cronMinute {c = MkCron mi h dm mo dw} = shapeStep cronObj.shape
  (Here [dm, dw, h, mi, mo])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
cronMonth : {c : CronDesc} -> At c -> At c.month
cronMonth {c = MkCron mi h dm mo dw} = shapeStep cronObj.shape
  (Here [dm, dw, h, mi, mo])
  (InRecord $ MThere $ MThere $ MThere $ MThere MHere)

export
triggerScheduleCron : {c : CronDesc} -> {m : NonEmpty Name} -> At (TriggerSchedule c m) -> At c
triggerScheduleCron = shapeStep (Sum triggerArms) (Here [c, m]) (InArm (ArmHere MHere))

export
triggerScheduleMembers : {c : CronDesc} -> {m : NonEmpty Name} -> At (TriggerSchedule c m) -> At m
triggerScheduleMembers = shapeStep (Sum triggerArms) (Here [c, m]) (InArm (ArmHere (MThere (MKind MHere))))

export
rootDerivedKey : {k : NonEmpty FlowAttributeDesc} -> {q : Name} -> At (RootDerived k q) -> At k
rootDerivedKey = shapeStep (Sum rootSourceArms) (There (Here [k, q])) (InArm (ArmThere (ArmLast MHere)))

export
rootDerivedQuery : {k : NonEmpty FlowAttributeDesc} -> {q : Name} -> At (RootDerived k q) -> At q
rootDerivedQuery = shapeStep (Sum rootSourceArms)
  (There $ Here [k, q])
  (InArm $ ArmThere $ ArmLast $ MThere $ MKind MHere)

export
exclusiveContended : {k : ExprDesc} -> {c : Contended} -> At (Exclusive k c) -> At c
exclusiveContended = shapeStep (Sum exclusiveArms) (There (Here [c, k])) (InArm (ArmThere (ArmLast MHere)))

export
exclusiveKey : {k : ExprDesc} -> {c : Contended} -> At (Exclusive k c) -> At k
exclusiveKey = shapeStep (Sum exclusiveArms) (There (Here [c, k])) (InArm (ArmThere (ArmLast (MThere MHere))))

export
windowUtcHoursCloses : {o, c : SafeInt} -> At (WindowUtcHours o c) -> At c
windowUtcHoursCloses = shapeStep (Sum windowArms) (There (Here [c, o])) (InArm (ArmThere (ArmLast MHere)))

export
windowUtcHoursOpens : {o, c : SafeInt} -> At (WindowUtcHours o c) -> At o
windowUtcHoursOpens = shapeStep (Sum windowArms)
  (There $ Here [c, o])
  (InArm $ ArmThere $ ArmLast $ MThere $ MKind MHere)

export
premiseHeldRelation : {r : Name} -> At (PremiseHeld r) -> At r
premiseHeldRelation = shapeStep (Sum premiseArms) (Here [r]) (InArm (ArmHere (MKind MHere)))

export
preconditionIdleFlows : {fs : NonEmpty Name} -> At (PreconditionIdle fs) -> At fs
preconditionIdleFlows = shapeStep (Sum preconditionArms) (There (Here [fs])) (InArm (ArmThere (ArmLast MHere)))

export
rootExclusive : {r : RootDesc} -> At r -> At r.exclusive
rootExclusive {r = MkRoot n t s i st f e w p} = shapeStep rootObj.shape
  (Here [e, f, i, n, p, s, st, t, w])
  (InRecord MHere)

export
rootFinish : {r : RootDesc} -> At r -> At r.finish
rootFinish {r = MkRoot n t s i st f e w p} = shapeStep rootObj.shape
  (Here [e, f, i, n, p, s, st, t, w])
  (InRecord $ MThere MHere)

export
rootInput : {r : RootDesc} -> At r -> At r.input
rootInput {r = MkRoot n t s i st f e w p} = shapeStep rootObj.shape
  (Here [e, f, i, n, p, s, st, t, w])
  (InRecord $ MThere $ MThere MHere)

export
rootName : {r : RootDesc} -> At r -> At r.name
rootName {r = MkRoot n t s i st f e w p} = shapeStep rootObj.shape
  (Here [e, f, i, n, p, s, st, t, w])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
rootPrecondition : {r : RootDesc} -> At r -> At r.precondition
rootPrecondition {r = MkRoot n t s i st f e w p} = shapeStep rootObj.shape
  (Here [e, f, i, n, p, s, st, t, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere MHere)

export
rootSourceAt : {r : RootDesc} -> At r -> At r.source
rootSourceAt {r = MkRoot n t s i st f e w p} = shapeStep rootObj.shape
  (Here [e, f, i, n, p, s, st, t, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
rootStart : {r : RootDesc} -> At r -> At r.start
rootStart {r = MkRoot n t s i st f e w p} = shapeStep rootObj.shape
  (Here [e, f, i, n, p, s, st, t, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
rootTrigger : {r : RootDesc} -> At r -> At r.trigger
rootTrigger {r = MkRoot n t s i st f e w p} = shapeStep rootObj.shape
  (Here [e, f, i, n, p, s, st, t, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
rootWindow : {r : RootDesc} -> At r -> At r.window
rootWindow {r = MkRoot n t s i st f e w p} = shapeStep rootObj.shape
  (Here [e, f, i, n, p, s, st, t, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
edgeFrom : {e : EdgeDesc} -> At e -> At e.from
edgeFrom {e = MkEdge n f t s} = shapeStep edgeObj.shape (Here [f, n, s, t]) (InRecord MHere)

export
edgeName : {e : EdgeDesc} -> At e -> At e.name
edgeName {e = MkEdge n f t s} = shapeStep edgeObj.shape (Here [f, n, s, t]) (InRecord (MThere MHere))

export
edgeSpawns : {e : EdgeDesc} -> At e -> At e.spawns
edgeSpawns {e = MkEdge n f t s} = shapeStep edgeObj.shape (Here [f, n, s, t]) (InRecord (MThere (MThere MHere)))

export
edgeTo : {e : EdgeDesc} -> At e -> At e.to
edgeTo {e = MkEdge n f t s} = shapeStep edgeObj.shape (Here [f, n, s, t]) (InRecord (MThere (MThere (MThere MHere))))

export
flowResourceName : {r : FlowResourceDesc} -> At r -> At r.name
flowResourceName {r = MkFlowResource n s} = shapeStep flowResourceObj.shape (Here [n, s]) (InRecord MHere)

export
flowResourceSeats : {r : FlowResourceDesc} -> At r -> At r.seats
flowResourceSeats {r = MkFlowResource n s} = shapeStep flowResourceObj.shape (Here [n, s]) (InRecord (MThere MHere))

export
flowEdges : {f : FlowDesc} -> At f -> At f.edges
flowEdges {f = MkFlow n w t g ro e r p} = shapeStep flowObj.shape (Here [e, g, n, p, r, ro, t, w]) (InRecord MHere)

export
flowGroups : {f : FlowDesc} -> At f -> At f.groups
flowGroups {f = MkFlow n w t g ro e r p} = shapeStep flowObj.shape
  (Here [e, g, n, p, r, ro, t, w])
  (InRecord $ MThere MHere)

export
flowName : {f : FlowDesc} -> At f -> At f.name
flowName {f = MkFlow n w t g ro e r p} = shapeStep flowObj.shape
  (Here [e, g, n, p, r, ro, t, w])
  (InRecord $ MThere $ MThere MHere)

export
flowPauseHandles : {f : FlowDesc} -> At f -> At f.pauseHandles
flowPauseHandles {f = MkFlow n w t g ro e r p} = shapeStep flowObj.shape
  (Here [e, g, n, p, r, ro, t, w])
  (InRecord $ MThere $ MThere $ MThere MHere)

export
flowResources : {f : FlowDesc} -> At f -> At f.resources
flowResources {f = MkFlow n w t g ro e r p} = shapeStep flowObj.shape
  (Here [e, g, n, p, r, ro, t, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere MHere)

export
flowRoots : {f : FlowDesc} -> At f -> At f.roots
flowRoots {f = MkFlow n w t g ro e r p} = shapeStep flowObj.shape
  (Here [e, g, n, p, r, ro, t, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
flowTasks : {f : FlowDesc} -> At f -> At f.tasks
flowTasks {f = MkFlow n w t g ro e r p} = shapeStep flowObj.shape
  (Here [e, g, n, p, r, ro, t, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

export
flowWriter : {f : FlowDesc} -> At f -> At f.writer
flowWriter {f = MkFlow n w t g ro e r p} = shapeStep flowObj.shape
  (Here [e, g, n, p, r, ro, t, w])
  (InRecord $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere $ MThere MHere)

------------------------------------------------------------------------------------------------------------------------
-- Steps: the compile input's sidecars
------------------------------------------------------------------------------------------------------------------------

||| An export's `export` member: the identifier its module exports it by.
export
exportExport : {x : Export} -> At x -> At x.exportName
exportExport {x = MkExport DeclSchema Refl n m e} = shapeStep (Sum exportArms) (Here [e, m, n]) (InArm (ArmHere MHere))
exportExport {x = MkExport DeclRefinement Refl n m e} = shapeStep (Sum exportArms)
  (There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmHere MHere)
exportExport {x = MkExport DeclEnumeration Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmHere MHere)
exportExport {x = MkExport DeclSum Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)
exportExport {x = MkExport DeclRelation Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)
exportExport {x = MkExport DeclLockGroup Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)
exportExport {x = MkExport DeclFunction Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)
exportExport {x = MkExport DeclClaims Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)
exportExport {x = MkExport DeclQuery Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)
exportExport {x = MkExport DeclUpdateProgram Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmHere MHere)
exportExport {x = MkExport DeclPrincipal Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmHere MHere)
exportExport {x = MkExport DeclLoginRole Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmHere MHere)
exportExport {x = MkExport DeclEndpoint Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmHere MHere)
exportExport {x = MkExport DeclFlow Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmHere MHere)
exportExport {x = MkExport DeclSnapshot Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmLast MHere)

||| An export's `module` member.
export
exportModule : {x : Export} -> At x -> At x.modulePath
exportModule {x = MkExport DeclSchema Refl n m e} = shapeStep (Sum exportArms)
  (Here [e, m, n])
  (InArm $ ArmHere $ MThere $ MKind MHere)
exportModule {x = MkExport DeclRefinement Refl n m e} = shapeStep (Sum exportArms)
  (There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmHere $ MThere $ MKind MHere)
exportModule {x = MkExport DeclEnumeration Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)
exportModule {x = MkExport DeclSum Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)
exportModule {x = MkExport DeclRelation Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)
exportModule {x = MkExport DeclLockGroup Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)
exportModule {x = MkExport DeclFunction Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)
exportModule {x = MkExport DeclClaims Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)
exportModule {x = MkExport DeclQuery Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $
   MKind MHere)
exportModule {x = MkExport DeclUpdateProgram Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MThere $ MKind MHere)
exportModule {x = MkExport DeclPrincipal Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmHere $ MThere $ MKind MHere)
exportModule {x = MkExport DeclLoginRole Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmHere $ MThere $ MKind MHere)
exportModule {x = MkExport DeclEndpoint Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)
exportModule {x = MkExport DeclFlow Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind MHere)
exportModule {x = MkExport DeclSnapshot Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmLast $ MThere $ MKind MHere)

export
exportNameAt : {x : Export} -> At x -> At x.name
exportNameAt {x = MkExport DeclSchema Refl n m e} = shapeStep (Sum exportArms)
  (Here [e, m, n])
  (InArm $ ArmHere $ MThere $ MKind $ MThere MHere)
exportNameAt {x = MkExport DeclRefinement Refl n m e} = shapeStep (Sum exportArms)
  (There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)
exportNameAt {x = MkExport DeclEnumeration Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)
exportNameAt {x = MkExport DeclSum Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)
exportNameAt {x = MkExport DeclRelation Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)
exportNameAt {x = MkExport DeclLockGroup Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)
exportNameAt {x = MkExport DeclFunction Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)
exportNameAt {x = MkExport DeclClaims Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind $
   MThere MHere)
exportNameAt {x = MkExport DeclQuery Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $
   MKind $ MThere MHere)
exportNameAt {x = MkExport DeclUpdateProgram Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmHere $
   MThere $ MKind $ MThere MHere)
exportNameAt {x = MkExport DeclPrincipal Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmHere $ MThere $ MKind $ MThere MHere)
exportNameAt {x = MkExport DeclLoginRole Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)
exportNameAt {x = MkExport DeclEndpoint Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)
exportNameAt {x = MkExport DeclFlow Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmHere $ MThere $ MKind $ MThere MHere)
exportNameAt {x = MkExport DeclSnapshot Refl n m e} = shapeStep (Sum exportArms)
  (There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $ There $
   Here [e, m, n])
  (InArm $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmThere $
   ArmThere $ ArmThere $ ArmThere $ ArmThere $ ArmLast $ MThere $ MKind $ MThere MHere)

export
emitMapExports : {m : EmitMap} -> At m -> At m.exports
emitMapExports {m = MkEmitMap es} = shapeStep emitMapObj.shape (Here [es]) (InRecord MHere)

------------------------------------------------------------------------------------------------------------------------
-- Steps: snapshots
------------------------------------------------------------------------------------------------------------------------

export
snapshotNameAt : {s : SnapshotDesc} -> At s -> At s.name
snapshotNameAt {s = MkSnapshot n ps bs} = shapeStep snapshotObj.shape (Here [bs, n, ps]) (InRecord (MThere MHere))

export
snapshotParams : {s : SnapshotDesc} -> At s -> At s.params
snapshotParams {s = MkSnapshot n ps bs} = shapeStep snapshotObj.shape
  (Here [bs, n, ps])
  (InRecord $ MThere $ MThere MHere)

export
snapshotBodies : {s : SnapshotDesc} -> At s -> At s.bodies
snapshotBodies {s = MkSnapshot n ps bs} = shapeStep snapshotObj.shape (Here [bs, n, ps]) (InRecord MHere)

export
snapshotBodyName : {b : SnapshotBodyDesc} -> At b -> At b.name
snapshotBodyName {b = MkSnapshotBody n c b0 sc} = shapeStep snapshotBodyObj.shape
  (Here [b0, c, n, sc])
  (InRecord $ MThere $ MThere MHere)

export
snapshotBodyCardinality : {b : SnapshotBodyDesc} -> At b -> At b.cardinality
snapshotBodyCardinality {b = MkSnapshotBody n c b0 sc} = shapeStep snapshotBodyObj.shape
  (Here [b0, c, n, sc])
  (InRecord $ MThere MHere)

export
snapshotBodyRelation : {b : SnapshotBodyDesc} -> At b -> At b.body
snapshotBodyRelation {b = MkSnapshotBody n c b0 sc} = shapeStep snapshotBodyObj.shape (Here [b0, c, n, sc]) (InRecord MHere)

export
snapshotBodyScans : {b : SnapshotBodyDesc} -> At b -> At b.scans
snapshotBodyScans {b = MkSnapshotBody n c b0 sc} = shapeStep snapshotBodyObj.shape
  (Here [b0, c, n, sc])
  (InRecord $ MThere $ MThere $ MThere MHere)
