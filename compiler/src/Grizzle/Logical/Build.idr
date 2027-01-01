module Grizzle.Logical.Build

import Decidable.Equality
import Data.Vect
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Spec
import Grizzle.Scalar.Registry
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Resolve
import Grizzle.Check.Schema.Resolved
import Grizzle.Check.Schema.SetWise
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.Derived
import Grizzle.Check.Schema.TupleConstraint
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Analysis.Storage
import Grizzle.Logical.Expr
import Grizzle.Logical.Claim
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Program
import Grizzle.Logical.Sql
import Grizzle.Logical.SumCell
import Grizzle.Logical.Tuple
import Grizzle.Logical.Typing
import Grizzle.Logical.Computed
import Grizzle.Logical.Position
import Grizzle.Check.Schema.Position
import Grizzle.Check.Schema.Stamp
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256

%default total

-- The logical set of a checked installation: its relations (a base relation's write mode, position and checks, a
-- derived relation's body built by the program checker's rule builders, Check.Program), its admitted programs (each
-- built once, by admission's one walk), its policies (each predicate built at its node), its set-wise inclusions'
-- sides, the installation's spelling of catalogue names, and each program's digest.

------------------------------------------------------------------------------------------------------------------------
-- Small helpers
------------------------------------------------------------------------------------------------------------------------

export
nameText : Name -> String
nameText (MkName t _) = t

export
qualText : QualName -> String
qualText q = q.name.userNameText

ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalBuild f)

lookupMapOr : Ord k => val -> k -> TotalMap k val -> val
lookupMapOr d k m = case lookupMap k m of
  Found x => x
  Missing => d

outcomeList : (a -> Outcome b) -> List a -> Outcome (List b)
outcomeList f [] = Done []
outcomeList f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (outcomeList f xs))

export
indexed : List a -> List (Nat, a)
indexed = go Z
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (x :: xs) = (n, x) :: go (S n) xs

------------------------------------------------------------------------------------------------------------------------
-- Policies and relations
------------------------------------------------------------------------------------------------------------------------

||| How a bound attribute's value is reached from its claim: the claim is the value, or a mapping relation gives it, the
||| target of the one row whose source (its whole key) equals the claim.
public export
data ClaimVia : Type where
  ViaClaim : ClaimVia
  ViaMapping : (mapping : QualName) -> (source : AttrName) -> (target : AttrName) -> ClaimVia

export
Eq ClaimVia where
  ViaClaim == ViaClaim = True
  ViaMapping m s t == ViaMapping m' s' t' = m == m' && s == s' && t == t'
  _ == _ = False

||| One binding of a scope rule: the attribute (by name) of type `ty` equals the claim, through `via`.
public export
record ScopeBinding (0 r : Roster) where
  constructor MkScopeBinding
  attribute : AttrName
  ty : ScalarTy r
  claim : ClaimSpec r
  via : ClaimVia

||| The rows of a relation of heading `h` a policy reaches: every row, those its predicate over `h` holds of, or those
||| whose every scope binding holds.
public export
data PolicyRows : (Heading r) -> Type where
  AllRows : PolicyRows {r} h
  RowsWhere : RowPred {r} h -> PolicyRows h
  RowsScoped : NonEmpty (ScopeBinding r) -> PolicyRows {r} h

||| Where a built policy comes from: a declared policy (at its node, refused there when dead), a scope rule of the
||| principal, or a layer it opens.
public export
data PolicyOrigin = FromPolicy | FromScope | FromOpen

export
Eq PolicyOrigin where
  FromPolicy == FromPolicy = True
  FromScope == FromScope = True
  FromOpen == FromOpen = True
  _ == _ = False

||| One policy: the rows of one relation (its heading's) a principal reaches, for every operation its programs make.
public export
record BuiltPolicy (0 r : Roster) where
  constructor MkBuiltPolicy
  principal : DeclPath
  policyRelation : QualName
  policyHeading : (Heading r)
  rows : PolicyRows {r} policyHeading
  policyAt : JsonPath
  origin : PolicyOrigin

||| One checked policy as the builder lowers it: its principal and relation from its indices, its rows' predicate typed
||| over the relation's heading at its own node.
buildPolicy : (s : CheckedSchema) -> NameTable (envOf s) -> SomePolicy s -> Outcome (BuiltPolicy (rosterOf (envOf s)))
buildPolicy s nt p =
  let h = heading (envOf s) p.relation
      rows : CheckedRows s p.principal p.relation -> Outcome (PolicyRows {r = rosterOf (envOf s)} h)
      rows cr = case rowsView cr of
        AllOf => Done AllRows
        -- typed reading exactly the claims its admission resolved, each p's own
        Restricted w pr hs => mapOutcome RowsWhere
          (buildRowPred (withClaims (heldTermClaims s hs) (declEnv s nt RowRule (declName (envOf s) p.principal).schema w)) h pr) in
  mapOutcome (\rs => MkBuiltPolicy (declPath (envOf s) p.principal) (declName (envOf s) p.relation) h rs (policyAt p.policy) FromPolicy)
    (rows (policyRows p.policy))

-- Whether a relation is a base relation of this installation (written rows: neither derived nor imported).
isBase : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Bool
isBase s r = case definition s r of
  BaseInsertOnly _ => True
  BaseMutable _ _ => True
  DerivedBody _ => False
  ImportedFrom _ => False

||| A scope rule's policies: every base relation holding an attribute of its refinement, each such attribute bound to the
||| claim (through the mapping); the mapping relation itself is reached by its source, bound to the claim.
scopePolicies : (s : CheckedSchema) -> SomeScope s -> List (BuiltPolicy (rosterOf (envOf s)))
scopePolicies s (MkSomeScope p sc) = concatMap one (filter (isBase s) (declarations (envOf s) KRelation))
  where
    spec : ClaimSpec (rosterOf (envOf s))
    spec = heldSpec s (scopeClaim sc)
    attr : {0 r : Decl (envOf s) KRelation} -> Column s r -> AttrName
    attr c = Authored (columnName s c)
    bind : {0 r : Decl (envOf s) KRelation} -> ClaimVia -> Column s r -> ScopeBinding (rosterOf (envOf s))
    bind v c = MkScopeBinding (attr c) (columnType s c) spec v
    via : ClaimVia
    via = case scopeThrough sc of
      ClaimDirect => ViaClaim
      MappedBy m src tgt _ => ViaMapping (declName (envOf s) m) (attr src) (attr tgt)
    bindings : (r : Decl (envOf s) KRelation) -> List (ScopeBinding (rosterOf (envOf s)))
    bindings r = case scopeThrough sc of
      MappedBy m src _ _ => case decEqDecl m r of
        Yes Refl => [bind ViaClaim src]
        No _ => map (bind via) (columnsOfRefinement s (scopeRefinement sc) r)
      ClaimDirect => map (bind via) (columnsOfRefinement s (scopeRefinement sc) r)
    one : Decl (envOf s) KRelation -> List (BuiltPolicy (rosterOf (envOf s)))
    one r = case bindings r of
      [] => []
      (b :: bs) => [MkBuiltPolicy (declPath (envOf s) p) (declName (envOf s) r) (heading (envOf s) r) (RowsScoped (MkNonEmpty b bs)) (scopeAt sc) FromScope]

||| An opened layer's policies: every base relation of the layer no policy or scope rule of the principal reaches, at
||| every row (a scoped relation in an opened layer is refused by the check, so none is here).
openPolicies : (s : CheckedSchema) -> TotalMap (DeclPath, QualName) () -> Opened s -> List (BuiltPolicy (rosterOf (envOf s)))
openPolicies s coveredSet o =
  map (\r => MkBuiltPolicy (declPath (envOf s) o.principal) (declName (envOf s) r) (heading (envOf s) r) AllRows o.at FromOpen)
      (filter (\r => isBase s r && (declName (envOf s) r).schema == o.layer && not (reached r)) (declarations (envOf s) KRelation))
  where
    reached : Decl (envOf s) KRelation -> Bool
    reached r = memberMap (declPath (envOf s) o.principal, declName (envOf s) r) coveredSet

||| A relation's definition: written rows (its write mode), or a query over other relations.
public export
data Definition : (Heading r) -> Type where
  ||| Written rows, in their write mode, with their position column (the catalogue's Position role). The columns
  ||| PostgreSQL computes from each written row are the catalogue's Computed roles, read there by their consumers.
  Extensional : WriteMode -> Positioning {r} h -> Definition h
  Intensional : Rel {r} [] [] h -> Definition h

||| One relation of the installation, base or derived: its declaration in the checked schema (its name, heading, keys
||| and node are the declaration's, read from it, never a copy), its definition and its tuple constraints, each a
||| predicate over one of its rows, typed once by the check (Check.Catalogue's tupleConstraints).
public export
record RelationIR (0 s : CheckedSchema) where
  constructor MkRelationIR
  relDecl : Decl (envOf s) KRelation
  relDefinition : Definition {r = rosterOf (envOf s)} (heading (envOf s) relDecl)
  relChecks : List (TupleCheck {r = rosterOf (envOf s)} (heading (envOf s) relDecl))

public export
relationName : {s : CheckedSchema} -> RelationIR s -> QualName
relationName rel = declName (envOf s) rel.relDecl

public export
relationHeading : {s : CheckedSchema} -> RelationIR s -> (Heading (rosterOf (envOf s)))
relationHeading rel = heading (envOf s) rel.relDecl

||| Each of its keys as its columns' heading positions, the primary key first.
public export
relationKeys : {s : CheckedSchema} -> RelationIR s -> NonEmpty (NonEmpty Nat)
relationKeys rel = keyPositions s rel.relDecl

public export
relationAt : {s : CheckedSchema} -> RelationIR s -> JsonPath
relationAt rel = declAt (envOf s) rel.relDecl

||| A base relation's position: none, or the column whose role is Position (the catalogue admits at most one: its
||| primary key's last column).
positioningOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> Outcome (Positioning {r = rosterOf (envOf s)} (heading (envOf s) r))
positioningOf s r = case concatMap one (neToList (columns s r)) of
    [] => Done Unpositioned
    [(c, MkPositionSpec g o)] =>
      mapOutcome Positioned (positionColumn (heading (envOf s) r) (columnName s c) (neMap (columnName s) g) (orderNames o) (declAt (envOf s) r))
    _ => ice (TwoWhereOne TwicePosition (SubjectRelation (declName (envOf s) r)))
  where
    specOf : ColumnRole s r t -> List (PositionSpec s r)
    specOf (Position spec) = [spec]
    specOf _ = []
    one : Column s r -> List (Column s r, PositionSpec s r)
    one c = map (\spec => (c, spec)) (specOf (columnRole s c))
    orderNames : PositionOrder s r -> List IdentName
    orderNames Unordered = []
    orderNames (OrderedBy c) = [columnName s c]

||| One relation from its slot: a base relation's write mode, position and tuple checks (each typed once by the
||| check), or a derived relation's body built over its heading. A tuple constraint over a derived relation is
||| refused by the check, so a derived relation carries none here.
buildRelation : (s : CheckedSchema) -> NameTable (envOf s) -> ProgramQueries -> Decl (envOf s) KRelation -> Outcome (List (RelationIR s))
buildRelation s nt qs r = case definition s r of
  DerivedBody d =>
    let env = declEnv s nt (DerivedRule NotRecursive qs) (declName (envOf s) r).schema (declAt (envOf s) r) in
    andThen (buildRelExpr (under env [AtKey "definition", AtKey "body"]) [] [] (Declared (OfDecl (declName (envOf s) r)) (heading (envOf s) r)) d.body) (\sh =>
      andThen (flatRel sh) (\o => case atHeading (heading (envOf s) r) o of
        Found rel => Done [MkRelationIR r (Intensional rel) []]
        Missing => ice (Mistyping (TwoHeadings (SubjectRelation (declName (envOf s) r))))))
  -- an imported relation is no relation of this installation's logical set: its rows are its publisher's, read
  -- through the bundle's barrier views
  ImportedFrom _ => Done []
  BaseInsertOnly _ => extensional InsertOnly
  BaseMutable _ _ => extensional Mutable
  where
    extensional : WriteMode -> Outcome (List (RelationIR s))
    extensional mode =
      andThen (columnModes s r) (\_ =>
        mapOutcome (\pp => [MkRelationIR r (Extensional mode pp) (map snd (tupleConstraints s r))])
          (positioningOf s r))

||| Which rows of a relation of heading `h` an inclusion's side names: every one, or those its selection picks, the
||| selection typed once as a TupleCheck over one row of `h` (a row-local Boolean term, its proof carried, as a tuple
||| constraint's).
public export
data SideRowsIR : (Heading r) -> Type where
  EveryRowIR : SideRowsIR {r} h
  SelectedIR : TupleCheck {r} h -> SideRowsIR h

||| A set-wise inclusion's two sides as the IR holds them: each relation's heading and the rows of it the side names.
public export
record InclusionSidesIR (0 r : Roster) where
  constructor MkInclusionSidesIR
  childHeading : (Heading r)
  childRows : SideRowsIR {r} childHeading
  parentHeading : (Heading r)
  parentRows : SideRowsIR {r} parentHeading

-- One side's rows: its admitted selection's conjuncts typed by Logical.Typing over one row of `h` at the selection's
-- own node, each refusal at its leaf, the conjunction's RowLocal proof decided once.
buildSideRows : (cat : CheckedSchema) -> DeclPath -> (rel : QualName) -> (h : Heading (rosterOf (envOf cat))) -> SideFilter -> Outcome (SideRowsIR h)
buildSideRows _ _ _ _ EveryRowOf = Done EveryRowIR
buildSideRows cat c rel h (Filtered sel _) =
  mapOutcome SelectedIR
    (typeRowPredicate (typeResolver cat) faults rel h c (ConjunctArray sel.at (neMap rowTerm sel.conjuncts)))
  where
    faults : TermFaults RowScope
    faults = MkTermFaults (\a => UnknownAttribute (OfDecl rel) a NoNearest) (TupleNotRowLocal c.declName)

||| Every set-wise inclusion's typed sides, by its constraint's path and which of its laws it is: both sides typed, every
||| refusal of either kept.
export
buildInclusionSides : (s : CheckedSchema) -> List (SetWiseOf s) -> Outcome (TotalMap (DeclPath, SetWiseLaw) (InclusionSidesIR (rosterOf (envOf s))))
buildInclusionSides s incs = mapOutcome mapFromList (gatherAll one incs)
  where
    one : SetWiseOf s -> Outcome ((DeclPath, SetWiseLaw), InclusionSidesIR (rosterOf (envOf s)))
    one (MkSetWiseOf c p i) =
      let ch = heading (envOf s) c
          ph = heading (envOf s) p in
      mapOutcome (\(cr, pr) => ((i.path, i.law), MkInclusionSidesIR ch cr ph pr))
        (both (buildSideRows s i.path (declName (envOf s) c) ch i.childRows) (buildSideRows s i.path (declName (envOf s) p) ph i.parentRows))

------------------------------------------------------------------------------------------------------------------------
-- The logical set
------------------------------------------------------------------------------------------------------------------------

||| A program with the principals it serves, carried beside it so no pass looks them up: a declared program's are
||| those whose reads or updates name it, a generated program's those of the policies granting it.
public export
record ServedProgram (0 r : Roster) where
  constructor MkServed
  servedProgram : (LogicalProgram r)
  servedBy : List DeclPath

||| A checked denial constraint in logical IR: its constraint declaration, its violation heading (every attribute
||| authored), and its typed violation query (whose tuples must be empty at every committed state).
public export
record DenialIR (s : CheckedSchema) where
  constructor MkDenialIR
  denialDecl : Decl (envOf s) KConstraint
  denialHeading : Heading (rosterOf (envOf s))
  0 denialAuthored : AllAuthored (attributes denialHeading)
  denialBody : Rel {r = rosterOf (envOf s)} [] [] denialHeading

buildDenial : (s : CheckedSchema) -> NameTable (envOf s) -> ProgramQueries -> Decl (envOf s) KConstraint -> Outcome (List (DenialIR s))
buildDenial s nt qs k = case constraintRole s k of
  DenialOf hd auth body =>
    let env = declEnv s nt (DerivedRule NotRecursive qs) (declName (envOf s) k).schema (declAt (envOf s) k) in
    andThen (buildRelExpr (under env [AtKey "rule", AtKey "violations"]) [] [] (Declared (OfDecl (declName (envOf s) k)) hd) body) (\sh =>
      andThen (flatRel sh) (\o => case atHeading hd o of
        Found rel => Done [MkDenialIR k hd auth rel]
        Missing => ice (Mistyping (TwoHeadings (SubjectDecl (declPath (envOf s) k))))))
  _ => Done []

buildDenials : (s : CheckedSchema) -> Admission s -> StoragePlan -> Outcome (List (DenialIR s))
buildDenials s adm sp = mapOutcome concat (gatherAll (buildDenial s (admissionNames adm) (programQueries s adm sp)) (declarations (envOf s) KConstraint))

||| Every relation, program and policy of an installation, in logical IR, with the checked bindings (principals,
||| endpoints) the later passes read.
export
record LogicalSet where
  constructor MkLogicalSet
  ||| The checked installation it was built from: the catalogue, policies and programs its bindings are indexed by.
  setSchema : CheckedSchema
  setPolicyCheck : CheckedPolicies setSchema
  setAdmitted : AdmittedPrograms setSchema
  setBindings : CheckedBindings setSchema setPolicyCheck setAdmitted
  setRelations : List (RelationIR setSchema)
  setDenials : List (DenialIR setSchema)
  setPrograms : List (ServedProgram (rosterOf (envOf setSchema)))
  setPolicies : List (BuiltPolicy (rosterOf (envOf setSchema)))
  ||| Each principal's write admissions, their rows the predicate naming the row that must stand for its writes to run:
  ||| no policy of the relation's rows, so none of setPolicies' readers sees one.
  setWriteAdmissions : List (BuiltPolicy (rosterOf (envOf setSchema)))
  ||| Each set-wise inclusion's two sides, typed once, by its constraint's path and which of its laws it is (Check.Schema's
  ||| setWiseInclusions).
  setInclusionSides : TotalMap (DeclPath, SetWiseLaw) (InclusionSidesIR (rosterOf (envOf setSchema)))
  ||| Each released relation's gates, by its path, typed once (Check.Program.releasedGatesOf): its own and every derived
  ||| relation's its body reads, transitively, the set a program reading it inherits; a release reads them before its rows.
  setReleasedGates : TotalMap DeclPath (List (Expr {r = rosterOf (envOf setSchema)} [] TyBool))
  ||| The installation's storage plan (Analysis.Storage), decided once before its programs were checked: every pass after
  ||| reads this one.
  setStorage : StoragePlan

||| The checked schema a logical set was built from.
export
schemaOf : LogicalSet -> CheckedSchema
schemaOf = setSchema

||| The roster every type of a logical set is indexed by: its checked schema's.
public export
0 SetRoster : LogicalSet -> Roster
SetRoster ls = rosterOf (envOf (schemaOf ls))

||| A set-wise inclusion's typed sides, by its constraint's path and which of its laws it is. Missing for a set-wise
||| inclusion is the pipeline's own bug: every one Check.Schema admitted is built here.
export
inclusionSides : (ls : LogicalSet) -> DeclPath -> SetWiseLaw -> Lookup (InclusionSidesIR (SetRoster ls))
inclusionSides s p law = lookupMap (p, law) (setInclusionSides s)

export
relationsIR : (ls : LogicalSet) -> List (RelationIR (schemaOf ls))
relationsIR = setRelations

||| Every denial constraint of the installation, in declaration order, with its typed violation query.
export
denialsIR : (ls : LogicalSet) -> List (DenialIR (schemaOf ls))
denialsIR = setDenials

||| The derived relations (each with its defining query).
export
derivedRelations : (ls : LogicalSet) -> List (RelationIR (schemaOf ls))
derivedRelations s = filter intensional (setRelations s)
  where
    intensional : RelationIR c -> Bool
    intensional rel = case relDefinition rel of
      Intensional _ => True
      Extensional _ _ => False

export
logicalPrograms : (ls : LogicalSet) -> List (LogicalProgram (SetRoster ls))
logicalPrograms s = map servedProgram (setPrograms s)

||| Every program with the principals it serves.
export
servedPrograms : (ls : LogicalSet) -> List (ServedProgram (SetRoster ls))
servedPrograms = setPrograms

export
writePrograms : (ls : LogicalSet) -> List (WriteIR (SetRoster ls))
writePrograms ls = concatMap w (logicalPrograms ls)
  where
    w : LogicalProgram (SetRoster ls) -> List (WriteIR (SetRoster ls))
    w (WriteLogical x) = [x]
    w _ = []

export
builtPolicies : (ls : LogicalSet) -> List (BuiltPolicy (SetRoster ls))
builtPolicies = setPolicies

||| Every principal's write admissions (`setWriteAdmissions`).
export
builtWriteAdmissions : (ls : LogicalSet) -> List (BuiltPolicy (SetRoster ls))
builtWriteAdmissions = setWriteAdmissions

||| A released relation's gates, by its path: none for a relation released ungated (and for none released).
export
releasedGates : (ls : LogicalSet) -> DeclPath -> List (Expr {r = SetRoster ls} [] TyBool)
releasedGates ls p = lookupMapOr [] p (setReleasedGates ls)

||| The admitted programs a logical set was built from (each query's and update program's node as admitted).
export
admittedOf : (ls : LogicalSet) -> AdmittedPrograms (schemaOf ls)
admittedOf = setAdmitted

||| The checked policies the set was built under: its scope rules among them (Access.Endpoint refuses a program whose
||| parameter reaches a scope's refinement).
export
policyCheckOf : (ls : LogicalSet) -> CheckedPolicies (schemaOf ls)
policyCheckOf = setPolicyCheck

export
bindingsOf : (ls : LogicalSet) -> CheckedBindings (schemaOf ls) (setPolicyCheck ls) (admittedOf ls)
bindingsOf = setBindings

||| Every program passed through a pass (the optimizer), each one run and every refusal gathered; the principals each
||| serves, relations, policies and bindings kept.
export
traversePrograms : (ls : LogicalSet) -> (LogicalProgram (SetRoster ls) -> Outcome (LogicalProgram (SetRoster ls))) -> Outcome LogicalSet
traversePrograms (MkLogicalSet sc pc ad bs rels denials ps pols admits sides rg sp) f =
  mapOutcome (\ps' => MkLogicalSet sc pc ad bs rels denials ps' pols admits sides rg sp) (gatherAll one ps)
  where
    one : ServedProgram (rosterOf (envOf sc)) -> Outcome (ServedProgram (rosterOf (envOf sc)))
    one (MkServed p who) = mapOutcome (\p' => MkServed p' who) (f p)

-- Each declared program's principals, by the program's path: those whose reads or updates name it. A principal's
-- read of a relation names no program.
servingOf : (s : CheckedSchema) -> TotalMap DeclPath (List DeclPath)
servingOf s = foldl add emptyMap (concatMap one (declarations (envOf s) KPrincipal))
  where
    queryOf : ReadTarget s -> List DeclPath
    queryOf (ReadsQuery q) = [declPath (envOf s) q]
    queryOf (ReadsRelation _) = []
    queryOf (ReadsSnapshot n) = [declPath (envOf s) n]
    one : Decl (envOf s) KPrincipal -> List (DeclPath, DeclPath)
    one d = map (\q => (q, declPath (envOf s) d)) (concatMap queryOf (principalReads s d))
            ++ map (\u => (declPath (envOf s) u, declPath (envOf s) d)) (principalUpdates s d)
    add : TotalMap DeclPath (List DeclPath) -> (DeclPath, DeclPath) -> TotalMap DeclPath (List DeclPath)
    add m (k, v) = insertWithMap (++) k [v] m

||| Every relation of a checked schema in logical IR, its derived relations' bodies resolved through the admission's name
||| table, a named query each reads as an atom unfolded as a program's rule unfolds it, a derived relation the plan stores
||| read as its table: built before any program is checked (a definition reads no program), first under `nothingStored`
||| for the decision, then under the decided plan.
export
buildRelations : (s : CheckedSchema) -> Admission s -> StoragePlan -> Outcome (List (RelationIR s))
buildRelations s adm sp = mapOutcome concat (gatherAll (buildRelation s (admissionNames adm) (programQueries s adm sp)) (declarations (envOf s) KRelation))

||| The derived relations' definitions, as the storage decision reads them.
export
derivedDefinitions : {s : CheckedSchema} -> List (RelationIR s) -> List (DerivedDefinition s)
derivedDefinitions = concatMap one
  where
    one : RelationIR s -> List (DerivedDefinition s)
    one rel = case relDefinition rel of
      Intensional body => [MkDerivedDefinition rel.relDecl body]
      Extensional _ _ => []

||| The installation's one storage plan.
export
storagePlanOf : LogicalSet -> StoragePlan
storagePlanOf = setStorage

||| The logical IR of a checked installation, read from its relations (buildRelations), storage plan, checked policies
||| and admitted programs, its policies' rows resolved through the admission's name table (only the check holds one).
export
buildLogical : (s : CheckedSchema) -> Admission s -> List (RelationIR s) -> StoragePlan -> (pol : CheckedPolicies s)
            -> (progs : AdmittedPrograms s) -> CheckedBindings s pol progs -> Outcome LogicalSet
buildLogical s adm rels sp pol progs cb =
  let serving = servingOf s
      nt = admissionNames adm in
    andThen (mapOutcome (\declared => let ruled = declared ++ concatMap (scopePolicies s) (scopeRules pol)
                                          coveredSet = mapFromList (map (\b => ((b.principal, b.policyRelation), ())) ruled) in
                             ruled ++ concatMap (openPolicies s coveredSet) (openedLayers pol))
               (gatherAll (buildPolicy s nt) (policies pol))) (\ps =>
      andThen (gatherAll (buildPolicy s nt) (writeAdmissions pol)) (\admits =>
      andThen (gatherAll (\r => mapOutcome (\gs => (declPath (envOf s) r, gs)) (releasedGatesOf s nt r)) released) (\rg =>
      andThen (buildDenials s adm sp) (\denials =>
      mapOutcome (\sides => MkLogicalSet s pol progs cb rels denials (programs serving) ps admits sides (mapFromList rg) sp)
        (buildInclusionSides s (setWiseOf s))))))
  where
    -- every relation some principal releases, each once
    released : List (Decl (envOf s) KRelation)
    released = nubBy (\a, b => case decEqDecl a b of { Yes _ => True; No _ => False })
                 (concatMap (\p => map fst (principalReleases s p)) (declarations (envOf s) KPrincipal))
  where
    served : TotalMap DeclPath (List DeclPath) -> DeclPath -> LogicalProgram (rosterOf (envOf s)) -> ServedProgram (rosterOf (envOf s))
    served serving p prog = MkServed prog (lookupMapOr [] p serving)
    -- every query, update program and snapshot body, but a query no principal serves that some program reads (a query, a
    -- snapshot body, a derived relation or an update program): its rules are built into its readers
    -- (Check.Program.queriesRead), a definition and no program of its own
    programs : TotalMap DeclPath (List DeclPath) -> List (ServedProgram (rosterOf (envOf s)))
    programs serving =
      let inlinedSet = mapFromList (map (\p => (p, ())) (queriesRead progs)) in
      concatMap (\q => let p = declPath (envOf s) (queryDecl q) in case lookupMapOr [] p serving of
                         [] => if memberMap p inlinedSet then [] else [served serving p (ReadLogical (queryRead q))]
                         _ => [served serving p (ReadLogical (queryRead q))]) (admittedQueries progs)
      ++ map (\w => served serving (declPath (envOf s) (writeDecl w)) (WriteLogical (writeOf w))) (admittedWrites progs)
      -- each body of a snapshot a read of its own, at the snapshot's path and the body's node, served by the principals
      -- that read the snapshot; the lowering answers a snapshot's bodies together
      ++ concatMap (\a => map (\(_, ir, _, _) => served serving (declPath (envOf s) (snapshotDecl a)) (ReadLogical ir))
                              (neToList (snapshotBodies a))) (admittedSnapshots progs)

------------------------------------------------------------------------------------------------------------------------
-- The installation's spelling of catalogue names
------------------------------------------------------------------------------------------------------------------------

-- The spelling of a name the catalogue lacks: unreachable for catalogue-derived terms (every name a term holds came
-- from the catalogue). If it were reached, PostgreSQL refuses the statement: `x_4294967295` is a PL/pgSQL variable
-- name no statement declares and no column has (author names hold no `_`), never another column read instead.
unspelt : SqlIdent
unspelt = spell (Variable 4294967295)

||| The installation's one spelling of catalogue names, shared by every statement lowering and the DDL plan so the SQL
||| and the DDL cannot disagree on a name: tables in their author's schema, attributes, declared functions (arguments
||| in their declared order), statement aliases `g_<n>` (a name class no author's name can be: author names hold no
||| `_`), and the sum spelling. A statement's half (its rows, parameters, claims, stamp) is its lowering's.
export
baseRender : (cat : CheckedSchema) -> SqlNames -> Outcome (CatalogRender (rosterOf (envOf cat)))
baseRender cat names =
  let names' = case sumCells names cat of
                 Done cs => { sumSlotOf := sumSlotLookup cs } names
                 _ => names
      fns = declarations (envOf cat) KFunction
      -- each declared relation, layer and function by its name, spelled once from its declaration's identifier
      tables = mapFromList (map (\r => ((declName (envOf cat) r).name, spell (UserRelation (declIdent (envOf cat) r)))) (declarations (envOf cat) KRelation))
      schemas = mapFromList (map (\l => ((declName (envOf cat) l).schema, spell (UserSchema (pgSchemaOf (envOf cat) l)))) (declarations (envOf cat) KLayer))
      fnIdents = mapFromList (map (\f => ((declName (envOf cat) f).name.userNameText, spell (UserFunction (declIdent (envOf cat) f)))) fns)
      -- each declared function by its name: its layer and its arguments' declared order
      fnDecls = mapFromList (map (\f => ((declName (envOf cat) f).name.userNameText, ((declName (envOf cat) f).schema, map fst (fnSig (envOf cat) f).args))) fns) in
  Done (MkCatalogRender names' (spellerOf (rosterNames (envOf cat))) (table schemas tables) (\a => spell (attrColumn a))
          (call fnDecls schemas fnIdents) (sumSpelling names' cat) (\n => spell (Alias (cast n))))
  where
    -- a name the catalogue lacks: unreachable for catalogue-derived terms
    ident : Ord k => TotalMap k SqlIdent -> k -> SqlIdent
    ident m n = lookupMapOr unspelt n m
    table : TotalMap SchemaName SqlIdent -> TotalMap UserName SqlIdent -> QualName -> QualIdent
    table schemas tables (MkQualName l n) = MkQualIdent (ident schemas l) (ident tables n)
    argNamed : List (String, SqlExpr ar NotNull) -> String -> List (SqlExpr ar NotNull)
    argNamed named a = map Builtin.snd (filter (\p => Builtin.fst p == a) named)
    call : TotalMap String (SchemaName, List String) -> TotalMap SchemaName SqlIdent -> TotalMap String SqlIdent -> String
        -> ScalarTy (rosterOf (envOf cat)) -> List (String, SqlExpr ar NotNull) -> SqlExpr ar NotNull
    call fnDecls schemas fnIdents f _ named = case lookupMap f fnDecls of
      Found (layer, order) =>
        EFnCall (Installed (Named (MkQualIdent (ident schemas layer) (ident fnIdents f)))) (concatMap (argNamed named) order)
      Missing => EFnCall (Installed (Named (MkQualIdent unspelt unspelt))) []

------------------------------------------------------------------------------------------------------------------------
-- A program's digest
------------------------------------------------------------------------------------------------------------------------

-- Every part of a program's canonical key is a self-delimiting token (its length first) or a fixed tag, so the key
-- is a prefix code: two programs have one key exactly when they are one IR.
tk : String -> String
tk s = show (length s) ++ ":" ++ s

nk : Nat -> String
nk n = show n ++ ";"

headingKey : RosterSpell r -> (Heading r) -> String
headingKey sp h = fastConcat (nk (length (attributes h))
  :: concatMap (\a => [tk (attrNameText (attributeName a)), tk (spellingText (spellIn sp (attributeTy a)))]) (attributes h))

atomKey : RosterSpell r -> Atom {r} renv cenv h -> List String
atomKey sp (AtomRel (MkRelRef q hd _ _)) = ["R", tk (qualNameKey q), tk (headingKey sp hd)]
atomKey sp (AtomDerived (MkDerivedRef q hd _)) = ["D", tk (qualNameKey q), tk (headingKey sp hd)]
atomKey sp (AtomLet hd ix) = ["L", nk (letPos ix), tk (headingKey sp hd)]
atomKey sp (AtomRows (RowsOfParam p) hd) = ["W", tk p, tk (headingKey sp hd)]
atomKey sp (AtomRows RowsOfParent hd) = ["P", tk (headingKey sp hd)]
atomKey sp (AtomRows (RowsAdded q) hd) = ["A", tk (qualNameKey q), tk (headingKey sp hd)]
atomKey sp (AtomValues hd rows) = "V" :: tk (headingKey sp hd) :: nk (length rows) :: map (tk . rowSpelling . litRowLiterals) rows
atomKey sp (AtomCall fn hd args) = ["C", tk fn, tk (headingKey sp hd), tk (namedSpelling sp args)]

atomsKey : RosterSpell r -> Atoms {r} renv cenv out -> List String
atomsKey sp AtomsNil = ["."]
atomsKey sp (AtomsSnoc rest a) = "," :: atomKey sp a ++ atomsKey sp rest
atomsKey sp (AtomsBuiltin rest b hd) = "," :: builtinKey b ++ atomsKey sp rest
  where
    builtinKey : Builtin {r} ctx h -> List String
    builtinKey (BRest t s) = ["Br", tk (exprSpelling sp t), tk (exprSpelling sp s)]
    builtinKey (BSplit t s) = ["Bs", tk (exprSpelling sp t), tk s.text]
    builtinKey (BSplitLast t s) = ["Bl", tk (exprSpelling sp t), tk s.text]
    builtinKey (BTokens t) = ["Bt", tk (exprSpelling sp t)]
    builtinKey (BSeries l h) = ["Bn", tk (exprSpelling sp l), tk (exprSpelling sp h)]
    builtinKey (BSumArm _ c _ _ g _) = ["Ba", tk (exprSpelling sp c), tk g]

anyKey : RosterSpell r -> AnyExpr {r} ctx -> String
anyKey sp (MkAnyExpr t e) = tk (spellingText (spellIn sp t)) ++ tk (exprSpelling sp e)

aggTag : AggFn -> String
aggTag AggCount = "c"
aggTag AggSum = "s"
aggTag AggMean = "m"
aggTag AggMin = "<"
aggTag AggMax = ">"

groupingKey : RosterSpell r -> Grouping {r} ctx fs -> List String
groupingKey sp GroupNil = ["."]
groupingKey sp (GroupKey e rest) = "k" :: tk (exprSpelling sp e) :: groupingKey sp rest
groupingKey sp (GroupAgg fn {a = t} e _ rest) = "a" :: aggTag fn :: anyKey sp (MkAnyExpr t e) :: groupingKey sp rest

dirTag : Logical.Rel.Direction -> String
dirTag Asc = "+"
dirTag Desc = "-"

orderKey : RosterSpell r -> OrderBy {r} ctx -> List String
orderKey sp (MkOrderBy k ks) = nk (S (length ks)) :: concatMap (\(MkOrderKey {tp} a d) => [anyKey sp (MkAnyExpr tp a), dirTag d]) (k :: ks)

limitKey : RosterSpell r -> Limit {r} cenv -> List String
limitKey sp Unlimited = ["u"]
limitKey sp (LimitTo e) = ["t", tk (exprSpelling sp e)]

mutual
  relKey : RosterSpell r -> Rel {r} renv cenv h -> List String
  relKey sp (Join hd atoms sel p sb _) =
    "J" :: tk (headingKey sp hd) :: atomsKey sp atoms ++ nk (length sel) :: map (tk . exprSpelling sp) sel
    ++ [tk (projSpelling sp p), case sb of { SetHead => "s"; BagHead => "b" }]
  relKey sp (GroupBy hd input g _) = "G" :: tk (headingKey sp hd) :: relKey sp input ++ groupingKey sp g
  relKey sp (OrderLimit input spec _) =
    "O" :: (case spec of { ExactOrder _ _ => "e"; NearestFirst _ _ => "n" }) :: relKey sp input
    ++ orderKey sp (specOrder spec) ++ limitKey sp (specLimit spec)
  relKey sp (FacetUnion a b rest _) = "U" :: nk (length rest) :: relKey sp a ++ relKey sp b ++ relsKey sp rest
  relKey sp (Fix base arm _) = "F" :: relKey sp base ++ relKey sp arm
  relKey sp (Let bound body _) = "T" :: relKey sp bound ++ relKey sp body
  relKey sp (DJoin _ left right out _) = "D" :: doutKey sp out ++ relKey sp left ++ relKey sp right

  relsKey : RosterSpell r -> List (Rel {r} renv cenv h) -> List String
  relsKey sp [] = []
  relsKey sp (x :: rs) = relKey sp x ++ relsKey sp rs

  doutKey : RosterSpell r -> DOut {r} k cenv l rh h -> List String
  doutKey sp SemiOut = ["s"]
  doutKey sp AntiOut = ["a"]
  doutKey sp (InnerOut hd p) = ["i", tk (headingKey sp hd), tk (projSpelling sp p)]
  doutKey sp (MarkOut hd p) = ["m", tk (headingKey sp hd), tk (projSpelling sp p)]

resultOrderKey : ResultOrder {r} h -> List String
resultOrderKey ByResultKey = ["k"]
resultOrderKey (ByColumns cs) =
  "c" :: nk (length (neToList cs)) :: concatMap (\(MkColOrder c d) => [nk (colPos c), dirTag d]) (neToList cs)

mutual
  planKey : RosterSpell r -> NestedPlan {r} renv cenv t -> List String
  planKey sp (MkNestedPlan root o kids) = "P" :: relKey sp root ++ resultOrderKey o ++ kidsKey sp kids

  kidsKey : RosterSpell r -> Children {r} renv ctx cs -> List String
  kidsKey sp NoChildren = ["."]
  kidsKey sp (Child n c p ks) = "," :: tk n :: (case c of { One => "1"; AtLeastOne => "+"; Many => "*" }) :: planKey sp p ++ kidsKey sp ks

paramKey : RosterSpell r -> (ParamSpec r) -> List String
paramKey sp (ScalarParam n t) = ["s", tk n, tk (spellingText (spellIn sp t))]
paramKey sp (RowsParam n h) = ["r", tk n, tk (headingKey sp h)]

pageKey : PageSpec -> List String
pageKey Unpaged = ["u"]
pageKey (Paged f) = ["p", tk (wireWord pageFormWords f)]

-- A stamp's source as key tokens: its clock (a lock group's, or a relation's own child clock) and its clock key.
stampFillKey : StampFill -> List String
stampFillKey (MkStampFill (GroupClockName g) k) = ["g", tk g.schema.schemaText, tk g.name.userNameText] ++ map tk (neToList k)
stampFillKey (MkStampFill (ChildClockName r c) k) = ["c", tk r.schema.schemaText, tk r.name.userNameText, tk c] ++ map tk (neToList k)

assignmentKey : RosterSpell r -> Assignment {r} ctx fs -> List String
assignmentKey sp AssignNil = ["."]
assignmentKey sp (AssignFrom e rest) = "f" :: tk (exprSpelling sp e) :: assignmentKey sp rest
assignmentKey sp (AssignFilled rest) = "d" :: assignmentKey sp rest
assignmentKey sp (AssignStamped fill rest) = "s" :: (stampFillKey fill ++ assignmentKey sp rest)
assignmentKey sp (AssignChecked e rest) = "c" :: tk (exprSpelling sp e) :: assignmentKey sp rest
assignmentKey sp (AssignNow _ rest) = "n" :: assignmentKey sp rest
assignmentKey sp (AssignKept rest) = "k" :: assignmentKey sp rest

opKey : Logical.Write.ChangeOp -> String
opKey (InsertOp RefuseConflict) = "i"
opKey (InsertOp FirstWriterWins) = "f"
opKey PutOp = "p"
opKey UpdateOp = "u"
opKey DeleteOp = "d"
opKey (DeleteUnderOp UnderPrimaryLead) = "du"
opKey (DeleteUnderOp (UnderSecondaryCols cols)) = "dus" ++ fastConcat (map nk (neToList cols))

changeKey : RosterSpell r -> (Change r ls) -> List String
changeKey sp (MkChange op th tref ih input gs asg) =
  opKey op :: tk (qualNameKey (relRefName tref)) :: tk (headingKey sp th) :: tk (headingKey sp ih) :: relKey sp input
  ++ nk (length gs) :: concatMap (\(MkRowPred ph b) => tk (headingKey sp ih) :: tk (headingKey sp ph) :: relKey sp b) gs
  ++ assignmentKey sp asg

pathKey : DeclPath -> String
pathKey (MkDeclPath k q) = nk (cast (declKindIndex k)) ++ tk (qualNameKey q)

readKey : RosterSpell r -> String -> (ReadIR r) -> List String
readKey sp tag (MkReadIR p _ card ps _ plan pg gs _ _ _) =
  tag :: pathKey p :: (case card of { One => "1"; AtLeastOne => "+"; Many => "*" }) :: nk (length ps) :: concatMap (paramKey sp) ps
  ++ planKey sp plan ++ pageKey pg
  -- an ungated read's key is its key before gates existed, so its digest stands
  ++ (case gs of { [] => []; (_ :: _) => "g" :: nk (length gs) :: map (tk . exprSpelling sp) gs })

||| A program's canonical key: its path and its whole IR, a prefix code (equal keys, equal programs).
export
programKey : RosterSpell r -> (LogicalProgram r) -> String
programKey sp (ReadLogical r) = fastConcat (readKey sp "r" r)
programKey sp (WriteLogical (MkWriteIR p _ md ps le lts strata rbs gs egs _ es pre ans)) = fastConcat
  ("u" :: pathKey p :: (case md of { CallMode => "c"; LoadMode => "l" }) :: nk (length ps) :: concatMap (paramKey sp) ps
   -- a program of no let keys as before lets existed, so its digest (and every contract id over it) stands
   ++ (case letsInOrder lts of
         [] => []
         ls@(_ :: _) => "l" :: nk (length ls) :: concatMap (\l => nk l.letStratum :: tk (headingKey sp l.letHeading) :: relKey sp l.letBody) ls)
   ++ strataKey strata
   ++ nk (length rbs) :: concatMap (\(MkReadBack n _ plan) => tk (identNameText n) :: planKey sp plan) rbs
   -- an ungated program's key is its key before gates existed, so its digest (and every contract id over it) stands
   ++ (case gs of { [] => []; (_ :: _) => "g" :: nk (length gs) :: map (tk . exprSpelling sp) gs })
   -- a program with no erase guard keys as before erase guards existed, so its digest stands
   ++ (case egs of
         [] => []
         (_ :: _) => "eg" :: nk (length egs) :: concatMap (\eg => tk (qualNameKey eg.constraint) :: tk (headingKey sp eg.head) :: relKey sp eg.violation) egs)
   -- a program expecting no conflict keys as before expected conflicts existed
   ++ (case es of
         [] => []
         (_ :: _) => "e" :: nk (length es) :: concatMap (\e => [tk (identNameText (armTagName e.arm)), nk (finToNat e.constraint.slotIx), nk (length (neToList e.sites))]
                                                          ++ map nk (neToList e.sites)) es)
   -- a program of no pre-state arm keys as before pre-state arms existed
   ++ (case pre of
         [] => []
         (_ :: _) => "p" :: nk (length pre) :: concatMap (\a => tk (identNameText (armTagName a.preArm)) :: preKindKey a.preKind :: tk (headingKey sp a.preHead) :: relKey sp a.preRel) pre)
   -- a program answering its commit keys as before outcome arms existed (its writer only types its arms' names)
   ++ (case ans of
         AnswersCommit => []
         AnswersArms as l _ => "o" :: nk (length as) :: concatMap (\a => tk (identNameText (armTagName a.arm)) :: tk (headingKey sp a.armHead) :: relKey sp a.armRel) (as ++ [l])))
  where
    preKindKey : PreStateKind -> String
    preKindKey (PreStateRefused pol st) =
      "r" ++ (case pol of { WhenPresent => "+"; WhenAbsent => "-" }) ++ nk (expectedStatusCode (refusalExpectedStatus st))
    preKindKey (PreStateUnchanged pol) =
      "u" ++ (case pol of { WhenPresent => "+"; WhenAbsent => "-" })
    -- each change marked as one statement
    changesKey : List (Change r le) -> List String
    changesKey = concatMap (\c => nk 1 :: changeKey sp c)
    -- a program of one stratum keys as its changes alone, as before strata were admitted, so its digest (and every
    -- contract id over it) stands; one of more strata states each stratum's count
    strataKey : List (Stratum r le) -> List String
    strataKey [st] = nk (length (stratumChanges st)) :: changesKey (stratumChanges st)
    strataKey sts = "S" :: nk (length sts) :: concatMap (\st => nk (length (stratumChanges st)) :: changesKey (stratumChanges st)) sts

||| A program's digest: the domain-separated SHA-256 of its canonical key. The access proofs and the lowered
||| program are indexed by it (taken after optimization, so it names the IR that runs).
export
programDigest : RosterSpell r -> (LogicalProgram r) -> Digest
programDigest sp p = sha256Domain (digestDomain "grizzle.program.v1" Refl) (bytesFromUtf8 (programKey sp p))
