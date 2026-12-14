||| The checking order (Grizzle.Compile.Order), each case against the order a reader states by hand: installations with
||| no imports ascend by root whatever the request's order; an importer comes after each installation it imports, the
||| least root first among the ready; a root no installation holds is MissingOwner, naming the importer; a cycle is
||| ImportCycle, each root importing the next.
module OrderTest

import Grizzle.Base.Prelude
import Grizzle.Compile.Order
import System

%default total

-- An installation of a case: its root and the roots it imports.
Inst : Type
Inst = (String, List String)

ordered : List Inst -> Either OrderError (List String)
ordered xs = map (map fst) (checkingOrder fst snd xs)

record Case where
  constructor MkCase
  label : String
  given : List Inst
  expected : Either OrderError (List String)

cycleOf : String -> List String -> Either OrderError (List String)
cycleOf r rs = Left (ImportCycle (MkNonEmpty r rs))

cases : List Case
cases =
  [ MkCase "no installation" [] (Right [])
  , MkCase "no imports: ascending by root, whatever the request's order"
      [("c", []), ("a", []), ("b", [])] (Right ["a", "b", "c"])
  , MkCase "an importer after its owner, though its root is less"
      [("a", ["b"]), ("b", [])] (Right ["b", "a"])
  , MkCase "a chain" [("a", ["b"]), ("b", ["c"]), ("c", [])] (Right ["c", "b", "a"])
  , MkCase "a diamond: the least ready root first"
      [("a", ["b", "c"]), ("b", ["d"]), ("c", ["d"]), ("d", [])] (Right ["d", "b", "c", "a"])
  , MkCase "an owner imported twice is one edge" [("a", ["b", "b"]), ("b", [])] (Right ["b", "a"])
  , MkCase "a root no installation holds" [("a", []), ("b", ["z"])] (Left (MissingOwner "b" "z"))
  , MkCase "the first missing owner, importers by root"
      [("b", ["y"]), ("a", ["x"])] (Left (MissingOwner "a" "x"))
  , MkCase "an installation importing itself" [("a", ["a"])] (cycleOf "a" [])
  , MkCase "two importing each other" [("a", ["b"]), ("b", ["a"])] (cycleOf "a" ["b"])
  , MkCase "a cycle of three beside an independent root"
      [("a", ["b"]), ("b", ["c"]), ("c", ["a"]), ("d", [])] (cycleOf "a" ["b", "c"])
  ]

-- An ImportCycle's roots each import the next and the last the first, by the case's own imports.
closes : List Inst -> Either OrderError (List String) -> Bool
closes given (Left (ImportCycle (MkNonEmpty r rs))) = go (r :: rs ++ [r])
  where
    importsOf : String -> List String
    importsOf x = case filter (\i => fst i == x) given of
      ((_, is) :: _) => is
      [] => []
    go : List String -> Bool
    go (x :: y :: zs) = elem y (importsOf x) && go (y :: zs)
    go _ = True
closes _ _ = True

run : Case -> IO Bool
run c =
  let got = ordered c.given
      ok = got == c.expected && closes c.given got in do
  putStrLn ((if ok then "ok   " else "FAIL ") ++ c.label ++ (if ok then "" else ": got " ++ show got))
  pure ok

main : IO ()
main = do
  results <- traverse run cases
  let failed = length (filter not results)
  putStrLn ("grizzle-compile-test: " ++ show failed ++ " failed of " ++ show (length results))
  if failed == 0 then pure () else exitFailure
