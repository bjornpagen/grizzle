||| Migrate.Admin's builders: `grizzle-ddl-admin` (no argument) checks the printed names and statements;
||| `grizzle-ddl-admin sql <root>` prints the internals schema and tables, then each history statement, one per line as
||| `<name>\t<parameter types>\t<statement>`, for test/pg/admin/admin.test.ts to install and run on PostgreSQL 19.
module AdminBuild

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.List
import Data.List1
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.PgAxiom
import Data.List
import Data.List1
import Data.Vect
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print
import Grizzle.Ddl.Drop
import Grizzle.Ddl.Role
import Grizzle.Migrate.Admin
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Program
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Ddl.Key
import TestDesc
import Grizzle.Program
import Grizzle.CallGate
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Migrate.AdminFunctions
import Grizzle.Ddl.Snapshot
import Grizzle.Encoding.Sha256
import Grizzle.Encoding.Text
import Grizzle.Base.Bytes
import Grizzle.Scalar.Registry
import System
import System.File

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
%default total

0 Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A Vect's toList alone: its list syntax stays the List's.
%hide Data.Vect.Nil
%hide Data.Vect.(::)

%default total
-- An object's statements as text.
printDdl : DbObject ev -> NonEmpty String
printDdl o = neMap render (ddlSql o)

-- An object's drop as text.
printDrop : DbObject ev -> String
printDrop o = render (dropSql o)


0 Ev : Evidence
Ev = NoBodies
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

statements : RootName -> List (String, AdminStmt)
statements r =
  [ ("applied", historyApplied r), ("receipt", historyReceipt r), ("install", historyInstall r), ("fence", historyFence r)
  , ("rollback", historyRollback r), ("serveFromReady", historyServeFromReady r), ("serveRetry", historyServeRetry r)
  , ("adviceMode", historyAdviceMode r), ("withdraw", historyWithdraw r), ("accept", historyAccept r)
  , ("contract", historyContract r), ("member", historyMember r)
  , ("generation", historyGeneration r), ("live", historyLive r), ("drain", historyDrain r)
  , ("connectGrantable", historyConnectGrantable), ("installation", historyInstallation r), ("accepted", historyAccepted r), ("generations", historyGenerations r), ("members", historyMembers r) ]

stmtLine : (String, AdminStmt) -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
stmtLine (n, s) = n ++ "\t" ++ joinBy "," (map printType s.params) ++ "\t" ++ printBody s.statement

resultText : FnResult -> String
resultText ResultVoid = "void"
resultText (ResultType ty) = printType ty
resultText (ResultSetOf q) = "SETOF " ++ printQual q
resultText (ResultTable cs) = "TABLE (" ++ joinBy ", " (map (\c => identText c.name ++ " " ++ printType c.type) (neToList cs)) ++ ")"

raiseFields : InternalRaise -> List String
raiseFields x = [raiseSqlstate x, identText (spell (Fixed (raiseConstraint x)))]

-- An internals function as one line for test/pg/admin/admin.test.ts, which states it as N-EMIT's printer will (a SQL function for an
-- answer, PL/pgSQL for a refusing one): `fn <name> <param name type,...> <result> answer <select>`,
-- `fn ... fenced <code> <constraint> <guard select> <write first, or empty>` or `fn ... moved <code> <constraint> <update>`.
fnLine : InternalFn -> String
fnLine f =
  joinBy "\t" ([ "fn", identText (spell (Fixed f.fn))
                , joinBy "," (map (\p => identText p.name ++ " " ++ printType p.type) f.params), resultText f.result ] ++
    case f.body of
      Answer q => ["answer", printSql (StmtSelect q)]
      Refuses x (Fenced g) => ["fenced"] ++ raiseFields x ++ [printSql (StmtSelect g), ""]
      Refuses x (WriteFenced i g) => ["fenced"] ++ raiseFields x ++ [printSql (StmtSelect g), printSql (StmtInsert i)]
      Refuses x (Moved u) => ["moved"] ++ raiseFields x ++ [printSql (StmtUpdate u)])

-- The utility lock: its line has no parameter types, and the PG test runs it unprepared.
lockLine : RootName -> String
lockLine r = "lock\t\t" ++ printSql (historyLock r).statement
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
stmtLine (n, s) = n ++ "\t" ++ joinBy "," (map printType (toList s.params)) ++ "\t" ++ printBody s.statement

-- The utility lock: its line has no parameter types, and the PG test runs it unprepared.
lockLine : RootName -> String
lockLine r = "lock\t\t" ++ utilityText (historyLock r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The test installation's one login: its role and its CONNECT on the database (Ddl.Object.GrantConnect), as an
-- installation creates them.
webLogin : RootName -> RoleObj
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
webLogin r = MkRoleObj (spell (LoginRole r (case userName "web" of { IsUserName u => u; _ => assert_total (idris_crash "web") }))) LoginRole
=======
webLogin r = MkRoleObj (spell (LoginRole r (case userName "web" of { IsUserName u => u; _ => assert_total (idris_crash "web") }))) LoginRole (MkConnLimit 4 Refl Refl)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
webLogin r = MkRoleObj (spell (LoginRole r (case userName "web" of { IsUserName u => u; _ => assert_total (idris_crash "web") }))) LoginRole (MkConnLimit 4 Refl Refl)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
webLogin r = MkRoleObj (spell (LoginRole r (case userName "web" of { IsUserName u => u; _ => assert_total (idris_crash "web") }))) LoginRole (MkConnLimit 4 Refl Refl)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
webLogin r = MkRoleObj (spell (LoginRole r (case userName "web" of { IsUserName u => u; _ => assert_total (idris_crash "web") }))) LoginRole (MkConnLimit 4 Refl Refl)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

connectGrant : RootName -> DbObject Ev
connectGrant r = DbGrant LoginRole (GrantConnect (roleRef (webLogin r)))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
ddl : RootName -> List String
ddl r = map (++ ";") (neToList (printDdl {lockEv = Ev} (DbSchema (spell (InternalsSchema r))))) ++
  concatMap (\o => map (++ ";") (neToList (printDdl {lockEv = Ev} o))) [DbRole (webLogin r), connectGrant r] ++
  concatMap (\t => map (++ ";") (neToList (printDdl {lockEv = Ev} (DbTable t)))) (internalTables r) ++
  concatMap (\k => map (++ ";") (neToList (printDdl {lockEv = Ev} (DbForeignKey k)))) (internalForeignKeys r)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
webRef : RootName -> RoleRef LoginRole
webRef r = roleRef (webLogin r)

-- The internals functions as the installation prints them (CREATE, PUBLIC revoked, EXECUTE, owner), each one line.
functionsDdl : RootName -> List String
functionsDdl r =
  let owner = the (RoleRef InternalsRole) (roleRef (MkRoleObj (spell (InternalsRole r)) InternalsRole ())) in
  map (\f => joinBy "; " (neToList (printDdl {ev = Ev} (DbFunction (functionObject r owner [webRef r] AdviceOff f))))) (internalFunctions r)

-- The test installation's DDL: its login, the login's CONNECT, then every object of its internals, as an installation
-- creates them (Migrate.AdminFunctions.internalsObjects), one statement a line.
ddl : RootName -> List String
ddl r = concatMap (\o => map (++ ";") (neToList (printDdl {ev = Ev} o))) ([DbRole (webLogin r), connectGrant r] ++ internalsObjects r [webRef r] AdviceOff)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The test's members: each label's, the SHA-256 of `member <label>`.
memberOf : String -> Digest
memberOf l = sha256Utf8 ("member " ++ l)

webName : RootName -> String
webName r = identText (roleIdent (roleRef (webLogin r)))

-- One installation contract of the given (login, member label) pairs.
contractOf : List1 (String, String) -> InstallationContract
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
contractOf ps = case mkContract (map (\(l, m) => MkMember l (memberOf m)) ps) of
  ContractIs c => c
  RepeatedLogin l => assert_total (idris_crash ("a test contract repeats " ++ l))
=======
contractOf ps = case mkContract (map (\(l, m) => MkMember (testLogin l) (memberOf m)) ps) of
  ContractIs c => c
  RepeatedLogin l => assert_total (idris_crash ("a test contract repeats " ++ catalogText l))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
contractOf ps = case mkContract (map (\(l, m) => MkMember (testLogin l) (memberOf m)) ps) of
  ContractIs c => c
  RepeatedLogin l => assert_total (idris_crash ("a test contract repeats " ++ catalogText l))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
contractOf ps = case mkContract (map (\(l, m) => MkMember (testLogin l) (memberOf m)) ps) of
  ContractIs c => c
  RepeatedLogin l => assert_total (idris_crash ("a test contract repeats " ++ catalogText l))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
contractOf ps = case mkContract (map (\(l, m) => MkMember (testLogin l) (memberOf m)) ps) of
  ContractIs c => c
  RepeatedLogin l => assert_total (idris_crash ("a test contract repeats " ++ catalogText l))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The test's contracts by label: A, C, D, W and Q each the web login's own member, X another login's member.
fixtures : RootName -> List (String, InstallationContract)
fixtures r =
  map (\l => (l, contractOf ((webName r, l) ::: []))) ["A", "C", "D", "W", "Q"]
    ++ [("X", contractOf (("l__Shop__other", "X") ::: []))]

-- `fixture <label> <id> <login> <member>`, one line per member, for test/pg/admin/admin.test.ts.
contractLines : RootName -> List String
contractLines r =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  concatMap (\(l, c) => map (\m => joinBy "\t" ["fixture", l, digestHex (contractId c), m.login, digestHex m.member]) (forget (contractMembers c))) (fixtures r)
=======
  concatMap (\(l, c) => map (\m => joinBy "\t" ["fixture", l, digestHex (contractId c), catalogText m.login, digestHex m.member]) (forget (contractMembers c))) (fixtures r)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  concatMap (\(l, c) => map (\m => joinBy "\t" ["fixture", l, digestHex (contractId c), catalogText m.login, digestHex m.member]) (forget (contractMembers c))) (fixtures r)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  concatMap (\(l, c) => map (\m => joinBy "\t" ["fixture", l, digestHex (contractId c), catalogText m.login, digestHex m.member]) (forget (contractMembers c))) (fixtures r)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  concatMap (\(l, c) => map (\m => joinBy "\t" ["fixture", l, digestHex (contractId c), catalogText m.login, digestHex m.member]) (forget (contractMembers c))) (fixtures r)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The framing's vectors, `vector <label> <part hex,...> <digest hex>`: no part, a multi-byte login and a member, and a
-- contract of two members (its parts, in login order), which test/pg/admin/admin.test.ts recomputes in PostgreSQL.
framedVectors : RootName -> List (String, List Bytes)
framedVectors r =
  [ ("empty", [])
  , ("multibyte", [bytesFromUtf8 "l__Shop__w\233b\10003", digestBytes (memberOf "A")])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , ("contract", concatMap (\m => [bytesFromUtf8 m.login, digestBytes m.member]) (forget (contractMembers pair))) ]
=======
  , ("contract", concatMap (\m => [bytesFromUtf8 (catalogText m.login), digestBytes m.member]) (forget (contractMembers pair))) ]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  , ("contract", concatMap (\m => [bytesFromUtf8 (catalogText m.login), digestBytes m.member]) (forget (contractMembers pair))) ]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  , ("contract", concatMap (\m => [bytesFromUtf8 (catalogText m.login), digestBytes m.member]) (forget (contractMembers pair))) ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  , ("contract", concatMap (\m => [bytesFromUtf8 (catalogText m.login), digestBytes m.member]) (forget (contractMembers pair))) ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    pair : InstallationContract
    pair = contractOf ((webName r, "A") ::: [("l__Shop__other", "C")])

framedLines : RootName -> List String
framedLines r = map (\(l, ps) => joinBy "\t" ["vector", l, joinBy "," (map hex ps), digestHex (framedSha256 ps)]) (framedVectors r)

checks : RootName -> List (String, Bool)
checks r =
  let tables = concat (ddl r)
      stmt = \n => maybe "" (\s => printBody s.statement) (lookup n (statements r))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      lock = printSql (historyLock r).statement
      fns = map fnLine (internalFunctions r) in
  [ ("eight internals tables, each with its own primary key", length (internalTables r) == 8 && isInfixOf "generation__pkey" tables)
=======
      lock = utilityText (historyLock r)
      fns = functionsDdl r in
  [ ("nine internals tables, each with its own primary key", length (internalTables r) == 9 && isInfixOf "generation__pkey" tables)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      lock = utilityText (historyLock r)
      fns = functionsDdl r in
  [ ("nine internals tables, each with its own primary key", length (internalTables r) == 9 && isInfixOf "generation__pkey" tables)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      lock = utilityText (historyLock r)
      fns = functionsDdl r in
  [ ("nine internals tables, each with its own primary key", length (internalTables r) == 9 && isInfixOf "generation__pkey" tables)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      lock = utilityText (historyLock r)
      fns = functionsDdl r in
  [ ("nine internals tables, each with its own primary key", length (internalTables r) == 9 && isInfixOf "generation__pkey" tables)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , ("a generation's ordinal is its key and its folder unique; its contract is not, so a folder may keep or return to a contract",
      isInfixOf "generation__folder__key" tables && not (isInfixOf "generation__contract__key" tables))
  , ("a contract's id and every member are SHA-256's 32 bytes, by CHECK",
      isInfixOf "contract__id__check" tables && isInfixOf "contract_member__member__check" tables)
  , ("a member, a generation and an accepted contract each name a contract the internals hold",
      isInfixOf "contract_member__contract__fkey" tables && isInfixOf "generation__contract__fkey" tables && isInfixOf "accepted_contract__contract__fkey" tables)
  , ("holding a contract, a member or an acceptance again changes nothing",
      all (\n => isInfixOf "ON CONFLICT" (stmt n) && isInfixOf "DO NOTHING" (stmt n)) ["contract", "member", "accept"])
  , ("a contract's id is the framed digest of its members in login order, whatever order they are given in",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      case (mkContract (MkMember "b" (memberOf "1") ::: [MkMember "a" (memberOf "2")]), mkContract (MkMember "a" (memberOf "2") ::: [MkMember "b" (memberOf "1")])) of
=======
      case (mkContract (MkMember (testLogin "b") (memberOf "1") ::: [MkMember (testLogin "a") (memberOf "2")]), mkContract (MkMember (testLogin "a") (memberOf "2") ::: [MkMember (testLogin "b") (memberOf "1")])) of
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      case (mkContract (MkMember (testLogin "b") (memberOf "1") ::: [MkMember (testLogin "a") (memberOf "2")]), mkContract (MkMember (testLogin "a") (memberOf "2") ::: [MkMember (testLogin "b") (memberOf "1")])) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      case (mkContract (MkMember (testLogin "b") (memberOf "1") ::: [MkMember (testLogin "a") (memberOf "2")]), mkContract (MkMember (testLogin "a") (memberOf "2") ::: [MkMember (testLogin "b") (memberOf "1")])) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      case (mkContract (MkMember (testLogin "b") (memberOf "1") ::: [MkMember (testLogin "a") (memberOf "2")]), mkContract (MkMember (testLogin "a") (memberOf "2") ::: [MkMember (testLogin "b") (memberOf "1")])) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        (ContractIs x, ContractIs y) => contractId x == contractId y
          && contractId x == framedSha256 [bytesFromUtf8 "a", digestBytes (memberOf "2"), bytesFromUtf8 "b", digestBytes (memberOf "1")]
        _ => False)
  , ("a login is one member of a contract: given twice, it is refused, never dropped",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      case mkContract (MkMember "a" (memberOf "1") ::: [MkMember "a" (memberOf "2")]) of { RepeatedLogin "a" => True; _ => False })
=======
      case mkContract (MkMember (testLogin "a") (memberOf "1") ::: [MkMember (testLogin "a") (memberOf "2")]) of { RepeatedLogin n => catalogText n == "a"; _ => False })
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      case mkContract (MkMember (testLogin "a") (memberOf "1") ::: [MkMember (testLogin "a") (memberOf "2")]) of { RepeatedLogin n => catalogText n == "a"; _ => False })
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      case mkContract (MkMember (testLogin "a") (memberOf "1") ::: [MkMember (testLogin "a") (memberOf "2")]) of { RepeatedLogin n => catalogText n == "a"; _ => False })
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      case mkContract (MkMember (testLogin "a") (memberOf "1") ::: [MkMember (testLogin "a") (memberOf "2")]) of { RepeatedLogin n => catalogText n == "a"; _ => False })
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , ("two logins with one member are two members, and the id is the login's too",
      contractId (contractOf (("a", "1") ::: [("b", "1")])) /= contractId (contractOf (("a", "1") ::: []))
        && contractId (contractOf (("a", "1") ::: [])) /= contractId (contractOf (("b", "1") ::: [])))
  , ("a receipt's folder and file are unique together, its folder a generation's, and it holds no copy of the contract",
      isInfixOf "migration_history__folder__file__key" tables && isInfixOf "migration_history__folder__fkey" tables
        && not (isInfixOf "contract" (stmt "receipt")))
  , ("the installation holds one row in a state and an advice mode no statement can leave",
      isInfixOf "installation__id__check" tables && isInfixOf "installation__state__check" tables && isInfixOf "installation__advice_mode__check" tables)
  , ("no ordinal is negative", isInfixOf "generation__ordinal__check" tables && isInfixOf "migration_history__ordinal__check" tables)
  , ("every column is NOT NULL under its own name", isInfixOf "contract__not_null" tables && isInfixOf "member__not_null" tables && isInfixOf "login__not_null" tables)
  , ("the lock is NOWAIT over every internals table the folder reads or writes, the leases included",
      isInfixOf "NOWAIT" lock && isInfixOf "binding_lease" lock && isInfixOf "installation" lock && isInfixOf "accepted_contract" lock
        && isInfixOf "contract_member" lock)
  , ("every state move is one transition call, which raises GZ002 under its own constraint",
      all (\n => isInfixOf "transition(" (stmt n)) ["fence", "rollback", "serveFromReady", "serveRetry"]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        && any (\l => isInfixOf "\tmoved\tGZ002\tgrizzle__transition\t" l) fns)
=======
        && any (\l => isInfixOf ".transition(" l && isInfixOf (raised "GZ002" "grizzle__transition") l && isInfixOf "IF NOT FOUND THEN" l) fns)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
        && any (\l => isInfixOf ".transition(" l && isInfixOf (raised "GZ002" "grizzle__transition") l && isInfixOf "IF NOT FOUND THEN" l) fns)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        && any (\l => isInfixOf ".transition(" l && isInfixOf (raised "GZ002" "grizzle__transition") l && isInfixOf "IF NOT FOUND THEN" l) fns)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        && any (\l => isInfixOf ".transition(" l && isInfixOf (raised "GZ002" "grizzle__transition") l && isInfixOf "IF NOT FOUND THEN" l) fns)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , ("install is the one insert of the installation's row", isInfixOf "INSERT" (stmt "install") && not (isInfixOf "ON CONFLICT" (stmt "install")))
  , ("live reads every lease as it stands: no join, no window",
      let s = stmt "live" in isInfixOf "binding_lease" s && not (isInfixOf "WHERE" s) && not (isInfixOf "JOIN" s))
  , ("a live lease is covered by an accepted contract holding its login with its member, else refused, never guessed",
      let accepted = map snd (filter (\(l, _) => l == "A" || l == "C") (fixtures r))
          web = webName r in
      (case resolveLive [lease "prior" web "A", lease "restamped" web "C"] accepted of { Right () => True; _ => False })
        && (case resolveLive [lease "stray" web "D", lease "prior" web "A"] accepted of
              Left (MkNonEmpty l []) => l.deployment.id == "stray"
              _ => False)
        && (case resolveLive [lease "moved" "l__Shop__other" "C"] accepted of { Left _ => True; _ => False }))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  , ("a committed Migrating reads as itself, and only a retry or a rollback leaves it",
      case readInstallation "migrating" ["A", "C"] of
        Right row => case (decide row.state Fence, decide row.state Apply, decide row.state Retry, decide row.state Rollback) of
          (Left AlreadyMigrating, Left MigrationPending, Right (), Right ()) => True
          _ => False
        Left _ => False)
  , ("a ready installation is neither retried nor rolled back, and a state no statement writes is refused",
      (case (decide Ready Rollback, decide Ready Retry) of { (Left NotMigrating, Left NotMigrating) => True; _ => False }) &&
      (case readInstallation "half" ["A"] of { Left (UnknownState "half") => True; _ => False }) &&
      (case readInstallation "ready" [] of { Left AcceptsNothing => True; _ => False }))
  , ("diagnose names a contract no generation holds NotInstalled, never a judgment it cannot make",
      any (\l => isInfixOf "\tdiagnose\t" l && isInfixOf "NotInstalled" l && not (isInfixOf "Incompatible" l)) fns)
  , ("the fence and the lease refuse with the fence's code, the transition with its own",
      length (filter (isInfixOf "\tGZ001\tgrizzle__fence\t") fns) == 2 && length (filter (isInfixOf "\tGZ002\t") fns) == 1)
  , ("lease_binding writes its lease before its guard reads, so a lease contending with a migration is checked after its COMMIT",
      case (leaseBinding r).body of { Refuses FenceRefused (WriteFenced _ _) => True; _ => False }
        && any (\l => isInfixOf "\tlease_binding\t" l && isInfixOf "INSERT INTO" l && isInfixOf "ON CONFLICT" l) fns)
  , ("the fence reads only, and the transition moves the row from its source state or raises",
      (case (fence r).body of { Refuses FenceRefused (Fenced _) => True; _ => False })
        && (case (transition r).body of { Refuses TransitionRefused (Moved _) => True; _ => False }))
  , ("every move leaves or reaches ready: migrating to migrating is no edge",
      all (\m => case moveStates m of { (Migrating, Migrating) => False; _ => True }) [Fence, Apply, Retry, Rollback])
  , ("a login's CONNECT is granted and revoked by name on the database the statement runs in, through a DO block that first refuses an installer without the grant option",
      isInfixOf "has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege" tables
        && isInfixOf "format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Shop__web'')" tables
        && isInfixOf "format(E''REVOKE CONNECT ON DATABASE %I FROM %I'', pg_catalog.current_database(), E''l__Shop__web'')" (printDrop {lockEv = Ev} (connectGrant r)))
  , ("the internals handshake() answers the recorded advice mode alone: a definer cannot read the session's settings",
      any (\l => isInfixOf "\thandshake\t" l && isInfixOf "TABLE (recorded text)" l) fns)
  , ("the handshake statement reads every fact as the calling session, in the order packages/run reads, from one list",
      let h = stmtText (handshakeStmt r) in
      isInfixOf "current_setting(E'plan_cache_mode')" h && isInfixOf "AS recorded" h && isInfixOf "AS stash" h
        && map name (stmtColumns (handshakeStmt r)) == map handshakeText (forget allHandshakeFacts)) ]
  where
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  , ("a committed Migrating reads as itself (only a retry or a rollback leaves it: Move's type)",
      case readInstallation "migrating" ["A", "C"] of
        Right row => case row.state of { Migrating => True; Ready => False }
        Left _ => False)
  , ("a state no statement writes is refused",
      (case readInstallation "half" ["A"] of { Left (UnknownState "half") => True; _ => False }) &&
      (case readInstallation "ready" [] of { Left AcceptsNothing => True; _ => False }))
  , ("diagnose names a contract no generation holds NotInstalled, never a judgment it cannot make",
      any (\l => isInfixOf ".diagnose(" l && isInfixOf "NotInstalled" l && not (isInfixOf "Incompatible" l)) fns)
  , ("the fence and the lease refuse with the fence's code, the transition with its own",
      length (filter (isInfixOf (raised "GZ001" "grizzle__fence")) fns) == 2 && length (filter (isInfixOf "GZ002") fns) == 1)
  , ("lease_binding writes its lease before its guard reads, so a lease contending with a migration is checked after its COMMIT",
      case (leaseBinding r).body of { Refuses FenceRefused (WriteFenced _ _) => True; _ => False }
        && any (\l => isInfixOf ".lease_binding(" l && isInfixOf "INSERT INTO" l && isInfixOf "ON CONFLICT" l) fns)
  , ("the fence reads only, and the transition moves the row from its source state or raises",
      (case (fence r).body of { Refuses FenceRefused (Fenced _) => True; _ => False })
        && (case (transition r).body of { Refuses TransitionRefused (Moved _) => True; _ => False }))
  , ("a login's CONNECT is granted and revoked by name on the database the statement runs in, through a DO block that first refuses an installer without the grant option",
      isInfixOf "has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege" tables
        && isInfixOf "format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Shop__web'')" tables
        && isInfixOf "format(E''REVOKE CONNECT ON DATABASE %I FROM %I'', pg_catalog.current_database(), E''l__Shop__web'')" (printDrop {ev = Ev} (connectGrant r)))
  , ("the internals handshake() answers the recorded advice mode alone: a definer cannot read the session's settings",
      any (\l => isInfixOf ".handshake()" l && isInfixOf "RETURNS TABLE (recorded text)" l) fns)
  , ("the handshake statement reads every fact as the calling session, in the order packages/run reads, from one list",
      let h = stmtText (handshakeStmt r) in
      isInfixOf "current_setting(E'plan_cache_mode')" h && isInfixOf "AS recorded" h && isInfixOf "AS stash" h
        && map name (stmtColumns (handshakeStmt r)) == map handshakeText (forget allHandshakeFacts))
  , ("the cache probe is one row, written by install in the installation row's own statement, its counter moved only by cache_probe_bump (VOLATILE SQL, one UPDATE answering the new count) and read by the login itself, which may SELECT that column alone",
      isInfixOf "cache_probe__id__check" tables && isInfixOf "\"__grizzle__Shop\".cache_probe" (stmt "install")
        && any (\l => isInfixOf ".cache_probe_bump()" l && isInfixOf "RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER" l
                      && isInfixOf "RETURNING g__0.n" l && isInfixOf "TO \"l__Shop__web\"" l) fns
        && isInfixOf "GRANT SELECT (n) ON TABLE \"__grizzle__Shop\".cache_probe TO \"l__Shop__web\"" tables
        && isInfixOf "FROM \"__grizzle__Shop\".cache_probe" (stmtText (cacheProbeReadStmt r)))
  , ("record_plan_verdict replaces the verdict a mode and statement hold (VOLATILE SQL, one upsert), callable by the logins",
      any (\l => isInfixOf ".record_plan_verdict(" l && isInfixOf "LANGUAGE sql VOLATILE" l
                   && isInfixOf "ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes" l
                   && isInfixOf "TO \"l__Shop__web\"" l) fns)
  , ("only grizzle migrate calls transition: no login holds EXECUTE on it",
      any (\l => isInfixOf ".transition(" l && not (isInfixOf "GRANT EXECUTE" l)) fns) ]
  where
    raised : String -> String -> String
    raised code constraint = "ERRCODE = E''" ++ code ++ "'', CONSTRAINT = E''" ++ constraint ++ "''"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
    lease : String -> String -> String -> LeaseRow
    lease d l m = MkLeaseRow (MkDeployment d) l (digestHex (memberOf m))

-- Everything `sql <root>` prints, one line each.
printed : RootName -> List String
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
printed q = ddl q ++ ["-- statements", lockLine q, "revokeConnect\t\t" ++ printDrop {lockEv = Ev} (connectGrant q), "handshake\t\t" ++ stmtText (handshakeStmt q)] ++ map fnLine (internalFunctions q) ++ map stmtLine (statements q) ++ contractLines q ++ framedLines q
=======
printed q = ddl q ++ ["-- statements", lockLine q, "revokeConnect\t\t" ++ printDrop {ev = Ev} (connectGrant q), "handshake\t\t" ++ stmtText (handshakeStmt q), "callGate\t\t" ++ callGateText q, "retirementLock\t\t" ++ utilityText (historyRetirementLock q)] ++ ["cacheProbeRead\t\t" ++ stmtText (cacheProbeReadStmt q), "cacheProbeBump\t\t" ++ stmtText (cacheProbeBumpStmt q), "recordVerdict\t" ++ joinBy "," (map printType (stmtParams (recordVerdictStmt q))) ++ "\t" ++ stmtText (recordVerdictStmt q)] ++ map stmtLine (statements q) ++ contractLines q ++ framedLines q
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    lease : String -> String -> String -> LeaseRow
    lease d l m = MkLeaseRow (MkDeployment d) l (memberOf m)

-- Everything `sql <root>` prints, one line each.
printed : RootName -> List String
printed q = ddl q ++ ["-- statements", lockLine q, "revokeConnect\t\t" ++ printDrop {ev = Ev} (connectGrant q), "handshake\t\t" ++ stmtText (handshakeStmt q), "callGate\t\t" ++ printSql (callGateStmt q), "retirementLock\t\t" ++ utilityText (historyRetirementLock q)] ++ ["cacheProbeRead\t\t" ++ stmtText (cacheProbeReadStmt q), "cacheProbeBump\t\t" ++ stmtText (cacheProbeBumpStmt q), "recordVerdict\t" ++ joinBy "," (map printType (stmtParams (recordVerdictStmt q))) ++ "\t" ++ stmtText (recordVerdictStmt q)] ++ map stmtLine (statements q) ++ contractLines q ++ framedLines q
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

goldenPath : String
goldenPath = "golden/admin.Shop.sql"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- bug B16 (control webLogin): a login role was created with no CONNECTION LIMIT, its sessions unbounded (N-REVIEWSQL's census
-- ruling 3): a login's role object holds its limit, a NOLOGIN role's nothing.
failing "Mismatch between: () and ConnLimit"
  unboundedLogin : RootName -> RoleObj
  unboundedLogin r = MkRoleObj (roleIdent (roleRef (webLogin r))) LoginRole ()

-- Every move leaves or reaches ready: a fence leaves ready for migrating.
fenceFromReady : Move Ready Migrating
fenceFromReady = Fence

-- bug B18 (control fenceFromReady): migrating to migrating, a second fence of a fenced installation (N-MIGRATE's negative control; moveStates and decide held the edges as values)
failing "Mismatch between: Ready and Migrating"
  fenceFromMigrating : Move Migrating Migrating
  fenceFromMigrating = Fence

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
covering
main : IO ()
main = case userName "Shop" of
  IsUserName r => do
    args <- getArgs
    case drop 1 args of
      ["sql", root] => case userName root of
        IsUserName q => traverse_ putStrLn (printed q)
        _ => exitFailure
      [] => do
        Right golden <- readFile goldenPath
          | Left _ => do putStrLn ("FAILED: " ++ goldenPath ++ " is unreadable (run from compiler/ddl/test)"); exitFailure
        let fresh = unlines (printed r)
        let all = checks r ++ [("golden/admin.Shop.sql is exactly what `sql Shop` prints (regenerate: build/exec/grizzle-ddl-admin sql Shop > golden/admin.Shop.sql)", golden == fresh)]
        case filter (not . snd) all of
          [] => putStrLn ("grizzle-ddl-admin: every check holds (" ++ show (length all) ++ ")")
          fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
      _ => exitFailure
  _ => exitFailure
