||| Grizzle.Check.Erase: every erasable lock group's one erase program, generated (N-KEYS's erasure, step b2; Bjorn's
||| ruling 2026-12-14). An erasable group G of layer L, keyed by (k1 .. kn) and erased by the principal `by`, gets in L
|||
|||   erase<G>(k1 .. kn)   an update program of `by`, one change per member of G: delete every row of the member under
|||                        (k1 .. kn), a delete under a key (Logical.Write's DeleteUnderOp: one statement seeking the
|||                        member's key index by its lead), children before parents (Check.Program's change order)
|||
||| and, for `by`, a delete policy on each member (every row: the program deletes at its key alone). A member of G is a
||| base relation written under it (mutable, or clocked under it): Check.Catalogue refuses every relation holding G's
||| identity that is not one (GZ0408), so a member's rows are all of G's rows. The program is the only delete of an
||| insert-only member: Check.Program admits a delete of an insert-only relation in exactly the erase program of the
||| group the relation is clocked under (`erasesMember`). An author's program of the same name collides with it and is
||| refused by name, so no author writes one.
module Grizzle.Check.Erase

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Desc.Ast

%default total

||| The erase program's name of a group: `erase` and the group's name.
export
eraseName : Name -> Lookup Name
eraseName g = case mkName ("erase" ++ g.text) of
  IsName n => Found n
  EmptyName => Missing

-- A relation's base key and write mode, when it is a base relation.
baseOf : RelationDesc -> Lookup (NonEmpty Name, WriteModeDesc)
baseOf r = case r.definition of
  DefinitionBase key mode _ => Found (key, mode)
  _ => Missing

-- Whether a write mode writes under the group named `g`.
under : Name -> WriteModeDesc -> Bool
under g (WriteMutable h) = h.text == g.text
under g (WriteInsertOnly (ClockUnderGroup h)) = h.text == g.text
under _ (WriteInsertOnly ClockOwnRows) = False

-- The delete of every row of a member under the group's key: its input one row, the program's parameters as the
-- group's key columns, which lead the member's key (Check.Program reads it as a delete under that lead).
memberDelete : NonEmpty AttributeDesc -> RelationDesc -> Lookup ChangeDesc
memberDelete groupKey r = case baseOf r of
  Found _ =>
    let head = neMap (\g => MkProjected g.name (HeadTerm (ExprParam g.name))) groupKey
        rule = MkRule [] [] head in
    Found (oneBranch ChangeDelete r.name (TuplesExpr (RelRules (MkNonEmpty rule []))) [])
  Missing => Missing

-- Every member of the group `g` among the installation's relations.
membersOf : Name -> List SchemaDesc -> List RelationDesc
membersOf g = concatMap (\s => filter (\r => case baseOf r of { Found (_, m) => under g m; Missing => False }) s.relations)

-- What one erasable group adds to its layer: its program, `by`'s policies on its members (every row), and the program's
-- name among `by`'s updates.
record Added where
  constructor MkAdded
  program : UpdateProgramDesc
  policies : List PolicyDesc
  by : Name

addedOf : List SchemaDesc -> LockGroupDesc -> Lookup Added
addedOf all g = case g.retention of
  RetentionKept => Missing
  RetentionErasable _ by => case (eraseName g.name, membersOf g.name all) of
    (Found n, ms@(_ :: _)) => case everyDelete ms of
      Found (c :: cs) =>
        let params = map (\a => MkParam a.name (ParamScalar a.type)) (neToList g.key) in
        Found (MkAdded (oneStratumProgram n ModeCall params (MkNonEmpty c cs) [] [] [])
                       (map (\m => MkPolicy by m.name PolicyAll) ms) by)
      _ => Missing
    _ => Missing
  where
    everyDelete : List RelationDesc -> Lookup (List ChangeDesc)
    everyDelete [] = Found []
    everyDelete (r :: rs) = case (memberDelete g.key r, everyDelete rs) of
      (Found c, Found cs) => Found (c :: cs)
      _ => Missing

-- A layer with its groups' erase programs, policies and grants added (a principal of the layer named `by` gains each
-- program among its updates).
expandLayer : List SchemaDesc -> SchemaDesc -> SchemaDesc
expandLayer all s =
  let adds = concatMap (\g => case addedOf all g of { Found a => [a]; Missing => [] }) s.lockGroups in
  { updatePrograms := s.updatePrograms ++ map (.program) adds
  , policies := s.policies ++ filter (not . declared) (concatMap (.policies) adds)
  , principals := map (grant adds) s.principals } s
  where
    -- a policy of `by` over a member the layer already states: its rows stand, and the erase program deletes under them
    declared : PolicyDesc -> Bool
    declared p = any (\q => q.principal.text == p.principal.text && q.relation.text == p.relation.text) s.policies
    grant : List Added -> PrincipalDesc -> PrincipalDesc
    grant adds p = { updates := p.updates ++ map (\a => a.program.name) (filter (\a => a.by.text == p.name.text) adds) } p

||| The description's layers with every erasable group's erase program added to the group's layer.
export
expandErasures : NonEmpty SchemaDesc -> NonEmpty SchemaDesc
expandErasures ls = neMap (expandLayer (neToList ls)) ls

||| The erase programs' exports: each beside its group's own export, in the group's module.
export
eraseExports : NonEmpty SchemaDesc -> List Export -> List Export
eraseExports ls es = concatMap one es
  where
    erasable : Name -> Bool
    erasable n = any (\s => any (\g => g.name.text == n.text && isErasable g.retention) s.lockGroups) (neToList ls)
      where
        isErasable : RetentionDesc -> Bool
        isErasable RetentionKept = False
        isErasable (RetentionErasable _ _) = True
    one : Export -> List Export
    one e = case e.kind of
      DeclLockGroup => if erasable e.name
        then case eraseName e.name of
          Found n => [MkExport DeclUpdateProgram Refl n e.modulePath n]
          Missing => []
        else []
      _ => []

||| How many delete policies an erasable group of the installation's layers `all` adds with its erase program (Found, in
||| the order expandLayer appends them), or Missing where it adds no program.
export
addedPolicies : List SchemaDesc -> LockGroupDesc -> Lookup Nat
addedPolicies all g = mapLookup (\a => length a.policies) (addedOf all g)
