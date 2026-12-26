||| A route's checked path (Check.Access CheckedPath) holds by type what Desc v7 states of it: a GET binds every parameter
||| of its program exactly once, and no path binds one twice. Each compile-fail block fails for its bug alone; its
||| control, the same path without it, elaborates beside it.
module RoutePathTest

import Data.Fin
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Roster
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Logical.Write
import Grizzle.Check.Access

%default total

params : {0 r : Roster} -> List (ParamSpec r)
params = [ScalarParam "id" TyInt8, ScalarParam "lang" TyText]

items : Name
items = MkName "items" Refl

-- Control: a GET binding each parameter once across path and query, `/items/{id}?lang=...`.
getEach : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
getEach = GetPath (MkNonEmpty (PathText items) [PathBinds 0 IsScalarParam, PathBinds 1 IsScalarParam]) [] Refl Refl

langName : Name
langName = MkName "lang" Refl

-- Control: a GET binding one parameter in path and one in query.
getPathAndQuery : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
getPathAndQuery = GetPath (MkNonEmpty (PathText items) [PathBinds 0 IsScalarParam]) [MkCheckedQueryParam langName 1 IsScalarParam QueryRequired] Refl Refl

-- bug B21 (control getEach): a GET leaving a parameter unbound, which Check.Access accepted while it ignored the path.
failing "Mismatch between: True and False"
  getLeavesLang : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
  getLeavesLang = GetPath (MkNonEmpty (PathText items) [PathBinds 0 IsScalarParam]) [] Refl Refl

-- Control: a POST binding one parameter by its path, the other by its body.
postOne : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
postOne = BodyPath MPost (MkNonEmpty (PathText items) [PathBinds 0 IsScalarParam]) [] Refl

-- Control: a PUT binding one parameter by its path.
putOne : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
putOne = BodyPath MPut (MkNonEmpty (PathText items) [PathBinds 0 IsScalarParam]) [] Refl

-- bug B21 (control postOne): a path binding one parameter twice.
failing "Mismatch between: True and False"
  postTwice : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
  postTwice = BodyPath MPost (MkNonEmpty (PathBinds 0 IsScalarParam) [PathBinds 0 IsScalarParam]) [] Refl

-- A parameter bound in both path and query is refused by type.
failing "Mismatch between: True and False"
  pathAndQueryTwice : {0 r : Roster} -> CheckedPath (RoutePathTest.params {r})
  pathAndQueryTwice = BodyPath MPut (MkNonEmpty (PathText items) [PathBinds 1 IsScalarParam]) [MkCheckedQueryParam langName 1 IsScalarParam QueryRequired] Refl
