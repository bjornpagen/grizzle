module Grizzle.Logical.Crud

import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Scalar.Registry
import Grizzle.Check.Schema
import Grizzle.Check.Access
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Build

%default total

-- Generated programs: every relation a policy grants an operation on gets the programs that operation permits
-- (architecture 2.12), built in the logical IR so they take the one pipeline every declared program takes. A policy
-- over every row grants: a read, `list<R>` (a keyset page in the canonical order, by the primary key) and `get<R>` (one
-- row by its primary key); an insert, `insert<R>` (rows of every attribute the caller writes). A policy restricted by a
-- predicate or to some attributes, and every update or delete policy, is refused at its node (GZ0090) until those
-- generators land, never answered with an unproved program.

||| A generated program and the principals it serves (those whose policy grants it).
public export
record CrudLogical where
  constructor MkCrudLogical
  crudProgram : LogicalProgram
  crudPrincipals : List DeclPath

data Grant = ReadAll | InsertAll

notYet : JsonPath -> String -> Refusal
notYet at c = MkRefusal (InDescription at) (NotImplemented c)

ice : String -> Outcome a
ice m = Internal (MkIce ("Logical.Crud: " ++ m))

allAttributes : Catalog -> String -> List String
allAttributes cat rel = case catalogRelation cat rel of
  Found e => map attributeName (attributes (entryHeading e))
  Missing => []

sameNames : List String -> List String -> Bool
sameNames xs ys = sort xs == sort ys

-- What one policy grants, or its refusal.
grantOf : Catalog -> (String, JsonPath, PolicyDesc) -> Outcome (DeclPath, String, Grant)
grantOf cat (layer, at, MkPolicy pr rel rule) =
  let who = MkDeclPath DeclPrincipal (MkQualName (MkSchemaName layer) (nameText pr))
      r = nameText rel in
  case rule of
    RuleRead (MkNonEmpty a as) PolicyAll =>
      if sameNames (map nameText (a :: as)) (allAttributes cat r)
        then Done (who, r, ReadAll)
        else refuse "generated programs of a read policy over some attributes"
    RuleRead _ (PolicyWhere _) => refuse "generated programs of a read policy restricted by a predicate"
    RuleInsert PolicyAll => Done (who, r, InsertAll)
    RuleInsert (PolicyWhere _) => refuse "generated programs of an insert policy restricted by a predicate"
    RuleUpdate _ _ _ => refuse "generated update programs"
    RuleDelete _ => refuse "generated delete programs"
  where
    refuse : String -> Outcome (DeclPath, String, Grant)
    refuse c = Refused (MkNonEmpty (notYet at c) [])

-- The principals of each relation's grant, by relation.
grouped : Grant -> List (DeclPath, String, Grant) -> List (String, List DeclPath)
grouped g gs = mapToList (foldl add emptyMap gs)
  where
    isGrant : Grant -> Bool
    isGrant ReadAll = case g of
      ReadAll => True
      InsertAll => False
    isGrant InsertAll = case g of
      InsertAll => True
      ReadAll => False
    add : TotalMap String (List DeclPath) -> (DeclPath, String, Grant) -> TotalMap String (List DeclPath)
    add m (who, rel, g') = if isGrant g' then insertWithMap (++) rel [who] m else m

layerOfHeading : Heading -> String
layerOfHeading h = schemaText (schema (relation h))

programAtLayer : DeclKind -> Heading -> String -> DeclPath
programAtLayer k h verb = MkDeclPath k (MkQualName (MkSchemaName (layerOfHeading h)) (verb ++ qualText (relation h)))

primaryKey : RelEntry -> List Nat
primaryKey e = case entryKeys e of
  MkNonEmpty (MkNonEmpty k ks) _ => k :: ks

-- The whole relation as one region (its rows as a set).
wholeRelation : (e : RelEntry) -> Outcome (Rel [] [] (entryHeading e))
wholeRelation (MkRelEntry hd _ ks _ _ _) =
  Done (mkJoin hd (AtomsSnoc AtomsNil (AtomRel (MkRelRef (relation hd) hd ks))) [] (identityProj {ctx = []} hd) SetHead)

listProgram : RelEntry -> Outcome LogicalProgram
listProgram e@(MkRelEntry hd _ _ _ _ at) =
  let byKey = ByColumns (map (\k => (k, Asc)) (primaryKey e)) in
  mapOutcome (\r => ReadLogical (MkReadIR (programAtLayer DeclQuery hd "list") at Many []
      (OutNode hd []) (MkNestedPlan r byKey NoChildren) (Paged PageKeyset)))
    (andThen (wholeRelation e) (orderedRoot byKey))

-- `attribute = parameter` for each primary key attribute (the parameter named as the attribute).
keyEqualities : (hd : Heading) -> List Nat -> Outcome (List (Expr [hd] TyBool), List ParamSpec)
keyEqualities _ [] = Done ([], [])
keyEqualities hd (k :: ks) = andThen (keyEqualities hd ks) (\(es, ps) => case lookupColAt hd k of
  ColMissing => ice "a key position outside its heading"
  ColFound t c =>
    let n = nameAt k (attributes hd) in
    case applyFn (FnCompare CmpEq t) [MkAnyExpr t (ECol (MkRowIx Z Refl) c), MkAnyExpr t (EParam n t)] of
      Found eq => case asTyped TyBool eq of
        IsTyped b => Done (b :: es, ScalarParam n t :: ps)
        NotTyped _ => ice "an equality not of bool type"
      Missing => ice ("no equality at the type of " ++ n))
  where
    nameAt : Nat -> List Attribute -> String
    nameAt _ [] = ""
    nameAt Z (f :: _) = attributeName f
    nameAt (S m) (_ :: fs) = nameAt m fs

getProgram : RelEntry -> Outcome LogicalProgram
getProgram e@(MkRelEntry hd _ ks _ _ at) =
  andThen (keyEqualities hd (primaryKey e)) (\(sel, ps) =>
      let r0 = mkJoin hd (AtomsSnoc AtomsNil (AtomRel (MkRelRef (relation hd) hd ks))) sel (identityProj {ctx = []} hd) SetHead in
      mapOutcome (\r => ReadLogical (MkReadIR (programAtLayer DeclQuery hd "get") at One ps
        (OutNode hd []) (MkNestedPlan r ByResultKey NoChildren) Unpaged)) (orderedRoot ByResultKey r0))

insertProgram : Catalog -> RelEntry -> Outcome LogicalProgram
insertProgram cat (MkRelEntry hd modes ks _ _ at) =
  let rel = qualText (relation hd)
      op = changeOpOf cat rel ChangeInsert in
  andThen (headingNamed (MkQualName (MkSchemaName (layerOfHeading hd)) (rel ++ "Rows")) (filter callerWritten (attributes hd)))
    (\hin =>
      let input = mkJoin hin (AtomsSnoc AtomsNil (AtomRows "rows" hin)) [] (identityProj {ctx = []} hin) BagHead in
      mapOutcome (\asg => WriteLogical (MkWriteIR (programAtLayer DeclUpdateProgram hd "insert") at CallMode
          [RowsParam "rows" hin] [MkStratum (MkChange op hd (MkRelRef (relation hd) hd ks) hin input [] asg) []] []))
        (assignmentOf op modes hin (attributes hd)))
  where
    -- Whether the caller writes the attribute (every attribute of the input rows, nothing the database fills).
    callerWritten : Attribute -> Bool
    callerWritten f = case lookupMap (attributeName f) modes of
      Found md => callerWrites md
      Missing => False

entryOf : Catalog -> String -> Outcome RelEntry
entryOf cat r = case catalogRelation cat r of
  Found e => Done e
  Missing => ice ("relation " ++ r ++ " is not in the catalogue")

-- Every name of the one namespace of relations and programs an author declared, at its node.
authorNames : SemanticDesc -> List (String, JsonPath)
authorNames (MkSemanticDesc _ (MkNonEmpty s0 ss)) = concatMap layer (indexed (s0 :: ss))
  where
    layer : (Nat, SchemaDesc) -> List (String, JsonPath)
    layer (si, sd) =
      map (\(i, r) => (nameText r.name, declAt si "relations" i)) (indexed sd.relations)
      ++ map (\(i, q) => (nameText q.name, declAt si "queries" i)) (indexed sd.queries)
      ++ map (\(i, w) => (nameText w.name, declAt si "updatePrograms" i)) (indexed sd.updatePrograms)

-- A generated program's name an author declared too: refused at the author's node, never overwritten or renamed.
collisions : SemanticDesc -> List (DeclPath, CrudLogical) -> List Refusal
collisions desc generated =
  let names = map (\(MkDeclPath _ q, _) => qualText q) generated in
  map (\(n, at) => MkRefusal (InDescription at) (ReservedName n GeneratedProgram))
    (filter (\(n, _) => elem n names) (authorNames desc))

||| The programs every policy grants, with the principals each serves.
export
synthesizeCrud : CheckedSchema -> CheckedPolicies -> Outcome (List (DeclPath, CrudLogical))
synthesizeCrud cs _ =
  let desc = checkedDesc cs in
  andThen (catalogOf desc) (\cat =>
    andThen (gatherAll (grantOf cat) (policyNodes desc)) (\gs =>
      andThen (gatherAll (reads cat) (grouped ReadAll gs)) (\rs =>
        andThen (gatherAll (inserts cat) (grouped InsertAll gs)) (\is =>
          let generated = map (\c => (programPath (crudProgram c), c)) (concat rs ++ is) in
          case collisions desc generated of
            [] => Done generated
            (x :: xs) => Refused (MkNonEmpty x xs)))))
  where
    reads : Catalog -> (String, List DeclPath) -> Outcome (List CrudLogical)
    reads cat (r, who) = andThen (entryOf cat r) (\e =>
      mapOutcome (\(l, g) => [MkCrudLogical l who, MkCrudLogical g who]) (both (listProgram e) (getProgram e)))
    inserts : Catalog -> (String, List DeclPath) -> Outcome CrudLogical
    inserts cat (r, who) = andThen (entryOf cat r) (\e => mapOutcome (\p => MkCrudLogical p who) (insertProgram cat e))

||| The generated programs added to the set (they then take the one pipeline).
export
withCrud : LogicalSet -> List (DeclPath, CrudLogical) -> LogicalSet
withCrud s ps = addPrograms (map (\(_, MkCrudLogical p who) => (p, who)) ps) s
