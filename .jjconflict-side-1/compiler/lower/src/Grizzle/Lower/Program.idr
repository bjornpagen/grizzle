||| The lowering of an installation's planned programs to the generated module's programs (Emit.Codecs' ProgramSpec)
||| and of its schema to its DDL: what Emit.Js and Emit.Dts print and what `grizzle migrate` installs, from the
||| pipeline's verified values alone (the checked schema, the logical set, the planner's PlannedCatalogue).
|||
||| The planner (Plan.Catalogue) optimizes, orders and plans every proved read against the installation's one index
||| plan; this module gives it the lowering's spellings (`spellingOf`: the catalogue's names, each read's parameters as
||| `$n` in declaration order, each relation parameter as one `$n` array of the installation's composite type of its
||| heading, `t_<content>` in the internals schema, and Ddl's index names) and turns each PlannedRead into one
||| content-addressed statement (Program.mkStmt) and its ProgramSpec: its input and output wires, its roles (the
||| principals its proofs serve). The DDL is the schema's objects over the planner's index plan, and the composite
||| types the reads take.
|||
||| What this slice does not lower yet is refused NotImplemented at the program's node, never guessed: a write, a
||| watch, a claim read by a read, a result column that is no attribute of an atom, a refinement-typed wire.
module Grizzle.Lower.Program

import Data.List
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.List1
import Data.Fin
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Schema.Env
import Data.List1
import Data.Fin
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
import Decidable.Equality
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256
import Grizzle.Base.Collections
import Grizzle.Types
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Desc.Ast
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.LockTable
import Grizzle.TypeSpelling
import Grizzle.Schema.Names
import Grizzle.Scalar.Send
import Grizzle.Logical.Typing
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Schema.Env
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
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Scalar.Sql
import Grizzle.Check.Schema
import Grizzle.Check.Catalogue
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Check.Program
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Logical.Build
import Grizzle.Logical.Write
import Grizzle.Analysis.Index
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Check.Published
import Grizzle.Check.Program
import Grizzle.Logical.Claim
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Logical.Expr
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Logical.Write
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import Grizzle.Logical.Arm
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Logical.Arm
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Logical.Arm
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Logical.SetWiseCheck
import Grizzle.Analysis.Index
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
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
import Grizzle.Access.Views
import Grizzle.Access.Program
import Grizzle.Access.Endpoint
import Grizzle.Plan.Catalogue
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Plan.Statement
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Lower.Locks
import Grizzle.Lower.Login
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Plan.Rel
import Grizzle.Plan.Project
import Grizzle.Plan.Statement
import Grizzle.Plan.Dml
import Grizzle.Desc.Interface
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Analysis.SummaryGraph
import Grizzle.Lower.Locks
import Grizzle.Lower.Founding
import Grizzle.Lower.Login
import Grizzle.Lower.LoadLaws
import Grizzle.Lower.LoadStage
import Grizzle.Lower.LoadApply
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
import Grizzle.Check.Access
import Grizzle.Check.Installation
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Check.Access
import Grizzle.Check.Installation
import Grizzle.Check.Watch
import Grizzle.Watch.Tables
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Program
import Grizzle.Ddl.Object
import Grizzle.Ddl.Function
import Grizzle.Ddl.Objects
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Ddl.Claims
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.Computed
import Grizzle.Ddl.TupleCheck
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Ddl.Published
import Grizzle.Ddl.Claims
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.Computed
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
import Grizzle.Ddl.Print
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Ddl.EnumCodes
import Grizzle.Ddl.Role
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Helpers
import Grizzle.Ddl.Functions
import Grizzle.Ddl.Access
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Migrate.AdminFunctions
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Ddl.Reader
import Grizzle.Ddl.Key
import Grizzle.Ddl.Graph
import Grizzle.Ddl.SqlTool
import Grizzle.Migrate.AdminFunctions
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
import Grizzle.Emit.TsAst
import Grizzle.Lower.Endpoints
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Sql.Rank
import Grizzle.Sql.RankName
import Grizzle.Ddl.Rank
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Sql.Reparam
import Grizzle.Emit.TsAst
import Grizzle.Lower.Endpoints
import Grizzle.Sql.Rank
import Grizzle.Sql.RankName
import Grizzle.Ddl.Rank
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Outcomes

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
notYet : JsonPath -> String -> Outcome a
notYet p what = Refused (neSingleton (MkRefusal (InDescription p) (NotImplemented what)))

ice : String -> Outcome a
ice m = Internal (MkIce ("Lower.Program: " ++ m))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
notYet : JsonPath -> Unimplemented -> Outcome a
notYet p what = Refused (neSingleton (MkRefusal (InDescription p) (NotImplemented what)))

ice : Fault -> Outcome a
ice f = Internal (MkIce InLowerProgram f)

-- A planned body as the statement it is.
stmtOfBody : SqlBody p -> SqlStmt p
stmtOfBody (BodySelect q) = StmtSelect q
stmtOfBody (BodyInsert i) = StmtInsert i
stmtOfBody (BodyUpdate u) = StmtUpdate u
stmtOfBody (BodyDelete x) = StmtDelete x

||| A statement the program sends, held within PostgreSQL's hard limits (Sql.Ast.checkWithinLimits): one past a limit
||| is refused at the program's declaration, named by the limit, so it never reaches PREPARE.
withinLimits : {p : Nat} -> JsonPath -> SqlStmt p -> Outcome ()
withinLimits at s = case checkWithinLimits s of
  LimitsOk _ => Done ()
  LimitsExceeded (TooManyParams n l p) => past (ResourceBound StatementParameters n l p)
  LimitsExceeded (TooManyFnArgs n l p) => past (ResourceBound FunctionArguments n l p)
  LimitsExceeded (TooManyColumns n l p) => past (ResourceBound ResultColumns n l p)
  where
    past : RefusalKind -> Outcome ()
    past k = Refused (neSingleton (MkRefusal (InDescription at) k))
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

traverseO : (a -> Outcome b) -> List a -> Outcome (List b)
traverseO _ [] = Done []
traverseO f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (traverseO f xs))

lookups : (a -> Lookup b) -> List a -> Lookup (List b)
lookups _ [] = Found []
lookups f (x :: xs) = case (f x, lookups f xs) of
  (Found y, Found ys) => Found (y :: ys)
  _ => Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A read of the logical set by its path.
readOfPath : DeclPath -> List (DeclPath, ReadIR) -> Lookup ReadIR
readOfPath p xs = mapLookup snd (findFirst (\x => fst x == p) xs)

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- ---------------------------------------------------------------------------------------------------------------
-- Names

-- The spelling of a name Grizzle.Name cannot spell: unreachable for a checked description, whose every declared name
-- is an author's name. Reached, PostgreSQL refuses the statement (no object is named `x_4294967295`), never another
-- object read instead.
unspellable : SqlIdent
unspellable = spell (Variable 4294967295)

author : String -> Lookup UserName
author s = case userName s of
  IsUserName u => Found u
  NotUserName _ _ => Missing

||| The installation's spelling of a named type (a refinement, enumeration, sum or set's element) in its layer.
sqlNamesOf : RootName -> Codebook -> SqlNames
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
sqlNamesOf r cb = MkSqlNames r named (enumCodeOf cb)
=======
sqlNamesOf r cb = MkSqlNames r named (enumCodeOf cb) InStatement
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
sqlNamesOf r cb = MkSqlNames r named (enumCodeOf cb)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    named : QualName -> QualIdent
    named q = case (author q.schema.schemaText, author q.name) of
      (Found l, Found n) => spellIn (UserSchema l) (UserRelation n)
      _ => MkQualIdent unspellable unspellable

-- ---------------------------------------------------------------------------------------------------------------
-- Wires: a declared type as the generated module carries it

||| PostgreSQL's largest varlena, the bound of a text or bytea that declares none (1 GB less one byte).
varlenaMax : Bits64
varlenaMax = 1073741823

||| What a wire reads of a declared type: its scalar type, its byte bound (a text's or a byte string's) and what a byte
||| string holds. A column's are the checked catalogue's (Check.Catalogue: columnType, columnBytes); a parameter's its
||| type node's, checked by the catalogue's typeIn.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
record WireType where
  constructor MkWireType
  ty : ScalarTy
=======
record WireType (0 r : Roster) where
  constructor MkWireType
  ty : ScalarTy r
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
record WireType (0 r : Roster) where
  constructor MkWireType
  ty : ScalarTy r
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
record WireType (0 r : Roster) where
  constructor MkWireType
  ty : ScalarTy r
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
record WireType (0 r : Roster) where
  constructor MkWireType
  ty : ScalarTy r
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  bytes : ByteBound
  content : ByteContent

boundOfBytes : ByteBound -> Bits64
boundOfBytes NoByteBound = varlenaMax
boundOfBytes (AtMostBytes n) = cast n

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
bytesOfDesc : ByteBoundDesc -> ByteBound
bytesOfDesc BytesUnbounded = NoByteBound
bytesOfDesc (BytesAtMost n) = AtMostBytes (integerToNat (cast n.value))

||| A type node's wire type: the catalogue's type of it (typeIn), its byte bound and content.
descType : CheckedSchema -> JsonPath -> TypeDesc -> Outcome WireType
descType cs p t = mapOutcome (\ty => MkWireType ty (bytesOf t) (contentOf t)) (typeIn cs p t)
  where
    bytesOf : TypeDesc -> ByteBound
    bytesOf (TypeText _ b) = bytesOfDesc b
    bytesOf (TypeBytea b _) = bytesOfDesc b
    bytesOf _ = NoByteBound
    contentOf : TypeDesc -> ByteContent
    contentOf (TypeBytea _ c) = c
    contentOf _ = ContentOpaque
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An attribute's wire type: its scalar type, and the bound and content its admission recorded (Check.Program).
attributeWire : (Attribute r, WireFacts) -> WireType r
attributeWire (a, w) = MkWireType a.attributeTy (wireBytes w) (wireContent w)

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

||| What a byte string's facts say its bytes are: valid UTF-8 or any bytes (every other type's, any).
contentOfFacts : TypeFacts -> ByteContent
contentOfFacts (ByteaFacts b) = b.content
contentOfFacts _ = ContentOpaque

||| A type's byte bound from its facts: a text's or a byte string's, none for any other type (an enumeration's handles
||| included, whose wire is its code).
bytesOfFacts : TypeFacts -> ByteBound
bytesOfFacts (TextFacts t) = t.bytes
bytesOfFacts (ByteaFacts b) = b.bytes
bytesOfFacts (SomeHandles _) = NoByteBound
bytesOfFacts NoFacts = NoByteBound

||| A column's wire type, from the checked catalogue: its scalar type, its byte bound and its bytes' content.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
columnWireType : Column s r -> WireType
columnWireType c = MkWireType (columnType c) (columnBytes c) (contentOfFacts (columnFacts c))

||| What a declared type's wire reads beyond the type: the codebook's enumerated types and the catalogue's refinement
||| types by name (each its layer and its base's wire type).
public export
record WireEnv where
  constructor MkWireEnv
  codebook : Codebook
  refinements : TotalMap String (String, WireType)

||| The catalogue's refinement types by name, each with its layer and its base's wire type.
export
wireEnvOf : Codebook -> CheckedSchema -> WireEnv
wireEnvOf cb cs = MkWireEnv cb (mapFromList (map one (declarations cs DeclRefinement)))
  where
    one : Decl cs DeclRefinement -> (String, (String, WireType))
    one d = let facts = refinementFacts d in
            ((declName d).name, ((declName d).schema.schemaText,
              MkWireType (refinementBaseTy d) (bytesOfFacts facts) (contentOfFacts facts)))

-- A wire type's wire other than a refinement type's (a refinement over a refinement is not built, as Ddl.Objects
-- refuses it).
plainWire : WireEnv -> JsonPath -> WireType -> Outcome Wire
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
columnWireType : (s : CheckedSchema) -> {0 r : Decl (envOf s) KRelation} -> Column s r -> WireType (rosterOf (envOf s))
columnWireType s c = MkWireType (columnType s c) (columnBytes s c) (contentOfFacts (columnFacts s c))

||| What a declared type's wire reads beyond the type, each by its declaration's slot (the slot is the declaration, so
||| no type is looked up by name): the codebook's enumerated types, each refinement type's base's wire type, each sum's
||| tags enumeration and arms (each arm's tag and fields' wire types), and the speller that names a type's declaration
||| where the generated module spells it.
public export
record WireEnv (0 r : Roster) where
  constructor MkWireEnv
  codebook : Codebook
  speller : RosterSpell r
  refinements : Slot r KRefinement -> WireType r
  sums : Slot r KSum -> (Slot r KEnum, NonEmpty (Name, List (Name, WireType r)))
  ||| The number of sums, the longest chain of sums one nests in another's arm (the checker refuses a sum holding
  ||| itself, GZ0243), which bounds a nested sum's wire.
  nesting : Nat

||| The catalogue's wire facts by declaration: each refinement type with its base's wire type, each sum with its arms'.
export
wireEnvOf : Codebook -> (cs : CheckedSchema) -> WireEnv (rosterOf (envOf cs))
wireEnvOf cb cs = MkWireEnv cb (spellerOf (rosterNames (envOf cs))) refinement sum (declarationCount (envOf cs) KSum)
  where
    typedWire : Typed (rosterOf (envOf cs)) -> WireType (rosterOf (envOf cs))
    typedWire t = MkWireType t.ty t.bytes (contentOfFacts t.facts)
    refinement : Slot (rosterOf (envOf cs)) KRefinement -> WireType (rosterOf (envOf cs))
    refinement d = let facts = refinementFacts cs (MkDecl d) in
                   MkWireType (refinementBaseTy cs (MkDecl d)) (bytesOfFacts facts) (contentOfFacts facts)
    sum : Slot (rosterOf (envOf cs)) KSum -> (Slot (rosterOf (envOf cs)) KEnum, NonEmpty (Name, List (Name, WireType (rosterOf (envOf cs)))))
    sum d = ((sumTags cs (MkDecl d)).declSlot, neMap (\(h, fs) => (h, map (\(n, t) => (n, typedWire t)) fs)) (sumArmFields cs (MkDecl d)))

||| An enumeration's live handle as its wire states it: its code and its label, a member key.
handleKey : (Nat, String) -> (Nat, PropKey)
handleKey (c, h) = (c, propKey h)

-- A wire type's wire other than a refinement type's (a refinement over a refinement is not built, as Ddl.Objects
-- refuses it).
plainWire : WireEnv r -> JsonPath -> WireType r -> Outcome Wire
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
plainWire _ _ (MkWireType TyBool _ _) = Done (Scalar WBool)
plainWire _ _ (MkWireType TyInt2 _ _) = Done (Scalar WInt2)
plainWire _ _ (MkWireType TyInt4 _ _) = Done (Scalar WInt4)
plainWire _ _ (MkWireType TyInt8 _ _) = Done (Scalar WInt8)
plainWire _ _ (MkWireType TyNatural _ _) = Done (Scalar WNatural)
plainWire _ _ (MkWireType TyFloat4 _ _) = Done (Scalar WFloat4)
plainWire _ _ (MkWireType TyFloat8 _ _) = Done (Scalar WFloat8)
plainWire _ _ (MkWireType TyMoney _ _) = Done (Scalar WMoney)
plainWire _ _ (MkWireType TyDate _ _) = Done (Scalar WDate)
plainWire _ _ (MkWireType TyTimestamp _ _) = Done (Scalar WTimestamp)
plainWire _ _ (MkWireType TyUuid _ _) = Done (Scalar WUuid)
plainWire _ _ (MkWireType TySha256 _ _) = Done (Scalar WSha256)
plainWire _ _ (MkWireType TyInet _ _) = Done (Scalar WInet)
plainWire _ _ (MkWireType TyCidr _ _) = Done (Scalar WCidr)
plainWire _ _ (MkWireType (TyNumeric pr) _ _) = Done (Scalar (WNumeric pr))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
plainWire _ _ (MkWireType TyText b _) = Done (Text (MkTextFacts (boundOfBytes b) CheckNfc))
plainWire _ _ (MkWireType TyBytea b ContentOpaque) = Done (Bytea (boundOfBytes b) ContentOpaque)
plainWire _ p (MkWireType TyBytea b ContentUtf8) = case b of
  NoByteBound => notYet p "a UTF-8 bytea without a byte bound"
  AtMostBytes n => if n >= 1 && n <= 134217727 then Done (Bytea (cast n) ContentUtf8)
                   else notYet p "a UTF-8 bytea with a byte bound outside 1..134217727"
plainWire env _ (MkWireType (TyEnum q _) _ _) = case enumCodesOf env.codebook q of
  Found r => case liveHandles r of
    (h :: hs) => case (author q.schema.schemaText, author q.name) of
      (Found l, Found e) => Done (EnumCodes (wireTypeText (TyNamed (spellIn (UserSchema l) (UserRelation e)))) (h ::: hs))
      _ => ice ("the enumeration " ++ q.name ++ " reached the lowering under a name the checker refuses")
    [] => ice ("the enumerated type of " ++ q.name ++ " holds no live handle")
  Missing => ice ("the codebook holds no enumerated type for the enumeration " ++ q.name)
plainWire _ p (MkWireType (TyRefinement _) _ _) = notYet p "a refinement type over a refinement type"
plainWire _ p _ = notYet p "this type's wire"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
plainWire _ _ (MkWireType TyText b _) = Done (Text (MkTextFacts (boundOfBytes b) CheckNfc PlainText))
plainWire _ _ (MkWireType TyBytea b ContentOpaque) = Done (Bytea (boundOfBytes b) ContentOpaque)
plainWire _ p (MkWireType TyBytea b ContentUtf8) = case b of
  NoByteBound => notYet p Utf8ByteaUnbounded
  AtMostBytes n => if n >= 1 && n <= 134217727 then Done (Bytea (cast n) ContentUtf8)
                   else notYet p (Utf8ByteaBoundOutside 134217727)
plainWire env _ (MkWireType (TyEnum d) _ _) = let q = env.speller.slotName d in case enumCodesOf env.codebook q of
  Found r => case liveHandles r of
    (h :: hs) => case (author q.schema.schemaText, author q.name) of
      (Found l, Found e) => Done (EnumCodes (wireTypeText (TyNamed (spellIn (UserSchema l) (UserRelation e)))) (map handleKey (h ::: hs)))
      _ => ice (Unadmitted (AdmittedName (SubjectDecl (MkDeclPath DeclEnumeration q))))
    [] => ice (WasEmpty (EmptyOf MCodebookEntry) (SubjectDecl (MkDeclPath DeclEnumeration q)))
  Missing => ice (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration q))))
plainWire _ p (MkWireType (TyRefinement _) _ _) = notYet p NestedRefinement
-- a caller pattern travels as its source's text (NFC, of no byte bound): the write function admits it, a read's statement
-- compiles it under its mode
plainWire _ _ (MkWireType (TyPattern _) _ _) = Done (Text (MkTextFacts (boundOfBytes NoByteBound) CheckNfc PatternSource))
plainWire _ p _ = notYet p TypeWireUnlowered

||| A refinement type's wire: a domain over its base's wire (a refinement over a refinement is not built).
refinedWire : WireEnv r -> JsonPath -> Slot r KRefinement -> Outcome Wire
refinedWire env p d = mapOutcome (Domain (MkDomainRef (env.speller.slotName d) NoPattern)) (plainWire env p (env.refinements d))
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

||| A wire type's wire: its scalar, its text with its byte bound (NFC checked by the encoder), its bytes with theirs and
||| its content, an enumeration's enumerated type, a refinement type's domain over its base's wire; every other type is
||| refused here until its wire is lowered. A refinement over a refinement is not built (as Ddl.Objects refuses it).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
wireOf : WireEnv -> JsonPath -> WireType -> Outcome Wire
wireOf env p (MkWireType (TyRefinement q) _ _) = case lookupMap q.name env.refinements of
  Found (layer, base) => mapOutcome (Domain (MkDomainRef layer q.name NoPattern)) (plainWire env p base)
  Missing => ice ("a checked refinement type not declared: " ++ q.name)
wireOf env p t = plainWire env p t
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
wireOf : WireEnv r -> JsonPath -> WireType r -> Outcome Wire
wireOf env = wireAt env.nesting
  where
    -- The tags enumeration's live handles, each with its code.
    tagsOf : Slot r KEnum -> Outcome (List1 (Nat, PropKey))
    tagsOf d = let tq = env.speller.slotName d in case enumCodesOf env.codebook tq of
      Found r => case liveHandles r of
        (h :: hs) => Done (map handleKey (h ::: hs))
        [] => ice (WasEmpty (EmptyOf MCodebookEntry) (SubjectDecl (MkDeclPath DeclEnumeration tq)))
      Missing => ice (Missed (LookupMember MCodebookEntry (SubjectDecl (MkDeclPath DeclEnumeration tq))))

    -- A value's wire, `depth` the sums it may still nest through: a sum's arms' fields are wires of their own types,
    -- a sum nested in an arm included.
    wireAt : Nat -> JsonPath -> WireType r -> Outcome Wire
    wireAt _ p (MkWireType (TyRefinement d) _ _) = refinedWire env p d
    wireAt Z _ (MkWireType (TySum d) _ _) = ice (Missed (LookupDecl (MkDeclPath DeclSum (env.speller.slotName d))))
    wireAt (S k) p (MkWireType (TySum d) _ _) = case env.sums d of
      (tq, MkNonEmpty a as) => andThen (tagsOf tq) (\hs => andThen (arm a) (\a' => mapOutcome (\as' => Sum hs (a' ::: as')) (gatherAll arm as)))
      where
        arm : (Name, List (Name, WireType r)) -> Outcome (PropKey, List (PropKey, Wire))
        arm (h, fs) = mapOutcome (\ws => (propKey h.text, ws)) (gatherAll (\(n, t) => mapOutcome (\w => (propKey n.text, w)) (wireAt k p t)) fs)
    wireAt _ p t = plainWire env p t

||| A claim's wire, by its declared type: a scalar, a text (bounded by the verified token it is read from, so by no byte
||| bound of its own), bytes, or a refinement type over one. An enumeration-typed claim is refused until the prologue's
||| claims JSON writes a handle's code, which the claim's accessor casts to its domain.
export
claimWireOf : WireEnv r -> ClaimSpec r -> Outcome ScalarWire
claimWireOf env c = andThen (wireOf env [] (MkWireType (claimType c) NoByteBound ContentOpaque)) (\w => case readScalar w of
  IsScalar sw => Done sw
  NotScalar k => notYet [] (ClaimOfNonScalarType k (claimsText c) (userNameText (claimField c))))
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

-- ---------------------------------------------------------------------------------------------------------------
-- One read's result wires, from the attributes its projection names

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A read's declared result types, by result attribute name: each projected attribute's (a base relation's column,
||| from the catalogue, or a relation parameter's field, from its type node). The result's names and order are its
||| heading's (the IR's); only the byte bounds a wire carries are read here, until the IR's attributes carry them. A
||| union of rules (each arm a rule of the one head) answers one wire per attribute, so every arm's must be the first's
||| exactly: the heading's equality compares names and scalar types, not the byte bound or content a wire checks, and an
||| arm whose wire differs is refused at its projection.
outputTypes : CheckedSchema -> JsonPath -> QueryDesc -> Outcome (List (String, WireType))
outputTypes cs p q = case q.body of
  RelRules (MkNonEmpty r rs) => andThen (arm 0 r) (\first => agree first 1 rs)
  _ => notYet (p ++ [AtKey "body"]) "a result other than a rule head"
  where
    indices : List a -> List Nat
    indices xs = go 0 xs
      where
        go : Nat -> List a -> List Nat
        go _ [] = []
        go k (_ :: ys) = k :: go (S k) ys

    atomTypes : AtomDesc -> Outcome (List (String, WireType))
    atomTypes a = case a.source of
      SourceRelation n => case lookupDecl cs DeclRelation n.text of
        Found r => Done (map (\c => (columnName c, columnWireType c)) (neToList (columns r)))
        Missing => Done []
      SourceRelationParam n => case findFirst (\x => x.name == n) q.params of
        Found (MkParam _ (ParamRelation h)) =>
          traverseO (\(MkAttribute an t) => mapOutcome (\w => (an.text, w)) (descType cs p t)) (neToList h)
        _ => Done []
      _ => Done []

    column : RuleDesc -> JsonPath -> (Nat, ProjectedDesc) -> Outcome (String, WireType)
    column r at (j, pr) =
      let here = at ++ [AtIndex j, AtKey "head"] in
      case pr.head of
        HeadTerm (ExprAttribute i a) => case indexList i r.atoms of
          Found atom => andThen (atomTypes atom) (\ts => case lookup a.text ts of
            Just t => Done (pr.name.text, t)
            Nothing => notYet here "a result column of an atom this slice does not type")
          Missing => ice ("a projection names atom " ++ show i ++ ", which its rule lacks")
        _ => notYet here "a result column that is no attribute of an atom"

    projectionAt : Nat -> JsonPath
    projectionAt j = p ++ [AtKey "body", AtKey "arms", AtIndex j, AtKey "projection"]

    arm : Nat -> RuleDesc -> Outcome (List (String, WireType))
    arm j r = let ps = neToList r.projection in traverseO (column r (projectionAt j)) (zip (indices ps) ps)

    sameBytes : ByteBound -> ByteBound -> Bool
    sameBytes NoByteBound NoByteBound = True
    sameBytes (AtMostBytes m) (AtMostBytes n) = m == n
    sameBytes _ _ = False

    sameContent : ByteContent -> ByteContent -> Bool
    sameContent ContentOpaque ContentOpaque = True
    sameContent ContentUtf8 ContentUtf8 = True
    sameContent _ _ = False

    sameWire : WireType -> WireType -> Bool
    sameWire a b = a.ty == b.ty && sameBytes a.bytes b.bytes && sameContent a.content b.content

    sameAs : List (String, WireType) -> (String, WireType) -> Bool
    sameAs first (n, w) = case lookup n first of
      Just f => sameWire f w
      Nothing => False

    agree : List (String, WireType) -> Nat -> List RuleDesc -> Outcome (List (String, WireType))
    agree first _ [] = Done first
    agree first j (r :: more) = andThen (arm j r) (\ts =>
      if length ts == length first && all (sameAs first) ts
        then agree first (S j) more
        else notYet (projectionAt j) "an arm whose result wires differ from the first arm's")

||| A heading's wires, in the heading's order (the IR's), each attribute's from its declared wire type (by its name).
headingWires : WireEnv -> JsonPath -> List (String, WireType) -> Heading -> Outcome (List (String, Wire))
headingWires env at declared h = traverseO one h.attributes
  where
    one : Attribute -> Outcome (String, Wire)
    one a = case lookup a.attributeName declared of
      Just t => mapOutcome (\w => (a.attributeName, w)) (wireOf env at t)
      Nothing => ice ("the attribute " ++ a.attributeName ++ " of " ++ h.relation.name ++ " has no declared type")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A heading's wires, in the heading's order, each attribute's from the wire facts its admission recorded beside it (a
||| computed column's none: its type's alone, a text bounded by varlena only).
headingWires : WireEnv r -> JsonPath -> List (Attribute r, WireFacts) -> Outcome (List (PropKey, Wire))
headingWires env at aws = traverseO (\aw => mapOutcome (\w => (propKey (attrNameText (fst aw).attributeName), w)) (wireOf env at (attributeWire aw))) aws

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

-- ---------------------------------------------------------------------------------------------------------------
-- ---------------------------------------------------------------------------------------------------------------
-- A read's spelling: the planner binds each parameter itself

||| A program's statement half: its columns are its FROM items' (the planner's), each parameter the `$n` the planner
||| binds it to (Plan.Catalogue's params, which override this half's parameter spelling), each claim its side's accessor
||| in the internals schema (`cr__<claims>__<field>()` over grizzle_r.claims for a read, `cw__…()` over grizzle_w.claims
||| for a write), never a parameter its caller could send; a correlation row cannot occur in a flat read the checker
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| admitted, and is spelled so PostgreSQL refuses it (Lower never names another object instead).
-- Which claims a program's statements read: an update program's, the write side (its function copies the prologue's
-- claims into grizzle_w.claims); every other's, the read side the prologue sets.
sideOf : DeclKind -> ClaimSide
sideOf DeclUpdateProgram = WriterClaims
sideOf _ = ReaderClaims

statementSpelling : RootName -> ClaimSide -> StatementSpelling
statementSpelling root side =
  MkStatementSpelling
    (\_, _ => ECol unspellable unspellable)
    (\_, _ => ECol unspellable unspellable)
    (accessorCall root side)
    (EFnCall (Catalog FnNow) [])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| admitted, and is spelled so PostgreSQL refuses it (Lower never names another object instead). The planner names the
||| side: a read's statements read the read side the prologue sets, a write function's the write side (the function
||| copies the prologue's claims into grizzle_w.claims).
statementSpelling : {0 r : Roster} -> {0 ar : Nat} -> RootName -> ClaimSide -> StatementSpelling r ar
statementSpelling root side =
  MkStatementSpelling
    (\_, _ => Internal (MkIce InLowerProgram (PastItsEnd MRow WholeInstallation)))
    (\_, _ => Internal (MkIce InLowerProgram (Missed (LookupMember MParameter WholeInstallation))))
    (\c => Done (accessorCall root side c))
    (Done (EFnCall (Catalog FnNow) []))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

||| The lowering's spellings the planner reads (Plan.Catalogue.Spelling): the catalogue's names (Logical.Build's
||| baseRender), each read's statement half, each index's name (Ddl.Objects.indexName, the name CREATE INDEX gives)
||| and each declared constraint's (Ddl.ConstraintName.constraintIdent, the name a refusal carries).
export
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
spellingOf : CheckedSchema -> Codebook -> Outcome Spelling
spellingOf cs cb =
  let root = schemaRoot cs in
  case sumFree cs of
    SumFree free =>
      mapOutcome (\render => MkSpelling render (\p => statementSpelling root (sideOf p.declKind)) (indexName cs) constraintName computedCheckIdent)
        (baseRender cs (sqlNamesOf root cb) (NoSums free))
    HoldsSums => notYet [] "an installation declaring a sum type"
  where
    -- A declared constraint's name by its slot (Ddl.ConstraintName), a relation's primary key by its relation's.
    constraintName : DeclPath -> Outcome SqlIdent
    constraintName (MkDeclPath DeclRelation q) = case lookupDecl cs DeclRelation q.name of
      Found r => primaryKeyOf r
      Missing => ice ("a refusal names the relation " ++ q.name ++ ", which the catalogue lacks")
    constraintName (MkDeclPath _ q) = case lookupDecl cs DeclConstraint q.name of
      Found d => Grizzle.Ddl.ConstraintName.constraintIdent d
      Missing => ice ("a refusal names the constraint " ++ q.name ++ ", which the catalogue lacks")
=======
spellingOf : (cs : CheckedSchema) -> Codebook -> Outcome (Spelling (rosterOf (envOf cs)))
spellingOf cs cb =
  let root = schemaRoot (envOf cs) in
  mapOutcome (\render => MkSpelling render (statementSpelling root) (constraintRefIdent cs) computedCheckIdent)
    (baseRender cs (sqlNamesOf root cb))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The lowering's spellings the planner reads (Plan.Catalogue.Spelling): the catalogue's names (Logical.Build's
||| baseRender), each read's statement half, each index's name (Ddl.Objects.indexName, the name CREATE INDEX gives)
||| and each declared constraint's (Ddl.ConstraintName.constraintIdent, the name a refusal carries), and where each
||| watched table's changes append (Watch.Tables.watchedOf over the installation's watches, by the catalogue's tables).
export
spellingOf : (i : CheckedInstallation) -> Outcome (Spelling (rosterOf (envOf (schemaOf (installationLogical i)))))
spellingOf i = spellingIn (schemaOf (installationLogical i)) (installationCodebook i) (watchedOf i)
  where
    spellingIn : (cs : CheckedSchema) -> Codebook -> ((QualName -> QualIdent) -> Outcome Watched) -> Outcome (Spelling (rosterOf (envOf cs)))
    spellingIn cs cb watchedBy =
      let root = schemaRoot (envOf cs) in
      andThen (baseRender cs (sqlNamesOf root cb)) (\render =>
      mapOutcome (\watched => MkSpelling render (statementSpelling root) (constraintRefIdent cs) computedCheckIdent watched)
        (watchedBy render.catTable))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ---------------------------------------------------------------------------------------------------------------
-- A planned read's program

||| A read's input, in its IR parameters' order: each scalar parameter's member and wire, each relation parameter's
||| fields in its heading's order (the order the planner binds its arrays, one a field).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
inputOf : CheckedSchema -> WireEnv -> JsonPath -> List ParamDesc -> List ParamSpec -> Outcome (List InputMember)
inputOf cs env at params ps = traverseO one ps
  where
    declared : String -> Lookup ParamTypeDesc
    declared n = mapLookup (.type) (findFirst (\x => x.name.text == n) params)
    one : ParamSpec -> Outcome InputMember
    one (ScalarParam n _) = case declared n of
      Found (ParamScalar t) => mapOutcome (FieldInput n) (andThen (descType cs at t) (wireOf env at))
      _ => ice ("the read's parameter " ++ n ++ " is no scalar parameter of its query")
    one (RowsParam n h) = case declared n of
      Found (ParamRelation as) =>
        andThen (traverseO (\(MkAttribute an t) => mapOutcome (\w => (an.text, w)) (descType cs at t)) (neToList as)) (\ts =>
          mapOutcome (RowsInput n) (headingWires env at ts h))
      _ => ice ("the read's parameter " ++ n ++ " is no relation parameter of its query")

||| A statement parameter's SQL type: a scalar's, or a relation parameter's field as the array of the field's type.
stmtParamType : SqlNames -> StmtParam -> Outcome SqlType
stmtParamType ns (ScalarArg _ t) = Done (sqlTypeOf ns t)
stmtParamType ns (RowsField _ a) = Done (TyArray (sqlTypeOf ns a.attributeTy))
stmtParamType _ (SplitColumn _ _) = ice "a statement binds a split read's column, which no program lowers yet"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
inputOf : WireEnv r -> JsonPath -> List (ParamWire r) -> Outcome (List InputMember)
inputOf env at ps = traverseO one ps
  where
    one : ParamWire r -> Outcome InputMember
    one (ScalarWire n ty w) = mapOutcome (FieldInput (propKey n)) (wireOf env at (MkWireType ty (wireBytes w) (wireContent w)))
    one (RowsWire n aws) = mapOutcome (RowsInput (propKey n)) (headingWires env at aws)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| A statement parameter its caller sends: a scalar argument, one field of a relation parameter (one array), a page's
||| own or one column of a nested read child's parent rows (one array); never a split read's column, which a write function fills itself.
data Sent : StmtParam r -> Type where
  SentScalar : Sent (ScalarArg n t)
  SentField : Sent (RowsField n a)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A statement parameter its caller sends: a scalar argument, a relation parameter (one array of its heading's row type,
||| ROW-ABI), a page's own or one column of a nested read child's parent rows (one array); never a split read's column,
||| which a write function fills itself.
data Sent : StmtParam r -> Type where
  SentScalar : Sent (ScalarArg n t)
  SentRows : Sent (RowsArg n h)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  SentPage : Sent (PageArg pp)
  SentParent : Sent (ParentField a)

||| A sent statement parameter, with its proof.
SentParam : (0 r : Roster) -> Type
SentParam r = (p : StmtParam r ** Sent p)

||| A statement parameter a write function fills itself, a local of its column's array type: column `col` of split read
||| n, filled before the statement it feeds, or a column of the tuples its change of `relation` added, filled as that
||| change's statement returns them.
data Filled : (0 r : Roster) -> Type where
  BySplit : Nat -> Attribute r -> Filled r
  ByAdded : QualName -> Attribute r -> Filled r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
  ByColumn : MaintainedRows -> Attribute r -> Filled r
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ByColumn : MaintainedRows -> Attribute r -> Filled r
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

filledColumn : Filled r -> Attribute r
filledColumn (BySplit _ a) = a
filledColumn (ByAdded _ a) = a
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
filledColumn (ByColumn _ a) = a
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
filledColumn (ByColumn _ a) = a
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A statement parameter as a program binds it: sent by its caller, or filled by its function.
sentOrFilled : (p : StmtParam r) -> Either (Filled r) (Sent p)
sentOrFilled (ScalarArg _ _) = Right SentScalar
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
sentOrFilled (RowsField _ _) = Right SentField
=======
sentOrFilled (RowsArg _ _) = Right SentRows
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
sentOrFilled (RowsArg _ _) = Right SentRows
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
sentOrFilled (PageArg _) = Right SentPage
sentOrFilled (ParentField _) = Right SentParent
sentOrFilled (SplitColumn n a) = Left (BySplit n a)
sentOrFilled (AddedColumn q a) = Left (ByAdded q a)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
sentOrFilled (ColumnOf m a) = Left (ByColumn m a)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
sentOrFilled (ColumnOf m a) = Left (ByColumn m a)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A list beside each element's position.
indexedV : (xs : List a) -> Vect (length xs) (Fin (length xs), a)
indexedV [] = []
indexedV (x :: xs) = (FZ, x) :: map (\(i, y) => (FS i, y)) (indexedV xs)

||| The parameters a caller sends, each with its `$k` among the statement's parameters, in `$k` order.
sentOf : (ps : List (StmtParam r)) -> List (Fin (length ps), SentParam r)
sentOf ps = mapMaybe (\(k, p) => case sentOrFilled p of { Right c => Just (k, (p ** c)); Left _ => Nothing }) (toList (indexedV ps))

||| `$k`'s parameter name, `p_k`: a function parameter's, or a split read's local's.
paramIdent : Fin n -> SqlIdent
paramIdent k = spell (ParamName (cast (S (finToNat k))))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| A sent parameter's SQL type: a scalar's, a relation parameter's field as the array of the field's type, a page's
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| rows an int8, an anchor part its column's.
=======
||| rows an int8, an anchor part its column's, a position an int8.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
stmtParamType : RosterSpell r -> SqlNames -> SentParam r -> SqlType
stmtParamType n ns (ScalarArg _ t ** SentScalar) = sqlTypeOf n ns t
stmtParamType n ns (RowsField _ a ** SentField) = TyArray (sqlTypeOf n ns a.attributeTy)
stmtParamType n ns (PageArg PageRows ** SentPage) = sqlTypeOf n ns TyInt8
stmtParamType n ns (PageArg (AnchorPart _ t) ** SentPage) = sqlTypeOf n ns t
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
stmtParamType n ns (ParentField a ** SentParent) = TyArray (sqlTypeOf n ns a.attributeTy)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
stmtParamType n ns (PageArg PagePosition ** SentPage) = sqlTypeOf n ns TyInt8
stmtParamType n ns (ParentField a ** SentParent) = TyArray (sqlTypeOf n ns a.attributeTy)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| ROW-ABI: a relation input's row type, a composite in the internals schema whose columns are its heading's attributes
||| in order, each at the type a cell of it has (its column spelled as an unnest names it), named by the digest of
||| those columns and types, so inputs of one heading share one type. A heading of no attribute has none.
rowFields : RosterSpell r -> SqlNames -> Heading r -> List CompositeField
rowFields n ns h = map (\a => MkCompositeField (spell (attrColumn a.attributeName)) (sqlTypeOf n ns a.attributeTy)) h.attributes

-- the row type's name: the digest of its columns and their types, in heading order
rowTypeIdent : RosterSpell r -> SqlNames -> Heading r -> QualIdent
rowTypeIdent n ns h =
  spellIn (InternalsSchema ns.root) (Content CompositeType (contentOf CompositeType (bytesFromUtf8
    (joinBy "," (map (\x => identText x.name ++ " " ++ printType x.type) (rowFields n ns h))))))

export
rowTypeOf : RosterSpell r -> SqlNames -> Heading r -> Lookup CompositeObj
rowTypeOf n ns h = case rowFields n ns h of
  [] => Missing
  (f :: fs) => Found (MkCompositeObj (rowTypeIdent n ns h) (MkNonEmpty f fs))

||| A relation input's parameter type: the array of its row type (rowTypeOf), named alike for a heading of no
||| attribute, which the installation's row types (lowerParts' rowTypes) refuse as an internal error, so no such type is named
||| uncreated.
rowArrayType : RosterSpell r -> SqlNames -> Heading r -> SqlType
rowArrayType n ns h = TyArray (TyNamed (rowTypeIdent n ns h))

||| A sent parameter's SQL type: a scalar's, a relation parameter's the array of its row type (rowArrayType), a page's rows
||| an int8, an anchor part its column's, a position an int8.
stmtParamType : RosterSpell r -> SqlNames -> SentParam r -> SqlType
stmtParamType n ns (ScalarArg _ t ** SentScalar) = sqlTypeOf n ns t
stmtParamType n ns (RowsArg _ h ** SentRows) = rowArrayType n ns h
stmtParamType n ns (PageArg PageRows ** SentPage) = sqlTypeOf n ns TyInt8
stmtParamType n ns (PageArg (AnchorPart _ t) ** SentPage) = sqlTypeOf n ns t
stmtParamType n ns (PageArg PagePosition ** SentPage) = sqlTypeOf n ns TyInt8
stmtParamType n ns (ParentField a ** SentParent) = TyArray (sqlTypeOf n ns a.attributeTy)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| An input member by name, with its position.
memberAt : (ms : List InputMember) -> String -> Lookup (Fin (length ms))
memberAt [] _ = Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
memberAt (m :: ms) n = if memberName m == n then Found FZ else mapLookup FS (memberAt ms n)

||| A statement's parameters as they bind: a scalar argument, or one relation parameter's run of field arrays.
data Bound = BoundScalar String | BoundRun String (List1 String)

||| A statement's parameters grouped into runs: each relation parameter's consecutive field arrays one run.
runsOf : List StmtParam -> Outcome (List Bound)
runsOf [] = Done []
runsOf (ScalarArg n _ :: rest) = mapOutcome (BoundScalar n ::) (runsOf rest)
runsOf (RowsField n a :: rest) = mapOutcome join (runsOf rest)
  where
    join : List Bound -> List Bound
    join (BoundRun m (f ::: fs) :: more) =
      if m == n then BoundRun n (a.attributeName ::: f :: fs) :: more else BoundRun n (a.attributeName ::: []) :: BoundRun m (f ::: fs) :: more
    join gs = BoundRun n (a.attributeName ::: []) :: gs
runsOf (SplitColumn _ _ :: _) = ice "a read binds a split read's column"

||| A statement's parameters as the input members they read, each once, in the order they bind: a scalar argument its
||| field member, a relation parameter's run of field arrays its relation member (every field, in its heading's order;
||| anything else is an internal error, the planner having bound them so).
rootParamsOf : (ms : List InputMember) -> List StmtParam -> Outcome (List (RootParam (length ms) root))
rootParamsOf ms ps = andThen (runsOf ps) (traverseO one)
  where
    one : Bound -> Outcome (RootParam (length ms) root)
    one (BoundScalar n) = case memberAt ms n of
      Found i => case index' ms i of
        FieldInput _ _ => Done (FromInput i)
        RowsInput _ _ => ice ("the scalar argument " ++ n ++ " names a relation input")
      Missing => ice ("a statement binds " ++ n ++ ", which is no member of its input")
    one (BoundRun n names) = case memberAt ms n of
      Found i => case index' ms i of
        RowsInput _ fs =>
          if map fst fs == forget names then Done (FromInput i)
          else ice ("the relation input " ++ n ++ "'s arrays bind other than its heading, in its order")
        FieldInput _ _ => ice ("the field arrays of " ++ n ++ " name a scalar input")
      Missing => ice ("a statement binds " ++ n ++ ", which is no member of its input")

||| A planned read lowered: its parameters (the planner's `$n`, Plan.Catalogue's readParams), result type and
||| cardinality are the read the planner planned (its ReadIR, carried by the PlannedRead), never looked up again.
lowerRead : (cs : CheckedSchema) -> AdmittedPrograms cs -> WireEnv -> RootName -> PlannedRead v p -> Outcome ProgramSpec
lowerRead cs admitted env root pr =
  let path = (readRef pr).path
      r = readIR pr
      ns = sqlNamesOf root env.codebook in
  case (r.readTy, findFirst (\q => declAt (queryDecl q) == r.readAt) (admittedQueries admitted), readShape pr) of
      (OutNode h _, Found q, Flat) =>
        andThen (inputOf cs env r.readAt (QueryDesc.params q.desc) r.readParams) (\members =>
        andThen (andThen (outputTypes cs r.readAt q.desc) (\ts => headingWires env r.readAt ts h)) (\outs =>
        andThen (traverseO (stmtParamType ns) (readParams pr)) (\types =>
        andThen (rootParamsOf members (readParams pr)) (\rps =>
          let stmt = mkStmt (readStatement pr) (readAdvice pr) types
                       (map (\a => MkColumn a.attributeName (sqlTypeOf ns a.attributeTy)) h.attributes)
              roles = mapFromList (map (\p => ((readPrincipal p).declName.name, ())) (neToList (readProofs pr))) in
          mapOutcome (\prepared =>
            MkProgramSpec path (readRef pr).digest path.declName.name members outs
              Columns varlenaMax (ReadCase r.readCardinality prepared) roles)
            (preparedOf stmt members rps)))))
      (_, Missing, _) => ice ("a read at " ++ printJsonPath r.readAt ++ " has no query declaration there")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
memberAt (m :: ms) n = if keyText (memberName m) == n then Found FZ else mapLookup FS (memberAt ms n)

||| Sent parameters as they bind: a scalar argument, one relation parameter's run of field arrays, a page's own, each
||| sent one its `p_k`, or a child's run of parent-row arrays.
data Bound : (0 r : Roster) -> Type where
  BoundScalar : String -> SqlIdent -> Bound r
  BoundRun : String -> List1 (AttrName, SqlIdent) -> Bound r
  BoundPage : PageParam r -> Bound r
  BoundParents : Bound r

||| Sent parameters grouped into runs: each relation parameter's consecutive field arrays one run.
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
memberAt (m :: ms) n = if keyText (memberName m) == n then Found FZ else mapLookup FS (memberAt ms n)

||| Sent parameters as they bind: a scalar argument, a relation parameter's one row array (its heading's attributes), a
||| page's own, each sent one its `p_k`, or a child's run of parent-row arrays.
data Bound : (0 r : Roster) -> Type where
  BoundScalar : String -> SqlIdent -> Bound r
  BoundRows : String -> SqlIdent -> List (Attribute r) -> Bound r
  BoundPage : PageParam r -> Bound r
  BoundParents : Bound r

||| Sent parameters grouped into runs: a child's consecutive parent-row arrays one run.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
runsOf : List (Fin n, SentParam r) -> List (Bound r)
runsOf [] = []
runsOf ((k, (ScalarArg n _ ** SentScalar)) :: rest) = BoundScalar n (paramIdent k) :: runsOf rest
runsOf ((_, (PageArg pp ** SentPage)) :: rest) = BoundPage pp :: runsOf rest
runsOf ((_, (ParentField _ ** SentParent)) :: rest) = case runsOf rest of
  BoundParents :: more => BoundParents :: more
  gs => BoundParents :: gs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
runsOf ((k, (RowsField n a ** SentField)) :: rest) = join (runsOf rest)
  where
    join : List (Bound r) -> List (Bound r)
    join (BoundRun m (f ::: fs) :: more) =
      if m == n then BoundRun n ((a.attributeName, paramIdent k) ::: f :: fs) :: more
      else BoundRun n ((a.attributeName, paramIdent k) ::: []) :: BoundRun m (f ::: fs) :: more
    join gs = BoundRun n ((a.attributeName, paramIdent k) ::: []) :: gs
=======
runsOf ((k, (RowsArg n h ** SentRows)) :: rest) = BoundRows n (paramIdent k) h.attributes :: runsOf rest
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
runsOf ((k, (RowsArg n h ** SentRows)) :: rest) = BoundRows n (paramIdent k) h.attributes :: runsOf rest
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| What a statement binds beside its input's members, by where its input lives: a page's own parameters, and a nested
||| read child's parent rows.
record OwnParams (0 r : Roster) (k : Nat) (root : InputRoot) where
  constructor MkOwnParams
  page : PageParam r -> Outcome (RootParam k root)
  parents : Outcome (RootParam k root)

||| Sent parameters as the input members they read, each once, in the order they bind: a scalar argument its field
||| member, a relation parameter's run of field arrays its relation member (every field, in its heading's order;
||| anything else is an internal error, the planner having bound them so), a page's own and a child's parent rows
||| (its run of `ParentField`s) as `own` binds them.
rootParamsOf : (ms : List InputMember) -> (own : OwnParams r (length ms) root) -> List (Fin n, SentParam r)
            -> Outcome (List (RootParam (length ms) root))
rootParamsOf ms own ps = traverseO one (runsOf ps)
  where
    one : Bound r -> Outcome (RootParam (length ms) root)
    one (BoundScalar n _) = case memberAt ms n of
      Found i => case index' ms i of
        FieldInput _ _ => Done (FromInput i)
        RowsInput _ _ => ice (Missed (LookupMember MParameter WholeInstallation))
      Missing => ice (Missed (LookupMember MParameter WholeInstallation))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    one (BoundRun n names) = case memberAt ms n of
      Found i => case index' ms i of
        RowsInput _ fs =>
          if map (keyText . fst) fs == map (attrNameText . fst) (forget names) then Done (FromInput i)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    one (BoundRows n _ names) = case memberAt ms n of
      Found i => case index' ms i of
        RowsInput _ fs =>
          if map (keyText . fst) fs == map (attrNameText . (.attributeName)) names then Done (FromInput i)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          else ice (LengthsDiffer PairFieldArrays WholeInstallation)
        FieldInput _ _ => ice (Missed (LookupMember MParameter WholeInstallation))
      Missing => ice (Missed (LookupMember MParameter WholeInstallation))
    one (BoundPage pp) = own.page pp
    one BoundParents = own.parents

-- A parameter a statement's root has none of: the planner's error.
noOwn : Outcome (RootParam k root)
noOwn = ice (Missed (LookupMember MParameter WholeInstallation))

||| A page's own parameters as a page statement binds them (Codecs' RootParam): its rows the page's size + 1, an
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| anchor part the cursor's part of its position; no parent rows.
=======
||| anchor part the cursor's part of its position, a position the first (0) or the cursor's; no parent rows.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| anchor part the cursor's part of its position, a position the first (0) or the cursor's; no parent rows.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| anchor part the cursor's part of its position, a position the first (0) or the cursor's; no parent rows.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
pageRoot : OwnParams r k PageInput
pageRoot = MkOwnParams own noOwn
  where
    own : PageParam r -> Outcome (RootParam k PageInput)
    own PageRows = Done LimitPlusOne
    own (AnchorPart j _) = Done (CursorPart j)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
    own PagePosition = Done (PositionFrom 0)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    own PagePosition = Done (PositionFrom 0)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    own PagePosition = Done (PositionFrom 0)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A child statement's parent rows, bound at the parent columns' positions in its parent's result (PlannedChild's
||| parentPositions); no page parameter.
childRoot : List Nat -> OwnParams r k ChildInput
childRoot [] = MkOwnParams (const noOwn) noOwn
childRoot (c :: cs) = MkOwnParams (const noOwn) (Done (FromParents (c ::: cs)))

||| A statement of a whole input binds no page parameter: one there is the planner's error.
wholeRoot : OwnParams r k WholeInput
wholeRoot = MkOwnParams (const noOwn) noOwn

||| A read's parameters, every one sent: a read reads no split read, so a split read's column is an internal error.
readSent : (ps : List (StmtParam r)) -> Outcome (Vect (length ps) (SentParam r))
readSent [] = Done []
readSent (p :: ps) = case sentOrFilled p of
  Right c => mapOutcome ((p ** c) ::) (readSent ps)
  Left _ => ice (Unproduced ShapeSplitRead WholeInstallation)

-- A planned statement's advice under the installation's evidence (Lower.Locks.installationEvidence): its plan's, by the
-- witness the planner's projection minted beside it (Plan.Dml.PlanAdvised), the one way lowering states advice.
byPlan : (a : Advice) -> (0 by : PlanAdvised b a) -> Advised (installationEvidence rp) b
byPlan a by = Planned a by


||| One statement of a read prepared over its program's input members `ms` (a read's, a page's or a snapshot body's):
||| its parameters' SQL types, each bound as its input member or its own parameter, its advice the plan's, its text
||| within the limits at the read's node `at`.
readPrepared : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> WireEnv r -> RootName -> (at : JsonPath) -> {rt : InputRoot}
            -> (ms : List InputMember) -> List Column -> OwnParams r (length ms) rt
            -> (ps : List (StmtParam r)) -> PrintedSelect (length ps) -> Outcome (PreparedSpec (installationEvidence rp) (length ms) rt)
readPrepared env root at ms cols own ps p =
  andThen (readSent ps) (\sent =>
  andThen (rootParamsOf ms own (sentOf ps)) (\rps =>
  andThen (withinLimits at (StmtSelect p.statement)) (\_ =>
    preparedOf (mkStmt p.statement (byPlan p.advice p.advised) (map (stmtParamType env.speller (sqlNamesOf root env.codebook)) sent) cols) ms rps)))

||| A program's lowered reads gathered: a read reading no import is its program as lowered, one statement its roles
||| share; the reads of an import's program, planned one per role (Plan.Catalogue.planReady), are one program whose
||| statement is each role's own, each naming that role's barrier view. A page of an import is not lowered yet.
readSpecs : List (ProgramSpec ev, Bool) -> Outcome (List (ProgramSpec ev))
readSpecs ps = traverseO (\(p, qs) => specOf p qs) (groups ps)
  where
    -- the reads in runs of one program each (the planner plans a program's reads together)
    groups : List (ProgramSpec ev, Bool) -> List ((ProgramSpec ev, Bool), List (ProgramSpec ev, Bool))
    groups [] = []
    groups (p :: rest) = case groups rest of
      (q, qs) :: gs => if (fst q).programPath == (fst p).programPath then (p, q :: qs) :: gs else (p, []) :: (q, qs) :: gs
      [] => [(p, [])]
    -- one role's statement of a read of an import, at the first read's input (every read of the program binds the
    -- one IR's members)
    callOf : (first : ProgramSpec ev) -> ProgramSpec ev -> Outcome (String, PreparedSpec ev (length (input first)) WholeInput)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    callOf first (MkProgramSpec path _ _ ms _ _ _ (ReadCase _ prepared []) roles _) =
=======
    callOf first (MkProgramSpec path _ _ ms _ _ _ (ReadCase _ prepared []) roles _ _) =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    callOf first (MkProgramSpec path _ _ ms _ _ _ (ReadCase _ prepared []) roles _ _) =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    callOf first (MkProgramSpec path _ _ ms _ _ _ (ReadCase _ prepared []) roles _ _) =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      case (mapKeys roles, decEq (length ms) (length (input first))) of
        ([r], Yes eq) => Done (r, rewrite sym eq in prepared)
        _ => ice (TwoWhereOne TwiceArtifact (SubjectDecl path))
    callOf _ p = notYet [] PageOfImport
    specOf : (ProgramSpec ev, Bool) -> List (ProgramSpec ev, Bool) -> Outcome (ProgramSpec ev)
    specOf (p, False) [] = Done p
    specOf (p, _) qs =
      andThen (cardOf p) (\card =>
      mapOutcome (\calls => MkProgramSpec p.programPath p.programDigest p.exportName p.input p.output p.source p.maxInputBytes
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                              (RoleReadCase card) (mapFromList calls) p.gate)
        (traverseO (callOf p) (p :: map fst qs)))
      where
        cardOf : ProgramSpec ev -> Outcome Cardinality
        cardOf (MkProgramSpec _ _ _ _ _ _ _ (ReadCase card _ _) _ _) = Done card
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                              (RoleReadCase card) (mapFromList calls) p.gate p.admission)
        (traverseO (callOf p) (p :: map fst qs)))
      where
        cardOf : ProgramSpec ev -> Outcome Cardinality
        cardOf (MkProgramSpec _ _ _ _ _ _ _ (ReadCase card _ _) _ _ _) = Done card
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        cardOf _ = notYet [] PageOfImport

||| A gate's SQL: its claims its side's accessors (a read's the read side the prologue sets; a write function's the
||| writer side it copies the prologue's claims into), its literals the catalogue's. A gate's context is empty, so it
||| names no column; a parameter is not read by a gate yet.
gateSqlOf : {0 ar : Nat} -> RootName -> CatalogRender r -> ClaimSide -> JsonPath -> Expr {r} [] TyBool -> Outcome (SqlExpr ar NotNull)
gateSqlOf root cr side at g = exprSql (MkSqlRender cr (MkStatementSpelling
    (\_, _ => ice (PastItsEnd MRow (SubjectNode at)))
    (\_, _ => notYet at GateReadingParameter)
    (\c => Done (accessorCall root side c))
    (Done (EFnCall (Catalog FnNow) [])))) g

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A program's admission: open where it states no gate, else its gates' conjunction over the read side's claim
||| accessors, the one term both its call gate (a read's) and its role's admission statement print.
admissionOf : RootName -> CatalogRender r -> JsonPath -> List (Expr {r} [] TyBool) -> Outcome Admission
admissionOf _ _ _ [] = Done Open
admissionOf root cr at (g :: gs) =
  andThen (gateSqlOf {ar = 0} root cr ReaderClaims at g) (\x =>
  mapOutcome (\xs => GatedOn (foldl (EBinOp OpAnd) x xs)) (traverseO (gateSqlOf {ar = 0} root cr ReaderClaims at) gs))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A read's parameters' and result's wires, by the read's node: an admitted query's (its declaration's node), or an
||| admitted snapshot body's (the body's node), as admission recorded them.
readWiresAt : (cs : CheckedSchema) -> AdmittedPrograms cs -> JsonPath -> Lookup (List (ParamWire (rosterOf (envOf cs))), List (Attribute (rosterOf (envOf cs)), WireFacts))
readWiresAt cs admitted at =
  case findFirst (\q => declAt (envOf cs) (queryDecl q) == at) (admittedQueries admitted) of
    Found q => Found (queryParamWires q, queryResultWires q)
    Missing => case findFirst (\(_, ir, _, _) => ir.readAt == at) (concatMap (neToList . snapshotBodies) (admittedSnapshots admitted)) of
      Found (_, _, pws, rws) => Found (pws, rws)
      Missing => Missing

||| A planned read lowered: its parameters (the planner's `$n`, Plan.Catalogue's readParams), result type and
||| cardinality are the read the planner planned (its ReadIR, carried by the PlannedRead), never looked up again.
lowerRead : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> (cs : CheckedSchema) -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {p : IndexPlan cs} -> AdmittedPrograms cs -> WireEnv (rosterOf (envOf cs)) -> RootName -> CatalogRender (rosterOf (envOf cs))
         -> PlannedRead {r = rosterOf (envOf cs)} v p -> Outcome (ProgramSpec (installationEvidence rp), Bool)
lowerRead cs admitted env root cr pr =
  let path = (readRef pr).path
      r = readIR pr
      ns = sqlNamesOf root env.codebook in
  case (r.readTy, readWiresAt cs admitted r.readAt) of
      (OutNode h _, Found (paramWs, resultWs)) =>
        andThen (inputOf env r.readAt paramWs) (\members =>
        andThen (headingWires env r.readAt resultWs) (\outs =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        andThen (gateOf r.readGates) (\gate =>
=======
        andThen (gateOf r.readGates) (\(gate, adm) =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        andThen (gateOf r.readGates) (\(gate, adm) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        andThen (gateOf r.readGates) (\(gate, adm) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          let cols = map (\a => MkColumn (attrNameText a.attributeName) (sqlTypeOf env.speller ns a.attributeTy)) h.attributes
              roles = mapFromList (map (\p => ((readPrincipal p).declName.name, ())) (neToList (readProofs pr)))
              imports = any (\o => case o.owner of { Imported _ => True; _ => False }) (readOccurrences pr) in
          case readPage pr of
            NoPage =>
              andThen (preparedFor members cols wholeRoot (readParams pr) (readPrinted pr)) (\prepared =>
              mapOutcome (\kids => (MkProgramSpec path (readRef pr).digest path.declName.name members outs Columns varlenaMax
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                                      (ReadCase r.readCardinality prepared kids) roles gate, imports))
=======
                                      (ReadCase r.readCardinality prepared kids) roles gate adm, imports))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                                      (ReadCase r.readCardinality prepared kids) roles gate adm, imports))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                                      (ReadCase r.readCardinality prepared kids) roles gate adm, imports))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                (childrenOf members (readChildren pr)))
            KeysetPage after cursor =>
              andThen (preparedFor members cols pageRoot (readParams pr) (readPrinted pr)) (\first =>
              andThen (preparedFor members cols pageRoot (afterParams after) (afterPrinted after)) (\next =>
              mapOutcome (\wires => (MkProgramSpec path (readRef pr).digest path.declName.name members outs Columns varlenaMax
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                                      (PageCase (KeysetSpec first next wires)) roles gate, imports))
                (cursorWires outs cursor))))))
      (_, Missing) => ice (Missed (LookupDecl path))
  where
    -- The read's call gate: none for an ungated read, else its one gate statement, `SELECT <internals>.gate(<its
    -- gates' conjunction over the read side's claim accessors>)`, which refuses the call (GZ004) before the read's
    -- statements run.
    gateOf : List (Expr {r = rosterOf (envOf cs)} [] TyBool) -> Outcome (CallGate (installationEvidence rp))
    gateOf [] = Done Ungated
    gateOf (g :: gs) =
      andThen (gateSqlOf {ar = 0} root cr ReaderClaims (readIR pr).readAt g) (\x =>
      andThen (traverseO (gateSqlOf {ar = 0} root cr ReaderClaims (readIR pr).readAt) gs) (\xs =>
        let conj = foldl (EBinOp OpAnd) x xs
            call = EFnCall (Installed (Internals root (Fixed GateFn))) [conj]
            q = selectOnly (SelectExpr call DerivedLabel ::: []) in
        mapOutcome (\adv => GatedBy (mkStmt q adv [] [MkColumn (identText (spell (Fixed GateFn))) (TyBuiltin TBool)]))
          (noRelation (BodySelect q))))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                                      (PageCase (KeysetSpec first next wires)) roles gate adm, imports))
                (cursorWires outs cursor)))
            PositionedPage _ _ =>
              mapOutcome (\at => (MkProgramSpec path (readRef pr).digest path.declName.name members outs Columns varlenaMax
                                      (PageCase (PositionedSpec at)) roles gate adm, imports))
                (preparedFor members cols pageRoot (readParams pr) (readPrinted pr)))))
      (_, Missing) => ice (Missed (LookupDecl path))
  where
    -- The read's call gate and admission: none for an ungated read, else its gates' conjunction over the read side's
    -- claim accessors (admissionConj) and its one gate statement, `SELECT <internals>.gate(<that conjunction>)`, which
    -- refuses the call (GZ004) before the read's statements run.
    gateOf : List (Expr {r = rosterOf (envOf cs)} [] TyBool) -> Outcome (CallGate (installationEvidence rp), Admission)
    gateOf gs = andThen (admissionOf root cr (readIR pr).readAt gs) (\adm => case adm of
      Open => Done (Ungated, Open)
      GatedOn conj =>
        let call = EFnCall (Installed (Internals root (Fixed GateFn))) [conj]
            q = selectOnly (SelectExpr call DerivedLabel ::: []) in
        mapOutcome (\adv => (GatedBy (mkStmt q adv [] [MkColumn (identText (spell (Fixed GateFn))) (TyBuiltin TBool)]), adm))
          (noRelation (BodySelect q)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

  where
    -- One statement of the read prepared (readPrepared), at the read's node.
    preparedFor : {rt : InputRoot} -> (ms : List InputMember) -> List Column -> OwnParams (rosterOf (envOf cs)) (length ms) rt
               -> (ps : List (StmtParam (rosterOf (envOf cs)))) -> PrintedSelect (length ps) -> Outcome (PreparedSpec (installationEvidence rp) (length ms) rt)
    preparedFor ms cols own ps p = readPrepared {rp} env root (readIR pr).readAt ms cols own ps p

    -- A nested read's children lowered, each recursed on structurally: its statement over the call's input and its
    -- parent's rows (the parent columns bound at their positions), its columns the parent ordinal (int8) and then its
    -- heading's, its rows' wires (its heading's types; the check records no child's wire facts yet) and its own children.
    childrenOf : (ms : List InputMember) -> List (PlannedChild {r = rosterOf (envOf cs)} p) -> Outcome (List (ChildSpec (installationEvidence rp) (length ms)))
    childrenOf _ [] = Done []
    childrenOf ms (MkPlannedChild name card _ positions ps printed _ hd _ grand :: rest) =
      let ns = sqlNamesOf root env.codebook
          cols = MkColumn (identText nestOrdinal) (sqlTypeOf env.speller ns TyInt8)
                   :: map (\a => MkColumn (attrNameText a.attributeName) (sqlTypeOf env.speller ns a.attributeTy)) hd.attributes in
      andThen (preparedFor ms cols (childRoot positions) ps printed) (\prepared =>
      andThen (headingWires env (readIR pr).readAt (map (\a => (a, NoWireFacts)) hd.attributes)) (\out =>
      andThen (childrenOf ms grand) (\kids =>
      mapOutcome (\others => MkChildSpec (propKey name) card prepared out kids :: others) (childrenOf ms rest))))

    -- A page's cursor as the result carries it: each cursor column's output member, a scalar wire.
    cursorWires : List (PropKey, Wire) -> List1 (Attribute (rosterOf (envOf cs))) -> Outcome (List1 (PropKey, ScalarWire))
    cursorWires outs (c ::: more) = andThen (one c) (\w => mapOutcome (w :::) (traverseO one more))
      where
        one : Attribute (rosterOf (envOf cs)) -> Outcome (PropKey, ScalarWire)
        one a = case findFirst (\kw => keyText (fst kw) == attrNameText a.attributeName) outs of
          Found (k, w) => case readScalar w of
            IsScalar sw => Done (k, sw)
            NotScalar kind => notYet (readIR pr).readAt (PageOrderOfNonScalar kind)
          Missing => ice (Missed (LookupMember MColumn WholeInstallation))

||| A snapshot lowered: each body's planned read, found by the body's node among the planned reads, lowered as a read is
||| (lowerRead: its statement, its children and its rows' wires), over the snapshot's one input (every body's members
||| are its parameters', the same list), its roles the principals its first body was proved for (every body is served
||| by the principals that read the snapshot, and proved for each). A snapshot runs ungated, so a body that inherits a
||| gate is refused until a snapshot states its gates (GatedSnapshotBody).
lowerSnapshot : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> (cs : CheckedSchema) -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {p : IndexPlan cs} -> AdmittedPrograms cs -> WireEnv (rosterOf (envOf cs))
             -> RootName -> CatalogRender (rosterOf (envOf cs)) -> List (PlannedRead {r = rosterOf (envOf cs)} v p) -> AdmittedSnapshot cs -> Outcome (ProgramSpec (installationEvidence rp))
lowerSnapshot cs admitted env root cr planned a =
  let path = declPath (envOf cs) (snapshotDecl a)
      MkNonEmpty b0 bs = snapshotBodies a in
  andThen (lowered b0) (\(n0, first, pr0) =>
  andThen (spec0 n0 first) (\body0 =>
  andThen (traverseO (\b => andThen (lowered b) (\(n, spec, _) => bodyAt first n spec)) bs) (\rest =>
    let bodies = body0 ::: rest in
    Done (MkProgramSpec path (readRef pr0).digest path.declName.name first.input
            (map (\x => (x.bodyKey, x.cardinality `delivering` x.output)) (forget bodies)) Columns varlenaMax
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            (SnapshotCase bodies) (mapFromList (map (\r => (r, ())) (mapKeys first.roles))) Ungated))))
=======
            (SnapshotCase bodies) (mapFromList (map (\r => (r, ())) (mapKeys first.roles))) Ungated Open))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            (SnapshotCase bodies) (mapFromList (map (\r => (r, ())) (mapKeys first.roles))) Ungated Open))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            (SnapshotCase bodies) (mapFromList (map (\r => (r, ())) (mapKeys first.roles))) Ungated Open))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    delivering : Cardinality -> List (PropKey, Wire) -> Wire
    delivering Many out = Array (Record out)
    delivering AtLeastOne out = Array (Record out)
    delivering One out = Record out

    -- A body's planned read (by its node) lowered as a read, with its name and the planned read.
    lowered : (UserName, ReadIR (rosterOf (envOf cs)), List (ParamWire (rosterOf (envOf cs))), List (Attribute (rosterOf (envOf cs)), WireFacts))
           -> Outcome (UserName, ProgramSpec (installationEvidence rp), PlannedRead {r = rosterOf (envOf cs)} v p)
    lowered (n, ir, _, _) = case findFirst (\pr => (readIR pr).readAt == ir.readAt) planned of
      Missing => ice (Missed (LookupDecl (declPath (envOf cs) (snapshotDecl a))))
      Found pr => andThen (lowerRead {rp} cs admitted env root cr pr) (\(spec, imports) =>
        case (imports, spec.gate) of
          (True, _) => notYet ir.readAt SnapshotBodyOfImport
          (_, GatedBy _) => notYet ir.readAt GatedSnapshotBody
          (False, Ungated) => Done (n, spec, pr))

    -- A lowered body as its snapshot's body over the members `ms`: its read's case, its statement and children
    -- carried to `ms` (the same members, the same list) by its members' length.
    bodyAt : (first : ProgramSpec (installationEvidence rp)) -> UserName -> ProgramSpec (installationEvidence rp)
          -> Outcome (BodySpec (installationEvidence rp) (length first.input))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    bodyAt first n (MkProgramSpec path _ _ ms outs _ _ (ReadCase card prepared kids) _ _) =
=======
    bodyAt first n (MkProgramSpec path _ _ ms outs _ _ (ReadCase card prepared kids) _ _ _) =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    bodyAt first n (MkProgramSpec path _ _ ms outs _ _ (ReadCase card prepared kids) _ _ _) =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    bodyAt first n (MkProgramSpec path _ _ ms outs _ _ (ReadCase card prepared kids) _ _ _) =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      case decEq (length ms) (length first.input) of
        Yes eq => Done (MkBodySpec (propKey (userNameText n)) card (rewrite sym eq in prepared) (rewrite sym eq in kids) outs)
        No _ => ice (LengthsDiffer PairTableSlots (SubjectDecl path))
    -- Check.Program refused a paged body at its node.
    bodyAt _ _ spec = ice (Disagreed AdmissionAccess (SubjectDecl spec.programPath))

    spec0 : UserName -> (first : ProgramSpec (installationEvidence rp)) -> Outcome (BodySpec (installationEvidence rp) (length first.input))
    spec0 n first = bodyAt first n first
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

-- ---------------------------------------------------------------------------------------------------------------
-- The installation's grizzle roles and logins

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| Each proved program's principal's grizzle role: its read role (`r__<root>__<principal>`, the role a call runs as)
=======
||| Each declared principal's grizzle role: its read role (`r__<root>__<principal>`, the role a call runs as)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
||| Each declared principal's grizzle role: its read role (`r__<root>__<principal>`, the role a call runs as)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| Each declared principal's grizzle role: its read role (`r__<root>__<principal>`, the role a call runs as)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| Each declared principal's grizzle role: its read role (`r__<root>__<principal>`, the role a call runs as)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| and its writer role (`w__<root>__<principal>`, the owner of its write functions), named by the naming rule.
export
grizzleRolesOf : RootName -> List DeclPath -> Outcome DdlRoles
grizzleRolesOf root ps = mapOutcome ddlRoles (traverseO one ps)
  where
    one : DeclPath -> Outcome GrizzleRole
    one p = case author p.declName.name of
      Found u => Done (MkGrizzleRole p (spell (ReadRole root u)) (spell (WriterRole root u)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      Missing => ice ("the principal " ++ p.declName.name ++ " is no author's name")
=======
      Missing => ice (Unadmitted (AdmittedName (SubjectDecl p)))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      Missing => ice (Unadmitted (AdmittedName (SubjectDecl p)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      Missing => ice (Unadmitted (AdmittedName (SubjectDecl p)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      Missing => ice (Unadmitted (AdmittedName (SubjectDecl p)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Each declared login of the checked installation, minted once: its role (`l__<root>__<login>`), and the objects
||| that create it, its CONNECT on the database (owned by the login: granted with it, revoked with it) and its memberships
||| (each principal it serves, whose read role it enters by SET ROLE alone). The
||| internals objects grant to the same roles (Migrate.AdminFunctions.internalsObjects), so the CREATE ROLE and every
||| grant to a login name one role.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
loginObjects : (cs : CheckedSchema) -> RootName -> DdlRoles -> Outcome (List (RoleRef LoginRole), List (DbObject lockEv))
loginObjects cs root rs =
  mapOutcome (\ls => (map fst ls, concatMap snd ls)) (traverseO login (declarations cs DeclLoginRole))
  where
    login : Decl cs DeclLoginRole -> Outcome (RoleRef LoginRole, List (DbObject lockEv))
    login l = case author (declName l).name of
      Missing => ice ("the login " ++ (declName l).name ++ " is no author's name")
      Found u =>
        let n = spell (LoginRole root u)
            ref = roleRef (MkRoleObj n LoginRole) in
        mapOutcome (\ms => (ref, DbRole (MkRoleObj n LoginRole) :: DbGrant LoginRole (GrantConnect ref) :: ms))
          (traverseO (member ref) (neToList (loginPrincipals l)))
      where
        member : RoleRef LoginRole -> Decl cs DeclPrincipal -> Outcome (DbObject lockEv)
        member lr p = case rolesOf rs (declPath p) of
          Found (r, _) => Done (DbMembership (MkMembershipObj r lr))
          Missing => notYet (declAt l) ("the login " ++ (declName l).name ++ "'s principal " ++ (declName p).name ++ ", which serves no program")
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
loginObjects : (cs : CheckedSchema) -> RootName -> DdlRoles -> Outcome (List (RoleRef LoginRole), List (DbObject ev))
loginObjects cs root rs =
  mapOutcome (\ls => (map fst ls, concatMap snd ls)) (traverseO login (declarations (envOf cs) KLogin))
  where
    login : Decl (envOf cs) KLogin -> Outcome (RoleRef LoginRole, List (DbObject ev))
    login l = case author (declName (envOf cs) l).name of
      Missing => ice (Unadmitted (AdmittedName (SubjectDecl (declPath (envOf cs) l))))
      Found u =>
        let n = spell (LoginRole root u)
            ref = the (RoleRef LoginRole) (roleRef (MkRoleObj n LoginRole (loginConnections cs l))) in
        mapOutcome (\ms => (ref, DbRole (MkRoleObj n LoginRole (loginConnections cs l)) :: DbGrant LoginRole (GrantConnect ref) :: ms))
          (traverseO (member ref) (neToList (loginPrincipals cs l)))
      where
        member : RoleRef LoginRole -> Decl (envOf cs) KPrincipal -> Outcome (DbObject ev)
        member lr p = case rolesOf rs (declPath (envOf cs) p) of
          Found (r, _) => Done (DbMembership (MkMembershipObj r lr))
          Missing => notYet (declAt (envOf cs) l) (LoginPrincipalServesNothing (declName (envOf cs) l) (declName (envOf cs) p))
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

-- ---------------------------------------------------------------------------------------------------------------
-- A planned write's program: one write function a principal, its statements the planner's

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| A data-changing statement as a PL/pgSQL body statement's.
bodyOf : SqlStmt -> Outcome SqlBody
bodyOf (StmtSelect q) = Done (BodySelect q)
bodyOf (StmtInsert i) = Done (BodyInsert i)
bodyOf (StmtUpdate u) = Done (BodyUpdate u)
bodyOf (StmtDelete x) = Done (BodyDelete x)
bodyOf _ = ice "a write's statement is no query and no data-changing statement"

-- A probe's statement and key columns: its single SELECT and its select list's labels in order (the planner names each).
probeKeys : String -> Grizzle.Plan.Statement.Stmt p -> Outcome (SelectStmt, List1 SqlIdent)
probeKeys what st = case st.sql of
  StmtSelect q@(MkSelectStmt _ _ (BodySingle (MkSelectCore _ (i ::: is) _ _ _ _)) _ _ _ _) =>
    andThen (label i) (\k => mapOutcome (\ks => (q, k ::: ks)) (traverseO label is))
  _ => ice (what ++ " is no single SELECT")
  where
    label : SelectItem -> Outcome SqlIdent
    label (SelectExpr _ (Labelled n)) = Done n
    label _ = ice (what ++ " answers a column the planner did not name")

-- A native foreign key's refusal arm: its planned probe, answering the submitted foreign-key projection no parent row
-- holds, re-raised as 23503 naming the key.
fkRefusal : NativeCheck p -> Outcome NativeRefusal
fkRefusal c =
  mapOutcome (\(q, ks) => MkNativeRefusal ForeignKeyViolation c.probe.violation.name ks q c.probe.probe.advice)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A probe as a check runs it: its single SELECT, its select list's labels in order (the planner names each), and its
-- plan's advice for that SELECT.
record ProbeOf (ar : Nat) where
  constructor MkProbeOf
  query : SelectStmt ar
  keys : List1 SqlIdent
  planned : Advice
  0 byPlan : PlanAdvised (BodySelect query) planned

probeKeys : {0 ar : Nat} -> String -> Grizzle.Plan.Statement.Stmt {r} p ar -> Outcome (ProbeOf ar)
probeKeys _ (MkStmt (BodySelect q@(MkSelectStmt _ (BodySingle (MkSelectCore _ (i ::: is) _ _ _ _)) _ _ _)) adv by _ _) =
    andThen (label i) (\k => mapOutcome (\ks => MkProbeOf q (k ::: ks) adv by) (traverseO label is))
  where
    label : SelectItem ar -> Outcome SqlIdent
    label (SelectExpr _ (Labelled n)) = Done n
    label (SelectTerm _ (Labelled n)) = Done n
    label _ = ice (Unproduced ShapeNotProjecting WholeInstallation)
probeKeys _ _ = ice (Unproduced ShapeNotOneBlock WholeInstallation)

-- A native foreign key's refusal arm: its planned probe, answering the submitted foreign-key projection no parent row
-- holds, re-raised as 23503 naming the key.
fkRefusal : NativeCheck {r} p ar -> Outcome (NativeRefusal (installationEvidence rp) ar)
fkRefusal c =
  mapOutcome (\pk => MkNativeRefusal ForeignKeyViolation c.probe.violation.name pk.keys pk.query (byPlan pk.planned pk.byPlan))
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
    (probeKeys "a foreign key's probe" c.probe.probe)

-- The changes the planner plans: an insert that skips a submitted row its key already holds (ON CONFLICT DO NOTHING),
-- accepting it where the stored row is the same (ReplayIdentical's probe, a check) or where the key is the whole row
-- (IdenticalByKey). A put replaces the non-key columns after checking that the input has one row per key.
-- A first-writer-wins insert reads the stored row back, which no write lowers yet; an update or a
-- delete reaching the lowering is an internal error (writeReady refuses them before any statement exists).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
plannedChange : JsonPath -> WriteAccess p -> Outcome ()
plannedChange _ (InsertRows _ _ IdenticalByKey _) = Done ()
plannedChange _ (InsertRows _ _ (ReplayIdentical _) _) = Done ()
plannedChange _ (InsertRows _ _ (ReplaceByKey _ _) _) = Done ()
plannedChange at (InsertRows _ _ FirstWriterWins _) = notYet at "a first-writer-wins insert's read-back"
plannedChange at (UpdateByKey _ _) = ice ("an update by key reached the lowering at " ++ printJsonPath at ++ " with no native probes planned")
plannedChange at (DeleteByKey _) = ice ("a delete by key reached the lowering at " ++ printJsonPath at ++ " with no native probes planned")

-- An insert's input checks: 23514 under the check's name, the submitted keys in DETAIL.
inputChecksOf : WriteAccess p -> Outcome (List PlStmt)
inputChecksOf (InsertRows _ _ conflict ccs) =
  andThen (traverseO (\cc => mapOutcome (\(q, ks) => PlCheck (MkCheckSpec CheckViolation cc.violation.name ks q cc.probe.advice))
                                (probeKeys "an input check" cc.probe)) ccs) $ \checks =>
  case conflict of
    ReplaceByKey _ pr =>
      mapOutcome (\(q, ks) => checks ++ [PlCheck (MkCheckSpec KeyConflict pr.violation.name ks q pr.probe.advice)])
=======
plannedChange : JsonPath -> WriteAccess {r} p ar -> Outcome ()
plannedChange _ (InsertRows _ _ IdenticalByKey _) = Done ()
plannedChange _ (InsertRows _ _ (ReplayIdentical _) _) = Done ()
plannedChange _ (InsertRows _ _ (ReplaceByKey _ _) _) = Done ()
plannedChange at (InsertRows _ _ FirstWriterWins _) = notYet at FirstWriterWinsReadBack
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
plannedChange : JsonPath -> WriteAccess {r} p ar -> Outcome ()
plannedChange _ (InsertRows _ _ IdenticalByKey _ _) = Done ()
plannedChange _ (InsertRows _ _ (ReplayIdentical _) _ _) = Done ()
plannedChange _ (InsertRows _ _ (ReplaceByKey _ _) _ _) = Done ()
plannedChange at (InsertRows _ _ FirstWriterWins _ _) = notYet at FirstWriterWinsReadBack
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
plannedChange _ (UpdateByKey _ _ _) = Done ()
plannedChange _ (DeleteByKey _ _) = Done ()

-- An insert's input checks: 23514 under the check's name, the submitted keys in DETAIL.
inputChecksOf : WriteAccess {r} p ar -> Outcome (List (PlStmt (installationEvidence rp) ar))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
inputChecksOf (InsertRows _ _ conflict ccs) =
=======
inputChecksOf (InsertRows _ _ conflict ccs _) =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
inputChecksOf (InsertRows _ _ conflict ccs _) =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
inputChecksOf (InsertRows _ _ conflict ccs _) =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (traverseO (\cc => mapOutcome (\pk => PlCheck (MkCheckSpec CheckViolation cc.violation.name pk.keys pk.query (byPlan pk.planned pk.byPlan)))
                                (probeKeys "an input check" cc.probe)) ccs) $ \checks =>
  case conflict of
    ReplaceByKey _ pr =>
      mapOutcome (\pk => checks ++ [PlCheck (MkCheckSpec KeyConflict pr.violation.name pk.keys pk.query (byPlan pk.planned pk.byPlan))])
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
        (probeKeys "a put's input keys" pr.probe)
    _ => Done checks
inputChecksOf _ = Done []

||| One planned statement as its write function's: an insert's input checks first, then a change's statement, run
||| for its effect under its own advice; one PostgreSQL checks natively (its foreign keys) in a block of its own, each
||| key's error re-raised with its probe's keys (PlNative); a required row's guard, before the first change, as a check
||| raising 23514 under grizzle__guard with the submitted keys no source row matches.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
plStmtOf : JsonPath -> PlannedStmt p -> Outcome (List PlStmt)
-- A change's lock groups are the function's lock statement's (the robust plan's takes for this program), so its
-- statement runs as it is.
plStmtOf at (ChangeStmt _ access st checks) =
  andThen (plannedChange at access) (\_ => andThen (inputChecksOf access) (\pre => andThen (bodyOf st.sql) (\b =>
    mapOutcome (\run => pre ++ [run]) (case checks of
      [] => Done (PlRun st.advice b NoCapture)
      (c :: cs) => andThen (fkRefusal c) (\r => mapOutcome (\rs => PlNative st.advice b NoCapture (r ::: rs)) (traverseO fkRefusal cs))))))
plStmtOf _ (GuardBeforeEffects v st) =
  mapOutcome (\(q, ks) => [PlCheck (MkCheckSpec CheckViolation v.name ks q st.advice)])
    (probeKeys "a required row's guard" st)
plStmtOf at (SplitReadAt _ _) = notYet at "a write's split read"
plStmtOf at (ReadBackStmt _) = notYet at "a write's read-back"
plStmtOf at (CommitProbeOf _ _) = ice "a commit-time probe reached the write's statements"

||| A statement of the body: every planned statement but a commit-time probe, which is a check (checksOf).
isBodyStmt : PlannedStmt p -> Bool
isBodyStmt (CommitProbeOf _ _) = False
isBodyStmt _ = True

||| The body's set-wise checks, run after every statement, each raising when its SELECT answers any row, every violating
||| row's key (its select list's columns, named by the planner) in DETAIL, so the whole call aborts and the caller learns
||| its violating rows without another read: each commit-time probe (23514, naming the violated constraint), and each
||| replayed insert's probe (23505, naming the key: a submitted row its key already holds with another row).
checksOf : List (PlannedStmt p) -> Outcome (List CheckSpec)
checksOf sts = mapOutcome concat (traverseO one sts)
  where
    one : PlannedStmt p -> Outcome (List CheckSpec)
    one (CommitProbeOf v st) =
      mapOutcome (\(q, ks) => [MkCheckSpec CheckViolation v.name ks q st.advice]) (probeKeys "a commit-time probe" st)
    one (ChangeStmt _ (InsertRows _ _ (ReplayIdentical pr) _) _ _) =
      mapOutcome (\(q, ks) => [MkCheckSpec KeyConflict pr.violation.name ks q pr.probe.advice]) (probeKeys "a replayed insert's probe" pr.probe)
    one _ = Done []

-- A statement parameter's identity: what it binds, by kind and name.
paramKey : StmtParam -> String
paramKey (ScalarArg n _) = "s " ++ n
paramKey (RowsField n a) = "r " ++ n ++ " " ++ a.attributeName
paramKey (SplitColumn k a) = "x " ++ show k ++ " " ++ a.attributeName

stmtOfPlanned : PlannedStmt p -> Grizzle.Plan.Statement.Stmt p
stmtOfPlanned (SplitReadAt _ s) = s
stmtOfPlanned (GuardBeforeEffects _ s) = s
stmtOfPlanned (ChangeStmt _ _ s _) = s
stmtOfPlanned (ReadBackStmt s) = s
stmtOfPlanned (CommitProbeOf _ s) = s

||| A relation input's guard: its field arrays, each the function's parameter of its `$n`, checked before any statement
||| (one-dimensional, of one cardinality, holding no NULL).
guardsOf : List StmtParam -> Outcome (List RowsGuard)
guardsOf ps = mapOutcome (go 1) (runsOf ps)
  where
    upTo : Nat -> List Nat
    upTo Z = []
    upTo (S j) = upTo j ++ [S j]
    go : Bits32 -> List Bound -> List RowsGuard
    go _ [] = []
    go k (BoundScalar _ :: rest) = go (k + 1) rest
    go k (BoundRun _ (_ ::: more) :: rest) =
      MkRowsGuard (spell (ParamName k) ::: map (\j => spell (ParamName (k + cast j))) (upTo (length more)))
        :: go (k + cast (S (length more))) rest

||| A write function's parameters: `p__<n>` for `$n`, each of its statement parameter's type.
fnParamsOf : SqlNames -> List StmtParam -> Outcome (List FnParam)
fnParamsOf ns ps = go 1 ps
  where
    go : Bits32 -> List StmtParam -> Outcome (List FnParam)
    go _ [] = Done []
    go k (p :: rest) = andThen (stmtParamType ns p) (\t => mapOutcome (MkFnParam (spell (ParamName k)) t ::) (go (k + 1) rest))

||| A write's refusals, one per constraint its call can raise, each its SQLSTATE, the constraint's name and identity, its
||| key (its probe's columns, each typed by its relation's attribute's wire) and its violating keys from DETAIL (its
||| probe's): each commit-time probe (23514), each native foreign key (23503) and each replayed insert's key (23505). A
||| constraint reachable from two statements is one refusal; one name under two SQLSTATEs, identities or keys is an
||| internal error, so every case names one constraint unambiguously.
refusalsOf : (cs : CheckedSchema) -> WireEnv -> List (PlannedStmt p) -> Outcome (List (RefusalSpec k))
refusalsOf cs env sts = andThen (mapOutcome concat (traverseO one sts)) (go [])
  where
    Entry : Type
    Entry = (String, String, String, List1 (String, Wire))
    column : Decl cs DeclRelation -> QualName -> SqlIdent -> Outcome (String, Wire)
    column r q l = case Grizzle.Check.Catalogue.column r (identText l) of
      Found c => mapOutcome (\w => (columnName c, w)) (wireOf env [] (columnWireType c))
      Missing => ice ("a refusal's key column " ++ identText l ++ " is no attribute of " ++ q.name)
    entry : String -> String -> Violation -> Grizzle.Plan.Statement.Stmt p -> Outcome Entry
    entry what s v st = andThen (probeKeys what st) (\(_, l ::: ls) => case lookupDecl cs DeclRelation v.owner.name of
      Missing => ice ("the relation " ++ v.owner.name ++ " a refusal names is not checked")
      Found r => andThen (column r v.owner l) (\c => mapOutcome (\cs' => (s, identText v.name, v.ref.constraintId, c ::: cs'))
                   (traverseO (column r v.owner) ls)))
    replay : WriteAccess p -> Outcome (List Entry)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- An update or delete by key's statement's labels: its first arm's select list, the key columns then the reason.
keyedLabels : {0 ar : Nat} -> JsonPath -> Grizzle.Plan.Statement.Stmt {r} p ar -> Outcome (List1 SqlIdent, SqlIdent)
keyedLabels at st = case st.sql of
  BodySelect (MkSelectStmt _ body _ _ _) => case firstCore body of
    MkSelectCore _ items _ _ _ _ => andThen (traverseO label (forget items)) (\ls => case (init' ls, last' ls) of
      (Just (k :: ks), Just r) => Done (k ::: ks, r)
      _ => ice (WasEmpty (EmptyOf MKey) (SubjectNode at)))
  _ => ice (Unproduced ShapeNotProjecting (SubjectNode at))
  where
    firstCore : SelectBody ar -> SelectCore ar
    firstCore (BodySingle c) = c
    firstCore (BodyUnion _ c _) = c
    label : SelectItem ar -> Outcome SqlIdent
    label (SelectExpr _ (Labelled n)) = Done n
    label (SelectTerm _ (Labelled n)) = Done n
    label _ = ice (Missed (LookupMember MColumn (SubjectNode at)))

-- An update or delete by key: its statement run once, its unheld and doubled keys refused under its key constraint.
keyedStmt : JsonPath -> KeyedRefusals -> Grizzle.Plan.Statement.Stmt {r} p ar -> Outcome (List (PlStmt (installationEvidence rp) ar))
keyedStmt at rs st = andThen (keyedLabels at st) (\(ks, r) =>
  if rs.missing.name /= rs.twice.name then ice (Disagreed RefusalSpecsDisagree (SubjectNode at))
  else Done [PlKeyed st.sql (byPlan st.advice st.advised) r ks rs.missing.name])

||| `capture` is how a change's statement keeps what it returns: an insert a read-back reads the added tuples of appends
||| its RETURNING columns to its relation's AddedColumn locals (Capture's AppendColumns), every other runs for its effect.
plStmtOf : JsonPath -> Capture -> PlannedStmt {r} p ar -> Outcome (List (PlStmt (installationEvidence rp) ar))
-- A change's lock groups are the function's lock statement's (the robust plan's takes for this program), so its
-- statement runs as it is.
plStmtOf at _ (ChangeStmt _ (UpdateByKey _ _ rs) st []) = keyedStmt at rs st
plStmtOf at _ (ChangeStmt _ (DeleteByKey _ rs) st []) = keyedStmt at rs st
plStmtOf at _ (ChangeStmt _ (UpdateByKey _ _ _) _ (_ :: _)) = ice (Unproduced (ShapeWriteOp Update) (SubjectNode at))
plStmtOf at _ (ChangeStmt _ (DeleteByKey _ _) _ (_ :: _)) = ice (Unproduced (ShapeWriteOp Delete) (SubjectNode at))
plStmtOf at cap (ChangeStmt _ access st checks) =
  andThen (plannedChange at access) (\_ => andThen (inputChecksOf access) (\pre =>
    mapOutcome (\run => pre ++ [run]) (case checks of
      [] => Done (PlRun st.sql (byPlan st.advice st.advised) cap)
      (c :: cs) => andThen (fkRefusal c) (\r => mapOutcome (\rs => PlNative st.sql (byPlan st.advice st.advised) cap (r ::: rs)) (traverseO fkRefusal cs)))))
plStmtOf _ _ (GuardBeforeEffects v st) =
  mapOutcome (\pk => [PlCheck (MkCheckSpec CheckViolation v.name pk.keys pk.query (byPlan pk.planned pk.byPlan))])
    (probeKeys "a required row's guard" st)
-- a family append's statements: its owners' lock and advance run for their effect, its positions' check raises 23514
-- under the sequence's name with the members it refuses
plStmtOf _ _ (AppendRun _ st) = Done [PlRun st.sql (byPlan st.advice st.advised) NoCapture]
plStmtOf _ _ (AppendCheck _ v st) =
  mapOutcome (\pk => [PlCheck (MkCheckSpec CheckViolation v.name pk.keys pk.query (byPlan pk.planned pk.byPlan))]) (probeKeys "a family's positions' check" st)
-- a call of a stored relation's maintenance: run for its effect, after every change, under its plan's advice
plStmtOf _ _ (MaintainCall _ st) = Done [PlRun st.sql (byPlan st.advice st.advised) NoCapture]

||| The body's checks the function runs itself, after every statement, each raising when its SELECT answers any row,
||| every violating row's key (its select list's columns, named by the planner) in DETAIL: each replayed insert's probe
||| (23505, naming the key: a submitted row its key already holds with another row). A commit-time probe of a law is its
||| judge's (judgesOf), never the function's own.
checksOf : {0 ar : Nat} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> List (PlannedStmt {r} p ar)
        -> Outcome (List (CheckSpec (installationEvidence rp) ar))
checksOf sts = mapOutcome concat (traverseO one sts)
  where
    one : PlannedStmt {r} p ar -> Outcome (List (CheckSpec (installationEvidence rp) ar))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    one (ChangeStmt _ (InsertRows _ _ (ReplayIdentical pr) _) _ _) =
=======
    one (ChangeStmt _ (InsertRows _ _ (ReplayIdentical pr) _ _) _ _) =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    one (ChangeStmt _ (InsertRows _ _ (ReplayIdentical pr) _ _) _ _) =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    one (ChangeStmt _ (InsertRows _ _ (ReplayIdentical pr) _ _) _ _) =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      mapOutcome (\pk => [MkCheckSpec KeyConflict pr.violation.name pk.keys pk.query (byPlan pk.planned pk.byPlan)]) (probeKeys "a replayed insert's probe" pr.probe)
    one _ = Done []

stmtOfPlanned : PlannedStmt {r} p ar -> Grizzle.Plan.Statement.Stmt {r} p ar
stmtOfPlanned (GuardBeforeEffects _ s) = s
stmtOfPlanned (ChangeStmt _ _ s _) = s
stmtOfPlanned (AppendRun _ s) = s
stmtOfPlanned (AppendCheck _ _ s) = s
stmtOfPlanned (MaintainCall _ s) = s

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| A relation input's guard: its field arrays, each the function's parameter `p_k` of its `$k`, checked before any
||| statement (one-dimensional, of one cardinality, holding no NULL).
guardsOf : List (Fin n, SentParam r) -> List RowsGuard
guardsOf ps = mapMaybe (\b => case b of { BoundRun _ fs => Just (MkRowsGuard (map snd fs)); _ => Nothing }) (runsOf ps)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A relation input's guard: its row array, the function's parameter `p_k` of its `$k`, checked before any statement
||| (one-dimensional, holding no NULL row nor NULL column).
guardsOf : List (Fin n, SentParam r) -> List RowsGuard
guardsOf ps = mapMaybe (\b => case b of { BoundRows _ v _ => Just (MkRowsGuard v); _ => Nothing }) (runsOf ps)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A write's caller patterns (PlPgSql PatternGuard): each pattern-typed scalar parameter, and each pattern column of a
||| relation parameter, as its function parameter `p_k`, checked under its mode and refused under `pattern <param>` (a
||| column's `pattern <param>.<attribute>`). A parameter's and an attribute's names hold no U+0000 (the checker
||| admitted them as names), so each constraint's text is one.
patternsOf : List (Fin n, SentParam r) -> List PatternGuard
patternsOf = concatMap one
  where
    guard : SqlIdent -> PatternShape -> MatchMode -> String -> List PatternGuard
    guard v sh m name = case textLit ("pattern " ++ name) of
      IsTextLit (LitText t) => [MkPatternGuard v sh m t]
      _ => []
    one : (Fin n, SentParam r) -> List PatternGuard
    one (k, (ScalarArg n (TyPattern m) ** _)) = guard (paramIdent k) OneSource m n
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    one (k, (RowsField n a ** _)) = case a.attributeTy of
      TyPattern m => guard (paramIdent k) EachSource m (n ++ "." ++ attrNameText a.attributeName)
      _ => []
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    one (k, (RowsArg n h ** _)) =
      concatMap (\a => case a.attributeTy of
                         TyPattern m => guard (paramIdent k) (EachSource (spell (attrColumn a.attributeName))) m (n ++ "." ++ attrNameText a.attributeName)
                         _ => []) h.attributes
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    one _ = []

||| A write function's parameters: each sent parameter, in `$k` order, `p_k` of its type.
fnParamsOf : RosterSpell r -> SqlNames -> (ps : List (Fin n, SentParam r)) -> Vect (length ps) FnParam
fnParamsOf _ _ [] = []
fnParamsOf n ns ((k, c) :: rest) = MkFnParam (paramIdent k) (stmtParamType n ns c) :: fnParamsOf n ns rest

||| Each statement parameter of a write's body as its function binds it: a sent one its function parameter (its place
||| among them), a split read's column its local, of the column's array type.
bindsOf : RosterSpell r -> SqlNames -> (ps : List (StmtParam r)) -> (sent : List (Fin (length ps), SentParam r)) -> Outcome (Vect (length ps) (BodyParam (length sent)))
bindsOf n ns ps sent = traverseVect one (indexedV ps)
  where
    rankOf : Fin (length ps) -> (xs : List (Fin (length ps), SentParam r)) -> Lookup (Fin (length xs))
    rankOf _ [] = Missing
    rankOf k ((j, _) :: xs) = if k == j then Found FZ else mapLookup FS (rankOf k xs)
    one : (Fin (length ps), StmtParam r) -> Outcome (BodyParam (length sent))
    one (k, p) = case sentOrFilled p of
      Left f => Done (FromLocal (TyArray (sqlTypeOf n ns (filledColumn f).attributeTy)))
      Right _ => case rankOf k sent of
        Found j => Done (FromArg j)
        Missing => ice (Missed (LookupMember MParameter WholeInstallation))
    traverseVect : (a -> Outcome b) -> Vect m a -> Outcome (Vect m b)
    traverseVect _ [] = Done []
    traverseVect f (x :: xs) = andThen (f x) (\y => mapOutcome (y ::) (traverseVect f xs))

||| A write's split reads as its function fills them, in split-read order: each its SELECT, run once under its advice,
||| its columns gathered into the locals of its `SplitColumn n` parameters (exactly its heading's columns, in its
||| heading's order), with the lock statement's view of them (each split read's columns and their locals, for a lock
||| key computed by it).
fillsOf : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> (ps : List (StmtParam r)) -> List (SplitRead {r} p (length ps))
       -> Outcome (List (SplitFill (installationEvidence rp) (length ps)), List (Nat, List1 (Attribute r, SqlIdent)))
fillsOf ps rs =
  if length filled /= sum (map (\r => length r.heading.attributes) rs)
    then ice (LengthsDiffer PairSplitReads WholeInstallation)
    else mapOutcome unzip (traverseO one (zip [0 .. length rs] rs))
  where
    filled : List (Fin (length ps), Nat, Attribute r)
    filled = mapMaybe (\(k, q) => case sentOrFilled q of { Left (BySplit n a) => Just (k, n, a); _ => Nothing }) (toList (indexedV ps))
    one : (Nat, SplitRead {r} p (length ps)) -> Outcome (SplitFill (installationEvidence rp) (length ps), (Nat, List1 (Attribute r, SqlIdent)))
    one (n, r) =
      let cols = mapMaybe (\(k, m, a) => if m == n then Just (k, a) else Nothing) filled in
      case (cols, r.stmt) of
        ((c :: cs), MkStmt (BodySelect q) adv by _ _) =>
          if map snd (c :: cs) /= r.heading.attributes then ice (LengthsDiffer PairSplitReads WholeInstallation)
          else case decEq (isPlainRead q) True of
            Yes plain => Done (MkSplitFill q (byPlan adv by) plain (map fst (c ::: cs)), (n, map (\(k, a) => (a, paramIdent k)) (c ::: cs)))
            No _ => ice (Unproduced ShapeNotProjecting WholeInstallation)
        ([], _) => ice (LengthsDiffer PairSplitReads WholeInstallation)
        (_, _) => ice (Unproduced ShapeNotProjecting WholeInstallation)

||| A violation's identity text, the id its refusal carries: a catalogue constraint's own (Analysis.Catalogue's
||| constraintId), `guard s.w` for a write's guard, `computed s.r.a` for a computed attribute's check.
violatedId : Violated -> String
violatedId (ViolatesConstraint c) = constraintId c
violatedId (ViolatesGuard q) = "guard " ++ q.schema.schemaText ++ "." ++ q.name
violatedId (ViolatesComputed q a) = "computed " ++ q.schema.schemaText ++ "." ++ q.name ++ "." ++ userNameText a

-- A refusal as a write gathers it: its SQLSTATE, the constraint's name and identity, and its key columns with their wires.
RefusalEntry : Type
RefusalEntry = (SqlState, String, String, List1 (PropKey, Wire))

||| A write's refusals, one per constraint its call can raise, each its SQLSTATE, the constraint's name and identity, its
||| key (its probe's columns, each typed by its relation's attribute's wire) and its violating keys from DETAIL (its
||| probe's): each commit-time probe (23514), each native foreign key (23503), each replayed insert's key (23505) and
||| each write-once group's founding (23503, `founded`). A constraint reachable from two statements is one refusal; one
||| identity (the write's refusal record's key) under two SQLSTATEs, names or keys is an internal error, so every case names
||| one constraint unambiguously.
refusalsOf : {0 ar : Nat} -> (cs : CheckedSchema) -> WireEnv (rosterOf (envOf cs)) -> List (PlannedStmt {r = rosterOf (envOf cs)} p ar) -> List (PlannedProbe {r = rosterOf (envOf cs)} p ar) -> (founded : List RefusalEntry)
          -> Outcome (List (RefusalSpec ev k))
refusalsOf cs env sts probes founded =
  andThen (traverseO one sts) (\xs => andThen (traverseO probe probes) (\ys => go [] (concat xs ++ ys ++ founded)))
  where
    Entry : Type
    Entry = RefusalEntry
    column : Decl (envOf cs) KRelation -> QualName -> SqlIdent -> Outcome (PropKey, Wire)
    column r q l = case (case userName (identText l) of { IsUserName u => Grizzle.Check.Catalogue.column cs r u; NotUserName _ _ => Missing }) of
      Found c => mapOutcome (\w => (propKey (userNameText (Grizzle.Check.Catalogue.columnName cs c)), w)) (wireOf env [] (columnWireType cs c))
      Missing => ice (Missed (LookupMember MAttribute (SubjectRelation q)))
    entry : String -> SqlState -> Violation -> Grizzle.Plan.Statement.Stmt {r = rosterOf (envOf cs)} p ar -> Outcome Entry
    entry what s v st = andThen (probeKeys what st) (\pk => let l ::: ls = pk.keys in case relationNamed cs v.owner of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation v.owner)))
      Found r => andThen (column r v.owner l) (\c => mapOutcome (\cs' => (s, identText v.name, violatedId v.ref, c ::: cs'))
                   (traverseO (column r v.owner) ls)))
    keyCol : {0 r : Decl (envOf cs) KRelation} -> Column cs r -> Outcome (PropKey, Wire)
    keyCol c = mapOutcome (\w => (propKey (userNameText (Grizzle.Check.Catalogue.columnName cs c)), w)) (wireOf env [] (columnWireType cs c))
    -- An update or delete by key: its unheld keys (P0002) and its doubled keys (21000), each its own refusal under the
    -- key constraint, keyed by the relation's key columns.
    keyed : KeyedRefusals -> Outcome (List Entry)
    keyed rs = case relationNamed cs rs.missing.owner of
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation rs.missing.owner)))
      Found r => let MkNonEmpty k ks = primaryKey cs r in
        andThen (keyCol k) (\c => andThen (traverseO keyCol ks) (\cs' =>
          Done [ (checkSqlstate (KeyRefused KeyUnheld), identText rs.missing.name, "missing " ++ violatedId rs.missing.ref, c ::: cs')
               , (checkSqlstate (KeyRefused KeyTwice), identText rs.twice.name, "twice " ++ violatedId rs.twice.ref, c ::: cs') ]))
    replay : WriteAccess {r = rosterOf (envOf cs)} p ar -> Outcome (List Entry)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
    replay (InsertRows _ _ (ReplayIdentical pr) _) =
      mapOutcome (\e => [e]) (entry "a replayed insert's probe" (checkSqlstate KeyConflict) pr.violation pr.probe)
    replay (InsertRows _ _ (ReplaceByKey _ pr) _) =
      mapOutcome (\e => [e]) (entry "a put's input keys" (checkSqlstate KeyConflict) pr.violation pr.probe)
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    replay _ = Done []
    input : WriteAccess p -> Outcome (List Entry)
    input (InsertRows _ _ _ ccs) =
      traverseO (\cc => entry "an input check" (checkSqlstate CheckViolation) cc.violation cc.probe) ccs
    input _ = Done []
    one : PlannedStmt p -> Outcome (List Entry)
    one (CommitProbeOf v st) = mapOutcome (\e => [e]) (entry "a commit-time probe" (checkSqlstate CheckViolation) v st)
    one (GuardBeforeEffects v st) = mapOutcome (\e => [e]) (entry "a required row's guard" (checkSqlstate CheckViolation) v st)
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    replay (InsertRows _ _ (ReplayIdentical pr) _ _) =
      mapOutcome (\e => [e]) (entry "a replayed insert's probe" (checkSqlstate KeyConflict) pr.violation pr.probe)
    replay (InsertRows _ _ (ReplaceByKey _ pr) _ _) =
      mapOutcome (\e => [e]) (entry "a put's input keys" (checkSqlstate KeyConflict) pr.violation pr.probe)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    replay (UpdateByKey _ _ rs) = keyed rs
    replay (DeleteByKey _ rs) = keyed rs
    replay _ = Done []
    input : WriteAccess {r = rosterOf (envOf cs)} p ar -> Outcome (List Entry)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    input (InsertRows _ _ _ ccs) =
=======
    input (InsertRows _ _ _ ccs _) =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    input (InsertRows _ _ _ ccs _) =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    input (InsertRows _ _ _ ccs _) =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      traverseO (\cc => entry "an input check" (checkSqlstate CheckViolation) cc.violation cc.probe) ccs
    input _ = Done []
    probe : PlannedProbe {r = rosterOf (envOf cs)} p ar -> Outcome Entry
    probe pr = entry "a commit-time probe" (checkSqlstate CheckViolation) pr.violation pr.probe
    one : PlannedStmt {r = rosterOf (envOf cs)} p ar -> Outcome (List Entry)
    one (GuardBeforeEffects v st) = mapOutcome (\e => [e]) (entry "a required row's guard" (checkSqlstate CheckViolation) v st)
    one (AppendCheck _ v st) = mapOutcome (\e => [e]) (entry "a family's positions' check" (checkSqlstate CheckViolation) v st)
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
    one (ChangeStmt _ access _ checks) =
      andThen (traverseO (\c => entry "a foreign key's probe" (conditionSqlstate ForeignKeyViolation) c.probe.violation c.probe.probe) checks)
        (\fks => andThen (input access) (\ccs => mapOutcome (\rs => ccs ++ fks ++ rs) (replay access)))
    one _ = Done []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    go : List Entry -> List Entry -> Outcome (List (RefusalSpec k))
    go _ [] = Done []
    go seen (e@(s, n, i, ks) :: es) = case findFirst (\(_, m, _, _) => m == n) seen of
      Found (s', _, i', ks') => if s == s' && i == i' && map fst ks == map fst ks' then go seen es
                                else ice ("the constraint " ++ n ++ " is raised under two SQLSTATEs, identities or keys")
      Missing => mapOutcome (MkRefusalSpec s n i ks ViolatingFromDetail ::) (go (e :: seen) es)

||| A write function's signature as its lock statement reads it (Lower.Locks): each input by name, a scalar its `p__k`,
||| a relation input its field arrays, each its `p__k`, in its heading's order. No claim and no read before the lock
||| point is lowered yet: a lock key reading one is an internal error at the lock statement, never a weaker lock.
signatureOf : SqlNames -> List StmtParam -> Outcome Signature
signatureOf ns ps = mapOutcome (\ins => MkSignature ins [] (\_ => Missing) (sqlTypeOf ns) []) (andThen (runsOf ps) (go 1))
  where
    upTo : Nat -> List Nat
    upTo Z = []
    upTo (S j) = upTo j ++ [S j]
    tyOf : String -> String -> Outcome ScalarTy
    tyOf n f = case findFirst (\p => case p of { RowsField m a => m == n && a.attributeName == f; _ => False }) ps of
      Found (RowsField _ a) => Done a.attributeTy
      _ => ice ("the relation input " ++ n ++ " has no field " ++ f)
    scalarTy : String -> Outcome ScalarTy
    scalarTy n = case findFirst (\p => case p of { ScalarArg m _ => m == n; _ => False }) ps of
      Found (ScalarArg _ t) => Done t
      _ => ice ("the scalar input " ++ n ++ " is bound by no parameter")
    go : Bits32 -> List Bound -> Outcome (List (String, InputAt))
    go _ [] = Done []
    go k (BoundScalar n :: rest) =
      andThen (scalarTy n) (\t => mapOutcome ((n, ScalarParam (spell (ParamName k)) t) ::) (go (k + 1) rest))
    go k (BoundRun n (f ::: fs) :: rest) =
      andThen (traverseO (\(j, g) => mapOutcome (\t => (MkFieldSpec g t Caller, spell (ParamName (k + cast j)))) (tyOf n g))
                 (zip (0 :: upTo (length fs)) (f :: fs))) (\fields => case fields of
        [] => ice ("the relation input " ++ n ++ " has no field")
        (x :: xs) => mapOutcome ((n, RowsArrays (x ::: xs)) ::) (go (k + cast (S (length fs))) rest))

||| A planned write lowered: one SECURITY DEFINER function a principal (owned by its writer role, callable by its read
||| role alone), its parameters the write's (`$1..`, one array a relation input's field, the same in every statement),
||| its lock statement the installation's robust plan's for this very program (Lower.Locks.lockStatement, its proof
||| indexed by the plan and the write's own path, so another program's locks cannot be stated in it), its statements
||| the planner's in Analysis.Catalogue's order, its commit-time probes its checks, answering the commit mark
||| (`pg_current_xact_id()`); and the program calling it, `SELECT "<internals>".w__…($1, …)` under each principal's role.
lowerWrite : (cs : CheckedSchema) -> AdmittedPrograms cs -> WireEnv -> RootName -> DdlRoles -> {cat : Catalogue} -> (rp : RobustPlan cat) -> PlannedWrite v p cat rp
          -> Outcome (ProgramSpec, List (DbObject (InstallationLocks rp)))
lowerWrite cs admitted env root rs rp w =
  let ir = writeIR w
      path = (writeRef w).path
      ns = sqlNamesOf root env.codebook
      sts = writeStatements w in
  case (findFirst (\u => declAt (writeDecl u) == ir.at) (admittedWrites admitted), sts) of
    (Missing, _) => ice ("a write at " ++ printJsonPath ir.at ++ " has no update program declared there")
    (_, []) => ice ("the write " ++ path.declName.name ++ " has no statement")
    -- Each statement the lowering cannot take yet is refused at the write first (Neon, shop-v1 finding 3): its
    -- parameters, which may bind what no lowered statement binds, are read only of a write every statement of which
    -- is lowered.
    (Found u, s0 :: _) =>
      andThen (mapOutcome concat (traverseO (plStmtOf ir.at) (filter isBodyStmt sts))) (\body =>
      andThen (checksOf sts) (\checks =>
      let params = (stmtOfPlanned s0).params in
      if any (\s => map paramKey (stmtOfPlanned s).params /= map paramKey params) sts
        then ice ("the statements of " ++ path.declName.name ++ " bind different parameters")
        else
          andThen (inputOf cs env ir.at u.desc.params ir.params) (\members =>
          andThen (refusalsOf {k = length members} cs env sts) (\refusals =>
          andThen (fnParamsOf ns params) (\fps =>
          andThen (rootParamsOf members params) (\rps =>
          andThen (signatureOf ns params) (\sig =>
          andThen (case lockStatement rp (writeProgramIx w) sig of { Right l => Done l; Left e => Internal e }) (\lock =>
          andThen (traverseO (perRole params members rps fps body checks lock) (neToList (writeProofs w))) (\calls =>
            mapOutcome (\roles =>
              (MkProgramSpec path (writeRef w).digest path.declName.name members [] Columns varlenaMax
                 (WriteCase refusals) roles, map snd calls))
              (rolesMap (map fst calls)))))))))))
  where
    perRole : List StmtParam -> (members : List InputMember) -> List (RootParam (length members) WholeInput) -> List FnParam
           -> List PlStmt -> List CheckSpec -> LockStatement (InstallationLocks rp) (writeRef w).path
           -> WriteProof v (writeRef w) -> Outcome ((String, PreparedSpec (length members) WholeInput), DbObject (InstallationLocks rp))
    perRole params members rps fps body checks lock wp =
      let principal = writePrincipal wp in
      case rolesOf rs principal of
        Missing => ice ("the principal " ++ principal.declName.name ++ " has no grizzle role")
        Found (readRole, writerRole) =>
          case (decEq (length fps <= 100) True, guardsOf params) of
            (No _, _) => notYet (writeIR w).at "a write of more than 100 parameters"
            (_, Refused e) => Refused e
            (_, Internal e) => Internal e
            (Yes fits, Done guards) =>
              let fbody = MkFnBody [] guards [] lock body checks
                            (ReturnsValue (EFnCall (Catalog FnPgCurrentXactId) []) (TyBuiltin TXid8))
                  content = contentOf WriteFn (bytesFromUtf8 (declPathKey (writeRef w).path ++ "\n" ++ digestHex (writeRef w).digest ++ "\n"
                              ++ identText (roleIdent writerRole) ++ "\n"
                              ++ joinBy "," (map (\p => printType p.type) fps) ++ "\n" ++ printFnBody fbody))
                  name = spellIn (InternalsSchema root) (Content WriteFn content)
                  spec = MkFnSpec WriteFunction (writeRef w).path name fps fits fbody
                  call = mkStmt (selectOnly (SelectExpr (EFnCall (Installed name) (map EParam (natsBelow (length fps)))) DerivedLabel ::: []))
                           noAdvice (map (.type) fps) [MkColumn (identText name.name) (TyBuiltin TXid8)] in
              mapOutcome (\prepared => ((principal.declName.name, prepared), fnObject spec writerRole readRole))
                (preparedOf call members rps)
      where
        natsBelow : Nat -> List Nat
        natsBelow Z = []
        natsBelow (S k) = natsBelow k ++ [k]
    rolesMap : List (String, a) -> Outcome (TotalMap String a)
    rolesMap xs = Done (mapFromList xs)

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    go : List Entry -> List Entry -> Outcome (List (RefusalSpec ev k))
    go _ [] = Done []
    go seen (e@(s, n, i, ks) :: es) = case findFirst (\(_, _, j, _) => j == i) seen of
      Found (s', n', _, ks') => if s == s' && n == n' && map fst ks == map fst ks' then go seen es
                                else ice (Disagreed RefusalSpecsDisagree WholeInstallation)
      Missing => mapOutcome (MkRefusalSpec s n i ks ViolatingFromDetail ::) (go (e :: seen) es)

||| A type of the installation by its spelling: a built-in type by its own, a declared type by its declaration's name.
||| The one way back from a spelling, for the lock keys the analysis catalogue holds by their slot types' spellings
||| (Analysis.Catalogue's KeyTerm); a spelling the installation declares no type of is none.
typeOfSpelling : (e : SchemaEnv) -> TypeSpelling -> Lookup (ScalarTy (rosterOf e))
typeOfSpelling e t = case t of
  SpellBool => Found TyBool
  SpellInt2 => Found TyInt2
  SpellInt4 => Found TyInt4
  SpellInt8 => Found TyInt8
  SpellNatural => Found TyNatural
  SpellFloat4 => Found TyFloat4
  SpellFloat8 => Found TyFloat8
  SpellMoney => Found TyMoney
  SpellDate => Found TyDate
  SpellTimestamp => Found TyTimestamp
  SpellUuid => Found TyUuid
  SpellBytea => Found TyBytea
  SpellSha256 => Found TySha256
  SpellInet => Found TyInet
  SpellCidr => Found TyCidr
  SpellNumeric p => Found (TyNumeric p)
  SpellText => Found TyText
  SpellRange (RangeSpellBuiltin b) => Found (TyRange (RangeBuiltin b))
  SpellRange (RangeSpellRefined q b) => andThenLookup (slotNamed KRefinement q) (\d => mapLookup TyRange (rangeRefined (rosterOf e) d b))
  SpellVector d ok => Found (TyVector d ok)
  SpellSearch c => Found (TySearch c)
  SpellRefinement q => mapLookup TyRefinement (slotNamed KRefinement q)
  SpellSum q => mapLookup TySum (slotNamed KSum q)
  SpellEnum q _ => mapLookup TyEnum (slotNamed KEnum q)
  SpellSet q => mapLookup TySet (slotNamed KEnum q)
  SpellPattern m => Found (TyPattern m)
  where
    slotNamed : (k : SlotKind) -> QualName -> Lookup (Slot (rosterOf e) k)
    slotNamed k q = mapLookup (.declSlot) (findFirst (\d => declName e d == q) (declarations e k))
    andThenLookup : Lookup a -> (a -> Lookup b) -> Lookup b
    andThenLookup (Found x) f = f x
    andThenLookup Missing _ = Missing

||| A write function's signature as its lock statement reads it (Lower.Locks): each input by name, a scalar its `p_k`,
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| a relation input its field arrays, each its `p_k`, in its heading's order; a refinement type its checked base (a
=======
||| a relation input its row array `p_k` and its heading's attributes; a refinement type its checked base (a
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| a relation input its row array `p_k` and its heading's attributes; a refinement type its checked base (a
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| lock key over a refinement-typed column frames its base's value); every claim a principal holds, by its member, its
||| writer accessor (Ddl.Claims, the one a write function's owner executes) and its declared type, so a lock key a claim
||| pins (a learner's put whose child is the caller's `sub`) reads the claim's value; and the split reads filled before
||| the lock statement, each its columns' locals.
signatureOf : (cs : CheckedSchema) -> SqlNames -> List (Fin n, SentParam (rosterOf (envOf cs))) -> List (Nat, List1 (Attribute (rosterOf (envOf cs)), SqlIdent)) -> Outcome (Signature (rosterOf (envOf cs)))
signatureOf cs ns ps reads =
  mapOutcome (\ins => MkSignature ins (nubBy (\a, b => fst a == fst b) (map (\(c, _) => (claimMember c, (accessorName ns.root WriterClaims c, claimType c))) (heldBy cs))) (\d => refinementBaseTy cs (MkDecl d)) (typeOfSpelling (envOf cs)) (typeResolver cs).sumLayout
                         (spellerOf (rosterNames (envOf cs))) ns reads)
    (traverseO one (runsOf ps))
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    tyOf : String -> AttrName -> Outcome (ScalarTy (rosterOf (envOf cs)))
    tyOf n f = case findFirst (\(_, p) => case p of { (RowsField m a ** _) => m == n && a.attributeName == f; _ => False }) ps of
      Found (_, (RowsField _ a ** _)) => Done a.attributeTy
      _ => ice (Missed (LookupMember MField WholeInstallation))
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    scalarTy : String -> Outcome (ScalarTy (rosterOf (envOf cs)))
    scalarTy n = case findFirst (\(_, p) => case p of { (ScalarArg m _ ** _) => m == n; _ => False }) ps of
      Found (_, (ScalarArg _ t ** _)) => Done t
      _ => ice (Missed (LookupMember MParameter WholeInstallation))
    one : Bound (rosterOf (envOf cs)) -> Outcome (String, InputAt (rosterOf (envOf cs)))
    one (BoundScalar n v) = mapOutcome (\t => (n, ScalarParam v t)) (scalarTy n)
    one (BoundPage _) = ice (Missed (LookupMember MParameter WholeInstallation))
    one BoundParents = ice (Missed (LookupMember MParameter WholeInstallation))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    one (BoundRun n (f ::: fs)) =
      andThen (field f) (\x => mapOutcome (\xs => (n, RowsArrays (x ::: xs))) (traverseO field fs))
      where
        field : (AttrName, SqlIdent) -> Outcome (Attribute (rosterOf (envOf cs)), SqlIdent)
        field (g, v) = mapOutcome (\t => (MkAttribute g t, v)) (tyOf n g)

||| The founding after a change into a write-once group's member (Lower.Founding): its statements, run right after the
||| change's own, and its refusal, 23503 under the founding table's primary key, keyed by the member's lead columns
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| (the group's key, DETAIL's keys in the founding table's order). A change into any other relation founds nothing; one
||| whose group key no parameter, claim or input field gives is refused until its key's lowering is built.
foundingFor : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> {ar : Nat} -> (cs : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf cs)))} -> WireEnv (rosterOf (envOf cs)) -> RootName -> Signature (rosterOf (envOf cs)) -> DeclPath -> JsonPath
           -> List (Write.Change (rosterOf (envOf cs)) ls) -> PlannedStmt {r = rosterOf (envOf cs)} p ar -> Outcome (List (PlStmt (installationEvidence rp) ar), List RefusalEntry)
foundingFor cs env root sig path at changes (ChangeStmt i _ _ _) = case drop i changes of
  [] => ice (PastItsEnd MStatement (SubjectDecl path))
  c :: _ => case relationNamed cs (relRefName c.target) of
    Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation (relRefName c.target))))
    Found r => andThen (foundingOf cs c r) (\f => case f of
      FoundsNone => Done ([], [])
      FoundsUnbound _ => notYet at FoundingKeyUnbound
      FoundsAt g lead key => case (foundingNames cs g, foundingKeyColumns cs g) of
        (Found (l, n), Found cols) => case foundingStmts {rp} root sig (declName (envOf cs) g) l n cols key of
=======
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    one (BoundRows n v (a :: as)) = Done (n, RowsArray v (a ::: as))
    one (BoundRows _ _ []) = ice (Missed (LookupMember MField WholeInstallation))

||| The founding after a change into a write-once group's member (Lower.Founding): its statements, run right after the
||| change's own, and its refusal, 23503 under the founding table's primary key, keyed by the member's lead columns
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| (the group's key, DETAIL's keys in the founding table's order). Its keys are the rows the change added: their lead
||| columns' arrays (`added`, each AddedColumn local by relation and column, Plan.Catalogue's planWrites), which the
||| change's statement appends to as it returns them. A change into any other relation founds nothing.
foundingFor : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> {ar : Nat} -> (cs : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf cs)))} -> WireEnv (rosterOf (envOf cs)) -> RootName
           -> (added : List (QualName, AttrName, SqlIdent)) -> DeclPath
           -> List (Write.Change (rosterOf (envOf cs)) ls) -> PlannedStmt {r = rosterOf (envOf cs)} p ar -> Outcome (List (PlStmt (installationEvidence rp) ar), List RefusalEntry)
foundingFor cs env root added path changes (ChangeStmt i _ _ _) = case drop i changes of
  [] => ice (PastItsEnd MStatement (SubjectDecl path))
  c :: _ => case relationNamed cs (relRefName c.target) of
    Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation (relRefName c.target))))
    Found r => case foundingOf cs r of
      FoundsNone => Done ([], [])
      FoundsAt g lead => case (foundingNames cs g, foundingKeyColumns cs g, eachAdded c lead) of
        (Found (l, n), Found cols, Found arrays) => case foundingStmts {rp} (declName (envOf cs) g) root l n cols arrays of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          Left e => Internal e
          Right stmts =>
            let q = declName (envOf cs) g in
            mapOutcome (\ws => (stmts, [(SqlForeignKeyViolation, identText (spell (FoundingKey l n)), "founded " ++ q.schema.schemaText ++ "." ++ q.name, ws)]))
              (andThen (wire (neHead lead)) (\w => mapOutcome (w :::) (traverseO wire (neTail lead))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        _ => ice (Missed (LookupDecl (declPath (envOf cs) g))))
  where
    wire : {0 r : Decl (envOf cs) KRelation} -> Column cs r -> Outcome (PropKey, Wire)
    wire col = mapOutcome (\w => (propKey (userNameText (Grizzle.Check.Catalogue.columnName cs col)), w)) (wireOf env [] (columnWireType cs col))
foundingFor _ _ _ _ _ _ _ _ = Done ([], [])
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        (_, _, Missing) => ice (Missed (LookupMember MParameter (SubjectRelation (relRefName c.target))))
        _ => ice (Missed (LookupDecl (declPath (envOf cs) g)))
  where
    wire : {0 r : Decl (envOf cs) KRelation} -> Column cs r -> Outcome (PropKey, Wire)
    wire col = mapOutcome (\w => (propKey (userNameText (Grizzle.Check.Catalogue.columnName cs col)), w)) (wireOf env [] (columnWireType cs col))
    -- a lead column's captured array beside the member's column
    addedAt : Write.Change (rosterOf (envOf cs)) ls -> {0 r : Decl (envOf cs) KRelation} -> Column cs r -> Lookup (SqlIdent, SqlIdent)
    addedAt c col = case indexList (columnPos col) c.targetHeading.attributes of
      Found a => mapLookup (\(_, _, v) => (v, spell (attrColumn a.attributeName)))
                   (findFirst (\(q, x, _) => andB (q == relRefName c.target) (x == a.attributeName)) added)
      Missing => Missing
    -- each lead column's, where every one is captured
    eachAdded : Write.Change (rosterOf (envOf cs)) ls -> {0 r : Decl (envOf cs) KRelation} -> NonEmpty (Column cs r) -> Lookup (NonEmpty (SqlIdent, SqlIdent))
    eachAdded c (MkNonEmpty x xs) = case (addedAt c x, rest xs) of
        (Found y, Found ys) => Found (MkNonEmpty y ys)
        _ => Missing
      where
        rest : List (Column cs r) -> Lookup (List (SqlIdent, SqlIdent))
        rest [] = Found []
        rest (z :: zs) = case (addedAt c z, rest zs) of
          (Found y, Found ys) => Found (y :: ys)
          _ => Missing
foundingFor _ _ _ _ _ _ _ = Done ([], [])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A write's lock footprint as its caller packs a batch: the analysis's (Analysis.LockId.footprintOf) over its relation
||| inputs, each by its index among the inputs. A split read's rows are no caller's to know: the function's lock
||| statement admits them (GZ005), so the contract states none.
callFootprintOf : DeclPath -> (ms : List InputMember) -> ProgramFootprint -> Outcome (CallFootprint (length ms))
callFootprintOf path ms fp =
  let (fixed, scaled) = footprintParts fp in
  mapOutcome (MkCallFootprint fixed . concat) (traverseO one scaled)
  where
    indexOf : PropKey -> (xs : List InputMember) -> Lookup (Fin (length xs))
    indexOf _ [] = Missing
    indexOf n (m :: rest) = if memberName m == n then Found FZ else mapLookup FS (indexOf n rest)

    one : (Source, Nat) -> Outcome (List (Fin (length ms), Nat))
    one (ReadRows _, _) = Done []
    one (InputRows name, n) = case indexOf (propKey name) ms of
      Found i => Done [(i, n)]
      Missing => ice (Missed (LookupMember MParameter (SubjectDecl path)))

||| A load program's laws, built before the installation's index plan, whose demands their probes are: its stages
||| (Lower.LoadStage), its laws (Lower.LoadLaws' programLaws) and its law statements' cores (loadLawCores).
public export
record LoadPlan (cs : CheckedSchema) where
  constructor MkLoadPlan
  path : DeclPath
  stages : LoadStages (rosterOf (envOf cs))
  program : LoadProgram (rosterOf (envOf cs))
  cores : LawCores cs

||| Every load's law probes' demands, in the loads' order: the demands the installation's index plan holds for them.
export
loadsDemands : List (LoadPlan cs) -> List (SeekDemand cs)
loadsDemands [] = []
loadsDemands (l :: ls) = lawDemands l.cores ++ loadsDemands ls

||| A load with its law probes' seeks in the installation's index plan `ip`.
public export
record LoadSeeks (cs : CheckedSchema) (ip : IndexPlan cs) where
  constructor MkLoadSeeks
  load : LoadPlan cs
  seeks : Seeks ip (lawDemands load.cores)

||| Each load with its own seeks, split off the plan's answer to loadsDemands in order.
export
loadSeeksOf : (ls : List (LoadPlan cs)) -> Seeks ip (loadsDemands ls) -> List (LoadSeeks cs ip)
loadSeeksOf [] _ = []
loadSeeksOf (l :: ls) ss = let (mine, rest) = splitSeeks {xs = lawDemands l.cores} ss in MkLoadSeeks l mine :: loadSeeksOf ls rest

||| Every load program of an installation (an update program in mode "load") with its laws, before its index plan: its
||| stages typed by the installation's types' objects, its laws over the set-wise checks in the per-call write's order.
export
loadPlansOf : (ls : LogicalSet) -> Codebook -> Spelling (SetRoster ls) -> Outcome (List (LoadPlan (schemaOf ls)))
loadPlansOf ls cb sp =
  andThen (typeObjects (schemaOf ls) cb sp.catalogue) $ \types =>
  andThen (orderedChecks (schemaOf ls)) $ \checks =>
  gatherAll (one types checks) (loadWrites (logicalPrograms ls))
  where
    loadWrites : List (LogicalProgram (SetRoster ls)) -> List (WriteIR (SetRoster ls))
    loadWrites [] = []
    loadWrites (WriteLogical w :: ps) = case w.mode of
      LoadMode => w :: loadWrites ps
      CallMode => loadWrites ps
    loadWrites (ReadLogical _ :: ps) = loadWrites ps
    one : TypeObjects -> List (SetWiseCheck (schemaOf ls)) -> WriteIR (SetRoster ls) -> Outcome (LoadPlan (schemaOf ls))
    one types checks w =
      andThen (loadStagesOf (schemaOf ls) sp.catalogue types w) $ \stages =>
      andThen (programLaws ls sp.catalogue checks w) $ \prog =>
      mapOutcome (MkLoadPlan w.path stages prog) (loadLawCores (schemaOf ls) stages.stages types.domains prog)

||| One principal's write function as its program uses it: the program's call of it, its object, its content and name
||| (what a load's apply function calls) and the principal's writer and read roles.
record RoleWrite (0 ev : Evidence) (k : Nat) where
  constructor MkRoleWrite
  principal : String
  call : PreparedSpec ev k WholeInput
  object : DbObject ev
  content : ContentName
  name : QualIdent
  writer : RoleRef WriterRole
  reader : RoleRef ReadRole

||| A write's commit-time law judge as the installation's objects need it: the function, each relation its probe reads, and
||| the writer roles calling it (each needs USAGE on the internals schema holding it).
record JudgedFn where
  constructor MkJudgedFn
  function : FunctionObj
  reads : List QualName
  ||| The relations whose rows its probe locks (a lock CTE, FOR SHARE or FOR KEY SHARE): PostgreSQL takes a row lock
  ||| only for a role holding UPDATE on a column of the table, under its UPDATE policies.
  locks : List QualName
  callers : List (RoleRef WriterRole)

-- A list of a vector's elements with the proof its length is the vector's.
listOfVect : Vect n a -> (xs : List a ** length xs = n)
listOfVect [] = ([] ** Refl)
listOfVect (x :: v) = let (xs ** prf) = listOfVect v in (x :: xs ** cong S prf)

||| Each commit-time probe of a write as its law's judge (Ddl.Function.mintJudge): a function of the body's parameters
||| (each `$k` of the probe as the write binds it: a sent argument's type, a split read's local's), owned by the internals
||| role, reading every row of what the probe reads whatever the writer's view, answering the violating keys' texts; and
||| the write's check calling it over its own parameters, refusing those keys with the law's SQLSTATE (23514) and name.
||| No writer holds a grant for a law: the judge's reads are the internals role's (maintenanceObjects). A probe reading
||| no relation (a tuple law over the sent rows alone) reads nothing a view could hide, so the function runs it itself.
judgesOf : {ar, args : Nat} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> RootName -> AdviceMode -> JsonPath
        -> (writers : List (RoleRef WriterRole)) -> Vect ar (BodyParam args) -> Vect args FnParam
        -> List (PlannedProbe {r} p ar) -> Outcome (List (FnCheck (installationEvidence rp) ar, List JudgedFn))
judgesOf root advice at writers binds fps probes = traverseO one probes
  where
    owner : RoleRef InternalsRole
    owner = roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ())
    param : (Fin ar, BodyParam args) -> FnParam
    param (k, FromArg i) = MkFnParam (spell (ParamName (cast (S (finToNat k))))) (index i fps).type
    param (k, FromLocal ty) = MkFnParam (spell (ParamName (cast (S (finToNat k))))) ty
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- the judge's parameters: each body parameter it binds, at its type
    judgeParams : List (Fin ar) -> List FnParam
    judgeParams [] = []
    judgeParams (k :: ks) = param (k, index k binds) :: judgeParams ks
    judgeParamsLength : (ks : List (Fin ar)) -> length (judgeParams ks) = length ks
    judgeParamsLength [] = Refl
    judgeParamsLength (_ :: ks) = cong S (judgeParamsLength ks)
    -- the judge's parameters beside its statement over them
    judged : (ks : List (Fin ar)) -> SelectStmt (length ks) -> (ps : List FnParam ** SelectStmt (length ps))
    judged ks v = (judgeParams ks ** replace {p = SelectStmt} (sym (judgeParamsLength ks)) v)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    readsOf : PlannedProbe {r} p ar -> List QualName
    readsOf pr = nub (concatMap (\o => case o.owner of { OwnRelation q _ => [q]; _ => [] }) pr.probe.occurrences)
    locksOf : PlannedProbe {r} p ar -> List QualName
    locksOf pr = nub (concatMap (\o => case (o.owner, o.lock) of
                                         (_, Unlocked) => []
                                         (OwnRelation q _, _) => [q]
                                         _ => []) pr.probe.occurrences)
    one : PlannedProbe {r} p ar -> Outcome (FnCheck (installationEvidence rp) ar, List JudgedFn)
    one pr = andThen (probeKeys "a commit-time probe" pr.probe) $ \pk => case readsOf pr of
     [] => Done (RunCheck (MkCheckSpec CheckViolation pr.violation.name pk.keys pk.query (byPlan pk.planned pk.byPlan)), [])
     reads =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      let (ps ** prf) = listOfVect (map param (zip (Data.Vect.allFins ar) binds))
          v = replace {p = SelectStmt} (sym prf) pk.query
          content = contentOf JudgeFn (bytesFromUtf8 (render (judgeSql pk.query pr.probe.advice pk.keys) ++ "\n"
                      ++ joinBy "," (map (\q => printType q.type) ps)))
          name = spellIn (InternalsSchema root) (Content JudgeFn content)
          call = EFnCall (Installed (Named name)) (map EParam (toList (Data.Vect.allFins ar))) in
      case decEq (length ps + 0 <= 100) True of
        No _ => notYet at WriteOverParameterLimit
        Yes fits => Done (JudgeCheck CheckViolation pr.violation.name call,
                          [MkJudgedFn (mintJudge name ps fits owner v pr.probe.advice pk.keys writers advice) reads (locksOf pr) writers])
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      -- the judge binds exactly the parameters its probe reads (Sql.Reparam), each at its place among them, so its arity
      -- is its own statement's, never its write's
      let used = paramsUsed pk.query in
      case reparamSelect used pk.query of
        Nothing => ice (Missed (LookupMember MParameter WholeInstallation))
        Just v0 =>
          let (ps ** v) = judged used v0 in
          case decEq (length ps + 0 <= 100) True of
            No _ => notYet at WriteOverParameterLimit
            Yes fits =>
              let content = contentOf JudgeFn (bytesFromUtf8 (render (judgeSql v0 pr.probe.advice pk.keys) ++ "\n"
                              ++ joinBy "," (map (\q => printType q.type) ps)))
                  name = spellIn (InternalsSchema root) (Content JudgeFn content)
                  call = EFnCall (Installed (Named name)) (map EParam used) in
              Done (JudgeCheck CheckViolation pr.violation.name call,
                    [MkJudgedFn (mintJudge name ps fits owner v pr.probe.advice pk.keys writers advice) reads (locksOf pr) writers])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A planned write lowered: one SECURITY DEFINER function a principal (owned by its writer role, callable by its read
||| role alone), its parameters the ones its caller sends (`p_k` for the statements' `$k`, one array a relation
||| input's field, the same in every statement), each split read's columns locals it fills itself (one statement a split
||| read, before the lock statement where the plan's lock point is right after the split reads, else as the first
||| statements after it), its lock statement the installation's robust plan's for this very program
||| (Lower.Locks.lockStatement, its proof indexed by the plan and the write's own path, so another program's locks
||| cannot be stated in it), its statements the planner's in Analysis.Catalogue's order, its commit-time probes its
||| checks, then its read-backs (each its planned SELECT run in the function, its rows' columns gathered into OUT arrays),
||| answering one row of OUT parameters, the commit mark (`pg_current_xact_id()`) then the read-backs' arrays; and the
||| program calling it, `SELECT * FROM "<internals>".w__…($1, …) AS __c` under each principal's role, binding the sent
||| parameters alone.
lowerWrite : (cs : CheckedSchema) -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {p : IndexPlan cs} -> AdmittedPrograms cs -> WireEnv (rosterOf (envOf cs)) -> RootName -> CatalogRender (rosterOf (envOf cs)) -> SchemaObjects
          -> IndexNames p.indexes -> List (LoadSeeks cs p) -> DdlRoles -> AdviceMode -> {cat : Catalogue} -> (rp : RobustPlan cat) -> PlannedWrite {r = rosterOf (envOf cs)} v p cat rp
          -> Outcome (ProgramSpec (installationEvidence rp), List (DbObject (installationEvidence rp)), List JudgedFn)
lowerWrite cs admitted env root cr objs names loads rs advice rp w =
  let ir = writeIR w
      path = (writeRef w).path
      ns = sqlNamesOf root env.codebook
      sts = writeStatements w
      probes = writeProbes w
      sent = sentOf (writeParams w) in
  -- outcome arms are checked and planned; their in-function evaluation is not lowered yet, so a program stating them is
  -- refused, never served without its outcome
  andThen (case writeArms w of { [] => Done (); (_ :: _) => notYet (ir.at ++ [AtKey "outcome", AtIndex 0]) WriteOutcome }) $ \_ =>
  case (findFirst (\u => declAt (envOf cs) (writeDecl u) == ir.at) (admittedWrites admitted), sts) of
    (Missing, _) => ice (Missed (LookupDecl path))
    (_, []) => ice (WasEmpty (EmptyOf MStatement) (SubjectDecl path))
    -- Each statement the lowering cannot take yet is refused at the write first (Neon, shop-v1 finding 3): its
    -- parameters, which may bind what no lowered statement binds, are read only of a write every statement of which
    -- is lowered.
    (Found u, _ :: _) =>
      andThen (traverseO (\st => withinLimits ir.at (stmtOfBody st.sql))
                 (map (.stmt) (writeSplitReads w) ++ map stmtOfPlanned sts ++ map (.probe) probes)) (\_ =>
      andThen (traverseO (\b => withinLimits ir.at (StmtSelect b.statement)) (writeReadBacks w)) (\_ =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      -- a founding's keys are read off the write's inputs alone (Analysis.Catalogue.foundingOf), so its signature holds no
      -- split read
      andThen (signatureOf cs ns sent []) (\inputs =>
      andThen (traverseO (\st => andThen (captureFor st) (\cap => andThen (plStmtOf ir.at cap st) (\own =>
                 mapOutcome (\(fs, es) => (changeOf st, own ++ fs, es)) (foundingFor {rp} cs env root inputs path ir.at (writeChanges ir) st)))) sts) (\parts =>
      andThen (checksOf sts) (\runChecks =>
      andThen (traverseO (gateSqlOf {ar = length (writeParams w)} root cr WriterClaims ir.at) ir.gates) (\gates =>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      -- a founding's keys are the rows its change added, read off the arrays the change's statement appends them to
      andThen (traverseO (\st => andThen (captureFor st) (\cap => andThen (plStmtOf ir.at cap st) (\own =>
                 mapOutcome (\(fs, es) => (changeOf st, own ++ fs, es)) (foundingFor {rp} cs env root addedArrays path (writeChanges ir) st)))) sts) (\parts =>
      andThen (checksOf sts) (\runChecks =>
      andThen (traverseO (gateSqlOf {ar = length (writeParams w)} root cr WriterClaims ir.at) ir.gates) (\gates =>
      andThen (admissionOf root cr ir.at ir.gates) (\adm =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
          andThen (inputOf env ir.at (writeParamWires u)) (\members =>
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          andThen (inputOf env ir.at (writeParamWires u)) (\members =>
          -- ROW-ABI's arity law: a write function takes one parameter per member of its input, a scalar or a relation
          -- input alike, never one per field, so its arity is its input's width whatever its headings hold
          andThen (case ir.mode of
                     CallMode => if length sent == length members then Done ()
                                 else ice (LengthsDiffer PairStatementParameters (SubjectDecl path))
                     LoadMode => Done ()) (\_ =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          andThen (backsOf 1 (zip (writeReadBacks w) (writeReadBackWires u))) (\answered =>
          let backs = map snd answered
              outs = map fst answered in
          andThen (refusalsOf {k = length members} cs env sts probes (concatMap (\(_, _, es) => es) parts)) (\refusals =>
          andThen (bindsOf env.speller ns (writeParams w) sent) (\binds =>
          andThen (fillsOf {rp} (writeParams w) (writeSplitReads w)) (\(fills, filled) =>
          -- Each fill tagged by the stratum of the change it feeds: the first stratum's lead the function, a later
          -- stratum's run right before that stratum's first statement, after every statement of the strata before it.
          let tagged = zip (map (\s => stratumOfFill s.feeds) (writeSplitReads w)) (zip fills filled)
              leading = map snd (filter (\(k, _) => k == 0) tagged)
              later = map (\(k, (f, _)) => (k, f)) (filter (\(k, _) => k > 0) tagged)
              body = placed 0 later (map (\(c, ps, _) => (c, ps)) parts) in
          -- The leading fills run before the lock statement where the plan locks right after them (a lock key may
          -- read their rows), else first after it.
          andThen (case lockPlacementOf rp (writeProgramIx w) of
                     AfterSplitReads n => if n == length leading then Done (map fst leading, map snd leading, body)
                                          else ice (LengthsDiffer PairSplitReads (SubjectDecl path))
                     BeforeFirstStatement => Done ([], [], map (PlFill . fst) leading ++ body)) (\(before, reads, stmts) =>
          andThen (rootParamsOf members wholeRoot sent) (\rps =>
          andThen (signatureOf cs ns sent reads) (\sig =>
          andThen (case lockStatement rp (writeProgramIx w) sig of { Right l => Done l; Left e => Internal e }) (\lock =>
          andThen (case footprintOf rp (writeProgramIx w) of
                     Right fp => callFootprintOf path members fp
                     Left _ => ice (Rejected KeyFromMixedSources (SubjectDecl path))) (\footprint =>
          andThen (judgesOf root advice ir.at writers binds (fnParamsOf env.speller ns sent) probes) (\judged =>
          let checks = map RunCheck runChecks ++ map fst judged in
          andThen (traverseO (perRole members rps (fnParamsOf env.speller ns sent) binds gates before stmts checks outs lock) (neToList (writeProofs w))) (\calls =>
            case ir.mode of
              CallMode =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                mapOutcome (\roles =>
                  (MkProgramSpec path (writeRef w).digest path.declName.name members
                     (map (\b => (b.readKey, Array (Record b.output))) backs) Columns varlenaMax
                     (WriteCase refusals backs footprint) roles Ungated, map (.object) calls, concatMap snd judged))
                  (rolesMap (map (\c => (c.principal, c.call)) calls))
              LoadMode => mapOutcome (\(s, os) => (s, os, concatMap snd judged)) (loadOf members refusals footprint calls)))))))))))))))))))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                -- each expected conflict: its key's name as the DDL mints it, and its arm
                andThen (traverseO (\e => mapOutcome (\n => MkExpectedArmSpec n (armTagName e.arm))
                                     (constraintIdent cs (MkDecl e.constraint))) ir.expected) (\arms =>
                mapOutcome (\roles =>
                  (MkProgramSpec path (writeRef w).digest path.declName.name members
                     (map (\b => (b.readKey, Array (Record b.output))) backs) Columns varlenaMax
                     (WriteCase refusals backs footprint arms) roles Ungated adm, map (.object) calls, concatMap snd judged))
                  (rolesMap (map (\c => (c.principal, c.call)) calls)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
              LoadMode => mapOutcome (\(s, os) => (s, os, concatMap snd judged)) (loadOf members refusals footprint calls adm)))))))))))))))))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              LoadMode => mapOutcome (\(s, os) => (s, os, concatMap snd judged)) (loadOf members refusals footprint calls adm))))))))))))))))))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              LoadMode => mapOutcome (\(s, os) => (s, os, concatMap snd judged)) (loadOf members refusals footprint calls adm))))))))))))))))))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    -- the writer roles of the principals the write serves: the callers of its judges
    writers : List (RoleRef WriterRole)
    writers = nubBy (\a, b => roleIdent a == roleIdent b)
                (concatMap (\wp => case rolesOf rs (writePrincipal wp) of { Found (_, wr) => [wr]; Missing => [] }) (neToList (writeProofs w)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- Each AddedColumn local of the write, by relation and column (a founding reads its change's added lead here).
    addedArrays : List (QualName, AttrName, SqlIdent)
    addedArrays = concatMap (\(k, x) => case x of { AddedColumn q a => [(q, a.attributeName, paramIdent k)]; _ => [] })
                    (toList (indexedV (writeParams w)))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- The change index where each stratum after the first starts, in order.
    starts : List Nat
    starts = case (writeIR w).strata of
      [] => []
      (st :: sts) => from (length (stratumChanges st)) sts
      where
        from : Nat -> List (Stratum (rosterOf (envOf cs)) (writeIR w).letEnv) -> List Nat
        from _ [] = []
        from n (s :: ss) = n :: from (n + length (stratumChanges s)) ss

    -- The stratum of change c: how many strata after the first start at or before it.
    stratumOfChange : List Nat -> Nat -> Nat
    stratumOfChange ss c = length (filter (\s => s <= c) ss)

    -- The stratum a fill runs at the start of: its let's, or its change's.
    stratumOfFill : SplitFeeds -> Nat
    stratumOfFill (FeedsChange i) = stratumOfChange starts i
    stratumOfFill (FillsLet k) = foldr (\(j, l), acc => if j == k then l.letStratum else acc) 0 (zip [0 .. letCount (writeIR w).lets] (letsInOrder (writeIR w).lets))

    -- The statement a change index stands under, where a planned statement is a change's.
    changeOf : PlannedStmt {r = rosterOf (envOf cs)} p (length (writeParams w)) -> List Nat
    changeOf (ChangeStmt i _ _ _) = [i]
    changeOf (AppendRun i _) = [i]
    changeOf (AppendCheck i _ _) = [i]
    changeOf (GuardBeforeEffects _ _) = []
    changeOf (MaintainCall _ _) = []

    -- The body: each statement's parts in order, each later stratum's fills placed right before the first statement of
    -- a change of that stratum (or one after it), so that stratum's changes read what the strata before it wrote. A
    -- fill no statement follows (none: every stratum has a change) closes the body, read for nothing.
    placed : Nat -> List (Nat, SplitFill (installationEvidence rp) (length (writeParams w)))
          -> List (List Nat, List (PlStmt (installationEvidence rp) (length (writeParams w))))
          -> List (PlStmt (installationEvidence rp) (length (writeParams w)))
    placed _ fills [] = map (PlFill . snd) fills
    placed k fills ((cs', ps) :: rest) =
      let k' = foldl max k (map (stratumOfChange starts) cs')
          now = filter (\(j, _) => j <= k') fills
          after = filter (\(j, _) => j > k') fills in
      map (PlFill . snd) now ++ ps ++ placed k' after rest

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    -- The capture of a planned statement: a change whose statement returns rows (an insert a read-back reads the added
    -- tuples of, Plan.Catalogue's planInsert) appends each returned column to its relation's AddedColumn local, in the
    -- heading's order, the RETURNING list's; every other statement keeps nothing.
    captureFor : PlannedStmt {r = rosterOf (envOf cs)} p (length (writeParams w)) -> Outcome Capture
    captureFor (ChangeStmt n _ st _) = case (returnedLabels st.sql, indexList n (writeChanges (writeIR w))) of
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- The capture of a planned statement: a change whose statement answers its added rows (an insert a read-back reads
    -- the added tuples of, Plan.Catalogue's planInsert, its InsertRows' `added` labels) appends each answered column to
    -- its relation's AddedColumn local, in the heading's order; every other statement keeps nothing.
    captureFor : PlannedStmt {r = rosterOf (envOf cs)} p (length (writeParams w)) -> Outcome Capture
    captureFor (ChangeStmt n access _ _) = case (addedOf access, indexList n (writeChanges (writeIR w))) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      ([], _) => Done NoCapture
      (l :: ls, Found c) =>
        let q = relRefName c.target
            vs = concatMap (\(k, x) => case x of { AddedColumn q' _ => if q' == q then [paramIdent k] else []; _ => [] })
                   (toList (indexedV (writeParams w))) in
        case zip (l :: ls) vs of
          (x :: xs) => if length vs == length (l :: ls) then Done (AppendColumns (x ::: xs))
                       else ice (LengthsDiffer PairStatementParameters (SubjectDecl (writeRef w).path))
          [] => ice (LengthsDiffer PairStatementParameters (SubjectDecl (writeRef w).path))
      (_ :: _, Missing) => ice (LengthsDiffer PairChanges (SubjectDecl (writeRef w).path))
      where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        returnedLabels : {0 ar' : Nat} -> SqlBody ar' -> List SqlIdent
        returnedLabels (BodyInsert (MkInsertStmt _ _ _ _ _ _ (ReturningRows is))) =
          concatMap (\i => case i of { SelectExpr _ (Labelled x) => [x]; _ => [] }) (forget is)
        returnedLabels _ = []
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        addedOf : WriteAccess {r = rosterOf (envOf cs)} p ar' -> List SqlIdent
        addedOf (InsertRows _ _ _ _ added) = added
        addedOf (UpdateByKey _ _ _) = []
        addedOf (DeleteByKey _ _) = []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    captureFor _ = Done NoCapture

    -- The labels of a SELECT's select list (its first arm's, a union's arms all one heading).
    selectLabels : {0 ar' : Nat} -> SelectStmt ar' -> Outcome (List SqlIdent)
    selectLabels (MkSelectStmt _ (BodySingle c) _ _ _) = coreLabels c
      where
        coreLabels : SelectCore ar' -> Outcome (List SqlIdent)
        coreLabels (MkSelectCore _ items _ _ _ _) = traverseO (\i => case i of
          SelectExpr _ (Labelled x) => Done x
          _ => ice (Unproduced ShapeNotProjecting (SubjectDecl (writeRef w).path))) (forget items)
    selectLabels (MkSelectStmt _ (BodyUnion _ c _) _ _ _) = coreLabels c
      where
        coreLabels : SelectCore ar' -> Outcome (List SqlIdent)
        coreLabels (MkSelectCore _ items _ _ _ _) = traverseO (\i => case i of
          SelectExpr _ (Labelled x) => Done x
          _ => ice (Unproduced ShapeNotProjecting (SubjectDecl (writeRef w).path))) (forget items)

    -- Each read-back the function answers, its OUT parameters numbered from `k` on (`o_0` is the commit mark): its
    -- SELECT's columns, each its label, its OUT array and its element type, and its rows' wires as the module decodes
    -- them from those arrays, from its result's wire facts recorded at admission. A column of an array type has no
    -- array of its own (PostgreSQL holds no array of arrays): refused until a read-back answers it another way.
    backsOf : Bits32 -> List (PlannedReadBack {r = rosterOf (envOf cs)} p (length (writeParams w)), List (Attribute (rosterOf (envOf cs)), WireFacts))
           -> Outcome (List (BackOut (installationEvidence rp) (length (writeParams w)), ReadBackSpec))
    backsOf _ [] = Done []
    backsOf k ((rb, facts) :: rest) =
      let ns = sqlNamesOf root env.codebook
          at = (writeIR w).at in
      andThen (headingWires env at facts) (\outs =>
      andThen (selectLabels rb.statement) (\labels =>
      andThen (traverseO (\a => case sqlTypeOf env.speller ns a.attributeTy of
                                  TyArray _ => notYet at ArrayColumnReadBack
                                  t => Done t) rb.head.attributes) (\tys =>
      case zip3 labels (map (\j => spell (OutColumn (k + cast j))) [0 .. length tys]) tys of
        (c :: more) =>
          if length labels /= length tys then ice (LengthsDiffer PairStatementParameters (SubjectDecl (writeRef w).path))
          else mapOutcome (\bs => (MkBackOut rb.statement (byPlan rb.advice rb.advised) (c ::: more), MkReadBackSpec (propKey (userNameText rb.name)) outs) :: bs)
                 (backsOf (k + cast (length tys)) rest)
        [] => ice (WasEmpty (EmptyOf MColumn) (SubjectDecl (writeRef w).path)))))

    perRole : {args : Nat} -> (members : List InputMember) -> List (RootParam (length members) WholeInput)
           -> Vect args FnParam -> Vect (length (writeParams w)) (BodyParam args)
           -> List (SqlExpr (length (writeParams w)) NotNull) -> List (SplitFill (installationEvidence rp) (length (writeParams w)))
           -> List (PlStmt (installationEvidence rp) (length (writeParams w)))
           -> List (FnCheck (installationEvidence rp) (length (writeParams w)))
           -> List (BackOut (installationEvidence rp) (length (writeParams w)))
           -> LockStatement (installationEvidence rp) (writeRef w).path
           -> WriteProof v (writeRef w) -> Outcome (RoleWrite (installationEvidence rp) (length members))
    perRole members rps fps binds gates before body checks outs lock wp =
      let principal = writePrincipal wp in
      case rolesOf rs principal of
        Missing => ice (Missed (LookupMember MPrincipal (SubjectDecl principal)))
        Found (readRole, writerRole) =>
          case decEq (args <= 100) True of
            No _ => notYet (writeIR w).at WriteOverParameterLimit
            Yes fits =>
              let fbody = MkFnBody [] gates (guardsOf (sentOf (writeParams w))) (patternsOf (sentOf (writeParams w))) before lock body checks (ReturnsOut outs)
                  content = contentOf WriteFn (bytesFromUtf8 (declPathKey (writeRef w).path ++ "\n" ++ digestHex (writeRef w).digest ++ "\n"
                              ++ identText (roleIdent writerRole) ++ "\n"
                              ++ joinBy "," (toList (map (\p => printType p.type) fps)) ++ "\n"
                              ++ joinBy "," (map (\(_, t) => printType t) (forget (fnColumns fbody))) ++ "\n" ++ printFnBody binds fbody))
                  name = spellIn (InternalsSchema root) (Content WriteFn content)
                  spec = MkFnSpec WriteFunction (writeRef w).path name fps fits binds fbody
                  call = internalCallStmt root (Content WriteFn content) (map (.type) fps) (map (\(v, t) => MkColumn (identText v) t) (forget (fnColumns fbody))) in
              mapOutcome (\prepared => MkRoleWrite principal.declName.name prepared (fnObject spec writerRole readRole advice) content name writerRole readRole)
                (preparedOf call members rps)

    -- A gate's SQL in the write function: its claims the writer side's accessors (the function copied the
    -- prologue's claims into grizzle_w.claims first), its literals the catalogue's. A gate's context is empty, so it
    -- names no column; a parameter is not read by a gate yet.
    rolesMap : List (String, a) -> Outcome (TotalMap String a)
    rolesMap xs = Done (mapFromList xs)

    -- Each stage's COPY, of the relation input of its parameter.
    copiesOf : (members : List InputMember) -> List (InputStage (rosterOf (envOf cs))) -> List StagingTableCopy -> Outcome (List (CopySpec (length members)))
    copiesOf ms (i :: is) (c :: cs') = case memberAt ms i.param of
      Found k => mapOutcome (MkCopySpec c k ::) (copiesOf ms is cs')
      Missing => ice (Missed (LookupMember MParameter (SubjectDecl (writeRef w).path)))
    copiesOf _ [] [] = Done []
    copiesOf _ _ _ = ice (LengthsDiffer PairCopyColumns (SubjectDecl (writeRef w).path))

    -- One principal's apply function, calling its write function, and the program's call of it.
    applyOf : (members : List InputMember) -> List (SqlExpr 0 NotNull) -> LockStatement (installationEvidence rp) (writeRef w).path
           -> AdvisedPass (installationEvidence rp) -> List (SqlExpr 0 NotNull) -> RoleWrite (installationEvidence rp) (length members)
           -> Outcome ((String, ApplyCall (installationEvidence rp)), DbObject (installationEvidence rp))
    applyOf members gates lock advised args rw =
      andThen (applyBody gates lock advised (Installed (Internals root (Content WriteFn rw.content))) args) $ \body =>
      let fn = applyObj rw.name.name body in
      andThen (applyCall root fn) $ \call =>
      mapOutcome (\apply => ((rw.principal, apply), fnObject (applySpec root (writeRef w).path fn body) rw.writer rw.reader advice))
        (applyCallOf call)

    -- A load's stages and their privileges: each principal's read role COPYs into a stage (INSERT on its COPY's columns,
    -- its transaction by the default), and its writer role, which owns the apply function, reads every column, settles a
    -- row and drops a refused document's rows, reaching the stages through USAGE on the internals schema that holds them.
    stageObjects : List TableObj -> List StagingTableCopy -> List (RoleWrite (installationEvidence rp) k) -> List (DbObject (installationEvidence rp))
    stageObjects tables copies calls =
      map DbTable tables
        ++ concatMap (\rw => DbGrant WriterRole (GrantUsage (spell (InternalsSchema root)) rw.writer) :: concatMap (grantsOf rw) copies) calls
      where
        grantsOf : RoleWrite (installationEvidence rp) k -> StagingTableCopy -> List (DbObject (installationEvidence rp))
        grantsOf rw (MkStagingTableCopy t cols) =
          map (\(c, _) => DbGrant ReadRole (GrantStagingTableInsert t c rw.reader)) (forget cols)
            ++ map (\c => DbGrant WriterRole (GrantSelect t c rw.writer)) (xactCol :: map fst (forget cols))
            ++ [DbGrant WriterRole (GrantUpdate WriterWrites t settledCol rw.writer), DbGrant WriterRole (GrantDelete WriterWrites t rw.writer)]

    -- A load (a program in mode "load"): its relation inputs staged (Lower.LoadStage), its laws judged over the stages in
    -- passes (Lower.LoadLaws), and, per principal, its apply function (Lower.LoadApply) calling that principal's write
    -- function once over every surviving document; the program's call is the apply function's, after one COPY a stage.
    -- Its refusals are the write function's (a refusal it raises after the laws fails the whole load, as a write does);
    -- its outcome is the refused documents' rows, which the runtime reads by position.
    loadOf : (members : List InputMember) -> List (RefusalSpec (installationEvidence rp) (length members)) -> CallFootprint (length members)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          -> List (RoleWrite (installationEvidence rp) (length members))
          -> Outcome (ProgramSpec (installationEvidence rp), List (DbObject (installationEvidence rp)))
    loadOf members refusals footprint calls =
=======
          -> List (RoleWrite (installationEvidence rp) (length members)) -> Admission
          -> Outcome (ProgramSpec (installationEvidence rp), List (DbObject (installationEvidence rp)))
    loadOf members refusals footprint calls adm =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          -> List (RoleWrite (installationEvidence rp) (length members)) -> Admission
          -> Outcome (ProgramSpec (installationEvidence rp), List (DbObject (installationEvidence rp)))
    loadOf members refusals footprint calls adm =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          -> List (RoleWrite (installationEvidence rp) (length members)) -> Admission
          -> Outcome (ProgramSpec (installationEvidence rp), List (DbObject (installationEvidence rp)))
    loadOf members refusals footprint calls adm =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      let ir = writeIR w
          path = (writeRef w).path in
      andThen (case findFirst (\l => l.load.path == path) loads of
                 Found l => Done l
                 Missing => ice (Missed (LookupDecl path))) $ \(MkLoadSeeks lp seeks) =>
      let stages = lp.stages in
      andThen (loadPass stages.stages objs.domains applyVars names lp.program lp.cores seeks) $ \pass =>
      andThen (advisedPass (\s => byPlan s.advice s.advised) pass) $ \advised =>
      andThen (traverseO (gateSqlOf {ar = 0} root cr WriterClaims ir.at) ir.gates) $ \gates =>
      andThen (signatureOf cs (sqlNamesOf root env.codebook) (sentOf (writeParams w)) []) $ \sig =>
      andThen (case lockStatement rp (writeProgramIx w) ({ inputs := lockInputs stages } sig) of { Right l => Done l; Left e => Internal e }) $ \lock =>
      andThen (copiesOf members (forget stages.inputs) (forget stages.copies)) $ \copies =>
      andThen (traverseO (applyOf members gates lock advised stages.argsOf) calls) $ \applies =>
      case copies of
        [] => ice (WasEmpty (EmptyOf MParameter) (SubjectDecl path))
        (c :: cc) =>
          mapOutcome (\roles =>
            (MkProgramSpec path (writeRef w).digest path.declName.name members [] Columns varlenaMax
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
               (LoadCase (c ::: cc) refusals footprint) roles Ungated,
=======
               (LoadCase (c ::: cc) refusals footprint) roles Ungated adm,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
               (LoadCase (c ::: cc) refusals footprint) roles Ungated adm,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
               (LoadCase (c ::: cc) refusals footprint) roles Ungated adm,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
             map (.object) calls ++ map snd applies ++ stageObjects (forget stages.tables) (forget stages.copies) calls))
            (rolesMap (map fst applies))


-- ---------------------------------------------------------------------------------------------------------------
-- Stored relations' maintenance

||| A stored relation's maintenance function as the installation's objects need it: the function, each relation its
||| statements read (its table), and the stored relation it writes.
record MaintainedFn where
  constructor MkMaintainedFn
  function : FunctionObj
  ||| The writer roles whose write functions call it (its EXECUTE grantees), each reaching it through the internals schema.
  writers : List (RoleRef WriterRole)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  ||| The writer roles whose calls read the stored relation's own rows to reach its keys (a change naming only some key
  ||| columns, Plan.Catalogue's reachedKeys): each reads its key columns, every row.
  keyReaders : List (RoleRef WriterRole)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| The writer roles whose calls read the stored relation's own rows to reach its keys (a change naming only some key
  ||| columns, Plan.Catalogue's reachedKeys): each reads its key columns, every row.
  keyReaders : List (RoleRef WriterRole)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| The writer roles whose calls read the stored relation's own rows to reach its keys (a change naming only some key
  ||| columns, Plan.Catalogue's reachedKeys): each reads its key columns, every row.
  keyReaders : List (RoleRef WriterRole)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  reads : List QualName
  stored : QualName

-- A maintenance function's parameters, `p_<i>` from `i`, each of its type.
keyParams : Bits32 -> List SqlType -> List FnParam
keyParams _ [] = []
keyParams i (t :: ts) = MkFnParam (spell (ParamName i)) t :: keyParams (i + 1) ts

keyParamsLength : (i : Bits32) -> (ts : List SqlType) -> length (keyParams i ts) = length ts
keyParamsLength _ [] = Refl
keyParamsLength i (_ :: ts) = cong S (keyParamsLength (i + 1) ts)

-- The reached keys' arrays' types, one a key attribute.
keyTypes : CatalogRender r -> Heading r -> List SqlType
keyTypes cr h = map (\a => TyArray (sqlTypeOf cr.catSpell cr.sqlNames a.attributeTy)) (attributes h)

keyTypesLength : (cr : CatalogRender r) -> (h : Heading r) -> length (keyTypes cr h) = length (attributes h)
keyTypesLength cr h = lengthMap {f = \a => TyArray (sqlTypeOf cr.catSpell cr.sqlNames a.attributeTy)} (attributes h)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- Whether a write's statement calls the maintenance of `rel`.
callsMaintenanceOf : QualName -> PlannedStmt {r} p ar -> Bool
callsMaintenanceOf rel (MaintainCall q _) = q == rel
callsMaintenanceOf _ _ = False
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Which calls of a maintenance a write's statement is asked for: any, or one over keys it reads off the stored
-- relation's own rows.
data CallOf = AnyCall | ReadingStored

-- Whether a write's statement calls the maintenance of `rel`, as `k` asks.
callsMaintenanceOf : CallOf -> QualName -> PlannedStmt {r} p ar -> Bool
callsMaintenanceOf AnyCall rel (MaintainCall q _) = q == rel
callsMaintenanceOf ReadingStored rel (MaintainCall q st) =
  andB (q == rel) (any (\o => case o.owner of { OwnRelation q' _ => q' == rel; _ => False }) st.occurrences)
callsMaintenanceOf _ _ _ = False
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A stored relation's planned maintenance lowered: its function (Ddl.Function.mintMaintenance) in the internals schema,
||| its parameters the reached keys' arrays of the key attributes' types, its statements each under its plan's advice,
||| callable by the writer roles of the writes whose statements call it; and the relations its statements read.
lowerMaintenance : (cs : CheckedSchema) -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {0 ip : IndexPlan cs} -> {0 cat : Catalogue} -> {0 rp : RobustPlan cat}
                -> RootName -> CatalogRender (rosterOf (envOf cs)) -> DdlRoles -> AdviceMode
                -> List (PlannedWrite {r = rosterOf (envOf cs)} v ip cat rp) -> PlannedMaintenance {r = rosterOf (envOf cs)} ip
                -> Outcome MaintainedFn
lowerMaintenance cs root cr rs advice writes m =
  let owner = the (RoleRef InternalsRole) (roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ()))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      callers = nubBy (\a, b => roleIdent a == roleIdent b)
                  (concatMap (\w => if any (callsMaintenanceOf m.relation) (writeStatements w)
=======
      writersWhere = \k => nubBy (\a, b => roleIdent a == roleIdent b)
                  (concatMap (\w => if any (callsMaintenanceOf k m.relation) (writeStatements w)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      writersWhere = \k => nubBy (\a, b => roleIdent a == roleIdent b)
                  (concatMap (\w => if any (callsMaintenanceOf k m.relation) (writeStatements w)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      writersWhere = \k => nubBy (\a, b => roleIdent a == roleIdent b)
                  (concatMap (\w => if any (callsMaintenanceOf k m.relation) (writeStatements w)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                                      then concatMap (\wp => case rolesOf rs (writePrincipal wp) of
                                                               Found (_, writer) => [writer]
                                                               Missing => []) (neToList (writeProofs w))
                                      else []) writes)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      reads = nub (concatMap (\(_, st) => concatMap ownRelation st.occurrences) m.statements) in
  let bodies = map (\(_, st) => (st.sql, st.advice)) m.statements in
  -- the reached keys' locks first (they name no relation: no advice), then the kernel's statements
  case decEq (length (keyParams 0 (keyTypes cr m.keys)) + 0 <= 100) True of
    No _ => notYet [] WriteOverParameterLimit
    Yes fits =>
      let stmts = replace {p = \n => List1 (SqlBody n, Advice)} (sym (trans (keyParamsLength 0 (keyTypes cr m.keys)) (keyTypesLength cr m.keys)))
                    ((BodySelect m.lock, noAdvice) ::: bodies) in
      Done (MkMaintainedFn (mintMaintenance (spellIn (InternalsSchema root) m.name) (keyParams 0 (keyTypes cr m.keys)) fits owner stmts callers advice)
              callers reads m.relation)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      callers = writersWhere AnyCall
      keyReaders = writersWhere ReadingStored
      reads = nub (concatMap (\(_, st) => concatMap ownRelation st.occurrences) m.statements
                   ++ concatMap (\(_, st) => concatMap ownRelation st.occurrences) m.cascades)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      ps = keyParams 0 (keyTypes cr m.keys)
      -- the reached keys' locks first (they name no relation: no advice), then the kernel's statements, then its
      -- dependents' maintenance over the keys its captured rows reach, then the row hooks
      bodies = (BodySelect m.lock, noAdvice, NoCapture)
               ::: (map (\(k, st) => (st.sql, st.advice, captureOf k)) m.statements
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
      -- its own parameters: the reached keys' arrays, then the places of the groups the call reaches whole
      ps = keyParams 0 (keyTypes cr m.keys ++ [TyArray (TyBuiltin TInt4)])
      -- the reached keys' locks first (they name no relation: no advice), then the kernel's statements, then its
      -- dependents' maintenance over the keys its captured rows reach, then the row hooks
      bodies = appendl (map (\l => (BodySelect l, noAdvice, NoCapture)) m.locks)
               (map (\(k, st) => (st.sql, st.advice, captureOf k)) m.statements
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                    ++ map (\(_, st) => (st.sql, st.advice, NoCapture)) m.cascades) in
  case decEq (length ps + 0 <= 100) True of
    No _ => notYet [] WriteOverParameterLimit
    Yes fits => case decEq (length m.params) (length ps + length hookArrays) of
      No _ => Internal (MkIce InLowerProgram (LengthsDiffer PairStatementParameters (SubjectRelation m.relation)))
      Yes same =>
        let stmts = replace {p = \n => List1 (SqlBody n, Advice, Capture)} same bodies in
        Done (MkMaintainedFn (mintMaintenance (spellIn (InternalsSchema root) m.name) ps fits owner (MkMaintainBody (length ps) hookArrays stmts hookCalls) Refl callers advice)
                callers keyReaders reads m.relation)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    ownRelation : Occurrence {r = rosterOf (envOf cs)} ip -> List QualName
    ownRelation o = case o.owner of
      OwnRelation q _ => [q]
      _ => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- each hooked column (by its place among the hooks' columns) and its two arrays, the rows the kernels removed and
    -- those they added, named past the function's parameters
    hookedAt : List (Nat, Nat)
    hookedAt = zip [0 .. length m.hooked] m.hooked
    arraysOf : Nat -> (SqlIdent, SqlIdent)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    arraysOf j = let nk = length (attributes m.keys) in (spell (ParamName (cast (nk + 2 * j))), spell (ParamName (cast (nk + 2 * j + 1))))
=======
    arraysOf j = let nk = S (length (attributes m.keys)) in (spell (ParamName (cast (nk + 2 * j))), spell (ParamName (cast (nk + 2 * j + 1))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    arraysOf j = let nk = length (attributes m.keys) in (spell (ParamName (cast (nk + 2 * j))), spell (ParamName (cast (nk + 2 * j + 1))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    hookArrays : List (SqlIdent, SqlType)
    hookArrays = concatMap (\(j, pos) => case indexList pos (attributes m.stored) of
                   Found a => let t = TyArray (sqlTypeOf cr.catSpell cr.sqlNames a.attributeTy) in [(fst (arraysOf j), t), (snd (arraysOf j), t)]
                   Missing => []) hookedAt
    arraysAtColumn : Nat -> (SqlIdent, SqlIdent)
    arraysAtColumn pos = case findFirst (\(_, p) => p == pos) hookedAt of
      Found (j, _) => arraysOf j
      Missing => arraysOf 0
    -- what a kernel keeps for the hooks: a DELETE's removed rows, an INSERT's added ones, an UPDATE's rows before (its
    -- first labels) as removed and after as added; nothing without hooks
    captureOf : KernelStatement -> Capture
    captureOf k = case (k, hookedAt) of
      (DeleteRemoved, (x :: xs)) => AppendColumns (map (\(j, _) => (hookLabel j, fst (arraysOf j))) (x ::: xs))
      (InsertAdded, (x :: xs)) => AppendColumns (map (\(j, _) => (hookLabel j, snd (arraysOf j))) (x ::: xs))
      (UpdateChanged, (x :: xs)) => AppendColumns (map (\(j, _) => (hookLabel j, fst (arraysOf j))) (x ::: xs)
                                                   ++ map (\(j, _) => (hookLabel (length m.hooked + j), snd (arraysOf j))) (x ::: xs))
      _ => NoCapture
    hookCalls : List (QualIdent, List1 SqlIdent)
    hookCalls = map (\h => (h.function, map (fst . arraysAtColumn) h.columns ++ map (snd . arraysAtColumn) h.columns)) m.hooks
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Each maintenance function's objects: the function, then the internals role's privileges it runs with (USAGE on each
||| schema it reads or writes, SELECT on every column of each relation it reads and of the stored relation, INSERT of
||| every column, UPDATE of each column outside its key and DELETE on the stored relation), and, on each of those
||| tables row security governs (`authority`'s), a policy for the internals role alone over every row
||| (`<relation>__internals__maintain_<command>__policy`), so no caller's view hides a row of the definition from its
||| maintenance. Each law's judge (JudgedFn) likewise: the function, the internals role's reads of each relation it reads
||| under that policy, and USAGE on the internals schema for each writer role calling it. Each privilege and policy once,
||| however many functions need it, and none the installation's other objects already state (`prior`).
maintenanceObjects : (cs : CheckedSchema) -> RootName -> CatalogRender (rosterOf (envOf cs)) -> (authority : List (DbObject ev))
                  -> (prior : List (DbObject ev)) -> List MaintainedFn -> List JudgedFn -> Outcome (List (DbObject ev))
maintenanceObjects cs root cr authority prior fns judges =
  andThen (traverseO objectsOf fns) $ \per =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  andThen (traverseO reading (nub (concatMap (.reads) judges))) $ \judging =>
  andThen (traverseO locking (nub (concatMap (.locks) judges))) $ \locked =>
  Done (map (DbFunction . (.function)) fns ++ map (DbFunction . (.function)) judges
          ++ once (map keyOf prior) (concat per ++ concat judging ++ concat locked ++ judgeCallers))
  where
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (traverseO reading (nub (concatMap (.reads) merged))) $ \judging =>
  andThen (traverseO locking (nub (concatMap (.locks) merged))) $ \locked =>
  Done (map (DbFunction . (.function)) fns ++ map (DbFunction . (.function)) merged
          ++ once (map keyOf prior) (concat per ++ concat judging ++ concat locked ++ judgeCallers))
  where
    -- A judge is named by its content (its query, advice and parameter types), so two writes checking one law over
    -- the same probe mint one function: created once, EXECUTE to every write's writer role, reading and locking what
    -- each reads and locks (PostgreSQL refuses a second CREATE FUNCTION of one signature, 42723).
    oneJudgeEach : List JudgedFn -> List JudgedFn
    oneJudgeEach [] = []
    oneJudgeEach (j :: js) =
      let (same, rest) = partition (\k => fnName k.function == fnName j.function) js
          callers = nubBy (\a, b => roleIdent a == roleIdent b) (j.callers ++ concatMap (.callers) same) in
      MkJudgedFn (calledAlsoBy (map roleIdent callers) j.function)
        (nub (j.reads ++ concatMap (.reads) same)) (nub (j.locks ++ concatMap (.locks) same)) callers
        :: oneJudgeEach (assert_smaller (j :: js) rest)
    merged : List JudgedFn
    merged = oneJudgeEach judges
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    owner : RoleRef InternalsRole
    owner = roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ())
    -- each writer role calling a judge reaches the internals schema holding it
    judgeCallers : List (DbObject ev)
    judgeCallers = map (\w => DbGrant WriterRole (GrantUsage (spell (InternalsSchema root)) w))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                  (nubBy (\a, b => roleIdent a == roleIdent b) (concatMap (.callers) judges))
=======
                  (nubBy (\a, b => roleIdent a == roleIdent b) (concatMap (.callers) merged))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                  (nubBy (\a, b => roleIdent a == roleIdent b) (concatMap (.callers) merged))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                  (nubBy (\a, b => roleIdent a == roleIdent b) (concatMap (.callers) merged))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    yes : SqlExpr 0 NotNull
    yes = ELit (LitBool True)
    governed : QualIdent -> Bool
    governed t = any (\o => case o of { DbRlsEnable u => u == t; _ => False }) authority
    columnsOf : QualName -> Outcome (Decl (envOf cs) KRelation, List SqlIdent)
    columnsOf q = case relationNamed cs q of
      Found d => Done (d, map (\a => cr.catAttribute a.attributeName) (attributes (heading (envOf cs) d)))
      Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
    policyName : QualName -> String -> Outcome SqlIdent
    policyName q op = case (userName q.name, userName "internals", userName ("maintain_" ++ op)) of
      (IsUserName t, IsUserName p, IsUserName o) => Done (spell (TableConstraint t (PolicyOf p o)))
      _ => ice (Unadmitted (AdmittedName (SubjectRelation q)))
    reading : QualName -> Outcome (List (DbObject ev))
    reading q =
      let t = cr.catTable q in
      andThen (columnsOf q) $ \(_, cols) =>
      andThen (policyName q "select") $ \n =>
      Done (DbGrant InternalsRole (GrantUsage t.schema owner) :: map (\c => DbGrant InternalsRole (GrantSelect t c owner)) cols
            ++ (if governed t then [DbRlsPolicy (MkRlsPolicyObj n t ForSelect InternalsRole InternalsCommand owner (SelectUsing yes))] else []))
    -- a relation a judge's probe locks rows of: UPDATE on its first column (PostgreSQL's privilege for a row lock) and,
    -- where row security governs it, the internals role's UPDATE policy over every row (a row lock reads under the
    -- UPDATE policies too), so no caller's view hides a parent row from its law
    locking : QualName -> Outcome (List (DbObject ev))
    locking q =
      let t = cr.catTable q in
      andThen (columnsOf q) $ \(_, cols) =>
      andThen (policyName q "update") $ \nu =>
      case cols of
        [] => ice (Missed (LookupDecl (MkDeclPath DeclRelation q)))
        (c :: _) => Done (DbGrant InternalsRole (GrantUpdate InternalsWrites t c owner)
                          :: (if governed t then [DbRlsPolicy (MkRlsPolicyObj nu t ForUpdate InternalsRole InternalsCommand owner (UpdateUsingCheck yes yes))] else []))
    writing : QualName -> Outcome (List (DbObject ev))
    writing q =
      let t = cr.catTable q in
      andThen (columnsOf q) $ \(d, cols) =>
      let keyCols = map (\c => cr.catAttribute (Authored (columnName cs c))) (neToList (primaryKey cs d)) in
      andThen (policyName q "insert") $ \ni =>
      andThen (policyName q "update") $ \nu =>
      andThen (policyName q "delete") $ \nd =>
      Done (map (\c => DbGrant InternalsRole (GrantInsert InternalsWrites t c owner)) cols
            ++ map (\c => DbGrant InternalsRole (GrantUpdate InternalsWrites t c owner)) (filter (\c => not (elem c keyCols)) cols)
            ++ [DbGrant InternalsRole (GrantDelete InternalsWrites t owner)]
            ++ (if governed t
                  then [ DbRlsPolicy (MkRlsPolicyObj ni t ForInsert InternalsRole InternalsCommand owner (InsertCheck yes))
                       , DbRlsPolicy (MkRlsPolicyObj nu t ForUpdate InternalsRole InternalsCommand owner (UpdateUsingCheck yes yes))
                       , DbRlsPolicy (MkRlsPolicyObj nd t ForDelete InternalsRole InternalsCommand owner (DeleteUsing yes)) ]
                  else []))
    -- each caller reaches the function through the internals schema
    calling : MaintainedFn -> List (DbObject ev)
    calling f = map (\w => DbGrant WriterRole (GrantUsage (spell (InternalsSchema root)) w)) f.writers
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    objectsOf : MaintainedFn -> Outcome (List (DbObject ev))
    objectsOf f = andThen (traverseO reading (nub (f.stored :: f.reads))) (\rs => mapOutcome (\ws => calling f ++ concat rs ++ ws) (writing f.stored))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- a caller reaching the keys from the stored relation's own rows reads its key columns, every row
    keyReading : QualName -> (Nat, RoleRef WriterRole) -> Outcome (List (DbObject ev))
    keyReading q (i, w) =
      let t = cr.catTable q in
      andThen (columnsOf q) $ \(d, _) =>
      andThen (case (userName q.name, userName "writer", userName ("reach_" ++ show i)) of
                 (IsUserName tn, IsUserName p, IsUserName o) => Done (spell (TableConstraint tn (PolicyOf p o)))
                 _ => ice (Unadmitted (AdmittedName (SubjectRelation q)))) $ \n =>
      Done (map (\c => DbGrant WriterRole (GrantSelect t (cr.catAttribute (Authored (columnName cs c))) w)) (neToList (primaryKey cs d))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
    -- a caller reaching the keys from the stored relation's own rows reads them by any of its columns (its key, or a
    -- column an arm holds constant, which an existence test at a constant reaches the arm's rows by), every row
    keyReading : QualName -> (Nat, RoleRef WriterRole) -> Outcome (List (DbObject ev))
    keyReading q (i, w) =
      let t = cr.catTable q in
      andThen (columnsOf q) $ \(_, cols) =>
      andThen (case (userName q.name, userName "writer", userName ("reach_" ++ show i)) of
                 (IsUserName tn, IsUserName p, IsUserName o) => Done (spell (TableConstraint tn (PolicyOf p o)))
                 _ => ice (Unadmitted (AdmittedName (SubjectRelation q)))) $ \n =>
      Done (map (\c => DbGrant WriterRole (GrantSelect t c w)) cols
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            ++ (if governed t then [DbRlsPolicy (MkRlsPolicyObj n t ForSelect WriterRole WriterCommand w (SelectUsing yes))] else []))
    objectsOf : MaintainedFn -> Outcome (List (DbObject ev))
    objectsOf f =
      andThen (traverseO reading (nub (f.stored :: f.reads))) $ \rs =>
      andThen (traverseO (keyReading f.stored) (indexed f.keyReaders)) $ \ks =>
      mapOutcome (\ws => calling f ++ concat rs ++ ws ++ concat ks) (writing f.stored)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- an object by its statements
    keyOf : DbObject ev -> List String
    keyOf o = map render (neToList (ddlSql o))
    -- each object once, and none the installation's other objects already state (`prior`), by its statements
    once : List (List String) -> List (DbObject ev) -> List (DbObject ev)
    once _ [] = []
    once seen (o :: os) = if elem (keyOf o) seen then once seen os else o :: once (keyOf o :: seen) os

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| One positioned page's rank index as the installation keeps it: its shape (Sql.Rank) and the read roles of its
||| principals, which call its Selects and Counts.
public export
record RankUse where
  constructor MkRankUse
  shape : RankShape
  readers : List (RoleRef ReadRole)

||| Each positioned page's rank index (Plan.Catalogue's PositionedPage), by its read's principals' read roles.
rankUsesOf : DdlRoles -> List (PlannedRead {r} v p) -> List RankUse
rankUsesOf rs = concatMap useOf
  where
    readersOf : PlannedRead {r} v p -> List (RoleRef ReadRole)
    readersOf pr = concatMap (\rp => case rolesOf rs (readPrincipal rp) of
                                       Found (reader, _) => [reader]
                                       Missing => []) (neToList (readProofs pr))
    useOf : PlannedRead {r} v p -> List RankUse
    useOf pr = case readPage pr of
      PositionedPage shape _ => [MkRankUse shape (readersOf pr)]
      _ => []

||| Each rank index the installation's positioned pages read, once however many pages read it: its node table
||| (Ddl.Rank.rankTable, filled from its table in the transaction that creates it), its Insert, Delete and Apply (kept by
||| the stored relation's maintenance), and the Select of each direction a page reads, every function SECURITY DEFINER
||| owned by the internals role; the internals role's privileges they run with (USAGE on each schema, SELECT on the
||| ranked table's scope and order columns, every privilege the upkeep takes on the node table) and, where row security
||| governs the ranked table (`authority`'s), its policy over every row for the internals role, so no caller's view
||| hides a row its positions count; each Select callable by its pages' read roles, through the internals schema. A
||| stored relation's rank is kept by its maintenance (its row hook, Apply); a rank over a base table a write program
||| changes is refused (PositionedPageOverWrites) until a write function keeps it.
rankObjects : RootName -> AdviceMode -> (tables : List TableObj) -> (authority : List (DbObject ev)) -> (writes : List (DbObject ev)) -> List RankUse
           -> Outcome (List (DbObject ev))
rankObjects root advice tables authority writes uses =
  andThen (traverseO typed (nubBy (\a, b => a.nodes == b.nodes) (map (.shape) uses))) (\shapes => mapOutcome concat (traverseO objectsOf shapes))
  where
    retype : TableObj -> RankColumn -> Lookup RankColumn
    retype t c = case findFirst (\o => columnName o == c.name) (neToList t.columns) of
      Found (StoredColumn _ ty _ _) => Found ({ type := ty } c)
      _ => Missing
    traverseL : (RankColumn -> Lookup RankColumn) -> List RankColumn -> Lookup (List RankColumn)
    traverseL _ [] = Found []
    traverseL g (x :: xs) = case g x of
      Found y => mapLookup (y ::) (traverseL g xs)
      Missing => Missing
    -- a rank index's columns at its table's own column types (a refinement's column holds its base type, which a
    -- stored relation's maintenance hands the row hook)
    typed : RankShape -> Outcome RankShape
    typed sh = case findFirst (\t => t.name == sh.table) tables of
      Found t => case (traverseL (retype t) sh.scope, traverseL (retype t) (forget sh.order)) of
        (Found sc, Found (o :: os)) => Done ({ scope := sc, order := o ::: os } sh)
        _ => ice (Missed (LookupMember MColumn WholeInstallation))
      Missing => ice (Missed (LookupMember MColumn WholeInstallation))
    -- a table a write program writes itself (its writer roles' grants); a stored relation's maintenance keeps its
    -- ranks through its row hooks (Plan.Catalogue.rankHooksOf)
    written : QualIdent -> Bool
    written t = any (\o => case o of
      DbGrant WriterRole (GrantInsert _ q _ _) => q == t
      DbGrant WriterRole (GrantUpdate _ q _ _) => q == t
      DbGrant WriterRole (GrantDelete _ q _) => q == t
      _ => False) writes
    owner : RoleRef InternalsRole
    owner = roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ())
    internals : SqlIdent
    internals = spell (InternalsSchema root)
    fnOf : RankShape -> RankFn -> List SqlIdent -> Outcome FunctionObj
    fnOf sh f callers = case decEq (length (rankParams sh f) + outColumns (rankResult sh f) <= 100) True of
      Yes fits => Done (mintRank (rankFnName root sh f) sh f fits owner callers advice)
      No _ => ice (Unadmitted (AdmittedWidth MParameter (SubjectNode [])))
    governed : QualIdent -> Bool
    governed t = any (\o => case o of { DbRlsEnable u => u == t; _ => False }) authority
    -- the read roles of every page reading a rank: each calls its Selects and Counts (a page of a range reads the
    -- ascending Select and a Count whatever its direction)
    readersOf : RankShape -> List (RoleRef ReadRole)
    readersOf sh = nubBy (\a, b => roleIdent a == roleIdent b) (concatMap (.readers) (filter (\u => u.shape.nodes == sh.nodes) uses))
    readFns : List RankFn
    readFns = [RankSelect SortAsc, RankSelect SortDesc, RankCount Below, RankCount AtOrBelow]
    objectsOf : RankShape -> Outcome (List (DbObject ev))
    objectsOf sh = if written sh.table then Refused (MkNonEmpty (MkRefusal (InDescription []) (NotImplemented PositionedPageOverWrites)) []) else
      let t = sh.table
          tableCols = map (.name) (sh.scope ++ forget sh.order)
          nodeCols = tableCols ++ [spell (Fixed RankLevel), spell (Fixed RankCount)]
          fenceAndCount = map (.name) (forget sh.order) ++ [spell (Fixed RankCount)] in
      andThen (rankTable sh) $ \nodes =>
      andThen (fnOf sh RankInsert []) $ \ins =>
      andThen (fnOf sh RankDelete []) $ \del =>
      andThen (fnOf sh (RankApply (rankFnName root sh RankInsert) (rankFnName root sh RankDelete)) []) $ \app =>
      andThen (traverseO (\f => fnOf sh f (map roleIdent (readersOf sh))) readFns) $ \reads =>
      Done ([DbTable nodes, DbGrant InternalsRole (GrantUsage t.schema owner), DbGrant InternalsRole (GrantUsage internals owner)]
            ++ map (\c => DbGrant InternalsRole (GrantSelect t c owner)) tableCols
            ++ map (\c => DbGrant InternalsRole (GrantSelect sh.nodes c owner)) nodeCols
            ++ map (\c => DbGrant InternalsRole (GrantInsert InternalsWrites sh.nodes c owner)) nodeCols
            ++ map (\c => DbGrant InternalsRole (GrantUpdate InternalsWrites sh.nodes c owner)) fenceAndCount
            ++ [DbGrant InternalsRole (GrantDelete InternalsWrites sh.nodes owner)]
            ++ (if governed t then [DbRlsPolicy (MkRlsPolicyObj (spell (Content RankTable (contentOf RankTable (bytesFromUtf8 ("rank-policy\n" ++ printQual sh.nodes))))) t ForSelect InternalsRole InternalsCommand owner (SelectUsing (ELit (LitBool True))))] else [])
            ++ [DbFunction ins, DbFunction del, DbFunction app]
            ++ map DbFunction reads ++ map (\r => DbGrant ReadRole (GrantUsage internals r)) (readersOf sh))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- ---------------------------------------------------------------------------------------------------------------
-- An installation

-- What lowering the programs builds before the installation's objects: the programs, the catalogue and its robust lock
-- plan, the grizzle roles with their objects, and the write functions.
record Parts where
  constructor MkParts
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  programs : List ProgramSpec
  catalogue : Catalogue
  robust : RobustPlan catalogue
  roles : DdlRoles
  roleObjects : List (DbObject (InstallationLocks robust))
  logins : List (RoleRef LoginRole)
  functions : List (DbObject (InstallationLocks robust))
  root : RootName

-- Every planned read and write of an installation lowered, every refusal gathered.
lowerParts : (ls : LogicalSet) -> Codebook -> Spelling -> PlannedCatalogue ap -> Outcome Parts
lowerParts ls cb sp pc =
  let root = schemaRoot (schemaOf ls)
      env = wireEnvOf cb (schemaOf ls) in
      -- The catalogue and its lock plan, the planned catalogue's, built once by the planner.
      andThen (rolesOf' root) (\rs =>
      andThen (both (gatherAll (lowerRead (schemaOf ls) (admittedOf ls) env root) (plannedReads pc))
                    (gatherAll (lowerWrite (schemaOf ls) (admittedOf ls) env root rs (plannedRobust pc)) (plannedWrites pc))) (\(reads, writes) =>
      andThen (loginObjects (schemaOf ls) root rs) (\(logins, loginObjs) =>
        Done (MkParts (reads ++ map fst writes) (plannedCatalogueOf pc) (plannedRobust pc) rs
                (map DbRole (concatMap (\g => [readRoleObj g, writerRoleObj g]) (grizzleRoles rs)) ++ loginObjs) logins
                (the (List (DbObject (InstallationLocks (plannedRobust pc)))) (internalsUsage root rs) ++ concatMap snd writes) root))))
  where
    principals : List DeclPath
    principals = nub (concatMap (\r => map readPrincipal (neToList (readProofs r))) (plannedReads pc)
                       ++ concatMap (\w => map writePrincipal (neToList (writeProofs w))) (plannedWrites pc))
    rolesOf' : RootName -> Outcome DdlRoles
    rolesOf' root = grizzleRolesOf root principals
    -- A write's callers reach its function in the internals schema: USAGE there to each read role that calls one.
    internalsUsage : RootName -> DdlRoles -> List (DbObject lockEv)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  catalogue : Catalogue
  robust : RobustPlan catalogue
  programs : List (ProgramSpec (installationEvidence robust))
  roles : DdlRoles
  roleObjects : List (DbObject (installationEvidence robust))
  logins : List (RoleRef LoginRole)
  functions : List (DbObject (installationEvidence robust))
  root : RootName
  ||| Each stored relation's maintenance function.
  maintained : List MaintainedFn
  ||| Each write's commit-time law judges.
  judged : List JudgedFn
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  ||| Each positioned page's rank index, by its pages' read roles.
  ranks : List RankUse
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| Each positioned page's rank index, by its pages' read roles.
  ranks : List RankUse
  ||| ROW-ABI: each relation input's row type, created before every function and judge that takes it.
  rowTypes : List (DbObject (installationEvidence robust))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A role's admission of the programs it serves (those whose roles name it), in the programs' order: every open one by
||| name, and, where any is gated, one read-only statement selecting each gated program's admission term (Admission's
||| GatedOn, the term its call gate prints) as one column, in order, so a role lists every verdict in one round trip
||| (R.admittedAll) by the terms its calls are refused by.
roleAdmissionOf : {0 cat : Catalogue} -> {0 rp : RobustPlan cat} -> List (ProgramSpec (installationEvidence rp)) -> UserName -> Outcome RoleAdmission
roleAdmissionOf programs role =
  let served = filter (\p => elem (userNameText role) (roleNames p)) programs
      opens = concatMap openName served
      gated = concatMap gatedTerm served in
  case gated of
    Prelude.Nil => Done (AllOpen opens)
    (g :: gs) =>
      let items = map (\(_, c) => SelectExpr c DerivedLabel) (g ::: gs)
          q = selectOnly items
          cols = columns 0 (forget items) in
      mapOutcome (\adv => Batched opens (statementJson (mkStmt q adv [] cols)) (map fst (g ::: gs))) (noRelation {ev = installationEvidence rp} (BodySelect q))
  where
    openName : ProgramSpec (installationEvidence rp) -> List DeclPath
    openName p = case p.admission of
      Open => [p.programPath]
      GatedOn _ => Prelude.Nil
    gatedTerm : ProgramSpec (installationEvidence rp) -> List (DeclPath, SqlExpr 0 NotNull)
    gatedTerm p = case p.admission of
      Open => Prelude.Nil
      GatedOn c => [(p.programPath, c)]
    -- One bool column per gated program, `admitted<i>`, in order.
    columns : Nat -> List x -> List Column
    columns _ Prelude.Nil = Prelude.Nil
    columns i (_ :: xs) = MkColumn ("admitted" ++ show i) (TyBuiltin TBool) :: columns (S i) xs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Every planned read and write of an installation lowered, every refusal gathered.
lowerParts : (ls : LogicalSet) -> Codebook -> Spelling (SetRoster ls) -> SchemaObjects -> AdviceMode -> {0 ap : AccessProofs (SetRoster ls)} -> (pc : PlannedCatalogue {r = SetRoster ls} (schemaOf ls) ap)
          -> List (LoadSeeks (schemaOf ls) (catalogueIndexes pc)) -> Outcome Parts
lowerParts ls cb sp objs advice pc loads =
  let root = schemaRoot (envOf (schemaOf ls))
      env = wireEnvOf cb (schemaOf ls) in
      -- The catalogue and its lock plan, the planned catalogue's, built once by the planner.
      andThen (rolesOf' root) (\rs =>
      andThen (both (andThen (gatherAll (lowerRead {rp = plannedRobust pc} (schemaOf ls) (admittedOf ls) env root sp.catalogue) (filter (not . isSnapshotBody) (plannedReads pc))) readSpecs)
              (both (gatherAll (lowerSnapshot {rp = plannedRobust pc} (schemaOf ls) (admittedOf ls) env root sp.catalogue (plannedReads pc)) (admittedSnapshots (admittedOf ls)))
                    (gatherAll (lowerWrite (schemaOf ls) (admittedOf ls) env root sp.catalogue objs (catalogueIndexNames pc) loads rs advice (plannedRobust pc)) (plannedWrites pc)))) (\(reads, (snapshots, writes)) =>
      andThen (loginObjects (schemaOf ls) root rs) (\(logins, loginObjs) =>
      andThen (gatherAll (lowerMaintenance (schemaOf ls) root sp.catalogue rs advice (plannedWrites pc)) (plannedMaintenance pc)) (\maintained =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
        Done (MkParts (plannedCatalogueOf pc) (plannedRobust pc) (reads ++ snapshots ++ map (\(s, _, _) => s) writes) rs
                (map DbRole (concatMap (\g => [readRoleObj g, writerRoleObj g]) (grizzleRoles rs)) ++ loginObjs) logins
                (the (List (DbObject (installationEvidence (plannedRobust pc)))) (internalsUsage root rs) ++ concatMap (\(_, os, _) => os) writes) root maintained
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                (concatMap (\(_, _, js) => js) writes))))))
=======
                (concatMap (\(_, _, js) => js) writes) (rankUsesOf rs (plannedReads pc)))))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      andThen inputRowTypes (\rowTypeObjs =>
        Done (MkParts (plannedCatalogueOf pc) (plannedRobust pc) (reads ++ snapshots ++ map (\(s, _, _) => s) writes) rs
                (map DbRole (concatMap (\g => [readRoleObj g, writerRoleObj g]) (grizzleRoles rs)) ++ loginObjs) logins
                (the (List (DbObject (installationEvidence (plannedRobust pc)))) (internalsUsage root rs) ++ concatMap (\(_, os, _) => os) writes) root maintained
                (concatMap (\(_, _, js) => js) writes) (rankUsesOf rs (plannedReads pc)) rowTypeObjs))))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    -- A snapshot's body is a read of the snapshot's path: lowered with its snapshot's other bodies (lowerSnapshot),
    -- never as a program of its own.
    isSnapshotBody : PlannedRead {r = SetRoster ls} v q -> Bool
    isSnapshotBody pr = (readRef pr).path.declKind == DeclSnapshot
    -- Every declared principal is a grizzle role, whether or not a program runs as it: Ddl.Access grants each one its
    -- policies (a recipient of a publication holding only its import's view among them), so none is looked up and missed.
    principals : List DeclPath
    principals = map (declPath (envOf (schemaOf ls))) (declarations (envOf (schemaOf ls)) KPrincipal)
    rolesOf' : RootName -> Outcome DdlRoles
    rolesOf' root = grizzleRolesOf root principals
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    -- A write's callers reach its function in the internals schema: USAGE there to each read role that calls one.
    internalsUsage : RootName -> DdlRoles -> List (DbObject ev)
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- ROW-ABI: each relation input's row type (rowTypeOf), one per distinct heading among the reads' and writes' sent
    -- parameters, created before any function or statement that takes it.
    inputRowTypes : Outcome (List (DbObject ev))
    inputRowTypes =
      let n = spellerOf (rosterNames (envOf (schemaOf ls)))
          ns = sqlNamesOf (schemaRoot (envOf (schemaOf ls))) cb
          heads = concatMap rowsHeads (concatMap readParams (plannedReads pc) ++ concatMap writeParams (plannedWrites pc)) in
      mapOutcome (nubBy (\a, b => case (a, b) of { (DbComposite x, DbComposite y) => x.name == y.name; _ => False }))
        (traverseO (\h => case rowTypeOf n ns h of
                            Found c => Done (DbComposite c)
                            Missing => ice (WasEmpty (EmptyOf MColumn) WholeInstallation)) heads)
      where
        rowsHeads : StmtParam (SetRoster ls) -> List (Heading (SetRoster ls))
        rowsHeads (RowsArg _ h) = [h]
        rowsHeads _ = []
    -- A write's callers reach its function in the internals schema, and a read taking a relation input names its row
    -- type there (ROW-ABI): USAGE there to each read role that calls one or runs one.
    internalsUsage : RootName -> DdlRoles -> List (DbObject ev)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    internalsUsage root rs =
      concatMap (\p => case rolesOf rs p of
                         Found (r, _) => [DbGrant ReadRole (GrantUsage (spell (InternalsSchema root)) r)]
                         Missing => [])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
        (nub (concatMap (\w => map writePrincipal (neToList (writeProofs w))) (plannedWrites pc)))

-- The writer roles granted INSERT or UPDATE on a table, each once: the roles that compute its generated columns.
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
writersOf : QualIdent -> List (DbObject lockEv) -> List (RoleRef WriterRole)
writersOf t os = nubBy (\a, b => roleIdent a == roleIdent b) (concatMap writer os)
  where
    writer : DbObject lockEv -> List (RoleRef WriterRole)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        (nub (concatMap (\w => map writePrincipal (neToList (writeProofs w))) (plannedWrites pc)
              ++ concatMap (\rd => if any takesRows (readParams rd) then map readPrincipal (neToList (readProofs rd)) else [])
                           (plannedReads pc)))
      where
        takesRows : StmtParam (SetRoster ls) -> Bool
        takesRows (RowsArg _ _) = True
        takesRows _ = False

-- The writer roles granted INSERT or UPDATE on a table, each once: the roles that compute its generated columns.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
writersOf : QualIdent -> List (DbObject ev) -> List (RoleRef WriterRole)
writersOf t os = nubBy (\a, b => roleIdent a == roleIdent b) (concatMap writer os)
  where
    writer : DbObject ev -> List (RoleRef WriterRole)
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
    writer (DbGrant WriterRole (GrantInsert _ q _ w)) = if q == t then [w] else []
    writer (DbGrant WriterRole (GrantUpdate _ q _ w)) = if q == t then [w] else []
    writer _ = []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| The installation's helpers (Scalar.Helpers' helpersOf over every computed term's functions), each minted in its
||| internals schema (Ddl.Function.mintHelper), EXECUTE to the writer roles of every relation whose computed term calls
||| it (`authority`'s INSERT and UPDATE grants name them).
helperObjects : CheckedSchema -> CatalogRender -> RootName -> (authority : List (DbObject lockEv)) -> List (DbObject lockEv)
helperObjects cs render root authority =
  let rels = map (\r => (computedFns r, writersOf (render.catTable (declName r)) authority)) (declarations cs DeclRelation)
      callers = \h => nubBy (\a, b => roleIdent a == roleIdent b)
                        (concatMap (\(fs, ws) => if elem h (concatMap fnHelpers fs) then ws else []) rels) in
  map (\d => DbFunction (mintHelper (spellIn (InternalsSchema root) (Fixed d.helper)) d (callers d.helper)))
    (helpersOf (concatMap fst rels))

-- The objects of an installation, in creation order: its roles and logins, its internals (Migrate.AdminFunctions'
-- internalsObjects: the internals schema, role, tables, functions and each login's USAGE), the helpers its computed terms call, its layers' objects (Ddl.Objects, over the
-- planner's index plan and the storage decided once), the enumerated types' domains, their authority
-- (Ddl.Access: row security, grants and policies, from the policy views the access proofs hold) and the write
-- functions: the roles and memberships, the internals, the schemas, the domains, the tables, the foreign keys, the
-- indexes, the authority, the functions.
objectsOf : CheckedSchema -> LogicalSet -> PolicyViews -> StoragePlan -> CatalogRender -> IndexPlan -> Codebook
         -> (ps : Parts) -> Outcome (List (DbObject (InstallationLocks ps.robust)))
objectsOf cs ls views sp render ip cb ps =
  andThen (tupleChecks render (relationsIR ls)) (\tc =>
  andThen (authorityObjects render (relationsIR ls) ps.roles views) (\authority =>
  mapOutcome (\os =>
      ps.roleObjects ++ internalsObjects ps.root ps.logins ++ helperObjects cs render ps.root authority ++ map DbSchema os.schemas
        ++ map DbDomain os.domains ++ map DbTable os.tables
        ++ map DbForeignKey os.foreignKeys ++ map DbIndex os.indexes ++ authority ++ ps.functions)
    (schemaObjects cs cb render tc ip sp)))

||| The domains among an installation's objects (each refinement type's and each enumerated type's), in creation order.
export
installationDomains : List (DbObject lockEv) -> List DomainObj
installationDomains = concatMap (\o => case o of
                                         DbDomain d => [d]
                                         _ => [])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The installation's helpers, each defined one (Scalar.Helpers' helperDefinition) minted once in its internals schema
||| (Ddl.Function.mintHelper), in Name's order of the helpers, read off what calls it: a computed term's functions
||| (EXECUTE to the writer roles of every relation whose computed term calls it, `authority`'s INSERT and UPDATE grants
||| naming them), and every generated function whose body calls it (Ddl.Graph's calledFunctions: a write function's
||| every statement, its lock statement's key queries among them, EXECUTE to its owner; a psql entry of the `surface`,
||| EXECUTE to the reader owner). Every owner granted EXECUTE on a helper holds USAGE on the internals schema that holds
||| it. Every helper is defined (helperDefinition is total).
helperObjects : (cs : CheckedSchema) -> CatalogRender (rosterOf (envOf cs)) -> RootName -> (authority : List (DbObject ev))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
             -> (surface : List (DbObject ev)) -> (functions : List (DbObject ev)) -> List (DbObject ev)
helperObjects cs render root authority surface functions =
=======
             -> (surface : List (DbObject ev)) -> (functions : List (DbObject ev)) -> (tables : List (DbObject ev)) -> List (DbObject ev)
helperObjects cs render root authority surface functions tables =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
             -> (surface : List (DbObject ev)) -> (functions : List (DbObject ev)) -> (tables : List (DbObject ev)) -> List (DbObject ev)
helperObjects cs render root authority surface functions tables =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
             -> (surface : List (DbObject ev)) -> (functions : List (DbObject ev)) -> (tables : List (DbObject ev)) -> List (DbObject ev)
helperObjects cs render root authority surface functions tables =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let rels = map (\r => (computedFns cs r, writersOf (render.catTable (declName (envOf cs) r)) authority)) (declarations (envOf cs) KRelation)
      name = \h => spellIn (InternalsSchema root) (Fixed (FixedHelper h))
      calls = \h, o => elem (fnKey (name h)) (calledFunctions o)
      owners = \h => concatMap (\o => case o of { DbWriteFunction w => if calls h o then [writeOwnerRef w] else []; _ => [] }) functions
      callers = \h => nubBy (\a, b => roleIdent a == roleIdent b)
                        (concatMap (\(fs, ws) => if elem h (concatMap fnHelpers fs) then ws else []) rels ++ owners h)
      computed = concatMap fnHelpers (concatMap fst rels)
      surfaced = \h => any (calls h) surface
      readers = \h => if surfaced h then [readerOwnerRef root] else []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      installed = filter (\h => elem h computed || surfaced h || not (isNil (owners h))) allHelpers
      helpers = map (\h => DbFunction (mintHelper (name h) (helperDefinition h) (callers h) (readers h))) installed
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      -- a stored relation's maintenance (the internals role's) and its table's fill (the installer's) call a helper its
      -- definition's computed head calls
      maintained = \h => any (\o => case o of { DbFunction _ => calls h o; _ => False }) functions
      filled = \h => any (calls h) tables
      maintainers = \h => if maintained h then [roleRef (MkRoleObj (spell (InternalsRole root)) InternalsRole ())] else []
      installed = filter (\h => elem h computed || surfaced h || not (isNil (owners h)) || maintained h || filled h) allHelpers
      helpers = map (\h => DbFunction (mintHelper (name h) (helperDefinition h) (callers h) (readers h) (maintainers h))) installed
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      writerUsage = map (\w => DbGrant WriterRole (GrantUsage (spell (InternalsSchema root)) w))
                      (nubBy (\a, b => roleIdent a == roleIdent b) (concatMap owners installed)) in
  -- the reader owner reaches a helper it executes through USAGE on the internals schema that holds it
  helpers ++ writerUsage ++ (if any surfaced allHelpers
                then [DbGrant ReaderOwnerRole (GrantUsage (spell (InternalsSchema root)) (readerOwnerRef root))]
                else [])

||| An installation's objects by layer, the layers in creation order: its roles and logins, its internals
||| (Migrate.AdminFunctions' internalsObjects: the internals schema, role, tables, functions and each login's USAGE), the
||| helpers its computed terms call, its layers' objects (Ddl.Objects, over the planner's index plan and the storage
||| decided once: the schemas, the refinement and enumerated types' domains, the tables, the foreign keys, the indexes),
||| their authority (Ddl.Access: row security, grants and policies, from the policy views the access proofs hold) and the
||| write functions.
public export
record InstallationObjects (0 ev : Evidence) where
  constructor MkInstallationObjects
  roles : List (DbObject ev)
  internals : List (DbObject ev)
  helpers : List (DbObject ev)
  schema : SchemaObjects
  ||| Every clock's head table, its privileges and its stamp function (Ddl.Objects.clockObjects), then every write-once
  ||| lock group's founding table and its privileges (Ddl.Objects.foundingObjects).
  clocks : List (DbObject ev)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  ||| Every watched relation's change table and its privileges (Ddl.Objects.changeObjects), then the watch hub (its
  ||| floor, watch_poll and watch_gc, and its login: Ddl.Objects.hubObjects), before the write functions that append.
  changes : List (DbObject ev)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| Every watched relation's change table and its privileges (Ddl.Objects.changeObjects), then the watch hub (its
  ||| floor, watch_poll and watch_gc, and its login: Ddl.Objects.hubObjects), before the write functions that append.
  changes : List (DbObject ev)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| Every watched relation's change table and its privileges (Ddl.Objects.changeObjects), then the watch hub (its
  ||| floor, watch_poll and watch_gc, and its login: Ddl.Objects.hubObjects), before the write functions that append.
  changes : List (DbObject ev)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| Every claim a principal holds: its NOT NULL domain and its reader and writer accessors (Ddl.Claims.claimAccessors),
  ||| after the types they cast to and before the policies and write functions that call them.
  claims : List (DbObject ev)
  authority : List (DbObject ev)
  ||| Each stored relation's maintenance function and the internals role's privileges and policies it runs with
  ||| (maintenanceObjects), after the authority whose row security its policies join.
  maintenance : List (DbObject ev)
  ||| The installation's read-only psql surface (Ddl.Reader: the reader schema and owner, each declared psql login with
  ||| its CONNECTION LIMIT, the owner's column grants and policies, each policy-granted and each released entry), then each
  ||| MCP endpoint's SQL tool's cursor function (Ddl.SqlTool); none for an installation that declares no psql login.
  reader : List (DbObject ev)
  functions : List (DbObject ev)

||| An installation's objects, in creation order.
export
inCreationOrder : InstallationObjects ev -> List (DbObject ev)
inCreationOrder o =
  o.roles ++ o.internals ++ o.helpers ++ map DbSchema o.schema.schemas ++ map DbDomain o.schema.domains
    ++ map sumDbObject o.schema.sums ++ map DbTable o.schema.tables ++ map DbForeignKey o.schema.foreignKeys ++ map DbIndex o.schema.indexes
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    ++ o.clocks ++ o.claims ++ o.authority ++ o.maintenance ++ o.reader ++ o.functions
=======
    ++ o.clocks ++ o.changes ++ o.claims ++ o.authority ++ o.maintenance ++ o.reader ++ o.functions
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    ++ o.clocks ++ o.changes ++ o.claims ++ o.authority ++ o.maintenance ++ o.reader ++ o.functions
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ++ o.clocks ++ o.changes ++ o.claims ++ o.authority ++ o.maintenance ++ o.reader ++ o.functions
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Whether any read of the installation states a gate (its call runs the gate function).
readGatesOf : LogicalSet -> ReadGates
readGatesOf ls = if any gated (logicalPrograms ls) then SomeReadGated else NoReadGated
  where
    gated : LogicalProgram (SetRoster ls) -> Bool
    gated (ReadLogical r) = not (null r.readGates)
    gated (WriteLogical _) = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
objectsOf : (ls : LogicalSet) -> PolicyViews (SetRoster ls) -> DerivedPrivileges -> SchemaObjects -> CatalogRender (SetRoster ls)
         -> InstallerPrivilege -> AdviceMode -> List (ReleasedRead (SetRoster ls)) -> (ps : Parts)
         -> Outcome (InstallationObjects (installationEvidence ps.robust))
objectsOf ls views privileges schema render installer advice released ps =
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
objectsOf : (ls : LogicalSet) -> List (WatchProgram (schemaOf ls)) -> PolicyViews (SetRoster ls) -> DerivedPrivileges -> SchemaObjects -> CatalogRender (SetRoster ls)
         -> InstallerPrivilege -> AdviceMode -> List (ReleasedRead (SetRoster ls)) -> (ps : Parts)
         -> Outcome (InstallationObjects (installationEvidence ps.robust))
objectsOf ls watches views privileges schema render installer advice released ps =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (authorityObjects render ps.roles views privileges) (\authority =>
  andThen (clockObjects (schemaOf ls) render.sqlNames render (roleRef (MkRoleObj (spell (InternalsRole ps.root)) InternalsRole ())) authority advice) (\heads =>
  andThen (foundingObjects (schemaOf ls) render.sqlNames render authority) (\foundings =>
  let clocks = heads ++ foundings in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  andThen (claimAccessors (schemaOf ls) render.sqlNames ps.roles (readGatesOf ls)) (\claims =>
  andThen (readerObjects (schemaOf ls) installer advice render (relationsIR ls) views released) (\surface =>
  andThen (sqlToolObjects (schemaOf ls) ps.root (endpoints (bindingsOf ls))) (\tools =>
  andThen (maintenanceObjects (schemaOf ls) ps.root render authority (authority ++ clocks ++ claims) ps.maintained ps.judged) (\maintenance =>
  Done (MkInstallationObjects ps.roleObjects (internalsObjects ps.root ps.logins advice) (helperObjects (schemaOf ls) render ps.root authority surface (maintenance ++ ps.functions))
          schema clocks claims authority maintenance (surface ++ tools) ps.functions))))))))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (changeObjects (schemaOf ls) render.sqlNames render (roleRef (MkRoleObj (spell (InternalsRole ps.root)) InternalsRole ())) authority watches) (\changeTables =>
  andThen (hubObjects (schemaOf ls) render.sqlNames render (roleRef (MkRoleObj (spell (InternalsRole ps.root)) InternalsRole ())) watches advice) (\hub =>
  let changes = changeTables ++ hub in
  andThen (claimAccessors (schemaOf ls) render.sqlNames ps.roles (readGatesOf ls)) (\claims =>
  andThen (readerObjects (schemaOf ls) installer advice render (relationsIR ls) views released) (\surface =>
  andThen (sqlToolObjects (schemaOf ls) ps.root (endpoints (bindingsOf ls))) (\tools =>
  andThen (maintenanceObjects (schemaOf ls) ps.root render authority (authority ++ clocks ++ claims) ps.maintained ps.judged) (\maintained =>
  andThen (rankObjects ps.root advice schema.tables authority ps.functions ps.ranks) (\ranked =>
  let maintenance = maintained ++ ranked in
  Done (MkInstallationObjects ps.roleObjects (internalsObjects ps.root ps.logins advice) (helperObjects (schemaOf ls) render ps.root authority surface (maintenance ++ ps.functions) (map DbTable schema.tables))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
          schema clocks changes claims authority maintenance (surface ++ tools) ps.functions)))))))))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          schema clocks changes claims authority (ps.rowTypes ++ maintenance) (surface ++ tools) ps.functions)))))))))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          schema clocks changes claims authority (ps.rowTypes ++ maintenance) (surface ++ tools) ps.functions)))))))))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| What generating one checked installation writes, lowered from it once: every program's spec (its module value and
||| its prepared statements), every login's spec (its module value and data file), and every DDL object in creation
||| order, the write functions locking as the installation's robust lock plan orders (each object's lock proof is
||| that plan's). Indexed by the installation it was lowered from; only `lower` builds one.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What a publisher's own lowering states of its derived publications for their importers: each one's planned read's
||| advice, and the advice at each prefix of its relation's declared key. Minted only from the publisher's planned
||| catalogue (publisherPlansOf), so an importer re-roots the plan its publisher made and never plans its publisher
||| again: a refusal of the publisher's stands in the publisher's answer alone, at the publisher's node.
export
record PublisherPlans where
  constructor MkPublisherPlans
  reads : List (QualName, Advice)
  prefixes : List KeyPrefixAdvice

publisherPlansOf : PlannedCatalogue {r} cs ap -> PublisherPlans
publisherPlansOf pc =
  MkPublisherPlans (map (\d => ((derivedReadPublication d).publication, derivedReadAdvice d)) (plannedPublicationReads pc))
                   (plannedPublicationKeyAdvice pc)

||| An installation of the bundle as an importer reads it: its checked installation and the plans its own lowering made.
||| Minted only from that lowering (publisherOf), so an importer reads no plan its publisher did not make.
export
record Publisher where
  constructor MkPublisher
  installation : CheckedInstallation
  plans : PublisherPlans

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
record LoweredPrograms (0 i : CheckedInstallation) where
  constructor MkLoweredPrograms
  codebook : Codebook
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  programs : List ProgramSpec
  logins : List LoginSpec
  catalogue : Catalogue
  robust : RobustPlan catalogue
  objects : List (DbObject (InstallationLocks robust))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  catalogue : Catalogue
  robust : RobustPlan catalogue
  programs : List (ProgramSpec (installationEvidence robust))
  logins : List LoginSpec
  objects : InstallationObjects (installationEvidence robust)
  ||| Each login's endpoints (Lower.Endpoints).
  endpoints : List LoginEndpoints
  ||| Each publication of a derived relation as its source view reads it (Ddl.Published).
  derivedSources : List DerivedSource
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| What its importers re-root of its derived publications' planned reads (PublisherPlans).
  published : PublisherPlans

||| An installation as its importers read it: itself and the plans this lowering made of its derived publications.
export
publisherOf : (i : CheckedInstallation) -> LoweredPrograms i -> Publisher
publisherOf i lp = MkPublisher i lp.published
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Each publication of a derived relation as its source view reads it: its planned read's statement and what that reads.
export
loweredDerivedSources : LoweredPrograms i -> List DerivedSource
loweredDerivedSources = (.derivedSources)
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

||| The codebook it lowered by: the previous one carried to this version, the one the next snapshot stores.
export
loweredCodebook : LoweredPrograms i -> Codebook
loweredCodebook = (.codebook)

||| A lowering's programs.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
loweredPrograms : LoweredPrograms i -> List ProgramSpec
=======
loweredPrograms : (lp : LoweredPrograms i) -> List (ProgramSpec (installationEvidence lp.robust))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
loweredPrograms : (lp : LoweredPrograms i) -> List (ProgramSpec (installationEvidence lp.robust))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
loweredPrograms : (lp : LoweredPrograms i) -> List (ProgramSpec (installationEvidence lp.robust))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
loweredPrograms : (lp : LoweredPrograms i) -> List (ProgramSpec (installationEvidence lp.robust))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
loweredPrograms = (.programs)

||| A lowering's logins.
export
loweredLogins : LoweredPrograms i -> List LoginSpec
loweredLogins = (.logins)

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
||| A lowering's endpoints, by login.
export
loweredEndpoints : LoweredPrograms i -> List LoginEndpoints
loweredEndpoints = (.endpoints)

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
||| The installation's closed contract members: every login's contract id, each once, in order (N-MIGRATE's one
||| installation contract is the digest of this set; a login's fence still checks its own member).
export
loweredContractMembers : LoweredPrograms i -> List Digest
loweredContractMembers lp = sort (nub (map (\l => l.login.contractId) lp.logins))

||| The catalogue its write functions' locks are proved over.
export
loweredCatalogue : LoweredPrograms i -> Catalogue
loweredCatalogue = (.catalogue)

||| The robust lock plan its write functions lock as.
export
loweredRobust : (lp : LoweredPrograms i) -> RobustPlan (loweredCatalogue lp)
loweredRobust = (.robust)

||| Every DDL object, in creation order.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
loweredObjects : (lp : LoweredPrograms i) -> List (DbObject (InstallationLocks (loweredRobust lp)))
loweredObjects = (.objects)

||| The one lowering of a checked installation, the one the CLI's generate answers from and every test lowers by: its
||| constraint plans, storage, access proofs, spelling and planned catalogue, each derived once from the installation,
||| then its programs, objects and logins. The codebook is read once, before anything is spelled, so the plan's
||| literals, the domains' CHECKs and the wire codecs read the same live codes. It is a fresh install's (nextCodebook
||| over the empty one) until the checked installation holds the committed snapshot's codebook carried to this version
||| (N-SCHEMA3's Installation), when it is read from the installation.
export
lower : (i : CheckedInstallation) -> Outcome (LoweredPrograms i)
lower i =
  let ls = installationLogical i
      cs = schemaOf ls in
  andThen (entailConstraints cs ls) (\plans =>
  andThen (decideStorage cs plans ls) (\sp =>
  andThen (proveAccess cs plans sp ls) (\proofs =>
  andThen (nextCodebook emptyCodebook cs) (\cb =>
  andThen (spellingOf cs cb) (\spelling =>
  andThen (planCatalogue cs ls proofs spelling) (\pc =>
  andThen (lowerParts ls cb spelling pc) (\ps =>
  andThen (objectsOf cs ls (proofViews proofs) sp spelling.catalogue (catalogueIndexes pc) cb ps) (\os =>
  mapOutcome (\logins => MkLoweredPrograms cb ps.programs logins ps.catalogue ps.robust os)
    (loginSpecsOf cs (installationDomains os) ps.programs)))))))))

||| The DDL of an installation, one statement per object, in its order.
export
installationDdl : List (DbObject lockEv) -> List String
installationDdl os = map (++ ";") (concatMap (\o => neToList (printDdl o)) os)
=======
loweredObjects : (lp : LoweredPrograms i) -> List (DbObject (installationEvidence (loweredRobust lp)))
loweredObjects lp = inCreationOrder lp.objects

||| What an installation of a request imports from: the request's import contracts (Check.Published) and its checked
||| installations, each by its root, a publisher among them. An installation lowered alone imports nothing.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
loweredObjects : (lp : LoweredPrograms i) -> List (DbObject (installationEvidence (loweredRobust lp)))
loweredObjects lp = inCreationOrder lp.objects

||| What an installation of a request imports from: the request's import contracts (Check.Published) and the
||| installations lowered before it, each by its root and as its own lowering left it (Publisher), its publishers among
||| them. An installation lowered alone imports nothing.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record BundleImports where
  constructor MkBundleImports
  contracts : List ImportContract
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  members : List (RootName, CheckedInstallation)
=======
  members : List (RootName, Publisher)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  members : List (RootName, Publisher)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  members : List (RootName, Publisher)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| No import: an installation lowered alone.
export
noBundleImports : BundleImports
noBundleImports = MkBundleImports [] []

-- Each publication of a derived relation the planned catalogue planned, as its source view reads it: its statement and
-- the attributes it reads of each relation. A derived relation stating a gate reads its caller's claims, which a source
-- view's reader (another installation's import role) does not hold: its publication is refused.
derivedSourcesOf : PlannedCatalogue {r} cs ap -> Outcome (List DerivedSource)
derivedSourcesOf pc = traverseO one (plannedPublicationReads pc)
  where
    one : PlannedDerivedRead {r} ForPublication v p -> Outcome DerivedSource
    one d = let e = derivedReadEntry d
                pub = (derivedReadPublication d).publication in
            case e.gates of
              [] => Done (MkDerivedSource pub e.statement (map (\(q, as) => (q, map attributeName as)) (derivedReadColumns d)))
              _ :: _ => notYet [] PublicationOfGated

-- Each release the planned catalogue planned, as the psql surface reads it: its principal and relation, its heading, and
-- its planned read's gates and statement (only together, derivedReadEntry), with the attributes it reads of each table.
releasedReadsOf : PlannedCatalogue {r} cs ap -> List (ReleasedRead r)
releasedReadsOf pc = map one (plannedDerivedReads pc)
  where
    one : PlannedDerivedRead {r} ForRelease v p -> ReleasedRead r
    one d = let rl = derivedReadReleased d
                e = derivedReadEntry d in
            MkReleasedRead (releasedPrincipal rl) (releasedRelation rl) (attributes (derivedReadHead d)) e.gates e.statement
              (derivedReadColumns d)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
mutual
  ||| Each import of the consumer `cs`, from the contracts whose consumer it is: each offered principal's barrier view, how
  ||| its publisher holds its rows (a table, sought by the publisher's index of the publication's declared key the
  ||| contract's binding is; or a derived relation, read by its publisher's planned publication read, whose advice the
  ||| reader re-roots) and the import's own key positions. `fuel` bounds the publishers planned in turn (a bundle's
  ||| installations, each at most once along a chain).
  importViewsOf : (fuel : Nat) -> (cs : CheckedSchema) -> BundleImports -> Outcome ImportViews
  importViewsOf fuel cs b =
    let root = schemaRoot (envOf cs) in
    mapOutcome (MkImportViews (userNameText root) . mapFromList) (traverseO one (filter (\k => contractConsumer k == root) b.contracts))
    where
      -- the import's columns, by name, as positions in its heading
      importColumns : ImportContract -> Lookup (List (String, Bits32))
      importColumns k = case relationNamed cs (contractRelation k) of
        Found r => Found (map (\c => (userNameText (columnName cs c), cast (columnPos c))) (neToList (columns cs r)))
        Missing => Missing
      -- a derived publication's planned read, planned in its publisher's own catalogue, its advice re-rootable: one
      -- naming a subplan of its own is refused
      -- beside it, the read at each prefix of the relation's declared key (`declared`, its columns' names), the prefix
      -- as positions in the import's heading
      derivedPlan : ImportContract -> CheckedInstallation -> List String -> Outcome ImportPlan
      derivedPlan k pi declared = case fuel of
        Z => ice (Missed (LookupMember MInstallation WholeInstallation))
        S f => planWith f pi b (\_, _, _, _, pc, _ =>
          let pub = contractPublication k in
          let prefixes = sortBy (comparing bound) (filter (\a => a.publication == pub) (plannedPublicationKeyAdvice pc)) in
          case (findFirst (\d => (derivedReadPublication d).publication == pub) (plannedPublicationReads pc), importColumns k) of
            (Found d, Found cols) =>
              let whole = (derivedReadAdvice d).items in
              if any namesSubplan (whole ++ concatMap (\a => a.advice.items) prefixes) then notYet [] DerivedImportWithSubplans
              else mapOutcome (SeeksDerived whole)
                     (traverseO (\a => case traverse (\n => lookup n cols) (take a.bound declared) of
                                         Just ps => Done (MkDerivedSeek ps a.advice.items)
                                         Nothing => ice (Missed (LookupMember MKey (SubjectRelation (contractRelation k)))))
                                prefixes)
            _ => ice (Missed (LookupDecl (MkDeclPath DeclPublication pub))))
      -- how the publisher holds the publication's rows
      planOf : ImportContract -> Outcome ImportPlan
      planOf k =
        let bound = map (\a => attrNameText a.columnName) (neToList (contractBinding k)) in
        case findFirst (\m => fst m == contractPublisher k) b.members of
          Missing => ice (Missed (LookupMember MInstallation WholeInstallation))
          Found (_, pi) =>
            let ps = installationSchema pi in
            case findFirst (\p => declName (envOf ps) p == contractPublication k) (declarations (envOf ps) KPublication) of
              Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation (contractPublication k))))
              Found p =>
                let rel = publicationRelation ps p
                    named = \key => map (\c => userNameText (columnName ps c)) (neToList key) in
                case definition ps rel of
                  DerivedBody _ =>
                    derivedPlan k pi (map (\c => userNameText (columnName ps c)) (neToList (primaryKey ps rel)))
                  _ => case findFirst (\key => andB (all (\n => elem n bound) (named key)) (length (named key) == length bound)) (neToList (publicationKeys ps p)) of
                    Missing => ice (Missed (LookupMember MKey (SubjectRelation (declName (envOf ps) rel))))
                    Found key => case findFirst (\ix => ix.indexRel == rel && map columnPos (neToList ix.indexCols) == map columnPos (neToList key)) (keyIndexesOf ps) of
                      Found ix => case (importColumns k, named key) of
                        (Found cols, names) => case traverse (\n => lookup n cols) names of
                          Just ps' => mapOutcome (\q => SeeksKey q ps') (indexName ps ix)
                          Nothing => ice (Missed (LookupMember MKey (SubjectRelation (contractRelation k))))
                        (Missing, _) => ice (Missed (LookupDecl (MkDeclPath DeclRelation (contractRelation k))))
                      Missing => ice (Missed (LookupMember MKey (SubjectRelation (declName (envOf ps) rel))))
      one : ImportContract -> Outcome (QualName, ImportBarriers)
      one k = case barrierViews k of
        Left ice => Internal ice
        Right vs =>
          mapOutcome (\plan => (contractRelation k, MkImportBarriers (userNameText (contractPublisher k)) (contractPublication k)
                    (mapFromList (map (\(u ** v) => (userNameText u, barrierViewName v)) vs)) plan)) (planOf k)

  ||| The front half of an installation's lowering, each part derived once: its imports' views, its constraint plans,
  ||| storage, access proofs, spelling and planned catalogue, handed to `k`.
  planWith : (fuel : Nat) -> (i : CheckedInstallation) -> BundleImports
          -> ((plans : ConstraintPlans) -> (sp : StoragePlan) -> (proofs : AccessProofs (SetRoster (installationLogical i)))
              -> (spelling : Spelling (SetRoster (installationLogical i)))
              -> (pc : PlannedCatalogue {r = SetRoster (installationLogical i)} (schemaOf (installationLogical i)) proofs)
              -> List (LoadSeeks (schemaOf (installationLogical i)) (catalogueIndexes pc)) -> Outcome a)
          -> Outcome a
  planWith fuel i imports k =
    andThen (importViewsOf fuel (schemaOf (installationLogical i)) imports) (\iv =>
    andThen (entailConstraints (schemaOf (installationLogical i)) (installationLogical i)) (\plans =>
    let sp = storagePlanOf (installationLogical i) in
    andThen (proveAccess plans sp (installationLogical i)) (\proofs =>
    andThen (spellingOf (schemaOf (installationLogical i)) (installationCodebook i)) (\spelling =>
    -- a load's law probes are demands of the index plan: its laws are built first
    andThen (loadPlansOf (installationLogical i) (installationCodebook i) spelling) (\loads =>
    andThen (planCatalogue (installationLogical i) proofs spelling (indexName (schemaOf (installationLogical i))) iv (loadsDemands loads)) (\(pc ** seeks) =>
    k plans sp proofs spelling pc (loadSeeksOf loads seeks)))))))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Each import of the consumer `cs`, from the contracts whose consumer it is: each offered principal's barrier view, how
||| its publisher holds its rows (a table, sought by the publisher's index of the publication's declared key the
||| contract's binding is; or a derived relation, read by its publisher's planned publication read, whose advice the
||| reader re-roots, as its publisher's own lowering planned it: PublisherPlans) and the import's own key positions.
importViewsOf : (cs : CheckedSchema) -> BundleImports -> Outcome ImportViews
importViewsOf cs b =
  let root = schemaRoot (envOf cs) in
  mapOutcome (MkImportViews (userNameText root) . mapFromList) (traverseO one (filter (\k => contractConsumer k == root) b.contracts))
  where
    -- the import's columns, by name, as positions in its heading
    importColumns : ImportContract -> Lookup (List (String, Bits32))
    importColumns k = case relationNamed cs (contractRelation k) of
      Found r => Found (map (\c => (userNameText (columnName cs c), cast (columnPos c))) (neToList (columns cs r)))
      Missing => Missing
    -- a derived publication's planned read, as its publisher's own lowering planned it (PublisherPlans), its advice
    -- re-rootable: one naming a subplan of its own is refused
    -- beside it, the read at each prefix of the relation's declared key (`declared`, its columns' names), the prefix
    -- as positions in the import's heading
    derivedPlan : ImportContract -> PublisherPlans -> List String -> Outcome ImportPlan
    derivedPlan k plans declared =
        let pub = contractPublication k in
        let prefixes = sortBy (comparing bound) (filter (\a => a.publication == pub) plans.prefixes) in
        case (findFirst (\(p, _) => p == pub) plans.reads, importColumns k) of
          (Found (_, advice), Found cols) =>
            let whole = advice.items in
            if any namesSubplan (whole ++ concatMap (\a => a.advice.items) prefixes) then notYet [] DerivedImportWithSubplans
            else mapOutcome (SeeksDerived whole)
                   (traverseO (\a => case traverse (\n => lookup n cols) (take a.bound declared) of
                                       Just ps => Done (MkDerivedSeek ps a.advice.items)
                                       Nothing => ice (Missed (LookupMember MKey (SubjectRelation (contractRelation k)))))
                              prefixes)
          _ => ice (Missed (LookupDecl (MkDeclPath DeclPublication pub)))
    -- how the publisher holds the publication's rows
    planOf : ImportContract -> Outcome ImportPlan
    planOf k =
      let bound = map (\a => attrNameText a.columnName) (neToList (contractBinding k)) in
      case findFirst (\m => fst m == contractPublisher k) b.members of
        Missing => ice (Missed (LookupMember MInstallation WholeInstallation))
        Found (_, pub) =>
          let ps = installationSchema pub.installation in
          case findFirst (\p => declName (envOf ps) p == contractPublication k) (declarations (envOf ps) KPublication) of
            Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation (contractPublication k))))
            Found p =>
              let rel = publicationRelation ps p
                  named = \key => map (\c => userNameText (columnName ps c)) (neToList key) in
              case definition ps rel of
                DerivedBody _ =>
                  derivedPlan k pub.plans (map (\c => userNameText (columnName ps c)) (neToList (primaryKey ps rel)))
                _ => case findFirst (\key => andB (all (\n => elem n bound) (named key)) (length (named key) == length bound)) (neToList (publicationKeys ps p)) of
                  Missing => ice (Missed (LookupMember MKey (SubjectRelation (declName (envOf ps) rel))))
                  Found key => case findFirst (\ix => ix.indexRel == rel && map columnPos (neToList ix.indexCols) == map columnPos (neToList key)) (keyIndexesOf ps) of
                    Found ix => case (importColumns k, named key) of
                      (Found cols, names) => case traverse (\n => lookup n cols) names of
                        Just ps' => mapOutcome (\q => SeeksKey q ps') (indexName ps ix)
                        Nothing => ice (Missed (LookupMember MKey (SubjectRelation (contractRelation k))))
                      (Missing, _) => ice (Missed (LookupDecl (MkDeclPath DeclRelation (contractRelation k))))
                    Missing => ice (Missed (LookupMember MKey (SubjectRelation (declName (envOf ps) rel))))
    one : ImportContract -> Outcome (QualName, ImportBarriers)
    one k = let vs = barrierViews k in
        mapOutcome (\plan => (contractRelation k, MkImportBarriers (userNameText (contractPublisher k)) (contractPublication k)
                  (mapFromList (map (\(u ** v) => (userNameText u, barrierViewName v)) vs)) plan)) (planOf k)

||| The front half of an installation's lowering, each part derived once: its imports' views, its constraint plans,
||| storage, access proofs, spelling and planned catalogue, handed to `k`.
planWith : (i : CheckedInstallation) -> BundleImports
        -> ((plans : ConstraintPlans) -> (sp : StoragePlan) -> (proofs : AccessProofs (SetRoster (installationLogical i)))
            -> (spelling : Spelling (SetRoster (installationLogical i)))
            -> (pc : PlannedCatalogue {r = SetRoster (installationLogical i)} (schemaOf (installationLogical i)) proofs)
            -> List (LoadSeeks (schemaOf (installationLogical i)) (catalogueIndexes pc)) -> Outcome a)
        -> Outcome a
planWith i imports k =
  andThen (importViewsOf (schemaOf (installationLogical i)) imports) (\iv =>
  andThen (entailConstraints (schemaOf (installationLogical i)) (installationLogical i)) (\plans =>
  let sp = storagePlanOf (installationLogical i) in
  andThen (proveAccess plans sp (installationLogical i)) (\proofs =>
  andThen (spellingOf i) (\spelling =>
  -- a load's law probes are demands of the index plan: its laws are built first
  andThen (loadPlansOf (installationLogical i) (installationCodebook i) spelling) (\loads =>
  andThen (planCatalogue (installationLogical i) proofs spelling (indexName (schemaOf (installationLogical i))) iv (loadsDemands loads)) (\(pc ** seeks) =>
  k plans sp proofs spelling pc (loadSeeksOf loads seeks)))))))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The one lowering of a checked installation, the one the CLI's generate answers from and every test lowers by: its
||| constraint plans, storage, access proofs, spelling and planned catalogue, each derived once from the installation,
||| then its programs, objects and logins. The codebook is read once, before anything is spelled, so the plan's
||| literals, the domains' CHECKs and the wire codecs read the same live codes: the checked installation's
||| (installationCodebook), its history's codes carried to this version, never recomputed here. `contracts` are the
||| request's import contracts (Check.Published): a program reading an import of this installation reads it through
||| each calling principal's barrier view.
export
lower : InstallerPrivilege -> AdviceMode -> (i : CheckedInstallation) -> BundleImports -> Outcome (LoweredPrograms i)
lower installer advice i imports =
  let cb = installationCodebook i in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  planWith (S (length imports.members)) i imports (\plans, sp, proofs, spelling, pc, loads =>
  -- the installation's schema objects, once: its tables and domains, which a load's stages read, and its DDL
  andThen (schemaObjects (schemaOf (installationLogical i)) cb spelling.catalogue (catalogueIndexes pc) sp (plannedFills pc)) (\schema =>
  andThen (lowerParts (installationLogical i) cb spelling schema advice pc loads) (\ps =>
  andThen (objectsOf (installationLogical i) (proofViews proofs) (proofPrivileges proofs) schema spelling.catalogue installer advice (releasedReadsOf pc) ps) (\os =>
  andThen (loginSpecsOf (schemaOf (installationLogical i)) (claimWireOf (wireEnvOf cb (schemaOf (installationLogical i)))) os.schema.domains ps.programs) (\logins =>
  andThen (derivedSourcesOf pc) (\derived =>
  mapOutcome (\eps => MkLoweredPrograms cb ps.catalogue ps.robust ps.programs logins os eps derived)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  planWith i imports (\plans, sp, proofs, spelling, pc, loads =>
  -- the installation's schema objects, once: its tables and domains, which a load's stages read, and its DDL
  andThen (schemaObjects (schemaOf (installationLogical i)) cb spelling.catalogue (catalogueIndexes pc) sp (plannedFills pc)) (\schema =>
  andThen (lowerParts (installationLogical i) cb spelling schema advice pc loads) (\ps =>
  andThen (objectsOf (installationLogical i) (installationWatches i) (proofViews proofs) (proofPrivileges proofs) schema spelling.catalogue installer advice (releasedReadsOf pc) ps) (\os =>
  andThen (loginSpecsOf (schemaOf (installationLogical i)) (claimWireOf (wireEnvOf cb (schemaOf (installationLogical i)))) os.schema.domains ps.programs (roleAdmissionOf {rp = ps.robust} ps.programs)) (\logins =>
  andThen (derivedSourcesOf pc) (\derived =>
  mapOutcome (\eps => MkLoweredPrograms cb ps.catalogue ps.robust ps.programs logins os eps derived (publisherPlansOf pc))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (loginEndpointsOf (installationLogical i) proofs ps.programs logins)))))))

||| The DDL of an installation, one statement per object, in its order.
export
installationDdl : List (DbObject ev) -> List String
installationDdl os = map (++ ";") (concatMap (\o => map render (neToList (ddlSql o))) os)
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
