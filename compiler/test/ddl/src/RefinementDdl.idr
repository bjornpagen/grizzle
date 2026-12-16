module RefinementDdl

import Grizzle.PgAxiom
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

-- The e2e fixture with Item's column `col` of `type` (first: `col` sorts before `id`).
withCol : String -> String -> String -> String
withCol col type text =
  replaceFirst "\"definition\":{\"attributes\":[{\"name\":\"id\""
    ("\"definition\":{\"attributes\":[{\"name\":\"" ++ col ++ "\",\"type\":" ++ type ++ ",\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\"")
    text

-- The e2e fixture with Item's column `at` of `type` (first: it sorts before `id`).
withAt : String -> String -> String
withAt = withCol "at"

-- vector(d), as the description writes it.
vectorDesc : String -> String
vectorDesc d = "{\"dimensions\":" ++ d ++ ",\"kind\":\"vector\"}"

-- numeric(p, s), its typmod as the description writes it.
fixedNumeric : String -> String -> String
fixedNumeric p s = "{\"kind\":\"numeric\",\"precision\":{\"kind\":\"fixed\",\"precision\":" ++ p ++ ",\"scale\":" ++ s ++ "}}"

-- withMicros, its refinement Micros over `base` instead of int8.
withMicrosOver : String -> String -> String -> String
withMicrosOver base check text = replaceFirst "{\"base\":{\"kind\":\"int8\"},\"check\":" ("{\"base\":" ++ base ++ ",\"check\":") (withMicros check text)

micros : String
micros ="{\"kind\":\"refinement\",\"name\":\"Micros\"}"

-- A predicate that is no interval: value % 2 = 0.
even : String
even = "{\"kind\":\"check\",\"predicate\":{\"kind\":\"compare\",\"left\":{\"args\":[{\"kind\":\"value\"}," ++ literal "2"
       ++ "],\"fn\":\"mod\",\"kind\":\"compute\"},\"op\":\"eq\",\"right\":" ++ literal "0" ++ "}}"

-- The printed install's lines that start with `lead`, or its refusals.
linesFrom : (0 pg : Pg19Assumed) -> String -> String -> String
linesFrom pg lead text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case (tables pg) WholeInstall i of
    Done ls => joinBy "\n" (filter (isPrefixOf lead) ls)
    Refused rs => joinBy "; " (map (\r => refusalCode r) (neToList rs))
    Internal m => "internal: " ++ (renderDoc (iceDoc m))

-- The column `col` of Item's table, and its constraints.
itemColumn : (0 pg : Pg19Assumed) -> String -> String -> String
itemColumn pg col text = joinBy ", " (filter (\x => isPrefixOf ("\"" ++ col ++ "\"") x || isPrefixOf ("CONSTRAINT \"" ++ col ++ "__") x)
                                     (clauses ((linesFrom pg) "CREATE TABLE \"Web\".\"Item\"" text)))

-- The CHECK constraints of Item's table that name `at`.
atChecks : (0 pg : Pg19Assumed) -> String -> String
atChecks pg text = joinBy ", " (filter (isPrefixOf "CONSTRAINT \"at__") (clauses ((linesFrom pg) "CREATE TABLE \"Web\".\"Item\"" text)))

covering
main : IO ()
main = do
  pg <- assumePg19
  Right text <- readFile "../core/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); exitFailure
  let cases =
        [ ("a refinement's predicate is its domain's CHECK over VALUE, tagged predicate",
            (linesFrom pg) "CREATE DOMAIN \"Web\".\"Micros\"" (withMicros documentTime text),
            "CREATE DOMAIN \"Web\".\"Micros\" AS int8 NOT NULL CONSTRAINT \"predicate__check\" CHECK (VALUE >= 0::int8 AND VALUE <= 253402300799999999::int8);")
        , ("a column of the refinement restates the predicate as its table's CHECK, VALUE read as the column",
            (atChecks pg) (withMicros documentTime text),
            "CONSTRAINT \"at__predicate__check\" CHECK (\"at\" >= 0::int8 AND \"at\" <= 253402300799999999::int8)")
        , ("negative control: a refinement of every value states no CHECK",
            (linesFrom pg) "CREATE DOMAIN \"Web\".\"Micros\"" (withMicros "{\"kind\":\"none\"}" text),
            "CREATE DOMAIN \"Web\".\"Micros\" AS int8 NOT NULL;")
        , ("a predicate reading a row attribute is refused GZ0212, never a domain",
            (linesFrom pg) "CREATE DOMAIN" (withMicros "{\"kind\":\"check\",\"predicate\":{\"kind\":\"compare\",\"left\":{\"attribute\":\"x\",\"kind\":\"field\"},\"op\":\"ge\",\"right\":{\"kind\":\"value\"}}}" text),
            "GZ0212")
        , ("a range over a built-in endpoint is PostgreSQL's canonical range of it, bounded and non-empty by its CHECK",
            (itemColumn pg) "during" (withDuring "{\"kind\":\"none\"}" "{\"kind\":\"int8\"}" text),
            "\"during\" int8range CONSTRAINT \"during__not_null\" NOT NULL, CONSTRAINT \"during__bounded__check\" CHECK (NOT pg_catalog.isempty(\"during\") AND NOT pg_catalog.lower_inf(\"during\") AND NOT pg_catalog.upper_inf(\"during\"))")
        , ("a range over a refinement is its base's range, within each bound of the refinement's interval",
            (itemColumn pg) "during" (withDuring documentTime micros text),
            "\"during\" int8range CONSTRAINT \"during__not_null\" NOT NULL, CONSTRAINT \"during__bounded__check\" CHECK (NOT pg_catalog.isempty(\"during\") AND NOT pg_catalog.lower_inf(\"during\") AND NOT pg_catalog.upper_inf(\"during\")), CONSTRAINT \"during__predicate__check\" CHECK (\"during\" <@ E'[0,)'::int8range AND \"during\" <@ E'(,253402300799999999]'::int8range)")
        , ("negative control: a range over a refinement of every value states no predicate CHECK, only its shape",
            (itemColumn pg) "during" (withDuring "{\"kind\":\"none\"}" micros text),
            "\"during\" int8range CONSTRAINT \"during__not_null\" NOT NULL, CONSTRAINT \"during__bounded__check\" CHECK (NOT pg_catalog.isempty(\"during\") AND NOT pg_catalog.lower_inf(\"during\") AND NOT pg_catalog.upper_inf(\"during\"))")
        , ("a range of dates is also finite at both ends (a date bound may be 'infinity')",
            (itemColumn pg) "during" (withDuring "{\"kind\":\"none\"}" "{\"kind\":\"date\"}" text),
            "\"during\" daterange CONSTRAINT \"during__not_null\" NOT NULL, CONSTRAINT \"during__bounded__check\" CHECK (NOT pg_catalog.isempty(\"during\") AND NOT pg_catalog.lower_inf(\"during\") AND NOT pg_catalog.upper_inf(\"during\") AND pg_catalog.isfinite(pg_catalog.lower(\"during\")) AND pg_catalog.isfinite(pg_catalog.upper(\"during\")))")
        , ("a range over a type PostgreSQL ranges no built-in range type over (text) is refused GZ0233 at its endpoint",
            (linesFrom pg) "CREATE DOMAIN" (withDuring "{\"kind\":\"none\"}" "{\"bytes\":{\"bytes\":8,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}" text),
            "GZ0233")
        , ("a range over a refinement whose predicate is no interval is refused GZ0231",
            (linesFrom pg) "CREATE DOMAIN" (withDuring even micros text),
            "GZ0231")
        , ("a fixed-precision numeric column is numeric(p, s), its typmod PostgreSQL's own",
            (itemColumn pg) "at" (withAt (fixedNumeric "12" "2") text),
            "\"at\" numeric(12, 2) CONSTRAINT \"at__not_null\" NOT NULL")
        , ("a negative scale is PostgreSQL's too (numeric(5, -2): hundreds)",
            (itemColumn pg) "at" (withAt (fixedNumeric "5" "-2") text),
            "\"at\" numeric(5, -2) CONSTRAINT \"at__not_null\" NOT NULL")
        , ("negative control: a numeric of no typmod stays numeric",
            (itemColumn pg) "at" (withAt "{\"kind\":\"numeric\",\"precision\":{\"kind\":\"any\"}}" text),
            "\"at\" numeric CONSTRAINT \"at__not_null\" NOT NULL")
        , ("a refinement over numeric(14, 3) is a domain over numeric(14, 3)",
            (linesFrom pg) "CREATE DOMAIN \"Web\".\"Micros\"" (withMicrosOver (fixedNumeric "14" "3") "{\"kind\":\"none\"}" text),
            "CREATE DOMAIN \"Web\".\"Micros\" AS numeric(14, 3) NOT NULL;")
        , ("numeric(1001, 0) is refused GZ0209 at its type, never a column",
            (linesFrom pg) "CREATE TABLE" (withAt (fixedNumeric "1001" "0") text),
            "GZ0209")
        , ("a vector(1536) column emits its NonZeroVectors CHECK over pgvector's <=> under __grizzle__shared__extensions",
            (itemColumn pg) "embedding" (withCol "embedding" (vectorDesc "1536") text),
            "\"embedding\" __grizzle__shared__extensions.vector(1536) CONSTRAINT \"embedding__not_null\" NOT NULL, CONSTRAINT \"embedding__nonzero__check\" CHECK (\"embedding\" OPERATOR(__grizzle__shared__extensions.<=>) \"embedding\" < 1::float8)")
        , ("a refinement over vector(3) emits its NonZeroVectors domain CHECK over VALUE",
            (linesFrom pg) "CREATE DOMAIN \"Web\".\"Micros\"" (withMicrosOver (vectorDesc "3") "{\"kind\":\"none\"}" text),
            "CREATE DOMAIN \"Web\".\"Micros\" AS __grizzle__shared__extensions.vector(3) NOT NULL CONSTRAINT \"nonzero__check\" CHECK (VALUE OPERATOR(__grizzle__shared__extensions.<=>) VALUE < 1::float8);")
        , ("a 47-byte vector column's nonzero CHECK name fits PostgreSQL's 63-byte NAMEDATALEN exactly",
            let col47 = "e" ++ pack (Data.List.replicate 46 'a') in
            (itemColumn pg) col47 (withCol col47 (vectorDesc "3") text),
            let col47 = "e" ++ pack (Data.List.replicate 46 'a') in
            "\"" ++ col47 ++ "\" __grizzle__shared__extensions.vector(3) CONSTRAINT \"" ++ col47 ++ "__not_null\" NOT NULL, CONSTRAINT \"" ++ col47 ++ "__nonzero__check\" CHECK (\"" ++ col47 ++ "\" OPERATOR(__grizzle__shared__extensions.<=>) \"" ++ col47 ++ "\" < 1::float8)")
        , ("a 48-byte vector column whose nonzero CHECK name exceeds 63 bytes is refused GZ0112",
            let col48 = "e" ++ pack (Data.List.replicate 47 'a') in
            (linesFrom pg) "CREATE TABLE" (withCol col48 (vectorDesc "3") text),
            "GZ0112") ]
  results <- traverse (\(l, got, want) => do
               let ok = got == want
               putStrLn ((if ok then "ok   " else "FAIL ") ++ l ++ (if ok then "" else "\n     want " ++ want ++ "\n     got  " ++ got))
               pure ok) cases
  if all id results then putStrLn (show (length results) ++ " refinement DDL checks hold") else exitFailure
