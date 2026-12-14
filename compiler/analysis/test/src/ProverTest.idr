||| Lane PROVER: the inclusion prover against independent oracles, the elimination order's checker with negative
||| controls, the write effects, and the prover's cost on chains, repeated sources, cycles, fan-in and irrelevant
||| declarations.
|||
||| The oracles enumerate memberships and databases directly and test tuple membership; neither runs a graph search.
|||
|||   1. Unary: three unary relations, each of the six directed non-self edges absent, immediate or deferred (3^6
|||      graphs); every ordered endpoint pair at both boundaries; the eight memberships of one element (unary inclusion
|||      implication is decided by single elements). 13,122 decisions.
|||   2. Binary: three binary relations over the domain {0, 1} (16 contents each, 4,096 databases); four declaration
|||      slots (two parallel on one pair, a chain link, a self-loop), each absent or an identity, a swap, a repeated
|||      source or either unary projection, immediate or deferred (11^4 graphs); goals over every ordered relation pair
|||      by those, a cross projection, a repeated target and a column repeated on both sides, at both boundaries. A goal is implied when every database satisfying the premises due at its boundary satisfies it.
|||      The domain is bounded, so the oracle can only over-approve: a proof the oracle refutes is a real
|||      counterexample (unsound); a goal it approves and the prover does not is reported, not failed.
module ProverTest

import Data.Bits
import Data.List
import System
import System.Clock
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Check.Schema
import Grizzle.Logical.Write
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Entails

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Builders

rel : Nat -> QualName
rel i = MkQualName (MkSchemaName "t") ("r" ++ show i)

cpath : String -> DeclPath
cpath n = MkDeclPath DeclConstraint (MkQualName (MkSchemaName "t") n)

incDepOf : Nat -> Nat -> List (Bits32, Bits32) -> InclusionDep
incDepOf a b [] = MkInclusionDep (rel a) (rel b) (MkNonEmpty (0, 0) [])
incDepOf a b (p :: ps) = MkInclusionDep (rel a) (rel b) (MkNonEmpty p ps)

||| A declaration; a repeated target is no declaration (`mkInclusion` refuses it), so the builders never state one.
decl : String -> InclusionDep -> InclusionEnforcement -> InclusionAction -> List Inclusion
decl n c e a = case mkInclusion (cpath n) c e a of
  IsInclusion d => [d]
  TargetRepeats => []

depsOf : Nat -> Nat -> List Inclusion -> Dependencies
depsOf n arity incs =
  MkDependencies (mapFromList (map (\i => (rel i, MkRelDeps (map (\c => "c" ++ show c) (take arity [0 .. 16])) (MkNonEmpty (MkNonEmpty 0 []) []) [])) (take n [0 .. 100000]))) incs

boundaryOfFlag : Bool -> Boundary
boundaryOfFlag False = StatementEnd
boundaryOfFlag True = TransactionEnd

data Verdict = Yes | No | Bad String

verdict : {0 b : Boundary} -> {0 ps : Premises b} -> Answer ps goal -> Verdict
verdict (Proved _) = Yes
verdict NotProved = No
verdict (Malformed why) = Bad why

ask : Boundary -> List Inclusion -> InclusionDep -> Verdict
ask b incs goal = verdict (implies (premisesFor b incs) goal)

isYes : Verdict -> Bool
isYes Yes = True
isYes _ = False

isBad : Verdict -> Bool
isBad (Bad _) = True
isBad _ = False

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Unary

edges : List (Nat, Nat)
edges = [(0,1),(0,2),(1,0),(1,2),(2,0),(2,1)]

||| Each edge's state: 0 absent, 1 immediate, 2 deferred.
graphs : Nat -> List (List Nat)
graphs Z = [[]]
graphs (S k) = [s :: g | s <- [0,1,2], g <- graphs k]

bitsOf : Nat -> List Bool
bitsOf m = let b = the Bits32 (cast m) in [b `mod` 2 == 1, (b `div` 2) `mod` 2 == 1, b `div` 4 == 1]

at : List Bool -> Nat -> Bool
at bs i = case drop i bs of { (b :: _) => b; [] => False }

unaryOracle : List Nat -> Nat -> Nat -> Bool -> Bool
unaryOracle g a b commit =
  all (\m => not (legal m) || not (at m a) || at m b) (map bitsOf [0..7])
  where
    due : Nat -> Bool
    due s = s == 1 || (commit && s == 2)
    legal : List Bool -> Bool
    legal m = all (\((p, q), s) => not (due s) || not (at m p) || at m q) (zip edges g)

unaryIncs : List Nat -> List Inclusion
unaryIncs g = concatMap one (zip [0 .. 5] (zip edges g))
  where
    one : (Nat, (Nat, Nat), Nat) -> List Inclusion
    one (i, (p, q), 1) = decl ("e" ++ show i) (incDepOf p q [(0, 0)]) Immediate RestrictChildren
    one (i, (p, q), 2) = decl ("e" ++ show i) (incDepOf p q [(0, 0)]) AtCommit RestrictChildren
    one _ = []

record Tally where
  constructor MkTally
  decisions : Nat
  unsound : Nat
  missed : Nat
  malformed : Nat

tally : List (Bool, Verdict) -> Tally
tally = foldl add (MkTally 0 0 0 0)
  where
    add : Tally -> (Bool, Verdict) -> Tally
    add t (o, v) = case v of
      Bad _ => { decisions $= S, malformed $= S } t
      Yes => if o then { decisions $= S } t else { decisions $= S, unsound $= S } t
      No => if o then { decisions $= S, missed $= S } t else { decisions $= S } t

showTally : String -> Tally -> String
showTally n t = n ++ ": decisions " ++ show t.decisions ++ ", unsound " ++ show t.unsound ++ ", missed " ++ show t.missed
                ++ ", malformed " ++ show t.malformed

unaryCheck : Tally
unaryCheck = tally [ (unaryOracle g a b c, ask (boundaryOfFlag c) (unaryIncs g) (incDepOf a b [(0, 0)]))
                   | g <- graphs 6, a <- [0,1,2], b <- [0,1,2], c <- [False, True] ]

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Binary over {0, 1}: 4,096 databases as 64 words of 64 bits

||| The tuples of a content (four bits: tuple (x, y) is bit 2x + y).
tuples : Nat -> List (Bits32, Bits32)
tuples c = [ (x, y) | x <- [0, 1], y <- [0, 1], (the Bits32 (cast c) `div` weight (2 * x + y)) `mod` 2 == 1 ]
  where
    weight : Bits32 -> Bits32
    weight 0 = 1
    weight 1 = 2
    weight 2 = 4
    weight _ = 8

content : Nat -> Nat -> Nat
content db r = let d = the Bits32 (cast db) in cast ((d `div` (if r == 0 then 1 else if r == 1 then 16 else 256)) `mod` 16)

colOf : (Bits32, Bits32) -> Bits32 -> Bits32
colOf (x, _) 0 = x
colOf (_, y) _ = y

||| Whether `from[f..] ⊆ to[t..]` holds in database `db`: each row of `from` meets a row of `to` agreeing on the pairs.
holds : InclusionDep -> Nat -> Bool
holds c db =
  all (\r => any (\s => all (\(f, t) => colOf r f == colOf s t) (neToList c.pairs)) (tuples (content db (idx c.to))))
      (tuples (content db (idx c.from)))
  where
    idx : QualName -> Nat
    idx q = if q == rel 0 then 0 else if q == rel 1 then 1 else 2

BitVec : Type
BitVec = List Bits64

bitVec : (Nat -> Bool) -> BitVec
bitVec p = map word [0 .. 63]
  where
    word : Nat -> Bits64
    word w = foldl (\acc, i => acc * 2 + (if p (64 * w + i) then 1 else 0)) 0 (reverse [0 .. 63])

andV : BitVec -> BitVec -> BitVec
andV = zipWith (.&.)

allOnes : BitVec
allOnes = replicate 64 (complement 0)

within : BitVec -> BitVec -> Bool
within a b = all (\(x, y) => x .&. complement y == 0) (zip a b)

||| Declaration mappings (targets distinct): identity, swap, repeated source, and the two unary ones.
mappings : List (List (Bits32, Bits32))
mappings = [[(0,0),(1,1)], [(0,1),(1,0)], [(0,0),(0,1)], [(0,0)], [(1,1)]]

||| Goal mappings: the declarations', a cross projection, a repeated target, and a repeated column on both sides.
goalMappings : List (List (Bits32, Bits32))
goalMappings = mappings ++ [[(1,0)], [(0,0),(1,0)], [(0,0),(0,0)]]

||| Two parallel slots on (r0, r1) (two unary declarations never make a binary one), a chain link, and a self-loop.
slots : List (Nat, Nat)
slots = [(0,1),(0,1),(1,2),(0,0)]

||| A slot's option: absent, else (mapping index, immediate?).
options : List (Lookup (Nat, Bool))
options = Missing :: [Found (m, i) | m <- [0 .. 4], i <- [True, False]]

binaryGraphs : Nat -> List (List (Lookup (Nat, Bool)))
binaryGraphs Z = [[]]
binaryGraphs (S k) = [o :: g | o <- options, g <- binaryGraphs k]

nth : Nat -> List a -> a -> a
nth i xs d = case indexList i xs of { Found x => x; Missing => d }

binaryCheck : Tally
binaryCheck =
  let atoms = mapFromList [ ((a, b, m), bitVec (holds (incDepOf a b mp)))
                          | a <- [0,1,2], b <- [0,1,2], (m, mp) <- zip [0 .. 7] goalMappings ]
   in tally (concatMap (decide atoms) (binaryGraphs 4))
  where
    vecOf : TotalMap (Nat, Nat, Nat) BitVec -> (Nat, Nat, Nat) -> BitVec
    vecOf atoms k = case lookupMap k atoms of { Found v => v; Missing => replicate 64 0 }

    premises : List (Lookup (Nat, Bool)) -> Bool -> List (Nat, Nat, Nat)
    premises g commit = concatMap (\((a, b), o) => case o of
                                     Found (m, imm) => if imm || commit then [(a, b, m)] else []
                                     Missing => []) (zip slots g)

    declsOf : List (Lookup (Nat, Bool)) -> List Inclusion
    declsOf g = concatMap (\(i, ((a, b), o)) => case o of
                             Found (m, imm) => decl ("s" ++ show i) (incDepOf a b (nth m mappings [])) (if imm then Immediate else AtCommit) RestrictChildren
                             Missing => []) (zip [0 .. 3] (zip slots g))

    decide : TotalMap (Nat, Nat, Nat) BitVec -> List (Lookup (Nat, Bool)) -> List (Bool, Verdict)
    decide atoms g =
      let incs = declsOf g in
      [ (within (foldl andV allOnes (map (vecOf atoms) (premises g c))) (vecOf atoms (a, b, m)),
         ask (boundaryOfFlag c) incs (incDepOf a b (nth m goalMappings [])))
      | a <- [0,1,2], b <- [0,1,2], m <- [0 .. 7], c <- [False, True] ]

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Eliminations and effects

elim : Dependencies -> List DeclaredConstraint -> Outcome (List Elimination)
elim d cs = eliminate d (premiseIndex d.inclusions) cs

constraintOf : Inclusion -> DeclaredConstraint
constraintOf d = MkDeclaredConstraint d.incPath (InclusionConstraint d)

eliminatedPaths : Outcome (List Elimination) -> List String
eliminatedPaths (Done es) = map name es
  where
    name : Elimination -> String
    name (BySmallerKey p _ _) = p.declName.name
    name (ByImplication p _ _) = p.declName.name
eliminatedPaths _ = ["<not done>"]

accepted : Outcome a -> Bool
accepted (Done _) = True
accepted _ = False

planIs : Outcome ConstraintPlans -> DeclPath -> DeclPath -> Bool -> Bool
planIs (Done plans) w c checked = isChecked (constraintPlanOf plans w c) == checked
planIs _ _ _ _ = False

wpath : DeclPath
wpath = MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "t") "w")

single : Nat -> Nat -> InclusionDep
single a b = incDepOf a b [(0, 0)]

record Check where
  constructor MkCheck
  name : String
  ok : Bool

premisesAt : (b : Boundary) -> List Inclusion -> List (Premise b)
premisesAt b = concatMap (\d => case premiseAt b d of { IsPremise p => [p]; _ => [] })

ins : Nat -> ChangeEffect
ins i = MkChangeEffect (InsertOp RefuseConflict) (rel i) []

del : Nat -> ChangeEffect
del i = MkChangeEffect DeleteOp (rel i) []

effectKey : Effect -> (Nat, QualName, List Bits32)
effectKey (Inserts q) = (0, q, [])
effectKey (Deletes q) = (1, q, [])
effectKey (Updates q cs) = (2, q, cs)

||| The effects of a list of changes, as a set of (kind, relation, columns).
effectSet : Dependencies -> Derivations -> List ChangeEffect -> List (Nat, QualName, List Bits32)
effectSet d ds cs = case effectsOf d ds wpath cs of
  Done w => mapKeys (mapFromList (map (\e => (effectKey e, ())) (effectList w)))
  _ => []

subsets : List a -> List (List a)
subsets [] = [[]]
subsets (x :: xs) = let r = subsets xs in r ++ map (x ::) r

checksOn : List DeclaredConstraint -> List Elimination -> Bool
checksOn cs es = accepted (checkEliminations cs es)

entailChecks : List Check
entailChecks =
  let d1 = decl "d1" (single 0 1) Immediate RestrictChildren
      d2 = decl "d2" (single 0 1) Immediate RestrictChildren
      dDef = decl "dDef" (single 0 1) AtCommit RestrictChildren
      chain = decl "ab" (single 0 1) Immediate RestrictChildren ++ decl "bc" (single 1 2) Immediate RestrictChildren
              ++ decl "ac" (single 0 2) Immediate RestrictChildren
      parallel = d1 ++ d2
      mixed = d1 ++ dDef
      p1 = premisesAt StatementEnd d1
      p2 = premisesAt StatementEnd d2
      bothGone = [ ByImplication (cpath "d1") StatementEnd (map (\p => MkHop p [0]) p2)
                 , ByImplication (cpath "d2") StatementEnd (map (\p => MkHop p [0]) p1) ]
      cascadeIncs = decl "child" (single 1 0) Immediate CascadeChildren ++ decl "grand" (single 2 1) Immediate RestrictChildren
      restrictIncs = decl "child" (single 1 0) Immediate RestrictChildren ++ decl "grand" (single 2 1) Immediate RestrictChildren
      plansFor = \incs, sites, ds => andThen (effectsOf (depsOf 4 2 incs) ds wpath sites) (\w =>
                                       constraintPlans (depsOf 4 2 incs) (map constraintOf incs) [w])
      tuple = MkDeclaredConstraint (cpath "tupleD") (TupleConstraint (rel 3) [0, 1])
      derivedPlans = andThen (effectsOf (depsOf 4 2 []) [(rel 3, [rel 1])] wpath [ins 1]) (\w =>
                       constraintPlans (depsOf 4 2 []) [tuple] [w])
   in
  [ MkCheck "parallel declarations: the first is eliminated, the second stays enforced"
      (eliminatedPaths (elim (depsOf 3 1 parallel) (map constraintOf parallel)) == ["d1"])
  , MkCheck "a chain's composite is eliminated, its links stay"
      (eliminatedPaths (elim (depsOf 3 1 chain) (map constraintOf chain)) == ["ac"])
  , MkCheck "the order's checker accepts what eliminate finds"
      (case elim (depsOf 3 1 (parallel ++ chain)) (map constraintOf (parallel ++ chain)) of
         Done es => checksOn (map constraintOf (parallel ++ chain)) es
         _ => False)
  , MkCheck "negative control: two mutually implying declarations both eliminated is refused"
      (length p1 == 1 && length p2 == 1 && not (checksOn (map constraintOf parallel) bothGone))
  , MkCheck "negative control: a constraint eliminated by a path through itself is refused"
      (not (checksOn (map constraintOf parallel) [ByImplication (cpath "d1") StatementEnd (map (\p => MkHop p [0]) p1)]))
  , MkCheck "negative control: a path with a wrong pair pick is refused"
      (not (checksOn (map constraintOf parallel) [ByImplication (cpath "d1") StatementEnd (map (\p => MkHop p [1]) p2)]))
  , MkCheck "a deferred declaration is no premise at a statement's end (the type has no value for it)"
      (isNil (premisesAt StatementEnd dDef) && length (premisesAt TransactionEnd dDef) == 1)
  , MkCheck "an immediate declaration is not eliminated by a deferred parallel one"
      (eliminatedPaths (elim (depsOf 3 1 mixed) (map constraintOf mixed)) == ["dDef"])
  , MkCheck "a deferred goal is implied by an immediate parallel declaration at commit"
      (isYes (ask TransactionEnd d1 (single 0 1)))
  , MkCheck "an immediate goal is not implied by a deferred declaration"
      (not (isYes (ask StatementEnd dDef (single 0 1))))
  , MkCheck "a cascading delete reaches the grandchild's inclusion: checked"
      (planIs (plansFor cascadeIncs [del 0] []) wpath (cpath "grand") True)
  , MkCheck "a restricting delete does not reach the grandchild's inclusion: untouched"
      (planIs (plansFor restrictIncs [del 0] []) wpath (cpath "grand") False)
  , MkCheck "a cascade is never eliminated, nor a premise of a restricting declaration"
      (eliminatedPaths (elim (depsOf 3 1 (decl "c1" (single 0 1) Immediate CascadeChildren ++ d2))
                                  (map constraintOf (decl "c1" (single 0 1) Immediate CascadeChildren ++ d2))) == [])
  , MkCheck "a put inserts: it reaches the child's inclusion"
      (planIs (plansFor restrictIncs [MkChangeEffect PutOp (rel 1) ["c1"]] []) wpath (cpath "child") True)
  , MkCheck "an update of a column no inclusion names leaves it untouched"
      (planIs (plansFor restrictIncs [MkChangeEffect UpdateOp (rel 1) ["c1"]] []) wpath (cpath "child") False)
  , MkCheck "an update of an unknown column is an internal error, never an effect dropped"
      (not (accepted (plansFor restrictIncs [MkChangeEffect UpdateOp (rel 1) ["nope"]] [])))
  , MkCheck "an insert into a relation a derived relation reads reaches the derived relation's constraint"
      (planIs derivedPlans wpath (cpath "tupleD") True)
  , MkCheck "red-team 1: four deletes of one parent reach every cascade (the fuel was spent per queued duplicate)"
      (let incs = decl "child" (single 1 0) Immediate CascadeChildren ++ decl "grand" (single 2 1) Immediate CascadeChildren
                  ++ decl "great" (single 3 2) Immediate RestrictChildren
           pl = plansFor incs [del 0, del 0, del 0, del 0] []
        in planIs pl wpath (cpath "great") True && elem (1, rel 2, []) (effectSet (depsOf 4 2 incs) [] [del 0, del 0, del 0, del 0]))
  , MkCheck "red-team 1: effects are monotone in the changes (every subset of a pool, every one-change extension)"
      (let incs = decl "child" (single 1 0) Immediate CascadeChildren ++ decl "grand" (single 2 1) Immediate CascadeChildren
                  ++ decl "great" (single 3 2) Immediate RestrictChildren
           ds = [(rel 4, [rel 3])]
           d = depsOf 5 2 incs
           pool = [del 0, del 0, del 1, ins 3, MkChangeEffect UpdateOp (rel 1) ["c1"], MkChangeEffect PutOp (rel 2) ["c0"]]
        in all (\sub => all (\c => all (\e => elem e (effectSet d ds (c :: sub))) (effectSet d ds sub)) pool) (subsets pool))
  , MkCheck "red-team 2: a cascading chain is no premise of a restricting goal (a <= b, b <= c cascade; a <= c restrict)"
      (let incs = decl "ab" (single 0 1) Immediate CascadeChildren ++ decl "bc" (single 1 2) Immediate CascadeChildren
                  ++ decl "ac" (single 0 2) Immediate RestrictChildren
        in eliminatedPaths (elim (depsOf 3 1 incs) (map constraintOf incs)) == []
           && not (isYes (ask StatementEnd (take 2 incs) (single 0 2))))
  , MkCheck "red-team 3: a reached constraint is checked even when the others imply it (its error name is observable)"
      (let pl = plansFor chain [ins 0] [] in planIs pl wpath (cpath "ac") True
         && (case pl of { Done p => map (.name) (map (.declName) (eliminatedConstraints p.redundant)) == ["ac"]; _ => False }))
  , MkCheck "red-team 5: an update that writes a key column reaches the inclusion over it"
      (planIs (plansFor restrictIncs [MkChangeEffect UpdateOp (rel 1) ["c0"]] []) wpath (cpath "child") True)
  , MkCheck "red-team 6: a derived relation's change cascades (r1 feeds derived r3; r4 <= r3 cascades; r5 <= r4 restricts)"
      (let incs = decl "fromDerived" (single 4 3) Immediate CascadeChildren ++ decl "deep" (single 5 4) Immediate RestrictChildren
           pl = andThen (effectsOf (depsOf 6 2 incs) [(rel 3, [rel 1])] wpath [ins 1]) (\w =>
                  constraintPlans (depsOf 6 2 incs) (map constraintOf incs) [w])
        in planIs pl wpath (cpath "deep") True)
  , MkCheck "two declarations of one path: the later replaces the earlier, never a malformed answer"
      (let dupA = decl "dup" (single 0 1) Immediate RestrictChildren
           dupB = decl "dup" (incDepOf 0 1 [(1, 1)]) Immediate RestrictChildren
        in not (isBad (ask StatementEnd (dupA ++ dupB) (single 0 1)))
           && not (isYes (ask StatementEnd (dupA ++ dupB) (single 0 1)))
           && isYes (ask StatementEnd (dupA ++ dupB) (incDepOf 0 1 [(1, 1)])))
  , MkCheck "a dropped premise leaves no orphan: its relation's other paths still answer"
      (let ps = dropPremise (cpath "d1") (premisesFor StatementEnd (d1 ++ d2)) in
       case implies ps (single 0 1) of { Proved _ => True; _ => False })
  , MkCheck "negative control: replay refuses a deferred premise against a statement-end live set"
      (isNil (premisesAt StatementEnd dDef)
       && not (replayPath (liveAt TransactionEnd []) (single 0 1) (map (\p => MkHop p [0]) (premisesAt TransactionEnd dDef))))
  ]

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Cost

||| `n` relations in a chain r0 -> r1 -> .. of width-k identity declarations; the goal r0 -> r(n-1).
chainCase : Nat -> Nat -> (List Inclusion, InclusionDep)
chainCase n k =
  let ps = map (\c => (the Bits32 (cast c), the Bits32 (cast c))) (take k [0 .. 64])
      incs = concatMap (\i => decl ("ch" ++ show i) (incDepOf i (S i) ps) Immediate RestrictChildren) (take (pred n) [0 .. 100000])
   in (incs, incDepOf 0 (pred n) ps)

||| Width-k declarations whose source repeats one column: r(i)[0, 0, ..] ⊆ r(i+1)[0, 1, ..], a chain of `n`; the
||| goal repeats too. Forward, each hop would carry column 0 to every one of k images (k^k sequences).
repeatedCase : Nat -> Nat -> (List Inclusion, InclusionDep)
repeatedCase n k =
  let ts = map (\c => the Bits32 (cast c)) (take k [0 .. 64])
      rep = map (\t => (0, t)) ts
      incs = concatMap (\i => decl ("rp" ++ show i) (incDepOf i (S i) rep) Immediate RestrictChildren) (take (pred n) [0 .. 100000])
   in (incs, incDepOf 0 (pred n) (map (\t => (0, t)) ts))

||| A ring of `n` unary declarations r0 -> r1 -> .. -> r0, and the goal r(n) -> r0 from a relation outside it (never
||| implied: the backward search walks the whole ring first).
cycleCase : Nat -> (List Inclusion, InclusionDep)
cycleCase n =
  let incs = concatMap (\i => decl ("cy" ++ show i) (single i (if S i == n then 0 else S i)) Immediate RestrictChildren) (take n [0 .. 100000])
   in (incs, single n 0)

||| `n` relations each declared into r0, and the goal r(n-1) -> r0.
fanInCase : Nat -> (List Inclusion, InclusionDep)
fanInCase n =
  let incs = concatMap (\i => decl ("fi" ++ show i) (single (S i) 0) Immediate RestrictChildren) (take n [0 .. 100000])
   in (incs, single n 0)

||| r0 declared into each of `n` relations, and the goal r0 -> r(n).
fanOutCase : Nat -> (List Inclusion, InclusionDep)
fanOutCase n =
  let incs = concatMap (\i => decl ("fo" ++ show i) (single 0 (S i)) Immediate RestrictChildren) (take n [0 .. 100000])
   in (incs, single 0 n)

||| A chain of 10 beside `n` irrelevant declarations among other relations.
irrelevantCase : Nat -> (List Inclusion, InclusionDep)
irrelevantCase n =
  let chainIncs = concatMap (\i => decl ("ch" ++ show i) (single i (S i)) Immediate RestrictChildren) (take 9 [0 .. 10])
      noise = concatMap (\i => decl ("ir" ++ show i) (single (10 + i) (11 + i)) Immediate RestrictChildren) (take n [0 .. 100000])
   in (noise ++ chainIncs, single 0 9)

||| Times the index build and the question apart; each forced before the clock is read.
measure : String -> Bool -> (List Inclusion, InclusionDep) -> IO Bool
measure name expect (incs, goal) = do
  t0 <- clockTime Monotonic
  let ps = premisesFor StatementEnd incs
  n <- pure (mapSize (premiseLive ps))
  t1 <- clockTime Monotonic
  let v = verdict (implies ps goal)
  r <- pure (isYes v)
  t2 <- clockTime Monotonic
  putStrLn ("  " ++ name ++ ": " ++ (if r then "implied" else "not implied") ++ "; index of " ++ show n ++ " in "
            ++ show (toNano (timeDifference t1 t0) `div` 1000) ++ " us, question in "
            ++ show (toNano (timeDifference t2 t1) `div` 1000) ++ " us")
  pure (r == expect && not (isBad v))

main : IO ()
main = do
  let u = unaryCheck
  putStrLn (showTally "unary" u)
  let b = binaryCheck
  putStrLn (showTally "binary" b)
  let failed = filter (\c => not c.ok) entailChecks
  putStrLn ("entails: " ++ show (length entailChecks) ++ " checks, " ++ show (length failed) ++ " failed")
  traverse_ (\c => putStrLn ("  FAILED: " ++ c.name)) failed
  putStrLn "cost (statement-end goals):"
  ms <- traverse (\(n, e, c) => measure n e c)
          [ ("chain of 1,000, width 1", True, chainCase 1000 1)
          , ("chain of 200, width 8", True, chainCase 200 8)
          , ("repeated source, chain of 100, width 8", True, repeatedCase 100 8)
          , ("cycle of 1,000, goal outside", False, cycleCase 1000)
          , ("fan-in of 1,000", True, fanInCase 1000)
          , ("fan-out of 1,000", True, fanOutCase 1000)
          , ("chain of 10 beside 10,000 irrelevant declarations", True, irrelevantCase 10000) ]
  t0 <- clockTime Monotonic
  let (big, _) = chainCase 2000 1
  let es = elim (depsOf 2000 1 big) (map constraintOf big)
  ne <- pure (length (eliminatedPaths es))
  t1 <- clockTime Monotonic
  putStrLn ("  eliminate over a chain of 2,000 declarations: " ++ show ne ++ " entries in "
            ++ show (toNano (timeDifference t1 t0) `div` 1000) ++ " us")
  let ok = u.unsound == 0 && u.missed == 0 && u.malformed == 0 && b.unsound == 0 && b.malformed == 0
           && isNil failed && all id ms
  if ok then exitSuccess else exitFailure
