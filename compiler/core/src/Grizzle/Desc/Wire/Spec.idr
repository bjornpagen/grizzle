||| The wire specification's universe: what a node of the schema description is on the wire, as data. One value of
||| `Spec` states a node's members (each key once, in canonical order), its sum's arm tags, which arrays are sets and
||| which sequences, which hold at least one element, and every closed vocabulary's words. The one decoder
||| (Grizzle.Desc.Wire.Read) reads every node from it, the encoder is tied to it by proof (Grizzle.Desc.Spec), and the
||| TypeScript types are written from it.
|||
||| Two strata keep the encoder total without fuel: a recursive node of the description (a knot) is encoded by a
||| hand-written structurally recursive encoder, so the specs inside a knot (`Inner`) hold no generically encoded
||| object; the description's other nodes (`Outer`) are objects encoded generically through their decomposition.
module Grizzle.Desc.Wire.Spec

import Data.Fin
import Data.List.Elem
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Wire.Knot
import Grizzle.Encoding.Sha256

%default total

------------------------------------------------------------------------------------------------------------------------
-- Names of the format
------------------------------------------------------------------------------------------------------------------------

public export
isWireChar : Char -> Bool
isWireChar c = let n = ord c in
  if n >= 97 then n <= 122 else if n >= 65 then n <= 90 else if n >= 48 then n <= 57 else False

public export
isWireChars : List Char -> Bool
isWireChars [] = True
isWireChars (c :: cs) = andB (isWireChar c) (isWireChars cs)

||| Code point order, the order of UTF-8 bytes (Grizzle.Json.compareNames, restated so the spec's literals reduce).
public export
compareWire : String -> String -> Ordering
compareWire a b = go (unpack a) (unpack b)
  where
    go : List Char -> List Char -> Ordering
    go [] [] = EQ
    go [] (_ :: _) = LT
    go (_ :: _) [] = GT
    go (x :: xs) (y :: ys) = case compare (ord x) (ord y) of
      EQ => go xs ys
      o => o

public export
ascendingNames : List String -> Bool
ascendingNames [] = True
ascendingNames [_] = True
ascendingNames (a :: b :: rest) = andB (compareWire a b == LT) (ascendingNames (b :: rest))

||| Whether a text is a member name or an arm tag of the format: ASCII letters and digits, non-empty, and not `kind`,
||| the member that holds a sum's tag.
public export
isWireName : String -> Bool
isWireName s = case unpack s of
  [] => False
  cs => andB (isWireChars cs) (s /= "kind")

||| A member name or an arm tag of the format.
public export
record WireName where
  constructor MkWireName
  text : String
  0 valid : isWireName text = True

||| A wire name written as a literal: its check reduces at compile time.
public export
wire : (s : String) -> {auto 0 ok : isWireName s = True} -> WireName
wire s = MkWireName s ok

------------------------------------------------------------------------------------------------------------------------
-- Closed vocabularies
------------------------------------------------------------------------------------------------------------------------

||| Whether no two texts of a list are equal, decided on the texts (literals reduce, so a vocabulary's check is
||| computed when it is compiled).
public export
distinctTexts : List String -> Bool
distinctTexts [] = True
distinctTexts (t :: ts) = andB (all (/= t) ts) (distinctTexts ts)

||| The word of a vocabulary whose text is `s`: the first value whose text equals it.
public export
findWord : (a -> String) -> List a -> String -> Lookup a
findWord _ [] _ = Missing
findWord text (c :: cs) s = if text c == s then Found c else findWord text cs s

||| A closed vocabulary written as words: its values and each one's text. `roundTrip` (each value found again from
||| its text, so the texts are distinct and every value is listed) is proved per value, on the literals.
public export
record Words (a : Type) where
  constructor MkWords
  cases : List a
  text : a -> String
  0 roundTrip : (x : a) -> findWord text cases (text x) = Found x

------------------------------------------------------------------------------------------------------------------------
-- Leaves
------------------------------------------------------------------------------------------------------------------------

||| A leaf of the format and the type it is read as.
public export
data Leaf : Type -> Type where
  ||| Any text (the JSON reader holds it NFC and NUL-free).
  LText : Leaf String
  LName : Leaf Name
  LSafeInt : Leaf SafeInt
  LPositive : Leaf PositiveInt
  ||| A count or an index: a safe integer of at least 0.
  LSafeNat : Leaf SafeNat
  LBool : Leaf Bool
  LWord : Words a -> Leaf a
  LIntegerText : Leaf IntegerText
  LDecimalText : Leaf DecimalText
  LProjectPath : Leaf ProjectPath
  ||| A SHA-256 digest: its 64 lowercase hexadecimal digits.
  LDigest : Leaf Digest
  ||| A pattern's flags: exactly `["u"]` or `["s","u"]`.
  LPatternFlags : Leaf PatternFlags

------------------------------------------------------------------------------------------------------------------------
-- Nodes
------------------------------------------------------------------------------------------------------------------------

||| A constant relation's heading and its tuples, each as long as the heading.
public export
ValuesBody : Type
ValuesBody = (heading : NonEmpty AttributeDesc ** List (Vect (neLength heading) ValueDesc))

||| An array's order: a sequence (written as built; its order is meaning) or a set (written ascending by its elements'
||| canonical texts, each once).
public export
data Order = Sequence | Set

||| Where a spec stands: inside a knot (no generically encoded object), or outside every knot.
public export
data Stratum = Inner | Outer

||| Whether an object's members include its sum's `kind`: a record's never do, a sum arm's exactly once.
public export
data HasKind = NoKind | WithKind

||| The values of a list of types, one each.
public export
data All : List Type -> Type where
  Nil : All []
  (::) : t -> All ts -> All (t :: ts)

||| One arm of a sum and its values.
public export
data Choice : List (List Type) -> Type where
  Here : All ts -> Choice (ts :: tss)
  There : Choice tss -> Choice (ts :: tss)

mutual
  ||| A node of the format and the type it is read as.
  public export
  data Spec : Stratum -> Type -> Type where
    SLeaf : Leaf a -> Spec v a
    SList : Order -> Spec v a -> Spec v (List a)
    SList1 : Order -> Spec v a -> Spec v (NonEmpty a)
    ||| A recursive node, read through its knot object and written by its hand-written encoder.
    SKnot : (k : Knot) -> Spec v (KnotTy k)
    SObj : Obj a -> Spec Outer a

  ||| An object's members in canonical order (ascending by their names' bytes), a sum arm's `kind` at its place.
  public export
  data Fields : Stratum -> HasKind -> List Type -> Type where
    FNil : Fields v NoKind []
    FMember : WireName -> Spec v t -> Fields v h ts -> Fields v h (t :: ts)
    FKind : Fields v NoKind ts -> Fields v WithKind ts
    ||| A constant relation's members: `heading` (a set of attributes), its `kind`, and `tuples` (a set of sequences of
    ||| values, each as long as the heading, its values in the heading's order), read as one value: the heading and
    ||| tuples typed by its length.
    FValues : Fields Inner WithKind [ValuesBody]

  ||| One arm of a sum: its tag, its members, and the constructor it builds.
  public export
  record ArmSpec (v : Stratum) (a : Type) (ts : List Type) where
    constructor MkArm
    tag : WireName
    fields : Fields v WithKind ts
    inject : All ts -> a

  ||| A sum's arms, at least one.
  public export
  data Arms : Stratum -> Type -> List (List Type) -> Type where
    ALast : ArmSpec v a ts -> Arms v a [ts]
    ACons : ArmSpec v a ts -> Arms v a tss -> Arms v a (ts :: tss)

  ||| An object's shape: a record's members and constructor, or a sum's arms.
  public export
  data Shape : Stratum -> Type -> List (List Type) -> Type where
    Record : Fields v NoKind ts -> (All ts -> a) -> Shape v a [ts]
    Sum : Arms v a tss -> Shape v a tss

  ||| An object outside every knot, encoded through `from`, which picks the arm and its values; `fromInj` and `covers`
  ||| make `from` and the arms' constructors inverse, so no value collapses onto another's text.
  public export
  record Obj (a : Type) where
    constructor MkObj
    {0 arms : List (List Type)}
    shape : Shape Outer a arms
    from : a -> Choice arms
    0 fromInj : (c : Choice arms) -> from (injectOf shape c) = c
    0 covers : (x : a) -> injectOf shape (from x) = x
    0 ascending : shapeAscends shape = True

  ||| The value a choice of arm and values builds.
  public export
  injectOf : Shape v a tss -> Choice tss -> a
  injectOf (Record _ inj) (Here hs) = inj hs
  injectOf (Sum as) c = injectArms as c

  public export
  injectArms : Arms v a tss -> Choice tss -> a
  injectArms (ALast a) (Here hs) = a.inject hs
  injectArms (ACons a _) (Here hs) = a.inject hs
  injectArms (ACons _ rest) (There c) = injectArms rest c

  ||| Every member name strictly ascending, the `kind` member at its place among them, and arm tags distinct.
  public export
  shapeAscends : Shape v a tss -> Bool
  shapeAscends (Record fs _) = ascendingNames (fieldNames fs)
  shapeAscends (Sum as) = andB (armsAscend as) (distinctTexts (armTags as))

  public export
  armsAscend : Arms v a tss -> Bool
  armsAscend (ALast a) = ascendingNames (fieldNames a.fields)
  armsAscend (ACons a rest) = andB (ascendingNames (fieldNames a.fields)) (armsAscend rest)

  public export
  armTags : Arms v a tss -> List String
  armTags (ALast a) = [a.tag.text]
  armTags (ACons a rest) = a.tag.text :: armTags rest

  ||| The member names of an object, `kind` included.
  public export
  fieldNames : Fields v h ts -> List String
  fieldNames FNil = []
  fieldNames (FMember k _ fs) = k.text :: fieldNames fs
  fieldNames (FKind fs) = "kind" :: fieldNames fs
  fieldNames FValues = ["heading", "kind", "tuples"]


||| The member types of the arm at a position.
public export
ArmAt : (tss : List (List Type)) -> Fin (length tss) -> List Type
ArmAt (ts :: _) FZ = ts
ArmAt (_ :: tss) (FS i) = ArmAt tss i

||| A choice of the arm at a position, by its index.
public export
pick : {tss : List (List Type)} -> (i : Fin (length tss)) -> All (ArmAt tss i) -> Choice tss
pick {tss = _ :: _} FZ hs = Here hs
pick {tss = _ :: _} (FS i) hs = There (pick i hs)

------------------------------------------------------------------------------------------------------------------------
-- Writing a node from its members' encodings
------------------------------------------------------------------------------------------------------------------------

||| How many members an object's fields write beside its `kind`: one a member, two a constant relation's (its heading
||| and its tuples, one value of the spec).
public export
width : Fields v h ts -> Nat
width FNil = 0
width (FMember _ _ fs) = S (width fs)
width (FKind fs) = width fs
width FValues = 2

||| An object's members from their values' encodings, in field order, the arm's `kind` at its place.
public export
membersOf : (fs : Fields v h ts) -> String -> Vect (width fs) Json -> List (String, Json)
membersOf FNil _ [] = []
membersOf (FMember n _ fs) tag (j :: js) = (n.text, j) :: membersOf fs tag js
membersOf (FKind fs) tag js = ("kind", JString tag) :: membersOf fs tag js
membersOf FValues tag [h, t] = [("heading", h), ("kind", JString tag), ("tuples", t)]

||| A sum's node: the arm's members from their values' encodings.
public export
armNode : (a : ArmSpec v x ts) -> Vect (width a.fields) Json -> Json
armNode a js = JObject (membersOf a.fields a.tag.text js)

||| A record's node from its members' values' encodings.
public export
recordNode : (fs : Fields v NoKind ts) -> Vect (width fs) Json -> Json
recordNode fs js = JObject (membersOf fs "" js)

||| A member, written in a spec.
public export
member : (s : String) -> {auto 0 ok : isWireName s = True} -> Spec v t -> Fields v h ts -> Fields v h (t :: ts)
member s sp fs = FMember (wire s) sp fs

||| An arm, written in a spec.
public export
arm : (s : String) -> {auto 0 ok : isWireName s = True} -> Fields v WithKind ts -> (All ts -> a) -> ArmSpec v a ts
arm s fs inj = MkArm (wire s) fs inj

||| A record outside every knot: its members, its constructor and its decomposition, inverse to each other.
public export
recordObj : {0 a : Type} -> {0 ts : List Type} -> (fs : Fields Outer NoKind ts) -> (build : All ts -> a) -> (from : a -> All ts)
         -> (0 fromInj : (hs : All ts) -> from (build hs) = hs) -> (0 covers : (x : a) -> build (from x) = x)
         -> (0 ascending : ascendingNames (fieldNames fs) = True) -> Obj a
recordObj fs build from fi cv asc = MkObj (Record fs build) (\x => Here (from x)) law cv asc
  where
    0 law : (c : Choice [ts]) -> Here (from (injectOf (Record fs build) c)) = c
    law (Here hs) = cong Here (fi hs)

||| A sum outside every knot: its arms and its decomposition, inverse to the arms' constructors.
public export
sumObj : {0 a : Type} -> {0 tss : List (List Type)} -> (as : Arms Outer a tss) -> (from : a -> Choice tss)
      -> (0 fromInj : (c : Choice tss) -> from (injectArms as c) = c) -> (0 covers : (x : a) -> injectArms as (from x) = x)
      -> (0 ascending : shapeAscends (Sum as) = True) -> Obj a
sumObj as from fi cv asc = MkObj (Sum as) from fi cv asc

------------------------------------------------------------------------------------------------------------------------
-- A set's order
------------------------------------------------------------------------------------------------------------------------

||| Where a set stands: at its first element, or after this element (sets are ordered by their elements' canonical
||| texts, compared without printing them: Grizzle.Json.compareCanonical).
public export
data After = AtFirst | AfterNode Json

||| Whether elements follow on from `prev` each strictly after the one before it: the reader's check of a set, and
||| the writer's test that a set is already in its one order.
public export
ascendingFrom : After -> List Json -> Bool
ascendingFrom _ [] = True
ascendingFrom AtFirst (j :: js) = ascendingFrom (AfterNode j) js
ascendingFrom (AfterNode p) (j :: js) = case compareCanonical p j of
  LT => ascendingFrom (AfterNode j) js
  _ => False
