<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The Idris API's attribute references: a token names one attribute of one named heading by its position, and is
||| minted by an elaboration macro that reads the heading once and refuses a miss with grizzle's own message.
|||
||| A heading is a named, `public export` constant (`ItemH : Heading; ItemH = MkHeading ...`), so two tokens over one
||| relation compare their headings by name in O(1), and the macros below can read its attributes while a module is
||| type-checked. A token's proof is checked once, where it is minted (a `Refl` the type checker reduces in
||| O(position)); no type is ever computed from a heading at a use site, and no `auto` search runs anywhere. A heading
||| states what a relation holds, not how its attributes are written: that is the relation's specs (`Edsl.Schema`).
|||
||| A macro runs in the normaliser while its caller is type-checked, where only `public export` definitions unfold, so
||| every function a macro calls is `public export`. A macro's term names this module's constructors and those of `Grizzle.Types` and `Grizzle.Desc.Ast` fully
||| qualified, and Idris resolves them in the caller's module, which therefore imports those three modules (no import
||| here is public).
module Grizzle.Edsl.Macro

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The Idris API's attribute references: a column of a relation is its attribute's name with the proof that the
||| relation's heading holds that attribute at that type (`Has`, an `Elem` into the heading's attribute list, the
||| attribute's position at run time), minted by an elaboration macro that scans the heading once and refuses a miss
||| with grizzle's own message and the nearest name. A wrong column does not type-check.
|||
||| A heading is a named, `public export` constant (`ItemH : RelHeading; ItemH = MkRelHeading q [MkAttr "id" EText, ...] Refl`), its qualified name the
||| layer that lists the relation and the relation's name, so the macros can read its attributes while a module is
||| type-checked. A heading Idris has not solved when the macro runs (an argument it elaborates later) leaves the column
||| to the type checker's search for the same proof, once the heading is known (`colSearched`).
|||
||| The TypeScript API hands a constructor's callback a row whose fields are the attributes (`(r) => [r.id]`); the Idris
||| API hands it a `Row ctx h` (`Edsl.Expr`), and `col r "id"` is the column, `field r "id"` the attribute's value.
|||
||| A macro runs in the normaliser while its caller is type-checked, where only `public export` definitions unfold, so
||| every function a macro calls is `public export`. A macro's term names this module's constructors and those of
||| `Grizzle.Desc.Ast` fully qualified, and Idris resolves them in the caller's module, which therefore imports them.
module Grizzle.Edsl.Macro

import public Data.So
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
import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Refusal
import Grizzle.Refusal.Format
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
-- A refusal is rendered in the caller's normaliser, which unfolds only what it sees: its Doc and the prose literals
-- (Grizzle.Doc.Prose's fromString) are seen through this module, or a refused column fails as "Can't reify as String".
import public Grizzle.Doc
import public Grizzle.Doc.Prose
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

%language ElabReflection
%hide Language.Reflection.TT.Name
%default total

-- ---------------------------------------------------------------------------------------------------------------
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Positions

||| A heading's relation and attributes (Desc.Ast's record types name members `relation` and `attributes` too).
public export
headingRelation : Heading -> QualName
headingRelation (MkHeading q _ _) = q

public export
headingAttributes : Heading -> List Attribute
headingAttributes (MkHeading _ as _) = as

||| The attribute at a position of an attribute list: its name and its type, or none (past the end).
public export
data AttributeAt : Type where
  AttributeIs : (name : String) -> (ty : ScalarTy) -> AttributeAt
  PastEnd : AttributeAt

||| The attribute at position `pos` (0-based). Structural on the list, so it reduces while a module is type-checked.
public export
attributeAt : List Attribute -> Nat -> AttributeAt
attributeAt [] _ = PastEnd
attributeAt (MkAttribute nm ty :: _) Z = AttributeIs nm ty
attributeAt (_ :: rest) (S k) = attributeAt rest k

||| An empty attribute list holds no attribute at any position.
export
emptyHasNone : xs = [] -> attributeAt xs pos = AttributeIs n t -> Void
emptyHasNone Refl prf = pastEnd prf
  where
    pastEnd : PastEnd = AttributeIs n t -> Void
    pastEnd Refl impossible

||| A reference to attribute `name`, of type `ty`, of heading `h`: its position and its name, with the proof that the
||| heading holds that attribute there. The proof is erased, so a token is a position and a shared string at run time.
||| The name is kept, as the description's `Name`, because the description names attributes; recovering it from the
||| position would need the heading at run time, which the token's type erases.
public export
data ColToken : (0 h : Heading) -> (0 attr : String) -> (0 ty : ScalarTy) -> Type where
  MkColToken :
    (pos : Nat) -> (nm : Name) ->
    (0 at : attributeAt (headingAttributes h) pos = AttributeIs (text nm) ty) ->
    ColToken h (text nm) ty

||| The token's attribute name, as the description spells it.
export
tokenName : ColToken h attr ty -> Name
tokenName (MkColToken _ nm _) = nm

||| The token's position in its heading.
export
tokenPos : ColToken h attr ty -> Nat
tokenPos (MkColToken pos _ _) = pos

||| Tokens of `h` named `names`, in order, at least one: a key's attributes, a side's, an index's. Each element is a
||| token, so every name is an attribute of `h` by construction; the names may differ in type.
public export
data ColList : (0 h : Heading) -> List String -> Type where
  LastCol : ColToken h n ty -> ColList h [n]
  MoreCols : ColToken h n ty -> ColList h ns -> ColList h (n :: ns)

||| Attributes of `h` named `names`, in order, each once.
public export
record ColSet (0 h : Heading) (0 names : List String) where
  constructor MkColSet
  colList : ColList h names
  0 distinct : distinctNames names = True

colListNames : ColList h ns -> NonEmpty Name
colListNames (LastCol tok) = MkNonEmpty (tokenName tok) []
colListNames (MoreCols tok rest) =
  let MkNonEmpty n ns = colListNames rest in MkNonEmpty (tokenName tok) (n :: ns)

||| The set's attribute names, in order.
export
colSetNames : ColSet h names -> NonEmpty Name
colSetNames s = colListNames (colList s)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Types and headings

||| The type of a value the Idris API writes: what an expression, a column and a literal are indexed by. The EDSL
||| builds descriptions, never checked types, so it names a declared type by its qualified name, as the description
||| does; the checker resolves the name to its roster's slot. Two values compare only at one Ty.
public export
data Ty : Type where
  EBool : Ty
  EInt2 : Ty
  EInt4 : Ty
  EInt8 : Ty
  ||| An `int8` of at least 0.
  ENatural : Ty
  EFloat4 : Ty
  EFloat8 : Ty
  EMoney : Ty
  EDate : Ty
  ||| A transaction-time timestamp: a `timestamptz` the database stamps.
  ETimestamp : Ty
  EUuid : Ty
  EBytea : Ty
  ||| A SHA-256 digest: exactly 32 bytes.
  ESha256 : Ty
  EInet : Ty
  ECidr : Ty
  ENumeric : NumericPrecision -> Ty
  EText : Ty
  ||| A range over a type PostgreSQL ranges.
  ERange : RangeBase -> Ty
  ||| A vector of its dimensions, within pgvector's bound (proved, erased).
  EVector : (dimensions : Bits32) -> (0 ok : validDims dimensions = True) -> Ty
  ESearch : SearchConfig -> Ty
  ||| A refinement type, by its declaration's name.
  ERefinement : QualName -> Ty
  ||| A sum type, by its declaration's name.
  ESum : QualName -> Ty
  ||| One handle of an enumerated type, by its declaration's name and whether its handles are ordered.
  EEnum : QualName -> OrderState -> Ty
  ||| A set of an enumerated type's handles.
  ESet : QualName -> Ty

||| An attribute of a heading the Idris API names: its name's text and its type.
public export
record Attr where
  constructor MkAttr
  attrName : String
  attrTy : Ty

||| Attribute names strictly ascending, as a core heading states its own.
public export
ascendingAttrs : List Attr -> Bool
ascendingAttrs (a :: rest@(b :: _)) = if attrName a < attrName b then ascendingAttrs rest else False
ascendingAttrs _ = True

||| A relation's heading as the Idris API names it: the relation's qualified name beside its attributes, in their
||| canonical order (proved where the heading is written, `Refl`), so two relations of one heading are two RelHeadings
||| and never share a column.
public export
record RelHeading where
  constructor MkRelHeading
  relHeadingName : QualName
  relHeadingAttributes : List Attr
  0 ascending : ascendingAttrs relHeadingAttributes = True

||| A heading's relation and attributes (Desc.Ast's record types name members `relation` and `attributes` too).
public export
headingRelation : RelHeading -> QualName
headingRelation (MkRelHeading q _ _) = q

public export
headingAttributes : RelHeading -> List Attr
headingAttributes (MkRelHeading _ as _) = as

||| The layer a heading's relation belongs to.
public export
headingLayer : RelHeading -> SchemaName
headingLayer h = schema (headingRelation h)

||| `as` holds attribute `n` of type `t`: an element of the list, by its position.
public export
data Has : List Attr -> String -> Ty -> Type where
  Here : Has (MkAttr n t :: as) n t
  There : Has as n t -> Has (a :: as) n t

||| A column of heading `h`: attribute `n`, of type `t`, with the proof that `h` holds it (its position, which finds
||| the attribute's field type in a list typed by the heading).
public export
data Col : (0 h : RelHeading) -> (0 n : String) -> (0 t : Ty) -> Type where
  MkCol : (nm : Name) -> (has : Has (headingAttributes h) (text nm) t) -> Col h (text nm) t

||| The column's attribute name, as the description spells it.
export
colName : Col h n t -> Name
colName (MkCol nm _) = nm

||| The proof that the heading holds the column.
export
colHas : Col h n t -> Has (headingAttributes h) n t
colHas (MkCol _ has) = has

||| Columns of `h` named `names`, in order: a key's, a policy's attributes, a hierarchy's root. Written as a list,
||| `[col r "id", col r "version"]`; a constructor taking one states non-emptiness and distinct names in its type.
public export
data Cols : (0 h : RelHeading) -> List String -> Type where
  Nil : Cols h []
  (::) : Col h n t -> Cols h ns -> Cols h (n :: ns)

||| The columns' names, in order.
export
colsNames : Cols h ns -> List Name
colsNames [] = []
colsNames (c :: cs) = colName c :: colsNames cs

||| The names of a non-empty list of columns.
export
colsNamesNE : Cols h (n :: ns) -> NonEmpty Name
colsNamesNE (c :: cs) = MkNonEmpty (colName c) (colsNames cs)

||| Distinct names, as a constructor's erased `auto` argument states it of its columns (`So (distinctNames names)`,
||| decided by reduction where the columns are written).
public export
Distinct : List String -> Type
Distinct names = So (distinctNames names)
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

-- ---------------------------------------------------------------------------------------------------------------
-- One scan of a heading

||| Where an attribute stands in a heading: its position and type, or nowhere.
public export
data AttributeSearch : Type where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  FoundAt : (pos : Nat) -> (ty : ScalarTy) -> AttributeSearch
  NotFound : AttributeSearch

public export
searchFrom : Nat -> String -> List Attribute -> AttributeSearch
searchFrom _ _ [] = NotFound
searchFrom pos target (MkAttribute nm ty :: rest) =
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  FoundAt : (pos : Nat) -> (ty : Ty) -> AttributeSearch
  NotFound : AttributeSearch

public export
searchFrom : Nat -> String -> List Attr -> AttributeSearch
searchFrom _ _ [] = NotFound
searchFrom pos target (MkAttr nm ty :: rest) =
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
  if nm == target then FoundAt pos ty else searchFrom (S pos) target rest

||| The one scan: the attribute of the list named `target` (a heading names each once).
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
searchAttribute : String -> List Attribute -> AttributeSearch
=======
searchAttribute : String -> List Attr -> AttributeSearch
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
searchAttribute : String -> List Attr -> AttributeSearch
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
searchAttribute : String -> List Attr -> AttributeSearch
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
searchAttribute : String -> List Attr -> AttributeSearch
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
searchAttribute = searchFrom Z

-- ---------------------------------------------------------------------------------------------------------------
-- The nearest name, for a miss

public export
minNat : Nat -> Nat -> Nat
minNat a b = if a <= b then a else b

-- One row of the edit-distance table: `left` is the cell to the left, `diag` the cell above it. Idris's compile-time
-- normaliser shares neither a `let`'s right-hand side nor a function's parameters: a `let` copied the cell into
-- itself and into the next cell's `left`, which doubled the work per cell and made a refused name's suggestion
-- exponential in its length. A case forces the cell to its head constructor once; that is the whole cell only because
-- `minNat` returns one of its arguments (each already a numeral) rather than building `S (minNat ...)`, so keep it so.
public export
editRow : Char -> (left : Nat) -> (diag : Nat) -> List Char -> List Nat -> List Nat
editRow c left diag (t :: ts) (up :: ups) =
  case minNat (minNat (S up) (S left)) (if c == t then diag else S diag) of
    Z => Z :: editRow c Z up ts ups
    S k => S k :: editRow c (S k) up ts ups
editRow _ _ _ _ _ = []

public export
lastOf : Nat -> List Nat -> Nat
lastOf x [] = x
lastOf _ (y :: ys) = lastOf y ys

public export
countFrom : Nat -> List Char -> List Nat
countFrom _ [] = []
countFrom k (_ :: rest) = k :: countFrom (S k) rest

-- The table's rows, first cell `p0` apart, one per character of the source.
public export
editRows : List Char -> (i : Nat) -> (p0 : Nat) -> List Nat -> List Char -> Nat
editRows _ _ p0 ps [] = lastOf p0 ps
editRows t i p0 ps (c :: cs) = editRows t (S i) (S i) (editRow c (S i) p0 t ps) cs

||| Levenshtein distance, O(|a|·|b|).
public export
editDistance : String -> String -> Nat
editDistance a b = let t = unpack b in editRows t Z Z (countFrom 1 t) (unpack a)

public export
nearestFrom : String -> (best : String) -> (dist : Nat) -> List String -> Nearest
nearestFrom target best dist [] =
  if dist < length target then NearestName best else NoNearest
nearestFrom target best dist (n :: ns) =
  let d = editDistance target n
  in if d < dist then nearestFrom target n d ns else nearestFrom target best dist ns

||| The heading's attribute closest to `target` by edit distance, the first of equals in heading order, offered only
||| when it is nearer than writing `target` anew (its distance below `target`'s length).
public export
nearestName : String -> List String -> Nearest
nearestName _ [] = NoNearest
nearestName target (n :: ns) = nearestFrom target n (editDistance target n) ns

-- ---------------------------------------------------------------------------------------------------------------
-- Messages

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
fieldNameOf : Attribute -> String
fieldNameOf (MkAttribute nm _) = nm

-- A macro's refusal: the message alone, since Idris locates an elaboration failure at the macro's call.
public export
refuse : RefusalKind -> Elab a
refuse k = fail (formatRefusalKind k)

public export
unknownAttribute : Heading -> String -> Elab a
unknownAttribute (MkHeading rel fs _) name =
  refuse (UnknownAttribute rel name (nearestName name (map fieldNameOf fs)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A macro's refusal: the message alone, since Idris locates an elaboration failure at the macro's call.
public export
refuse : RefusalKind -> Elab a
refuse k = fail (renderDoc (refusalDoc k))

public export
unknownAttribute : RelHeading -> String -> Elab a
unknownAttribute (MkRelHeading rel fs _) name =
  refuse (UnknownAttribute rel name (nearestName name (map attrName fs)))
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

-- ---------------------------------------------------------------------------------------------------------------
-- The macros

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- The term of a token: its position, its name (proved non-empty by `Refl`, an attribute name being a non-empty
-- literal of the heading), its type stated, and the `Refl` the caller's type checker reduces once.
public export
tokenTerm : Nat -> String -> ScalarTy -> Elab TTImp
tokenTerm pos name ty = do
  posT <- quote pos
  nameT <- quote name
  tyT <- quote ty
  pure `(Grizzle.Edsl.Macro.MkColToken {ty = ~(tyT)} ~(posT) (Grizzle.Desc.Ast.MkName ~(nameT) Refl) Refl)

||| The term of the token of `name` in `h`, or the refusal of a miss: the one scan every attribute macro of
||| grizzle-edsl runs (`resolveCol`, `cols`, and the row and tuple macros of `Edsl.Schema` and `Edsl.Query`).
public export
tokenOf : Heading -> String -> Elab TTImp
tokenOf h name =
  case searchAttribute name (headingAttributes h) of
    FoundAt pos ty => tokenTerm pos name ty
    NotFound => unknownAttribute h name

||| `resolveCol ItemH "title"`: the token of attribute `title` of `ItemH`, its type read from the heading. A name the
||| heading lacks is refused here, naming the nearest attribute.
export %macro
resolveCol : {0 ty : ScalarTy} -> (h : Heading) -> (attr : String) -> Elab (ColToken h attr ty)
resolveCol h attr = do
  tok <- tokenOf h attr
  check tok

-- The first name repeated in a list.
public export
data Repeat : Type where
  RepeatOf : String -> Repeat
  AllDistinct : Repeat

public export
firstRepeat : List String -> Repeat
firstRepeat [] = AllDistinct
firstRepeat (n :: ns) = if elem n ns then RepeatOf n else firstRepeat ns

public export
colListTerm : Heading -> String -> List String -> Elab TTImp
colListTerm h n [] = do
  tok <- tokenOf h n
  pure `(Grizzle.Edsl.Macro.LastCol ~(tok))
colListTerm h n (m :: ms) = do
  tok <- tokenOf h n
  rest <- colListTerm h m ms
  pure `(Grizzle.Edsl.Macro.MoreCols ~(tok) ~(rest))

||| `cols ItemH "id" ["version"]`: the attributes of a key, a side or an index, in order, each resolved by one scan of
||| the heading and refused if missing (first) or repeated.
export %macro
cols : (h : Heading) -> (first : String) -> (rest : List String) -> Elab (ColSet h (first :: rest))
cols h first rest = do
  list <- colListTerm h first rest
  case firstRepeat (first :: rest) of
    RepeatOf n => refuse (DuplicateAttribute (headingRelation h) n)
    AllDistinct => check `(Grizzle.Edsl.Macro.MkColSet ~(list) Refl)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The proof term of the attribute at a position.
public export
hasTerm : Nat -> TTImp
hasTerm Z = `(Grizzle.Edsl.Macro.Here)
hasTerm (S k) = `(Grizzle.Edsl.Macro.There ~(hasTerm k))

||| What one scan of a heading the macro reads finds: the attribute at its position, no attribute of the name, or
||| nothing yet, the heading being one Idris has not solved when the macro runs (an argument it elaborates later).
public export
data Scan : Type where
  ScanFound : (pos : Nat) -> (ty : Ty) -> Scan
  ScanMissing : Scan
  ScanPending : Scan

||| The scan, or pending where the heading is not known yet.
public export
scan : RelHeading -> String -> Elab Scan
scan h name =
  try (case searchAttribute name (headingAttributes h) of
         FoundAt pos ty => pure (ScanFound pos ty)
         NotFound => pure ScanMissing)
      (pure ScanPending)

||| `as` holds an attribute named `n`, of the type the proof carries: what the type checker searches for, the type
||| being its answer, not its question.
public export
data HasNamed : List Attr -> String -> Type where
  HereNamed : {t : Ty} -> HasNamed (MkAttr n t :: as) n
  ThereNamed : HasNamed as n -> HasNamed (a :: as) n

||| The type of the attribute the proof finds.
public export
namedType : HasNamed as n -> Ty
namedType (HereNamed {t}) = t
namedType (ThereNamed p) = namedType p

||| The membership proof of the attribute the search found, at its type.
public export
hasOfNamed : (p : HasNamed as n) -> Has as n (namedType p)
hasOfNamed HereNamed = Here
hasOfNamed (ThereNamed p) = There (hasOfNamed p)

||| The column `n` of a heading Idris solves after the macro ran: found by the type checker's search once the heading
||| is known (a miss is then Idris's own "can't find" error, naming `HasNamed`).
export
colSearched :
  (n : String) -> {auto 0 named : So (isNameText n)} -> {auto found : HasNamed (headingAttributes h) n} ->
  Col h n (namedType found)
colSearched n {named} {found} = MkCol (MkName n (soToEq named)) (hasOfNamed found)

||| The term of the column `name` of `h`, or the refusal of a miss: the one scan every column macro of grizzle-edsl
||| runs (`col`, the variable, field, parameter, claim and parent macros of `Edsl.Expr`, `Edsl.Schema`, `Edsl.Rule`
||| and `Edsl.Query`). Where the heading is not solved yet, the column is left to the proof search.
public export
colTerm : RelHeading -> String -> Elab TTImp
colTerm h name = do
  found <- scan h name
  case found of
    ScanFound pos ty => do
      nameT <- quote name
      tyT <- quote ty
      pure `(Grizzle.Edsl.Macro.MkCol {t = ~(tyT)} (Grizzle.Desc.Ast.MkName ~(nameT) Refl) ~(hasTerm pos))
    ScanMissing => unknownAttribute h name
    ScanPending => do
      nameT <- quote name
      pure `(Grizzle.Edsl.Macro.colSearched ~(nameT))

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
