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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Whether a text is a member name or an arm tag of the format: ASCII letters and digits, non-empty, and not `kind`,
||| the member that holds a sum's tag.
public export
isWireName : String -> Bool
isWireName s = andB (isWireChars (unpack s)) (andB (s /= "") (s /= "kind"))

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| The name of an object's member: a member of the format's, or the `kind` that holds a sum's tag.
public export
data MemberKey = Named WireName | KindKey

||| A member name's characters.
public export
keyChars : MemberKey -> List Char
keyChars (Named n) = unpack n.text
keyChars KindKey = unpack "kind"

||| Code point order, the order of UTF-8 bytes (Grizzle.Json.compareNames, restated so the spec's literals reduce).
public export
compareKeys : MemberKey -> MemberKey -> Ordering
compareKeys a b = go (keyChars a) (keyChars b)
  where
    go : List Char -> List Char -> Ordering
    go [] [] = EQ
    go [] (_ :: _) = LT
    go (_ :: _) [] = GT
    go (x :: xs) (y :: ys) = case compare (ord x) (ord y) of
      EQ => go xs ys
      o => o

public export
ascendingNames : List MemberKey -> Bool
ascendingNames [] = True
ascendingNames [_] = True
ascendingNames (a :: b :: rest) = andB (compareKeys a b == LT) (ascendingNames (b :: rest))

=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
------------------------------------------------------------------------------------------------------------------------
-- The TypeScript statement (packages/schema/src/desc.ts and shape.ts, written from the spec)
------------------------------------------------------------------------------------------------------------------------

||| Whether a text is a TypeScript name the statement declares: ASCII letters and digits, non-empty.
public export
isDescTsIdent : String -> Bool
isDescTsIdent s = andB (isWireChars (unpack s)) (s /= "")

||| A name the TypeScript statement declares (a type's, or a vocabulary's array).
public export
record DescTsName where
  constructor MkDescTsName
  text : String
  0 valid : isDescTsIdent text = True

||| A TypeScript name written as a literal: its check reduces at compile time.
public export
descTsName : (s : String) -> {auto 0 ok : isDescTsIdent s = True} -> DescTsName
descTsName s = MkDescTsName s ok

||| Normative prose of the TypeScript statement: its lines, as the statement writes them (none for a node its name and
||| members state whole).
public export
record DescTsDoc where
  constructor MkDescTsDoc
  lines : List String

||| How a node is declared in the TypeScript statement: its exported type's name and its prose.
public export
record DescTsDecl where
  constructor MkDescTsDecl
  name : DescTsName
  doc : DescTsDoc

||| A declaration written in a spec: its name and its prose's lines.
public export
descTs : (s : String) -> {auto 0 ok : isDescTsIdent s = True} -> List String -> DescTsDecl
descTs s ls = MkDescTsDecl (descTsName s) (MkDescTsDoc ls)

||| Arms the TypeScript statement declares together: a tag group, arms of one set of members whose tags are a
||| vocabulary of their own (its type and its array's name), written as one arm whose `kind` is that type; or a union
||| group, arms written as an exported union of their own, which the sum's union names.
public export
data ArmGroup : Type where
  TagGroup : DescTsDecl -> (plural : DescTsName) -> ArmGroup
  UnionGroup : DescTsDecl -> ArmGroup

||| How an arm is written in the TypeScript statement: as itself, with its prose, or in a group.
public export
data ArmTs : Type where
  OwnArm : DescTsDoc -> ArmTs
  InGroup : ArmGroup -> ArmTs

------------------------------------------------------------------------------------------------------------------------
-- Closed vocabularies
------------------------------------------------------------------------------------------------------------------------

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| Whether no tag of a list is `t`, decided on their texts.
public export
notIn : WireName -> List WireName -> Bool
notIn _ [] = True
notIn t (u :: us) = andB (u.text /= t.text) (notIn t us)

||| Whether no two tags of a list are equal, decided on their texts (literals reduce, so a sum's check is computed when
||| it is compiled).
public export
distinctTags : List WireName -> Bool
distinctTags [] = True
distinctTags (t :: ts) = andB (notIn t ts) (distinctTags ts)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Whether no text of a list equals `t`, decided on the texts.
public export
notIn : String -> List String -> Bool
notIn _ [] = True
notIn t (u :: us) = andB (u /= t) (notIn t us)

||| Whether no two texts of a list are equal, decided on the texts (literals reduce, so a vocabulary's check is
||| computed when it is compiled).
public export
distinctTexts : List String -> Bool
distinctTexts [] = True
distinctTexts (t :: ts) = andB (notIn t ts) (distinctTexts ts)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The word of a vocabulary whose text is `s`: the first value whose text equals it.
public export
findWord : (a -> String) -> List a -> String -> Lookup a
findWord _ [] _ = Missing
findWord text (c :: cs) s = if text c == s then Found c else findWord text cs s

||| A closed vocabulary written as words: its TypeScript declaration (its type, and `vocabPlural`, its exported array of
||| words), its values and each one's text. `roundTrip` (each value found again from its text, so the texts are
||| distinct and every value is listed) is proved per value, on the literals.
public export
record Words (a : Type) where
  constructor MkWords
  vocabTs : DescTsDecl
  vocabPlural : DescTsName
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
  ||| A split's separator: one Unicode scalar value but U+0000.
  LSeparator : Leaf Separator
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  ||| A text PostgreSQL holds: no U+0000.
  LPgText : Leaf PgText
  ||| Wording a person reads: not empty, no U+0000.
  LWording : Leaf Wording
  ||| A pattern's source: a text grizzle's regex grammar reads under either flag.
  LPatternSource : Leaf PatternSource
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A set of names: an array of names ascending by their keys (each as a JSON string literal), each once.
  LNameSet : Leaf NameSet

------------------------------------------------------------------------------------------------------------------------
-- Nodes
------------------------------------------------------------------------------------------------------------------------

||| A constant relation's heading, held in its one order (ascending by its names' keys), and its tuples, each as long as
||| the heading.
public export
record ValuesBody where
  constructor MkValuesBody
  heading : NonEmpty AttributeDesc
  0 ordered : keysAscend (attributeKeys (neToList heading)) = True
  tuples : List (Vect (neLength heading) ValueDesc)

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
    ||| A member: its name, its prose in the TypeScript statement, and its spec.
    FMember : WireName -> DescTsDoc -> Spec v t -> Fields v h ts -> Fields v h (t :: ts)
    FKind : Fields v NoKind ts -> Fields v WithKind ts
    ||| A constant relation's members: `heading` (a set of attributes), its `kind`, and `tuples` (a set of sequences of
    ||| values, each as long as the heading, its values in the heading's order), read as one value: the heading and
    ||| tuples typed by its length.
    FValues : Fields Inner WithKind [ValuesBody]

  ||| One arm of a sum: its tag, its members, the constructor it builds, and how the TypeScript statement writes it.
  public export
  record ArmSpec (v : Stratum) (a : Type) (ts : List Type) where
    constructor MkArm
    tag : WireName
    fields : Fields v WithKind ts
    inject : All ts -> a
    armTs : ArmTs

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
  ||| make `from` and the arms' constructors inverse, so no value collapses onto another's text. `objTs` is its
  ||| declaration in the TypeScript statement.
  public export
  record Obj (a : Type) where
    constructor MkObj
    {0 arms : List (List Type)}
    objTs : DescTsDecl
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  shapeAscends (Sum as) = andB (armsAscend as) (distinctTags (armTags as))
=======
  shapeAscends (Sum as) = andB (armsAscend as) (distinctTexts (armTags as))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  shapeAscends (Sum as) = andB (armsAscend as) (distinctTexts (armTags as))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

  public export
  armsAscend : Arms v a tss -> Bool
  armsAscend (ALast a) = ascendingNames (fieldNames a.fields)
  armsAscend (ACons a rest) = andB (ascendingNames (fieldNames a.fields)) (armsAscend rest)

  public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  armTags : Arms v a tss -> List WireName
  armTags (ALast a) = [a.tag]
  armTags (ACons a rest) = a.tag :: armTags rest

  ||| The member names of an object, `kind` included.
  public export
  fieldNames : Fields v h ts -> List MemberKey
  fieldNames FNil = []
  fieldNames (FMember k _ _ fs) = Named k :: fieldNames fs
  fieldNames (FKind fs) = KindKey :: fieldNames fs
  fieldNames FValues = [Named (wire "heading"), KindKey, Named (wire "tuples")]
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  armTags : Arms v a tss -> List String
  armTags (ALast a) = [a.tag.text]
  armTags (ACons a rest) = a.tag.text :: armTags rest

  ||| The member names of an object, `kind` included.
  public export
  fieldNames : Fields v h ts -> List String
  fieldNames FNil = []
  fieldNames (FMember k _ _ fs) = k.text :: fieldNames fs
  fieldNames (FKind fs) = "kind" :: fieldNames fs
  fieldNames FValues = ["heading", "kind", "tuples"]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162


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
width (FMember _ _ _ fs) = S (width fs)
width (FKind fs) = width fs
width FValues = 2

||| An object's members from their values' encodings, in field order, the arm's `kind` at its place.
public export
membersOf : (fs : Fields v h ts) -> String -> Vect (width fs) Json -> List (String, Json)
membersOf FNil _ [] = []
membersOf (FMember n _ _ fs) tag (j :: js) = (n.text, j) :: membersOf fs tag js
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
member s sp fs = FMember (wire s) (MkDescTsDoc []) sp fs

||| A member with its prose in the TypeScript statement, written in a spec.
public export
memberDoc : (s : String) -> {auto 0 ok : isWireName s = True} -> List String -> Spec v t -> Fields v h ts -> Fields v h (t :: ts)
memberDoc s doc sp fs = FMember (wire s) (MkDescTsDoc doc) sp fs

||| An arm, written in a spec.
public export
arm : (s : String) -> {auto 0 ok : isWireName s = True} -> Fields v WithKind ts -> (All ts -> a) -> ArmSpec v a ts
arm s fs inj = MkArm (wire s) fs inj (OwnArm (MkDescTsDoc []))

||| An arm with its prose in the TypeScript statement, written in a spec.
public export
armDoc : (s : String) -> {auto 0 ok : isWireName s = True} -> List String -> Fields v WithKind ts -> (All ts -> a) -> ArmSpec v a ts
armDoc s doc fs inj = MkArm (wire s) fs inj (OwnArm (MkDescTsDoc doc))

||| An arm the TypeScript statement writes in a group, written in a spec.
public export
armIn : ArmGroup -> (s : String) -> {auto 0 ok : isWireName s = True} -> Fields v WithKind ts -> (All ts -> a) -> ArmSpec v a ts
armIn g s fs inj = MkArm (wire s) fs inj (InGroup g)

||| A record outside every knot: its declaration, its members, its constructor and its decomposition, inverse to each
||| other.
public export
recordObj : {0 a : Type} -> {0 ts : List Type} -> DescTsDecl -> (fs : Fields Outer NoKind ts) -> (build : All ts -> a) -> (from : a -> All ts)
         -> (0 fromInj : (hs : All ts) -> from (build hs) = hs) -> (0 covers : (x : a) -> build (from x) = x)
         -> (0 ascending : ascendingNames (fieldNames fs) = True) -> Obj a
recordObj d fs build from fi cv asc = MkObj d (Record fs build) (\x => Here (from x)) law cv asc
  where
    0 law : (c : Choice [ts]) -> Here (from (injectOf (Record fs build) c)) = c
    law (Here hs) = cong Here (fi hs)

||| A sum outside every knot: its declaration, its arms and its decomposition, inverse to the arms' constructors.
public export
sumObj : {0 a : Type} -> {0 tss : List (List Type)} -> DescTsDecl -> (as : Arms Outer a tss) -> (from : a -> Choice tss)
      -> (0 fromInj : (c : Choice tss) -> from (injectArms as c) = c) -> (0 covers : (x : a) -> injectArms as (from x) = x)
      -> (0 ascending : shapeAscends (Sum as) = True) -> Obj a
sumObj d as from fi cv asc = MkObj d (Sum as) from fi cv asc
