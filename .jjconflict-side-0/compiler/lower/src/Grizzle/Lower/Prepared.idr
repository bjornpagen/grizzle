||| Grizzle.Lower.Prepared: a lowered installation's statements as psql prepares them, what a PG19 proof runs against
||| the installed DDL (lower's pg19-qti.sh, den's pg19-den.sh): each read's statement and each write's call (one a
||| role, in role order) and read-back, each once (two programs may run one statement), under its plan advice as the
||| runtime's prologue sets it, `SET pg_plan_advice.advice = <advice>; PREPARE <name>(<params>) AS <text>;`, in a session
||| that loaded pg_plan_advice (as the server's preload does for the runtime).
module Grizzle.Lower.Prepared

import Data.List
import Data.String
import Grizzle.Base.Collections
import Grizzle.Base.Prelude
import Grizzle.Name
import Grizzle.Program
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Emit.Codecs
import Grizzle.Json

%default total

||| A program's prepared statements, in the order a proof prepares them: a read's gate, then its statement; a write's
||| call under each role (its read-backs run in its function).
export
statementsOf : (ProgramSpec ev) -> List (Stmt ev)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
statementsOf (MkProgramSpec _ _ _ _ _ _ _ (ReadCase _ sp _) _ g) = gated g ++ [sp.statement]
=======
statementsOf (MkProgramSpec _ _ _ _ _ _ _ (ReadCase _ sp _) _ g _) = gated g ++ [sp.statement]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
statementsOf (MkProgramSpec _ _ _ _ _ _ _ (ReadCase _ sp _) _ g _) = gated g ++ [sp.statement]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
statementsOf (MkProgramSpec _ _ _ _ _ _ _ (ReadCase _ sp _) _ g _) = gated g ++ [sp.statement]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    gated : CallGate ev -> List (Stmt ev)
    gated Ungated = []
    gated (GatedBy s) = [s]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
statementsOf (MkProgramSpec _ _ _ _ _ _ _ (WriteCase _ _ _ _) roles _) = map (\(_, sp) => sp.statement) (mapToList roles)
=======
statementsOf (MkProgramSpec _ _ _ _ _ _ _ (WriteCase _ _ _ _) roles _ _) = map (\(_, sp) => sp.statement) (mapToList roles)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
statementsOf (MkProgramSpec _ _ _ _ _ _ _ (WriteCase _ _ _ _) roles _ _) = map (\(_, sp) => sp.statement) (mapToList roles)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
statementsOf (MkProgramSpec _ _ _ _ _ _ _ (WriteCase _ _ _ _) roles _ _) = map (\(_, sp) => sp.statement) (mapToList roles)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
statementsOf _ = []

export
prepares : List (ProgramSpec ev) -> List String
prepares ps = nub (concatMap (map line . statementsOf) ps)
  where
    -- PostgreSQL refuses an empty parameter list: a statement of none prepares without one.
    types : List SqlType -> String
    types [] = ""
    types ts = "(" ++ joinBy ", " (map wireTypeText ts) ++ ")"
    line : Stmt ev -> String
    line st = "SET pg_plan_advice.advice = " ++ printTextLiteral (printAdvice (stmtAdvice st)) ++ "; PREPARE "
              ++ identText (stmtName st) ++ types (stmtParams st) ++ " AS " ++ stmtText st ++ ";"

||| `<m>.programs.json`: each program's export name to its prepared statements' names, in statementsOf's order, so a
||| PG19 proof finds a program's statement by name in the compiler's own record, never by reading the generated module.
export
programsJson : List (ProgramSpec ev) -> Json
programsJson ps = JObject (sortBy (\a, b => compare (fst a) (fst b))
  (map (\p => (p.exportName, JArray (map (JString . identText . stmtName) (statementsOf p)))) ps))
