||| The checker's decisions on metis's real schemas (metis 2d2ed40e, NEXT-ORACLE's audit), run: the bound of analytics'
||| ReadingAttempt key text by the product of its two patterns, an inclusion of a text whose language lies inside its target's,
||| an enumeration subset inside its full enumeration, and an index probing a non-key target. Exits 1 on any failure.
module CheckRun

import System
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Desc.Ast
import Grizzle.Refusal
import Grizzle.Types
import Grizzle.Check.Schema
import ElabRun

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

-- Desc's scalarKinds holds every scalar kind: kindListed has a case per constructor, so a new kind fails totality here
-- until it is listed, and the check below cannot pass over a list that lacks one.
kindListed : (k : ScalarKind) -> Elem k Grizzle.Desc.Ast.scalarKinds
kindListed ScalarBool = Here
kindListed ScalarInt2 = There Here
kindListed ScalarInt4 = There (There Here)
kindListed ScalarInt8 = There (There (There Here))
kindListed ScalarNatural = There (There (There (There Here)))
kindListed ScalarFloat4 = There (There (There (There (There Here))))
kindListed ScalarFloat8 = There (There (There (There (There (There Here)))))
kindListed ScalarMoney = There (There (There (There (There (There (There Here))))))
kindListed ScalarDate = There (There (There (There (There (There (There (There Here)))))))
kindListed ScalarTimestamp = There (There (There (There (There (There (There (There (There Here))))))))
kindListed ScalarUuid = There (There (There (There (There (There (There (There (There (There Here)))))))))
kindListed ScalarSha256 = There (There (There (There (There (There (There (There (There (There (There Here))))))))))
kindListed ScalarInet = There (There (There (There (There (There (There (There (There (There (There (There Here)))))))))))
kindListed ScalarCidr = There (There (There (There (There (There (There (There (There (There (There (There (There Here))))))))))))
kindListed ScalarInstant = There (There (There (There (There (There (There (There (There (There (There (There (There (There Here)))))))))))))

-- A description can pair a transaction-time stamp with any type. Only timestamp is admissible; a text is refused
-- like every other non-timestamp type, at the attribute's writing, as GZ0211.
transactionTimeType : TypeDesc -> Bool
transactionTimeType ty =
  let root = MkName "App" Refl
      key = MkName "id" Refl
      idAttr = MkBaseAttribute key (TypeScalar ScalarInt4) WritingCaller
      stamp = MkBaseAttribute (MkName "written" Refl) ty WritingTransactionTime
      rel = MkRelation (MkName "Event" Refl) (MkNonEmpty key []) (DefinitionBase WriteInsertOnly (MkNonEmpty idAttr [stamp]))
      layer = MkSchema root [] [] [] [] [rel] [] [] [] [] [] [] [] [] [] [] []
  in case (ty, checkSchema (MkSemanticDesc root (MkNonEmpty layer []))) of
    (TypeScalar ScalarTimestamp, Done _) => True
    (TypeScalar ScalarTimestamp, _) => False
    (_, Refused (MkNonEmpty r@(MkRefusal (InDescription p)
          (TransactionTimeType (MkQualName (MkSchemaName "App") "Event") "written")) [])) =>
      andB (p == [AtKey "schemas", AtIndex 0, AtKey "relations", AtIndex 0, AtKey "definition", AtKey "attributes",
                  AtIndex 1, AtKey "writing"])
           (refusalCodeNumber r.kind == MkBelow32 211 Refl)
    _ => False

covering
main : IO ()
main = do
  ts <- check "transaction time requires timestamp over all scalar kinds and a text"
          (all transactionTimeType (TypeText [] BytesUnbounded :: map TypeScalar scalarKinds))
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
  if all id [ts, b, t1, t2, e1, e2, i1, i2, el] then exitSuccess else exitWith (ExitFailure 1)
