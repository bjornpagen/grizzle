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

%default total

export
prepares : List (ProgramSpec ev) -> List String
prepares ps = nub (concatMap prepare ps)
  where
    -- PostgreSQL refuses an empty parameter list: a statement of none prepares without one.
    types : List SqlType -> String
    types [] = ""
    types ts = "(" ++ joinBy ", " (map wireTypeText ts) ++ ")"
    line : Stmt ev -> String
    line st = "SET pg_plan_advice.advice = " ++ printTextLiteral (printAdvice (stmtAdvice st)) ++ "; PREPARE "
              ++ identText (stmtName st) ++ types (stmtParams st) ++ " AS " ++ stmtText st ++ ";"
    prepare : (ProgramSpec ev) -> List String
    prepare (MkProgramSpec _ _ _ _ _ _ _ (ReadCase _ sp _) _ g) = gated g ++ [line sp.statement]
      where
        gated : CallGate ev -> List String
        gated Ungated = []
        gated (GatedBy s) = [line s]
    prepare (MkProgramSpec _ _ _ _ _ _ _ (WriteCase _ backs _) roles _) =
      map (\(_, sp) => line sp.statement) (mapToList roles) ++ map (\b => line b.prepared.statement) backs
    prepare _ = []
