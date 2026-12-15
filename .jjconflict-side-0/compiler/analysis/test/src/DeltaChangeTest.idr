||| Lane C-DELTA: the incremental equation, checked by exhaustive finite search.
|||
|||     materialize(Q, D + d) = consolidate(materialize(Q, D) + change(Q, D, d))
|||
||| For each shape below and every pair of old and new states of two keyed binary relations over {0, 1}, the signed
||| sum of the delta terms `deltaOf` derives for each block (the root's and each non-linear position's input) equals
||| the exact change of that block, evaluated independently over finite Z-sets. A non-linear position read inside a
||| term takes its exact change, so each block's telescoping, union arms and antijoin reading are what is checked; a
||| term changing such a position without that position's block fails, and a block inside a binding's body is checked
||| under the binding. Every shape here is incremental, so `NotIncremental` fails too.
||| Beside it: `Unaffected` holds only where nothing changes, a delta's stated polarity only where the change carries
||| no row of the other sign, and `ImpliedByPolarity` only where no row is added.
|||
||| Negative controls, which must fail: reading every other changed position new (the mixed term counted twice) and
||| reading the later ones old (the mixed term dropped).
|||
||| The evaluator is this file's own: a row is an assignment of (position, column) to a value, so a union's arms and an
||| equality naming one arm's column need no output convention. It shares no code with the calculus it checks.
module DeltaChangeTest

import Data.List
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Delta
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Check.Schema.SetWise
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Check.Schema.SetWise
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Check.Schema.SetWise
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Check.Schema.SetWise
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

-- Z-sets --------------------------------------------------------------------------------------------------

Cell : Type
Cell = ((Nat, Nat), Integer)

Row : Type
Row = List Cell

ZSet : Type
ZSet = List (Row, Integer)

insertCell : Cell -> Row -> Row
insertCell c [] = [c]
insertCell c (x :: xs) = if fst c <= fst x then c :: x :: xs else x :: insertCell c xs

norm : Row -> Row
norm = foldr insertCell []

addTo : Row -> Integer -> ZSet -> ZSet
addTo r w [] = [(r, w)]
addTo r w ((r', w') :: rest) = if r == r' then (r, w + w') :: rest else (r', w') :: addTo r w rest

consolidate : ZSet -> ZSet
consolidate z = filter (\e => snd e /= 0) (foldl (\acc, e => addTo (norm (fst e)) (snd e) acc) [] z)

scale : Integer -> ZSet -> ZSet
scale k = map (\e => (fst e, k * snd e))

minus : ZSet -> ZSet -> ZSet
minus a b = consolidate (a ++ scale (-1) b)

sameZ : ZSet -> ZSet -> Bool
sameZ a b = isNil (minus a b)

-- States --------------------------------------------------------------------------------------------------

sch : SchemaName
sch = MkSchemaName "t"

relR : QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
relR = MkQualName sch (userNameLit "R")

relS : QualName
relS = MkQualName sch (userNameLit "S")
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
relR = MkQualName sch "R"

relS : QualName
relS = MkQualName sch "S"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

keys01 : NonEmpty (NonEmpty Col)
keys01 = MkNonEmpty (MkNonEmpty 0 [1]) []

||| The two relations' rows (each a subset of {0, 1}^2), old and new.
record DB where
  constructor MkDB
  oldR : List (List Integer)
  oldS : List (List Integer)
  newR : List (List Integer)
  newS : List (List Integer)

data St = Old | New

rowsOf : St -> QualName -> DB -> List (List Integer)
rowsOf Old r db = if r == relR then db.oldR else db.oldS
rowsOf New r db = if r == relR then db.newR else db.newS

allRows : List (List Integer)
allRows = [[0, 0], [0, 1], [1, 0], [1, 1]]

subsets : List a -> List (List a)
subsets [] = [[]]
subsets (x :: xs) = let rest = subsets xs in rest ++ map (x ::) rest

effectsOf : DB -> Effects
effectsOf db = MkEffects (mapFromList [(relR, one db.oldR db.newR), (relS, one db.oldS db.newS)])
  where
    one : List (List Integer) -> List (List Integer) -> List WriteEffect
    one o n = (if any (\r => not (elem r o)) n then [Inserts] else [])
              ++ (if any (\r => not (elem r n)) o then [Deletes] else [])

-- The evaluator -------------------------------------------------------------------------------------------

||| How a block reads a position in one term: at a state, or at its exact change.
data Pick = AtSt St | AtDelta

valueOf : ColRef -> Row -> List Integer
valueOf (MkColRef n c) r = map snd (filter (\x => fst x == (n, c)) r)

||| A class holds on a row where every value its members take there is one value.
classHolds : Row -> List ColRef -> Bool
classHolds r cls = case concatMap (\ref => valueOf ref r) cls of
  [] => True
  (v :: vs) => all (== v) vs

product : ZSet -> ZSet -> ZSet
product a b = concatMap (\x => map (\y => (fst x ++ fst y, snd x * snd y)) b) a

||| The weight of a left row's matches on the right under some equalities (bilinear: a sum of weights).
matchWeight : List (List ColRef) -> Row -> ZSet -> Integer
matchWeight cls l r = foldl (\acc, e => if all (classHolds (l ++ fst e)) cls then acc + snd e else acc) 0 r

leafRows : NodeId -> List (List Integer) -> ZSet
leafRows n rows = map (\vs => (zipWith (\c, v => ((n, c), v)) [0, 1] vs, 1)) rows

relabel : NodeId -> Lineage -> ZSet -> ZSet
relabel n cols = map (\e => (fst e ++ concatMap (cell (fst e)) cols, snd e))
  where
    cell : Row -> (Col, List ColRef) -> Row
    cell r (c, refs) = case concatMap (\ref => valueOf ref r) refs of
      (v :: _) => [((n, c), v)]
      [] => []

distinctOf : NodeId -> Lineage -> ZSet -> ZSet
distinctOf n cols z =
  map (\e => (fst e, 1)) (filter (\e => snd e > 0) (consolidate (map (\e => (outRow (fst e), snd e)) z)))
  where
    outRow : Row -> Row
    outRow r = concatMap (\col => case concatMap (\ref => valueOf ref r) (snd col) of
                                    (v :: _) => [((n, fst col), v)]
                                    [] => []) cols

||| A count by group: one row per group holding a row, its count beside the group columns (a group of no row has none).
countOf : NodeId -> Lineage -> ZSet -> ZSet
countOf n group z =
  map (\e => (((n, 99), snd e) :: fst e, 1)) (consolidate (map (\e => (key (fst e), snd e)) z))
  where
    key : Row -> Row
    key r = concatMap (\col => case concatMap (\ref => valueOf ref r) (snd col) of
                                 (v :: _) => [((n, fst col), v)]
                                 [] => []) group

keptArm : List Edit -> NodeId -> Nat -> Bool
keptArm [] _ _ = True
keptArm (KeepArm u a :: es) n i = if u == n then a == i else keptArm es n i
keptArm (_ :: es) n i = keptArm es n i

asSemi : List Edit -> NodeId -> Bool
asSemi es n = any (\e => case e of { AntiAsSemi a => a == n; _ => False }) es

||| Each binding in force: its node, its bound relation's node, and its rows at the old and the new state.
Env : Type
Env = List (NodeId, (NodeId, ZSet, ZSet))

mutual
  ||| A shape's rows with every position read by `pick`, under a term's edits, bindings in `env`.
  eval : DB -> (NodeId -> Pick) -> List Edit -> Env -> OpShape -> ZSet
  eval db pick _ _ (Leaf n (Table rel _) _ _) = case pick n of
    AtSt st => leafRows n (rowsOf st rel db)
    AtDelta => minus (leafRows n (rowsOf New rel db)) (leafRows n (rowsOf Old rel db))
  eval _ _ _ _ (Leaf _ Constant _ _) = []
  eval db pick es env (Join _ cls inputs) =
    filter (\e => all (classHolds (fst e)) cls) (evalProduct db pick es env inputs)
  eval db pick es env (Union n arms) = evalArms db pick es env n 0 arms
  eval db pick es env (Semi _ cls l r) =
    let rz = eval db pick es env r in
    map (\e => (fst e, snd e * matchWeight cls (fst e) rz)) (eval db pick es env l)
  eval db pick es env (Anti n cls l r) =
    let rz = eval db pick es env r
        lz = eval db pick es env l
    in if asSemi es n then map (\e => (fst e, snd e * matchWeight cls (fst e) rz)) lz
       else map (\e => (fst e, snd e * (1 - matchWeight cls (fst e) rz))) lz
  eval db pick _ env (Distinct n cols input) =
    whole db pick n env (\st => distinctOf n cols (evalAt db st env input))
  eval db pick _ env (Aggregate n group _ input) =
    whole db pick n env (\st => countOf n group (evalAt db st env input))
  eval _ _ _ _ (TopK _ _ _ _) = []
  eval _ _ _ _ (Recursive _ _ _) = []
  eval db pick es env (Bind n bound body) =
    eval db pick es ((n, (shapeId bound, evalAt db Old env bound, evalAt db New env bound)) :: env) body
  eval db pick _ env (Use n b cols) = case lookupAssoc b env of
    Found (src, o, nw) =>
      whole db pick n env (\st => relabel n (map (\c => (c, [MkColRef src c])) cols) (case st of
                                                                                         Old => o
                                                                                         New => nw))
    Missing => []
  eval db pick es env (Inline n outputs _ definition) = relabel n outputs (eval db pick es env definition)

  ||| A whole position read at a state, or at its exact change.
  whole : DB -> (NodeId -> Pick) -> NodeId -> Env -> (St -> ZSet) -> ZSet
  whole _ pick n _ f = case pick n of
    AtSt st => f st
    AtDelta => minus (f New) (f Old)

  evalAt : DB -> St -> Env -> OpShape -> ZSet
  evalAt db st env s = eval db (\_ => AtSt st) [] env s

  evalProduct : DB -> (NodeId -> Pick) -> List Edit -> Env -> List OpShape -> ZSet
  evalProduct _ _ _ _ [] = [([], 1)]
  evalProduct db pick es env (s :: ss) = product (eval db pick es env s) (evalProduct db pick es env ss)

  evalArms : DB -> (NodeId -> Pick) -> List Edit -> Env -> NodeId -> Nat -> List OpShape -> ZSet
  evalArms _ _ _ _ _ _ [] = []
  evalArms db pick es env n i (a :: as) =
    (if keptArm es n i then eval db pick es env a else []) ++ evalArms db pick es env n (S i) as

-- Checking ------------------------------------------------------------------------------------------------

||| How a term's positions are read: the equation's reading, or a control's.
data Reading = Telescoped | AllNew | LaterOld

termValue : Reading -> DB -> Env -> List NodeId -> OpShape -> DeltaTerm -> ZSet
termValue reading db env changed shape t = scale (sgn t.sign) (eval db pick t.edits env shape)
  where
    sgn : Sign -> Integer
    sgn Plus = 1
    sgn Minus = -1

    later : NodeId -> Bool
    later n = case break (== t.at) changed of
      (_, _ :: after) => elem n after
      _ => False

    pick : NodeId -> Pick
    pick n = if n == t.at then AtDelta else case reading of
      Telescoped => if elem n t.old then AtSt Old else AtSt New
      AllNew => AtSt New
      LaterOld => if elem n t.old then AtSt Old else if later n then AtSt Old else AtSt New

exactChange : DB -> Env -> OpShape -> ZSet
exactChange db env s = minus (evalAt db New env s) (evalAt db Old env s)

||| Every changed position of every term, in preorder (the positions a control reads otherwise).
changedPositions : List DeltaTerm -> List NodeId
changedPositions = map (.at)

mutual
  ||| The bindings in force at node `n`: a block inside a binding's body reads it, so it is checked under it.
  envAt : DB -> NodeId -> Env -> OpShape -> List Env
  envAt db n env s = if shapeId s == n then [env] else case s of
    Leaf _ _ _ _ => []
    Join _ _ inputs => envAtList db n env inputs
    Union _ arms => envAtList db n env arms
    Semi _ _ l r => envAt db n env l ++ envAt db n env r
    Anti _ _ l r => envAt db n env l ++ envAt db n env r
    Distinct _ _ input => envAt db n env input
    Aggregate _ _ _ input => envAt db n env input
    TopK _ _ _ input => envAt db n env input
    Recursive _ _ body => envAt db n env body
    Bind m bound body =>
      envAt db n env bound
        ++ envAt db n ((m, (shapeId bound, evalAt db Old env bound, evalAt db New env bound)) :: env) body
    Use _ _ _ => []
    Inline _ _ _ definition => envAt db n env definition

  envAtList : DB -> NodeId -> Env -> List OpShape -> List Env
  envAtList _ _ _ [] = []
  envAtList db n env (s :: ss) = envAt db n env s ++ envAtList db n env ss

||| A position the oracle reads at its exact change, so its own block must check it: a distinct or an aggregate.
nonLinear : OpShape -> NodeId -> Bool
nonLinear shape n = case nodeOf n shape of
  [Distinct _ _ _] => True
  [Aggregate _ _ _ _] => True
  _ => False

||| Does each block's sum of terms equal its exact change, and does every non-linear position a term changes have
||| its block? (A term at such a position reads the oracle's exact change there, so without the block nothing would
||| check the rule beneath it.)
blocksAgree : Reading -> DB -> OpShape -> Delta -> Bool
blocksAgree reading db shape d =
  let rootTerms = neToList d.root
      allTerms = rootTerms ++ concatMap (\b => neToList b.terms) d.blocks
  in sameZ (concatMap (termValue reading db [] (changedPositions rootTerms) shape) rootTerms) (exactChange db [] shape)
     && all inner d.blocks
     && all (\t => not (nonLinear shape t.at) || any (owns t.at) d.blocks) allTerms
  where
    owns : NodeId -> DeltaBlock -> Bool
    owns n (MkDeltaBlock (InputOf m) _) = m == n
    owns _ (MkDeltaBlock RootBlock _) = False

    agreesUnder : OpShape -> List DeltaTerm -> Env -> Bool
    agreesUnder input terms env =
      sameZ (concatMap (termValue reading db env (changedPositions terms) input) terms) (exactChange db env input)

    inner : DeltaBlock -> Bool
    inner (MkDeltaBlock RootBlock _) = True
    inner (MkDeltaBlock (InputOf n) ts) = case (inputOf n shape, envAt db n [] shape) of
      ([input], [env]) => agreesUnder input (neToList ts) env
      _ => False

polarityHolds : Change -> ZSet -> Bool
polarityHolds InsertsOnly z = all (\e => snd e > 0) z
polarityHolds DeletesOnly z = all (\e => snd e < 0) z
polarityHolds InsertsAndDeletes _ = True

||| One shape at one pair of states: the equation, its side claims, and each control's verdict.
record Verdict where
  constructor MkVerdict
  equationFails : Nat
  allNewFails : Nat
  laterOldFails : Nat

verdictOf : DB -> OpShape -> Verdict
verdictOf db shape =
  let exact = exactChange db [] shape in
  case deltaOf NotStored (effectsOf db) shape of
    Unaffected => MkVerdict (if isNil exact then 0 else 1) 0 0
    NotIncremental _ => MkVerdict 1 0 0
    Incremental d =>
      let equationOk = andB (blocksAgree Telescoped db shape d) (polarityHolds d.polarity exact)
          violationOk = case violationDelta (effectsOf db) shape of
                          ImpliedByPolarity => all (\e => snd e < 0) exact
                          _ => True
      in MkVerdict (if andB equationOk violationOk then 0 else 1)
                   (if blocksAgree AllNew db shape d then 0 else 1)
                   (if blocksAgree LaterOld db shape d then 0 else 1)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Set-wise checks ------------------------------------------------------------------------------------------------

||| The set-wise checks searched: R ⊆ S on both columns, and R's second column into S's first.
inclusions : List (String, NonEmpty (Col, Col))
inclusions = [("R in S on both columns", MkNonEmpty (0, 0) [(1, 1)]), ("R[1] in S[0]", MkNonEmpty (1, 0) [])]

cellAt : Col -> List Integer -> List Integer
cellAt c r = take 1 (drop c r)

holds : NonEmpty (Col, Col) -> List Integer -> List Integer -> Bool
holds pairs c p = all (\(a, b) => cellAt a c == cellAt b p) (neToList pairs)

||| The child rows no parent row holds.
orphans : NonEmpty (Col, Col) -> List (List Integer) -> List (List Integer) -> List (List Integer)
orphans pairs r s = filter (\c => not (any (holds pairs c) s)) r

||| The probes as SetWise states them, read by this file's own evaluator over the new state: each child row that arrived
||| sought in the parent; each parent row that left, every child row holding its values sought in the parent.
probesFind : NonEmpty (Col, Col) -> DB -> List SetWiseProbe -> Bool
probesFind pairs db ps =
  orB (andB (elem SeekParentOfArrivals ps) (any (\c => andB (not (elem c db.oldR)) (orphan c)) db.newR))
      (andB (elem SeekChildrenOfLeavers ps)
            (any (\p => andB (not (elem p db.newS)) (any (\c => andB (holds pairs c p) (orphan c)) db.newR)) db.oldS))
  where
    orphan : List Integer -> Bool
    orphan c = not (any (holds pairs c) db.newS)

||| The probes a parent whose rows can do this is declared to need (Check.Schema.SetWise's set-wise check).
probesOf : Probes -> List SetWiseProbe
probesOf (ProbeArrivals _) = [SeekParentOfArrivals]
probesOf (ProbeBothWays _ _ _) = [SeekParentOfArrivals, SeekChildrenOfLeavers]
probesOf (ProbeAdvances _ _) = [SeekParentOfArrivals, SeekChildrenOfLeavers]
probesOf ProbeDefinitions = [SeekParentOfArrivals, SeekChildrenOfLeavers]

declaredProbes : RowChange -> List SetWiseProbe
declaredProbes rows =
  probesOf (probesOfChange rows KeyShareLock (MkIndexDemand relS (MkNonEmpty 0 []))
                                              (MkIndexDemand relR (MkNonEmpty 0 [])))

||| The least of SetWise's facts a program's change of the parent is consistent with.
parentRowsOf : DB -> RowChange
parentRowsOf db = if all (\p => elem p db.newS) db.oldS then OnlyArrive else ArriveAndLeave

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
-- Shapes ------------------------------------------------------------------------------------------------------

leafR : NodeId -> OpShape
leafR n = Leaf n (Table relR keys01) [0, 1] []

leafS : NodeId -> OpShape
leafS n = Leaf n (Table relS keys01) [0, 1] []

ref : NodeId -> Col -> ColRef
ref = MkColRef

shapes : List (String, OpShape)
shapes =
  [ ("R join S", Join 0 [[ref 1 1, ref 2 0]] [leafR 1, leafS 2])
  , ("R join R", Join 0 [[ref 1 1, ref 2 0]] [leafR 1, leafR 2])
  , ("R join S join R", Join 0 [[ref 1 1, ref 2 0], [ref 2 1, ref 3 0]] [leafR 1, leafS 2, leafR 3])
  , ("(R union S) join R", Join 0 [[ref 1 1, ref 3 0], [ref 2 1, ref 3 0]] [Union 4 [leafR 1, leafS 2], leafR 3])
  , ("R semijoin distinct S", Semi 0 [[ref 1 1, ref 3 0]] (leafR 1) (Distinct 3 [(0, [ref 2 0])] (leafS 2)))
  , ("R antijoin distinct S", Anti 0 [[ref 1 1, ref 3 0]] (leafR 1) (Distinct 3 [(0, [ref 2 0])] (leafS 2)))
  , ("(R join S) antijoin distinct R",
      Anti 0 [[ref 1 1, ref 3 0]] (Join 5 [[ref 1 0, ref 2 0]] [leafR 1, leafS 2]) (Distinct 3 [(0, [ref 4 0])] (leafR 4)))
  , ("distinct of R's first column", Distinct 0 [(0, [ref 1 0])] (leafR 1))
  , ("count of R by its first column", Aggregate 0 [(0, [ref 1 0])] [CountRows] (leafR 1))
  , ("let x = R in x join x", Bind 0 (leafR 1) (Join 2 [[ref 3 1, ref 4 0]] [Use 3 0 [0, 1], Use 4 0 [0, 1]]))
  , ("let x = R in distinct of (x join S)'s first column",
      Bind 0 (leafR 1) (Distinct 2 [(0, [ref 3 0])] (Join 5 [[ref 3 1, ref 4 0]] [Use 3 0 [0, 1], leafS 4])))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ]
=======
  ] ++ map (\(n, pairs) => (n ++ ", its violation query",
                               setWiseViolation relR keys01 Unselected relS keys01 Unselected pairs)) inclusions
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ] ++ map (\(n, pairs) => (n ++ ", its violation query",
                               setWiseViolation relR keys01 Unselected relS keys01 Unselected pairs)) inclusions
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ] ++ map (\(n, pairs) => (n ++ ", its violation query",
                               setWiseViolation relR keys01 Unselected relS keys01 Unselected pairs)) inclusions
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ] ++ map (\(n, pairs) => (n ++ ", its violation query",
                               setWiseViolation relR keys01 Unselected relS keys01 Unselected pairs)) inclusions
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The search ------------------------------------------------------------------------------------------------

record Tally where
  constructor MkTally
  cases : Nat
  equation : Nat
  allNew : Nat
  laterOld : Nat

addVerdict : Tally -> Verdict -> Tally
addVerdict t v = MkTally (S t.cases) (t.equation + v.equationFails) (t.allNew + v.allNewFails) (t.laterOld + v.laterOldFails)

databases : List DB
databases = do
  oR <- subsets allRows
  nR <- subsets allRows
  oS <- subsets allRows
  nS <- subsets allRows
  pure (MkDB oR oS nR nS)

searchShape : OpShape -> Tally
searchShape s = foldl (\t, db => addVerdict t (verdictOf db s)) (MkTally 0 0 0 0) databases

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| One set-wise check over every pair of states whose old state holds it: failures of the probes (a new violation they
||| miss, or one they report that is none), probes the program runs beyond what SetWise declares for its parent, and
||| each control (one probe dropped) that must miss a violation somewhere.
record ProbeTally where
  constructor MkProbeTally
  cases : Nat
  failures : Nat
  undeclared : Nat
  withoutArrivals : Nat
  withoutLeavers : Nat

probeSearch : NonEmpty (Col, Col) -> ProbeTally
probeSearch pairs = foldl one (MkProbeTally 0 0 0 0 0) (filter (\db => isNil (orphans pairs db.oldR db.oldS)) databases)
  where
    shape : OpShape
    shape = setWiseViolation relR keys01 Unselected relS keys01 Unselected pairs

    count : Bool -> Nat
    count b = if b then 1 else 0

    one : ProbeTally -> DB -> ProbeTally
    one t db =
      let ps = setWiseProbes (effectsOf db) shape
          violated = not (isNil (orphans pairs db.newR db.newS))
          declared = declaredProbes (parentRowsOf db)
      in MkProbeTally (S t.cases)
           (t.failures + count (probesFind pairs db ps /= violated))
           (t.undeclared + count (not (all (\p => elem p declared) ps)))
           (t.withoutArrivals + count (probesFind pairs db (filter (/= SeekParentOfArrivals) ps) /= violated))
           (t.withoutLeavers + count (probesFind pairs db (filter (/= SeekChildrenOfLeavers) ps) /= violated))

||| A prefix-closed family over insert-only R, R(k, pred(n)) ⊆ R(k, n) (Check.Schema.Predecessor's, enforced by
||| SetWise.arrivalsInto), over every pair of states in which R only gains rows and its old state holds it: the arrival
||| probe (each row that arrived at n > 0 sought at (k, n − 1) in the state at commit) must find exactly the new
||| violations; the control, seeking in the state before the transaction (as a probe at each statement, before the
||| predecessor written later in the same transaction, would), must refuse some family written whole.
record PredTally where
  constructor MkPredTally
  cases : Nat
  failures : Nat
  beforeCommitFails : Nat

predSearch : PredTally
predSearch = foldl one (MkPredTally 0 0 0) (filter admitted databases)
  where
    lacks : List (List Integer) -> List Integer -> Bool
    lacks rows r = case r of
      [k, n] => andB (n > 0) (not (elem [k, n - 1] rows))
      _ => False

    admitted : DB -> Bool
    admitted db = andB (all (\r => elem r db.newR) db.oldR) (not (any (lacks db.oldR) db.oldR))

    count : Bool -> Nat
    count b = if b then 1 else 0

    one : PredTally -> DB -> PredTally
    one t db =
      let arrived = filter (\r => not (elem r db.oldR)) db.newR
          violated = any (lacks db.newR) db.newR
          probes = probesOf (arrivalsInto relR (MkNonEmpty 0 [1]))
          found = andB (elem SeekParentOfArrivals probes) (any (lacks db.newR) arrived)
          early = any (lacks db.oldR) arrived
      in MkPredTally (S t.cases) (t.failures + count (found /= violated)) (t.beforeCommitFails + count (early /= violated))

-- Selected sides ----------------------------------------------------------------------------------------------

||| Relations keyed by their first column (each a partial function of it), so an update is expressible: a row whose
||| key stays and whose second column changes. A side's selection is "its second column is 1".
keyed0 : NonEmpty (NonEmpty Col)
keyed0 = MkNonEmpty (MkNonEmpty 0 []) []

||| Every state of a relation keyed by its first column over {0, 1}.
keyedStates : List (List (List Integer))
keyedStates = do
  a <- [[], [[0, 0]], [[0, 1]]]
  b <- [[], [[1, 0]], [[1, 1]]]
  pure (a ++ b)

keyedDatabases : List DB
keyedDatabases = do
  oR <- keyedStates
  nR <- keyedStates
  oS <- keyedStates
  nS <- keyedStates
  pure (MkDB oR oS nR nS)

||| A program's effects on relations keyed by their first column: a new key inserts, a gone key deletes, a key whose
||| second column changed is an update of that column.
keyedEffectsOf : DB -> Effects
keyedEffectsOf db = MkEffects (mapFromList [(relR, one db.oldR db.newR), (relS, one db.oldS db.newS)])
  where
    keyOf : List Integer -> List Integer
    keyOf r = take 1 r
    one : List (List Integer) -> List (List Integer) -> List WriteEffect
    one o n = (if any (\r => not (elem (keyOf r) (map keyOf o))) n then [Inserts] else [])
              ++ (if any (\r => not (elem (keyOf r) (map keyOf n))) o then [Deletes] else [])
              ++ (if any (\r => andB (elem (keyOf r) (map keyOf o)) (not (elem r o))) n then [Updates (MkNonEmpty 1 [])] else [])

||| The leaf of a shape with an id: the columns its selection fixes.
leafFixed : NodeId -> OpShape -> List Col
leafFixed n s = case nodeOf n s of
  [Leaf _ _ _ fixed] => fixed
  _ => []

||| A side's rows, picked by the selection the shape states for its leaf (none stated: every row).
pickedBy : List Col -> List (List Integer) -> List (List Integer)
pickedBy fixed rows = if elem 1 fixed then filter (\r => cellAt 1 r == [1]) rows else rows

||| The rows a selection picks, as the case declares it.
picked : Bool -> List (List Integer) -> List (List Integer)
picked True rows = filter (\r => cellAt 1 r == [1]) rows
picked False rows = rows

||| One set-wise check with selections, over every pair of keyed states whose old state holds it: the probes the code's
||| shape gives, each evaluated with the selections the shape states, must find exactly the new violations. `stated`
||| builds the shape (the code's, with each side's selection, or the control's, which drops them).
record SelectedCase where
  constructor MkSelectedCase
  label : String
  pairs : NonEmpty (Col, Col)
  childSelected : Bool
  parentSelected : Bool

selection : Bool -> SideSelection
selection True = SelectedOn (MkNonEmpty 1 [])
selection False = Unselected

selectedFailures : (stateSelections : Bool) -> SelectedCase -> (Nat, Nat)
selectedFailures stateSelections c =
  foldl one (0, 0) (filter holdsBefore keyedDatabases)
  where
    sel : Bool -> SideSelection
    sel b = if stateSelections then selection b else Unselected

    shape : OpShape
    shape = setWiseViolation relR keyed0 (sel c.childSelected) relS keyed0 (sel c.parentSelected) c.pairs

    orphansIn : List (List Integer) -> List (List Integer) -> List (List Integer)
    orphansIn r s = orphans c.pairs (picked c.childSelected r) (picked c.parentSelected s)

    holdsBefore : DB -> Bool
    holdsBefore db = isNil (orphansIn db.oldR db.oldS)

    found : DB -> List SetWiseProbe -> Bool
    found db ps =
      let cf = leafFixed setWiseChild shape
          pf = leafFixed setWiseParent shape
          childNew = pickedBy cf db.newR
          parentNew = pickedBy pf db.newS
          orphan = \r => not (any (holds c.pairs r) parentNew)
      in orB (andB (elem SeekParentOfArrivals ps)
                   (any (\r => andB (not (elem r (pickedBy cf db.oldR))) (orphan r)) childNew))
             (andB (elem SeekChildrenOfLeavers ps)
                   (any (\p => andB (not (elem p parentNew)) (any (\r => andB (holds c.pairs r p) (orphan r)) childNew))
                        (pickedBy pf db.oldS)))

    one : (Nat, Nat) -> DB -> (Nat, Nat)
    one (n, f) db =
      let violated = not (isNil (orphansIn db.newR db.newS)) in
      (S n, if found db (setWiseProbes (keyedEffectsOf db) shape) == violated then f else S f)

selectedCases : List SelectedCase
selectedCases =
  [ MkSelectedCase "R[0] in S[0] where S[1] = 1" (MkNonEmpty (0, 0) []) False True
  , MkSelectedCase "R[0] where R[1] = 1 in S[0]" (MkNonEmpty (0, 0) []) True False
  , MkSelectedCase "R[0] where R[1] = 1 in S[0] where S[1] = 1" (MkNonEmpty (0, 0) []) True True
  , MkSelectedCase "R[0] in S[1] where S[1] = 1 (a non-key target)" (MkNonEmpty (0, 1) []) False True
  ]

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
main : IO ()
main = do
  results <- traverse (\e => do
               let t = searchShape (snd e)
               putStrLn (fst e ++ ": " ++ show t.cases ++ " state pairs, equation failures " ++ show t.equation
                         ++ ", controls failing: mixed term twice " ++ show t.allNew
                         ++ ", mixed term dropped " ++ show t.laterOld)
               pure t) shapes
  let equationFailures = sum (map (.equation) results)
      allNewCaught = sum (map (.allNew) results)
      laterOldCaught = sum (map (.laterOld) results)
  putStrLn ("total equation failures " ++ show equationFailures ++ "; controls caught " ++ show allNewCaught ++ " and "
            ++ show laterOldCaught)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  if equationFailures == 0 && allNewCaught > 0 && laterOldCaught > 0 then exitSuccess else exitFailure
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  probes <- traverse (\(n, pairs) => do
              let t = probeSearch pairs
              putStrLn (n ++ ": " ++ show t.cases ++ " state pairs holding it before, probe failures " ++ show t.failures
                        ++ ", probes beyond SetWise's " ++ show t.undeclared ++ ", controls failing: without arrivals "
                        ++ show t.withoutArrivals ++ ", without leavers " ++ show t.withoutLeavers)
              pure t) inclusions
  let probesOk = all (\t => andB (t.failures == 0) (andB (t.undeclared == 0) (andB (t.withoutArrivals > 0)
                                                                                (t.withoutLeavers > 0)))) probes
  let pt = predSearch
  putStrLn ("R(k, pred(n)) in R(k, n): " ++ show pt.cases ++ " insert-only state pairs holding it before, probe failures "
            ++ show pt.failures ++ ", control failing: sought before commit " ++ show pt.beforeCommitFails)
  let predOk = andB (pt.failures == 0) (pt.beforeCommitFails > 0)
  selected <- traverse (\c => do
                let (n, f) = selectedFailures True c
                    (_, dropped) = selectedFailures False c
                putStrLn (c.label ++ ": " ++ show n ++ " keyed state pairs holding it before, probe failures " ++ show f
                          ++ ", control failing: selections dropped " ++ show dropped)
                pure (andB (f == 0) (dropped > 0))) selectedCases
  let selectedOk = all id selected
  if equationFailures == 0 && allNewCaught > 0 && laterOldCaught > 0 && probesOk && predOk && selectedOk then exitSuccess else exitFailure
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
