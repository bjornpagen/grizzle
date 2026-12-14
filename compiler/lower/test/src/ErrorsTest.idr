||| Lane T2-ERRORS: what Emit.Errors prints for a fixture login, as the goldens golden/errors/web.errors.g.{js,d.ts,ts}.
||| The module holds the login's errors and classification, one write's refusals, and, standing in for Emit.Session's
||| parts, a `Session` whose diagnosis answers the reason it holds, a `Principal`, the `Deadline` service, a
||| `violatingRead` answering the keys its input holds, and one export per classifier, so
||| test/unit/emit/errors.test.ts calls each with a drawn failure and holds its answer to run.ts's.
||| Run: `idris2 --build grizzle-lower-errors.ipkg && build/exec/grizzle-lower-errors` (in compiler/lower/test); with
||| the argument `write` it writes the goldens instead of comparing.
module ErrorsTest

import Data.List
import Data.List1
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Program
import Grizzle.Emit.TsAst
import Grizzle.Emit.Host
import Grizzle.Emit.Errors

%default covering

------------------------------------------------------------------------------------------------------------------------
-- The fixture

user : String -> UserName
user s = case userName s of
  IsUserName u => u
  NotUserName _ _ => fallback
  where
    fallback : UserName
    fallback = case userName "Fallback" of
      IsUserName u => u
      NotUserName _ _ => fallback

qti : RootName
qti = user "qti"

domainCheck : String -> DomainCheck
domainCheck d = MkDomainCheck (spell (Derived CheckName (OnUser (user d) []))) (spell (UserRelation (user d)))

webLogin : Login
webLogin =
  mkLogin qti
    (MkLoginDecl (user "web") "f_1" (sha256 (bytesFromUtf8 "web contract")) 2 1 2000 86400000 7368
      [domainCheck "ItemId", domainCheck "StandardId"] [] [user "author", user "editor"])

-- Any statement: the violating read stands in for the program printer's, naming the statement it reads.
violatingStmt : Stmt
violatingStmt = diagnoseStmt qti

constraintName : String -> List String -> DerivedKind -> String
constraintName r cs k = identText (spell (Derived k (OnUser (user r) (map user cs))))

-- A write's refusals: a key (DETAIL), a reference (read after the rollback), a set-wise check sharing 23514 with the
-- login's domains, and a repeated pair, which keeps its first entry.
alignRefusals : List RefusalEntry
alignRefusals =
  [ MkRefusalEntry "23505" (spell (Derived PrimaryKeyName (OnUser (user "Alignment") []))) "Alignment.key" InDetail
  , MkRefusalEntry "23503" (spell (Derived ForeignKeyName (OnUser (user "Alignment") [user "Item"]))) "Alignment.item" (ReadAfter violatingStmt)
  , MkRefusalEntry "23514" (spell (Derived CheckName (OnUser (user "Alignment") [user "window"]))) "Alignment.window" InDetail
  , MkRefusalEntry "23505" (spell (Derived PrimaryKeyName (OnUser (user "Alignment") []))) "Alignment.again" InDetail ]

nm : String -> TsName
nm = tsIdent

ref : String -> TsExpr
ref = EName . nm

tref : String -> TsType
tref n = TRef (nm n) []

param : String -> TsType -> TsParam
param n t = MkTsParam (nm n) t

effectOf : TsType -> TsType -> TsType -> TsType
effectOf a e r = TEffect FxEffect "Effect" [a, e, r]

errors : List1 String -> TsType
errors = TUnion . map tref

alignInput : TsType
alignInput = TRecord [MkTsField "violating" (TArray TString)]

-- The program printer's violating read (of any statement), here the keys the input holds.
violatingRead : Stmt -> TsExpr
violatingRead _ = ECall (ref "violatingRead") [ref "input"]

standIns : List TsItem
standIns =
  [ MkTsItem ["The session: here, the reason its fence's diagnosis answers."]
      (DTypeAlias (nm "Session") [] (TRecord [MkTsField "diagnosed" (tref "StaleReason")]))
  , MkTsItem ["The principal a call runs as."]
      (DTypeAlias (nm "Principal") [] (TRecord [MkTsField "role" (tref "Role"), MkTsField "dbRole" TString, MkTsField "claims" TString]))
  , MkTsItem ["The call's deadline."] (DService (nm "Deadline") "grizzle/test/Deadline" (TRecord []))
  , MkTsItem ["The fence's diagnosis: the session's reason."]
      (DLocal (nm "diagnose")
        (EFunction [] [param "session" (tref "Session")] (effectOf TNever (errors ("Stale" ::: ["Unavailable"])) (tref "Deadline"))
          [SReturn (ECall (EProp (EEffect FxEffect) "fail") [ENew (ref "Stale") [EObject [("reason", EProp (ref "session") "diagnosed")]]])]))
  , MkTsItem ["The violating read: the keys the input holds."]
      (DLocal (nm "violatingRead")
        (EFunction [] [param "input" alignInput]
          (effectOf (TArray TString) (errors ("DomainRefused" ::: ["Stale", "Unavailable"])) (tref "Deadline"))
          [SReturn (ECall (EProp (EEffect FxEffect) "succeed") [EProp (ref "input") "violating"])])) ]

-- One export per classifier, calling it.
exported : String -> List TsParam -> TsType -> TsItem
exported f ps ret =
  MkTsItem [] (DFunction (nm (f ++ "Of")) [] ps ret [SReturn (ECall (ref f) (map (\p => EName (paramName p)) ps))])
  where
    paramName : TsParam -> TsName
    paramName (MkTsParam n _) = n

sessionP : TsParam
sessionP = param "session" (tref "Session")

whoP : TsParam
whoP = param "who" (tref "Principal")

failureP : TsParam
failureP = param "failure" (tref "PgFailure")

atP : TsParam
atP = param "at" TNumber

failsWith : TsType -> TsType
failsWith e = effectOf TNever e (tref "Deadline")

exports : List TsItem
exports =
  [ exported "unclaimed" [sessionP, failureP] (failsWith (errors ("DomainRefused" ::: ["Stale", "Unavailable"])))
  , exported "readFailed" [sessionP, whoP, failureP, atP] (failsWith (errors ("DomainRefused" ::: ["Stale", "Unavailable", "AccessRefused"])))
  , exported "writeFailed" [sessionP, whoP, failureP, atP]
      (failsWith (errors ("DomainRefused" ::: ["Stale", "Unavailable", "AccessRefused", "CommitUnknown"])))
  , exported "alignFailed" [sessionP, whoP, param "input" alignInput, failureP, atP]
      (failsWith (TRef (nm "WriteError") [TUnion (TLitString "Alignment.key" ::: map TLitString ["Alignment.item", "Alignment.window", "Alignment.again"])]))
  , exported "leaseFailed" [failureP] (effectOf TNever (errors ("BindingRefused" ::: ["Unavailable"])) TNever)
  , exported "diagnosisFailed" [failureP] (effectOf TNever (errors ("Stale" ::: ["Unavailable"])) TNever)
  , exported "staleOf" [param "cell" TString] (effectOf TNever (tref "Stale") TNever) ]

webErrors : TsModule
webErrors =
  MkTsModule ["The typed errors and failure classification of the fixture login `web` (lane T2-ERRORS)."]
    (items hostModule ++ errorItems webLogin ++ standIns ++ classifyItems webLogin
      ++ programFailed "align" alignInput alignRefusals violatingRead ++ exports)

------------------------------------------------------------------------------------------------------------------------
-- Running

goldens : List (String, String)
goldens =
  [ ("golden/errors/web.errors.g.js", printTs Js webErrors)
  , ("golden/errors/web.errors.g.d.ts", printTs Dts webErrors)
  , ("golden/errors/web.errors.g.ts", printTs Ts webErrors) ]

writeGolden : (String, String) -> IO ()
writeGolden (path, text) = do
  r <- writeFile path text
  case r of
    Right () => putStrLn ("wrote " ++ path)
    Left e => die (path ++ ": " ++ show e)

checkGolden : (String, String) -> IO Nat
checkGolden (path, text) = do
  r <- readFile path
  case r of
    Right golden => if golden == text then pure 0 else do putStrLn ("FAIL " ++ path ++ " differs from what Emit.Errors prints"); pure 1
    Left e => do putStrLn ("FAIL reading " ++ path ++ ": " ++ show e); pure 1

main : IO ()
main = do
  args <- getArgs
  if drop 1 args == ["write"]
    then traverse_ writeGolden goldens
    else do
      failed <- foldlM (\n, g => map (n +) (checkGolden g)) 0 goldens
      if failed == 0 then putStrLn "grizzle-lower-errors: every golden holds" else die (show failed ++ " goldens differ")
