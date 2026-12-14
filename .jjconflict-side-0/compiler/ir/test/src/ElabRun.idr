||| The elaborator is the one typing of a program's terms (Logical.Build): the e2e fixture's query (Web.itemsByTag),
||| and edits of its one selection conjunct and its one binding, each run through the checker and the elaborator,
||| each answer checked: admitted, or refused at the term's node with the refusal the type makes.
module ElabRun

import Data.List
import Data.String
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Build

%default total

-- The fixture's selection conjunct as the canonical description writes it.
conjunct : String
conjunct = "{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"tag\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"param\",\"name\":\"tag\"}}"

-- The text with its first occurrence of `old` replaced (the whole text when there is none).
replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

-- What the checker and the elaborator answer: admitted, or each refusal as its path and message.
data Answer = Admitted | RefusedWith (List (JsonPath, String)) | Failed String

answer : String -> Answer
answer text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded _ => Failed "the description does not decode"
  Decoded i => case checkSchema i.description of
    Refused rs => RefusedWith (shown rs)
    Internal _ => Failed "the schema check failed internally"
    Done cs => case (checkPolicies cs, admitPrograms cs) of
      (Done cp, Done ap) => case checkBindings cp ap of
        Done cb => case buildLogical cs cp ap cb of
          Done _ => Admitted
          Refused rs => RefusedWith (shown rs)
          Internal (MkIce m) => Failed m
        _ => Failed "the bindings were refused"
      (_, Refused rs) => RefusedWith (shown rs)
      _ => Failed "the policies were refused"
  where
    shown : NonEmpty Refusal -> List (JsonPath, String)
    shown rs = map (\r => case r of
      MkRefusal (InDescription p) _ => (p, formatRefusal r)
      MkRefusal _ _ => ([], formatRefusal r)) (neToList rs)

selection : JsonPath
selection = [AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 0, AtKey "body", AtKey "arms", AtIndex 0,
             AtKey "selection", AtIndex 0]

-- The fixture's one binding (Item.id to Tag.item) as the canonical description writes it.
binding : String
binding = "{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"item\",\"kind\":\"attribute\"}}"

-- Item's attributes as the canonical description opens them, and the same with an attribute `at` of the given type
-- written as the transaction time put first (`at` sorts before `id`).
itemAttributes : String
itemAttributes = "\"definition\":{\"attributes\":[{\"name\":\"id\""

transactionTimeAt : String -> String
transactionTimeAt ty =
  "\"definition\":{\"attributes\":[{\"name\":\"at\",\"type\":" ++ ty ++ ",\"writing\":{\"kind\":\"transactionTime\"}},{\"name\":\"id\""

record Case where
  constructor MkCase
  label : String
  -- the fixture's text it replaces, and the text it puts there
  replaced : String
  replacement : String
  -- Admitted, or the one refusal's path and a text its message holds
  expected : Lookup (JsonPath, String)

cases : List Case
cases =
  [ MkCase "the fixture: an equality of a text attribute and a text parameter" conjunct conjunct Missing
  , MkCase "an ordering of a text attribute and a text parameter (ordered under C.UTF-8)" conjunct
      (replaceFirst "\"op\":\"eq\"" "\"op\":\"lt\"" conjunct) Missing
  , MkCase "an attribute its atom lacks" conjunct
      (replaceFirst "\"attribute\":\"tag\"" "\"attribute\":\"tagz\"" conjunct)
      (Found (selection ++ [AtKey "left"], "tagz"))
  , MkCase "a parameter the query does not declare" conjunct
      (replaceFirst "\"name\":\"tag\"" "\"name\":\"other\"" conjunct)
      (Found (selection ++ [AtKey "right"], "other"))
  , MkCase "a comparison of a text and an ItemId" conjunct
      (replaceFirst "{\"kind\":\"param\",\"name\":\"tag\"}" "{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}" conjunct)
      (Found (selection, "a comparison of two types"))
  , MkCase "an ordering of a refinement type (compared at its base, not here)" conjunct
      (replaceFirst "\"op\":\"eq\"" "\"op\":\"lt\""
        (replaceFirst "{\"atom\":0,\"attribute\":\"tag\",\"kind\":\"attribute\"}" "{\"atom\":0,\"attribute\":\"item\",\"kind\":\"attribute\"}"
          (replaceFirst "{\"kind\":\"param\",\"name\":\"tag\"}" "{\"atom\":1,\"attribute\":\"id\",\"kind\":\"attribute\"}" conjunct)))
      (Found (selection, "an ordering of this type"))
  , MkCase "a binding of an ItemId to a text" binding
      (replaceFirst "\"attribute\":\"item\"" "\"attribute\":\"tag\"" binding)
      (Found ([AtKey "schemas", AtIndex 0, AtKey "queries", AtIndex 0, AtKey "body", AtKey "arms", AtIndex 0,
               AtKey "atoms", AtIndex 1, AtKey "bindings", AtIndex 0], "a binding of two types"))
  , MkCase "a bool written as the transaction time is refused at its attribute" itemAttributes
      (transactionTimeAt "{\"kind\":\"bool\"}")
      (Found ([AtKey "schemas", AtIndex 0, AtKey "relations", AtIndex 0, AtKey "definition", AtKey "attributes", AtIndex 0],
              "is written as the transaction time"))
  , MkCase "a timestamp written as the transaction time is admitted" itemAttributes
      (transactionTimeAt "{\"kind\":\"timestamp\"}") Missing
  ]

holds : Answer -> Lookup (JsonPath, String) -> Bool
holds Admitted Missing = True
holds (RefusedWith [(p, m)]) (Found (q, t)) = p == q && isInfixOf t m
holds _ _ = False

describe : Answer -> String
describe Admitted = "admitted"
describe (RefusedWith rs) = "refused: " ++ joinBy "; " (map snd rs)
describe (Failed m) = "failed: " ++ m

||| Each case's answer checked against its expectation; True when every one holds.
export covering
elabChecks : IO Bool
elabChecks = do
  Right text <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); pure False
  results <- traverse (\c => do
      let a = answer (replaceFirst c.replaced c.replacement text)
          ok = holds a c.expected
      putStrLn ((if ok then "ok   " else "FAIL ") ++ c.label ++ " (" ++ describe a ++ ")")
      pure ok) cases
  pure (all id results)
