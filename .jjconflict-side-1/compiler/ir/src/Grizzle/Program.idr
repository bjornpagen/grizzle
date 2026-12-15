module Grizzle.Program

import Data.List
import Data.List1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.Fin
import Data.Vect
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.Fin
import Data.Vect
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.Fin
import Data.Vect
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.Fin
import Data.Vect
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Desc.Ast
import Grizzle.PgAxiom
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Desc.Ast
import Grizzle.PgAxiom
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Desc.Ast
import Grizzle.PgAxiom
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Desc.Ast
import Grizzle.PgAxiom
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

%default total

-- What a generated module's exports hold, as data (packages/run/src/program.ts is its TypeScript form): the programs and the login. Emit.Contract prints it; Emit.Codecs prints the
-- encoders and decoders from the layouts beside it. Every call is one pipelined transaction (BEGIN [READ ONLY], the
-- login's prologue, the program's statement, COMMIT); a load adds its COPY on a client out of pipeline mode.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.CallGate
import Grizzle.Json

%default total

-- What a generated module's exports hold, as data (packages/run/src/program.ts is its TypeScript form): its statements,
-- staging tables and login. A program is Emit.Codecs' ProgramSpec (the one lowering's); Emit.LoginData prints each login's data
-- files from it, Emit.Codecs the encoders and decoders from the layouts beside it. Every call is one pipelined
-- transaction (BEGIN [READ ONLY], the login's prologue, the program's statement, COMMIT); a load adds its COPY on a client
-- out of pipeline mode.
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

------------------------------------------------------------------------------------------------------------------------
-- Statements

||| A result column: the name PostgreSQL reports for it and its type.
public export
record Column where
  constructor MkColumn
  name : String
  type : SqlType

||| A named prepared statement, sent by the extended protocol under its name. Opaque: made only by `mkStmt`, so its
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| text is Sql.Print's and its name is the content address of what it holds.
export
data Stmt : Type where
  MkStmt : (content : ContentName) -> (text : String) -> Advice -> (params : List SqlType) -> (columns : List Column)
        -> Stmt

||| The statement's protocol name: `s_` and its content name.
export
stmtName : Stmt -> SqlIdent
stmtName (MkStmt c _ _ _ _) = spell (Content Statement c)

export
stmtText : Stmt -> String
stmtText (MkStmt _ t _ _ _) = t

export
stmtAdvice : Stmt -> Advice
stmtAdvice (MkStmt _ _ a _ _) = a

||| Each `$n`'s type, in order: the type the server infers for it (the text casts a parameter wherever its type is
||| not the context's).
export
stmtParams : Stmt -> List SqlType
stmtParams (MkStmt _ _ _ ps _) = ps

export
stmtColumns : Stmt -> List Column
stmtColumns (MkStmt _ _ _ _ cs) = cs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| text is Sql.Print's and its name is the content address of what it holds. Its body binds exactly its parameters,
||| one type each, so its text casts every `$n` it states and states none past them.
export
data Stmt : (0 ev : Evidence) -> Type where
  MkStmt : (content : ContentName) -> (text : String) -> {arity : Nat} -> (params : Vect arity SqlType)
        -> (body : SqlBody arity) -> Advised ev body -> (columns : List Column) -> Stmt ev

||| The statement's protocol name: `s_` and its content name.
export
stmtName : Stmt ev -> SqlIdent
stmtName (MkStmt c _ _ _ _ _) = spell (Content Statement c)

export
stmtText : Stmt ev -> String
stmtText (MkStmt _ t _ _ _ _) = t

export
stmtAdvice : Stmt ev -> Advice
stmtAdvice (MkStmt _ _ _ _ a _) = adviceOf a

||| Each `$n`'s type, in order: the type the server infers for it (the text casts every parameter to it).
export
stmtParams : Stmt ev -> List SqlType
stmtParams (MkStmt _ _ ps _ _ _) = toList ps

export
stmtColumns : Stmt ev -> List Column
stmtColumns (MkStmt _ _ _ _ _ cs) = cs

||| `PREPARE name(types) AS text`: the statement prepared under another name, its parameters typed.
export
stmtPrepareText : SqlIdent -> Stmt ev -> String
stmtPrepareText n (MkStmt _ _ ps b _ _) = printSql (StmtPrepare n ps b)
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

||| A type as the contract writes it: a built-in by `format_type`'s name, an installation's type as `"schema"."name"`,
||| both parts quoted.
export
wireTypeText : SqlType -> String
wireTypeText (TyNamed (MkQualIdent s n)) = quoted (identText s) ++ "." ++ quoted (identText n)
  where
    quoted : String -> String
    quoted t = "\"" ++ pack (concatMap (\c => if c == '"' then ['"', '"'] else [c]) (unpack t)) ++ "\""
wireTypeText (TyArray t) = wireTypeText t ++ "[]"
wireTypeText t = printType t

-- A length-framed field, so the concatenation hashed is injective.
framed : String -> Bytes
framed s = let b = bytesFromUtf8 s in concatBytesList [bytesFromUtf8 (show (byteLen b)), bytesFromList [58], b]

stmtContent : String -> Advice -> List SqlType -> List Column -> Bytes
stmtContent text advice params columns =
  concatBytesList
    ([framed text, framed (printAdvice advice), framed (show (length params))]
      ++ map (framed . wireTypeText) params
      ++ [framed (show (length columns))]
      ++ concatMap (\c => [framed (name c), framed (wireTypeText (type c))]) columns)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The one way to make a Stmt: its text printed, its name `s_` and the base32 SHA-256 of its text, parameter types,
||| columns and advice (domain-separated), so one name never denotes two statements.
export
mkStmt : SelectStmt -> Advice -> List SqlType -> List Column -> Stmt
mkStmt q advice params columns =
  let text = printSelect q in
  MkStmt (contentNameOf (sha256Domain (digestDomain "grizzle.statement.v1" Refl) (stmtContent text advice params columns))) text advice params columns

-- The verifier's prepared name of a statement: `v_` and the statement's own content name.
verifyName : Stmt -> SqlIdent
verifyName (MkStmt c _ _ _ _) = spell (Content VerifyPrepared c)

------------------------------------------------------------------------------------------------------------------------
-- The five programs

||| A refusal's violating rows: raised in the error's DETAIL by a set-wise check (one key per line), or read after the
||| rollback, under the same principal, by a statement (a native constraint's).
public export
data Violating = InDetail | ReadAfter Stmt

||| A refusal a write or load can raise for a constraint its compile left checked: matched by SQLSTATE and constraint
||| name (pg's `code` and `constraint`); `constraintId` is the constraint's id in the schema.
public export
record RefusalEntry where
  constructor MkRefusalEntry
  sqlstate : String
  constraint : SqlIdent
  constraintId : String
  violating : Violating

||| One role's call of a write's (or a load's apply) function: each role's writer owns its own function, under that
||| role's policies.
public export
record RoleCall where
  constructor MkRoleCall
  role : UserName
  call : Stmt
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
preparedStmt : {n : Nat} -> (q : SqlBody n) -> Advised ev q -> Vect n SqlType -> List Column -> Stmt ev
preparedStmt q advised params columns =
  let text = printTypedBody params q in
  MkStmt (contentNameOf (sha256Domain (digestDomain "grizzle.statement.v1" Refl) (stmtContent text (adviceOf advised) (toList params) columns)))
    text params q advised columns

||| A prepared select: its text printed, its name `s_` and the base32 SHA-256 of its text, parameter types,
||| columns and advice (domain-separated), so one name never denotes two statements.
export
mkStmt : {n : Nat} -> (q : SelectStmt n) -> Advised ev (BodySelect q) -> Vect n SqlType -> List Column -> Stmt ev
mkStmt q advised params columns = preparedStmt (BodySelect q) advised params columns

-- The verifier's prepared name of a statement: `v_` and the statement's own content name.
verifyName : Stmt ev -> SqlIdent
verifyName (MkStmt c _ _ _ _ _) = spell (Content VerifyPrepared c)

------------------------------------------------------------------------------------------------------------------------
-- Staging tables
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

||| A staging table a load fills: `COPY "__grizzle_<root>".st_… (columns) FROM STDIN (FORMAT binary)`.
public export
record StagingTableCopy where
  constructor MkStagingTableCopy
  table : QualIdent
  columns : List1 (SqlIdent, SqlType)

export
copyText : StagingTableCopy -> String
copyText (MkStagingTableCopy t cs) = printSql (StmtCopyFromStdin t (map fst cs))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A page's statements, one per start, each asking for size + 1 rows. `Positioned` seeks a dense position column.
public export
data PageForm : Type where
  Keyset : (first : Stmt) -> (after : Stmt) -> PageForm
  Bidirectional : (first : Stmt) -> (after : Stmt) -> (last : Stmt) -> (before : Stmt) -> PageForm
  Positioned : (at : Stmt) -> PageForm

||| What every program states: its export's name, the roles that may run it, and the most bytes its input may hold.
public export
record ProgramMeta where
  constructor MkProgramMeta
  name : String
  roles : List1 UserName
  maxInputBytes : Bits64

||| A program, indexed by its declaration's path and (erased) the digest of the logical IR it was lowered from, so a
||| proof about one program cannot be passed with another, and by the capability its transport must offer. Every case
||| runs under READ COMMITTED: no other isolation can be stated anywhere.
public export
data Program : (path : DeclPath) -> (0 irDigest : Digest) -> Cap -> Type where
  ReadProgram : ProgramMeta -> Stmt -> Cardinality -> Program dp irDigest CapRead
  PageProgram : ProgramMeta -> PageForm -> Program dp irDigest CapPage
  WriteProgram : ProgramMeta -> (calls : List1 RoleCall) -> List RefusalEntry -> Program dp irDigest CapWrite
  LoadProgram : ProgramMeta -> List1 StagingTableCopy -> (calls : List1 RoleCall) -> List RefusalEntry -> Program dp irDigest CapLoad

export
programMeta : Program p d c -> ProgramMeta
programMeta (ReadProgram m _ _) = m
programMeta (PageProgram m _) = m
programMeta (WriteProgram m _ _) = m
programMeta (LoadProgram m _ _ _) = m

||| The errors a program's call can answer beyond the runtime's own: a read none; a write or load the ids of the
||| constraints it can be refused for (empty when every constraint is proved), and CommitUnknown.
public export
data CallErrorSet = ReadErrors | WriteErrors (List String)

-- The constraint ids, sorted and each once (two native constraints of one inclusion dependency share an id).
distinctIds : List RefusalEntry -> List String
distinctIds rs = dedup (sort (map constraintId rs))
  where
    dedup : List String -> List String
    dedup (a :: rest@(b :: _)) = if a == b then dedup rest else a :: dedup rest
    dedup xs = xs

export
callErrors : Program p d c -> CallErrorSet
callErrors (WriteProgram _ _ rs) = WriteErrors (distinctIds rs)
callErrors (LoadProgram _ _ _ rs) = WriteErrors (distinctIds rs)
callErrors _ = ReadErrors

readAfters : List RefusalEntry -> List Stmt
readAfters [] = []
readAfters (MkRefusalEntry _ _ _ (ReadAfter s) :: rest) = s :: readAfters rest
readAfters (_ :: rest) = readAfters rest

||| Every statement a program sends, for the verifier's cases and the manifest: each role's call, then each
||| ReadAfter refusal's statement, in order.
export
programStmts : Program p d c -> List Stmt
programStmts (ReadProgram _ s _) = [s]
programStmts (PageProgram _ (Keyset f a)) = [f, a]
programStmts (PageProgram _ (Bidirectional f a l b)) = [f, a, l, b]
programStmts (PageProgram _ (Positioned s)) = [s]
programStmts (WriteProgram _ cs rs) = map call (forget cs) ++ readAfters rs
programStmts (LoadProgram _ _ cs rs) = map call (forget cs) ++ readAfters rs

------------------------------------------------------------------------------------------------------------------------
-- The login

||| One statement the elected verifier plans: PREPARE under its `v_` name with its parameter types, then EXPLAIN
||| EXECUTE with typed literals (planning only), one text per plan-advice mode (PLAN_ADVICE is an EXPLAIN option only
||| with pg_plan_advice loaded); the runtime runs the server's mode's.
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
------------------------------------------------------------------------------------------------------------------------
-- The login

||| One statement the elected verifier plans: PREPARE under its `v__` name with its parameter types, then EXPLAIN
||| EXECUTE with typed literals (planning only), then DEALLOCATE in the same transaction, so no prepared statement of the
||| verifier's outlives it on the session (a transaction pooler lends that session to its next client), one text per
||| plan-advice mode (PLAN_ADVICE is an EXPLAIN option only
||| with pg_plan_advice loaded), the runtime running the server's mode's; and the plan it is decided against (the chosen
||| plan's nodes as EXPLAIN names them, the data `R.kit.verdictOf` reads). The one verifier case of the contract, the
||| login data file and the module.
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
public export
record VerifyCase where
  constructor MkVerifyCase
  statement : SqlIdent
  prepare : String
  explainOff : String
  explainOn : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  ||| The name it is prepared under, which its DEALLOCATE names.
  prepared : SqlIdent
  expected : Json
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| The name it is prepared under, which its DEALLOCATE names.
  prepared : SqlIdent
  expected : Json
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| The name it is prepared under, which its DEALLOCATE names.
  prepared : SqlIdent
  expected : Json
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| The name it is prepared under, which its DEALLOCATE names.
  prepared : SqlIdent
  expected : Json
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The answer of `verifyCase`: the case, or the statement's parameter count and the number of literals given.
public export
data VerifyCaseCheck : Type where
  CaseOk : VerifyCase -> VerifyCaseCheck
  ArgumentsDiffer : (expected : Nat) -> (given : Nat) -> VerifyCaseCheck

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The verifier's case for a statement, given one literal per parameter (of the parameter's type, accepted by its
||| input function; the plan is generic, so the values are never used).
export
verifyCase : Stmt -> List SqlLit -> VerifyCaseCheck
verifyCase s args =
  if length args /= length (stmtParams s) then ArgumentsDiffer (length (stmtParams s)) (length args)
  else
    let v = verifyName s in
    CaseOk (MkVerifyCase (stmtName s)
      ("PREPARE " ++ printIdent v ++ paramList (stmtParams s) ++ " AS " ++ stmtText s)
      (printSql (StmtExplainExecute ExplainPlain v args))
      (printSql (StmtExplainExecute ExplainWithAdvice v args)))
  where
    paramList : List SqlType -> String
    paramList [] = ""
    paramList ts = "(" ++ joinBy ", " (map printType ts) ++ ")"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A list of exactly k elements, as a Vect, or another length.
data ExactLength : Nat -> Type -> Type where
  Exactly : Vect k a -> ExactLength k a
  OtherLength : ExactLength k a

exactLength : (k : Nat) -> List a -> ExactLength k a
exactLength Z [] = Exactly []
exactLength (S k) (x :: xs) = case exactLength k xs of
  Exactly v => Exactly (x :: v)
  OtherLength => OtherLength
exactLength _ _ = OtherLength

||| The verifier's case for a statement, given one literal per parameter (of the parameter's type, accepted by its
||| input function; the plan is generic, so the values are never used) and the plan it is decided against.
export
verifyCase : Stmt ev -> List SqlLit -> Json -> VerifyCaseCheck
verifyCase s@(MkStmt _ _ {arity} ps b _ _) args expected = case exactLength arity args of
  OtherLength => ArgumentsDiffer arity (length args)
  Exactly ls =>
    let v = verifyName s in
    CaseOk (MkVerifyCase (stmtName s) (printSql (StmtPrepare v ps b))
      (printSql (StmtExplainExecute ExplainPlain v ls))
      (printSql (StmtExplainExecute ExplainWithAdvice v ls)) v expected)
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

||| A grizzle role a login may enter: its name and the PostgreSQL read role its calls run as (`r_<role>`).
public export
record RoleBinding where
  constructor MkRoleBinding
  role : UserName
  dbRole : SqlIdent

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A domain constraint an input can break, and the domain it belongs to.
public export
record DomainCheck where
  constructor MkDomainCheck
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A domain constraint an input can break, and the domain it belongs to: PostgreSQL names a domain CHECK's failure by
||| its schema, data type and constraint, and only the three together tell two domains' (or a table's) same-named CHECK
||| apart.
public export
record DomainCheck where
  constructor MkDomainCheck
  schema : SqlIdent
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
  constraint : SqlIdent
  domain : SqlIdent

||| A login: the PostgreSQL login role the runtime connects as and everything its sessions need. Its fixed statements
||| (the prologue, the fence's diagnosis, the handshake, the cache probe, the lease and the verdict record) are made
||| here, from the installation's root, by `mkLogin`.
public export
record Login where
  constructor MkLogin
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  name : SqlIdent
  fingerprint : String
  contractId : Digest
  connections : Bits32
  loadConnections : Bits32
  slaMillis : Bits32
  diagnose : Stmt
  domains : List DomainCheck
  prologue : Stmt
  handshake : Stmt
  cacheProbeRead : Stmt
  cacheProbeBump : Stmt
  lease : Stmt
  leaseTtlMillis : Bits32
  verifierLockKey : Int64
  recordVerdict : Stmt
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| Its declared name, the name its data file and module export go by.
  declared : UserName
  ||| Its PostgreSQL login role.
  name : SqlIdent
  fingerprint : String
  contractId : Digest
  connections : ConnLimit
  loadConnections : Bits32
  slaMillis : PositiveInt
  diagnose : Stmt NoBodies
  domains : List DomainCheck
  ||| The call gate every call locks right after BEGIN, before its prologue: `LOCK <internals>.call_gate IN ACCESS SHARE
  ||| MODE` (a view of no rows over the accepted contracts, owned as they are, so the lock reaches them). LOCK sets no snapshot (PostgreSQL 19 pquery.c PlannedStmtRequiresSnapshot), so the prologue's fence reads
  ||| the accepted contracts in a snapshot taken after the lock is held, in every transaction form: READ COMMITTED takes
  ||| a statement snapshot after it, REPEATABLE READ READ ONLY its transaction snapshot at the prologue, after it. A
  ||| retirement holds ACCESS EXCLUSIVE on the accepted contracts until it commits, so a call either sees the retirement
  ||| or blocks it (and a retirement's NOWAIT refuses while a call holds the gate).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  callGate : String
=======
  callGate : SqlStmt 0
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  callGate : SqlStmt 0
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  callGate : SqlStmt 0
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  prologue : Stmt NoBodies
  handshake : Stmt NoBodies
  cacheProbeRead : Stmt NoBodies
  cacheProbeBump : Stmt NoBodies
  lease : Stmt NoBodies
  verifierLockKey : Int64
  recordVerdict : Stmt NoBodies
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
  cases : List VerifyCase
  roles : List RoleBinding

text : SqlType
text = TyBuiltin TText

-- The column PostgreSQL names after a fixed function or column a statement selects bare.
fixedColumn : FixedObj -> String
fixedColumn f = identText (spell (Fixed f))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
param : Nat -> SqlExpr NotNull
param = EParam

setConfig : (s : Setting) -> (0 ok : Assignable s) -> SqlExpr NotNull -> SelectItem
setConfig s ok v = SelectExpr (ESetConfig s ok v) DerivedLabel

selectOnly : List1 SelectItem -> SelectStmt
selectOnly is = MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll is [] NoWhere [] NoHaving)) [] NoLimit NoOffset NoRowLock

internalFn : RootName -> FixedObj -> FnRef
internalFn root f = Installed (spellIn (InternalsSchema root) (Fixed f))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
param : {0 ar : Nat} -> Fin ar -> SqlExpr ar NotNull
param = EParam

setConfig : {0 ar : Nat} -> (s : Setting) -> (0 ok : Assignable s) -> SqlExpr ar NotNull -> SelectItem ar
setConfig s ok v = SelectExpr (ESetConfig s ok v) DerivedLabel

-- A login's fixed statement: a SELECT of the login's own protocol over the installation's internals alone (proved by
-- its form), no program's, so under no planner's evidence (NoBodies) and advised by none.
fixedStmt : {n : Nat} -> RootName -> (q : SelectStmt n) -> {auto 0 only : relationsNamed (BodySelect q) = []} -> Vect n SqlType
         -> List Column -> Stmt NoBodies
fixedStmt _ q params columns = mkStmt q (Internal only) params columns


||| A SELECT of items alone, from no relation.
export
selectOnly : {0 ar : Nat} -> List1 (SelectItem ar) -> SelectStmt ar
selectOnly is = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll is [] NoWhere [] NoHaving)) [] NoLimit NoOffset

||| A call of an internals function of OUT parameters on `$1 .. $n`, as a prepared statement answering its one row's
||| columns: `SELECT * FROM <internals>.f($1, …) AS __c` (a FROM function runs once; `(f(…)).*` would run it per column),
||| advised by none, its body naming the internals alone.
export
internalCallStmt : {n : Nat} -> RootName -> Obj -> Vect n SqlType -> List Column -> Stmt ev
internalCallStmt root fn types columns =
  mkStmt (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: [])
            [FromInstalled (Internals root fn) (paramExprs (finsBelow n)) (spell (Fixed LocalC)) (FnCols [])] NoWhere [] NoHaving))
            [] NoLimit NoOffset)
    (Internal (rewrite paramsWalkNone {p = n} (finsBelow n) in Refl)) types columns
  where
    finsBelow : (k : Nat) -> List (Fin k)
    finsBelow Z = []
    finsBelow (S k) = FZ :: map FS (finsBelow k)

internalFn : RootName -> FixedObj -> FnRef
internalFn root f = Installed (Internals root (Fixed f))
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

||| The prologue: the one SELECT after BEGIN of every call, run as the login: `$1` the role (SET ROLE into its read
||| role), `$2` the remaining deadline in whole milliseconds (statement and lock timeouts: no transaction_timeout,
||| because PostgreSQL 19 arms the statement timer only below the transaction's, and the transaction's expiry is a FATAL
||| that kills the pooled connection where the statement's is a 57014 cancel), `$3` the
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| claims' JSON, `$4` the statement's advice, `$5` the contract id, which the fence (last) checks, raising GZ001.
||| A plain SELECT of set_config calls, never one SECURITY DEFINER function: PostgreSQL refuses SET ROLE inside one.
export
prologueStmt : RootName -> Stmt
prologueStmt root =
  mkStmt
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| claims' JSON, `$4` the statement's advice, `$5` the login's member (its contract id's 32 bytes), which the fence
||| (last) checks against the accepted installation contracts' members for the calling login, raising GZ001.
||| A plain SELECT of set_config calls, never one SECURITY DEFINER function: PostgreSQL refuses SET ROLE inside one.
export
prologueStmt : RootName -> Stmt NoBodies
prologueStmt root =
  fixedStmt root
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
    (selectOnly
      (setConfig SetRole AssignRole (param 0) :::
        [ setConfig StatementTimeout AssignStatementTimeout (param 1)
        , setConfig LockTimeout AssignLockTimeout (param 1)
        , setConfig ClaimsRead AssignClaimsRead (param 2), setConfig PlanAdvice AssignPlanAdvice (param 3)
        , SelectExpr (EFnCall (internalFn root FenceFn) [param 4]) DerivedLabel ]))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    noAdvice [text, text, text, text, text]
    [ MkColumn "set_config" text, MkColumn "set_config" text, MkColumn "set_config" text, MkColumn "set_config" text
    , MkColumn "set_config" text, MkColumn (fixedColumn FenceFn) (TyBuiltin TBool) ]

||| `diagnose($1 contract)`: one text column, Behind | Migrating | Migrated | Incompatible.
export
diagnoseStmt : RootName -> Stmt
diagnoseStmt root =
  mkStmt (selectOnly (SelectExpr (EFnCall (internalFn root DiagnoseFn) [param 0]) DerivedLabel ::: []))
    noAdvice [text] [MkColumn (fixedColumn DiagnoseFn) text]

||| The handshake's one row of the server's facts: mode, recorded mode, server_version_num, plan_cache_mode, jit, geqo,
||| geqo_threshold, join_collapse_limit, from_collapse_limit and the stash name, which the runtime checks before any call.
export
handshakeStmt : RootName -> Stmt
handshakeStmt root =
  mkStmt
    (MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: [])
      [FromFn False (InstalledRows (spellIn (InternalsSchema root) (Fixed HandshakeFn))) [] (spell (Alias 0)) []] NoWhere [] NoHaving))
      [] NoLimit NoOffset NoRowLock)
    noAdvice []
    [ MkColumn "mode" text, MkColumn "recorded" text, MkColumn "server_version_num" (TyBuiltin TInt4)
    , MkColumn "plan_cache_mode" text, MkColumn "jit" (TyBuiltin TBool), MkColumn "geqo" (TyBuiltin TBool)
    , MkColumn "geqo_threshold" (TyBuiltin TInt4), MkColumn "join_collapse_limit" (TyBuiltin TInt4)
    , MkColumn "from_collapse_limit" (TyBuiltin TInt4), MkColumn "stash" text ]

||| The cache probe's read: one cacheable row of a counter.
export
cacheProbeReadStmt : RootName -> Stmt
cacheProbeReadStmt root =
  let g = spell (Alias 0) in
  mkStmt
    (MkSelectStmt False [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol g (spell (Fixed CacheProbeCount))) DerivedLabel ::: [])
      [FromTable (spellIn (InternalsSchema root) (Fixed CacheProbeTable)) g] NoWhere [] NoHaving)) [] NoLimit NoOffset NoRowLock)
    noAdvice [] [MkColumn (fixedColumn CacheProbeCount) (TyBuiltin TInt8)]

export
cacheProbeBumpStmt : RootName -> Stmt
cacheProbeBumpStmt root =
  mkStmt (selectOnly (SelectExpr (EFnCall (internalFn root CacheProbeBumpFn) []) DerivedLabel ::: []))
    noAdvice [] [MkColumn (fixedColumn CacheProbeBumpFn) (TyBuiltin TInt8)]

||| `lease_binding($1 deployment id, $2 fingerprint)`.
export
leaseStmt : RootName -> Stmt
leaseStmt root =
  mkStmt (selectOnly (SelectExpr (EFnCall (internalFn root LeaseBindingFn) [param 0, param 1]) DerivedLabel ::: []))
    noAdvice [text, text] [MkColumn (fixedColumn LeaseBindingFn) (TyBuiltin TBool)]

||| `record_plan_verdict($1 mode, $2 statement name, $3 verdict tag, $4 notes)`.
export
recordVerdictStmt : RootName -> Stmt
recordVerdictStmt root =
  mkStmt
    (selectOnly (SelectExpr (EFnCall (internalFn root RecordPlanVerdictFn)
      [param 0, param 1, param 2, ECast (param 3) (TyArray text)]) DerivedLabel ::: []))
    noAdvice [text, text, text, TyArray text] [MkColumn (fixedColumn RecordPlanVerdictFn) (TyBuiltin TBool)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    [text, text, text, text, TyBuiltin TBytea]
    [ MkColumn "set_config" text, MkColumn "set_config" text, MkColumn "set_config" text, MkColumn "set_config" text
    , MkColumn "set_config" text, MkColumn (fixedColumn FenceFn) (TyBuiltin TBool) ]

||| `diagnose($1 member)`: one text column, Behind | Migrating | Migrated | NotInstalled.
export
diagnoseStmt : RootName -> Stmt NoBodies
diagnoseStmt root =
  fixedStmt root (selectOnly (SelectExpr (EFnCall (internalFn root DiagnoseFn) [param 0]) DerivedLabel ::: []))
    [TyBuiltin TBytea] [MkColumn (fixedColumn DiagnoseFn) text]

||| The plan-advice mode an installation holds, as the handshake answers it.
public export
data AdviceText = AdviceOffText | AdviceOnText

public export
adviceLit : {0 ar : Nat} -> AdviceText -> SqlExpr ar NotNull
adviceLit AdviceOffText = ELit (LitText (pgText "Off"))
adviceLit AdviceOnText = ELit (LitText (pgText "On"))

||| The plan-advice mode the server gives the session reading it: On where pg_plan_advice is loaded (its
||| feedback_warnings setting defined, as only the module defines it), Off otherwise. The handshake and `grizzle migrate`'s
||| installer check read it alike.
public export
serverAdviceMode : {0 ar : Nat} -> SqlExpr ar NotNull
serverAdviceMode =
  ECase ((EBinOp OpEq (ECoalesce (ECurrentSettingMissingOk FeedbackWarnings) (ELit (LitText (pgText "")))) (ELit (LitText (pgText ""))), adviceLit AdviceOffText) ::: [])
        (adviceLit AdviceOnText)

-- Each handshake fact read where the handshake statement runs, as the calling session: a SECURITY DEFINER function
-- runs under its own pinned settings (its plan_cache_mode among them), so a session's settings are never read inside
-- one. Only the installation's recorded advice mode needs the internals function (the definer reads its row).
fact : {0 ar : Nat} -> HandshakeFact -> (SqlExpr ar NotNull, SqlType)
fact HandshakeMode = (serverAdviceMode, text)
fact HandshakeRecorded = (ECol (spell (Alias 0)) (spell (HandshakeColumn HandshakeRecorded)), text)
fact HandshakeServerVersionNum = (ECast (ECurrentSetting ServerVersionNum) (TyBuiltin TInt4), TyBuiltin TInt4)
fact HandshakePlanCacheMode = (ECurrentSetting PlanCacheMode, text)
fact HandshakeJit = (ECast (ECurrentSetting Jit) (TyBuiltin TBool), TyBuiltin TBool)
fact HandshakeGeqo = (ECast (ECurrentSetting Geqo) (TyBuiltin TBool), TyBuiltin TBool)
fact HandshakeGeqoThreshold = (ECast (ECurrentSetting GeqoThreshold) (TyBuiltin TInt4), TyBuiltin TInt4)
fact HandshakeJoinCollapseLimit = (ECast (ECurrentSetting JoinCollapseLimit) (TyBuiltin TInt4), TyBuiltin TInt4)
fact HandshakeFromCollapseLimit = (ECast (ECurrentSetting FromCollapseLimit) (TyBuiltin TInt4), TyBuiltin TInt4)
fact HandshakeStash = (ECoalesce (ECurrentSettingMissingOk StashName) (ELit (LitText (pgText ""))), text)
fact HandshakeMaxLocksPerTransaction = (ECast (ECurrentSetting MaxLocksPerTransaction) (TyBuiltin TInt4), TyBuiltin TInt4)

-- Each fact selected under its column's name, in order (a walk the statement's proof reduces through).
projected : List1 HandshakeFact -> List1 (SelectItem 0)
projected (f ::: fs) = project f ::: go fs
  where
    project : HandshakeFact -> SelectItem 0
    project g = SelectExpr (fst (fact g)) (Labelled (spell (HandshakeColumn g)))
    go : List HandshakeFact -> List (SelectItem 0)
    go [] = []
    go (g :: gs) = project g :: go gs

||| The handshake's one row, every column one of allHandshakeFacts in its order, from one list: the projection and the
||| wire columns cannot differ. The session's settings are read as the calling session; the recorded advice mode is the
||| internals `handshake()` function's one column.
export
handshakeStmt : RootName -> Stmt NoBodies
handshakeStmt root =
  let column = \f => MkColumn (handshakeText f) (snd (fact {ar = 0} f)) in
  fixedStmt root
    (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (projected allHandshakeFacts)
      [FromInstalled (Internals root (Fixed HandshakeFn)) [] (spell (Alias 0)) (FnCols [])] NoWhere [] NoHaving))
      [] NoLimit NoOffset)
    [] (map column (forget allHandshakeFacts))

||| The cache probe's read: one cacheable row of a counter.
export
cacheProbeReadStmt : RootName -> Stmt NoBodies
cacheProbeReadStmt root =
  let g = spell (Alias 0) in
  fixedStmt root
    (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ECol g (spell (Fixed CacheProbeCount))) DerivedLabel ::: [])
      [FromTable (Internals root (Fixed CacheProbeTable)) g] NoWhere [] NoHaving)) [] NoLimit NoOffset)
    [] [MkColumn (fixedColumn CacheProbeCount) (TyBuiltin TInt8)]

export
cacheProbeBumpStmt : RootName -> Stmt NoBodies
cacheProbeBumpStmt root =
  fixedStmt root (selectOnly (SelectExpr (EFnCall (internalFn root CacheProbeBumpFn) []) DerivedLabel ::: []))
    [] [MkColumn (fixedColumn CacheProbeBumpFn) (TyBuiltin TInt8)]

||| `lease_binding($1 deployment id, $2 member)`: the login's member, its contract id's 32 bytes.
export
leaseStmt : RootName -> Stmt NoBodies
leaseStmt root =
  fixedStmt root (selectOnly (SelectExpr (EFnCall (internalFn root LeaseBindingFn) [param 0, param 1]) DerivedLabel ::: []))
    [text, TyBuiltin TBytea] [MkColumn (fixedColumn LeaseBindingFn) (TyBuiltin TBool)]

||| `record_plan_verdict($1 mode, $2 statement name, $3 verdict tag, $4 notes)`.
export
recordVerdictStmt : RootName -> Stmt NoBodies
recordVerdictStmt root =
  fixedStmt root
    (selectOnly (SelectExpr (EFnCall (internalFn root RecordPlanVerdictFn)
      [param 0, param 1, param 2, param 3]) DerivedLabel ::: []))
    [text, text, text, TyArray text] [MkColumn (fixedColumn RecordPlanVerdictFn) (TyBuiltin TBool)]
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

||| What a login's declaration states; the rest of the Login is made from the installation's root.
public export
record LoginDecl where
  constructor MkLoginDecl
  name : UserName
  fingerprint : String
  contractId : Digest
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  connections : Bits32
  loadConnections : Bits32
  slaMillis : Bits32
  leaseTtlMillis : Bits32
=======
  connections : ConnLimit
  loadConnections : Bits32
  slaMillis : PositiveInt
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  connections : ConnLimit
  loadConnections : Bits32
  slaMillis : PositiveInt
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  connections : ConnLimit
  loadConnections : Bits32
  slaMillis : PositiveInt
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  connections : ConnLimit
  loadConnections : Bits32
  slaMillis : PositiveInt
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  verifierLockKey : Int64
  domains : List DomainCheck
  cases : List VerifyCase
  roles : List UserName

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
export
mkLogin : RootName -> LoginDecl -> Login
mkLogin root d =
  MkLogin (spell (LoginRole root (name d))) (fingerprint d) (contractId d) (connections d) (loadConnections d) (slaMillis d)
    (diagnoseStmt root) (domains d) (prologueStmt root) (handshakeStmt root) (cacheProbeReadStmt root)
    (cacheProbeBumpStmt root) (leaseStmt root) (leaseTtlMillis d) (verifierLockKey d) (recordVerdictStmt root)
    (cases d) (map (\r => MkRoleBinding r (spell (ReadRole root r))) (roles d))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A declared role's binding: the role and its read role.
roleBindingOf : RootName -> UserName -> RoleBinding
roleBindingOf root r = MkRoleBinding r (spell (ReadRole root r))

export
mkLogin : RootName -> LoginDecl -> Login
mkLogin root d =
  MkLogin (name d) (spell (LoginRole root (name d))) (fingerprint d) (contractId d) (connections d) (loadConnections d)
    (slaMillis d)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    (diagnoseStmt root) (domains d) (callGateText root) (prologueStmt root) (handshakeStmt root) (cacheProbeReadStmt root)
=======
    (diagnoseStmt root) (domains d) (callGateStmt root) (prologueStmt root) (handshakeStmt root) (cacheProbeReadStmt root)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    (diagnoseStmt root) (domains d) (callGateStmt root) (prologueStmt root) (handshakeStmt root) (cacheProbeReadStmt root)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    (diagnoseStmt root) (domains d) (callGateStmt root) (prologueStmt root) (handshakeStmt root) (cacheProbeReadStmt root)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (cacheProbeBumpStmt root) (leaseStmt root) (verifierLockKey d) (recordVerdictStmt root)
    (cases d) (map (roleBindingOf root) (roles d))

||| Per-role data of a login's declaration carried to the login mkLogin makes of it: one role a declared role, in order.
export
alongRoles : (root : RootName) -> (d : LoginDecl) -> Vect (length d.roles) c -> Vect (length (mkLogin root d).roles) c
alongRoles root d v = rewrite lengthMap {f = roleBindingOf root} d.roles in v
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
