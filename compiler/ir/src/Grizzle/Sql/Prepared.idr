||| A statement as the extended protocol sends it: its text, advice, each `$n`'s type and its result columns; its
||| protocol name is derived from them (`preparedName`). A view for printing (the contract's JSON, the verifier's cases), never a statement of a program: a
||| program holds its statements by their typed sources (Plan.Entry's `Stmt`, Program's call and protocol statements),
||| and each source's own function gives its prepared form.
module Grizzle.Sql.Prepared

import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print

%default total

||| A result column: the name PostgreSQL reports for it and its type.
public export
record Column where
  constructor MkColumn
  name : String
  type : SqlType

public export
record Prepared where
  constructor MkPrepared
  text : String
  advice : Advice
  ||| Each `$n`'s type, in order: the type the server infers for it (the text casts a parameter wherever its type is
  ||| not the context's).
  params : List SqlType
  columns : List Column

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

||| The content name of a statement: the base32 SHA-256 of its text, parameter types, columns and advice
||| (domain-separated), so one name never denotes two statements.
export
statementContent : String -> Advice -> List SqlType -> List Column -> ContentName
statementContent text advice params columns =
  contentNameOf (sha256Domain (digestDomain "grizzle.statement.v1" Refl)
    (concatBytesList
      ([framed text, framed (printAdvice advice), framed (show (length params))]
        ++ map (framed . wireTypeText) params
        ++ [framed (show (length columns))]
        ++ concatMap (\c => [framed (name c), framed (wireTypeText (type c))]) columns)))

||| A statement's protocol name: `s_` and the content name of what it holds, so one name never denotes two statements
||| and no statement carries a name of another's.
export
preparedName : Prepared -> SqlIdent
preparedName p = spell (Content Statement (statementContent p.text p.advice p.params p.columns))

||| The verifier's prepared name of a statement: `v_` and the statement's own content name.
export
verifyName : Prepared -> SqlIdent
verifyName p = spell (Content VerifyPrepared (statementContent p.text p.advice p.params p.columns))
