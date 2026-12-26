||| Least privilege, derived: what each principal's roles hold on each relation is exactly what the programs it serves
||| touch, as their access proofs computed it (Access.ReadWrite's touches: a read's columns, a write's statements' reads,
||| its law probes' parent columns, its inserts, updates and deletes). A policy states rows alone; it grants nothing the
||| programs do not touch, so no grant is dead, and a policy over a relation no program of its principal touches, and
||| no psql login of it reads, is refused at its node (DeadPolicy).
|||
||| A derived relation read through its body is read, in SQL, as the base relations its body reads: its touch stands for
||| the body's reads (each derived relation the body reads in turn standing for its own), every attribute each reads. A
||| stored one (Analysis.Storage) is read as its table: its touch is its own.
||| An imported relation is read through its barrier view, which its publisher's offer grants: no privilege here.
module Grizzle.Access.Privileges

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Refusal
import Grizzle.Logical.Rel
import Grizzle.Logical.Build
import Grizzle.Logical.Definitions
import Grizzle.Analysis.Storage
import Grizzle.Logical.Write
import Grizzle.Schema.Names
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Access.Views
import Grizzle.Access.Terms
import Grizzle.Access.ReadWrite

%default total

||| What one principal's roles hold on one relation, from the programs it serves: the attributes its read programs read
||| (its read role's SELECT), those its write programs' statements read (its writer role's SELECT), insert and update,
||| and whether one deletes.
public export
record Privileges where
  constructor MkPrivileges
  reads : List AttrName
  writerReads : List AttrName
  inserts : List AttrName
  updates : List AttrName
  deletes : Bool

noPrivileges : Privileges
noPrivileges = MkPrivileges [] [] [] [] False

joinPrivileges : Privileges -> Privileges -> Privileges
joinPrivileges a b =
  MkPrivileges (unionInto a.reads b.reads) (unionInto a.writerReads b.writerReads) (unionInto a.inserts b.inserts)
               (unionInto a.updates b.updates) (a.deletes || b.deletes)

||| Which role a program runs as: a read's read role, or a write's writer role.
public export
data RunsAs = AsReader | AsWriter

||| One principal's privileges by relation, and every relation its programs touch (a derived one included, before its
||| body stands for it).
public export
record PrincipalPrivileges where
  constructor MkPrincipalPrivileges
  byRelation : TotalMap QualName Privileges
  touched : TotalMap QualName ()
  ||| The schemas holding a type its programs' parameters name: a call casts each argument to its parameter's type, so
  ||| its roles need USAGE there.
  typeSchemas : TotalMap SchemaName ()

||| Every principal's derived privileges.
export
record DerivedPrivileges where
  constructor MkDerivedPrivileges
  principals : TotalMap DeclPath PrincipalPrivileges

export
privilegesOf : DerivedPrivileges -> DeclPath -> List (QualName, Privileges)
privilegesOf d p = case lookupMap p d.principals of
  Found pp => mapToList pp.byRelation
  Missing => []

||| The schemas holding a type a principal's programs' parameters name.
export
usageOf : DerivedPrivileges -> DeclPath -> List SchemaName
usageOf d p = case lookupMap p d.principals of
  Found pp => map fst (mapToList pp.typeSchemas)
  Missing => []

||| The schemas holding the user types of a list of parameters (a rows parameter's attributes' types): a refinement's,
||| an enumeration's or set's, a sum's, a range over a refinement's.
export
paramSchemas : RosterSpell r -> List (ParamSpec r) -> List SchemaName
paramSchemas sp ps = concatMap param ps
  where
    ty : ScalarTy r -> List SchemaName
    ty (TyRefinement d) = [(sp.slotName d).schema]
    ty (TyEnum d) = [(sp.slotName d).schema]
    ty (TySet d) = [(sp.slotName d).schema]
    ty (TySum d) = [(sp.slotName d).schema]
    ty (TyRange (RangeRefined d _ _)) = [(sp.slotName d).schema]
    ty _ = []
    param : ParamSpec r -> List SchemaName
    param (ScalarParam _ t) = ty t
    param (RowsParam _ h) = concatMap (ty . attributeTy) (attributes h)

export
touchedBy : DerivedPrivileges -> DeclPath -> QualName -> Bool
touchedBy d p q = case lookupMap p d.principals of
  Found pp => memberMap q pp.touched
  Missing => False

||| One touch as the privileges it needs.
privilegeOf : RunsAs -> Touch -> (QualName, Privileges)
privilegeOf AsReader (TouchRead q cs) = (q, { reads := cs } noPrivileges)
privilegeOf AsWriter (TouchRead q cs) = (q, { writerReads := cs } noPrivileges)
privilegeOf _ (TouchInsert q cs) = (q, { inserts := cs } noPrivileges)
privilegeOf _ (TouchUpdate q cs) = (q, { updates := cs } noPrivileges)
privilegeOf _ (TouchDelete q) = (q, { deletes := True } noPrivileges)

||| One principal's touches, by the role each program runs as.
public export
record ServedTouches where
  constructor MkServedTouches
  servedPrincipal : DeclPath
  runsAs : RunsAs
  touches : List Touch
  typeSchemas : List SchemaName

||| Augments derived privileges with additional proved touches (such as columns read by post-Opt proved logical IR
||| terms), each derived relation standing for its body's reads (to the depth of the derived relations, each body read
||| once) and imports dropped.
export
augmentPrivileges : (ls : LogicalSet) -> DerivedPrivileges -> List ServedTouches -> Outcome DerivedPrivileges
augmentPrivileges ls base served =
  mapOutcome (MkDerivedPrivileges . foldl add base.principals) (gatherAll expanded served)
  where
    derivedOf : QualName -> Lookup (RelationIR (schemaOf ls))
    derivedOf q = if isStored (storagePlanOf ls) q then Missing else findFirst (\r => relationName r == q) (derivedRelations ls)
    imported : QualName -> Bool
    imported q = any (\r => case definition (schemaOf ls) r of
                        ImportedFrom _ => declName (envOf (schemaOf ls)) r == q
                        _ => False) (declarations (envOf (schemaOf ls)) KRelation)
    headingOf : QualName -> List AttrName
    headingOf q = case findFirst (\r => relationName r == q) (relationsIR ls) of
      Found r => map attributeName (attributes (relationHeading r))
      Missing => []
    -- the body's reads, every relation of the catalogue read whole by the body's own reading
    owned : QualName -> ReadGrant (SetRoster ls)
    owned q = case headingOf q of
      [] => NoRead
      _ => ReadGranted EveryRow
    bodyReads : DeclPath -> RelationIR (schemaOf ls) -> Outcome (List (QualName, List AttrName))
    bodyReads p r = case relDefinition r of
      Intensional body =>
        mapOutcome (\rd => mapToList rd.readColumns)
          (readingWith (MkSite p (MkDeclPath DeclRelation (relationName r)) (declAt (envOf (schemaOf ls)) r.relDecl)) (refinementEqOf (rosterOf (envOf (schemaOf ls))))
                       owned [MkSomeRel [] [] (relationHeading r) body])
      Extensional _ _ => Done []
    -- a read touch through derived relations to the base relations their bodies read
    through : DeclPath -> Nat -> (QualName, List AttrName) -> Outcome (List (QualName, List AttrName))
    through _ Z (q, _) = Internal (MkIce InAccessViews (Missed (LookupDecl (MkDeclPath DeclRelation q))))
    through p (S k) (q, cs) =
      if imported q then Done [] else case derivedOf q of
        Missing => Done [(q, cs)]
        Found r => andThen (bodyReads p r) (\rs => mapOutcome concat (gatherAll (through p k) rs))
    depth : Nat
    depth = S (length (derivedRelations ls))
    expandOne : DeclPath -> Touch -> Outcome (List Touch)
    expandOne p (TouchRead q cs) = mapOutcome (map (\(q', cs') => TouchRead q' cs')) (through p depth (q, cs))
    expandOne _ t = Done [t]
    touchName : Touch -> QualName
    touchName (TouchRead q _) = q
    touchName (TouchInsert q _) = q
    touchName (TouchUpdate q _) = q
    touchName (TouchDelete q) = q
    expanded : ServedTouches -> Outcome (DeclPath, RunsAs, List Touch, List QualName, List SchemaName)
    expanded sv = mapOutcome (\ts => (sv.servedPrincipal, sv.runsAs, concat ts, map touchName sv.touches ++ map touchName (concat ts), sv.typeSchemas))
                    (gatherAll (expandOne sv.servedPrincipal) sv.touches)
    add : TotalMap DeclPath PrincipalPrivileges -> (DeclPath, RunsAs, List Touch, List QualName, List SchemaName) -> TotalMap DeclPath PrincipalPrivileges
    add m (p, as, ts, names, schemas) =
      let pp = case lookupMap p m of { Found x => x; Missing => MkPrincipalPrivileges emptyMap emptyMap emptyMap }
          byRel = foldl (\acc, t => let (q, pv) = privilegeOf as t in insertWithMap joinPrivileges q pv acc) pp.byRelation ts
          seen = foldl (\acc, q => insertMap q () acc) pp.touched names
          used = foldl (\acc, sc => insertMap sc () acc) pp.typeSchemas schemas in
      insertMap p (MkPrincipalPrivileges byRel seen used) m

||| Every principal's privileges from the touches of the programs it serves, each derived relation standing for its
||| body's reads (to the depth of the derived relations, each body read once), imports dropped.
export
derivePrivileges : (ls : LogicalSet) -> List ServedTouches -> Outcome DerivedPrivileges
derivePrivileges ls served = augmentPrivileges ls (MkDerivedPrivileges emptyMap) served

||| The principals some psql login of the installation serves: their policies grant the read surface's entries.
psqlPrincipals : (ls : LogicalSet) -> List DeclPath
psqlPrincipals ls = let s = schemaOf ls in
  concatMap (\l => map (declPath (envOf s)) (neToList (psqlLoginPrincipals s l))) (declarations (envOf s) KPsqlLogin)

||| Every declared policy over a relation no program its principal serves touches, and no psql login of it reads: a dead
||| policy, refused at its node. A scope rule's and an opened layer's policies name no relation of their own and are
||| never dead: they grant only what is touched.
export
deadPolicies : (ls : LogicalSet) -> DerivedPrivileges -> Outcome ()
deadPolicies ls d =
  case concatMap dead (builtPolicies ls) of
    [] => Done ()
    (x :: xs) => Refused (MkNonEmpty x xs)
  where
    psql : List DeclPath
    psql = psqlPrincipals ls
    dead : BuiltPolicy (SetRoster ls) -> List Refusal
    -- a read of a derived relation reaches the proofs as its body (bound before they run), so its policy is live where
    -- the principal's programs touch every base relation the body reads; a base relation's policy is live where the
    -- principal reads a stored derived relation whose definition reads it (its rows are what let the principal read
    -- the stored table whole, Ddl.Access)
    readBy : RelationIR (schemaOf ls) -> List QualName
    readBy r = case relDefinition r of
      Intensional body => map fst (readsOf (definitionsOf ls) body)
      Extensional _ _ => []
    touched : DeclPath -> QualName -> Bool
    touched p q = touchedBy d p q
      || any (\r => andB (isStored (storagePlanOf ls) (relationName r)) (andB (touchedBy d p (relationName r)) (elem q (readBy r)))) (derivedRelations ls)
      || case findFirst (\r => relationName r == q) (derivedRelations ls) of
           Found r => case readBy r of
             [] => False
             reads => all (touchedBy d p) reads
           Missing => False
    dead bp = case bp.origin of
      FromPolicy => if touched bp.principal bp.policyRelation || elem bp.principal psql then []
                    else [MkRefusal (InDescription bp.policyAt) (PolicyRefused bp.principal bp.policyRelation DeadPolicy)]
      FromScope => []
      FromOpen => []
