||| The core types below the roster: names, structural codes, numeric and vector typmods, search configurations, orders
||| and range bases, the write modes of relations, the operations a policy names, a program's capability, declaration
||| kinds and where a declaration was written. Grizzle.Roster is typed over it, and Grizzle.Types (scalar types, attributes
||| and headings, each indexed by a roster) over both.
module Grizzle.Types.Base

import Data.List
import Decidable.Decidable
import Decidable.Equality
import Grizzle.Base.Prelude
import public Grizzle.UserName

%default total

------------------------------------------------------------------------------
-- Names
------------------------------------------------------------------------------

||| A schema layer's name, as the schema description spells it.
public export
record SchemaName where
  constructor MkSchemaName
  schemaText : String

||| A declaration's name qualified by the schema layer that declares it.
public export
record QualName where
  constructor MkQualName
  schema : SchemaName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  name : UserName
=======
  name : String
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  name : String
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162


------------------------------------------------------------------------------
-- Structural codes: one decided equality and one order for every core type
------------------------------------------------------------------------------

||| A value's structure as nested tagged nodes over primitive leaves. A core type's `toCode` is injective (proved by
||| its left inverse `fromCode`), so its `DecEq` is the code's, with a proof, and its `Ord` is the code's order: no
||| equality or order is written by hand over a type's constructors, so none ends in a wildcard that a new
||| constructor would fall into, and none compares spellings.
public export
data Code : Type where
  CNode : Nat -> List Code -> Code
  CBits32 : Bits32 -> Code
  CInt32 : Int32 -> Code
  CText : String -> Code

||| A proof of an equation, held at quantity 0 and given back at quantity 1 (an equation has one constructor, so
||| matching it costs nothing at run time).
public export
resurrect : (0 _ : a = b) -> a = b
resurrect Refl = Refl

||| Any two proofs that a Bool is True are one.
public export
0 trueProofsAgree : (p, q : b = True) -> p = q
trueProofsAgree Refl Refl = Refl

mutual
  decCode : (a, b : Code) -> Dec (a = b)
  decCode (CNode n xs) (CNode m ys) = case decEq n m of
    Yes Refl => case decCodes xs ys of
      Yes Refl => Yes Refl
      No c => No (\Refl => c Refl)
    No c => No (\Refl => c Refl)
  decCode (CBits32 a) (CBits32 b) = case decEq a b of
    Yes Refl => Yes Refl
    No c => No (\Refl => c Refl)
  decCode (CInt32 a) (CInt32 b) = case decEq a b of
    Yes Refl => Yes Refl
    No c => No (\Refl => c Refl)
  decCode (CText a) (CText b) = case decEq a b of
    Yes Refl => Yes Refl
    No c => No (\Refl => c Refl)
  decCode (CNode _ _) (CBits32 _) = No (\Refl impossible)
  decCode (CNode _ _) (CInt32 _) = No (\Refl impossible)
  decCode (CNode _ _) (CText _) = No (\Refl impossible)
  decCode (CBits32 _) (CNode _ _) = No (\Refl impossible)
  decCode (CBits32 _) (CInt32 _) = No (\Refl impossible)
  decCode (CBits32 _) (CText _) = No (\Refl impossible)
  decCode (CInt32 _) (CNode _ _) = No (\Refl impossible)
  decCode (CInt32 _) (CBits32 _) = No (\Refl impossible)
  decCode (CInt32 _) (CText _) = No (\Refl impossible)
  decCode (CText _) (CNode _ _) = No (\Refl impossible)
  decCode (CText _) (CBits32 _) = No (\Refl impossible)
  decCode (CText _) (CInt32 _) = No (\Refl impossible)

  decCodes : (xs, ys : List Code) -> Dec (xs = ys)
  decCodes [] [] = Yes Refl
  decCodes [] (_ :: _) = No (\Refl impossible)
  decCodes (_ :: _) [] = No (\Refl impossible)
  decCodes (x :: xs) (y :: ys) = case decCode x y of
    No c => No (\Refl => c Refl)
    Yes Refl => case decCodes xs ys of
      Yes Refl => Yes Refl
      No c => No (\Refl => c Refl)

public export
DecEq Code where
  decEq = decCode

mutual
  compareCode : Code -> Code -> Ordering
  compareCode (CNode n xs) (CNode m ys) = case compare n m of
    EQ => compareCodes xs ys
    o => o
  compareCode (CBits32 a) (CBits32 b) = compare a b
  compareCode (CInt32 a) (CInt32 b) = compare a b
  compareCode (CText a) (CText b) = compare a b
  compareCode (CNode _ _) (CBits32 _) = LT
  compareCode (CNode _ _) (CInt32 _) = LT
  compareCode (CNode _ _) (CText _) = LT
  compareCode (CBits32 _) (CNode _ _) = GT
  compareCode (CBits32 _) (CInt32 _) = LT
  compareCode (CBits32 _) (CText _) = LT
  compareCode (CInt32 _) (CNode _ _) = GT
  compareCode (CInt32 _) (CBits32 _) = GT
  compareCode (CInt32 _) (CText _) = LT
  compareCode (CText _) (CNode _ _) = GT
  compareCode (CText _) (CBits32 _) = GT
  compareCode (CText _) (CInt32 _) = GT

  compareCodes : List Code -> List Code -> Ordering
  compareCodes [] [] = EQ
  compareCodes [] (_ :: _) = LT
  compareCodes (_ :: _) [] = GT
  compareCodes (x :: xs) (y :: ys) = case compareCode x y of
    EQ => compareCodes xs ys
    o => o

public export
Eq Code where
  a == b = isYes (decCode a b)

public export
Ord Code where
  compare = compareCode

||| A type with an injective structural code: its code, the code's left inverse, and the proof that it is one.
public export
interface Coded a where
  toCode : a -> Code
  0 fromCode : Code -> Lookup a
  0 codeLeftInverse : (x : a) -> fromCode (toCode x) = Found x
||| A decoded part's value under a constructor (reducing, so a left-inverse proof computes through it).
public export
underFound : (a -> b) -> Lookup a -> Lookup b
underFound f (Found x) = Found (f x)
underFound _ Missing = Missing


||| One found value is one value.
export
foundInjective : Found x = Found y -> x = y
foundInjective Refl = Refl

||| Two values of one code are one value.
export
0 codeInjective : Coded a => {x, y : a} -> toCode x = toCode y -> x = y
codeInjective p = foundInjective (trans (sym (codeLeftInverse x)) (trans (cong fromCode p) (codeLeftInverse y)))

||| A coded type's equality, decided by its code.
export
decCoded : Coded a => (x, y : a) -> Dec (x = y)
decCoded x y = case decCode (toCode x) (toCode y) of
  Yes p => Yes (resurrect (codeInjective p))
  No c => No (\p => c (cong toCode p))

------------------------------------------------------------------------------
-- Names (continued)
------------------------------------------------------------------------------

export
Coded SchemaName where
  toCode (MkSchemaName s) = CText s
  fromCode (CText s) = Found (MkSchemaName s)
  fromCode _ = Missing
  codeLeftInverse (MkSchemaName _) = Refl

export
Coded QualName where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  toCode (MkQualName (MkSchemaName s) n) = CNode 0 [CText s, CText n.userNameText]
  fromCode (CNode 0 [CText s, CText n]) = underFound (MkQualName (MkSchemaName s)) (textUserName n)
  fromCode _ = Missing
  codeLeftInverse (MkQualName (MkSchemaName _) n) = rewrite textUserNameOk n in Refl
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  toCode (MkQualName (MkSchemaName s) n) = CNode 0 [CText s, CText n]
  fromCode (CNode 0 [CText s, CText n]) = Found (MkQualName (MkSchemaName s) n)
  fromCode _ = Missing
  codeLeftInverse (MkQualName (MkSchemaName _) _) = Refl
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
DecEq SchemaName where
  decEq = decCoded

export
Eq SchemaName where
  a == b = isYes (decCoded a b)

||| Schema layers in their names' code point order.
export
Ord SchemaName where
  compare a b = compare (toCode a) (toCode b)

export
DecEq QualName where
  decEq = decCoded

export
Eq QualName where
  a == b = isYes (decCoded a b)

||| Qualified names by schema layer, then by name, each in code point order.
export
Ord QualName where
  compare a b = compare (toCode a) (toCode b)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| What a rule reads or builds, as a message names it: a declaration by its qualified name, or a part the rule's layer
||| names that is no declaration (a let, a nest, a rows parameter, an arm, a read-back, a function call, a builtin, a
||| sum's arm, the rule's own `self`, `parent`, `values`, `binding`, `grouped` or `input` rows), written
||| `layer.name` from the name's text as the program states it (a let's or an arm's name follows no naming rule).
public export
data RuleSubject : Type where
  OfDecl : QualName -> RuleSubject
  OfLocal : SchemaName -> String -> RuleSubject

export
Eq RuleSubject where
  OfDecl a == OfDecl b = a == b
  OfLocal a s == OfLocal b t = a == b && s == t
  _ == _ = False

=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The principal a verified token names (its `sub` claim): the subject of a policy's claims.
public export
record PrincipalId where
  constructor MkPrincipalId
  principalText : String

export
Eq PrincipalId where
  MkPrincipalId a == MkPrincipalId b = a == b

export
Ord PrincipalId where
  compare (MkPrincipalId a) (MkPrincipalId b) = compare a b

------------------------------------------------------------------------------
-- Scalar types
------------------------------------------------------------------------------

||| What a clock reading counts since the Unix epoch, whole milliseconds or microseconds: a commit's clock entry's, an epoch
||| reading's (Scalar.Registry's Epoch).
public export
data Resolution = ResolutionMillis | ResolutionMicros

||| PostgreSQL's numeric typmod bounds (numeric_typmod_in): a precision of 1 to 1000 digits, a scale of -1000 to 1000.
public export
validTypmod : Bits32 -> Int32 -> Bool
validTypmod p s = 1 <= p && p <= 1000 && -1000 <= s && s <= 1000

||| pgvector's bound on a vector's dimensions: 1 to 16000.
public export
validDims : Bits32 -> Bool
validDims d = 1 <= d && d <= 16000

||| A `numeric`'s typmod: none (every numeric value), or a precision and scale within PostgreSQL's bounds (proved, erased).
public export
data NumericPrecision : Type where
  NumericAny : NumericPrecision
  ||| Integers of any size: no typmod, scale 0 (a fraction is refused, never rounded).
  NumericIntegral : NumericPrecision
  NumericFixed : (precision : Bits32) -> (scale : Int32) -> (0 ok : validTypmod precision scale = True) -> NumericPrecision

-- A fixed typmod where its bounds hold, by the decided bounds and their proof.
fixedWith : (p : Bits32) -> (s : Int32) -> (b : Bool) -> (0 _ : validTypmod p s = b) -> Lookup NumericPrecision
fixedWith p s True ok = Found (NumericFixed p s ok)
fixedWith _ _ False _ = Missing

||| A fixed typmod, where PostgreSQL's bounds hold.
export
numericFixed : Bits32 -> Int32 -> Lookup NumericPrecision
numericFixed p s = fixedWith p s (validTypmod p s) Refl

-- A decided fixed typmod is the one its proof makes (any two proofs agree; a False decision contradicts it).
0 fixedWithHolds : (b : Bool) -> (eq : validTypmod p s = b) -> (ok : validTypmod p s = True) -> fixedWith p s b eq = Found (NumericFixed p s ok)
fixedWithHolds True eq ok = rewrite trueProofsAgree eq ok in Refl
fixedWithHolds False eq ok = absurd (trans (sym eq) ok)

||| A fixed typmod whose bounds hold is the one numericFixed mints.
export
0 numericFixedFound : (p : Bits32) -> (s : Int32) -> (ok : validTypmod p s = True) -> numericFixed p s = Found (NumericFixed p s ok)
numericFixedFound p s ok = fixedWithHolds (validTypmod p s) Refl ok

||| How a caller pattern matches: case-insensitively or not, and whether `.` and a negated bracket match a line break.
||| A pattern reads code points always (PostgreSQL's ARE in a UTF-8 database), so no mode states it.
public export
record MatchMode where
  constructor MkMatchMode
  caseless : Bool
  dotAll : Bool

||| The text search configurations a search document is built with.
public export
data SearchConfig : Type where
  SearchSimple : SearchConfig
  SearchEnglish : SearchConfig

||| Whether an enumerated type's handles are a sequence (declared comparison order) or a set.
public export
data OrderState : Type where
  Ordered : OrderState
  Unordered : OrderState

||| A type PostgreSQL 19 ranges natively: int4range, int8range, numrange, daterange, tstzrange.
public export
data RangeBase = RangeInt4 | RangeInt8 | RangeNumeric | RangeDate | RangeTimestamp

export
Coded RangeBase where
  toCode RangeInt4 = CNode 0 []
  toCode RangeInt8 = CNode 1 []
  toCode RangeNumeric = CNode 2 []
  toCode RangeDate = CNode 3 []
  toCode RangeTimestamp = CNode 4 []
  fromCode (CNode 0 []) = Found RangeInt4
  fromCode (CNode 1 []) = Found RangeInt8
  fromCode (CNode 2 []) = Found RangeNumeric
  fromCode (CNode 3 []) = Found RangeDate
  fromCode (CNode 4 []) = Found RangeTimestamp
  fromCode _ = Missing
  codeLeftInverse RangeInt4 = Refl
  codeLeftInverse RangeInt8 = Refl
  codeLeftInverse RangeNumeric = Refl
  codeLeftInverse RangeDate = Refl
  codeLeftInverse RangeTimestamp = Refl

export
DecEq RangeBase where
  decEq = decCoded

export
Eq RangeBase where
  a == b = isYes (decCoded a b)

export
Coded NumericPrecision where
  toCode NumericAny = CNode 0 []
  toCode NumericIntegral = CNode 1 []
  toCode (NumericFixed p s _) = CNode 2 [CBits32 p, CInt32 s]
  fromCode (CNode 0 []) = Found NumericAny
  fromCode (CNode 1 []) = Found NumericIntegral
  fromCode (CNode 2 [CBits32 p, CInt32 s]) = numericFixed p s
  fromCode _ = Missing
  codeLeftInverse NumericAny = Refl
  codeLeftInverse NumericIntegral = Refl
  codeLeftInverse (NumericFixed p s ok) = fixedWithHolds (validTypmod p s) Refl ok

export
Coded SearchConfig where
  toCode SearchSimple = CNode 0 []
  toCode SearchEnglish = CNode 1 []
  fromCode (CNode 0 []) = Found SearchSimple
  fromCode (CNode 1 []) = Found SearchEnglish
  fromCode _ = Missing
  codeLeftInverse SearchSimple = Refl
  codeLeftInverse SearchEnglish = Refl

boolCode : Bool -> Code
boolCode False = CNode 0 []
boolCode True = CNode 1 []

export
Coded MatchMode where
  toCode (MkMatchMode c d) = CNode 0 [boolCode c, boolCode d]
  fromCode (CNode 0 [CNode 0 [], CNode 0 []]) = Found (MkMatchMode False False)
  fromCode (CNode 0 [CNode 0 [], CNode 1 []]) = Found (MkMatchMode False True)
  fromCode (CNode 0 [CNode 1 [], CNode 0 []]) = Found (MkMatchMode True False)
  fromCode (CNode 0 [CNode 1 [], CNode 1 []]) = Found (MkMatchMode True True)
  fromCode _ = Missing
  codeLeftInverse (MkMatchMode False False) = Refl
  codeLeftInverse (MkMatchMode False True) = Refl
  codeLeftInverse (MkMatchMode True False) = Refl
  codeLeftInverse (MkMatchMode True True) = Refl

export
Eq MatchMode where
  a == b = isYes (decCoded a b)

export
Coded OrderState where
  toCode Ordered = CNode 0 []
  toCode Unordered = CNode 1 []
  fromCode (CNode 0 []) = Found Ordered
  fromCode (CNode 1 []) = Found Unordered
  fromCode _ = Missing
  codeLeftInverse Ordered = Refl
  codeLeftInverse Unordered = Refl

export
DecEq NumericPrecision where
  decEq = decCoded

export
Eq NumericPrecision where
  a == b = isYes (decCoded a b)

export
Ord NumericPrecision where
  compare a b = compare (toCode a) (toCode b)

export
DecEq SearchConfig where
  decEq = decCoded

export
Eq SearchConfig where
  a == b = isYes (decCoded a b)

export
Ord SearchConfig where
  compare a b = compare (toCode a) (toCode b)

export
DecEq OrderState where
  decEq = decCoded

export
Eq OrderState where
  a == b = isYes (decCoded a b)

export
Ord OrderState where
  compare a b = compare (toCode a) (toCode b)

||| A name spelt so that no two names share a spelling, whatever bytes they hold: its length in code points, a colon,
||| then the name.
public export
lengthPrefixed : String -> String
lengthPrefixed n = show (length n) ++ ":" ++ n

||| The one canonical text of a qualified name: injective, whatever bytes its parts hold.
public export
qualNameKey : QualName -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
qualNameKey (MkQualName (MkSchemaName s) n) = lengthPrefixed s ++ lengthPrefixed n.userNameText
=======
qualNameKey (MkQualName (MkSchemaName s) n) = lengthPrefixed s ++ lengthPrefixed n
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
qualNameKey (MkQualName (MkSchemaName s) n) = lengthPrefixed s ++ lengthPrefixed n
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A logical attribute's name: an author's (`Authored`), or the place of an atom's attribute in a correlated rule's
||| binding row (`Positional i j`: atom i's attribute at position j of its heading). Closed, its equality and order
||| structural: a Positional name is never an Authored one, whatever its spelling, so a binding row's column cannot
||| collide with an author's name in one heading (bug B23: a parameter named `a0_1` beside the binding row's
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| `a<i>_<j>` columns reached headingNamed's internal error). IdentName stays an author's name alone.
=======
||| `a<i>_<j>` columns reached headingNamed's internal error). UserName stays an author's name alone.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| `a<i>_<j>` columns reached headingNamed's internal error). UserName stays an author's name alone.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| When R1x's slice 5 (AttrIx) lands, a derived row's attributes are read by position and lose their names, and this
||| sum shrinks back to the author's name.
public export
data AttrName : Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  Authored : IdentName -> AttrName
=======
  Authored : UserName -> AttrName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  Authored : UserName -> AttrName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Positional : (atom : Nat) -> (position : Nat) -> AttrName


export
DecEq AttrName where
  decEq (Authored a) (Authored b) = case decEq a b of
    No c => No (\Refl => c Refl)
    Yes Refl => Yes Refl
  decEq (Positional i j) (Positional k l) = case decEq i k of
    No c => No (\Refl => c Refl)
    Yes Refl => case decEq j l of
      No c => No (\Refl => c Refl)
      Yes Refl => Yes Refl
  decEq (Authored _) (Positional _ _) = No (\Refl impossible)
  decEq (Positional _ _) (Authored _) = No (\Refl impossible)

public export
Eq AttrName where
  Authored a == Authored b = a == b
  Positional i j == Positional k l = i == k && j == l
  _ == _ = False

||| Authored names first, in code point order (the order of their UTF-8 bytes), then positions by atom, then position.
public export
Ord AttrName where
  compare (Authored a) (Authored b) = compare a b
  compare (Authored _) (Positional _ _) = LT
  compare (Positional _ _) (Authored _) = GT
  compare (Positional i j) (Positional k l) = case compare i k of
    EQ => compare j l
    o => o

||| An attribute name's one text, for the print boundary (a refusal, a key, a wire label): an author's name as itself,
||| a position as `_<i>_<j>`, which no author's name spells (each starts with a letter), so the spelling is injective.
||| Total: no length is checked, none can fail.
public export
attrNameText : AttrName -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
attrNameText (Authored u) = identNameText u
=======
attrNameText (Authored u) = userNameText u
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
attrNameText (Authored u) = userNameText u
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
attrNameText (Positional i j) = "_" ++ show i ++ "_" ++ show j

||| Whether an attribute name is an author's given name.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
isAuthored : IdentName -> AttrName -> Bool
=======
isAuthored : UserName -> AttrName -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
isAuthored : UserName -> AttrName -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
isAuthored u (Authored a) = a == u
isAuthored _ (Positional _ _) = False

||| The value an author's name keys in a list, read by an attribute's name (a place keys none).
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
authoredAssoc : AttrName -> List (IdentName, a) -> Lookup a
=======
authoredAssoc : AttrName -> List (UserName, a) -> Lookup a
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
authoredAssoc : AttrName -> List (UserName, a) -> Lookup a
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
authoredAssoc (Authored u) xs = lookupAssoc u xs
authoredAssoc (Positional _ _) _ = Missing


||| Two runs, each ordered by `before`, merged (`fuel`: their lengths' sum, each step taking one element; stable: on a
||| tie the left run's element first).
public export
mergeRuns : (before : a -> a -> Bool) -> (fuel : Nat) -> List a -> List a -> List a
mergeRuns _ Z as bs = as ++ bs
mergeRuns _ (S f) [] bs = bs
mergeRuns _ (S f) (x :: xs) [] = x :: xs
mergeRuns before (S f) (x :: xs) (y :: ys) =
  if before y x then y :: mergeRuns before f (x :: xs) ys else x :: mergeRuns before f xs (y :: ys)

||| Each two neighbouring runs merged.
public export
pairRuns : (before : a -> a -> Bool) -> List (List a) -> List (List a)
pairRuns before (x :: y :: rest) = mergeRuns before (length x + length y) x y :: pairRuns before rest
pairRuns _ rest = rest

||| The runs one after another.
public export
joinRuns : List (List a) -> List a
joinRuns [] = []
joinRuns (r :: rs) = r ++ joinRuns rs

||| The runs merged into one (`fuel`: the number of runs halves each round).
public export
mergeAllRuns : (before : a -> a -> Bool) -> (fuel : Nat) -> List (List a) -> List a
mergeAllRuns _ _ [] = []
mergeAllRuns _ _ [run] = run
mergeAllRuns _ Z runs = joinRuns runs
mergeAllRuns before (S f) runs = mergeAllRuns before f (pairRuns before runs)

||| Each element its own run.
public export
singleRuns : List a -> List (List a)
singleRuns [] = []
singleRuns (x :: xs) = [x] :: singleRuns xs

||| The one merge sort, stable, O(n log n): a list ordered by `before`.
public export
mergeSortBy : (before : a -> a -> Bool) -> List a -> List a
mergeSortBy before xs = mergeAllRuns before (length xs) (singleRuns xs)

||| Every element of a list holds `p`.
public export
data Each : (0 p : a -> Type) -> List a -> Type where
  EachNone : Each p []
  EachThen : {0 xs : List a} -> p x -> Each p xs -> Each p (x :: xs)

-- Every run of a list holds `p` throughout.
data EachRun : (0 p : a -> Type) -> List (List a) -> Type where
  NoRunsLeft : EachRun p []
  RunThen : {0 rs : List (List a)} -> Each p r -> EachRun p rs -> EachRun p (r :: rs)

0 appendEach : {0 a : Type} -> {0 p : a -> Type} -> {xs, ys : List a} -> Each p xs -> Each p ys -> Each p (xs ++ ys)
appendEach EachNone py = py
appendEach (EachThen q qs) py = EachThen q (appendEach qs py)

0 mergeEach : {0 a : Type} -> {0 p : a -> Type} -> (before : a -> a -> Bool) -> (f : Nat) -> (xs, ys : List a)
           -> Each p xs -> Each p ys
           -> Each p (mergeRuns before f xs ys)
mergeEach _ Z xs ys px py = appendEach px py
mergeEach _ (S f) [] ys _ py = py
mergeEach _ (S f) (x :: xs) [] px _ = px
mergeEach before (S f) (x :: xs) (y :: ys) (EachThen q qs) (EachThen r rs) with (before y x)
  _ | True = EachThen r (mergeEach before f (x :: xs) ys (EachThen q qs) rs)
  _ | False = EachThen q (mergeEach before f xs (y :: ys) qs (EachThen r rs))

0 pairEach : {0 a : Type} -> {0 p : a -> Type} -> (before : a -> a -> Bool) -> (runs : List (List a)) -> EachRun p runs
          -> EachRun p (pairRuns before runs)
pairEach _ [] NoRunsLeft = NoRunsLeft
pairEach _ [x] (RunThen q NoRunsLeft) = RunThen q NoRunsLeft
pairEach before (x :: y :: rest) (RunThen q (RunThen r rs)) =
  RunThen (mergeEach before (length x + length y) x y q r) (pairEach before rest rs)

0 joinEach : {0 a : Type} -> {0 p : a -> Type} -> {runs : List (List a)} -> EachRun p runs -> Each p (joinRuns runs)
joinEach NoRunsLeft = EachNone
joinEach (RunThen q qs) = appendEach q (joinEach qs)

0 mergeAllEach : {0 a : Type} -> {0 p : a -> Type} -> (before : a -> a -> Bool) -> (f : Nat) -> (runs : List (List a))
              -> EachRun p runs
              -> Each p (mergeAllRuns before f runs)
mergeAllEach _ _ [] NoRunsLeft = EachNone
mergeAllEach _ _ [run] (RunThen q NoRunsLeft) = q
mergeAllEach _ Z (x :: y :: rest) qs = joinEach qs
mergeAllEach before (S f) (x :: y :: rest) qs =
  mergeAllEach before f (pairRuns before (x :: y :: rest)) (pairEach before (x :: y :: rest) qs)

0 singleEach : {0 a : Type} -> {0 p : a -> Type} -> {xs : List a} -> Each p xs -> EachRun p (singleRuns xs)
singleEach EachNone = NoRunsLeft
singleEach (EachThen q qs) = RunThen (EachThen q EachNone) (singleEach qs)

||| Sorting keeps every element, so what each element of a list holds, each of it sorted holds.
export
0 sortedEach : {0 a : Type} -> {0 p : a -> Type} -> {before : a -> a -> Bool} -> {xs : List a} -> Each p xs
            -> Each p (mergeSortBy before xs)
sortedEach {xs} {before} qs = mergeAllEach before (length xs) (singleRuns xs) (singleEach qs)

||| Whether a list of names holds no name twice: sorted (the one merge sort), then each name compared with the next,
||| O(n log n).
public export
distinctNames : List String -> Bool
distinctNames names = adjacentDiffer (mergeSortBy (<) names)
  where
    adjacentDiffer : List String -> Bool
    adjacentDiffer (a :: b :: rest) = if a == b then False else adjacentDiffer (b :: rest)
    adjacentDiffer _ = True

------------------------------------------------------------------------------
-- Relations, cardinality, operations, capabilities
------------------------------------------------------------------------------

||| How a relation is written: a derived relation (by its rules), an insert-only base relation, or a mutable one.
public export
data WriteMode : Type where
  Derived : WriteMode
  InsertOnly : WriteMode
  Mutable : WriteMode

export
eqWriteMode : WriteMode -> WriteMode -> Bool
eqWriteMode Derived Derived = True
eqWriteMode InsertOnly InsertOnly = True
eqWriteMode Mutable Mutable = True
eqWriteMode _ _ = False

export
Eq WriteMode where
  (==) = eqWriteMode

||| Whether an update program may insert into a relation of the mode.
public export
insertable : WriteMode -> Bool
insertable Derived = False
insertable InsertOnly = True
insertable Mutable = True

||| Whether an update program may update or delete rows of a relation of the mode.
public export
updatable : WriteMode -> Bool
updatable Mutable = True
updatable _ = False

||| How many rows a nested relation or a query yields: exactly one, at least one, or any number. One and at least one
||| are proved where the read is compiled (an existence chain of inclusions, and keys for at most one), never checked
||| when it runs.
public export
data Cardinality : Type where
  One : Cardinality
  AtLeastOne : Cardinality
  Many : Cardinality

export
eqCardinality : Cardinality -> Cardinality -> Bool
eqCardinality One One = True
eqCardinality AtLeastOne AtLeastOne = True
eqCardinality Many Many = True
eqCardinality _ _ = False

export
Eq Cardinality where
  (==) = eqCardinality

||| How a recursive rule uses its own relation: not at all, or positively (never under an antijoin).
public export
data SelfUse : Type where
  NoSelf : SelfUse
  PositiveSelf : SelfUse

export
eqSelfUse : SelfUse -> SelfUse -> Bool
eqSelfUse NoSelf NoSelf = True
eqSelfUse PositiveSelf PositiveSelf = True
eqSelfUse _ _ = False

export
Eq SelfUse where
  (==) = eqSelfUse

||| The operations a policy authorizes on a relation.
public export
data Op : Type where
  Read : Op
  Insert : Op
  Update : Op
  Delete : Op

export
opIndex : Op -> Bits8
opIndex Read = 0
opIndex Insert = 1
opIndex Update = 2
opIndex Delete = 3

export
Eq Op where
  a == b = opIndex a == opIndex b

export
Ord Op where
  compare a b = compare (opIndex a) (opIndex b)

||| What a program does when called: one statement's rows, a page of them, an update program's call, or a bulk load.
public export
data Cap : Type where
  CapRead : Cap
  CapPage : Cap
  CapWrite : Cap
  CapLoad : Cap

export
capIndex : Cap -> Bits8
capIndex CapRead = 0
capIndex CapPage = 1
capIndex CapWrite = 2
capIndex CapLoad = 3

export
Eq Cap where
  a == b = capIndex a == capIndex b

export
Ord Cap where
  compare a b = compare (capIndex a) (capIndex b)

||| Whether a program of the capability writes.
public export
capWrites : Cap -> Bool
capWrites CapWrite = True
capWrites CapLoad = True
capWrites _ = False

------------------------------------------------------------------------------
-- Declarations and where they were written
------------------------------------------------------------------------------

||| The kinds of declaration a schema description holds.
public export
data DeclKind : Type where
  DeclSchema : DeclKind
  DeclRefinement : DeclKind
  DeclEnumeration : DeclKind
  DeclSum : DeclKind
  DeclRelation : DeclKind
  DeclConstraint : DeclKind
  DeclLockGroup : DeclKind
  DeclFunction : DeclKind
  DeclClaims : DeclKind
  DeclPolicy : DeclKind
  DeclQuery : DeclKind
  DeclUpdateProgram : DeclKind
  DeclPrincipal : DeclKind
  DeclLoginRole : DeclKind
  DeclEndpoint : DeclKind
  DeclFlow : DeclKind
  DeclPsqlLogin : DeclKind
  DeclWatch : DeclKind
  DeclPublication : DeclKind
  ||| A snapshot: named reads at one snapshot of the database.
  DeclSnapshot : DeclKind

public export
declKindIndex : DeclKind -> Bits8
declKindIndex DeclSchema = 0
declKindIndex DeclRefinement = 1
declKindIndex DeclEnumeration = 2
declKindIndex DeclSum = 3
declKindIndex DeclRelation = 4
declKindIndex DeclConstraint = 5
declKindIndex DeclLockGroup = 6
declKindIndex DeclFunction = 7
declKindIndex DeclClaims = 8
declKindIndex DeclPolicy = 9
declKindIndex DeclQuery = 10
declKindIndex DeclUpdateProgram = 11
declKindIndex DeclPrincipal = 12
declKindIndex DeclLoginRole = 13
declKindIndex DeclEndpoint = 14
declKindIndex DeclFlow = 15
declKindIndex DeclPsqlLogin = 16
declKindIndex DeclWatch = 17
declKindIndex DeclPublication = 18
declKindIndex DeclSnapshot = 19

||| Every declaration kind, in index order.
public export
allDeclKinds : List DeclKind
allDeclKinds =
  [ DeclSchema, DeclRefinement, DeclEnumeration, DeclSum, DeclRelation, DeclConstraint, DeclLockGroup, DeclFunction
  , DeclClaims, DeclPolicy, DeclQuery, DeclUpdateProgram, DeclPrincipal, DeclLoginRole, DeclEndpoint, DeclFlow, DeclPsqlLogin, DeclWatch, DeclPublication, DeclSnapshot ]

||| The declaration kind of an index (the inverse of `declKindIndex`).
export
declKindFromIndex : Bits8 -> Lookup DeclKind
declKindFromIndex i = go allDeclKinds
  where
    go : List DeclKind -> Lookup DeclKind
    go [] = Missing
    go (k :: ks) = if declKindIndex k == i then Found k else go ks

export
Eq DeclKind where
  a == b = declKindIndex a == declKindIndex b

export
Ord DeclKind where
  compare a b = compare (declKindIndex a) (declKindIndex b)

||| The words a refusal names a kind by.
public export
declKindWord : DeclKind -> String
declKindWord DeclSchema = "schema layer"
declKindWord DeclRefinement = "refinement type"
declKindWord DeclEnumeration = "enumerated type"
declKindWord DeclSum = "sum type"
declKindWord DeclRelation = "relation"
declKindWord DeclConstraint = "integrity constraint"
declKindWord DeclLockGroup = "lock group"
declKindWord DeclFunction = "function"
declKindWord DeclClaims = "claims"
declKindWord DeclPolicy = "policy"
declKindWord DeclQuery = "query"
declKindWord DeclUpdateProgram = "update program"
declKindWord DeclPrincipal = "principal"
declKindWord DeclLoginRole = "login role"
declKindWord DeclEndpoint = "endpoint"
declKindWord DeclFlow = "flow"
declKindWord DeclPsqlLogin = "psql login"
declKindWord DeclWatch = "watch"
declKindWord DeclPublication = "publication"
declKindWord DeclSnapshot = "snapshot"

||| The namespaces of declaration names: relations, queries and update programs share one (a principal names each
||| by name); every other kind has its own.
public export
data Namespace : Type where
  ProgramsAndRelations : Namespace
  SchemaLayers : Namespace
  Refinements : Namespace
  Enumerations : Namespace
  Sums : Namespace
  Constraints : Namespace
  LockGroups : Namespace
  Functions : Namespace
  ClaimsDeclarations : Namespace
  Policies : Namespace
  Principals : Namespace
  LoginRoles : Namespace
  Endpoints : Namespace
  Flows : Namespace
  PsqlLogins : Namespace
  Watches : Namespace
  PublicationNames : Namespace

export
declNamespace : DeclKind -> Namespace
declNamespace DeclSchema = SchemaLayers
declNamespace DeclRefinement = Refinements
declNamespace DeclEnumeration = Enumerations
declNamespace DeclSum = Sums
declNamespace DeclRelation = ProgramsAndRelations
declNamespace DeclConstraint = Constraints
declNamespace DeclLockGroup = LockGroups
declNamespace DeclFunction = Functions
declNamespace DeclClaims = ClaimsDeclarations
declNamespace DeclPolicy = Policies
declNamespace DeclQuery = ProgramsAndRelations
declNamespace DeclUpdateProgram = ProgramsAndRelations
declNamespace DeclPrincipal = Principals
declNamespace DeclLoginRole = LoginRoles
declNamespace DeclEndpoint = Endpoints
declNamespace DeclFlow = Flows
declNamespace DeclPsqlLogin = PsqlLogins
declNamespace DeclWatch = Watches
declNamespace DeclPublication = PublicationNames
declNamespace DeclSnapshot = ProgramsAndRelations

namespaceIndex : Namespace -> Bits8
namespaceIndex ProgramsAndRelations = 0
namespaceIndex SchemaLayers = 1
namespaceIndex Refinements = 2
namespaceIndex Enumerations = 3
namespaceIndex Sums = 4
namespaceIndex Constraints = 5
namespaceIndex LockGroups = 6
namespaceIndex Functions = 7
namespaceIndex ClaimsDeclarations = 8
namespaceIndex Policies = 9
namespaceIndex Principals = 10
namespaceIndex LoginRoles = 11
namespaceIndex Endpoints = 12
namespaceIndex Flows = 13
namespaceIndex PsqlLogins = 14
namespaceIndex Watches = 15
namespaceIndex PublicationNames = 16

export
Eq Namespace where
  a == b = namespaceIndex a == namespaceIndex b

export
Ord Namespace where
  compare a b = compare (namespaceIndex a) (namespaceIndex b)

||| One segment of a path from a JSON value down to a value inside it: a member of an object, by its name, or an element of an
||| array, by its position.
public export
data JsonSegment : Type where
  AtKey : String -> JsonSegment
  AtIndex : Nat -> JsonSegment

export
Eq JsonSegment where
  AtKey a == AtKey b = a == b
  AtIndex a == AtIndex b = a == b
  _ == _ = False

||| A path from a JSON value's root down to a value inside it, root first. A node of the schema description is named
||| by its path under `description`.
public export
JsonPath : Type
JsonPath = List JsonSegment

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| What a policy covers, a policy having no name of its own: a relation (a row policy) or a refinement (a scope).
public export
data PolicyCover = CoversRelation | CoversScope

=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A declaration of the schema description, by kind and qualified name.
public export
record DeclPath where
  constructor MkDeclPath
  declKind : DeclKind
  declName : QualName

export
Eq DeclPath where
  MkDeclPath k1 n1 == MkDeclPath k2 n2 = if k1 == k2 then n1 == n2 else False

||| The one canonical text of a declaration: its kind's index and its qualified name's key, injective.
public export
declPathKey : DeclPath -> String
declPathKey (MkDeclPath k n) = show (declKindIndex k) ++ ":" ++ qualNameKey n

export
Ord DeclPath where
  compare (MkDeclPath k1 n1) (MkDeclPath k2 n2) = case compare k1 k2 of
    EQ => compare n1 n2
    o => o

||| Where a node was written: a file by its path from the project root, and a 1-based line and column.
public export
record SourceSpan where
  constructor MkSourceSpan
  file : String
  line : Bits32
  column : Bits32
  0 linePositive : Lt32 0 line
  0 columnPositive : Lt32 0 column

export
Eq SourceSpan where
  MkSourceSpan f1 l1 c1 _ _ == MkSourceSpan f2 l2 c2 _ _ = if l1 == l2 then (if c1 == c2 then f1 == f2 else False) else False


||| The kind of an object an installation holds in its database.
public export
data ObjKind = KSchema | KRole | KMembership | KDomain | KComposite | KTable | KForeignKey | KIndex | KView
             | KFunction | KWriteFunction | KGrant | KRlsEnable | KPolicy
