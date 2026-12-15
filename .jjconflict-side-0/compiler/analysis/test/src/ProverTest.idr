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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.UserName.Literal
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.UserName.Literal
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.UserName.Literal
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.UserName.Literal
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
decl : String -> InclusionDep -> InclusionEnforcement -> InclusionAction -> List Inclusion
=======
decl : String -> InclusionDep -> Boundary -> InclusionAction -> List Inclusion
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
decl : String -> InclusionDep -> Boundary -> InclusionAction -> List Inclusion
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
decl : String -> InclusionDep -> Boundary -> InclusionAction -> List Inclusion
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
decl : String -> InclusionDep -> Boundary -> InclusionAction -> List Inclusion
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
decl n c e a = case mkInclusion (cpath n) c e a of
  IsInclusion d => [d]
  TargetRepeats => []

depsOf : Nat -> Nat -> List Inclusion -> Dependencies
depsOf n arity incs =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkDependencies (mapFromList (map (\i => (rel i, MkRelDeps (map (\c => "c" ++ show c) (take arity [0 .. 16])) (MkNonEmpty (MkNonEmpty 0 []) []) [])) (take n [0 .. 100000]))) incs
=======
  MkDependencies (mapFromList (map (\i => (rel i, MkRelDeps (map (\c => "c" ++ show c) (take arity [0 .. 16])) (MkNonEmpty (MkNonEmpty 0 []) []) [] OwnTable)) (take n [0 .. 100000]))) incs
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  MkDependencies (mapFromList (map (\i => (rel i, MkRelDeps (map (\c => "c" ++ show c) (take arity [0 .. 16])) (MkNonEmpty (MkNonEmpty 0 []) []) [] OwnTable)) (take n [0 .. 100000]))) incs
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  MkDependencies (mapFromList (map (\i => (rel i, MkRelDeps (map (\c => "c" ++ show c) (take arity [0 .. 16])) (MkNonEmpty (MkNonEmpty 0 []) []) [] OwnTable)) (take n [0 .. 100000]))) incs
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  MkDependencies (mapFromList (map (\i => (rel i, MkRelDeps (map (\c => "c" ++ show c) (take arity [0 .. 16])) (MkNonEmpty (MkNonEmpty 0 []) []) [] OwnTable)) (take n [0 .. 100000]))) incs
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

boundaryOfFlag : Bool -> Boundary
boundaryOfFlag False = StatementEnd
boundaryOfFlag True = TransactionEnd

data Verdict = Yes | No | Bad String

verdict : {0 b : Boundary} -> {0 ps : Premises b} -> Answer ps goal -> Verdict
verdict (Proved _) = Yes
verdict NotProved = No
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
verdict (Malformed why) = Bad why
=======
verdict (Malformed why) = Bad (renderDoc (iceDoc why))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
verdict (Malformed why) = Bad (renderDoc (iceDoc why))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
verdict (Malformed why) = Bad (renderDoc (iceDoc why))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
verdict (Malformed why) = Bad (renderDoc (iceDoc why))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    one (i, (p, q), 1) = decl ("e" ++ show i) (incDepOf p q [(0, 0)]) Immediate RestrictChildren
    one (i, (p, q), 2) = decl ("e" ++ show i) (incDepOf p q [(0, 0)]) AtCommit RestrictChildren
=======
    one (i, (p, q), 1) = decl ("e" ++ show i) (incDepOf p q [(0, 0)]) StatementEnd RestrictChildren
    one (i, (p, q), 2) = decl ("e" ++ show i) (incDepOf p q [(0, 0)]) TransactionEnd RestrictChildren
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    one (i, (p, q), 1) = decl ("e" ++ show i) (incDepOf p q [(0, 0)]) StatementEnd RestrictChildren
    one (i, (p, q), 2) = decl ("e" ++ show i) (incDepOf p q [(0, 0)]) TransactionEnd RestrictChildren
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    one (i, (p, q), 1) = decl ("e" ++ show i) (incDepOf p q [(0, 0)]) StatementEnd RestrictChildren
    one (i, (p, q), 2) = decl ("e" ++ show i) (incDepOf p q [(0, 0)]) TransactionEnd RestrictChildren
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    one (i, (p, q), 1) = decl ("e" ++ show i) (incDepOf p q [(0, 0)]) StatementEnd RestrictChildren
    one (i, (p, q), 2) = decl ("e" ++ show i) (incDepOf p q [(0, 0)]) TransactionEnd RestrictChildren
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
                             Found (m, imm) => decl ("s" ++ show i) (incDepOf a b (nth m mappings [])) (if imm then Immediate else AtCommit) RestrictChildren
=======
                             Found (m, imm) => decl ("s" ++ show i) (incDepOf a b (nth m mappings [])) (if imm then StatementEnd else TransactionEnd) RestrictChildren
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
                             Found (m, imm) => decl ("s" ++ show i) (incDepOf a b (nth m mappings [])) (if imm then StatementEnd else TransactionEnd) RestrictChildren
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                             Found (m, imm) => decl ("s" ++ show i) (incDepOf a b (nth m mappings [])) (if imm then StatementEnd else TransactionEnd) RestrictChildren
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                             Found (m, imm) => decl ("s" ++ show i) (incDepOf a b (nth m mappings [])) (if imm then StatementEnd else TransactionEnd) RestrictChildren
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                             Missing => []) (zip [0 .. 3] (zip slots g))

    decide : TotalMap (Nat, Nat, Nat) BitVec -> List (Lookup (Nat, Bool)) -> List (Bool, Verdict)
    decide atoms g =
      let incs = declsOf g in
      [ (within (foldl andV allOnes (map (vecOf atoms) (premises g c))) (vecOf atoms (a, b, m)),
         ask (boundaryOfFlag c) incs (incDepOf a b (nth m goalMappings [])))
      | a <- [0,1,2], b <- [0,1,2], m <- [0 .. 7], c <- [False, True] ]

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Eliminations and effects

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
premisesAt b = concatMap (\d => case premiseAt b d of { IsPremise p => [p]; NotDueAt _ => [] })

checksOn : List DeclaredConstraint -> List Elimination -> Bool
checksOn cs es = accepted (checkEliminations cs es)

entailChecks : List Check
entailChecks =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let d1 = decl "d1" (single 0 1) Immediate RestrictChildren
      d2 = decl "d2" (single 0 1) Immediate RestrictChildren
      dDef = decl "dDef" (single 0 1) AtCommit RestrictChildren
      chain = decl "ab" (single 0 1) Immediate RestrictChildren ++ decl "bc" (single 1 2) Immediate RestrictChildren
              ++ decl "ac" (single 0 2) Immediate RestrictChildren
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let d1 = decl "d1" (single 0 1) StatementEnd RestrictChildren
      d2 = decl "d2" (single 0 1) StatementEnd RestrictChildren
      dDef = decl "dDef" (single 0 1) TransactionEnd RestrictChildren
      chain = decl "ab" (single 0 1) StatementEnd RestrictChildren ++ decl "bc" (single 1 2) StatementEnd RestrictChildren
              ++ decl "ac" (single 0 2) StatementEnd RestrictChildren
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      parallel = d1 ++ d2
      mixed = d1 ++ dDef
      p1 = premisesAt StatementEnd d1
      p2 = premisesAt StatementEnd d2
      bothGone = [ ByImplication (cpath "d1") StatementEnd (map (\p => MkHop p [0]) p2)
                 , ByImplication (cpath "d2") StatementEnd (map (\p => MkHop p [0]) p1) ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      cascadeIncs = decl "child" (single 1 0) Immediate CascadeChildren ++ decl "grand" (single 2 1) Immediate RestrictChildren
      restrictIncs = decl "child" (single 1 0) Immediate RestrictChildren ++ decl "grand" (single 2 1) Immediate RestrictChildren
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      cascadeIncs = decl "child" (single 1 0) StatementEnd CascadeChildren ++ decl "grand" (single 2 1) StatementEnd RestrictChildren
      restrictIncs = decl "child" (single 1 0) StatementEnd RestrictChildren ++ decl "grand" (single 2 1) StatementEnd RestrictChildren
      -- r0's delete cascades to r1 and on to r2, whose loss the restricting r3 -> r2 inclusion must check
      deepIncs = decl "c1" (single 1 0) StatementEnd CascadeChildren ++ decl "c2" (single 2 1) StatementEnd CascadeChildren
                 ++ decl "deep" (single 3 2) StatementEnd RestrictChildren
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      plansFor = \incs, sites, ds => andThen (effectsOf (depsOf 4 2 incs) ds wpath sites) (\w =>
                                       constraintPlans (depsOf 4 2 incs) (map constraintOf incs) [w])
      tuple = MkDeclaredConstraint (cpath "tupleD") (TupleConstraint (rel 3) [0, 1])
      derivedPlans = andThen (effectsOf (depsOf 4 2 []) [(rel 3, [rel 1])] wpath [InsertSite (rel 1)]) (\w =>
                       constraintPlans (depsOf 4 2 []) [tuple] [w])
   in
  [ MkCheck "parallel declarations: the first is eliminated, the second stays enforced"
      (eliminatedPaths (eliminate (depsOf 3 1 parallel) (map constraintOf parallel)) == ["d1"])
  , MkCheck "a chain's composite is eliminated, its links stay"
      (eliminatedPaths (eliminate (depsOf 3 1 chain) (map constraintOf chain)) == ["ac"])
  , MkCheck "the order's checker accepts what eliminate finds"
      (case eliminate (depsOf 3 1 (parallel ++ chain)) (map constraintOf (parallel ++ chain)) of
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
      (eliminatedPaths (eliminate (depsOf 3 1 mixed) (map constraintOf mixed)) == ["dDef"])
  , MkCheck "a deferred goal is implied by an immediate parallel declaration at commit"
      (isYes (ask TransactionEnd d1 (single 0 1)))
  , MkCheck "an immediate goal is not implied by a deferred declaration"
      (not (isYes (ask StatementEnd dDef (single 0 1))))
  , MkCheck "a cascading delete reaches the grandchild's inclusion: checked"
      (planIs (plansFor cascadeIncs [DeleteSite (rel 0) CountUnused] []) wpath (cpath "grand") True)
  , MkCheck "a restricting delete does not reach the grandchild's inclusion: untouched"
      (planIs (plansFor restrictIncs [DeleteSite (rel 0) CountUnused] []) wpath (cpath "grand") False)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , MkCheck "a cascade is never eliminated; a restricting parallel declaration is, by it"
      (eliminatedPaths (eliminate (depsOf 3 1 (decl "c1" (single 0 1) Immediate CascadeChildren ++ d2))
                                  (map constraintOf (decl "c1" (single 0 1) Immediate CascadeChildren ++ d2))) == ["d2"])
  , MkCheck "a put inserts: it reaches the child's inclusion"
      (planIs (plansFor restrictIncs [PutSite (rel 1) ["c0"] ["c1"]] []) wpath (cpath "child") True)
  , MkCheck "an update of a column no inclusion names leaves it untouched"
      (planIs (plansFor restrictIncs [UpdateSite (rel 1) ["c1"] CountUnused] []) wpath (cpath "child") False)
  , MkCheck "an update of an unknown column is an internal error, never an effect dropped"
      (not (accepted (plansFor restrictIncs [UpdateSite (rel 1) ["nope"] CountUnused] [])))
  , MkCheck "an insert into a relation a derived relation reads reaches the derived relation's constraint"
      (planIs derivedPlans wpath (cpath "tupleD") True)
  , MkCheck "two declarations of one path: the later replaces the earlier, never a malformed answer"
      (let dupA = decl "dup" (single 0 1) Immediate RestrictChildren
           dupB = decl "dup" (incDepOf 0 1 [(1, 1)]) Immediate RestrictChildren
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , MkCheck "a cascade two deep is followed to its end beside the write's other deletes: checked"
      (planIs (andThen (effectsOf (depsOf 5 2 deepIncs) [] wpath
                          (replicate 3 (DeleteSite (rel 4) CountUnused) ++ [DeleteSite (rel 0) CountUnused])) (\w =>
                 constraintPlans (depsOf 5 2 deepIncs) (map constraintOf deepIncs) [w]))
              wpath (cpath "deep") True)
  , MkCheck "a cascade is never eliminated; a restricting parallel declaration is, by it"
      (eliminatedPaths (eliminate (depsOf 3 1 (decl "c1" (single 0 1) StatementEnd CascadeChildren ++ d2))
                                  (map constraintOf (decl "c1" (single 0 1) StatementEnd CascadeChildren ++ d2))) == ["d2"])
  , MkCheck "a put inserts: it reaches the child's inclusion"
      (planIs (plansFor restrictIncs [PutSite (rel 1) [Authored (userNameLit "c0")] [Authored (userNameLit "c1")]] []) wpath (cpath "child") True)
  , MkCheck "an update of a column no inclusion names leaves it untouched"
      (planIs (plansFor restrictIncs [UpdateSite (rel 1) [Authored (userNameLit "c1")] CountUnused] []) wpath (cpath "child") False)
  , MkCheck "an update of an unknown column is an internal error, never an effect dropped"
      (not (accepted (plansFor restrictIncs [UpdateSite (rel 1) [Authored (userNameLit "nope")] CountUnused] [])))
  , MkCheck "an insert into a relation a derived relation reads reaches the derived relation's constraint"
      (planIs derivedPlans wpath (cpath "tupleD") True)
  , MkCheck "two declarations of one path: the later replaces the earlier, never a malformed answer"
      (let dupA = decl "dup" (single 0 1) StatementEnd RestrictChildren
           dupB = decl "dup" (incDepOf 0 1 [(1, 1)]) StatementEnd RestrictChildren
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      incs = concatMap (\i => decl ("ch" ++ show i) (incDepOf i (S i) ps) Immediate RestrictChildren) (take (pred n) [0 .. 100000])
=======
      incs = concatMap (\i => decl ("ch" ++ show i) (incDepOf i (S i) ps) StatementEnd RestrictChildren) (take (pred n) [0 .. 100000])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      incs = concatMap (\i => decl ("ch" ++ show i) (incDepOf i (S i) ps) StatementEnd RestrictChildren) (take (pred n) [0 .. 100000])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      incs = concatMap (\i => decl ("ch" ++ show i) (incDepOf i (S i) ps) StatementEnd RestrictChildren) (take (pred n) [0 .. 100000])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      incs = concatMap (\i => decl ("ch" ++ show i) (incDepOf i (S i) ps) StatementEnd RestrictChildren) (take (pred n) [0 .. 100000])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
   in (incs, incDepOf 0 (pred n) ps)

||| Width-k declarations whose source repeats one column: r(i)[0, 0, ..] ⊆ r(i+1)[0, 1, ..], a chain of `n`; the
||| goal repeats too. Forward, each hop would carry column 0 to every one of k images (k^k sequences).
repeatedCase : Nat -> Nat -> (List Inclusion, InclusionDep)
repeatedCase n k =
  let ts = map (\c => the Bits32 (cast c)) (take k [0 .. 64])
      rep = map (\t => (0, t)) ts
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      incs = concatMap (\i => decl ("rp" ++ show i) (incDepOf i (S i) rep) Immediate RestrictChildren) (take (pred n) [0 .. 100000])
=======
      incs = concatMap (\i => decl ("rp" ++ show i) (incDepOf i (S i) rep) StatementEnd RestrictChildren) (take (pred n) [0 .. 100000])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      incs = concatMap (\i => decl ("rp" ++ show i) (incDepOf i (S i) rep) StatementEnd RestrictChildren) (take (pred n) [0 .. 100000])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      incs = concatMap (\i => decl ("rp" ++ show i) (incDepOf i (S i) rep) StatementEnd RestrictChildren) (take (pred n) [0 .. 100000])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      incs = concatMap (\i => decl ("rp" ++ show i) (incDepOf i (S i) rep) StatementEnd RestrictChildren) (take (pred n) [0 .. 100000])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
   in (incs, incDepOf 0 (pred n) (map (\t => (0, t)) ts))

||| A ring of `n` unary declarations r0 -> r1 -> .. -> r0, and the goal r(n) -> r0 from a relation outside it (never
||| implied: the backward search walks the whole ring first).
cycleCase : Nat -> (List Inclusion, InclusionDep)
cycleCase n =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let incs = concatMap (\i => decl ("cy" ++ show i) (single i (if S i == n then 0 else S i)) Immediate RestrictChildren) (take n [0 .. 100000])
=======
  let incs = concatMap (\i => decl ("cy" ++ show i) (single i (if S i == n then 0 else S i)) StatementEnd RestrictChildren) (take n [0 .. 100000])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  let incs = concatMap (\i => decl ("cy" ++ show i) (single i (if S i == n then 0 else S i)) StatementEnd RestrictChildren) (take n [0 .. 100000])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let incs = concatMap (\i => decl ("cy" ++ show i) (single i (if S i == n then 0 else S i)) StatementEnd RestrictChildren) (take n [0 .. 100000])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let incs = concatMap (\i => decl ("cy" ++ show i) (single i (if S i == n then 0 else S i)) StatementEnd RestrictChildren) (take n [0 .. 100000])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
   in (incs, single n 0)

||| `n` relations each declared into r0, and the goal r(n-1) -> r0.
fanInCase : Nat -> (List Inclusion, InclusionDep)
fanInCase n =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let incs = concatMap (\i => decl ("fi" ++ show i) (single (S i) 0) Immediate RestrictChildren) (take n [0 .. 100000])
=======
  let incs = concatMap (\i => decl ("fi" ++ show i) (single (S i) 0) StatementEnd RestrictChildren) (take n [0 .. 100000])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  let incs = concatMap (\i => decl ("fi" ++ show i) (single (S i) 0) StatementEnd RestrictChildren) (take n [0 .. 100000])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let incs = concatMap (\i => decl ("fi" ++ show i) (single (S i) 0) StatementEnd RestrictChildren) (take n [0 .. 100000])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let incs = concatMap (\i => decl ("fi" ++ show i) (single (S i) 0) StatementEnd RestrictChildren) (take n [0 .. 100000])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
   in (incs, single n 0)

||| A chain of 10 beside `n` irrelevant declarations among other relations.
irrelevantCase : Nat -> (List Inclusion, InclusionDep)
irrelevantCase n =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  let chainIncs = concatMap (\i => decl ("ch" ++ show i) (single i (S i)) Immediate RestrictChildren) (take 9 [0 .. 10])
      noise = concatMap (\i => decl ("ir" ++ show i) (single (10 + i) (11 + i)) Immediate RestrictChildren) (take n [0 .. 100000])
=======
  let chainIncs = concatMap (\i => decl ("ch" ++ show i) (single i (S i)) StatementEnd RestrictChildren) (take 9 [0 .. 10])
      noise = concatMap (\i => decl ("ir" ++ show i) (single (10 + i) (11 + i)) StatementEnd RestrictChildren) (take n [0 .. 100000])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  let chainIncs = concatMap (\i => decl ("ch" ++ show i) (single i (S i)) StatementEnd RestrictChildren) (take 9 [0 .. 10])
      noise = concatMap (\i => decl ("ir" ++ show i) (single (10 + i) (11 + i)) StatementEnd RestrictChildren) (take n [0 .. 100000])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let chainIncs = concatMap (\i => decl ("ch" ++ show i) (single i (S i)) StatementEnd RestrictChildren) (take 9 [0 .. 10])
      noise = concatMap (\i => decl ("ir" ++ show i) (single (10 + i) (11 + i)) StatementEnd RestrictChildren) (take n [0 .. 100000])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let chainIncs = concatMap (\i => decl ("ch" ++ show i) (single i (S i)) StatementEnd RestrictChildren) (take 9 [0 .. 10])
      noise = concatMap (\i => decl ("ir" ++ show i) (single (10 + i) (11 + i)) StatementEnd RestrictChildren) (take n [0 .. 100000])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
          , ("chain of 10 beside 10,000 irrelevant declarations", True, irrelevantCase 10000) ]
  t0 <- clockTime Monotonic
  let (big, _) = chainCase 2000 1
  let es = eliminate (depsOf 2000 1 big) (map constraintOf big)
  ne <- pure (length (eliminatedPaths es))
  t1 <- clockTime Monotonic
  putStrLn ("  eliminate over a chain of 2,000 declarations: " ++ show ne ++ " entries in "
            ++ show (toNano (timeDifference t1 t0) `div` 1000) ++ " us")
  let ok = u.unsound == 0 && u.missed == 0 && u.malformed == 0 && b.unsound == 0 && b.malformed == 0
           && isNil failed && all id ms
  if ok then exitSuccess else exitFailure
