||| Lane N-EMIT: each refusing internals body (Sql.PlPgSql's Refusing), minted by Ddl.Function.mintInternal and printed
||| by Ddl.Print, against its golden text: the fence (Fenced, STABLE, GZ001), the lease (WriteFenced, VOLATILE: the
||| insert, then the guard, GZ001) and the transition (Moved, VOLATILE: the update, then NOT FOUND raises GZ002, no
||| callers, SECURITY INVOKER: `grizzle migrate` alone runs it, with its own rights), the first two SECURITY DEFINER owned
||| by the internals role, their statements run acting for the owner (Ddl.Print.actingFor); PUBLIC's EXECUTE revoked on each.
module AdminTest

import Grizzle.PgAxiom
import Grizzle.Sql.Print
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
-- An object's statements as text.
printDdl : DbObject ev -> NonEmpty String
printDdl o = neMap render (ddlSql o)


-- The names the functions are printed under: the root and the login.
record Names where
  constructor MkNames
  root : RootName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  login : IdentName
=======
  login : UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  login : UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

internals : Names -> SqlIdent
internals ns = spell (InternalsSchema ns.root)

g0 : SqlIdent
g0 = spell (Alias 0)

table : Names -> InternalTable -> QualIdent
table ns t = MkQualIdent (internals ns) (spell (Fixed (internalTable t)))

col : InternalColumn -> SqlIdent
col c = spell (Fixed (internalColumn c))

-- A function parameter, by the name its body reads it by (p__<n>), as Migrate.AdminFunctions.var.
param : Bits32 -> SqlExpr 0 NotNull
param n = EVar (spell (ParamName n))

-- An accepted contract equal to the parameter `k`: the fence's and the lease's guard.
accepted : Names -> Bits32 -> SelectStmt 0
accepted ns k =
  MkSelectStmt []
    (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitBool True)) DerivedLabel ::: [])
      [FromTable (Named (table ns TableAcceptedContract)) g0]
      (whereHolds (EBinOp OpEq (ECol g0 (col ColContract)) (param k))) [] NoHaving))
    [] NoLimit NoOffset

-- The lease's insert: (p__0, p__1), a standing lease left as it is.
lease : Names -> InsertStmt 0
lease ns =
  MkInsertStmt [] (Named (table ns TableBindingLease)) g0 (col ColDeployment ::: [col ColMember])
    (InsertValues ((param 0 ::: [param 1]) ::: [])) (ConflictNothing (ConflictCols (col ColDeployment ::: []))) NoRowsReturned

-- The transition's update: the installation's state from p__0 to p__1.
move : Names -> UpdateStmt 0
move ns =
  MkUpdateStmt [] (Named (table ns TableInstallation)) g0 (MkSetAssign (col ColState) (param 1) ::: []) []
    (dmlHolds (EBinOp OpEq (ECol g0 (col ColState)) (param 0))) NoReturning

textParam : Bits32 -> FnParam
textParam n = MkFnParam (spell (ParamName n)) (TyBuiltin TText)

owner : Names -> RoleRef InternalsRole
owner ns = roleRef (MkRoleObj (spell (InternalsRole ns.root)) InternalsRole ())

loginOf : Names -> RoleRef LoginRole
loginOf ns = roleRef (MkRoleObj (spell (LoginRole ns.root ns.login)) LoginRole (MkConnLimit 4 Refl Refl))

print : FunctionObj -> List String
print f = neToList (printDdl (the (DbObject NoBodies) (DbFunction f)))

printed : Names -> List String
printed ns =
  print (mintInternal (MkQualIdent (internals ns) (spell (Fixed FenceFn))) [textParam 0] (ResultType (TyBuiltin TBool)) Refl
           (owner ns) (Refuses FenceRefused (Fenced (accepted ns 0))) [loginOf ns] AdviceOff)
  ++ print (mintInternal (MkQualIdent (internals ns) (spell (Fixed LeaseBindingFn))) [textParam 0, textParam 1]
              (ResultType (TyBuiltin TBool)) Refl (owner ns) (Refuses FenceRefused (WriteFenced (lease ns) (accepted ns 1))) [loginOf ns] AdviceOff)
  ++ print (mintMigrateInternal (MkQualIdent (internals ns) (spell (Fixed TransitionFn))) [textParam 0, textParam 1]
              (ResultType (TyBuiltin TBool)) Refl (Refuses TransitionRefused (Moved (move ns))))

golden : List String
golden =
  [ "GRANT \"shop__internals\" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE"
  , "GRANT CREATE ON SCHEMA \"__grizzle__shop\" TO \"shop__internals\""
  , "CREATE FUNCTION \"__grizzle__shop\".fence(p__0 text) RETURNS bool LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\\n\\tIF NOT EXISTS (SELECT true FROM \"__grizzle__shop\".accepted_contract AS g__0 WHERE g__0.contract = p__0) THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\\n\\tEND IF;\\n\\tRETURN true;\\nEND'"
  , "REVOKE ALL ON FUNCTION \"__grizzle__shop\".fence(text) FROM PUBLIC"
  , "GRANT EXECUTE ON FUNCTION \"__grizzle__shop\".fence(text) TO \"l__shop__till\""
  , "ALTER FUNCTION \"__grizzle__shop\".fence(text) OWNER TO \"shop__internals\""
  , "REVOKE CREATE ON SCHEMA \"__grizzle__shop\" FROM \"shop__internals\""
  , "REVOKE \"shop__internals\" FROM CURRENT_USER"
  , "GRANT \"shop__internals\" TO CURRENT_USER WITH INHERIT TRUE, SET TRUE"
  , "GRANT CREATE ON SCHEMA \"__grizzle__shop\" TO \"shop__internals\""
  , "CREATE FUNCTION \"__grizzle__shop\".lease_binding(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'BEGIN\\n\\tINSERT INTO \"__grizzle__shop\".binding_lease AS g__0 (deployment, member) VALUES (p__0, p__1) ON CONFLICT (deployment) DO NOTHING;\\n\\tIF NOT EXISTS (SELECT true FROM \"__grizzle__shop\".accepted_contract AS g__0 WHERE g__0.contract = p__1) THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = E''GZ001'', CONSTRAINT = E''grizzle__fence'', MESSAGE = E''grizzle: no ready installation accepts this contract'';\\n\\tEND IF;\\n\\tRETURN true;\\nEND'"
  , "REVOKE ALL ON FUNCTION \"__grizzle__shop\".lease_binding(text, text) FROM PUBLIC"
  , "GRANT EXECUTE ON FUNCTION \"__grizzle__shop\".lease_binding(text, text) TO \"l__shop__till\""
  , "ALTER FUNCTION \"__grizzle__shop\".lease_binding(text, text) OWNER TO \"shop__internals\""
  , "REVOKE CREATE ON SCHEMA \"__grizzle__shop\" FROM \"shop__internals\""
  , "REVOKE \"shop__internals\" FROM CURRENT_USER"
  , "CREATE FUNCTION \"__grizzle__shop\".transition(p__0 text, p__1 text) RETURNS bool LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS E'BEGIN\\n\\tUPDATE \"__grizzle__shop\".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0;\\n\\tIF NOT FOUND THEN\\n\\t\\tRAISE EXCEPTION USING ERRCODE = E''GZ002'', CONSTRAINT = E''grizzle__transition'', MESSAGE = E''grizzle: the installation is not in the state this transition moves from'';\\n\\tEND IF;\\n\\tRETURN true;\\nEND'"
  , "REVOKE ALL ON FUNCTION \"__grizzle__shop\".transition(text, text) FROM PUBLIC" ]

covering
main : IO ()
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
main = case (identName "shop", identName "till") of
  (IsIdentName r, IsIdentName l) =>
=======
main = case (userName "shop", userName "till") of
  (IsUserName r, IsUserName l) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
main = case (userName "shop", userName "till") of
  (IsUserName r, IsUserName l) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    let got = printed (MkNames r l) in
    if got == golden then putStrLn "grizzle-lower-admin: the internals functions print as their golden"
    else do
      putStrLn "grizzle-lower-admin: the internals functions print:"
      traverse_ putStrLn got
      exitFailure
  _ => do
    putStrLn "grizzle-lower-admin: a test name breaks the naming rule"
    exitFailure
