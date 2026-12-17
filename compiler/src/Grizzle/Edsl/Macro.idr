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
import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Refusal
import Grizzle.Refusal.Format
-- A refusal is rendered in the caller's normaliser, which unfolds only what it sees: its Doc and the prose literals
-- (Grizzle.Doc.Prose's fromString) are seen through this module, or a refused column fails as "Can't reify as String".
import public Grizzle.Doc
import public Grizzle.Doc.Prose

%language ElabReflection
%hide Language.Reflection.TT.Name
%hide Language.Reflection.TT.UserName
%default total

-- ---------------------------------------------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------------------------------------------
-- One scan of a heading

||| Where an attribute stands in a heading: its position and type, or nowhere.
public export
data AttributeSearch : Type where
  FoundAt : (pos : Nat) -> (ty : Ty) -> AttributeSearch
  NotFound : AttributeSearch

public export
searchFrom : Nat -> String -> List Attr -> AttributeSearch
searchFrom _ _ [] = NotFound
searchFrom pos target (MkAttr nm ty :: rest) =
  if nm == target then FoundAt pos ty else searchFrom (S pos) target rest

||| The one scan: the attribute of the list named `target` (a heading names each once).
public export
searchAttribute : String -> List Attr -> AttributeSearch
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

-- A macro's refusal: the message alone, since Idris locates an elaboration failure at the macro's call.
public export
refuse : RefusalKind -> Elab a
refuse k = fail (renderDoc (refusalDoc k))

public export
unknownAttribute : RelHeading -> String -> Elab a
unknownAttribute (MkRelHeading rel fs _) name =
  refuse (UnknownAttribute (OfDecl rel) name (nearestName name (map attrName fs)))

-- ---------------------------------------------------------------------------------------------------------------
-- The macros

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

||| The term of the column `name` of `h`, or the refusal of a miss: the one scan every column macro of the Idris schema API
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

