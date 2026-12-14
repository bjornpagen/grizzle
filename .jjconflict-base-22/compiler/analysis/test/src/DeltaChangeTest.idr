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
relR = MkQualName sch "R"

relS : QualName
relS = MkQualName sch "S"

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
  ]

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
  if equationFailures == 0 && allNewCaught > 0 && laterOldCaught > 0 then exitSuccess else exitFailure
