||| The oracle's construct audit (test-only, never shipped): reads one compile input the oracle's importer wrote from a
||| v1 description, decodes it as the engine does (Grizzle.Desc.Decode), and runs the checkers the engine has
||| (Check.Schema, then Check.Access's policies), printing each refusal as one line, `<code> <path> <detail>`
||| (detail: its construct, declaration or relations, where the refusal names one), or `decoded` and `checked` where none.
|||
||| `idris2 Audit.idr -o oracle-audit` with grizzle-core's and grizzle-ir's build directories on IDRIS2_PATH;
||| `oracle-audit <file.desc>`.
module Audit

import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Check.Schema
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.PgAxiom
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.PgAxiom
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.PgAxiom
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.PgAxiom
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Check.Access

detail : RefusalKind -> String
detail (NotImplemented construct) = construct
detail (UnknownDeclaration k n _) = declKindText k ++ " " ++ quoted n
detail (UnknownAttribute r a _) = qual r ++ " " ++ quoted a
detail (DeclaredTwice k n first) = declKindText k ++ " " ++ qual n ++ " first in " ++ quoted first.schemaText
detail (InclusionDependencyUnindexed f t) = qual f ++ " in " ++ qual t
detail (InclusionDependencyTypes f t a) = qual f ++ " in " ++ qual t ++ " at " ++ quoted a
detail (KeyOutsideLockGroup r g) = qual r ++ " " ++ quoted g
detail _ = ""

pathOf : RefusalAt -> String
pathOf (InDescription p) = printJsonPath p
pathOf (InAuthorization p) = "authorization " ++ printJsonPath p
pathOf (InSnapshot p) = "snapshot " ++ printJsonPath p
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
pathOf (InSource p) = "source " ++ printJsonPath p
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
pathOf (InSource p) = "source " ++ printJsonPath p
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
pathOf (InSource p) = "source " ++ printJsonPath p
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
pathOf (InSource p) = "source " ++ printJsonPath p
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
pathOf (InDeclaration _) = "declaration"

line : Refusal -> String
line r = refusalCode r ++ " " ++ pathOf r.at ++ " " ++ detail r.kind

printAll : String -> Outcome a -> IO Bool
printAll checker (Done _) = do putStrLn (checker ++ " passed"); pure True
printAll checker (Refused (MkNonEmpty x xs)) = do
  putStrLn (checker ++ " refused " ++ show (S (length xs)))
  traverse_ (putStrLn . line) (x :: xs)
  pure False
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
printAll checker (Internal ice) = do putStrLn (checker ++ " ICE " ++ ice.iceMessage); pure False
=======
printAll checker (Internal ice) = do putStrLn (checker ++ " ICE " ++ renderDoc (iceDoc ice)); pure False
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
printAll checker (Internal ice) = do putStrLn (checker ++ " ICE " ++ renderDoc (iceDoc ice)); pure False
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
printAll checker (Internal ice) = do putStrLn (checker ++ " ICE " ++ renderDoc (iceDoc ice)); pure False
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
printAll checker (Internal ice) = do putStrLn (checker ++ " ICE " ++ renderDoc (iceDoc ice)); pure False
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

main : IO ()
main = do
  [_, file] <- getArgs
    | _ => do putStrLn "usage: oracle-audit <file.desc>"; exitWith (ExitFailure 2)
  Right text <- readFile file
    | Left e => do putStrLn ("unreadable " ++ show e); exitWith (ExitFailure 2)
  case decodeInputBytes (bytesFromUtf8 text) of
    NotDecoded u => do putStrLn ("not decoded " ++ printJsonPath u.path ++ " " ++ u.message); exitWith (ExitFailure 1)
    Decoded input => do
      putStrLn "decoded"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      case checkSchema input.description of
        Done checked => do
          _ <- printAll "schema" (Done checked)
          _ <- printAll "policies" (checkPolicies checked)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      pg <- assumePg19
      case checkSchema pg input of
        Done (checked ** admitted) => do
          _ <- printAll "schema" (Done checked)
          _ <- printAll "policies" (checkPolicies checked admitted)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          pure ()
        other => do _ <- printAll "schema" other; pure ()
