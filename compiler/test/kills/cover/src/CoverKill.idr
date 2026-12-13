||| An independent observer of `implies`' inclusion timing, by direct valuation, never by a graph search.
|||
||| Three unary relations R0, R1, R2 (one column each). Each of the six directed non-self edges Ri[0] ⊆ Rj[0] is absent,
||| declared `Immediate` or declared `AtCommit`: 3^6 = 729 declarations. Each asks all 3 × 3 ordered goals Ri[0] ⊆ Rj[0]
||| at both timings: 13,122 decisions. The expected answer quantifies over the 8 memberships of one element x in
||| (R0, R1, R2): at statement time (an `Immediate` goal) only the immediate edges are premises; at commit (an `AtCommit`
||| goal) every declared edge is. The goal follows when every valuation satisfying the premises puts x in Rj whenever it
||| puts x in Ri. For unary inclusions one element suffices: the relations reachable from Ri, holding x, satisfy every
||| premise and miss Rj exactly when Rj is unreachable.
|||
||| It counts: wrong decisions (`implies`' Proved/NotProved against the valuation; a Malformed answer counts as wrong), split into unsound (Found, not implied) and
||| incomplete (Missing, implied); and returned paths holding a premise not due at the goal's boundary. It exits 1 when
||| any count is non-zero, and prints the first few counterexamples.
module CoverKill

import Data.List
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Check.Schema
import Grizzle.Analysis.Cover

%default total

data EdgeState = Absent | Imm | Def

rel : Nat -> QualName
rel i = MkQualName (MkSchemaName "k") ("r" ++ show i)

edges : List (Nat, Nat)
edges = [(0, 1), (0, 2), (1, 0), (1, 2), (2, 0), (2, 1)]

||| Every assignment of a state to each of the six edges.
declarations : List (List ((Nat, Nat), EdgeState))
declarations = go edges
  where
    go : List (Nat, Nat) -> List (List ((Nat, Nat), EdgeState))
    go [] = [[]]
    go (e :: es) = [(e, s) :: rest | s <- [Absent, Imm, Def], rest <- go es]

unary : Nat -> Nat -> InclusionDep
unary i j = MkInclusionDep (rel i) (rel j) (MkNonEmpty (0, 0) [])

||| The edge's declaration (one constraint path per edge); a unary target never repeats, so it always is one.
inclusion : Nat -> Nat -> InclusionEnforcement -> List Inclusion
inclusion i j t = case mkInclusion (MkDeclPath DeclConstraint (MkQualName (MkSchemaName "k") ("e" ++ show i ++ show j)))
                                   (unary i j) t RestrictChildren of
  IsInclusion d => [d]
  TargetRepeats => []

declared : List ((Nat, Nat), EdgeState) -> List Inclusion
declared [] = []
declared (((i, j), Absent) :: rest) = declared rest
declared (((i, j), Imm) :: rest) = inclusion i j Immediate ++ declared rest
declared (((i, j), Def) :: rest) = inclusion i j AtCommit ++ declared rest

||| A premise at the goal's boundary: an immediate edge always, a deferred one at commit only.
due : InclusionEnforcement -> EdgeState -> Bool
due _ Absent = False
due _ Imm = True
due Immediate Def = False
due AtCommit Def = True

isCommit : InclusionEnforcement -> Bool
isCommit AtCommit = True
isCommit Immediate = False

||| Bit i of a membership mask (masks 0..7; bit i: x is in Ri).
member : Nat -> Nat -> Bool
member mask i = bit (natToInteger mask) i
  where
    bit : Integer -> Nat -> Bool
    bit m Z = mod m 2 == 1
    bit m (S k) = bit (div m 2) k

||| The goal by direct valuation: every membership of one element satisfying the due premises satisfies the goal.
implied : List ((Nat, Nat), EdgeState) -> InclusionEnforcement -> Nat -> Nat -> Bool
implied d t i j = all ok [0 .. 7]
  where
    legal : Nat -> Bool
    legal mask = all (\((a, b), s) => not (due t s) || not (member mask a) || member mask b) d
    ok : Nat -> Bool
    ok mask = not (legal mask) || not (member mask i) || member mask j

||| A declared inclusion's timing is due at the goal's boundary.
dueInclusion : InclusionEnforcement -> Inclusion -> Bool
dueInclusion goal p = case p.incEnforcement of
                        Immediate => True
                        AtCommit => isCommit goal

record Count where
  constructor MkCount
  decisions : Nat
  unsound : Nat
  incomplete : Nat
  unduePaths : Nat
  examples : List String

showTiming : InclusionEnforcement -> String
showTiming Immediate = "immediate"
showTiming AtCommit = "at commit"

showDecl : List ((Nat, Nat), EdgeState) -> String
showDecl d = joinBy " " (mapMaybe edge d)
  where
    edge : ((Nat, Nat), EdgeState) -> Maybe String
    edge (_, Absent) = Nothing
    edge ((a, b), Imm) = Just ("r" ++ show a ++ "<=r" ++ show b ++ "(imm)")
    edge ((a, b), Def) = Just ("r" ++ show a ++ "<=r" ++ show b ++ "(def)")

decide : Count -> (List ((Nat, Nat), EdgeState), InclusionEnforcement, Nat, Nat) -> Count
decide c (d, t, i, j) =
  let premises = premisesFor (boundaryOf t) (declared d)
      want = implied d t i j
      ex = \what => what ++ ": goal r" ++ show i ++ "<=r" ++ show j ++ " " ++ showTiming t ++ " under {" ++ showDecl d ++ "}"
      keep = \s => if length c.examples < 8 then c.examples ++ [s] else c.examples
   in case implies premises (unary i j) of
        Proved pf =>
          let undue = any (not . dueInclusion t) (premisesOf pf)
              c1 = { decisions $= S, unduePaths $= (if undue then S else id) } c
           in if want then c1 else { unsound $= S, examples := keep (ex "unsound (Proved, not implied)") } c1
        NotProved =>
          let c1 = { decisions $= S } c
           in if want then { incomplete $= S, examples := keep (ex "incomplete (NotProved, implied)") } c1 else c1
        Malformed why => { decisions $= S, unsound $= S, examples := keep (ex ("malformed (" ++ why ++ ")")) } c

main : IO ()
main = do
  let cases = [(d, t, i, j) | d <- declarations, t <- [Immediate, AtCommit], i <- [0, 1, 2], j <- [0, 1, 2]]
  let c = foldl decide (MkCount 0 0 0 0 []) cases
  putStrLn ("cover-kill: " ++ show c.decisions ++ " decisions, " ++ show (c.unsound + c.incomplete) ++ " wrong ("
            ++ show c.unsound ++ " unsound, " ++ show c.incomplete ++ " incomplete), "
            ++ show c.unduePaths ++ " returned paths holding a premise not due at the goal's boundary")
  traverse_ (\s => putStrLn ("FAIL " ++ s)) c.examples
  if c.unsound + c.incomplete + c.unduePaths == 0 then exitSuccess else exitFailure
