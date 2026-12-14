||| Lane N-EMIT: the fence installation function, printed by Ddl.Print from Ddl.Functions' AdminSpec, against its
||| golden text: a STABLE PL/pgSQL body that raises GZ001 naming grizzle__fence when its guard's query finds no row,
||| SECURITY DEFINER owned by the internals role, PUBLIC's EXECUTE revoked and granted to the login alone.
module AdminTest

import Data.List
import Data.List1
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Functions
import Grizzle.Ddl.Print

%default total

-- The names the fence is printed under: the root, the login, the installation table's column of contracts.
record Names where
  constructor MkNames
  root : RootName
  login : UserName
  contracts : UserName

internals : Names -> SqlIdent
internals ns = spell (InternalsSchema ns.root)

-- The guard's query: an installation row whose contracts hold the call's contract ($1).
served : Names -> SelectStmt
served ns =
  MkSelectStmt False []
    (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
      [FromTable (MkQualIdent (internals ns) (spell (Fixed InstallationTable))) (spell (Alias 0))]
      (WhereExpr (EEqAny (EParam 0) (ECol (spell (Alias 0)) (spell (UserColumn ns.contracts))))) [] NoHaving))
    [] NoLimit NoOffset NoRowLock

fence : Names -> AdminSpec
fence ns =
  MkAdminSpec Fence (MkQualIdent (internals ns) (spell (Fixed FenceFn))) [MkFnParam (spell (ParamName 1)) (TyBuiltin TText)]
    (ResultType (TyBuiltin TBool)) Refl
    (MkGuardedRead [MkRaiseUnless (served ns) (MkSqlState "GZ001" Refl) (spell (Fixed FenceConstraint))
                      "grizzle: no ready installation serves this contract" Refl]
       (ELit (LitBool True)))

printed : Names -> List String
printed ns =
  neToList (printDdl (the (DbObject (\_, _ => ()))
    (adminFunction (roleRef (MkRoleObj (spell (InternalsRole ns.root)) InternalsRole))
       [roleRef (MkRoleObj (spell (LoginRole ns.root ns.login)) LoginRole)] (fence ns))))

golden : List String
golden =
  [ "CREATE FUNCTION \"__grizzle__shop\".fence(p__1 text) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\\n\\tIF NOT EXISTS (SELECT 1 FROM \"__grizzle__shop\".installation AS g__0 WHERE $1 = ANY (g__0.\"contracts\")) THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation serves this contract'';\\n\\tEND IF;\\n\\tRETURN true;\\nEND'"
  , "REVOKE ALL ON FUNCTION \"__grizzle__shop\".fence(text) FROM PUBLIC"
  , "GRANT EXECUTE ON FUNCTION \"__grizzle__shop\".fence(text) TO \"l__shop__till\""
  , "ALTER FUNCTION \"__grizzle__shop\".fence(text) OWNER TO \"shop__internals\"" ]

covering
main : IO ()
main = case (userName "shop", userName "till", userName "contracts") of
  (IsUserName r, IsUserName l, IsUserName c) =>
    let got = printed (MkNames r l c) in
    if got == golden then putStrLn "grizzle-lower-admin: the fence prints as its golden"
    else do
      putStrLn "grizzle-lower-admin: the fence prints:"
      traverse_ putStrLn got
      exitFailure
  _ => do
    putStrLn "grizzle-lower-admin: a test name breaks the naming rule"
    exitFailure
