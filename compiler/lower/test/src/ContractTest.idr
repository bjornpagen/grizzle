||| The login's contract JSON (Emit.Contract's loginJson over Program's mkLogin) against golden/web.login.json: the
||| protocol statements' texts, names and types, the domains, the verifier's case of one planned read and the roles.
||| Run: `build/exec/grizzle-contract-test` (in compiler/lower/test); with the argument `write` it writes the golden.
module ContractTest

import Data.List
import Data.List1
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Sql.Prepared
import Grizzle.Program
import Grizzle.Emit.Contract

%default covering

user : String -> UserName
user s = case userName s of
  IsUserName u => u
  NotUserName _ _ => fallback
  where
    fallback : UserName
    fallback = case userName "Fallback" of
      IsUserName u => u
      NotUserName _ _ => fallback

qti : UserName
qti = user "qti"

table : String -> QualIdent
table t = spellIn (UserSchema qti) (UserRelation (user t))

domainType : String -> SqlType
domainType d = TyNamed (table d)

g0 : SqlIdent
g0 = spell (Alias 0)

itemCol : String -> SqlExpr NotNull
itemCol n = ECol g0 (spell (UserColumn (user n)))

-- The verifier's case of a planned read of the web fixture: `titles`, the items of a standard by id.
titles : Prepared
titles =
  MkPrepared
    (printSelect (MkSelectStmt False []
      (BodySingle (MkSelectCore SelectAll (SelectExpr (itemCol "title") DerivedLabel ::: []) [FromTable (table "Item") g0]
        (WhereExpr (EBinOp OpEq (itemCol "standard") (ECast (EParam 0) (domainType "StandardId")))) [] NoHaving))
      [MkOrderItem (itemCol "id") SortAsc] NoLimit NoOffset NoRowLock))
    (MkAdvice [NoGatherItem (MkAdviceTarget g0 Outermost)]) [domainType "StandardId"] [MkColumn "title" (TyBuiltin TText)]

webCase : List VerifyCase
webCase = case verifyCase titles [LitText "S.1" Refl] of
  CaseOk vc => [vc]
  ArgumentsDiffer _ _ => []

webLogin : Login
webLogin =
  mkLogin qti
    (MkLoginDecl (user "web") "f_1" (sha256 (bytesFromUtf8 "web contract")) 2 1 2000 86400000 7368
      [ MkDomainCheck (spell (Derived CheckName (OnUser (user "ItemId") []))) (spell (UserRelation (user "ItemId")))
      , MkDomainCheck (spell (Derived CheckName (OnUser (user "StandardId") []))) (spell (UserRelation (user "StandardId"))) ]
      webCase [user "author"])

loginText : String
loginText = printJson (loginJson webLogin) ++ "\n"

goldenPath : String
goldenPath = "golden/web.login.json"

main : IO ()
main = do
  args <- getArgs
  if drop 1 args == ["write"]
    then do
      Right () <- writeFile goldenPath loginText
        | Left e => die (show e)
      putStrLn ("wrote " ++ goldenPath)
    else do
      Right golden <- readFile goldenPath
        | Left e => die ("cannot read " ++ goldenPath ++ ": " ++ show e)
      if golden == loginText
        then putStrLn "grizzle-contract-test: the login's JSON is the golden's"
        else die "grizzle-contract-test: the login's JSON differs from golden/web.login.json"
