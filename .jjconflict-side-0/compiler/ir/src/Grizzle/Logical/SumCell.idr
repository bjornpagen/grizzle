module Grizzle.Logical.SumCell

-- The typed sum cell, NULL-free: a value of a sum type is ONE SQL value wherever it stands (a column, a view's
-- column, a parameter, a CASE subject, a key member), a value of the sum's domain over its cell composite
--
--   (c_0 <its tags enumeration>, c_1 <arm 1's composite>[], ..., c_j <arm j's composite>[])
--
-- c_0 the tag, the code of the arm's value of the sum's tags enumeration (a value of that enumeration's domain); then
-- one array per arm with fields, in the enumeration's order, of that arm's own
-- composite (its fields in declared order, c_0 ...). The tagged arm's array holds exactly one element, at index 1,
-- every field present; every other arm's array is empty; a fieldless arm is its tag alone. The domain's CHECK holds
-- exactly that (Ddl.Objects' sum objects), so no NULL is stored or read and no sentinel stands for an absent arm.
-- The arrays are storage alone: no grizzle type, Desc node, wire or codec member names one; every level above the
-- cell reads the sum's arms (Logical.Sql's (SumSpelling r), the codecs' Sum wire).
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
import Grizzle.Schema.Names
import Grizzle.Roster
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
record ArmSlot (0 r : Roster) where
  constructor MkArmSlot
  slot : SqlIdent
  composite : QualIdent
  fields : NonEmpty (Name, Typed r)

||| An arm's tag: its handle, a value of the sum's tags enumeration, and that value's code, which the cell's tag holds.
public export
record ArmTag where
  constructor MkArmTag
  handle : Name
  code : Nat

||| An arm of the cell: fieldless (its tag alone), or slotted.
public export
data ArmCell : (0 r : Roster) -> Type where
  Fieldless : ArmTag -> ArmCell r
  Slotted : ArmTag -> ArmSlot r -> ArmCell r

export
armTag : ArmCell r -> ArmTag
armTag (Fieldless t) = t
armTag (Slotted t _) = t

export
armHandle : ArmCell r -> Name
armHandle = (.handle) . armTag

||| A sum's cell: its domain (the type every column, cast and parameter of the sum is typed by), its composite, its
||| tags enumeration's domain (the tag's type) and its arms in that enumeration's order.
public export
record SumCell (0 r : Roster) where
  constructor MkSumCell
  sumSlot : Slot r KSum
  sum : QualName
  domain : QualIdent
  composite : QualIdent
  tagDomain : QualIdent
  arms : NonEmpty (ArmCell r)

||| The slots of a cell's arms with fields, in order.
export
slots : {0 r : Roster} -> SumCell r -> List (ArmSlot r)
slots c = concatMap one (neToList c.arms)
  where
    one : ArmCell r -> List (ArmSlot r)
    one (Fieldless _) = []
    one (Slotted _ s) = [s]

-- A content-named internals composite, its content the lines that decide its attributes (its kind, the sum's layer
-- and name, the arm's tag, each field's name and type spelling).
composite : RootName -> List Bytes -> QualIdent
composite root lines =
  spellIn (InternalsSchema root) (Content CompositeType (contentOf CompositeType (foldr concatBytes (bytesFromUtf8 "") lines)))

fieldLines : RosterSpell r -> List (Name, Typed r) -> List Bytes
fieldLines sp fs = map (\(f, t) => bytesFromUtf8 (f.text ++ "\t" ++ spellingText (spellIn sp t.ty) ++ "\n")) fs

||| The cell of a sum declared with `tags` and `arms` (in the enumeration's order), its names under `ns`: each arm's tag
||| holds its value's live code, from the codebook carried to this description (Check.Codebook), which holds a code for
||| every declared value, so a value without one is an internal error.
export
sumCellOf : {0 r : Roster} -> SqlNames -> RosterSpell r -> Slot r KSum -> QualName -> QualName -> NonEmpty (Name, List (Name, Typed r)) -> Outcome (SumCell r)
sumCellOf ns sp sl q tags (MkNonEmpty a0 as) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  let head = bytesFromUtf8 (schemaText q.schema ++ "\n" ++ q.name.userNameText ++ "\n")
      body = bytesFromUtf8 "sum\n" :: head :: bytesFromUtf8 ("tags\t" ++ schemaText tags.schema ++ "\t" ++ tags.name.userNameText ++ "\n")
=======
  let head = bytesFromUtf8 (schemaText q.schema ++ "\n" ++ q.name ++ "\n")
      body = bytesFromUtf8 "sum\n" :: head :: bytesFromUtf8 ("tags\t" ++ schemaText tags.schema ++ "\t" ++ tags.name ++ "\n")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let head = bytesFromUtf8 (schemaText q.schema ++ "\n" ++ q.name ++ "\n")
      body = bytesFromUtf8 "sum\n" :: head :: bytesFromUtf8 ("tags\t" ++ schemaText tags.schema ++ "\t" ++ tags.name ++ "\n")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
             :: concatMap (\(h, fs) => bytesFromUtf8 ("arm\t" ++ h.text ++ "\n") :: fieldLines sp fs) (a0 :: as) in
  andThen (arm head 1 a0) (\(c0, k) =>
    mapOutcome (\cs => MkSumCell sl q (namedType ns q) (composite ns.root body) (namedType ns tags) (MkNonEmpty c0 cs))
      (layout head k as))
  where
    tagOf : Name -> Outcome ArmTag
    tagOf h = case ns.enumCode tags h.text of
      Found n => Done (MkArmTag h n)
      Missing => Internal (MkIce InLogicalSql (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration tags)))))
    arm : Bytes -> Nat -> (Name, List (Name, Typed r)) -> Outcome (ArmCell r, Nat)
    arm _ k (h, []) = mapOutcome (\t => (Fieldless t, k)) (tagOf h)
    arm head k (h, f :: fs) =
      let body = bytesFromUtf8 "sum-arm\n" :: head :: bytesFromUtf8 (h.text ++ "\n") :: fieldLines sp (f :: fs) in
      mapOutcome (\t => (Slotted t (MkArmSlot (cellColumn k) (composite ns.root body) (MkNonEmpty f fs)), S k)) (tagOf h)
    layout : Bytes -> Nat -> List (Name, List (Name, Typed r)) -> Outcome (List (ArmCell r))
    layout _ _ [] = Done []
    layout head k (x :: rest) = andThen (arm head k x) (\(c, k') => mapOutcome (c ::) (layout head k' rest))

||| The sums a cell's arms hold a field of (a sum nested in an arm), by their slots.
export
heldSums : SumCell r -> List (Slot r KSum)
heldSums c = concatMap (\s => concatMap (\(_, t) => case t.ty of { TySum d => [d]; _ => [] }) (neToList s.fields)) (slots c)

||| Cells with every sum nested in an arm before the sum that holds it, so each arm's composite is created after the
||| inner sum's domain it holds (the checker refuses a sum holding itself, GZ0243; the walk is bounded by the number of
||| cells all the same).
export
innerFirst : List (SumCell r) -> List (SumCell r)
innerFirst cs = visitAll (length cs) [] cs
  where
    has : List (SumCell r) -> Slot r KSum -> Bool
    has done d = any (\x => x.sumSlot == d) done
    cellsOf : List (Slot r KSum) -> List (SumCell r)
    cellsOf ds = filter (\x => any (== x.sumSlot) ds) cs
    mutual
      visit : Nat -> List (SumCell r) -> SumCell r -> List (SumCell r)
      visit Z done c = if has done c.sumSlot then done else done ++ [c]
      visit (S k) done c =
        if has done c.sumSlot then done
          else let done' = visitAll k done (cellsOf (heldSums c)) in
               if has done' c.sumSlot then done' else done' ++ [c]
      visitAll : Nat -> List (SumCell r) -> List (SumCell r) -> List (SumCell r)
      visitAll _ done [] = done
      visitAll k done (c :: rest) = visitAll k (visit k done c) rest

||| Every sum cell of a catalogue, each sum nested in an arm before the sum holding it (innerFirst).
export
sumCells : SqlNames -> (s : CheckedSchema) -> Outcome (List (SumCell (rosterOf (envOf s))))
sumCells ns s =
  mapOutcome innerFirst $ gatherAll (\d => sumCellOf ns (spellerOf (rosterNames (envOf s))) d.declSlot (declName (envOf s) d) (declName (envOf s) (sumTags s d))
                     (sumArmFields s d))
    (declarations (envOf s) KSum)

-- Spelling the terms ------------------------------------------------------------------------------------------------

ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalSql f)

-- The cell of the sum a term is typed by, and the arm it names (the typer admits only declared sums and arms).
cellArm : List (SumCell r) -> ScalarTy r -> (Name -> Bool) -> Outcome (SumCell r, ArmCell r)
cellArm cs (TySum q) named = case findFirst (\c => c.sumSlot == q) cs of
  Found c => case findFirst (named . armHandle) (neToList c.arms) of
    Found a => Done (c, a)
    Missing => ice (Missed (LookupMember MArm (SubjectDecl (MkDeclPath DeclSum c.sum))))
  Missing => ice (Missed (LookupDecl (MkDeclPath DeclSum (slotSpeller.slotName q))))
cellArm _ t _ = ice (Mistyping (TermType (icedTy t) (icedTy t)))

-- A field's position in its arm.
fieldIndex : {0 r : Roster} -> NonEmpty (Name, Typed r) -> (Name -> Bool) -> Lookup Nat
fieldIndex fs named = go 0 (neToList fs)
  where
    go : Nat -> List (Name, Typed r) -> Lookup Nat
    go _ [] = Missing
    go i ((g, _) :: rest) = if named g then Found i else go (S i) rest

||| An arm's tag as a value of the cell's tag: its code, cast to the tags enumeration's domain (`<code>::<tags>`), as
||| every literal of an enumeration is printed (Logical.Sql's sqlLit).
export
tagSql : {0 a : Nat} -> SumCell r -> ArmTag -> SqlExpr a NotNull
tagSql c t = ECast (ELit (LitInt (natToInteger t.code))) (TyNamed c.tagDomain)

||| The tag of a cell: `(cell).c_0`.
export
cellTag : {0 a : Nat} -> SqlExpr a NotNull -> SqlExpr a NotNull
cellTag x = EFieldAccess x tagColumn

||| A field of an arm with fields, by its slot: `(((cell).c_k)[1]).c_i`. Only an arm that holds fields has a slot, so
||| a field read from a fieldless arm (the absent arm v1's cell held as NULLs) is no term this can spell.
export
fieldSql : {0 a : Nat} -> SumCell r -> ArmSlot r -> SqlExpr a NotNull -> (Name -> Bool) -> Outcome (SqlExpr a NotNull)
fieldSql c s x named = case fieldIndex s.fields named of
  Found i => Done (EFieldAccess (ESumArm x s.slot) (cellColumn i))
  Missing => ice (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum c.sum))))

-- A made arm: `ROW(<code>::<tags>, <its array of its one element, every other arm's '{}'>)::<sum>`, each field's term
-- by `argOf`.
makeSql : {0 r : Roster} -> {0 a : Nat} -> SumCell r -> ArmCell r -> (Name -> Outcome (SqlExpr a NotNull)) -> Outcome (SqlExpr a NotNull)
makeSql c own argOf =
  mapOutcome (\vs => ECast (ERow (tagSql c (armTag own) ::: vs)) (TyNamed c.domain)) (gatherAll slotValue (slots c))
  where
    element : ArmSlot r -> Outcome (SqlExpr a NotNull)
    element s = andThen (argOf (fst (neHead s.fields))) (\e0 =>
      mapOutcome (\es => ECast (ERow (e0 ::: es)) (TyNamed s.composite)) (gatherAll (argOf . fst) (neTail s.fields)))
    slotValue : ArmSlot r -> Outcome (SqlExpr a NotNull)
    slotValue s = case own of
      Slotted _ mine => if mine.slot == s.slot
                          then mapOutcome (\e => EArray (TyNamed s.composite) [e]) (element s)
                          else Done (EArray (TyNamed s.composite) [])
      Fieldless _ => Done (EArray (TyNamed s.composite) [])

||| The installation's sum spelling, from its catalogue's sums: a term over a sum the catalogue does not declare is an
||| internal error (the typer admits only declared sums, arms and fields).
export
sumSpelling : SqlNames -> (s : CheckedSchema) -> SumSpelling (rosterOf (envOf s))
sumSpelling ns s =
  let cells = sumCells ns s in
  MkSumSpelling cellTag
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    (\t, h => andThen cells (\cs => andThen (cellArm cs t (\n => n.text == h)) (\(c, arm) => Done (tagSql c (armTag arm)))))
    (\t, x, h, f => andThen cells (\cs => andThen (cellArm cs t (\n => n.text == h)) (\(c, arm) => case arm of
       Slotted _ s => fieldSql c s x (\n => n.text == f)
       Fieldless _ => ice (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum c.sum)))))))
    (\t, h, args => andThen cells (\cs => andThen (cellArm cs t (\n => n.text == h)) (\(c, arm) =>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (\t, h => andThen cells (\cs => andThen (cellArm cs t (== h)) (\(c, arm) => Done (tagSql c (armTag arm)))))
    (\t, x, h, f => andThen cells (\cs => andThen (cellArm cs t (== h)) (\(c, arm) => case arm of
       Slotted _ s => fieldSql c s x (== f)
       Fieldless _ => ice (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum c.sum)))))))
    (\t, h, args => andThen cells (\cs => andThen (cellArm cs t (== h)) (\(c, arm) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
       makeSql c arm (\n => case lookupAssoc n.text args of
         Found e => Done e
         Missing => ice (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum c.sum))))))))
    (\t, h => andThen cells (\cs => mapOutcome (\(c, arm) => case arm of
       Slotted _ s => ArmArray s.slot (neMap fst s.fields)
       Fieldless g => ArmTagOnly (natToInteger g.code) c.tagDomain) (cellArm cs t (\n => n.text == h))))
