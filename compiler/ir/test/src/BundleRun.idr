||| A request's installations checked together (Check.Published.checkBundle): QTI's publisher fixture offering
||| Qti.items (Item's id and title) to Web's principal visitor, and the e2e fixture importing it as Zone; each edit of
||| either refused at the consumer's node with its code, or the bundle's one contract read back.
module BundleRun

import Grizzle.PgAxiom
import Data.List
import Data.List.Elem
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Check.Installation
import Grizzle.Check.Published

%default total

-- The text with its first occurrence of `old` replaced (the whole text when there is none).
replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

-- QTI's publisher: Item(id int4, title int4) keyed by id, its publication `items` of both to `recipient`'s visitor.
publisher : String -> String
publisher recipient =
  "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],"
  ++ "\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],"
  ++ "\"principals\":[],\"psqlLogins\":[],\"publications\":[{\"attributes\":[\"id\",\"title\"],\"name\":\"items\","
  ++ "\"recipients\":[{\"installation\":\"" ++ recipient ++ "\",\"principal\":\"visitor\"}],\"relation\":\"Item\"}],"
  ++ "\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},"
  ++ "\"writing\":{\"kind\":\"caller\"}},{\"name\":\"title\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],"
  ++ "\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"}],"
  ++ "\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\","
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":16}"

-- The digest of Qti.items' definition (Check.Schema.Publication.publicationDigest), which the consumer pins.
pinned : String
pinned = "62bf8397d69e5277b89dc54e976d0819aca1ee7695197733088bc1b651e1c26b"

-- Any other definition's digest, pinned by a consumer written against a publication since changed.
stale : String
stale = "1111111111111111111111111111111111111111111111111111111111111111"

-- The e2e fixture importing Zone, of `heading` (its attributes' canonical text) keyed by `key`, from Qti's Qti.items.
consumer : String -> String -> String -> String
consumer heading key =
  replaceFirst "\"name\":\"Tag\"}],\"snapshots\":[],\"sums\":"
    ("\"name\":\"Tag\"},{\"definition\":{\"heading\":[" ++ heading ++ "],\"key\":[\"" ++ key ++ "\"],\"kind\":\"imported\","
      ++ "\"source\":{\"definition\":\"" ++ pinned ++ "\",\"installation\":\"Qti\",\"publication\":\"items\",\"publicationSchema\":\"Qti\"}},"
      ++ "\"name\":\"Zone\"}],\"snapshots\":[],\"sums\":")

idInt4 : String
idInt4 = "{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}"

-- An installation checked alone, or what refused it.
installation : (0 pg : Pg19Assumed) -> String -> Either String CheckedInstallation
installation pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded _ => Left "does not decode"
  Decoded i => case (checkInstallation pg) Fresh i of
    Done c => Right c
    Refused (MkNonEmpty r _) => Left ("refused: " ++ refusalCode r)
    Internal ice => Left (renderDoc (iceDoc ice))

-- The bundle of the texts, each checked alone first.
bundle : (0 pg : Pg19Assumed) -> List String -> Either String BundleCheck
bundle pg texts = case traverse (installation pg) texts of
  Left e => Left e
  Right [] => Left "no installation"
  Right (c :: cs) => Right (checkBundle (MkNonEmpty c cs))

-- A qualified name's text.
qualText : QualName -> String
qualText q = q.schema.schemaText ++ "." ++ q.name

-- The bundle's one contract, as text.
contractText : Either String BundleCheck -> String
contractText (Right (Bundled b)) = case bundleContracts b of
  [k] => userNameText (contractConsumer k) ++ " " ++ qualText (contractRelation k) ++ " <- " ++ userNameText (contractPublisher k) ++ " " ++ qualText (contractPublication k)
         ++ " to " ++ joinBy "," (map userNameText (neToList (contractOfferedTo k))) ++ " by " ++ joinBy "," (map (userNameText . (.attributeName)) (neToList (contractBinding k)))
  _ => "not one contract"
contractText (Right (BundleRefused rs)) = "refused: " ++ joinBy "; " (map (\r => refusalCode r.refusal) (neToList rs))
contractText (Right (BundleIce ice)) = renderDoc (iceDoc ice)
contractText (Left e) = e

-- The bundle's one contract's barrier views, as text: each view's schema and name.
viewsText : Either String BundleCheck -> String
viewsText (Right (Bundled b)) = case bundleContracts b of
  [k] => case barrierViews k of
    Right vs => joinBy "," (map (\(_ ** v) => identText (barrierViewName v).schema ++ "." ++ identText (barrierViewName v).name) vs)
    Left ice => renderDoc (iceDoc ice)
  _ => "not one contract"
viewsText _ = "not bundled"

-- The barrier views of an import, minted by the checker's contract alone.
offeredViews : (imp : ImportContract) -> Either Ice (List (u ** BarrierViewRef u imp))
offeredViews = barrierViews

-- bug B24 (control offeredViews): a principal's barrier view over an import built outside the checker, so a view
-- names a principal the publication is not offered to
failing "MkBarrierViewRef is private"
  forgedView : (imp : ImportContract) -> (u : UserName) -> QualIdent -> (0 p : Elem u (neToList (contractOfferedTo imp))) -> BarrierViewRef u imp
  forgedView _ _ q p = MkBarrierViewRef q p

-- bug B24 (control offeredViews): an import's contract built outside checkBundle, so its offered principals and key
-- are no checked publication's
failing "MkImportContract is private"
  forgedContract : ImportContract -> ImportContract
  forgedContract k = MkImportContract (contractConsumer k) (contractRelation k) (contractPublisher k) (contractPublication k)
                                      (contractDefinition k) (contractOfferedTo k) (contractHeading k) (contractBinding k)

-- The bundle refused once, at `p` of `root`'s description, with `code`.
refusedOnce : Either String BundleCheck -> String -> JsonPath -> String -> Bool
refusedOnce (Right (BundleRefused (MkNonEmpty r []))) root p code =
  andB (userNameText r.installation == root) (andB (refusalCode r.refusal == code) (case r.refusal of
    MkRefusal (InDescription q) _ => q == p
    _ => False))
refusedOnce _ _ _ _ = False

zoneAt : List JsonSegment -> JsonPath
zoneAt rest = [AtKey "schemas", AtIndex 0, AtKey "relations", AtIndex 2] ++ rest

||| Each case checked; True when every one holds.
export covering
bundleChecks : IO Bool
bundleChecks = do
  pg <- assumePg19
  Right e2e <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); pure False
  let web = consumer idInt4 "id" e2e
      results =
        [ ("an import of a publication offered to its principal is one contract, keyed by the publication's key",
            contractText ((bundle pg) [publisher "Web", web]) == "Web Web.Zone <- Qti Qti.items to visitor by id")
        , ("an import's barrier views are one per principal it is offered to, in the consumer's imports schema",
            viewsText ((bundle pg) [publisher "Web", web]) == "Web__imports.visitor__Zone")
        , ("an import whose publisher the request does not hold is refused GZ1109 at its source's installation",
            refusedOnce ((bundle pg) [web]) "Web" (zoneAt [AtKey "definition", AtKey "source", AtKey "installation"]) "GZ1109")
        , ("an import of a publication offered to another installation is refused GZ1101 at its source's publication",
            refusedOnce ((bundle pg) [publisher "Other", web]) "Web" (zoneAt [AtKey "definition", AtKey "source", AtKey "publication"]) "GZ1101")
        , ("an import reading an attribute at another domain than its publication's is refused GZ1103 at that attribute",
            refusedOnce ((bundle pg) [publisher "Web", consumer "{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}}" "id" e2e])
                        "Web" (zoneAt [AtKey "definition", AtKey "heading", AtIndex 0]) "GZ1103")
        , ("an import keyed by no key of its publication is refused GZ1104 at its key",
            refusedOnce ((bundle pg) [publisher "Web", consumer (idInt4 ++ ",{\"name\":\"title\",\"type\":{\"kind\":\"int4\"}}") "title" e2e])
                        "Web" (zoneAt [AtKey "key"]) "GZ1104")
        , ("an import pinned to a definition its publisher no longer has is refused GZ1110 at its source's definition",
            refusedOnce ((bundle pg) [publisher "Web", replaceFirst pinned stale web]) "Web"
                        (zoneAt [AtKey "definition", AtKey "source", AtKey "definition"]) "GZ1110")
        , ("a request holding two installations of one root is the request's own bug",
            case (bundle pg) [publisher "Web", publisher "Web"] of { Right (BundleIce _) => True; _ => False }) ]
  oks <- traverse (\(l, ok) => do putStrLn ((if ok then "ok   " else "FAIL ") ++ l); pure ok) results
  pure (all id oks)
