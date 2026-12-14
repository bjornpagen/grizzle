module Grizzle.Logical.SumCell

-- The typed sum cell, NULL-free: a value of a sum type is ONE SQL value wherever it stands (a column, a view's
-- column, a parameter, a CASE subject, a key member), a value of the sum's domain over its cell composite
--
--   (c_0 text, c_1 <arm 1's composite>[], ..., c_j <arm j's composite>[])
--
-- c_0 the tag, the arm's handle; then one array per arm with fields, in the sum's declared order, of that arm's own
-- composite (its fields in declared order, c_0 ...). The tagged arm's array holds exactly one element, at index 1,
-- every field present; every other arm's array is empty; a fieldless arm is its tag alone. The domain's CHECK holds
-- exactly that (Ddl.Objects' sum objects), so no NULL is stored or read and no sentinel stands for an absent arm.
-- The arrays are storage alone: no grizzle type, Desc node, wire or codec member names one; every level above the
-- cell reads the sum's arms (Logical.Sql's SumSpelling, the codecs' Sum wire).
--
-- One layout, read by both the terms' spelling (here) and the DDL (Ddl.Objects), so the two cannot disagree on where
-- an arm or a field stands.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Check.Schema
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Logical.Sql

%default total

||| An attribute of a cell or arm composite by its position: `c_<n>` (no author's name holds `_`).
export
cellColumn : Nat -> SqlIdent
cellColumn n = spell (FenceColumn (cast n))

||| The tag's attribute of every cell: `c_0`.
export
tagColumn : SqlIdent
tagColumn = cellColumn 0

||| An arm with fields: its slot in the cell (`c_<k>`, k from 1 in declared order among the arms with fields), its own
||| composite, and its fields in declared order, field i at `c_<i>` of the composite.
public export
record ArmSlot where
  constructor MkArmSlot
  slot : SqlIdent
  composite : QualIdent
  fields : NonEmpty (Name, Typed)

||| An arm of the cell: fieldless (its tag alone), or slotted.
public export
data ArmCell : Type where
  Fieldless : (handle : Name) -> ArmCell
  Slotted : (handle : Name) -> ArmSlot -> ArmCell

export
armHandle : ArmCell -> Name
armHandle (Fieldless h) = h
armHandle (Slotted h _) = h

||| A sum's cell: its domain (the type every column, cast and parameter of the sum is typed by), its composite, and
||| its arms in declared order.
public export
record SumCell where
  constructor MkSumCell
  sum : QualName
  domain : QualIdent
  composite : QualIdent
  arms : NonEmpty ArmCell

||| The slots of a cell's arms with fields, in order.
export
slots : SumCell -> List ArmSlot
slots c = concatMap one (neToList c.arms)
  where
    one : ArmCell -> List ArmSlot
    one (Fieldless _) = []
    one (Slotted _ s) = [s]

-- A content-named internals composite, its content the lines that decide its attributes (its kind, the sum's layer
-- and name, the arm's tag, each field's name and type spelling).
composite : RootName -> List Bytes -> QualIdent
composite root lines =
  spellIn (InternalsSchema root) (Content CompositeType (contentOf CompositeType (foldr concatBytes (bytesFromUtf8 "") lines)))

fieldLines : List (Name, Typed) -> List Bytes
fieldLines fs = map (\(f, t) => bytesFromUtf8 (f.text ++ "\t" ++ spellingText (spellTy t.ty) ++ "\n")) fs

||| The cell of a sum declared with `arms`, its names under `ns`.
export
sumCellOf : SqlNames -> QualName -> NonEmpty (Name, List (Name, Typed)) -> SumCell
sumCellOf ns q (MkNonEmpty a0 as) =
  let head = bytesFromUtf8 (schemaText q.schema ++ "\n" ++ q.name ++ "\n")
      body = bytesFromUtf8 "sum\n" :: head
             :: concatMap (\(h, fs) => bytesFromUtf8 ("arm\t" ++ h.text ++ "\n") :: fieldLines fs) (a0 :: as)
      (c0, k) = arm head 1 a0 in
  MkSumCell q (namedType ns q) (composite ns.root body) (MkNonEmpty c0 (layout head k as))
  where
    arm : Bytes -> Nat -> (Name, List (Name, Typed)) -> (ArmCell, Nat)
    arm _ k (h, []) = (Fieldless h, k)
    arm head k (h, f :: fs) =
      let body = bytesFromUtf8 "sum-arm\n" :: head :: bytesFromUtf8 (h.text ++ "\n") :: fieldLines (f :: fs) in
      (Slotted h (MkArmSlot (cellColumn k) (composite ns.root body) (MkNonEmpty f fs)), S k)
    layout : Bytes -> Nat -> List (Name, List (Name, Typed)) -> List ArmCell
    layout _ _ [] = []
    layout head k (x :: rest) = let (c, k') = arm head k x in c :: layout head k' rest

||| Every sum cell of a catalogue, in declaration order.
export
sumCells : SqlNames -> CheckedSchema -> List SumCell
sumCells ns cat = map (\d => sumCellOf ns (declName (envOf cat) d) (sumArmFields cat d)) (declarations (envOf cat) KSum)

-- Spelling the terms ------------------------------------------------------------------------------------------------

ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalSql f)

-- The cell of the sum a term is typed by, and the arm it names (the typer admits only declared sums and arms).
cellArm : List SumCell -> ScalarTy -> (Name -> Bool) -> Outcome (SumCell, ArmCell)
cellArm cs (TySum q) named = case findFirst (\c => c.sum == q) cs of
  Found c => case findFirst (named . armHandle) (neToList c.arms) of
    Found a => Done (c, a)
    Missing => ice (Missed (LookupMember MArm (SubjectDecl (MkDeclPath DeclSum q))))
  Missing => ice (Missed (LookupDecl (MkDeclPath DeclSum q)))
cellArm _ t _ = ice (Mistyping (TermType (spellTy t) (spellTy t)))

-- A field's position in its arm.
fieldIndex : NonEmpty (Name, Typed) -> (Name -> Bool) -> Lookup Nat
fieldIndex fs named = go 0 (neToList fs)
  where
    go : Nat -> List (Name, Typed) -> Lookup Nat
    go _ [] = Missing
    go i ((g, _) :: rest) = if named g then Found i else go (S i) rest

-- A handle as the tag's text literal (the checker admits no NUL in a name).
tagLit : QualName -> Name -> Outcome SqlLit
tagLit q h = case textLit h.text of
  IsTextLit l => Done l
  TextHasNul => ice (Unadmitted (AdmittedNul (SubjectDecl (MkDeclPath DeclSum q))))

||| The tag of a cell: `(cell).c_0`.
export
cellTag : {0 a : Nat} -> SqlExpr a NotNull -> SqlExpr a NotNull
cellTag x = EFieldAccess x tagColumn

||| A field of an arm with fields, by its slot: `(((cell).c_k)[1]).c_i`. Only an arm that holds fields has a slot, so
||| a field read from a fieldless arm (the absent arm v1's cell held as NULLs) is no term this can spell.
export
fieldSql : {0 a : Nat} -> SumCell -> ArmSlot -> SqlExpr a NotNull -> (Name -> Bool) -> Outcome (SqlExpr a NotNull)
fieldSql c s x named = case fieldIndex s.fields named of
  Found i => Done (EFieldAccess (ESumArm x s.slot) (cellColumn i))
  Missing => ice (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum c.sum))))

-- A made arm: `ROW('<tag>', <its array of its one element, every other arm's '{}'>)::<sum>`, each field's term by
-- `argOf`.
makeSql : {0 a : Nat} -> SumCell -> ArmCell -> (Name -> Outcome (SqlExpr a NotNull)) -> Outcome (SqlExpr a NotNull)
makeSql c own argOf =
  andThen (gatherAll slotValue (slots c)) (\vs => andThen (tagLit c.sum (armHandle own)) (\tag =>
    Done (ECast (ERow (ELit tag ::: vs)) (TyNamed c.domain))))
  where
    element : ArmSlot -> Outcome (SqlExpr a NotNull)
    element s = andThen (argOf (fst (neHead s.fields))) (\e0 =>
      mapOutcome (\es => ECast (ERow (e0 ::: es)) (TyNamed s.composite)) (gatherAll (argOf . fst) (neTail s.fields)))
    slotValue : ArmSlot -> Outcome (SqlExpr a NotNull)
    slotValue s = case own of
      Slotted _ mine => if mine.slot == s.slot
                          then mapOutcome (\e => EArray (TyNamed s.composite) [e]) (element s)
                          else Done (EArray (TyNamed s.composite) [])
      Fieldless _ => Done (EArray (TyNamed s.composite) [])

||| The installation's sum spelling, from its catalogue's sums: a term over a sum the catalogue does not declare is an
||| internal error (the typer admits only declared sums, arms and fields).
export
sumSpelling : SqlNames -> CheckedSchema -> SumSpelling
sumSpelling ns cat =
  let cs = sumCells ns cat in
  MkSumSpelling cellTag
    (\t, x, h, f => andThen (cellArm cs t (\n => n.text == h)) (\(c, arm) => case arm of
       Slotted _ s => fieldSql c s x (\n => n.text == f)
       Fieldless _ => ice (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum c.sum))))))
    (\t, h, args => andThen (cellArm cs t (\n => n.text == h)) (\(c, arm) =>
       makeSql c arm (\n => case lookupAssoc n.text args of
         Found e => Done e
         Missing => ice (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum c.sum)))))))
