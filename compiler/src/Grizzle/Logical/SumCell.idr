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
import Grizzle.Sql.Print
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

||| One distinct physical array slot in a sum's cell composite (`c__<k> <composite>[]`), possibly shared across
||| multiple arms whose fields resolve to the same base SQL types.
public export
record CellSlot where
  constructor MkCellSlot
  slot       : SqlIdent
  composite  : QualIdent
  fieldTypes : NonEmpty SqlType

||| An arm with fields: its slot in the cell (`c_<k>`, k from 1), that slot's composite, and the arm's fields in
||| declared order, field i at `c_<i>` of the composite.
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
||| tags enumeration's domain (the tag's type), its distinct physical array slots (`cellSlots`, in composite column
||| order `c__1 .. c__M`), and its arms (in codebook code order when fitting an installed cell, or the enumeration's
||| order on a fresh install).
public export
record SumCell (0 r : Roster) where
  constructor MkSumCell
  sumSlot : Slot r KSum
  sum : QualName
  domain : QualIdent
  composite : QualIdent
  tagDomain : QualIdent
  cellSlots : List CellSlot
  arms : NonEmpty (ArmCell r)

||| Every slotted arm's binding (one per arm with fields; multiple arms may share one physical `CellSlot`).
export
slots : {0 r : Roster} -> SumCell r -> List (ArmSlot r)
slots c = concatMap one (neToList c.arms)
  where
    one : ArmCell r -> List (ArmSlot r)
    one (Fieldless _) = []
    one (Slotted _ s) = [s]

||| For each physical slot in `c.cellSlots`, the arm handle names bound to that slot (in `c.arms` order).
export
wireSlotsOf : {0 r : Roster} -> SumCell r -> List (List Name)
wireSlotsOf c = map (\cs => concatMap (matches cs.slot) (neToList c.arms)) c.cellSlots
  where
    matches : SqlIdent -> ArmCell r -> List Name
    matches _ (Fieldless _) = []
    matches sl (Slotted t a) = if a.slot == sl then [t.handle] else []

||| Lookup an arm's assigned physical cell slot (`c__k`) across a list of `SumCell`s.
export
sumSlotLookup : {0 r : Roster} -> List (SumCell r) -> QualName -> List Char -> Lookup SqlIdent
sumSlotLookup cs q handle = case findFirst (\c => c.sum == q) cs of
  Missing => Missing
  Found c => case findFirst (\a => unpack (armHandle a).text == handle) (neToList c.arms) of
    Found (Slotted _ s) => Found s.slot
    _ => Missing

-- A content-named internals composite, its content the lines that decide its attributes (its kind, the sum's layer
-- and name, the arm's tag, each field's name and type spelling).
composite : RootName -> List Bytes -> QualIdent
composite root lines =
  spellIn (InternalsSchema root) (Content CompositeType (contentOf CompositeType (foldr concatBytes (bytesFromUtf8 "") lines)))

fieldLines : RosterSpell r -> List (Name, Typed r) -> List Bytes
fieldLines sp fs = map (\(f, t) => bytesFromUtf8 (f.text ++ "\t" ++ spellingText (spellIn sp t.ty) ++ "\n")) fs

||| The base PostgreSQL type stored in an arm composite attribute for a declared field type (resolving refinement types
||| to their base type, matching `Ddl.Objects.resolve`).
export
sumFieldSqlType : (s : CheckedSchema) -> SqlNames -> ScalarTy (rosterOf (envOf s)) -> SqlType
sumFieldSqlType s ns (TyRefinement sl) =
  sqlTypeOf (spellerOf (rosterNames (envOf s))) ns (refinementBaseTy s (MkDecl sl))
sumFieldSqlType s ns t =
  sqlTypeOf (spellerOf (rosterNames (envOf s))) ns t

||| The cell of a sum declared with `tags` and `arms`, its names under `ns`: each arm's tag holds its value's live code
||| from the codebook (`ns.enumCode`). When the sum is already installed (`ns.priorSum q`), keeps the installed cell
||| composite and every existing arm's slot, assigning any new fieldless arm as `Fieldless` and any new payload arm to
||| an existing physical slot whose base column types match (preserving the installed composite OID and arity online);
||| otherwise lays out a fresh cell composite with one slot per arm with fields.
export
sumCellOf : (s : CheckedSchema) -> SqlNames -> Slot (rosterOf (envOf s)) KSum -> QualName -> QualName
         -> NonEmpty (Name, List (Name, Typed (rosterOf (envOf s)))) -> Outcome (SumCell (rosterOf (envOf s)))
sumCellOf s ns sl q tags armsNe@(MkNonEmpty a0 as) =
  let sp = spellerOf (rosterNames (envOf s)) in
  andThen (tagArm a0) (\ta0 =>
  andThen (gatherAll tagArm as) (\tas =>
    case fitPrior (ns.priorSum q) (MkNonEmpty ta0 tas) of
      Just fitted => Done fitted
      Nothing => freshCell sp (MkNonEmpty ta0 tas)))
  where
    fieldTy : Typed (rosterOf (envOf s)) -> SqlType
    fieldTy t = sumFieldSqlType s ns t.ty

    logicalNamedType : QualName -> QualIdent
    logicalNamedType qn = case (identName (schemaText qn.schema), identName qn.name.userNameText) of
      (IsIdentName l, IsIdentName n) => spellIn (UserSchema l) (UserRelation n)
      _ => ns.namedType qn

    logicalFieldTy : Typed (rosterOf (envOf s)) -> SqlType
    logicalFieldTy t = sumFieldSqlType s ({ namedType := logicalNamedType } ns) t.ty

    tagOf : Name -> Outcome ArmTag
    tagOf h = case ns.enumCode tags h.text of
      Found n => Done (MkArmTag h n)
      Missing => Internal (MkIce InLogicalSql (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration tags)))))

    tagArm : (Name, List (Name, Typed (rosterOf (envOf s)))) -> Outcome (ArmTag, List (Name, Typed (rosterOf (envOf s))))
    tagArm (h, fs) = mapOutcome (\t => (t, fs)) (tagOf h)

    traverseMaybe : (a -> Maybe b) -> List a -> Maybe (List b)
    traverseMaybe _ [] = Just []
    traverseMaybe f (x :: xs) = case (f x, traverseMaybe f xs) of
      (Just y, Just ys) => Just (y :: ys)
      _ => Nothing

    -- An arm of the prior layout keeps its slot where its fields' base types are still that slot's columns (or stays
    -- fieldless); a new arm is fieldless or takes the first prior slot of its fields' base types. Base types alone
    -- decide the fit: a slot's composite holds base types by position, never a field's name or its refinement, and
    -- each arm's refinements and its own check stand under its own tag in the sum's `arms` CHECK, so arms sharing a
    -- slot are each checked as declared. Whether the fitted declaration may replace the installed one online is the
    -- drafter's question (`Migrate.Draft.isStrictlyWideningSumCheck`: every installed arm's branch unchanged).
    fitArm : PriorSumLayout -> (ArmTag, List (Name, Typed (rosterOf (envOf s)))) -> Maybe (ArmCell (rosterOf (envOf s)))
    fitArm prior (t, fs) = case findFirst (\(c, _) => c == t.code) prior.armSlots of
      Found (_, Nothing) => case fs of
        [] => Just (Fieldless t)
        _ => Nothing
      Found (_, Just oldSlot) => case (fs, findFirst (\ps => ps.slot == oldSlot) prior.slots) of
        (f :: fsRest, Found pSlot) =>
          let curTypes = map (unpack . printType . logicalFieldTy . snd) (f :: fsRest) in
          if curTypes == pSlot.colTypes
            then Just (Slotted t (MkArmSlot pSlot.slot pSlot.composite (MkNonEmpty f fsRest)))
            else Nothing
        _ => Nothing
      Missing => case fs of
        [] => Just (Fieldless t)
        (f :: fsRest) =>
          let curTypes = map (unpack . printType . logicalFieldTy . snd) (f :: fsRest) in
          case findFirst (\ps => ps.colTypes == curTypes) prior.slots of
            Found pSlot => Just (Slotted t (MkArmSlot pSlot.slot pSlot.composite (MkNonEmpty f fsRest)))
            Missing => Nothing

    buildPriorCellSlot : List (ArmCell (rosterOf (envOf s))) -> PriorSumSlot -> Maybe CellSlot
    buildPriorCellSlot armCells pSlot = case findFirst (usesSlot pSlot.slot) armCells of
      Found (Slotted _ a) => Just (MkCellSlot pSlot.slot pSlot.composite (neMap (fieldTy . snd) a.fields))
      _ => Nothing
      where
        usesSlot : SqlIdent -> ArmCell (rosterOf (envOf s)) -> Bool
        usesSlot target (Slotted _ a) = a.slot == target
        usesSlot _ (Fieldless _) = False

    -- The cell fitted to the installed layout: the prior's composite and slots, the prior's arms in their installed
    -- order, then the new arms by code (wherever the declaration states them). It is not the fresh cell of the same
    -- declaration (`freshCell`: arms in declared order, a slot each), so an installation that expanded a sum online
    -- and one installed fresh hold different cell composites and `arms` CHECKs over the same values; a redraft over
    -- the fitted layout fits it again unchanged.
    fitPrior : Lookup PriorSumLayout -> NonEmpty (ArmTag, List (Name, Typed (rosterOf (envOf s)))) -> Maybe (SumCell (rosterOf (envOf s)))
    fitPrior Missing _ = Nothing
    fitPrior (Found prior) tagged =
      let taggedList = neToList tagged
          keepsAllOld = all (\(c, _) => any (\(t, _) => t.code == c) taggedList) prior.armSlots in
      if not keepsAllOld then Nothing
      else case traverseMaybe (fitArm prior) taggedList of
        Nothing => Nothing
        Just armList =>
          let priorArms = concatMap (\(c, _) => case findFirst (\a => (armTag a).code == c) armList of
                                                  Found a => [a]
                                                  Missing => []) prior.armSlots
              newArms = sortBy (\a, b => compare (armTag a).code (armTag b).code)
                               (filter (\a => not (any (\(c, _) => c == (armTag a).code) prior.armSlots)) armList)
              orderedArms = priorArms ++ newArms in
          case (orderedArms, traverseMaybe (buildPriorCellSlot orderedArms) prior.slots) of
            (c0 :: cs, Just cSlots) =>
              Just (MkSumCell sl q (namedType ns q) prior.cell (namedType ns tags) cSlots (MkNonEmpty c0 cs))
            _ => Nothing

    freshCell : RosterSpell (rosterOf (envOf s)) -> NonEmpty (ArmTag, List (Name, Typed (rosterOf (envOf s)))) -> Outcome (SumCell (rosterOf (envOf s)))
    freshCell sp (MkNonEmpty (t0, f0) rest) =
      let head = bytesFromUtf8 (schemaText q.schema ++ "\n" ++ q.name.userNameText ++ "\n")
          body = bytesFromUtf8 "sum\n" :: head :: bytesFromUtf8 ("tags\t" ++ schemaText tags.schema ++ "\t" ++ tags.name.userNameText ++ "\n")
                 :: concatMap (\(h, fs) => bytesFromUtf8 ("arm\t" ++ h.text ++ "\n") :: fieldLines sp fs) (a0 :: as)
          (c0, cs0, k1) = buildArm head 1 (t0, f0)
          (csRest, cSlotsRest) = buildRest head k1 rest in
      Done (MkSumCell sl q (namedType ns q) (composite ns.root body) (namedType ns tags) (cs0 ++ cSlotsRest) (MkNonEmpty c0 csRest))
      where
        buildArm : Bytes -> Nat -> (ArmTag, List (Name, Typed (rosterOf (envOf s)))) -> (ArmCell (rosterOf (envOf s)), List CellSlot, Nat)
        buildArm _ k (t, []) = (Fieldless t, [], k)
        buildArm head k (t, f :: fs) =
          let body = bytesFromUtf8 "sum-arm\n" :: head :: bytesFromUtf8 (t.handle.text ++ "\n") :: fieldLines sp (f :: fs)
              col = cellColumn k
              comp = composite ns.root body
              neFields = MkNonEmpty f fs in
          (Slotted t (MkArmSlot col comp neFields), [MkCellSlot col comp (neMap (fieldTy . snd) neFields)], S k)

        buildRest : Bytes -> Nat -> List (ArmTag, List (Name, Typed (rosterOf (envOf s)))) -> (List (ArmCell (rosterOf (envOf s))), List CellSlot)
        buildRest _ _ [] = ([], [])
        buildRest head k (x :: xs) =
          let (c, csl, k') = buildArm head k x
              (moreC, moreSl) = buildRest head k' xs in
          (c :: moreC, csl ++ moreSl)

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
  mapOutcome innerFirst $ gatherAll (\d => sumCellOf s ns d.declSlot (declName (envOf s) d) (declName (envOf s) (sumTags s d))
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

-- A made arm: `ROW(<code>::<tags>, <its array of its one element, every other slot's '{}'>)::<sum>`, each field's term
-- by `argOf`.
makeSql : {0 r : Roster} -> {0 a : Nat} -> SumCell r -> ArmCell r -> (Name -> Outcome (SqlExpr a NotNull)) -> Outcome (SqlExpr a NotNull)
makeSql c own argOf =
  mapOutcome (\vs => ECast (ERow (tagSql c (armTag own) ::: vs)) (TyNamed c.domain)) (gatherAll slotValue c.cellSlots)
  where
    element : ArmSlot r -> Outcome (SqlExpr a NotNull)
    element s = andThen (argOf (fst (neHead s.fields))) (\e0 =>
      mapOutcome (\es => ECast (ERow (e0 ::: es)) (TyNamed s.composite)) (gatherAll (argOf . fst) (neTail s.fields)))
    slotValue : CellSlot -> Outcome (SqlExpr a NotNull)
    slotValue cs = case own of
      Slotted _ mine => if mine.slot == cs.slot
                          then mapOutcome (\e => EArray (TyNamed cs.composite) [e]) (element mine)
                          else Done (EArray (TyNamed cs.composite) [])
      Fieldless _ => Done (EArray (TyNamed cs.composite) [])

||| The installation's sum spelling, from its catalogue's sums: a term over a sum the catalogue does not declare is an
||| internal error (the typer admits only declared sums, arms and fields).
export
sumSpelling : SqlNames -> (s : CheckedSchema) -> SumSpelling (rosterOf (envOf s))
sumSpelling ns s =
  let cells = sumCells ns s in
  MkSumSpelling cellTag
    (\t, h => andThen cells (\cs => andThen (cellArm cs t (== h)) (\(c, arm) => Done (tagSql c (armTag arm)))))
    (\t, x, h, f => andThen cells (\cs => andThen (cellArm cs t (== h)) (\(c, arm) => case arm of
       Slotted _ s => fieldSql c s x (== f)
       Fieldless _ => ice (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum c.sum)))))))
    (\t, h, args => andThen cells (\cs => andThen (cellArm cs t (== h)) (\(c, arm) =>
       makeSql c arm (\n => case lookupAssoc n.text args of
         Found e => Done e
         Missing => ice (Missed (LookupMember MField (SubjectDecl (MkDeclPath DeclSum c.sum))))))))
    (\t, h => andThen cells (\cs => mapOutcome (\(c, arm) => case arm of
       Slotted g s =>
         let shared = length (filter (\a => case a of { Slotted _ s' => s'.slot == s.slot; Fieldless _ => False }) (neToList c.arms)) > 1
             guard = if shared then Just (natToInteger g.code, c.tagDomain, s.composite) else Nothing in
         ArmArray s.slot guard (neMap fst s.fields)
       Fieldless g => ArmTagOnly (natToInteger g.code) c.tagDomain) (cellArm cs t (\n => n.text == h))))
