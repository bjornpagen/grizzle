||| The checker's decisions on metis's real schemas (metis 2d2ed40e, NEXT-ORACLE's audit), run: the bound of analytics'
||| ReadingAttempt key text by the product of its two patterns, an inclusion of a text whose language lies inside its target's,
||| an enumeration subset inside its full enumeration, and an index probing a non-key target; and on QTI's pantry
||| (qti-pie 59868524, CONSUMER-QTI's import, cases/qti-pantry.desc): no constraint side's selection is refused, and an
||| unknown attribute in a selection is. Exits 1 on any failure.
module CheckRun

import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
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

-- Whether a path passes through a side's `where`.
inWhere : JsonPath -> Bool
inWhere [] = False
inWhere (AtKey "where" :: _) = True
inWhere (_ :: rest) = inWhere rest

refusalsOf : Outcome a -> List Refusal
refusalsOf (Refused (MkNonEmpty r rs)) = r :: rs
refusalsOf _ = []

pathOf : Refusal -> JsonPath
pathOf r = case r.at of
  InDescription p => p
  _ => []

-- QTI pantry: six inclusion dependencies select their child side (`where`); none is refused there.
covering
pantry : IO Bool
pantry = do
  Right text <- readFile "cases/qti-pantry.desc"
    | Left _ => check "cases/qti-pantry.desc reads" False
  case decodeInputBytes (bytesFromUtf8 text) of
    NotDecoded _ => check "cases/qti-pantry.desc decodes" False
    Decoded i => do
      let rs = refusalsOf (checkSchema i.description)
      traverse_ (\r => putStrLn ("     " ++ printJsonPath (pathOf r))) (filter (inWhere . pathOf) rs)
      check "QTI pantry: no refusal inside a constraint side's selection" (not (any (inWhere . pathOf) rs))

-- Inside a declaration's `claims`.
inClaims : JsonPath -> Bool
inClaims [] = False
inClaims (AtKey "claims" :: _) = True
inClaims (_ :: rest) = inClaims rest

-- metis Blueprint's release admin (CONSUMER-BLUEPRINT's currentRelease): its AdminSession claims are admitted.
covering
release : IO Bool
release = do
  Right text <- readFile "cases/blueprint-release.desc"
    | Left _ => check "cases/blueprint-release.desc reads" False
  case decodeInputBytes (bytesFromUtf8 text) of
    NotDecoded _ => check "cases/blueprint-release.desc decodes" False
    Decoded i => do
      let rs = refusalsOf (checkSchema i.description)
      traverse_ (\r => putStrLn ("     " ++ printJsonPath (pathOf r))) (filter (inClaims . pathOf) rs)
      -- An enum claim stands or falls with the enum's `=` (Registry.leakproofCmp); no claims declaration is refused as one.
      check "Blueprint release: no claims declaration is refused as one"
        (not (any (\r => case r.kind of { NotImplemented "a claims declaration" => True; _ => False }) rs))

-- QTI Timeback's CurrentChange (CONSUMER-QTI's smallest case): a derived relation is no longer refused as one.
covering
derived : IO Bool
derived = do
  Right text <- readFile "cases/qti-derived-relation.desc"
    | Left _ => check "cases/qti-derived-relation.desc reads" False
  case decodeInputBytes (bytesFromUtf8 text) of
    NotDecoded _ => check "cases/qti-derived-relation.desc decodes" False
    Decoded i => do
      let rs = refusalsOf (checkSchema i.description)
      check "QTI CurrentChange: a derived relation is admitted (its body is the elaborator's)"
        (not (any (\r => case r.kind of { NotImplemented "a derived relation" => True; _ => False }) rs))

person : QualName
person = MkQualName (MkSchemaName "Qti") "Document"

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
  w1 <- check "a selection over its side's own attribute and a literal is no refusal"
          (null (selectionRefusals person ["root"] [] (ExprCompare CompareEq (ExprField (MkName "root" Refl)) (ExprLiteral (ValueBoolean True)))))
  w2 <- check "a selection naming an attribute its side lacks is UnknownAttribute at the leaf"
          (case selectionRefusals person ["root"] [] (ExprCompare CompareEq (ExprField (MkName "kind" Refl)) (ExprLiteral (ValueBoolean True))) of
             [r] => case r.kind of { UnknownAttribute _ "kind" _ => pathOf r == [AtKey "left"]; _ => False }
             _ => False)
  w3 <- check "a selection's semijoin is refused, naming the construct"
          (length (selectionRefusals person ["root"] [] (ExprSemijoin (SourceRelation (MkName "Document" Refl)) [])) == 1)
  q <- pantry
  d <- derived
  c <- release
  el <- elabChecks
  m1 <- check "two derived relations reading each other are a cycle" (inCycle [("A", ["B"]), ("B", ["A"]), ("C", ["A"])] "A")
  m2 <- check "a derived relation reading a cycle is not in it" (not (inCycle [("A", ["B"]), ("B", ["A"]), ("C", ["A"])] "C"))
  if all id [b, t1, t2, e1, e2, i1, i2, w1, w2, w3, q, c, el, d, m1, m2] then exitSuccess else exitWith (ExitFailure 1)
