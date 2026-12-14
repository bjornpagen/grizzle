||| The constraint kernel: per (write program, integrity constraint), `Checked` or `Proved`.
|||
||| A constraint is `Proved` for a write only when the write's complete effects reach none of what the constraint reads
||| (`Untouched`, AHV ch. 15): an inclusion `R[X] ⊆ S[Y]` is reached by inserts into R, deletes from S, and updates of X
||| or Y; a key or tuple constraint by inserts into its relation and updates of its columns; a denial constraint by
||| inserts into (deletes from) the relations its violation query reads positively (negated), and updates of the
||| columns it reads. Then neither the check nor any error it could report is observable.
|||
||| Separately, `eliminate` decides which constraints the others imply, once, in the constraints' order, each from the
||| constraints not yet eliminated: a key strictly containing an enforced key (never the primary key, never a key an
||| inclusion references, since PostgreSQL needs a unique index on exactly a foreign key's referenced columns); an
||| inclusion implied at its own boundary by restricting declarations due there (Cover's `implies`; a cascading one
||| is never a premise, nor eliminated). `checkEliminations` re-checks the order independently: each path replays
||| against premises that stay enforced or are eliminated strictly later, the acyclic dependency proof that two
||| constraints implying each other never both go. The checked order is data (`redundant`), not a proof for any write:
||| a reached, eliminated constraint can still be violated, and then a premise reports it under another name.
|||
||| A write's effects (`effectsOf`) are derived, never declared, from its changes (a put both inserts and updates what
||| it writes, a key included), closed under cascades and derived relations to a fixpoint. Nothing here drops a
||| constraint object.
module Grizzle.Analysis.Entails

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Analysis.Cover
import Grizzle.Check.Schema
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Build

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Constraints

||| How a denial constraint's violation query reads one relation: positively (more rows can only add violations), negated
||| (fewer rows can only add violations), or under a non-monotone operator such as an aggregate (either can).
public export
data ReadMode : Type where
  MonotoneRead : ReadMode
  AntitoneRead : ReadMode
  NonMonotoneRead : ReadMode

||| One relation a denial constraint's violation query reads: its mode and the columns it reads.
public export
record DenialRead where
  constructor MkDenialRead
  readRel : QualName
  readMode : ReadMode
  readCols : List Bits32

||| What a constraint states: a key, an inclusion dependency, a tuple constraint over some columns of one relation, or a
||| denial constraint by the atoms of its violation query (relation, polarity, columns read).
public export
data ConstraintBody : Type where
  KeyConstraint : QualName -> NonEmpty Bits32 -> ConstraintBody
  InclusionConstraint : Inclusion -> ConstraintBody
  TupleConstraint : QualName -> List Bits32 -> ConstraintBody
  DenialConstraint : List DenialRead -> ConstraintBody

public export
record DeclaredConstraint where
  constructor MkDeclaredConstraint
  constraintPath : DeclPath
  body : ConstraintBody

ice : String -> Outcome a
ice what = Internal (MkIce ("Analysis.Entails: " ++ what))

allColumns : Dependencies -> QualName -> Outcome (List Bits32)
allColumns deps q = case lookupMap q deps.relations of
  Found rd => Done (upFrom 0 rd.columnNames)
  Missing => ice (q.name ++ " is no relation of the dependencies")
  where
    upFrom : Bits32 -> List String -> List Bits32
    upFrom _ [] = []
    upFrom i (_ :: rest) = i :: upFrom (i + 1) rest

positionsOf : Dependencies -> QualName -> List String -> Outcome (List Bits32)
positionsOf deps q names = case lookupMap q deps.relations of
  Missing => ice (q.name ++ " is no relation of the dependencies")
  Found rd => gatherAll (\n => case position 0 rd.columnNames n of
                                 Found p => Done p
                                 Missing => ice (q.name ++ "." ++ n ++ " is no column")) names
  where
    position : Bits32 -> List String -> String -> Lookup Bits32
    position _ [] _ = Missing
    position i (m :: ms) n = if m == n then Found i else position (i + 1) ms n

||| The constraints a checked schema declares, each relation's in its listing order: its keys (the primary key first),
||| its outgoing inclusion dependencies (as the dependencies resolved them, by path), and its dense sequences and tuple
||| constraints over all its columns (the widest reach, so never under-reached).
export
declaredConstraints : CheckedSchema -> Dependencies -> Outcome (List DeclaredConstraint)
declaredConstraints c deps = mapOutcome concat (gatherAll ofRelation (mapKeys deps.relations))
  where
    ofRelation : QualName -> Outcome (List DeclaredConstraint)
    ofRelation q = mapOutcome concat (gatherAll one (relationConstraints c q))
      where
        one : SchemaConstraint -> Outcome (List DeclaredConstraint)
        one (KeyOf path cols) = andThen (positionsOf deps q cols) (\ps => case neFromList ps of
          HasElements k => Done [MkDeclaredConstraint path (KeyConstraint q k)]
          EmptyList => ice ("a key of " ++ q.name ++ " of no column"))
        one (InclusionOut path _ _) = case findFirst (\d => d.incPath == path) deps.inclusions of
          Found d => Done [MkDeclaredConstraint path (InclusionConstraint d)]
          Missing => ice ("an inclusion dependency of " ++ q.name ++ " the dependencies do not hold")
        one (InclusionIn _ _ _ _) = Done []
        one (DenseSequenceOf path _) = mapOutcome (\cs => [MkDeclaredConstraint path (DenialConstraint [MkDenialRead q NonMonotoneRead cs])]) (allColumns deps q)
        one (TupleOf path) = mapOutcome (\cs => [MkDeclaredConstraint path (TupleConstraint q cs)]) (allColumns deps q)

-- ---------------------------------------------------------------------------------------------------------------
-- Effects

||| What a write does to one relation.
public export
data Effect : Type where
  Inserts : QualName -> Effect
  Deletes : QualName -> Effect
  Updates : QualName -> (cols : List Bits32) -> Effect

||| A write program's complete effects: built only by `effectsOf`.
export
record WriteEffects where
  constructor MkWriteEffects
  writePath : DeclPath
  effects : List Effect

export
effectsPath : WriteEffects -> DeclPath
effectsPath = writePath

export
effectList : WriteEffects -> List Effect
effectList = effects

||| Each derived relation and the relations its definition reads.
public export
Derivations : Type
Derivations = List (QualName, List QualName)

mutual
  ||| Whether a term reads a relation-returning call, whose body may read relations no atom names.
  callIn : Rel renv cenv h -> Bool
  callIn (Join _ atoms _ _ _ _) = atomsCall atoms
  callIn (GroupBy _ input _ _) = callIn input
  callIn (OrderLimit _ input _ _ _) = callIn input
  callIn (FacetUnion a b rest _) = callIn a || callIn b || armsCall rest
  callIn (Fix base arm _) = callIn base || callIn arm
  callIn (Let bound body _) = callIn bound || callIn body
  callIn (DJoin _ left right _ _) = callIn left || callIn right

  armsCall : List (Rel renv cenv h) -> Bool
  armsCall [] = False
  armsCall (a :: as) = callIn a || armsCall as

  atomsCall : Atoms renv cenv out -> Bool
  atomsCall AtomsNil = False
  atomsCall (AtomsSnoc _ (AtomCall _ _ _)) = True
  atomsCall (AtomsSnoc rest _) = atomsCall rest

||| Each derived relation and the relations its definition reads. A definition reading a relation-returning call is an
||| internal error until calls are admitted (Check.Program refuses them): the call's body reads relations the
||| definition's atoms do not name, so its relation would go unfed by the writes that change them.
export
derivationsOf : LogicalSet -> Outcome Derivations
derivationsOf s = gatherAll one (derivedRelations s)
  where
    one : RelationIR -> Outcome (QualName, List QualName)
    one r = case relDefinition r of
      Intensional q => if callIn q
        then ice ("the derived relation " ++ (relName r).name ++ " reads a call, which no write's effects can follow")
        else Done (relName r, relationsRead q)
      Extensional _ => Done (relName r, [])

||| One change as its effects read it: the operation, the relation, and the attributes it writes: every attribute not
||| kept as stored, a key attribute included (a filled key is rewritten like any other).
public export
record ChangeEffect where
  constructor MkChangeEffect
  changeOp : Grizzle.Logical.Write.ChangeOp
  changeRel : QualName
  written : List String

export
changeEffectOf : Change -> ChangeEffect
changeEffectOf c = MkChangeEffect c.op (relRefName c.target) (writtenNames (attributes c.targetHeading) c.assignment)
  where
    writtenNames : (fs : List Attribute) -> Assignment ctx fs -> List String
    writtenNames [] AssignNil = []
    writtenNames (f :: fs) (AssignFrom _ rest) = attributeName f :: writtenNames fs rest
    writtenNames (f :: fs) (AssignFilled rest) = attributeName f :: writtenNames fs rest
    writtenNames (_ :: fs) (AssignKept rest) = writtenNames fs rest

relSet : List QualName -> TotalMap QualName ()
relSet qs = mapFromList (map (\q => (q, ())) qs)

isCascade : InclusionAction -> Bool
isCascade CascadeChildren = True
isCascade RestrictChildren = False

||| What a write reaches beyond its own changes, closed: the relations losing rows, the relations changing, and the
||| derived relations among them.
record Reached where
  constructor MkReached
  deleted : TotalMap QualName ()
  changed : TotalMap QualName ()
  derived : TotalMap QualName ()

||| The fixpoint of a write's reach: a relation losing rows makes its cascading children lose rows; a changed relation
||| makes every derived relation reading it gain, lose and change rows (so its loss cascades too). Each round adds a
||| relation to one of the three sets or stops, and each set holds only relations the inclusions, derivations or the
||| write name, so three times their count of rounds suffices; running out is an internal error, never a reach cut
||| short.
closeReach : List Inclusion -> Derivations -> Reached -> Outcome Reached
closeReach incs ds start = go (S (3 * universe)) start
  where
    universe : Nat
    universe = mapSize (relSet (concatMap (\d => [d.incDep.from, d.incDep.to]) incs
                                ++ concatMap (\(d, rs) => d :: rs) ds ++ mapKeys start.changed ++ mapKeys start.deleted))

    add : List QualName -> TotalMap QualName () -> TotalMap QualName ()
    add qs m = foldl (\acc, q => insertMap q () acc) m qs

    go : Nat -> Reached -> Outcome Reached
    go Z _ = Internal (MkIce "Analysis.Entails.closeReach: the reach did not close within its bound")
    go (S k) r =
      let children = map (\d => d.incDep.from)
                         (filter (\d => isCascade d.incAction && memberMap d.incDep.to r.deleted
                                        && not (memberMap d.incDep.from r.deleted)) incs)
          fed = map fst (filter (\(d, rs) => not (memberMap d r.derived) && any (\q => memberMap q r.changed) rs) ds)
       in case children ++ fed of
            [] => Done r
            new => go k (MkReached (add new r.deleted) (add new r.changed) (add fed r.derived))

||| A write's complete effects: each change's own (an insert inserts; a put inserts and updates what it writes; an
||| update updates what it writes; a delete deletes), then the reach's fixpoint: every relation a cascade empties of
||| rows, and every derived relation a changed relation feeds, which may gain, lose and change rows on every column. A
||| column or relation the dependencies do not hold is an internal error, never an effect dropped. Monotone in the
||| changes: more changes never reach less.
export
effectsOf : Dependencies -> Derivations -> DeclPath -> List ChangeEffect -> Outcome WriteEffects
effectsOf deps ds w changes =
  andThen (mapOutcome concat (gatherAll own changes)) (\mine =>
    let dels = relSet (concatMap deletedRel mine)
     in andThen (closeReach deps.inclusions ds (MkReached dels (relSet (map effectRel mine)) emptyMap)) (\r =>
          andThen (mapOutcome concat (gatherAll derivedEffects (mapKeys r.derived))) (\fromDerived =>
            Done (MkWriteEffects w (mine
                                   ++ map Deletes (filter (\q => not (memberMap q dels) && not (memberMap q r.derived)) (mapKeys r.deleted))
                                   ++ fromDerived)))))
  where
    effectRel : Effect -> QualName
    effectRel (Inserts q) = q
    effectRel (Deletes q) = q
    effectRel (Updates q _) = q

    deletedRel : Effect -> List QualName
    deletedRel (Deletes q) = [q]
    deletedRel _ = []

    own : ChangeEffect -> Outcome (List Effect)
    own c = case c.changeOp of
      InsertOp _ => Done [Inserts c.changeRel]
      PutOp => mapOutcome (\cs => [Inserts c.changeRel, Updates c.changeRel cs]) (positionsOf deps c.changeRel c.written)
      UpdateOp => mapOutcome (\cs => [Updates c.changeRel cs]) (positionsOf deps c.changeRel c.written)
      DeleteOp => Done [Deletes c.changeRel]

    derivedEffects : QualName -> Outcome (List Effect)
    derivedEffects d = mapOutcome (\cs => [Inserts d, Deletes d, Updates d cs]) (allColumns deps d)

-- ---------------------------------------------------------------------------------------------------------------
-- Reach

meets : List Bits32 -> List Bits32 -> Bool
meets xs ys = any (\x => elem x ys) xs

||| Whether one effect reaches a constraint.
export
reaches : ConstraintBody -> Effect -> Bool
reaches (KeyConstraint rel _) (Inserts r) = r == rel
reaches (KeyConstraint rel k) (Updates r cs) = r == rel && meets cs (neToList k)
reaches (KeyConstraint _ _) (Deletes _) = False
reaches (InclusionConstraint i) (Inserts r) = r == i.incDep.from
reaches (InclusionConstraint i) (Deletes r) = r == i.incDep.to
reaches (InclusionConstraint i) (Updates r cs) =
  (r == i.incDep.from && meets cs (fromCols i.incDep))
  || (r == i.incDep.to && meets cs (toCols i.incDep))
reaches (TupleConstraint rel _) (Inserts r) = r == rel
reaches (TupleConstraint rel cols) (Updates r cs) = r == rel && meets cs cols
reaches (TupleConstraint _ _) (Deletes _) = False
reaches (DenialConstraint reads) e = any (readReached e) reads
  where
    readReached : Effect -> DenialRead -> Bool
    readReached (Inserts r) (MkDenialRead rel MonotoneRead _) = r == rel
    readReached (Inserts r) (MkDenialRead rel NonMonotoneRead _) = r == rel
    readReached (Inserts _) (MkDenialRead _ AntitoneRead _) = False
    readReached (Deletes r) (MkDenialRead rel AntitoneRead _) = r == rel
    readReached (Deletes r) (MkDenialRead rel NonMonotoneRead _) = r == rel
    readReached (Deletes _) (MkDenialRead _ MonotoneRead _) = False
    readReached (Updates r cs) (MkDenialRead rel _ cols) = r == rel && meets cs cols

-- ---------------------------------------------------------------------------------------------------------------
-- Eliminations: implication independent of the write

||| Why a constraint needs no check in any write.
public export
data Elimination : Type where
  ||| The key `constraint` strictly contains the enforced key `smaller` of its relation.
  BySmallerKey : (constraint : DeclPath) -> (smaller : DeclPath) -> (key : NonEmpty Bits32) -> Elimination
  ||| The inclusion dependency `constraint` follows at its own boundary along `path`.
  ByImplication : (constraint : DeclPath) -> (b : Boundary) -> (path : List (Hop b)) -> Elimination

eliminated : Elimination -> DeclPath
eliminated (BySmallerKey c _ _) = c
eliminated (ByImplication c _ _) = c

strictSubset : List Bits32 -> List Bits32 -> Bool
strictSubset xs ys = all (\x => elem x ys) xs && any (\y => not (elem y xs)) ys

isPrimaryKey : DeclPath -> Bool
isPrimaryKey (MkDeclPath DeclRelation _) = True
isPrimaryKey _ = False

||| Whether some inclusion dependency references exactly these columns of `rel` (in any order).
referenced : List Inclusion -> QualName -> List Bits32 -> Bool
referenced incs rel k =
  any (\d => d.incDep.to == rel && sameSet (toCols d.incDep) k) incs
  where
    sameSet : List Bits32 -> List Bits32 -> Bool
    sameSet a b = all (\x => elem x b) a && all (\x => elem x a) b

restricts : InclusionAction -> Bool
restricts RestrictChildren = True
restricts CascadeChildren = False

||| Decides the eliminations in the constraints' order. Keys: one strictly containing a key that is never eliminated
||| itself (a minimal one: strict inclusion is well founded). Inclusions: each implied by the inclusions still live
||| without it, at its own boundary; once eliminated it leaves the live set, so a later one never rests on it.
export
eliminate : Dependencies -> PremiseIndex -> List DeclaredConstraint -> Outcome (List Elimination)
eliminate deps ix cs = go ix.atStatementEnd ix.atTransactionEnd cs []
  where

    keysOf : QualName -> List (DeclPath, NonEmpty Bits32)
    keysOf rel = concatMap (\c => case c.body of
                                     KeyConstraint r k => if r == rel then [(c.constraintPath, k)] else []
                                     _ => []) cs

    -- a key no other key of its relation sits strictly inside: never eliminated
    minimal : QualName -> NonEmpty Bits32 -> Bool
    minimal rel k = not (any (\(_, k') => strictSubset (neToList k') (neToList k)) (keysOf rel))

    keyElimination : DeclPath -> QualName -> NonEmpty Bits32 -> List Elimination
    keyElimination path rel k =
      if isPrimaryKey path || referenced deps.inclusions rel (neToList k) then []
        else case findFirst (\(_, k') => minimal rel k' && strictSubset (neToList k') (neToList k)) (keysOf rel) of
               Found (p', k') => [BySmallerKey path p' k']
               Missing => []

    go : Premises StatementEnd -> Premises TransactionEnd -> List DeclaredConstraint -> List Elimination
      -> Outcome (List Elimination)
    go _ _ [] acc = Done (reverse acc)
    go st tx (c :: rest) acc = case c.body of
      KeyConstraint rel k => go st tx rest (keyElimination c.constraintPath rel k ++ acc)
      InclusionConstraint d =>
        if not (restricts d.incAction) then go st tx rest acc else
          let st' = dropPremise d.incPath st
              tx' = dropPremise d.incPath tx
           in case d.incEnforcement of
                Immediate => case implies st' d.incDep of
                  Proved prf => go st' tx' rest (ByImplication c.constraintPath StatementEnd (implicationPath prf) :: acc)
                  NotProved => go st tx rest acc
                  Malformed why => ice why
                AtCommit => case implies tx' d.incDep of
                  Proved prf => go st' tx' rest (ByImplication c.constraintPath TransactionEnd (implicationPath prf) :: acc)
                  NotProved => go st tx rest acc
                  Malformed why => ice why
      _ => go st tx rest acc

||| The eliminations, checked: built only by `checkEliminations`.
export
record CheckedEliminations where
  constructor MkCheckedEliminations
  checkedPaths : List DeclPath

||| The constraints the others imply, in elimination order.
export
eliminatedConstraints : CheckedEliminations -> List DeclPath
eliminatedConstraints = checkedPaths

||| The independent check of an elimination order. Each constraint is eliminated at most once and is a declared one;
||| a key names a declared key of its relation, strictly inside it, that stays enforced, and is neither the primary key
||| nor referenced; an inclusion restricts, and its path replays (Cover's `replayPath`) at its own boundary against the
||| inclusions that stay enforced or are eliminated strictly after it, never itself. Walked from the last elimination
||| back, so each live set is the one after it plus what it eliminates: one map, grown once per elimination.
||| The inclusions an elimination may rest on, at each boundary: those enforced, and those eliminated after it.
record Live where
  constructor MkLive
  atStatement : PremiseLive StatementEnd
  atCommit : PremiseLive TransactionEnd

export
checkEliminations : List DeclaredConstraint -> List Elimination -> Outcome CheckedEliminations
checkEliminations cs es =
  let gone = map eliminated es
      goneSet = mapFromList (map (\p => (p, ())) gone)
      allIncs = concatMap (\c => case c.body of { InclusionConstraint d => [d]; _ => [] }) cs
      enforced = filter (\d => not (memberMap d.incPath goneSet)) allIncs
   in if mapSize goneSet /= length gone then ice "a constraint eliminated twice"
        else mapOutcome (\_ => MkCheckedEliminations gone)
               (back allIncs goneSet (MkLive (liveAt StatementEnd enforced) (liveAt TransactionEnd enforced)) (reverse es))
  where
    admit : Inclusion -> Live -> Live
    admit d (MkLive st tx) =
      MkLive (case premiseAt StatementEnd d of { IsPremise p => insertMap d.incPath p st; _ => st })
             (case premiseAt TransactionEnd d of { IsPremise p => insertMap d.incPath p tx; _ => tx })

    declared : DeclPath -> Lookup ConstraintBody
    declared p = mapLookup (.body) (findFirst (\c => c.constraintPath == p) cs)

    replays : Live -> (b : Boundary) -> InclusionDep -> List (Hop b) -> Bool
    replays live StatementEnd goal hops = replayPath live.atStatement goal hops
    replays live TransactionEnd goal hops = replayPath live.atCommit goal hops

    sameBoundary : Boundary -> Boundary -> Bool
    sameBoundary StatementEnd StatementEnd = True
    sameBoundary TransactionEnd TransactionEnd = True
    sameBoundary _ _ = False

    one : List Inclusion -> TotalMap DeclPath () -> Live -> Elimination -> Outcome Live
    one allIncs goneSet live (BySmallerKey path smaller k') =
      case (declared path, declared smaller) of
        (Found (KeyConstraint rel k), Found (KeyConstraint rel' k2)) =>
          if rel == rel' && neToList k2 == neToList k' && strictSubset (neToList k') (neToList k)
             && not (isPrimaryKey path) && not (referenced allIncs rel (neToList k)) && not (memberMap smaller goneSet)
            then Done live else ice "a key elimination the check refuses"
        _ => ice "a key elimination of no declared key"
    one _ _ live (ByImplication path b hops) =
      case declared path of
        Found (InclusionConstraint d) =>
          if restricts d.incAction && not (memberMap d.incPath live.atCommit) && sameBoundary b (boundaryOf d.incEnforcement)
             && replays live b d.incDep hops
            then Done (admit d live) else ice "an inclusion elimination the check refuses"
        _ => ice "an inclusion elimination of no declared inclusion dependency"

    back : List Inclusion -> TotalMap DeclPath () -> Live -> List Elimination -> Outcome ()
    back _ _ _ [] = Done ()
    back allIncs goneSet live (e :: rest) = andThen (one allIncs goneSet live e) (\live' => back allIncs goneSet live' rest)

-- ---------------------------------------------------------------------------------------------------------------
-- Proofs and plans

||| Proof that the write `w` leaves the constraint `c` exactly as it was, so its check, and the error it could report,
||| are both unobservable: the write's complete effects reach nothing `c` reads. Minted only here.
|||
||| An elimination is not such a proof. A write that reaches an eliminated constraint can still violate it, and then a
||| premise of its path reports the violation under its own name, where the constraint's would have (PostgreSQL fires
||| the referential triggers in creation order, and a write's error carries the constraint it names). So an
||| elimination lets a check go only once a write's typed error contract states which constraint reports it; until
||| then a reached constraint is checked, eliminated or not.
export
data Implied : DeclaredConstraint -> (w : DeclPath) -> Type where
  Untouched : Implied c w

||| Whether a write program must check a constraint: `Checked` (enforced by PostgreSQL's own constraint or a constraint
||| check in the write function), or `Proved`. `Proved` means exactly: this write program's function emits no check of
||| its own for the constraint. It says nothing of any other writer (a den flow's tasks, a migration's data changes),
||| and never licenses dropping the constraint's object or eliding storage a check reads.
public export
data ConstraintPlan : Type where
  Checked : ConstraintPlan
  Proved : {0 c : DeclaredConstraint} -> {0 w : DeclPath} -> (0 ok : Implied c w) -> ConstraintPlan

||| The installation's decisions, one for every (write, constraint) pair, and the constraints the others imply (the
||| checked elimination order), for a consumer that can keep the reported constraint stable.
public export
record ConstraintPlans where
  constructor MkConstraintPlans
  entries : TotalMap (DeclPath, DeclPath) ConstraintPlan
  redundant : CheckedEliminations

planOne : (c : DeclaredConstraint) -> (w : WriteEffects) -> ConstraintPlan
planOne c w = if any (reaches c.body) w.effects then Checked else Proved {c} {w = w.writePath} Untouched

||| Decides every (write, constraint) pair from each write's complete effects, and the eliminations (over the premise
||| index, built here once for the schema), checked.
export
constraintPlans : Dependencies -> List DeclaredConstraint -> List WriteEffects -> Outcome ConstraintPlans
constraintPlans deps cs writes =
  andThen (eliminate deps (premiseIndex deps.inclusions) cs) (\es => andThen (checkEliminations cs es) (\checked =>
    Done (MkConstraintPlans (mapFromList (concatMap (\w => map (\c => ((w.writePath, c.constraintPath), planOne c w)) cs) writes))
                            checked)))

||| The pass the pipeline runs on the optimized programs: the schema's dependencies and constraints, and every write
||| program's effects read off its changes.
export
entailConstraints : CheckedSchema -> LogicalSet -> Outcome ConstraintPlans
entailConstraints c logical =
  andThen (dependenciesOf c) (\deps =>
  andThen (declaredConstraints c deps) (\cs =>
  andThen (derivationsOf logical) (\ds =>
  andThen (gatherAll (\w => effectsOf deps ds (path w) (map changeEffectOf (writeChanges w))) (writePrograms logical)) (\ws =>
    constraintPlans deps cs ws))))

||| The decision for one write and one constraint. A pair the plans do not hold is no write program's or no declared
||| constraint's, and nothing was proved for it: `Checked`.
export
constraintPlanOf : ConstraintPlans -> (write : DeclPath) -> (constraint : DeclPath) -> ConstraintPlan
constraintPlanOf plans w c = case lookupMap (w, c) plans.entries of
  Found p => p
  Missing => Checked

||| Whether a decision emits a check.
export
isChecked : ConstraintPlan -> Bool
isChecked Checked = True
isChecked (Proved _) = False
