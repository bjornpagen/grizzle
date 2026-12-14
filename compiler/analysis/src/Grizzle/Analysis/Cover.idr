||| Inclusion implication, indexed by the boundary it is asked at.
|||
||| `implies (premisesFor b decls) goal` answers whether the inclusion dependency `goal` holds at boundary `b` (the end of every
||| statement, or the end of the transaction) in every state where the declarations due at `b` hold: an
||| `Immediate` one is due at both boundaries, one enforced `AtCommit` only at the transaction's end. A `Premise b`
||| carries that proof (`Due`), so a path for a statement-time goal cannot hold a deferred declaration: the type has
||| no value for it.
|||
||| The search runs from both sides in turn and stops where they meet. A declaration's target positions are distinct
||| (a referenced key, checked by `mkInclusion`), so pulling a target sequence back through one declaration has one
||| preimage or none, every repeated source position kept: the backward side is exact. Forwards, a repeated source
||| carries its column to several images (k^k sequences at width k), so the forward side declines such a declaration
||| and is exact only while it declined none. Each turn pops the side whose next state has fewer declarations to scan,
||| so a goal whose target many declarations enter is answered from its source, and one whose source many leave from
||| its target. The
||| declarations due at `b` are indexed once (per schema), before the question, and passed to it; states are keyed by
||| (qualified relation, ordered column sequence) and enqueued once per side. Each
||| declaration composes projection, permutation and repetition of columns and transitivity (Casanova, Fagin and
||| Papadimitriou 1984: complete for inclusion dependencies whose sides have distinct columns; with a repeated column
||| on a goal's side or a declaration's source, sound, and completeness is not claimed).
|||
||| Cost: the index is O(P log n) for declarations of total width P; a question pops each of its S states once, scans
||| the premises into its relation (a pullback stops at the first column no target holds) and files each new state
||| in a map keyed by (relation, k columns): O(S log R + E k log S) for E pullbacks tried, and the replay O(L (W log W))
||| for a path of L hops of width W. The bound counts states, never declarations alone: a relation many declarations
||| enter is scanned whole at each of its states.
|||
||| A path the search returns is replayed forward by `replayPath`, a separate small checker, against the live
||| declarations; only a replayed path becomes an `Implication`. `NotProved` means not proved, never false.
module Grizzle.Analysis.Cover

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import Grizzle.Refusal

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Dependencies

||| What one relation declares: its columns' names (in heading order), its keys (the primary key first, so never none),
||| and its columns whose values have no byte bound (a text no btree entry holds).
public export
record RelDeps where
  constructor MkRelDeps
  columnNames : List String
  relKeys : NonEmpty (NonEmpty Bits32)
  noByteBound : List Bits32

||| A relation's column count.
export
relArity : RelDeps -> Bits32
relArity rd = cast (length rd.columnNames)

||| A inclusion dependency `from[f1, f2, ..] ⊆ to[t1, t2, ..]`, its column pairs `(f_i, t_i)` in order (one list, so the two
||| sides have one length by construction; a column may repeat on either side).
public export
record InclusionDep where
  constructor MkInclusionDep
  from : QualName
  to : QualName
  pairs : NonEmpty (Bits32, Bits32)

export
fromCols : InclusionDep -> List Bits32
fromCols c = map fst (neToList c.pairs)

export
toCols : InclusionDep -> List Bits32
toCols c = map snd (neToList c.pairs)

export
Eq InclusionDep where
  MkInclusionDep a b ps == MkInclusionDep c d qs = a == c && b == d && neToList ps == neToList qs

||| Whether no target position repeats.
public export
distinctTargets : NonEmpty (Bits32, Bits32) -> Bool
distinctTargets ps = go (map snd (neToList ps)) emptyMap
  where
    go : List Bits32 -> TotalMap Bits32 () -> Bool
    go [] _ = True
    go (t :: ts) seen = if memberMap t seen then False else go ts (insertMap t () seen)

||| A declared inclusion dependency: its constraint's path, its inclusion dependency, when it is enforced and what deleting a
||| referenced row does. Its target positions are distinct (a referenced key is a permutation of distinct columns).
public export
record Inclusion where
  constructor MkInclusion
  incPath : DeclPath
  incDep : InclusionDep
  incEnforcement : InclusionEnforcement
  incAction : InclusionAction
  0 targetsDistinct : distinctTargets (pairs incDep) = True

public export
data InclusionCheck = IsInclusion Inclusion | TargetRepeats

||| An inclusion dependency, or the refusal of one whose target positions repeat.
export
mkInclusion : DeclPath -> (c : InclusionDep) -> InclusionEnforcement -> InclusionAction -> InclusionCheck
mkInclusion p c e a with (distinctTargets (pairs c)) proof distinct
  _ | True = IsInclusion (MkInclusion p c e a distinct)
  _ | False = TargetRepeats

enforcementTag : InclusionEnforcement -> Nat
enforcementTag Immediate = 0
enforcementTag AtCommit = 1

actionTag : InclusionAction -> Nat
actionTag RestrictChildren = 0
actionTag CascadeChildren = 1

export
Eq Inclusion where
  a == b = a.incPath == b.incPath && a.incDep == b.incDep
           && enforcementTag a.incEnforcement == enforcementTag b.incEnforcement
           && actionTag a.incAction == actionTag b.incAction

||| The schema's dependencies: each relation's, and the declared inclusion dependencies.
public export
record Dependencies where
  constructor MkDependencies
  relations : TotalMap QualName RelDeps
  inclusions : List Inclusion

||| The dependencies a checked schema declares: each relation's columns, keys (its primary key, then each declared
||| key) and columns of no byte bound, and its inclusion dependencies as Check.Schema resolved them (positions,
||| enforcement and delete action, never looked up again). A
||| computed attribute states no functional dependency: inputs equal under PostgreSQL's `=` need not give equal outputs
||| (numeric 1.0 = 1.00, yet their text differs). Every name a key states resolves (Check.Schema checked it), so one
||| that does not, or a referenced side whose positions repeat, is an internal compiler error, never a dependency
||| quietly dropped.
export
dependenciesOf : CheckedSchema -> Outcome Dependencies
dependenciesOf c =
  let rels = concatMap (\sd => map (\r => MkQualName (MkSchemaName sd.name.text) r.name.text) sd.relations)
                       (neToList (checkedDesc c).schemas)
   in andThen (gatherAll (\q => mapOutcome (\rd => (q, rd)) (relDeps q)) rels) (\entries =>
        mapOutcome (MkDependencies (mapFromList entries)) (gatherAll inclusionOf (resolvedInclusions c)))
  where
    ice : String -> Outcome a
    ice what = Internal (MkIce ("Analysis.Cover.dependenciesOf: " ++ what))

    position : List String -> String -> Lookup Bits32
    position names n = go 0 names
      where
        go : Bits32 -> List String -> Lookup Bits32
        go _ [] = Missing
        go i (m :: ms) = if m == n then Found i else go (i + 1) ms

    positions : QualName -> List String -> List String -> Outcome (NonEmpty Bits32)
    positions q names cols =
      andThen (gatherAll (\n => case position names n of
                                  Found p => Done p
                                  Missing => ice (q.name ++ "." ++ n ++ " is no column")) cols)
              (\ps => case neFromList ps of
                        HasElements k => Done k
                        EmptyList => ice ("a constraint of " ++ q.name ++ " names no column"))

    keysOf : QualName -> List String -> List SchemaConstraint -> Outcome (List (NonEmpty Bits32))
    keysOf q names cs = gatherAll (\cols => positions q names cols) (concatMap keyCols cs)
      where
        keyCols : SchemaConstraint -> List (List String)
        keyCols (KeyOf _ cols) = [cols]
        keyCols _ = []

    -- each column of no byte bound; a column Check.Schema does not know is an internal error
    unbounded : QualName -> List String -> Outcome (List Bits32)
    unbounded q names = mapOutcome concat (gatherAll one (zip (positionsFrom 0 names) names))
      where
        positionsFrom : Bits32 -> List String -> List Bits32
        positionsFrom _ [] = []
        positionsFrom i (_ :: rest) = i :: positionsFrom (i + 1) rest

        one : (Bits32, String) -> Outcome (List Bits32)
        one (i, n) = case textBoundOf c q n of
          Found NoByteBound => Done [i]
          Found _ => Done []
          Missing => ice (q.name ++ "." ++ n ++ " has no type")

    relDeps : QualName -> Outcome RelDeps
    relDeps q =
      let names = columnNamesOf c q in
      andThen (keysOf q names (relationConstraints c q)) (\ks =>
      andThen (unbounded q names) (\texts =>
        case ks of
          [] => ice (q.name ++ " has no primary key")
          (k :: rest) => Done (MkRelDeps names (MkNonEmpty k rest) texts)))

    -- Check.Schema's resolved inclusion, as it is: positions, enforcement and action decided once there
    inclusionOf : ResolvedInclusion -> Outcome Inclusion
    inclusionOf r = case mkInclusion r.path (MkInclusionDep r.child r.parent r.pairs) r.enforcement r.action of
      IsInclusion inc => Done inc
      TargetRepeats => ice ("an inclusion dependency of " ++ r.child.name ++ " references a column twice")

-- ---------------------------------------------------------------------------------------------------------------
-- Boundaries and premises

||| Where a inclusion dependency must hold: at the end of every statement, or at the end of the transaction.
public export
data Boundary = StatementEnd | TransactionEnd

||| The boundary a declaration enforced so is checked at.
public export
boundaryOf : InclusionEnforcement -> Boundary
boundaryOf Immediate = StatementEnd
boundaryOf AtCommit = TransactionEnd

||| A declaration enforced `e` is a premise at boundary `b`: an immediate one at either boundary, one checked at commit
||| only at the transaction's end (inside a transaction it may be violated).
public export
data Due : InclusionEnforcement -> Boundary -> Type where
  DueImmediate : Due Immediate b
  DueAtCommit : Due AtCommit TransactionEnd

export
Uninhabited (Due AtCommit StatementEnd) where
  uninhabited DueImmediate impossible
  uninhabited DueAtCommit impossible

public export
data DueCheck : InclusionEnforcement -> Boundary -> Type where
  IsDue : Due e b -> DueCheck e b
  NotDue : (Due e b -> Void) -> DueCheck e b

export
dueAt : (e : InclusionEnforcement) -> (b : Boundary) -> DueCheck e b
dueAt Immediate _ = IsDue DueImmediate
dueAt AtCommit TransactionEnd = IsDue DueAtCommit
dueAt AtCommit StatementEnd = NotDue absurd

||| A declaration whose referenced row's delete is refused while it is referenced. Only such a declaration is a
||| premise: a goal resting on a cascading one would turn a refused delete into a silent cascade once the goal's own
||| check went (a ⊆ b CASCADE, b ⊆ c CASCADE imply a ⊆ c, yet deleting from c then cascades where a ⊆ c RESTRICT
||| refused).
public export
data Restricts : InclusionAction -> Type where
  Restricting : Restricts RestrictChildren

||| A restricting declaration due at `b`.
public export
record Premise (b : Boundary) where
  constructor MkPremise
  decl : Inclusion
  0 due : Due (incEnforcement decl) b
  0 restricts : Restricts (incAction decl)


data RestrictCheck : InclusionAction -> Type where
  IsRestricting : Restricts a -> RestrictCheck a
  IsCascading : RestrictCheck a

restrictsAt : (a : InclusionAction) -> RestrictCheck a
restrictsAt RestrictChildren = IsRestricting Restricting
restrictsAt CascadeChildren = IsCascading

public export
data PremiseCheck : Boundary -> Type where
  IsPremise : Premise b -> PremiseCheck b
  ||| A declaration enforced only at commit, asked at a statement's end.
  NotDueAt : (d : Inclusion) -> PremiseCheck b
  ||| A declaration that cascades.
  Cascades : (d : Inclusion) -> PremiseCheck b

||| The declaration as a premise at `b`, or why it is none there.
export
premiseAt : (b : Boundary) -> Inclusion -> PremiseCheck b
premiseAt b d = case dueAt (incEnforcement d) b of
  NotDue _ => NotDueAt d
  IsDue prf => case restrictsAt (incAction d) of
    IsRestricting r => IsPremise (MkPremise d prf r)
    IsCascading => Cascades d

||| One hop of a path: a premise, and for each position of the sequence entering it, the index of the premise's pair
||| that carries it (so the hop's ordered pair mapping is explicit and replayable).
public export
record Hop (b : Boundary) where
  constructor MkHop
  premise : Premise b
  picks : List Nat


-- ---------------------------------------------------------------------------------------------------------------
-- The checker

||| The premises due at `b`, by their constraint's path.
public export
PremiseLive : Boundary -> Type
PremiseLive b = TotalMap DeclPath (Premise b)

||| The declarations of `ds` due at `b`, by path (a later declaration of one path replaces an earlier one).
export
liveAt : (b : Boundary) -> List Inclusion -> PremiseLive b
liveAt b = foldl (\m, d => case premiseAt b d of { IsPremise p => insertMap d.incPath p m; _ => m }) emptyMap

||| Replays `hops` forward from `goal`'s left side: each hop's declaration is the one `live` holds under its path (so
||| due at `b`, the boundary `live` and the hops share), leaves the current relation, and each pick names a pair whose
||| left column is the current one; the hop lands on the picked pairs' right columns. The path holds when it ends on
||| `goal`'s right side. Independent of the search: it reads no index of it.
export
replayPath : PremiseLive b -> InclusionDep -> List (Hop b) -> Bool
replayPath live goal = go goal.from (fromCols goal)
  where
    carried : TotalMap Nat (Bits32, Bits32) -> List Bits32 -> List Nat -> Lookup (List Bits32)
    carried _ [] [] = Found []
    carried ps (x :: xs) (p :: rest) = case lookupMap p ps of
      Found (f, t) => if f == x then mapLookup (t ::) (carried ps xs rest) else Missing
      Missing => Missing
    carried _ _ _ = Missing

    numbered : Nat -> List (Bits32, Bits32) -> List (Nat, (Bits32, Bits32))
    numbered _ [] = []
    numbered i (x :: xs) = (i, x) :: numbered (S i) xs

    isLive : Inclusion -> Bool
    isLive d = case lookupMap d.incPath live of
      Found p => p.decl == d
      Missing => False

    go : QualName -> List Bits32 -> List (Hop b) -> Bool
    go rel cols [] = rel == goal.to && cols == toCols goal
    go rel cols (s :: ss) =
      let d = s.premise.decl in
      if isLive d && d.incDep.from == rel
        then case carried (mapFromList (numbered 0 (neToList d.incDep.pairs))) cols s.picks of
               Found next => go d.incDep.to next ss
               Missing => False
        else False

-- ---------------------------------------------------------------------------------------------------------------
-- The premise index

||| A declaration read backwards: each target position to the index and source position of its pair (one pair per
||| target, the targets being distinct).
TargetIndex : Type
TargetIndex = TotalMap Bits32 (Nat, Bits32)

||| A declaration read forwards: each source position to the pairs leaving it (a repeated source leaves by several).
SourceIndex : Type
SourceIndex = TotalMap Bits32 (List (Nat, Bits32))

targetIndex : Inclusion -> TargetIndex
targetIndex d = go 0 (neToList d.incDep.pairs) emptyMap
  where
    go : Nat -> List (Bits32, Bits32) -> TargetIndex -> TargetIndex
    go _ [] m = m
    go i ((f, t) :: rest) m = go (S i) rest (insertMap t (i, f) m)

sourceIndex : Inclusion -> SourceIndex
sourceIndex d = go 0 (neToList d.incDep.pairs) emptyMap
  where
    go : Nat -> List (Bits32, Bits32) -> SourceIndex -> SourceIndex
    go _ [] m = m
    go i ((f, t) :: rest) m = go (S i) rest (insertWithMap (++) f [(i, t)] m)

||| The declarations due at `b`, indexed once (per schema and boundary; an elimination pass then only drops), each
||| held once under its path: the live premises (what the replay reads), each relation's incoming paths with their
||| target index and outgoing paths with their source index, and the widest column any of them names. The state bound
||| reads the live count and that column, so dropping a declaration keeps it a bound.
export
record Premises (b : Boundary) where
  constructor MkPremises
  live : PremiseLive b
  incoming : TotalMap QualName (TotalMap DeclPath TargetIndex)
  outgoing : TotalMap QualName (TotalMap DeclPath SourceIndex)
  widestColumn : Bits32

||| The premises without the declaration of `path`.
export
dropPremise : DeclPath -> Premises b -> Premises b
dropPremise path ps = case lookupMap path ps.live of
  Missing => ps
  Found p =>
    let c = p.decl.incDep in
    { live := deleteMap path ps.live
    , incoming := adjust c.to ps.incoming
    , outgoing := adjust c.from ps.outgoing } ps
  where
    adjust : QualName -> TotalMap QualName (TotalMap DeclPath v) -> TotalMap QualName (TotalMap DeclPath v)
    adjust q m = case lookupMap q m of
      Found paths => insertMap q (deleteMap path paths) m
      Missing => m

||| The declarations of `ds` due at `b`, indexed (a later declaration of one path replaces an earlier one everywhere).
export
premisesFor : (b : Boundary) -> List Inclusion -> Premises b
premisesFor b = foldl add (MkPremises emptyMap emptyMap emptyMap 0)
  where
    under : QualName -> DeclPath -> v -> TotalMap QualName (TotalMap DeclPath v) -> TotalMap QualName (TotalMap DeclPath v)
    under q path v m = insertMap q (insertMap path v (case lookupMap q m of { Found inner => inner; Missing => emptyMap })) m

    add : Premises b -> Inclusion -> Premises b
    add ps0 d = case premiseAt b d of
      IsPremise p =>
        let ps = dropPremise d.incPath ps0
            c = d.incDep
         in MkPremises (insertMap d.incPath p ps.live)
                       (under c.to d.incPath (targetIndex d) ps.incoming)
                       (under c.from d.incPath (sourceIndex d) ps.outgoing)
                       (foldl max ps.widestColumn (fromCols c ++ toCols c))
      _ => dropPremise d.incPath ps0

||| The declarations indexed at both boundaries: built once per schema and handed to every question about it.
public export
record PremiseIndex where
  constructor MkPremiseIndex
  atStatementEnd : Premises StatementEnd
  atTransactionEnd : Premises TransactionEnd

export
premiseIndex : List Inclusion -> PremiseIndex
premiseIndex ds = MkPremiseIndex (premisesFor StatementEnd ds) (premisesFor TransactionEnd ds)

||| The live premises.
export
premiseLive : Premises b -> PremiseLive b
premiseLive = live

||| A proof that `goal` holds at `b` whenever the premises `ps` do: a path of them that replays forward against their
||| live set (empty: the goal is reflexive), the replay's verdict carried in the type. Minted only by `implies`.
export
data Implication : {0 b : Boundary} -> Premises b -> InclusionDep -> Type where
  Implied : {0 b : Boundary} -> {0 ps : Premises b} -> {0 goal : InclusionDep} -> (path : List (Hop b))
         -> (0 replayed : replayPath (premiseLive ps) goal path = True) -> Implication ps goal

||| The hops an implication composes, in order from the goal's left side to its right.
export
implicationPath : {0 b : Boundary} -> {0 ps : Premises b} -> Implication ps goal -> List (Hop b)
implicationPath (Implied p _) = p

||| The declarations an implication rests on (its surviving assumption set), in path order.
export
premisesOf : {0 b : Boundary} -> {0 ps : Premises b} -> Implication ps goal -> List Inclusion
premisesOf (Implied p _) = map (\s => s.premise.decl) p

-- ---------------------------------------------------------------------------------------------------------------
-- The search, from both sides

||| A search state: a relation and an ordered column sequence of it.
State : Type
State = (QualName, List Bits32)

||| How the backward side reached a state: it is the goal's right side, or it hops forward to `next`.
data Toward : Boundary -> Type where
  AtTarget : Toward b
  Via : (next : State) -> Hop b -> Toward b

||| How the forward side reached a state: it is the goal's left side, or `prev` hops to it.
data From : Boundary -> Type where
  AtSource : From b
  After : (prev : State) -> Hop b -> From b

||| The premises leaving `rel` with their source index, or entering it with their target index.
around : Premises b -> TotalMap QualName (TotalMap DeclPath v) -> QualName -> List (Premise b, v)
around ps side rel = case lookupMap rel side of
  Missing => []
  Found paths => concatMap (\(path, v) => case lookupMap path ps.live of
                                            Found p => [(p, v)]
                                            Missing => []) (mapToList paths)

data Pullback = Preimage (List Bits32) (List Nat) | NoTarget

||| The one preimage of a target sequence through a declaration, with each position's pair, or none.
pullback : TargetIndex -> List Bits32 -> Pullback
pullback _ [] = Preimage [] []
pullback idx (y :: ys) = case lookupMap y idx of
  Missing => NoTarget
  Found (p, x) => case pullback idx ys of
    NoTarget => NoTarget
    Preimage xs picks => Preimage (x :: xs) (p :: picks)

||| The image of a source sequence through a declaration: one image, none (a column no source of it), or several (a
||| column it carries to two targets; the forward side then declines that declaration and stops being complete).
data Push = Image (List Bits32) (List Nat) | NoImage | Branches

push : SourceIndex -> List Bits32 -> Push
push _ [] = Image [] []
push idx (x :: xs) = case lookupMap x idx of
  Missing => NoImage
  Found [(p, t)] => case push idx xs of
    Image ys picks => Image (t :: ys) (p :: picks)
    other => other
  Found _ => case push idx xs of
    NoImage => NoImage
    _ => Branches

record Queue a where
  constructor MkQueue
  front : List a
  back : List a

pop : Queue a -> Lookup (a, Queue a)
pop (MkQueue (x :: xs) back) = Found (x, MkQueue xs back)
pop (MkQueue [] back) = case reverse back of
                          [] => Missing
                          (x :: xs) => Found (x, MkQueue xs [])

pushAll : List a -> Queue a -> Queue a
pushAll xs (MkQueue f b) = MkQueue f (reverse xs ++ b)

||| One side's frontier: its queue, what it has visited and whether it is still exact (the backward side always is;
||| the forward side stops being so once it declines a branching declaration).
record Side (link : Type) where
  constructor MkSide
  queue : Queue State
  seen : TotalMap State link
  exact : Bool

data Expanded link = Grown (Side link) | Met State (Side link)

||| One backward pop: the unvisited preimages of the state, each recorded; stops at the first the forward side holds.
backward : Premises b -> TotalMap State (From b) -> Side (Toward b) -> Lookup (Expanded (Toward b))
backward ps fwd side = case pop side.queue of
  Missing => Missing
  Found (st, rest) => Found (go st (around ps ps.incoming (fst st)) ({ queue := rest } side) [])
  where
    go : State -> List (Premise b, TargetIndex) -> Side (Toward b) -> List State -> Expanded (Toward b)
    go _ [] s acc = Grown ({ queue $= pushAll (reverse acc) } s)
    go st ((p, idx) :: more) s acc = case pullback idx (snd st) of
      NoTarget => go st more s acc
      Preimage xs picks =>
        let pre = (p.decl.incDep.from, xs) in
        if memberMap pre s.seen then go st more s acc else
          let s' = { seen $= insertMap pre (Via st (MkHop p picks)) } s in
          if memberMap pre fwd then Met pre s' else go st more s' (pre :: acc)

||| One forward pop: the unvisited images of the state, each recorded; stops at the first the backward side holds.
forward : Premises b -> TotalMap State (Toward b) -> Side (From b) -> Lookup (Expanded (From b))
forward ps bwd side = case pop side.queue of
  Missing => Missing
  Found (st, rest) => Found (go st (around ps ps.outgoing (fst st)) ({ queue := rest } side) [])
  where
    go : State -> List (Premise b, SourceIndex) -> Side (From b) -> List State -> Expanded (From b)
    go _ [] s acc = Grown ({ queue $= pushAll (reverse acc) } s)
    go st ((p, idx) :: more) s acc = case push idx (snd st) of
      NoImage => go st more s acc
      Branches => go st more ({ exact := False } s) acc
      Image ys picks =>
        let img = (p.decl.incDep.to, ys) in
        if memberMap img s.seen then go st more s acc else
          let s' = { seen $= insertMap img (After st (MkHop p picks)) } s in
          if memberMap img bwd then Met img s' else go st more s' (img :: acc)

data Search : Boundary -> Type where
  Meeting : State -> TotalMap State (From b) -> TotalMap State (Toward b) -> Search b
  Exhausted : Search b
  ||| The bound ran out first: the bound is wrong, the engine's own fault, never "not implied".
  OutOfFuel : Search b

peek : Queue a -> Lookup a
peek (MkQueue (x :: _) _) = Found x
peek (MkQueue [] back) = case reverse back of
                           [] => Missing
                           (x :: _) => Found x

||| How many declarations a state's pop scans on a side.
degree : TotalMap QualName (TotalMap DeclPath v) -> State -> Nat
degree side st = case lookupMap (fst st) side of
  Found paths => mapSize paths
  Missing => 0

||| One pop at a time, from the side whose next state has fewer declarations to scan, until one side reaches a state
||| the other has visited (a path), or an exact side runs out (no path: the backward side is exact always, the
||| forward side while it declined nothing). So the work stays within the cheaper exact side's, on a fan-in as on a
||| fan-out. The premise index is an argument, built before the question. `fuel` exceeds both sides' states together,
||| so it never runs out first.
search : Premises b -> (fuel : Nat) -> Side (From b) -> Side (Toward b) -> Search b
search _ Z _ _ = OutOfFuel
search ps (S k) fwd bwd = case (peek fwd.queue, peek bwd.queue) of
  (_, Missing) => Exhausted
  (Missing, Found _) => if fwd.exact then Exhausted else advanceBack
  (Found f, Found t) => if degree ps.outgoing f <= degree ps.incoming t then advanceForward else advanceBack
  where
    advanceForward : Search b
    advanceForward = case forward ps bwd.seen fwd of
      Found (Met s fwd') => Meeting s fwd'.seen bwd.seen
      Found (Grown fwd') => search ps k fwd' bwd
      Missing => search ps k fwd bwd

    advanceBack : Search b
    advanceBack = case backward ps fwd.seen bwd of
      Found (Met s bwd') => Meeting s fwd.seen bwd'.seen
      Found (Grown bwd') => search ps k fwd bwd'
      Missing => Exhausted

||| The hops from the goal's left side to `st`, by the forward side's links (at most one per visited state).
walkFrom : TotalMap State (From b) -> (fuel : Nat) -> State -> List (Hop b) -> Lookup (List (Hop b))
walkFrom _ Z _ _ = Missing
walkFrom seen (S k) st acc = case lookupMap st seen of
  Missing => Missing
  Found AtSource => Found acc
  Found (After prev hop) => walkFrom seen k prev (hop :: acc)

||| The hops from `st` to the goal's right side, by the backward side's links.
walkToward : TotalMap State (Toward b) -> (fuel : Nat) -> State -> Lookup (List (Hop b))
walkToward _ Z _ = Missing
walkToward seen (S k) st = case lookupMap st seen of
  Missing => Missing
  Found AtTarget => Found []
  Found (Via next hop) => mapLookup (hop ::) (walkToward seen k next)

natPow : Nat -> Nat -> Nat
natPow _ Z = 1
natPow b (S e) = b * natPow b e

||| Both sides' pops together: each side's start, plus (relations, at most two per live declaration) times (columns,
||| at most the widest plus one) to the goal's width, plus each side's final empty pop.
stateBound : Premises b -> InclusionDep -> Nat
stateBound ps goal =
  4 + 2 * (2 * mapSize ps.live * natPow (S (cast ps.widestColumn)) (length (neToList goal.pairs)))

||| The answer to an implication question.
public export
data Answer : {0 b : Boundary} -> Premises b -> InclusionDep -> Type where
  Proved : {0 b : Boundary} -> {0 ps : Premises b} -> {0 goal : InclusionDep} -> Implication ps goal -> Answer ps goal
  NotProved : {0 b : Boundary} -> {0 ps : Premises b} -> {0 goal : InclusionDep} -> Answer ps goal
  ||| The search produced a path the replay refuses: the engine's own fault, never a proof.
  Malformed : {0 b : Boundary} -> {0 ps : Premises b} -> {0 goal : InclusionDep} -> String -> Answer ps goal

||| Whether `goal` holds at `b` whenever the premises `ps` hold.
export
implies : {b : Boundary} -> (ps : Premises b) -> (goal : InclusionDep) -> Answer ps goal
implies ps goal =
  let source = (goal.from, fromCols goal)
      target = (goal.to, toCols goal)
   in if source == target then checked [] else
        case search ps (stateBound ps goal) (MkSide (MkQueue [source] []) (singletonMap source AtSource) True)
                                            (MkSide (MkQueue [target] []) (singletonMap target AtTarget) True) of
          Exhausted => NotProved
          OutOfFuel => Malformed "Analysis.Cover.implies: the state bound ran out before the search"
          Meeting s fwd bwd =>
            case (walkFrom fwd (S (mapSize fwd)) s [], walkToward bwd (S (mapSize bwd)) s) of
              (Found front, Found rest) => checked (front ++ rest)
              _ => Malformed "Analysis.Cover.implies: a meeting state with no path to an end"
  where
    checked : List (Hop b) -> Answer ps goal
    checked path with (replayPath (premiseLive ps) goal path) proof replayed
      _ | True = Proved (Implied path replayed)
      _ | False = Malformed "Analysis.Cover.implies: a search path the replay refuses"
