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

import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Refusal
import Grizzle.Refusal.Format

%language ElabReflection
%hide Language.Reflection.TT.Name
%default total

-- ---------------------------------------------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------------------------------------------
-- One scan of a heading

||| Where an attribute stands in a heading: its position and type, or nowhere.
public export
data AttributeSearch : Type where
  FoundAt : (pos : Nat) -> (ty : ScalarTy) -> AttributeSearch
  NotFound : AttributeSearch

public export
searchFrom : Nat -> String -> List Attribute -> AttributeSearch
searchFrom _ _ [] = NotFound
searchFrom pos target (MkAttribute nm ty :: rest) =
  if nm == target then FoundAt pos ty else searchFrom (S pos) target rest

||| The one scan: the attribute of the list named `target` (a heading names each once).
public export
searchAttribute : String -> List Attribute -> AttributeSearch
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

-- ---------------------------------------------------------------------------------------------------------------
-- The macros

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
