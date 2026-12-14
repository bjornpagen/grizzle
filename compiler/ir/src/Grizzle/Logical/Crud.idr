module Grizzle.Logical.Crud

import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Scalar.Registry
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Check.Catalogue
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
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

ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalCrud f)

sameNames : List String -> List String -> Bool
sameNames xs ys = sort xs == sort ys

-- What one checked policy grants, or its refusal at its principal's node.
grantOf : {s : CheckedSchema} -> SomePolicy s -> Outcome (DeclPath, String, Grant)
grantOf p =
  let who = declPath p.principal
      r = (declName p.relation).name
      at = Check.Catalogue.declAt p.principal
      refuse : String -> Outcome (DeclPath, String, Grant)
      refuse c = Refused (MkNonEmpty (notYet at c) [])
      every : List String
      every = map columnName (neToList (columns p.relation))
      grant : PolicyRule s p.principal p.relation o -> Outcome (DeclPath, String, Grant)
      grant (ReadRule cs rows) = case rowsView rows of
        AllOf => if sameNames (map columnName (neToList cs)) every then Done (who, r, ReadAll)
                 else refuse "generated programs of a read policy over some attributes"
        Restricted _ _ _ => refuse "generated programs of a read policy restricted by a predicate"
      grant (InsertRule rows) = case rowsView rows of
        AllOf => Done (who, r, InsertAll)
        Restricted _ _ _ => refuse "generated programs of an insert policy restricted by a predicate"
      grant (UpdateRule _ _ _) = refuse "generated update programs"
      grant (DeleteRule _) = refuse "generated delete programs" in
  grant (policyRule p.policy)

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

primaryPositions : (r : Decl s DeclRelation) -> List Nat
primaryPositions r = map columnPos (neToList (primaryKey r))

-- The whole relation as one region (its rows as a set).
wholeRelation : (r : Decl s DeclRelation) -> Rel [] [] (heading r)
wholeRelation r =
  mkJoin (heading r) (AtomsSnoc AtomsNil (AtomRel (relRef r))) [] (identityProj {ctx = []} (heading r)) SetHead

listProgram : (r : Decl s DeclRelation) -> Outcome LogicalProgram
listProgram r = andThen (keyOrder (primaryPositions r)) (\cols =>
  let byKey = ByColumns cols in
  mapOutcome (\x => ReadLogical (MkReadIR (programAtLayer DeclQuery (heading r) "list") (Check.Catalogue.declAt r) Many []
      (OutNode (heading r) []) (MkNestedPlan x byKey NoChildren) (Paged PageKeyset)))
    (orderedRoot byKey (wholeRelation r)))
  where
    col : Nat -> Outcome (ColOrder (heading r))
    col p = case lookupColAt (heading r) p of
      ColFound _ c => Done (MkColOrder c Asc)
      ColMissing => ice (PastItsEnd MColumn (SubjectRelation (declName r)))
    keyOrder : List Nat -> Outcome (NonEmpty (ColOrder (heading r)))
    keyOrder [] = ice (WasEmpty (EmptyOf MAttribute) (SubjectRelation (declName r)))
    keyOrder (p :: ps) = andThen (col p) (\c => mapOutcome (MkNonEmpty c) (gatherAll col ps))

-- `attribute = parameter` for each primary key attribute (the parameter named as the attribute).
keyEqualities : (hd : Heading) -> List Nat -> Outcome (List (Expr [hd] TyBool), List ParamSpec)
keyEqualities _ [] = Done ([], [])
keyEqualities hd (k :: ks) = andThen (keyEqualities hd ks) (\(es, ps) => case lookupColAt hd k of
  ColMissing => ice (PastItsEnd MColumn (SubjectRelation hd.relation))
  ColFound t c =>
    let n = nameAt k (attributes hd) in
    case applyFn (FnCompare CmpEq t) [MkAnyExpr t (ECol (MkRowIx Z Refl) c), MkAnyExpr t (EParam n t)] of
      Found eq => case asTyped TyBool eq of
        IsTyped b => Done (b :: es, ScalarParam n t :: ps)
        NotTyped found => ice (Mistyping (NotBool (spellTy found)))
      Missing => ice (Missed (LookupEquality (spellTy t))))
  where
    nameAt : Nat -> List Attribute -> String
    nameAt _ [] = ""
    nameAt Z (f :: _) = attributeName f
    nameAt (S m) (_ :: fs) = nameAt m fs

getProgram : (r : Decl s DeclRelation) -> Outcome LogicalProgram
getProgram r =
  andThen (keyEqualities (heading r) (primaryPositions r)) (\(sel, ps) =>
      let r0 = mkJoin (heading r) (AtomsSnoc AtomsNil (AtomRel (relRef r))) sel (identityProj {ctx = []} (heading r)) SetHead in
      mapOutcome (\x => ReadLogical (MkReadIR (programAtLayer DeclQuery (heading r) "get") (Check.Catalogue.declAt r) One ps
        (OutNode (heading r) []) (MkNestedPlan x ByResultKey NoChildren) Unpaged)) (orderedRoot ByResultKey r0))

insertProgram : {s : CheckedSchema} -> (r : Decl s DeclRelation) -> Outcome LogicalProgram
insertProgram r =
  let rel = qualText (relation (heading r))
      op = changeOpOf r ChangeInsert in
  andThen (columnModes r) (\modes =>
  andThen (headingNamed (MkQualName (MkSchemaName (layerOfHeading (heading r))) (rel ++ "Rows")) (filter (callerWritten modes) (attributes (heading r))))
    (\hin =>
      let input = mkJoin hin (AtomsSnoc AtomsNil (AtomRows "rows" hin)) [] (identityProj {ctx = []} hin) BagHead in
      mapOutcome (\asg => WriteLogical (MkWriteIR (programAtLayer DeclUpdateProgram (heading r) "insert") (Check.Catalogue.declAt r) CallMode
          [RowsParam "rows" hin] [MkStratum (MkChange op (heading r) (relRef r) hin input [] asg) []] []))
        (assignmentAt (Check.Catalogue.declAt r) (declName r) InsertingChange [] modes hin (attributes (heading r)))))
  where
    -- Whether the caller writes the attribute (every attribute of the input rows, nothing the database fills).
    callerWritten : TotalMap String WriteFill -> Attribute -> Bool
    callerWritten modes f = case lookupMap (attributeName f) modes of
      Found md => callerGives md
      Missing => False

-- Every name of the one namespace of relations and programs an author declared, at its node.
authorNames : CheckedSchema -> List (String, JsonPath)
authorNames s =
  map (\d => ((declName d).name, Check.Catalogue.declAt d)) (declarations s DeclRelation)
  ++ map (\d => ((declName d).name, Check.Catalogue.declAt d)) (declarations s DeclQuery)
  ++ map (\d => ((declName d).name, Check.Catalogue.declAt d)) (declarations s DeclUpdateProgram)

-- A generated program's name an author declared too: refused at the author's node, never overwritten or renamed.
collisions : CheckedSchema -> List (DeclPath, CrudLogical) -> List Refusal
collisions desc generated =
  let names = map (\(MkDeclPath _ q, _) => qualText q) generated in
  map (\(n, at) => MkRefusal (InDescription at) (ReservedName (GeneratedProgram n)))
    (filter (\(n, _) => elem n names) (authorNames desc))

||| The programs every policy grants, with the principals each serves.
export
synthesizeCrud : (s : CheckedSchema) -> CheckedPolicies s -> Outcome (List (DeclPath, CrudLogical))
synthesizeCrud cat pol =
    andThen (gatherAll grantOf (policies pol)) (\gs =>
      andThen (gatherAll reads (grouped ReadAll gs)) (\rs =>
        andThen (gatherAll inserts (grouped InsertAll gs)) (\is =>
          let generated = map (\c => (programPath (crudProgram c), c)) (concat rs ++ is) in
          case collisions cat generated of
            [] => Done generated
            (x :: xs) => Refused (MkNonEmpty x xs))))
  where
    reads : (String, List DeclPath) -> Outcome (List CrudLogical)
    reads (r, who) = andThen (relationDecl cat r) (\d =>
      mapOutcome (\(l, g) => [MkCrudLogical l who, MkCrudLogical g who]) (both (listProgram d) (getProgram d)))
    inserts : (String, List DeclPath) -> Outcome CrudLogical
    inserts (r, who) = andThen (relationDecl cat r) (\d => mapOutcome (\p => MkCrudLogical p who) (insertProgram d))

||| The generated programs added to the set (they then take the one pipeline).
export
withCrud : LogicalSet -> List (DeclPath, CrudLogical) -> LogicalSet
withCrud s ps = addPrograms (map (\(_, MkCrudLogical p who) => MkServed p who) ps) s
