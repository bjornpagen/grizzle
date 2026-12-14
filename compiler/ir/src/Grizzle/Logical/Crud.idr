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
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Origin
import Grizzle.Logical.Scan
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
record CrudLogical (0 r : Roster) where
  constructor MkCrudLogical
  crudProgram : (LogicalProgram r)
  crudPrincipals : List DeclPath

data Grant = ReadAll | InsertAll

notYet : JsonPath -> Unimplemented -> Refusal
notYet at c = MkRefusal (InDescription at) (NotImplemented c)

ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalCrud f)

sameNames : List UserName -> List UserName -> Bool
sameNames xs ys = sort xs == sort ys

-- What one checked policy grants, or its refusal at its principal's node.
grantOf : (s : CheckedSchema) -> SomePolicy s -> Outcome (DeclPath, Decl (envOf s) KRelation, Grant)
grantOf s p =
  let who = declPath (envOf s) p.principal
      at = declAt (envOf s) p.principal
      refuse : Unimplemented -> Outcome (DeclPath, Decl (envOf s) KRelation, Grant)
      refuse c = Refused (MkNonEmpty (notYet at c) [])
      every : List UserName
      every = map (columnName s) (neToList (columns s p.relation))
      grant : PolicyRule s p.principal p.relation o -> Outcome (DeclPath, Decl (envOf s) KRelation, Grant)
      grant (ReadRule cs rows) = case rowsView rows of
        AllOf => if sameNames (map (columnName s) (neToList cs)) every then Done (who, p.relation, ReadAll)
                 else refuse GeneratedReadOfSomeAttributes
        Restricted _ _ _ => refuse GeneratedReadRestricted
      grant (InsertRule rows) = case rowsView rows of
        AllOf => Done (who, p.relation, InsertAll)
        Restricted _ _ _ => refuse GeneratedInsertRestricted
      grant (UpdateRule _ _ _) = refuse GeneratedUpdatePrograms
      grant (DeleteRule _) = refuse GeneratedDeletePrograms in
  grant (policyRule p.policy)

-- The principals of each relation's grant, by relation, in the order of the relations' names.
grouped : (s : CheckedSchema) -> Grant -> List (DeclPath, Decl (envOf s) KRelation, Grant)
       -> List (Decl (envOf s) KRelation, List DeclPath)
grouped s g gs = map snd (mapToList (foldl add emptyMap gs))
  where
    isGrant : Grant -> Bool
    isGrant ReadAll = case g of
      ReadAll => True
      InsertAll => False
    isGrant InsertAll = case g of
      InsertAll => True
      ReadAll => False
    joined : (Decl (envOf s) KRelation, List DeclPath) -> (Decl (envOf s) KRelation, List DeclPath)
          -> (Decl (envOf s) KRelation, List DeclPath)
    joined (r, a) (_, b) = (r, a ++ b)
    add : TotalMap String (Decl (envOf s) KRelation, List DeclPath) -> (DeclPath, Decl (envOf s) KRelation, Grant)
       -> TotalMap String (Decl (envOf s) KRelation, List DeclPath)
    add m (who, rel, g') = if isGrant g' then insertWithMap joined (declName (envOf s) rel).name (rel, [who]) m else m

-- A generated program of a relation, named by its verb and the relation, in the relation's layer.
programAt : DeclKind -> QualName -> String -> DeclPath
programAt k rel verb = MkDeclPath k (MkQualName rel.schema (verb ++ qualText rel))

primaryPositions : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> List Nat
primaryPositions s r = map columnPos (neToList (primaryKey s r))

-- The whole relation as one region (its rows as a set).
wholeRelation : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Rel {r = rosterOf (envOf s)} [] [] (heading (envOf s) r)
wholeRelation s r =
  mkJoin (heading (envOf s) r) (AtomsSnoc AtomsNil (AtomRel (relRef s r))) [] (identityProj {ctx = []} (heading (envOf s) r)) SetHead

listProgram : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Outcome (LogicalProgram (rosterOf (envOf s)))
listProgram s r = andThen (keyOrder (primaryPositions s r)) (\cols =>
  let byKey = ByColumns cols in
  mapOutcome (\x => ReadLogical (MkReadIR (programAt DeclQuery (declName (envOf s) r) "list") (declAt (envOf s) r) Many []
      (OutNode (heading (envOf s) r) []) (MkNestedPlan x byKey NoChildren) (Paged PageKeyset) [] (declaredScans [declName (envOf s) r]) NoPremise Declared))
    (orderedRoot byKey (wholeRelation s r)))
  where
    col : Nat -> Outcome (ColOrder {r = rosterOf (envOf s)} (heading (envOf s) r))
    col p = case lookupColAt (heading (envOf s) r) p of
      ColFound _ c => Done (MkColOrder c Asc)
      ColMissing => ice (PastItsEnd MColumn (SubjectRelation (declName (envOf s) r)))
    keyOrder : List Nat -> Outcome (NonEmpty (ColOrder {r = rosterOf (envOf s)} (heading (envOf s) r)))
    keyOrder [] = ice (WasEmpty (EmptyOf MAttribute) (SubjectRelation (declName (envOf s) r)))
    keyOrder (p :: ps) = andThen (col p) (\c => mapOutcome (MkNonEmpty c) (gatherAll col ps))

-- `attribute = parameter` for each primary key attribute (the parameter named as the attribute).
keyEqualities : (hd : (Heading r)) -> List Nat -> Outcome (List (Expr {r} [hd] TyBool), List (ParamSpec r))
keyEqualities _ [] = Done ([], [])
keyEqualities hd (k :: ks) = andThen (keyEqualities hd ks) (\(es, ps) => case (lookupColAt hd k, indexList k (attributes hd)) of
  (ColFound t c, Found f) =>
    let n = attrNameText (attributeName f) in
    case applyFn (FnCompare CmpEq t) [MkAnyExpr t (ECol (MkRowIx Z Refl) c), MkAnyExpr t (EParam n t)] of
      Found eq => case asTyped TyBool eq of
        IsTyped b => Done (b :: es, ScalarParam n t :: ps)
        NotTyped found => ice (Mistyping (NotBool (icedTy found)))
      Missing => ice (Missed (LookupEquality (icedTy t)))
  _ => ice (PastItsEnd MColumn WholeInstallation))

getProgram : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Outcome (LogicalProgram (rosterOf (envOf s)))
getProgram s r =
  andThen (keyEqualities (heading (envOf s) r) (primaryPositions s r)) (\(sel, ps) =>
      let r0 = mkJoin (heading (envOf s) r) (AtomsSnoc AtomsNil (AtomRel (relRef s r))) sel (identityProj {ctx = []} (heading (envOf s) r)) SetHead in
      mapOutcome (\x => ReadLogical (MkReadIR (programAt DeclQuery (declName (envOf s) r) "get") (declAt (envOf s) r) Many ps
        (OutNode (heading (envOf s) r) []) (MkNestedPlan x ByResultKey NoChildren) Unpaged [] noScans NoPremise CrudGet)) (orderedRoot ByResultKey r0))

insertProgram : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Outcome (LogicalProgram (rosterOf (envOf s)))
insertProgram s r =
  let rel = qualText (declName (envOf s) r)
      op = changeOpOf s r ChangeInsert in
  andThen (columnModes s r) (\modes =>
  andThen (headingNamed (MkQualName (declName (envOf s) r).schema (rel ++ "Rows")) (filter (callerWritten modes) (attributes (heading (envOf s) r))))
    (\hin =>
      let input = mkJoin hin (AtomsSnoc AtomsNil (AtomRows (RowsOfParam "rows") hin)) [] (identityProj {ctx = []} hin) BagHead in
      mapOutcome (\asg => WriteLogical (MkWriteIR (programAt DeclUpdateProgram (declName (envOf s) r) "insert") (declAt (envOf s) r) CallMode
          [RowsParam "rows" hin] [MkStratum (MkChange op (heading (envOf s) r) (relRef s r) hin input [] asg) []] [] [] noScans []))
        (assignmentAt (spellerOf (rosterNames (envOf s))) (declAt (envOf s) r) (declName (envOf s) r) InsertingChange [] modes hin (attributes (heading (envOf s) r)))))
  where
    -- Whether the caller writes the attribute (every attribute of the input rows, nothing the database fills).
    callerWritten : TotalMap String WriteFill -> Attribute (rosterOf (envOf s)) -> Bool
    callerWritten modes f = case lookupMap (attrNameText (attributeName f)) modes of
      Found md => callerGives md
      Missing => False

-- Every name of the one namespace of relations and programs an author declared, at its node.
authorNames : CheckedSchema -> List (String, JsonPath)
authorNames s =
  map (\d => ((declName (envOf s) d).name, declAt (envOf s) d)) (declarations (envOf s) KRelation)
  ++ map (\d => ((declName (envOf s) d).name, declAt (envOf s) d)) (declarations (envOf s) KQuery)
  ++ map (\d => ((declName (envOf s) d).name, declAt (envOf s) d)) (declarations (envOf s) KUpdate)

-- A generated program's name an author declared too: refused at the author's node, never overwritten or renamed.
collisions : CheckedSchema -> List (DeclPath, CrudLogical r) -> List Refusal
collisions desc generated =
  let names = map (\(MkDeclPath _ q, _) => qualText q) generated in
  map (\(n, at) => MkRefusal (InDescription at) (ReservedName (GeneratedProgram n)))
    (filter (\(n, _) => elem n names) (authorNames desc))

||| The programs every policy grants, with the principals each serves.
export
synthesizeCrud : (s : CheckedSchema) -> CheckedPolicies s -> Outcome (List (DeclPath, CrudLogical (rosterOf (envOf s))))
synthesizeCrud s pol =
    andThen (gatherAll (grantOf s) (policies pol)) (\gs =>
      andThen (gatherAll reads (grouped s ReadAll gs)) (\rs =>
        andThen (gatherAll inserts (grouped s InsertAll gs)) (\is =>
          let generated = map (\c => (programPath (crudProgram c), c)) (concat rs ++ is) in
          case collisions s generated of
            [] => Done generated
            (x :: xs) => Refused (MkNonEmpty x xs))))
  where
    reads : (Decl (envOf s) KRelation, List DeclPath) -> Outcome (List (CrudLogical (rosterOf (envOf s))))
    reads (d, who) = mapOutcome (\(l, g) => [MkCrudLogical l who, MkCrudLogical g who]) (both (listProgram s d) (getProgram s d))
    inserts : (Decl (envOf s) KRelation, List DeclPath) -> Outcome (CrudLogical (rosterOf (envOf s)))
    inserts (d, who) = mapOutcome (\p => MkCrudLogical p who) (insertProgram s d)

||| The generated programs added to the set (they then take the one pipeline).
export
withCrud : (ls : LogicalSet) -> List (DeclPath, CrudLogical (SetRoster ls)) -> LogicalSet
withCrud ls ps = addPrograms ls (map (\(_, MkCrudLogical p who) => MkServed p who) ps)
