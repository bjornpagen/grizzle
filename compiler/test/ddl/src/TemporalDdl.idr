module TemporalDdl

import Grizzle.PgAxiom
import Data.List
import Data.String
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

term : String -> String -> String
term kind a = "{\"attribute\":\"" ++ a ++ "\",\"kind\":\"" ++ kind ++ "\"}"

-- The e2e fixture with Item's columns `during`, a range of int8 (before `id`), and `span`, a range of dates (after
-- `id`), and a key of Item over `terms`, declared first (`during` sorts before `taggedItem`).
withKey : List String -> String -> String
withKey terms text =
  replaceFirst "\"constraints\":[" ("\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"during\",\"rule\":{\"kind\":\"key\",\"side\":{\"relation\":\"Item\",\"terms\":["
                                    ++ joinBy "," terms ++ "],\"where\":[]}}},")
    (replaceFirst "{\"name\":\"title\""
       "{\"name\":\"span\",\"type\":{\"endpoint\":{\"kind\":\"date\"},\"kind\":\"range\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"title\""
       (replaceFirst "\"definition\":{\"attributes\":[{\"name\":\"id\""
         "\"definition\":{\"attributes\":[{\"name\":\"during\",\"type\":{\"endpoint\":{\"kind\":\"int8\"},\"kind\":\"range\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\""
         text))

-- The printed install's Item table's exclusion constraints, or the refusals' codes.
exclusion : (0 pg : Pg19Assumed) -> String -> String
exclusion pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case (tables pg) WholeInstall i of
    Done ls => joinBy ", " (filter (\c => isPrefixOf "CONSTRAINT \"Item__" c && isInfixOf "__excl\"" c)
                                   (concatMap clauses (filter (isPrefixOf "CREATE TABLE \"Web\".\"Item\"") ls)))
    Refused rs => joinBy "; " (nub (map (\r => refusalCode r) (neToList rs)))
    Internal m => "internal: " ++ (renderDoc (iceDoc m))

covering
main : IO ()
main = do
  pg <- assumePg19
  Right text <- readFile "../core/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); exitFailure
  let cases =
        [ ("a key whose last term is an overlap is UNIQUE (..., range WITHOUT OVERLAPS), named <table>__<columns>__excl",
            (exclusion pg) (withKey [term "attribute" "span", term "overlap" "during"] text),
            "CONSTRAINT \"Item__span__during__excl\" UNIQUE (\"span\", \"during\" WITHOUT OVERLAPS)")
        , ("an id and period key is UNIQUE (id, period WITHOUT OVERLAPS): its GiST index holds id by btree_gist, which every installation installs",
            (exclusion pg) (withKey [term "attribute" "id", term "overlap" "during"] text),
            "CONSTRAINT \"Item__id__during__excl\" UNIQUE (\"id\", \"during\" WITHOUT OVERLAPS)")
        , ("an overlap term over an attribute that is no range is refused GZ0232",
            (exclusion pg) (withKey [term "attribute" "during", term "overlap" "title"] text), "GZ0232")
        , ("a key whose overlap term is not its last is refused",
            (exclusion pg) (withKey [term "overlap" "during", term "attribute" "title"] text), "GZ0090")
        , ("a key of its overlap term alone is EXCLUDE USING gist (range WITH &&), named <table>__<column>__excl",
            (exclusion pg) (withKey [term "overlap" "during"] text),
            "CONSTRAINT \"Item__during__excl\" EXCLUDE USING gist (\"during\" WITH &&)")
        , ("a key of two overlap terms is refused",
            (exclusion pg) (withKey [term "overlap" "during", term "attribute" "title", term "overlap" "during"] text), "GZ0303; GZ0090") ]
  results <- traverse (\(l, got, want) => do
               let ok = got == want
               putStrLn ((if ok then "ok   " else "FAIL ") ++ l ++ (if ok then "" else "\n     want " ++ want ++ "\n     got  " ++ got))
               pure ok) cases
  if all id results then putStrLn (show (length results) ++ " temporal key checks hold") else exitFailure
