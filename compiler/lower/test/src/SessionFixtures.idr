||| Lane T2-TX: the login module of the run fixture's login `web` (packages/run/test/fixtures/web.schema.g.js, installed by
||| web.install.sql), as the login printer assembles it from Grizzle.Emit.Host, Grizzle.Emit.Errors and
||| Grizzle.Emit.Session: golden/session/web.login.g.{js,d.ts,ts}. The TypeScript tests run the `.g.js` (with its
||| `.g.d.ts`): test/unit/run/session.test.ts against the interpreter on NEXT-RUN's protocol property, and
||| test/pg/run/session.test.ts on PostgreSQL 19. `build/exec/grizzle-lower-session` checks the goldens (in
||| compiler/lower/test); `… write` rewrites them.
module SessionFixtures

import Data.List
import System
import System.File
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Program
import Grizzle.Emit.TsAst
import Grizzle.Emit.Host
import Grizzle.Emit.Errors
import Grizzle.Emit.Session

%default total

domainCheck : UserName -> DomainCheck
domainCheck d = MkDomainCheck (spell (Derived CheckName (OnUser d []))) (spell (UserRelation d))

||| The run fixture's login: root `qti`, login `web`, role `author`, the domains ItemId and StandardId, the SLA 2 s, the
||| lease's lifetime a day.
web : (qti, login, author, itemId, standardId : UserName) -> Login
web qti login author itemId standardId =
  mkLogin qti
    (MkLoginDecl login "f_1" (sha256 (bytesFromUtf8 "web contract")) 2 1 2000 86400000 7368
      [domainCheck itemId, domainCheck standardId] [] [author])

loginModule : Login -> TsModule
loginModule l =
  MkTsModule ["The run fixture's login `web` (lane T2-TX's golden)."]
    (hostItems ++ errorItems l ++ sessionItems l ++ classifyItems l)

files : Login -> List (String, String)
files l =
  [ ("web.login.g.js", printTs Js (loginModule l)), ("web.login.g.d.ts", printTs Dts (loginModule l))
  , ("web.login.g.ts", printTs Ts (loginModule l)) ]

dir : String
dir = "golden/session/"

writeAll : List (String, String) -> IO ()
writeAll [] = putStrLn "grizzle-lower-session: wrote every golden"
writeAll ((n, t) :: rest) = do
  r <- writeFile (dir ++ n) t
  case r of
    Right () => writeAll rest
    Left e => die (n ++ ": " ++ show e)

||| `covering`: readFile reads until end of file.
covering
checkAll : Nat -> List (String, String) -> IO ()
checkAll Z [] = putStrLn "grizzle-lower-session: every golden holds"
checkAll n [] = die (show n ++ " goldens differ; `build/exec/grizzle-lower-session write` rewrites them")
checkAll n ((f, t) :: rest) = do
  r <- readFile (dir ++ f)
  case r of
    Right golden => if golden == t then checkAll n rest else do putStrLn ("DIFFERS " ++ f); checkAll (S n) rest
    Left e => do putStrLn ("MISSING " ++ f ++ ": " ++ show e); checkAll (S n) rest

covering
main : IO ()
main = do
  args <- getArgs
  case (userName "qti", userName "web", userName "author", userName "ItemId", userName "StandardId") of
    (IsUserName q, IsUserName w, IsUserName a, IsUserName i, IsUserName d) =>
      let fs = files (web q w a i d) in if drop 1 args == ["write"] then writeAll fs else checkAll 0 fs
    _ => die "a fixture name is no user name"
