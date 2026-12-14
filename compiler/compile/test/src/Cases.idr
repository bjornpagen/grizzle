module Cases

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema
import System

%default total

x, y, z : Name
x = MkName "X" Refl
y = MkName "Y" Refl
z = MkName "Z" Refl

int : TypeDesc
int = TypeScalar ScalarInt4
attr : NonEmpty AttributeDesc
attr = MkNonEmpty (MkAttribute x int) []
body : RelationExprDesc
body = RelValues attr []
query : Name -> QueryDesc
query n = MkQuery n Many [] body
update : Name -> UpdateProgramDesc
update n = MkUpdateProgram n ModeCall [] (MkNonEmpty (MkChange ChangeInsert x (TuplesExpr body) []) []) [] []
principal : PrincipalDesc
principal = MkPrincipal x [] [x] [] [] []
login : LoginRoleDesc
login = MkLoginRole x (MkNonEmpty x []) (MkSafeInt 5 Refl) (MkSafeInt 50 Refl)
flow : FlowDesc
flow = MkFlow x x [] [] [] [] [] []
fn : FnDesc
fn = MkFn x [] (ReturnsScalar int) LanguageSql VolatilityImmutable "SELECT 1"
http : EndpointDesc
http = EndpointHttp x x x (MkNonEmpty (MkRoute MethodGet "/x" x) [])
mcp : Name -> EndpointDesc
mcp n = EndpointMcp n "Title" x x "Answer" AppsReads (MkNonEmpty (MkTool x "Read" ConfirmNone UiNone) []) []
claims : ClaimsDesc
claims = MkClaims x attr SourceAttested

blank : Name -> SchemaDesc
blank n = MkSchema n [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] []

base : SchemaDesc
base = { refinements := [MkRefinement x int CheckNone],
         enumerations := [MkEnumeration x (ValuesOrdered (MkNonEmpty x []))],
         relations := [MkRelation x (MkNonEmpty x []) (DefinitionBase WriteInsertOnly (MkNonEmpty (MkBaseAttribute x int WritingCaller) []))],
         lockGroups := [MkLockGroup x attr FirstInsertAny LockingKeyed],
         functions := [fn],
         policies := [MkPolicy x x (RuleRead (MkNonEmpty x []) PolicyAll)],
         queries := [query y], updatePrograms := [update z],
         principals := [principal], loginRoles := [login],
         endpoints := [http, mcp y], flows := [flow] } (blank x)

atLayer : Nat -> JsonPath
atLayer i = [AtKey "schemas", AtIndex i]
atMember : Nat -> String -> Nat -> JsonPath
atMember i key j = atLayer i ++ [AtKey key, AtIndex j]

covers : CheckedSchema -> Bool
covers c =
  let path : DeclKind -> String -> JsonPath -> Bool
      path k n p = case declarationPath c k n of { Found q => q == p; Missing => False }
      member : (DeclKind, String) -> Bool
      member (k, field) = path k "X" (atMember 0 field 0)
   in all member [(DeclRefinement,"refinements"),(DeclEnumeration,"enumerations"),(DeclRelation,"relations"),
       (DeclLockGroup,"lockGroups"),(DeclFunction,"functions"),(DeclPrincipal,"principals"),
       (DeclLoginRole,"loginRoles"),(DeclEndpoint,"endpoints"),(DeclFlow,"flows")]
     && path DeclSchema "X" (atLayer 0)
     && path DeclEndpoint "Y" (atMember 0 "endpoints" 1)
     && path DeclQuery "Y" (atMember 0 "queries" 0)
     && path DeclUpdateProgram "Z" (atMember 0 "updatePrograms" 0)
     && not (isDeclared c DeclQuery "X" || isDeclared c DeclRelation "Z" || isDeclared c DeclPolicy "X" || isDeclared c DeclClaims "X")

duplicates : List Refusal -> List (JsonPath,DeclKind,String,String,String)
duplicates [] = []
duplicates (MkRefusal (InDescription p) (DeclaredTwice k q first) :: rs) =
  (p,k,q.name,q.schema.schemaText,first.schemaText) :: duplicates rs
duplicates (_ :: rs) = duplicates rs

later : Name -> SchemaDesc
later n = { bases := [x], principals := [principal], loginRoles := [login], endpoints := [mcp x],
             functions := [fn], flows := [flow], queries := [query x], updatePrograms := [update x] } (blank n)

wanted : Nat -> String -> List (JsonPath,DeclKind,String,String,String)
wanted i l = map (\(m,k) => (atMember i m 0,k,"X",l,"X"))
    [("functions",DeclFunction),("queries",DeclQuery),("updatePrograms",DeclUpdateProgram),
     ("principals",DeclPrincipal),("loginRoles",DeclLoginRole),("endpoints",DeclEndpoint),("flows",DeclFlow)]

ok : String -> Bool -> IO ()
ok name True = putStrLn ("ok " ++ name)
ok name False = do putStrLn ("FAIL " ++ name); exitFailure

main : IO ()
main = do
  ok "typed kinds, policy absent, shared namespace exact kind" $
    case checkSchema (MkSemanticDesc x (MkNonEmpty base [])) of
      Done c => covers c
      _ => False
  ok "14 collisions including both endpoints and relation/programs cite earliest layer X" $
    case checkSchema (MkSemanticDesc z (MkNonEmpty base [later y,later z])) of
      Refused rs => let xs = neToList rs in length xs == 14 && duplicates xs == wanted 1 "Y" ++ wanted 2 "Z"
      _ => False
  let pair = { claims := [claims,claims], queries := [query y, query x], endpoints := [http,mcp x] } base
  ok "same layer at later member, existing claims refusals preserved" $
    case checkSchema (MkSemanticDesc x (MkNonEmpty pair [])) of
      Refused rs => let xs = neToList rs in length xs == 5 && duplicates xs ==
        [(atMember 0 "claims" 1, DeclClaims,"X","X","X"),
         (atMember 0 "queries" 1, DeclQuery,"X","X","X"),
         (atMember 0 "endpoints" 1, DeclEndpoint,"X","X","X")]
      _ => False
