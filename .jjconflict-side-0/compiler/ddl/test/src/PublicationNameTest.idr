||| A publication's name is its exact projection (Bjorn, ruling 1): the provider, the consumer, the principal, the
||| transitive definition digest, the heading and the keys. It holds across a publisher redeploy that changes none of
||| them (a new ordinal, a new contract, another publication beside it) and moves when any one of them changes.
module PublicationNameTest

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Migrate.Installation
import System

%default total

item : QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
item = MkQualName (MkSchemaName "qti") (userNameLit "Item")

-- A published column: its name, its spelling and its type definition's pin.
col : (n : String) -> {auto 0 named : isIdentName n = True} -> TypeSpelling -> String -> PublishedColumn
col n t pin = MkPublishedColumn (Authored (identNameLit n)) t (sha256Utf8 pin)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
item = MkQualName (MkSchemaName "qti") "Item"

-- A published column: its name, its spelling and its type definition's pin.
col : (n : String) -> {auto 0 named : isUserName n = True} -> TypeSpelling -> String -> PublishedColumn
col n t pin = MkPublishedColumn (Authored (userNameLit n)) t (sha256Utf8 pin)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The relation the publisher offers, and the projections a reader may request of it.
offered : List PublishedColumn
offered = [col "id" SpellInt4 "int4", col "issued" SpellDate "date", col "label" SpellText "text"]

narrow : List PublishedColumn
narrow = [col "id" SpellInt4 "int4", col "label" SpellText "text"]

-- The same heading, its label of another type definition under the one spelling.
repinned : List PublishedColumn
repinned = [col "id" SpellInt4 "int4", col "issued" SpellDate "date", col "label" SpellText "text, redefined"]

-- One projection: the consumer, the principal, the definition digest, the heading and the keys.
record Shape where
  constructor MkShape
  publisher  : RootName
  consumer   : RootName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  principal  : IdentName
=======
  principal  : UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  principal  : UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  definition : String
  heading    : List PublishedColumn
  offers     : List PublishedColumn
  keys       : NonEmpty (NonEmpty Nat)

publish : Shape -> List PublishedColumn -> PublishedRelation
publish s h = Publish s.consumer s.principal (sha256Utf8 s.definition) (MkPublishedRef item h s.keys)

-- The publisher at a version (its predecessor and contract) with, beside the shape's publication, `others`; the
-- consumer reading the shape. The name of the one read edge, or none.
nameOf : Predecessor -> String -> List PublishedRelation -> Shape -> List ContentName
nameOf from contract others s =
  case admit [ MkGeneration from (sha256Utf8 contract) (publish s s.offers :: others) []
             , MkGeneration (Initial s.consumer) (sha256Utf8 "reader") [] [Reads s.publisher (publish s s.heading)] ] of
    Right c => map publicationName (readDependencies c)
    Left _ => []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
checks : RootName -> RootName -> RootName -> IdentName -> IdentName -> List (String, Bool)
=======
checks : RootName -> RootName -> RootName -> UserName -> UserName -> List (String, Bool)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
checks : RootName -> RootName -> RootName -> UserName -> UserName -> List (String, Bool)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
checks q a m read audit =
  let base = MkShape q a read "visible" offered offered (neSingleton (neSingleton 0))
      first = nameOf (Initial q) "export" [] base
      named = \s => nameOf (Initial s.publisher) "export" [] s in
  [ ("the read has one name", length first == 1)
  , ("a publisher redeploy (new ordinal and contract, another publication beside) keeps the name",
      nameOf (Following (MkVersion q 0 (sha256Utf8 "export"))) "export-2"
        [Publish m read (sha256Utf8 "other") (MkPublishedRef item offered (neSingleton (neSingleton 0)))] base == first)
  , ("another provider renames it", named ({ publisher := m, consumer := a } base) /= first)
  , ("another consumer renames it", named ({ consumer := m } base) /= first)
  , ("another principal renames it", named ({ principal := audit } base) /= first)
  , ("another definition (domain semantics or policy) renames it", named ({ definition := "visible-2" } base) /= first)
  , ("another heading renames it", named ({ heading := narrow } base) /= first)
  , ("a column of another type definition under the same spelling renames it",
      case named ({ heading := repinned, offers := repinned } base) of
        [] => False
        n => n /= first)
  , ("other keys rename it", case named ({ keys := MkNonEmpty (neSingleton 0) [neSingleton 2] } base) of
      [] => False
      n => n /= first) ]

export
checkPublicationNames : IO ()
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
checkPublicationNames = case (identName "qti", identName "analytics", identName "metis", identName "read", identName "audit") of
  (IsIdentName q, IsIdentName a, IsIdentName m, IsIdentName r, IsIdentName au) =>
=======
checkPublicationNames = case (userName "qti", userName "analytics", userName "metis", userName "read", userName "audit") of
  (IsUserName q, IsUserName a, IsUserName m, IsUserName r, IsUserName au) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
checkPublicationNames = case (userName "qti", userName "analytics", userName "metis", userName "read", userName "audit") of
  (IsUserName q, IsUserName a, IsUserName m, IsUserName r, IsUserName au) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    let all = checks q a m r au in
    case filter (not . snd) all of
      [] => putStrLn ("grizzle-ddl: a publication's name is its projection (" ++ show (length all) ++ " checks)")
      fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
  _ => do putStrLn "FAILED: the test's names"; exitFailure
