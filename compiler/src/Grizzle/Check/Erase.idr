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

-- The delete of every row of a declared erasable link under the group's key: its input one row, projecting the link's
-- declared key columns from the program's parameters positionally (Check.Program reads it as a secondary-key delete).
linkDelete : NonEmpty AttributeDesc -> NonEmpty Name -> Name -> Lookup ChangeDesc
linkDelete groupKey cols rel = case zipHead (neToList groupKey) (neToList cols) of
  Found (h :: hs) =>
    let rule = MkRule [] [] (MkNonEmpty h hs) in
    Found (oneBranch ChangeDelete rel (TuplesExpr (RelRules (MkNonEmpty rule []))) [])
  _ => Missing
  where
    zipHead : List AttributeDesc -> List Name -> Lookup (List ProjectedDesc)
    zipHead [] [] = Found []
    zipHead (g :: gs) (c :: cs) =
      mapLookup (MkProjected c (HeadTerm (ExprParam g.name)) ::) (zipHead gs cs)
    zipHead _ _ = Missing

-- Every member of the group `g` among the installation's relations.
membersOf : Name -> List SchemaDesc -> List RelationDesc
membersOf g = concatMap (\s => filter (\r => case baseOf r of { Found (_, m) => under g m; Missing => False }) s.relations)

-- Every valid declared erasable link of the group `g` across the installation's layers: base relation outside `g`,
-- matching the group key's arity, every named column present on the relation, deduplicated by relation name.
-- Malformed links are skipped here and refused at their constraint by Check.Catalogue.
linksOf : Name -> NonEmpty AttributeDesc -> List SchemaDesc -> List (Name, NonEmpty Name)
linksOf g groupKey schemas = dedup [] (concatMap (\s => concatMap one s.constraints) schemas)
  where
    keyLen : Nat
    keyLen = length (neToList groupKey)

    baseRel : Name -> Lookup (WriteModeDesc, List Name)
    baseRel n = case findFirst (\r => r.name.text == n.text) (concatMap (.relations) schemas) of
      Found r => case r.definition of
        DefinitionBase _ m attrs => Found (m, map (.name) (neToList attrs))
        _ => Missing
      Missing => Missing

    one : ConstraintDesc -> List (Name, NonEmpty Name)
    one c = case c.rule of
      RuleErasableLink lg rel cols =>
        if lg.text /= g.text then []
        else if length (neToList cols) /= keyLen then []
        else case baseRel rel of
          Found (m, attrs) =>
            if under g m || not (all (\col => any (\a => a.text == col.text) attrs) (neToList cols))
              then []
              else [(rel, cols)]
          Missing => []
      _ => []

    dedup : List String -> List (Name, NonEmpty Name) -> List (Name, NonEmpty Name)
    dedup _ [] = []
    dedup seen ((r, cs) :: rest) =
      if elem r.text seen then dedup seen rest else (r, cs) :: dedup (r.text :: seen) rest

-- What one erasable group adds to its layer: its program, `by`'s policies on its members and links (every row), and
-- the program's name among `by`'s updates.
record Added where
  constructor MkAdded
  program : UpdateProgramDesc
  policies : List PolicyDesc
  by : Name

addedOf : List SchemaDesc -> LockGroupDesc -> Lookup Added
addedOf all g = case g.retention of
  RetentionKept => Missing
  RetentionErasable _ by =>
    let ms = membersOf g.name all
        ls = linksOf g.name g.key all
        targets = map (.name) ms ++ map fst ls in
    case (eraseName g.name, targets) of
      (Found n, _ :: _) => case (everyMember ms, everyLink ls) of
        (Found mcs, Found lcs) => case mcs ++ lcs of
          (c :: cs) =>
            let params = map (\a => MkParam a.name (ParamScalar a.type)) (neToList g.key) in
            Found (MkAdded (oneStratumProgram n ModeCall params (MkNonEmpty c cs) [] [] [])
                           (map (\t => MkPolicy by t PolicyAll) targets) by)
          [] => Missing
        _ => Missing
      _ => Missing
  where
    everyMember : List RelationDesc -> Lookup (List ChangeDesc)
    everyMember [] = Found []
    everyMember (r :: rs) = case (memberDelete g.key r, everyMember rs) of
      (Found c, Found cs) => Found (c :: cs)
      _ => Missing

    everyLink : List (Name, NonEmpty Name) -> Lookup (List ChangeDesc)
    everyLink [] = Found []
    everyLink ((r, cols) :: rs) = case (linkDelete g.key cols r, everyLink rs) of
      (Found c, Found cs) => Found (c :: cs)
      _ => Missing

-- A layer with its groups' erase programs and policies added, and every principal of the layer named as an eraser of
-- any layer's erasable group granted those erase programs among its updates. `seenPolicies` threads every already-declared
-- or already-synthesized `(principal, relation)` pair across layers so multi-layer schemas never emit a duplicate policy.
expandLayer : List SchemaDesc -> List Added -> List (String, String) -> SchemaDesc -> (List (String, String), SchemaDesc)
expandLayer all allAdds seenPolicies s =
  let adds = concatMap (\g => case addedOf all g of { Found a => [a]; Missing => [] }) s.lockGroups
      (seen', addedPolicies) = dedupPolicies seenPolicies (concatMap (.policies) adds) in
  ( seen'
  , { updatePrograms := s.updatePrograms ++ map (.program) adds
    , policies := s.policies ++ addedPolicies
    , principals := map (grant allAdds) s.principals } s )
  where
    dedupPolicies : List (String, String) -> List PolicyDesc -> (List (String, String), List PolicyDesc)
    dedupPolicies seen [] = (seen, [])
    dedupPolicies seen (p :: ps) =
      let k = (p.principal.text, p.relation.text) in
      if elem k seen then dedupPolicies seen ps
      else let (seen', rest) = dedupPolicies (k :: seen) ps in (seen', p :: rest)
    grant : List Added -> PrincipalDesc -> PrincipalDesc
    grant adds p =
      let extra = filter (\n => not (any (\u => u.text == n.text) p.updates))
                    (map (\a => a.program.name) (filter (\a => a.by.text == p.name.text) adds)) in
      { updates := p.updates ++ extra } p

||| The description's layers with every erasable group's erase program added to the group's layer.
export
expandErasures : NonEmpty SchemaDesc -> NonEmpty SchemaDesc
expandErasures ls =
  let all = neToList ls
      allAdds = concatMap (\s => concatMap (\g => case addedOf all g of { Found a => [a]; Missing => [] }) s.lockGroups) all
      -- a write admission reaches no row of its relation, so it is no policy the eraser already holds over it
      reaching = \s => filter (\p => case p.rows of { PolicyAdmitsWrites _ => False; _ => True }) s.policies
      initialSeen = concatMap (\s => map (\p => (p.principal.text, p.relation.text)) (reaching s)) all
      MkNonEmpty s0 ss = ls
      (seen1, s0') = expandLayer all allAdds initialSeen s0 in
  MkNonEmpty s0' (expandRest all allAdds seen1 ss)
  where
    expandRest : List SchemaDesc -> List Added -> List (String, String) -> List SchemaDesc -> List SchemaDesc
    expandRest _ _ _ [] = []
    expandRest all allAdds seen (x :: xs) =
      let (seen', x') = expandLayer all allAdds seen x in
      x' :: expandRest all allAdds seen' xs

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
