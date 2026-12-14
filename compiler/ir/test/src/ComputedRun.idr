module ComputedRun

import Grizzle.PgAxiom
import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Decode
import Grizzle.Json
import Grizzle.Check.Installation
import Grizzle.Desc.History

%default total

replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

-- The checked installation's answer: admitted, or each refusal's code and message, or the internal error.
answer : (0 pg : Pg19Assumed) -> String -> String
answer pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case (checkInstallation pg) Fresh i of
    Done _ => "admitted"
    Refused rs => joinBy "; " (map refusalCode (neToList rs))
    Internal m => "internal: " ++ (formatIce m)

-- An answer of refusals alone (no admission, no internal error): "refused", else the answer.
refusedOnly : String -> String
refusedOnly a = if isPrefixOf "GZ" a then "refused" else a

natural : String -> String
natural n = "{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"" ++ n ++ "\",\"type\":{\"kind\":\"natural\"}}}"

position : String
position = "{\"attribute\":\"position\",\"kind\":\"row\"}"

covering
main : IO ()
main = do
  pg <- assumePg19
  Right cond <- readFile "computed/prior-cond.desc"
    | Left e => do putStrLn ("FAIL computed/prior-cond.desc is unreadable: " ++ show e); exitFailure
  Right sub <- readFile "computed/prior-sub.desc"
    | Left e => do putStrLn ("FAIL computed/prior-sub.desc is unreadable: " ++ show e); exitFailure
  let minus = \n => "{\"args\":[" ++ position ++ "," ++ natural n ++ "],\"fn\":\"sub\",\"kind\":\"compute\"}"
      condOf = \p, t, f => "{\"kind\":\"cond\",\"pred\":" ++ p ++ ",\"whenFalse\":" ++ f ++ ",\"whenTrue\":" ++ t ++ "}"
      between = \x, lo, hi => "{\"arg\":" ++ x ++ ",\"high\":" ++ hi ++ ",\"kind\":\"between\",\"low\":" ++ lo ++ "}"
      cmp = \l, op, r => "{\"kind\":\"compare\",\"left\":" ++ l ++ ",\"op\":\"" ++ op ++ "\",\"right\":" ++ r ++ "}"
      theCond = condOf (cmp position "eq" (natural "0")) (natural "0") (minus "1")
      cases =
        [ ("position - 1 where position is not 0 is a natural: cond(position = 0, 0, position - 1) is admitted",
            (answer pg) (trim cond), "admitted")
        , ("position - 1 unguarded may be -1: refused GZ0205, not admitted", (answer pg) (trim sub), "GZ0205")
        , ("position - 2 where position is not 0 may be -1 (position 1): refused at the arm, never an internal error",
            (answer pg) (replaceFirst theCond (condOf (cmp position "eq" (natural "0")) (natural "0") (minus "2")) (trim cond)), "GZ0205")
        , ("the guard read where it holds, the literal first: cond(0 < position, position - 1, 0) is admitted",
            (answer pg) (replaceFirst theCond (condOf (cmp (natural "0") "lt" position) (minus "1") (natural "0")) (trim cond)), "admitted")
        , ("the guard's other arm knows nothing of it: cond(position > 0, 0, position - 1) is refused GZ0205",
            (answer pg) (replaceFirst theCond (condOf (cmp position "gt" (natural "0")) (natural "0") (minus "1")) (trim cond)), "GZ0205")
        , ("a sum's tag of a natural is refused GZ0238 at its argument, never an internal error",
            (answer pg) (replaceFirst theCond ("{\"arg\":" ++ position ++ ",\"kind\":\"sumTag\"}") (trim cond)), "GZ0238")
        , ("a between whose bound is a bool beside a natural is refused, never an internal error",
            refusedOnly ((answer pg) (replaceFirst theCond (condOf (between position (cmp position "eq" (natural "0")) (natural "5")) (natural "0") (natural "1")) (trim cond))), "refused") ]
  results <- traverse (\(l, got, want) => do
               let ok = got == want
               putStrLn ((if ok then "ok   " else "FAIL ") ++ l ++ (if ok then "" else "\n     want " ++ want ++ "\n     got  " ++ got))
               pure ok) cases
  if all id results then putStrLn (show (length results) ++ " guarded computed checks hold") else exitFailure
