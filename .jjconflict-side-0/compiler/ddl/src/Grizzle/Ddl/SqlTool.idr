||| An MCP endpoint's read-only SQL tools (Desc v9 SqlToolDesc, metis's reviewer door): one cursor function per tool in
||| the installation's reader schema, `__sql__<login>`, which runs an agent's statements as the tool's psql login and
||| answers at most its budget's characters of rows (Sql.Print.cursorSql).
|||
||| What the agent's statements can reach is what the login can: the login is a psql login (Ddl.Reader), LOGIN and a
||| member of no role, so neither SET ROLE nor RESET ROLE reaches a grant it lacks, and its grants are its principals'
||| reader entries alone. The function is SECURITY INVOKER (each statement runs as the login), STABLE (PostgreSQL refuses
||| every command that is not read-only inside it), and EXECUTE is the login's alone. No reader entry takes a claim (a
||| psql login's claim-bound read is refused at generate, GZ0715), so an agent's statement chooses no claim.
module Grizzle.Ddl.SqlTool

import Data.List
import Data.Nat
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Ddl.Role
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Reader
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Check.Access
import Grizzle.Check.Program
import Grizzle.Sql.PlPgSql
import Grizzle.Logical.Build
import Grizzle.Logical.Rel

%default total

ice : Fault -> Outcome a
ice f = Internal (MkIce InDdlReader f)

-- The login's name as a user name (a declared name is one).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
loginUser : QualName -> Outcome IdentName
loginUser q = case identName q.name.userNameText of
  IsIdentName u => Done u
  NotIdentName _ => ice (Unadmitted (AdmittedName WholeInstallation))

-- The tool's login's role, as Ddl.Reader creates it.
loginRole : RootName -> IdentName -> RoleRef PsqlLoginRole
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
loginUser : QualName -> Outcome UserName
loginUser q = case userName q.name of
  IsUserName u => Done u
  NotUserName _ _ => ice (Unadmitted (AdmittedName WholeInstallation))

-- The tool's login's role, as Ddl.Reader creates it.
loginRole : RootName -> UserName -> RoleRef PsqlLoginRole
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
loginRole = psqlLoginRef

||| One SQL tool's cursor function, or its refusals: callable by its psql login alone, its budget the tool's.
export
sqlToolFunction : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> RootName -> CheckedSqlTool s pol progs -> Outcome FunctionObj
sqlToolFunction s root t =
  let login = declName (envOf s) t.login in
  andThen (loginUser login) (\u =>
    case isItSucc (integerToNat t.budget.value) of
      Yes positive => Done (mintCursor (spellIn (ReaderSchema root) (SqlToolFn u)) (integerToNat t.budget.value) positive (loginRole root u))
      No _ => ice (Unadmitted (AdmittedName (SubjectDecl (declPath (envOf s) t.login)))))

||| Every SQL tool's cursor function of the checked endpoints, every refusal gathered.
export
sqlToolObjects : (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> RootName -> List (CheckedEndpoint s pol progs) -> Outcome (List (DbObject ev))
sqlToolObjects s root eps = mapOutcome (map DbFunction . concat) (gatherAll one eps)
  where
    one : CheckedEndpoint s pol progs -> Outcome (List FunctionObj)
    one e = gatherAll (sqlToolFunction s root) (endpointSqlTools e)
