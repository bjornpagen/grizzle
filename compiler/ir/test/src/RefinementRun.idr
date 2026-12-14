module RefinementRun

import Grizzle.PgAxiom
import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Located
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Json
import Grizzle.Check.Catalogue

%default total

replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

-- The e2e fixture with a refinement Micros over int8 whose predicate is `check`, after ItemId (its base sorts after a
-- text's).
withMicros : String -> String -> String
withMicros check = replaceFirst "\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"}]"
  ("\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"},{\"base\":{\"kind\":\"int8\"},\"check\":{\"kind\":\"check\",\"predicate\":"
   ++ check ++ "},\"name\":\"Micros\"}]")
-- The e2e fixture with a refinement Wide after ItemId, of a base type and no predicate.
withBase : String -> String -> String
withBase base = replaceFirst "\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"}]"
  ("\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"},{\"base\":" ++ base ++ ",\"check\":{\"kind\":\"none\"},\"name\":\"Wide\"}]")

fixedNumeric : String -> String -> String
fixedNumeric p s = "{\"kind\":\"numeric\",\"precision\":{\"kind\":\"fixed\",\"precision\":" ++ p ++ ",\"scale\":" ++ s ++ "}}"

-- The e2e fixture with a refinement Wide after ItemId over `base`, its predicate `check`.
withRefined : String -> String -> String -> String
withRefined base check = replaceFirst "\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"}]"
  ("\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"},{\"base\":" ++ base ++ ",\"check\":{\"kind\":\"check\",\"predicate\":"
   ++ check ++ "},\"name\":\"Wide\"}]")

-- A literal typed by `type`, of the text `text`.
typedLiteral : String -> String -> String
typedLiteral type text = "{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"" ++ text ++ "\",\"type\":" ++ type ++ "}}"

anyNumeric : String
anyNumeric = "{\"kind\":\"numeric\",\"precision\":{\"kind\":\"any\"}}"

vectorOfDims : String -> String
vectorOfDims d = "{\"dimensions\":" ++ d ++ ",\"kind\":\"vector\"}"


literal : String -> String
literal n = "{\"kind\":\"literal\",\"value\":{\"integer\":\"" ++ n ++ "\",\"kind\":\"integer\"}}"

compareTo : String -> String -> String -> String
compareTo left op right = "{\"kind\":\"compare\",\"left\":" ++ left ++ ",\"op\":\"" ++ op ++ "\",\"right\":" ++ right ++ "}"

value : String
value = "{\"kind\":\"value\"}"

pathText : JsonPath -> String
pathText p = concatMap (\x => case x of { AtKey k => "/" ++ k; AtIndex i => "/" ++ show i }) p

-- The checked schema's answer: admitted, or each refusal's code at its node.
answer : (0 pg : Pg19Assumed) -> String -> String
answer pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case (checkSchema pg) i of
    Done _ => "admitted"
    Refused rs => joinBy "; " (map (\r => case r of
                    MkRefusal (InPlace pl) _ => refusalCode r ++ " " ++ pathText (placedPath pl)
                    MkRefusal (InDescription p) _ => refusalCode r ++ " " ++ pathText p
                    MkRefusal _ _ => refusalCode r) (neToList rs))
    Internal m => "internal: " ++ (renderDoc (iceDoc m))

covering
main : IO ()
main = do
  pg <- assumePg19
  Right text <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); exitFailure
  let at = "/schemas/0/refinements/1/check/predicate"
  let base = "/schemas/0/refinements/1/base"
  let cases =
        [ ("a predicate over its value and literals is admitted (QTI's microsecond time: value >= 0)",
            (answer pg) (withMicros (compareTo value "ge" (literal "0")) text), "admitted")
        , ("a between over its value is admitted (QTI's DocumentTime)",
            (answer pg) (withMicros ("{\"arg\":" ++ value ++ ",\"high\":" ++ literal "253402300799999999"
                                ++ ",\"kind\":\"between\",\"low\":" ++ literal "0" ++ "}") text), "admitted")
        , ("a predicate reading a row's attribute is refused GZ0212 at that term",
            (answer pg) (withMicros (compareTo "{\"attribute\":\"x\",\"kind\":\"field\"}" "ge" (literal "0")) text),
            "GZ0212 " ++ at ++ "/left")
        , ("a predicate reading a parameter is refused GZ0212 at that term, its value-local terms not",
            (answer pg) (withMicros ("{\"args\":[" ++ compareTo "{\"kind\":\"param\",\"name\":\"p\"}" "le" value ++ ","
                                ++ compareTo value "ge" (literal "0") ++ "],\"kind\":\"and\"}") text),
            "GZ0212 " ++ at ++ "/args/0/left")
        , ("numeric(12, 2) is admitted", (answer pg) (withBase (fixedNumeric "12" "2") text), "admitted")
        , ("numeric(0, 0) is refused GZ0209 at its type: precision is 1 to 1000",
            (answer pg) (withBase (fixedNumeric "0" "0") text), "GZ0209 " ++ base)
        , ("numeric(4294967297, 0) is refused GZ0209, never wrapped into numeric(1, 0)",
            (answer pg) (withBase (fixedNumeric "4294967297" "0") text), "GZ0209 " ++ base)
        , ("numeric(5, 1001) is refused GZ0209: scale is -1000 to 1000",
            (answer pg) (withBase (fixedNumeric "5" "1001") text), "GZ0209 " ++ base)
        , ("vector(0) is refused GZ0210 at its type: dimensions are 1 to 16000",
            (answer pg) (withBase (vectorOfDims "0") text), "GZ0210 " ++ base)
        , ("vector(16001) is refused GZ0210", (answer pg) (withBase (vectorOfDims "16001") text), "GZ0210 " ++ base)
        , ("numeric(14, 3) compares with numeric of no typmod at numeric (analytics' ActiveSeconds: value <> NaN)",
            (answer pg) (withRefined (fixedNumeric "14" "3") (compareTo value "ne" (typedLiteral anyNumeric "NaN")) text), "admitted")
        , ("numeric(14, 3) compares with numeric(4, 2) at numeric (a finite guard: value > -99.99 and value < 99.99)",
            (answer pg) (withRefined (fixedNumeric "14" "3") ("{\"args\":[" ++ compareTo value "gt" (typedLiteral (fixedNumeric "4" "2") "-99.99") ++ ","
                                ++ compareTo value "lt" (typedLiteral (fixedNumeric "4" "2") "99.99") ++ "],\"kind\":\"and\"}") text), "admitted")
        , ("negative control: numeric(14, 3) beside a float8 is no comparison PostgreSQL makes exactly, refused GZ0090",
            (answer pg) (withRefined (fixedNumeric "14" "3") (compareTo value "lt" (typedLiteral "{\"kind\":\"float8\"}" "Infinity")) text),
            "GZ0090 " ++ at) ]
  results <- traverse (\(l, got, want) => do
               let ok = got == want
               putStrLn ((if ok then "ok   " else "FAIL ") ++ l ++ (if ok then "" else "\n     want " ++ want ++ "\n     got  " ++ got))
               pure ok) cases
  if all id results then putStrLn (show (length results) ++ " refinement checks hold") else exitFailure
