module RefinementDdl

import Data.List
import Data.String
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Refusal
import Grizzle.Desc.Decode
import Grizzle.Json
import TupleDdl
import System
import System.File

%default total

replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

literal : String -> String
literal n = "{\"kind\":\"literal\",\"value\":{\"integer\":\"" ++ n ++ "\",\"kind\":\"integer\"}}"

-- QTI's DocumentTime: a between over its value.
documentTime : String
documentTime = "{\"kind\":\"check\",\"predicate\":{\"arg\":{\"kind\":\"value\"},\"high\":" ++ literal "253402300799999999"
               ++ ",\"kind\":\"between\",\"low\":" ++ literal "0" ++ "}}"

-- The e2e fixture with a refinement Micros over int8 checked by `check` (after ItemId: its base sorts after a text's),
-- and Item's column `at` of it (first: it sorts before `id`).
withMicros : String -> String -> String
withMicros check text =
  replaceFirst "\"definition\":{\"attributes\":[{\"name\":\"id\""
    "\"definition\":{\"attributes\":[{\"name\":\"at\",\"type\":{\"kind\":\"refinement\",\"name\":\"Micros\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\""
    (replaceFirst "\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"}]"
       ("\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"},{\"base\":{\"kind\":\"int8\"},\"check\":" ++ check ++ ",\"name\":\"Micros\"}]")
       text)

-- withMicros, and Item's column `during` of `endpoint`'s range (after `at`, before `id`).
withDuring : String -> String -> String -> String
withDuring check endpoint text =
  replaceFirst "{\"name\":\"id\""
    ("{\"name\":\"during\",\"type\":{\"endpoint\":" ++ endpoint ++ ",\"kind\":\"range\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\"")
    (withMicros check text)

micros : String
micros = "{\"kind\":\"refinement\",\"name\":\"Micros\"}"

-- A predicate that is no interval: value % 2 = 0.
even : String
even = "{\"kind\":\"check\",\"predicate\":{\"kind\":\"compare\",\"left\":{\"args\":[{\"kind\":\"value\"}," ++ literal "2"
       ++ "],\"fn\":\"mod\",\"kind\":\"compute\"},\"op\":\"eq\",\"right\":" ++ literal "0" ++ "}}"

-- The printed install's lines that start with `lead`, or its refusals.
linesFrom : String -> String -> String
linesFrom lead text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case tables WholeInstall i of
    Done ls => joinBy "\n" (filter (isPrefixOf lead) ls)
    Refused rs => joinBy "; " (map (\r => refusalCode r) (neToList rs))
    Internal (MkIce m) => "internal: " ++ m

-- A CREATE TABLE line's clauses: its columns and constraints, split at the commas between its parentheses (none inside
-- a quoted literal or a nested parenthesis).
clauses : String -> List String
clauses line = map (trim . pack . reverse) (go (unpack line) Z False [] [])
  where
    go : List Char -> Nat -> Bool -> List Char -> List (List Char) -> List (List Char)
    go [] _ _ cur acc = reverse (cur :: acc)
    go ('\'' :: cs) d q cur acc = go cs d (not q) ('\'' :: cur) acc
    go ('(' :: cs) Z False _ acc = go cs (S Z) False [] acc
    go ('(' :: cs) d False cur acc = go cs (S d) False ('(' :: cur) acc
    go (')' :: cs) (S Z) False cur acc = reverse (cur :: acc)
    go (')' :: cs) (S d) False cur acc = go cs d False (')' :: cur) acc
    go (',' :: cs) (S Z) False cur acc = go cs (S Z) False [] (cur :: acc)
    go (c :: cs) d q cur acc = go cs d q (c :: cur) acc

-- The column `col` of Item's table, and its constraints.
itemColumn : String -> String -> String
itemColumn col text = joinBy ", " (filter (\x => isPrefixOf ("\"" ++ col ++ "\"") x || isPrefixOf ("CONSTRAINT \"" ++ col ++ "__") x)
                                     (clauses (linesFrom "CREATE TABLE \"Web\".\"Item\"" text)))

-- The CHECK constraints of Item's table that name `at`.
atChecks : String -> String
atChecks text = joinBy ", " (filter (isPrefixOf "CONSTRAINT \"at__") (clauses (linesFrom "CREATE TABLE \"Web\".\"Item\"" text)))

covering
main : IO ()
main = do
  Right text <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); exitFailure
  let cases =
        [ ("a refinement's predicate is its domain's CHECK over VALUE, tagged predicate",
            linesFrom "CREATE DOMAIN \"Web\".\"Micros\"" (withMicros documentTime text),
            "CREATE DOMAIN \"Web\".\"Micros\" AS int8 NOT NULL CONSTRAINT \"predicate__check\" CHECK (VALUE >= 0::int8 AND VALUE <= 253402300799999999::int8);")
        , ("a column of the refinement restates the predicate as its table's CHECK, VALUE read as the column",
            atChecks (withMicros documentTime text),
            "CONSTRAINT \"at__predicate__check\" CHECK (\"at\" >= 0::int8 AND \"at\" <= 253402300799999999::int8)")
        , ("negative control: a refinement of every value states no CHECK",
            linesFrom "CREATE DOMAIN \"Web\".\"Micros\"" (withMicros "{\"kind\":\"none\"}" text),
            "CREATE DOMAIN \"Web\".\"Micros\" AS int8 NOT NULL;")
        , ("a predicate reading a row attribute is refused GZ0212, never a domain",
            linesFrom "CREATE DOMAIN" (withMicros "{\"kind\":\"check\",\"predicate\":{\"kind\":\"compare\",\"left\":{\"attribute\":\"x\",\"kind\":\"field\"},\"op\":\"ge\",\"right\":{\"kind\":\"value\"}}}" text),
            "GZ0212")
        , ("a range over a built-in endpoint is PostgreSQL's canonical range of it",
            itemColumn "during" (withDuring "{\"kind\":\"none\"}" "{\"kind\":\"int8\"}" text),
            "\"during\" int8range CONSTRAINT \"during__not_null\" NOT NULL")
        , ("a range over a refinement is its base's range, within each bound of the refinement's interval",
            itemColumn "during" (withDuring documentTime micros text),
            "\"during\" int8range CONSTRAINT \"during__not_null\" NOT NULL, CONSTRAINT \"during__predicate__check\" CHECK (\"during\" <@ E'[0,)'::int8range AND \"during\" <@ E'(,253402300799999999]'::int8range)")
        , ("negative control: a range over a refinement of every value states no CHECK",
            itemColumn "during" (withDuring "{\"kind\":\"none\"}" micros text),
            "\"during\" int8range CONSTRAINT \"during__not_null\" NOT NULL")
        , ("a range over a refinement whose predicate is no interval is refused GZ0231",
            linesFrom "CREATE DOMAIN" (withDuring even micros text),
            "GZ0231") ]
  results <- traverse (\(l, got, want) => do
               let ok = got == want
               putStrLn ((if ok then "ok   " else "FAIL ") ++ l ++ (if ok then "" else "\n     want " ++ want ++ "\n     got  " ++ got))
               pure ok) cases
  if all id results then putStrLn (show (length results) ++ " refinement DDL checks hold") else exitFailure
