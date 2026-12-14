||| Bjorn's live-reader acceptance (14 Dec), on the checker's own resolution (Check.Published): OLD Analytics reads
||| QTI's Item.title; NEW Analytics drops that read; NEW QTI publishes Item without title.
|||
||| - while OLD Analytics is still leased, the plan is refused, typed (the checker's refusal for the live read), before
|||   any SQL: each endpoint checks on its own, the live reader does not;
||| - once OLD Analytics is released (no longer in the live set) the same change passes;
||| - while QTI keeps title, the live reader's evidence is one fresh ResolvedRead per live read.
module LiveReaderTest

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Desc.Interface
import Grizzle.Check.Schema.Verdict
import Grizzle.Check.Published
import Grizzle.Migrate.Live
import System

%default total

item : QualName
item = MkQualName (MkSchemaName "QTI") "Item"

idA : Attribute
idA = MkAttribute "id" TyInt4

titleA : Attribute
titleA = MkAttribute "title" TyText

withTitle : Heading
withTitle = MkHeading item [idA, titleA] Refl

withoutTitle : Heading
withoutTitle = MkHeading item [idA] Refl

-- QTI's checked catalog: Item published to Analytics' reader principal.
catalog : RootName -> RootName -> UserName -> Heading -> TargetCatalog
catalog q a who h = targetCatalog q [Publish a who (sha256Utf8 "QTI.Item.policy") (MkRelRef item h (neSingleton (neSingleton 0)))]

-- OLD Analytics' bound query reads Item.id and Item.title, binding id.
occurrence : RootName -> RootName -> UserName -> Occurrence
occurrence q a who =
  MkOccurrence (MkDeclPath DeclQuery (MkQualName (MkSchemaName "Analytics") "itemTitles")) a who q item
    (MkNonEmpty idA [titleA]) ["id"]

refused : Either (NonEmpty LiveBroken) (LiveEvidence next live) -> Bool
refused (Left (MkNonEmpty b [])) = True
refused _ = False

passes : Nat -> Either (NonEmpty LiveBroken) (LiveEvidence next live) -> Bool
passes n (Right ev) = length (liveBindings ev) == n
passes _ _ = False

checks : RootName -> RootName -> UserName -> List (String, Bool)
checks q a who =
  case resolveRead [] (catalog q a who withTitle) (occurrence q a who) of
    Accepted old =>
      let oldAnalytics = [MkLiveReader a (sha256Utf8 "Analytics-old") [old]]
          nextQti = [catalog q a who withoutTitle] in
      [ ("QTI dropping title is refused while OLD Analytics, which reads it, is still leased", refused (checkLive nextQti oldAnalytics))
      , ("once OLD Analytics is released the same change passes", passes 0 (checkLive nextQti []))
      , ("while QTI keeps title, the live reader holds one fresh resolution per live read",
          passes 1 (checkLive [catalog q a who withTitle] oldAnalytics)) ]
    Declined _ => [("OLD Analytics' read resolves against QTI's catalog with title", False)]

export
checkLiveReaders : IO ()
checkLiveReaders = case (userName "QTI", userName "Analytics", userName "reader") of
  (IsUserName q, IsUserName a, IsUserName who) =>
    let all = checks q a who in
    case filter (not . snd) all of
      [] => putStrLn ("grizzle-ddl: a live reader refuses the change it would not survive (" ++ show (length all) ++ " checks)")
      fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
  _ => do putStrLn "FAILED: the test's names"; exitFailure
