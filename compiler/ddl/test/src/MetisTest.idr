||| metis's schema requirements, each on a compile input cut from the real import of metis 3e6661a83d
||| (metis/<id>.desc, its declaration and everything it references; cut by research/CONSUMER-METIS/tools/extract.py), run through
||| the pipeline (DdlPipeline) and held to its expected output (metis/<id>.expect): any drift fails. Each requirement's
||| verdict is read at its own declaration's node: refused there, or not refused there while the pipeline stopped on
||| refusals elsewhere (the passes after them did not run, so nothing later is claimed), or admitted (tables printed).
||| An unreadable input, an internal error, a malformed index line or a fixture that does not declare its case's
||| declaration fails the run. Rows the pipeline cannot reach yet (programs, logins, clocks, live reads) are the
||| matrix's open rows, not cases here.
module MetisTest

import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import DdlPipeline
import System
import System.File

%default total

-- A case of metis/index.txt: the requirement, its fixture, the node path of its own declaration, the declaration.
record Case where
  constructor MkCase
  requirement : String
  fixture : String
  focus : String
  declaration : String

-- A line of the index: a case, or the line itself when it is not one (a malformed line fails the run).
caseOf : String -> Either String Case
caseOf line = case words line of
  [r, f, p, d] => Right (MkCase r f p d)
  _ => Left line

-- What the pipeline answered for one compile input.
data Answer = NotInput String | Ice String | Tables (List String) | Refusals (List String)

answerOf : String -> Answer
answerOf text = case decodeInputBytes (bytesFromUtf8 (trim text)) of
  NotDecoded u => NotInput ("not a compile input: " ++ printJsonPath u.path ++ " " ++ u.message)
  Decoded i => case tables i of
    Done ts => Tables ts
    Refused rs => Refusals (map refusalLine (neToList rs))
    Internal (MkIce m) => Ice ("ICE " ++ m)

-- The answer's lines, as the expectation holds them.
linesOf : Answer -> List String
linesOf (NotInput l) = [l]
linesOf (Ice l) = [l]
linesOf (Tables ts) = ts
linesOf (Refusals rs) = rs

-- A refusal line's code and node path.
codeAndPath : String -> (String, String)
codeAndPath l = case words l of
  (c :: p :: _) => (c, p)
  _ => ("", "")

-- Whether a node path stands at or under the focus node.
under : String -> String -> Bool
under focus p = p == focus || isPrefixOf (focus ++ ".") p || isPrefixOf (focus ++ "[") p

-- The requirement's verdict, read at its own node: Right, or Left when the answer is no verdict (an unreadable input
-- or an internal error fails the case).
verdict : Case -> Answer -> Either String String
verdict _ (NotInput l) = Left l
verdict _ (Ice l) = Left l
verdict _ (Tables ts) = Right ("admitted: the pipeline printed " ++ show (length ts) ++ " table(s)")
verdict c (Refusals rs) =
  case filter (\l => under c.focus (snd (codeAndPath l))) rs of
    (l :: rest) => Right ("refused at its node (" ++ show (S (length rest)) ++ "): " ++ l)
    [] => Right ("not refused at its node; the pipeline stopped on " ++ show (length rs)
                 ++ " refusal(s) elsewhere, so the passes after them did not run; first: " ++ concat (take 1 rs))

-- The declaration a case names, without a case label in parentheses.
declarationName : Case -> String
declarationName c = pack (takeWhile (/= '(') (unpack c.declaration))

covering
main : IO ()
main = do
  Right index <- readFile "metis/index.txt"
    | Left e => do putStrLn ("FAIL metis/index.txt: " ++ show e); exitFailure
  let parsed = map caseOf (filter (not . null . trim) (lines index))
  results <- traverse (either (\l => do putStrLn ("FAIL malformed index line: " ++ l); pure False) run) parsed
  let failed = filter not results
  putStrLn ("metis requirements: " ++ show (length parsed) ++ " cases, " ++ show (length failed) ++ " failed")
  if null failed && not (null parsed) then pure () else exitFailure
  where
    covering
    run : Case -> IO Bool
    run c = do
      Right desc <- readFile ("metis/" ++ c.fixture ++ ".desc")
        | Left e => do putStrLn ("FAIL " ++ c.requirement ++ ": " ++ show e); pure False
      Right expected <- readFile ("metis/" ++ c.fixture ++ ".expect")
        | Left e => do putStrLn ("FAIL " ++ c.requirement ++ ": " ++ show e); pure False
      let answer = answerOf desc
      let out = linesOf answer
      let declared = isInfixOf ("\"name\":\"" ++ declarationName c ++ "\"") desc
      if not declared
        then putStrLn ("FAIL " ++ c.requirement ++ ": metis/" ++ c.fixture ++ ".desc declares no " ++ declarationName c) >> pure False
        else if out == lines expected
        then case verdict c answer of
          Right v => putStrLn (c.requirement ++ " " ++ c.declaration ++ ": " ++ v) >> pure True
          Left why => putStrLn ("FAIL " ++ c.requirement ++ " " ++ c.declaration ++ ": " ++ why) >> pure False
        else do putStrLn ("FAIL " ++ c.requirement ++ " " ++ c.declaration ++ ": output drifted from metis/" ++ c.fixture ++ ".expect")
                traverse_ (\l => putStrLn ("  now: " ++ l)) out
                pure False
