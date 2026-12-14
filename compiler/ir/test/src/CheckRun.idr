||| The checker's decisions on metis's real schemas (metis 2d2ed40e, NEXT-ORACLE's audit), run: the bound of analytics'
||| ReadingAttempt key text by the product of its two patterns, an inclusion of a text whose language lies inside its target's,
||| an enumeration subset inside its full enumeration, and an index probing a non-key target. Exits 1 on any failure.
module CheckRun

import System
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import ElabRun
import SideRun
import DerivedRun

%default total

su : PatternFlags
su = MkPatternFlags True

pat : String -> PatternDesc
pat src = MkPattern src su

partKind : Name
partKind = MkName "PartKind" Refl

testKind : Name
testKind = MkName "test" Refl

-- analytics-database ReadingAttempt's second key text: each pattern alone is unbounded; v1 proves 245 bytes for the two together.
attemptPatterns : List PatternDesc
attemptPatterns =
  [ pat "^(fleet(/[^/]*){0,2}|fleet/[^/]*/[^/]*/app:[a-z0-9-]{1,80}(/.*)?|org:.*)$"
  , pat "^(fleet|fleet/(math|reading|language|writing|vocabulary|science)|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)/app:[a-z0-9]+(-[a-z0-9]+)*|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)/app:[a-z0-9]+(-[a-z0-9]+)*/unit:[0-9a-f]{64}|fleet/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8)/app:[a-z0-9]+(-[a-z0-9]+)*/unit:[0-9a-f]{64}/lesson:[0-9a-f]{64}|org:[0-9a-f]{64}|org:[0-9a-f]{64}/(math|reading|language|writing|vocabulary|science)|org:[0-9a-f]{64}/(math|reading|language|writing|vocabulary|science)/(K|1|2|3|4|5|6|7|8))$"
  ]

check : String -> Bool -> IO Bool
check what ok = do
  putStrLn ((if ok then "ok   " else "FAIL ") ++ what)
  pure ok

covering
main : IO ()
main = do
  b <- check "ReadingAttempt key text: two patterns, unbounded alone, bound 245 together" (case patternsBound attemptPatterns of
         PatternsAtMost n => n == 245
         _ => False)
  case patternsBound attemptPatterns of
    PatternsAtMost n => putStrLn ("     bound " ++ show n)
    PatternsUnbounded => putStrLn "     unbounded"
    PatternsRefused => putStrLn "     refused"
  t1 <- check "Assignment.child (^.+$, 69 bytes) within Person.person (^.{1,255}$)"
          (typeWithin [] (TypeText [pat "^.+$"] (BytesAtMost (MkSafeInt 69 Refl))) (TypeText [pat "^.{1,255}$"] BytesUnbounded))
  t2 <- check "Person.person (^.{1,255}$) not within ^.+$ of 69 bytes"
          (not (typeWithin [] (TypeText [pat "^.{1,255}$"] BytesUnbounded) (TypeText [pat "^.+$"] (BytesAtMost (MkSafeInt 69 Refl)))))
  e1 <- check "an enumeration subset (some) within its full enumeration (every)"
          (typeWithin [] (TypeEnum partKind (SubsetSome (MkNonEmpty testKind []))) (TypeEnum partKind SubsetEvery))
  e2 <- check "a full enumeration not within a subset of it"
          (not (typeWithin [] (TypeEnum partKind SubsetEvery) (TypeEnum partKind (SubsetSome (MkNonEmpty testKind [])))))
  i1 <- check "an index can probe a non-key target of ^.{1,255}$" (probeIndexFits [] [TypeText [pat "^.{1,255}$"] BytesUnbounded])
  i2 <- check "no index can probe an unbounded text" (not (probeIndexFits [] [TypeText [] BytesUnbounded]))
  el <- elabChecks
  sd <- sideChecks
  dr <- derivedChecks
  if all id [b, t1, t2, e1, e2, i1, i2, el, sd, dr] then exitSuccess else exitWith (ExitFailure 1)
