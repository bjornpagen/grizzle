||| A publication's name is its exact projection (Bjorn, ruling 1): the provider, the consumer, the principal, the
||| transitive definition digest, the heading and the keys. It holds across a publisher redeploy that changes none of
||| them (a new ordinal, a new contract, another publication beside it) and moves when any one of them changes.
module PublicationNameTest

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Migrate.Installation
import System

%default total

item : QualName
item = MkQualName (MkSchemaName "qti") "Item"

-- The relation the publisher offers, and the projections a reader may request of it.
offered : Heading
offered = MkHeading [MkAttribute (Authored (userNameLit "id")) TyInt4, MkAttribute (Authored (userNameLit "issued")) TyDate, MkAttribute (Authored (userNameLit "label")) TyText] Refl

narrow : Heading
narrow = MkHeading [MkAttribute (Authored (userNameLit "id")) TyInt4, MkAttribute (Authored (userNameLit "label")) TyText] Refl

-- One projection: the consumer, the principal, the definition digest, the heading and the keys.
record Shape where
  constructor MkShape
  publisher  : RootName
  consumer   : RootName
  principal  : UserName
  definition : String
  heading    : Heading
  keys       : NonEmpty (NonEmpty Nat)

publish : Shape -> Heading -> PublishedRelation
publish s h = Publish s.consumer s.principal (sha256Utf8 s.definition) (MkRelRef item h s.keys [])

-- The publisher at a version (its predecessor and contract) with, beside the shape's publication, `others`; the
-- consumer reading the shape. The name of the one read edge, or none.
nameOf : Predecessor -> String -> List PublishedRelation -> Shape -> List ContentName
nameOf from contract others s =
  case admit [ MkGeneration from (sha256Utf8 contract) (publish s offered :: others) []
             , MkGeneration (Initial s.consumer) (sha256Utf8 "reader") [] [Reads s.publisher (publish s s.heading)] ] of
    Right c => map publicationName (readDependencies c)
    Left _ => []

checks : RootName -> RootName -> RootName -> UserName -> UserName -> List (String, Bool)
checks q a m read audit =
  let base = MkShape q a read "visible" offered (neSingleton (neSingleton 0))
      first = nameOf (Initial q) "export" [] base
      named = \s => nameOf (Initial s.publisher) "export" [] s in
  [ ("the read has one name", length first == 1)
  , ("a publisher redeploy (new ordinal and contract, another publication beside) keeps the name",
      nameOf (Following (MkVersion q 0 (sha256Utf8 "export"))) "export-2"
        [Publish m read (sha256Utf8 "other") (MkRelRef item offered (neSingleton (neSingleton 0)) [])] base == first)
  , ("another provider renames it", named ({ publisher := m, consumer := a } base) /= first)
  , ("another consumer renames it", named ({ consumer := m } base) /= first)
  , ("another principal renames it", named ({ principal := audit } base) /= first)
  , ("another definition (domain semantics or policy) renames it", named ({ definition := "visible-2" } base) /= first)
  , ("another heading renames it", named ({ heading := narrow } base) /= first)
  , ("other keys rename it", case named ({ keys := MkNonEmpty (neSingleton 0) [neSingleton 2] } base) of
      [] => False
      n => n /= first) ]

export
checkPublicationNames : IO ()
checkPublicationNames = case (userName "qti", userName "analytics", userName "metis", userName "read", userName "audit") of
  (IsUserName q, IsUserName a, IsUserName m, IsUserName r, IsUserName au) =>
    let all = checks q a m r au in
    case filter (not . snd) all of
      [] => putStrLn ("grizzle-ddl: a publication's name is its projection (" ++ show (length all) ++ " checks)")
      fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
  _ => do putStrLn "FAILED: the test's names"; exitFailure
