module RefinementRun

import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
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

literal : String -> String
literal n = "{\"kind\":\"literal\",\"value\":{\"integer\":\"" ++ n ++ "\",\"kind\":\"integer\"}}"

compareTo : String -> String -> String -> String
compareTo left op right = "{\"kind\":\"compare\",\"left\":" ++ left ++ ",\"op\":\"" ++ op ++ "\",\"right\":" ++ right ++ "}"

value : String
value = "{\"kind\":\"value\"}"

pathText : JsonPath -> String
pathText p = concatMap (\x => case x of { AtKey k => "/" ++ k; AtIndex i => "/" ++ show i }) p

-- The checked schema's answer: admitted, or each refusal's code at its node.
answer : String -> String
answer text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case checkSchema i of
    Done _ => "admitted"
    Refused rs => joinBy "; " (map (\r => case r of
                    MkRefusal (InDescription p) _ => refusalCode r ++ " " ++ pathText p
                    MkRefusal _ _ => refusalCode r) (neToList rs))
    Internal m => "internal: " ++ (formatIce m)

covering
main : IO ()
main = do
  Right text <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); exitFailure
  let at = "/schemas/0/refinements/1/check/predicate"
  let cases =
        [ ("a predicate over its value and literals is admitted (QTI's microsecond time: value >= 0)",
            answer (withMicros (compareTo value "ge" (literal "0")) text), "admitted")
        , ("a between over its value is admitted (QTI's DocumentTime)",
            answer (withMicros ("{\"arg\":" ++ value ++ ",\"high\":" ++ literal "253402300799999999"
                                ++ ",\"kind\":\"between\",\"low\":" ++ literal "0" ++ "}") text), "admitted")
        , ("a predicate reading a row's attribute is refused GZ0212 at that term",
            answer (withMicros (compareTo "{\"attribute\":\"x\",\"kind\":\"field\"}" "ge" (literal "0")) text),
            "GZ0212 " ++ at ++ "/left")
        , ("a predicate reading a parameter is refused GZ0212 at that term, its value-local terms not",
            answer (withMicros ("{\"args\":[" ++ compareTo "{\"kind\":\"param\",\"name\":\"p\"}" "le" value ++ ","
                                ++ compareTo value "ge" (literal "0") ++ "],\"kind\":\"and\"}") text),
            "GZ0212 " ++ at ++ "/args/0/left") ]
  results <- traverse (\(l, got, want) => do
               let ok = got == want
               putStrLn ((if ok then "ok   " else "FAIL ") ++ l ++ (if ok then "" else "\n     want " ++ want ++ "\n     got  " ++ got))
               pure ok) cases
  if all id results then putStrLn (show (length results) ++ " refinement checks hold") else exitFailure
