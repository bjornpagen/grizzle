||| An MCP endpoint's read-only SQL tools (Desc v9 SqlToolDesc, metis's reviewer door): one cursor function per tool in
||| the installation's reader schema, `__sql__<login>`, which runs an agent's statements as the tool's psql login and
||| answers at most its budget's characters of rows (Sql.Print.cursorSql).
|||
||| What the agent's statements can reach is what the login can: the login is a psql login (Ddl.Reader), LOGIN and a
||| member of no role, so neither SET ROLE nor RESET ROLE reaches a grant it lacks, and its grants are its principals'
||| reader entries alone. The function is SECURITY INVOKER (each statement runs as the login), STABLE (PostgreSQL refuses
||| every command that is not read-only inside it), and EXECUTE is the login's alone. A login whose principals read a
||| relation bound to their claims is refused the tool (SqlToolClaimBound): a reader entry takes its claims as
||| arguments, which an agent's statement chooses itself, so a claim-bound read is no boundary under ad-hoc SQL.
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
loginUser : QualName -> Outcome UserName
loginUser q = case userName q.name of
  IsUserName u => Done u
  NotUserName _ _ => ice (Unadmitted (AdmittedName WholeInstallation))

-- The tool's login's role, as Ddl.Reader creates it.
loginRole : RootName -> UserName -> RoleRef PsqlLoginRole
loginRole = psqlLoginRef

-- A claim-bound entry of one of the login's principals, refused at the endpoint.
claimBound : {sch : CheckedSchema} -> DeclPath -> Name -> List DeclPath -> List (ReaderEntry sch) -> List Refusal
claimBound ep tool principals = concatMap one
  where
    one : ReaderEntry sch -> List Refusal
    one e = case e.rows of
      AllRows => []
      ByClaims _ _ => if elem e.principal principals
                        then [MkRefusal (InDescription (relationAt e.relation)) (SqlToolRefused ep tool (SqlToolClaimBound e.principal (relationName e.relation)))]
                        else []

||| One SQL tool's cursor function, or its refusals: callable by its psql login alone, its budget the tool's.
export
sqlToolFunction : {sch : CheckedSchema} -> (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> RootName -> List (ReaderEntry sch) -> DeclPath -> CheckedSqlTool s pol progs -> Outcome FunctionObj
sqlToolFunction s root entries ep t =
  let login = declName (envOf s) t.login in
  andThen (loginUser login) (\u =>
  andThen (toolName login) (\tool =>
  case claimBound ep tool (map (declPath (envOf s)) (neToList (psqlLoginPrincipals s t.login))) entries of
    [] => case isItSucc (integerToNat t.budget.value) of
      Yes positive => Done (mintCursor (spellIn (ReaderSchema root) (SqlToolFn u)) (integerToNat t.budget.value) positive (loginRole root u))
      No _ => ice (Unadmitted (AdmittedName (SubjectDecl (declPath (envOf s) t.login))))
    (r :: rs) => Refused (MkNonEmpty r rs)))
  where
    -- The tool's name, its login's (a declared name, never empty).
    toolName : QualName -> Outcome Name
    toolName q = case mkName q.name of
      IsName n => Done n
      EmptyName => ice (Unadmitted (AdmittedName (SubjectDecl (declPath (envOf s) t.login))))

||| Every SQL tool's cursor function of the checked endpoints, every refusal gathered.
export
sqlToolObjects : {sch : CheckedSchema} -> (s : CheckedSchema) -> {0 pol : CheckedPolicies s} -> {0 progs : AdmittedPrograms s} -> RootName -> List (ReaderEntry sch) -> List (CheckedEndpoint s pol progs) -> Outcome (List (DbObject ev))
sqlToolObjects s root entries eps = mapOutcome (map DbFunction . concat) (gatherAll one eps)
  where
    one : CheckedEndpoint s pol progs -> Outcome (List FunctionObj)
    one e = gatherAll (sqlToolFunction s root entries (declPath (envOf s) (endpointDecl e))) (endpointSqlTools e)
