||| A request's installations checked together (Check.Published.checkBundle): QTI's publisher fixture offering
||| Qti.items (Item's id and title) to Web's principal visitor, and the e2e fixture importing it as Zone; each edit of
||| either refused at the consumer's node with its code, or the bundle's one contract read back.
module BundleRun

import Grizzle.PgAxiom
import Data.Fin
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
import Grizzle.Json
import Grizzle.Desc.History
import Grizzle.Desc.Interface
import Grizzle.Encoding.Sha256
import Grizzle.Check.Installation
import Grizzle.Check.Published
import Grizzle.Check.Projection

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< a2b13ec1e44d39d68606b950b25e1fccd7526c73:.jjconflict-side-0/compiler/ir/test/src/BundleRun.idr
<<<<<<< 49a0d51f6d32621556b9c98d61c500f0484e301a:.jjconflict-side-0/compiler/ir/test/src/BundleRun.idr
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< c83d9c0a332eb70feda55b16b6fbcf495975e1a4:.jjconflict-side-0/compiler/ir/test/src/BundleRun.idr
<<<<<<< 54e92009e35794fd20c088d53537146b011776c1:.jjconflict-side-0/compiler/ir/test/src/BundleRun.idr
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:.jjconflict-side-0/compiler/ir/test/src/BundleRun.idr
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/ir/test/src/BundleRun.idr
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 11c448151cafbcaf08ee0862f5bf6e790b593101:compiler/ir/test/src/BundleRun.idr
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> ef716beba05743d5e764c39ca41045466f9b7b60:compiler/ir/test/src/BundleRun.idr
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 8938cedc8e5291555071084add3a0e144a9970b3:compiler/ir/test/src/BundleRun.idr
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> aeb74b250566cacf1509da245658c34e6fdacc8b:compiler/ir/test/src/BundleRun.idr
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
      ++ "\"source\":{\"definition\":{\"digest\":\"" ++ pinned ++ "\",\"kind\":\"pinnedDigest\"},\"installation\":\"Qti\",\"publication\":\"items\",\"publicationSchema\":\"Qti\"}},"
      ++ "\"name\":\"Zone\"}],\"snapshots\":[],\"sums\":")

idInt4 : String
idInt4 = "{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}"

-- An installation checked alone, or what refused it.
installation : (0 pg : Pg19Assumed) -> String -> Either String CheckedInstallation
installation pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => Left ("does not decode: " ++ u.message ++ " at " ++ printJsonPath u.path)
  Decoded i => case (checkInstallation pg) Fresh authorsOnly i of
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
qualText q = q.schema.schemaText ++ "." ++ q.name.userNameText
=======
qualText q = q.schema.schemaText ++ "." ++ q.name
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
qualText q = q.schema.schemaText ++ "." ++ q.name
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The bundle's one contract, as text.
contractText : Either String BundleCheck -> String
contractText (Right (Bundled b)) = case bundleContracts b of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  [k] => identNameText (contractConsumer k) ++ " " ++ qualText (contractRelation k) ++ " <- " ++ identNameText (contractPublisher k) ++ " " ++ qualText (contractPublication k)
         ++ " to " ++ joinBy "," (map identNameText (neToList (contractOfferedTo k))) ++ " by " ++ joinBy "," (map (attrNameText . (.columnName)) (neToList (contractBinding k)))
=======
  [k] => userNameText (contractConsumer k) ++ " " ++ qualText (contractRelation k) ++ " <- " ++ userNameText (contractPublisher k) ++ " " ++ qualText (contractPublication k)
         ++ " to " ++ joinBy "," (map userNameText (neToList (contractOfferedTo k))) ++ " by " ++ joinBy "," (map (attrNameText . (.columnName)) (neToList (contractBinding k)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [k] => userNameText (contractConsumer k) ++ " " ++ qualText (contractRelation k) ++ " <- " ++ userNameText (contractPublisher k) ++ " " ++ qualText (contractPublication k)
         ++ " to " ++ joinBy "," (map userNameText (neToList (contractOfferedTo k))) ++ " by " ++ joinBy "," (map (attrNameText . (.columnName)) (neToList (contractBinding k)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  _ => "not one contract"
contractText (Right (BundleRefused rs)) = "refused: " ++ joinBy "; " (map (\r => refusalCode r.refusal) (neToList rs))
contractText (Right (BundleIce ice)) = renderDoc (iceDoc ice)
contractText (Left e) = e

-- The bundle's one contract's barrier views, as text: each view's schema and name.
viewsText : Either String BundleCheck -> String
viewsText (Right (Bundled b)) = case bundleContracts b of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  [k] => case barrierViews k of
    Right vs => joinBy "," (map (\(_ ** v) => identText (barrierViewName v).schema ++ "." ++ identText (barrierViewName v).name) vs)
    Left ice => renderDoc (iceDoc ice)
=======
  [k] => joinBy "," (map (\(_ ** v) => identText (barrierViewName v).schema ++ "." ++ identText (barrierViewName v).name) (barrierViews k))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  [k] => joinBy "," (map (\(_ ** v) => identText (barrierViewName v).schema ++ "." ++ identText (barrierViewName v).name) (barrierViews k))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  [k] => joinBy "," (map (\(_ ** v) => identText (barrierViewName v).schema ++ "." ++ identText (barrierViewName v).name) (barrierViews k))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  _ => "not one contract"
viewsText _ = "not bundled"

-- The barrier views of an import, minted by the checker's contract alone.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
offeredViews : (imp : ImportContract) -> Either Ice (List (u ** BarrierViewRef u imp))
=======
offeredViews : (imp : ImportContract) -> List (u ** BarrierViewRef u imp)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
offeredViews : (imp : ImportContract) -> List (u ** BarrierViewRef u imp)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
offeredViews : (imp : ImportContract) -> List (u ** BarrierViewRef u imp)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
offeredViews = barrierViews

-- The publisher has an extra column before the key. Reading Zone(title) must demand title at position zero.
narrowRead : Either String BundleCheck -> Bool
narrowRead (Right (Bundled b)) = case bundleContracts b of
  [k] => case barrierViews k of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    Right [(u ** v)] =>
=======
    [(u ** v)] =>
<<<<<<< 6a6147c95fbd4c09f43097c92ce6a4724fa50f91:.jjconflict-side-0/compiler/ir/test/src/BundleRun.idr
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    [(u ** v)] =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    [(u ** v)] =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      let Reads owner p = barrierRead k u v in
      owner == contractPublisher k && publishedTo p == (contractConsumer k, u) &&
      publishedName p == contractPublication k && publishedDefinition p == contractDefinition k &&
      map (attrNameText . columnName) (publishedAttributes p) == ["title"] && map (map (attrNameText . columnName)) (publishedKeys p) == [["title"]]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
      let Reads owner (ReadOf to who (MkPublishedRef q cs ks)) = barrierRead k u v in
      owner == contractPublisher k && to == contractConsumer k && who == u && q == contractPublication k &&
      map (attrNameText . columnName) cs == ["title"] && ks == neSingleton (neSingleton 0)
>>>>>>> 7c349a95502641665525615285ceb87623872cd1:compiler/ir/test/src/BundleRun.idr
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    _ => False
  _ => False
narrowRead _ = False

-- Pin the narrower reader to the actual definition of the publisher with the key in column two.
pinnedRead : (0 pg : Pg19Assumed) -> String -> String -> Either String BundleCheck
pinnedRead pg owner reader = case installation pg owner of
  Left e => Left e
  Right checked => case installationPublishes checked of
    Done (Publishes (MkNonEmpty p [])) =>
      bundle pg [owner, replaceFirst pinned (digestHex (publishedDefinition p)) reader]
    _ => Left "expected one offer"

failing "Mismatch between"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  anotherPrincipal : (k : ImportContract) -> (u, other : IdentName) -> (0 v : BarrierViewRef u k) -> ReadDependency
  anotherPrincipal k u other v = barrierRead k other v

failing "Mismatch between"
  anotherContract : (k, other : ImportContract) -> (u : IdentName) -> (0 v : BarrierViewRef u k) -> ReadDependency
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  anotherPrincipal : (k : ImportContract) -> (u, other : UserName) -> (0 v : BarrierViewRef u k) -> ReadDependency
  anotherPrincipal k u other v = barrierRead k other v

failing "Mismatch between"
  anotherContract : (k, other : ImportContract) -> (u : UserName) -> (0 v : BarrierViewRef u k) -> ReadDependency
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  anotherContract k other u v = barrierRead other u v

-- bug B24 (control offeredViews): a principal's barrier view over an import built outside the checker, so a view
-- names a principal the publication is not offered to
failing "MkBarrierViewRef is private"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  forgedView : (imp : ImportContract) -> (u : IdentName) -> QualIdent -> (0 p : Elem u (neToList (contractOfferedTo imp))) -> BarrierViewRef u imp
=======
  forgedView : (imp : ImportContract) -> (u : UserName) -> QualIdent -> (0 p : Elem u (neToList (contractOfferedTo imp))) -> BarrierViewRef u imp
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  forgedView : (imp : ImportContract) -> (u : UserName) -> QualIdent -> (0 p : Elem u (neToList (contractOfferedTo imp))) -> BarrierViewRef u imp
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  forgedView _ _ q p = MkBarrierViewRef q p

-- bug B24 (control offeredViews): an import's contract built outside checkBundle, so its offered principals and key
-- are no checked publication's
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
-- A read states what it reads and nothing else: it holds no publication definition digest, so a publisher change outside
-- the read cannot rename its view or change the reader's generation.
failing
  readWithDefinition : RootName -> UserName -> Digest -> PublishedRef -> PublishedRead
  readWithDefinition r u d ref = ReadOf r u d ref

=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
failing "MkImportContract is private"
  forgedContract : ImportContract -> (h : List PublishedColumn) -> NonEmpty (Fin (length h)) -> ImportContract
  forgedContract k h key = MkImportContract (contractConsumer k) (contractRelation k) (contractPublisher k) (contractPublication k) h
                                            (contractDefinition k) (contractOfferedTo k) key

-- The bundle refused once, at `p` of `root`'s description, with `code`.
refusedOnce : Either String BundleCheck -> String -> JsonPath -> String -> Bool
refusedOnce (Right (BundleRefused (MkNonEmpty r []))) root p code =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  andB (identNameText r.installation == root) (andB (refusalCode r.refusal == code) (case r.refusal of
=======
  andB (userNameText r.installation == root) (andB (refusalCode r.refusal == code) (case r.refusal of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  andB (userNameText r.installation == root) (andB (refusalCode r.refusal == code) (case r.refusal of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    MkRefusal (InDescription q) _ => q == p
    _ => False))
refusedOnce _ _ _ _ = False

zoneAt : List JsonSegment -> JsonPath
zoneAt rest = [AtKey "schemas", AtIndex 0, AtKey "relations", AtIndex 2] ++ rest

-- The consumer keeps its original pin. Changes to declarations the publication reaches must invalidate it,
-- while adding an unrelated declaration before a used one cannot make catalogue slots part of the digest.
domainChecks : (0 pg : Pg19Assumed) -> String -> List (String, Bool)
domainChecks pg web =
  [ ("a projection pins a named refinement's base", changed (direct "64") (direct "32"))
  , ("a refinement's own named base is pinned", changed (nested "64") (nested "32"))
  , ("a named cast inside a refinement check is pinned", changed (checking "64") (checking "32"))
  , ("a range pins its named endpoint", changed (rangeOver "int4") (rangeOver "int8"))
  , ("an enumeration pins its handles", changed (enumerated enum "live") (enumerated enum "sent"))
  , ("a set pins its enumeration", changed (enumerated handles "live") (enumerated handles "sent"))
  , ("a sum pins its arm tags", changed (variant "64" "item") (variant "64" "book"))
  , ("a sum pins the named domain of an arm's field", changed (variant "64" "item") (variant "32" "item"))
  , ("an unrelated declaration cannot change a projection's pin", same (direct "64") (extra (direct "64"))) ]
  where
    withTitle : String -> String
    withTitle ty = replaceFirst "\"name\":\"title\",\"type\":{\"kind\":\"int4\"}" ("\"name\":\"title\",\"type\":" ++ ty) (publisher "Web")
    named : String
    named = "{\"kind\":\"refinement\",\"name\":\"ItemId\"}"
    base : String -> String
    base t = "{\"base\":" ++ t ++ ",\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"}"
    text : String -> String
    text n = base ("{\"bytes\":{\"bytes\":" ++ n ++ ",\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}")
    domains : String -> String -> String
    domains ds ty = replaceFirst "\"refinements\":[]" ("\"refinements\":[" ++ ds ++ "]") (withTitle ty)
    direct : String -> String
    direct n = domains (text n) named
    checking : String -> String
    checking n =
      let term = "{\"arg\":{\"kind\":\"value\"},\"kind\":\"cast\",\"to\":" ++ named ++ "}"
          predicate = "{\"kind\":\"check\",\"predicate\":{\"kind\":\"compare\",\"left\":" ++ term ++ ",\"op\":\"eq\",\"right\":" ++ term ++ "}}"
          source = replaceFirst "{\"kind\":\"none\"}" predicate (replaceFirst "ItemId" "Source" (text "96"))
      in domains (text n ++ "," ++ source) (replaceFirst "ItemId" "Source" named)
    nested : String -> String
    nested n = domains (text n ++ "," ++ replaceFirst "\"none\"},\"name\":\"ItemId\"}" "\"none\"},\"name\":\"Source\"}" (base named))
                       (replaceFirst "ItemId" "Source" named)
    rangeOver : String -> String
    rangeOver n = domains (base ("{\"kind\":\"" ++ n ++ "\"}")) ("{\"endpoint\":" ++ named ++ ",\"kind\":\"range\"}")
    enum : String
    enum = "{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":{\"kind\":\"every\"}}"
    handles : String
    handles = "{\"enumeration\":\"Mode\",\"kind\":\"set\"}"
    enumerated : String -> String -> String
    enumerated ty tag = replaceFirst "\"enumerations\":[]"
      ("\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"" ++ tag ++ "\"]}}]") (withTitle ty)
    variant : String -> String -> String
    variant n tag = replaceFirst "\"enumerations\":[]"
      ("\"enumerations\":[{\"name\":\"DataTag\",\"values\":{\"kind\":\"ordered\",\"values\":[\"" ++ tag ++ "\"]}}]")
      (replaceFirst "\"sums\":[]"
        ("\"sums\":[{\"arms\":[{\"attributes\":[{\"name\":\"key\",\"type\":" ++ named ++
         "}],\"check\":{\"kind\":\"none\"},\"tag\":\"" ++ tag ++ "\"}],\"name\":\"Data\",\"tags\":\"DataTag\"}]")
        (domains (text n) "{\"kind\":\"sum\",\"name\":\"Data\"}"))
    extra : String -> String
    extra = replaceFirst "\"refinements\":[" ("\"refinements\":[" ++ replaceFirst "ItemId" "Extra" (text "16") ++ ",")
    pin : String -> Lookup String
    pin owner = case installation pg owner of
      Right checked => case installationPublishes checked of
        Done (Publishes (MkNonEmpty p [])) => Found (digestHex (publishedDefinition p))
        _ => Missing
      _ => Missing
    same : String -> String -> Bool
    same a b = case (pin a, pin b) of
      (Found before, Found after) => before == after
      _ => False
    changed : String -> String -> Bool
    changed a b = case pin a of
      Found before => refusedOnce (bundle pg [b, replaceFirst pinned before web]) "Web"
                      (zoneAt [AtKey "definition", AtKey "source", AtKey "definition"]) "GZ1110"
      Missing => False

-- A schema `Shared` declaring only the ordered enumeration Color {red, `second`}.
shared : String -> String
shared second =
  "{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Color\",\"values\":"
  ++ "{\"kind\":\"ordered\",\"values\":[\"red\",\"" ++ second ++ "\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],"
  ++ "\"loginRoles\":[],\"name\":\"Shared\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],"
  ++ "\"queries\":[],\"refinements\":[],\"relations\":[],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}"

colorTy : String
colorTy = "{\"kind\":\"enum\",\"name\":\"Color\",\"only\":{\"kind\":\"every\"}}"

-- `root`'s description with Shared (Color {red, `second`}) as a layer below its one schema.
underShared : String -> String -> String -> String
underShared root second =
  replaceFirst ("{\"description\":{\"root\":\"" ++ root ++ "\",\"schemas\":[{\"bases\":[],")
               ("{\"description\":{\"root\":\"" ++ root ++ "\",\"schemas\":[" ++ shared second ++ ",{\"bases\":[\"Shared\"],")

-- QTI's publisher over Shared.Color {red, `second`}: Item gains a column `color` of it, and items publishes color and id
-- (each a set, in its names' order).
colorPublisher : String -> String
colorPublisher second =
  underShared "Qti" second
    (replaceFirst "\"attributes\":[\"id\",\"title\"]" "\"attributes\":[\"color\",\"id\"]"
      (replaceFirst "\"attributes\":[{\"name\":\"id\","
                    ("\"attributes\":[{\"name\":\"color\",\"type\":" ++ colorTy ++ ",\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",")
                    (publisher "Web")))

-- The e2e fixture over its own Shared.Color {red, `second`}, importing Zone(color, id) keyed by id.
colorReader : String -> String -> String
colorReader second e2e = underShared "Web" second (consumer ("{\"name\":\"color\",\"type\":" ++ colorTy ++ "}," ++ idInt4) "id" e2e)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The reader with its Color in a layer named `layer`, not the publisher's Shared (an importer holds a publisher's
-- domain in a layer of its own: QTI-service's analytics holds QTI's DocumentTime in analytics_content).
inLayer : String -> String -> String
inLayer layer = replaceFirst "\"Shared\"" ("\"" ++ layer ++ "\"") . replaceFirst "\"Shared\"" ("\"" ++ layer ++ "\"")

-- The reader reading Color as a set of it, where the publisher publishes the enumeration itself.
colorSetReader : String -> String
colorSetReader e2e = underShared "Web" "blue" (consumer ("{\"name\":\"color\",\"type\":{\"enumeration\":\"Color\",\"kind\":\"set\"}}," ++ idInt4) "id" e2e)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Each case checked; True when every one holds.
export covering
bundleChecks : IO Bool
bundleChecks = do
  pg <- assumePg19
  Right e2e <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); pure False
  let web = consumer idInt4 "id" e2e
      wider = replaceFirst "\"key\":[\"id\"]" "\"key\":[\"title\"]" (publisher "Web")
      narrower = consumer (replaceFirst "id" "title" idInt4) "title" e2e
      bothFields = idInt4 ++ "," ++ replaceFirst "id" "title" idInt4
      composite = replaceFirst "\"key\":[\"id\"]" "\"key\":[\"id\",\"title\"]" (publisher "Web")
      results =
        [ ("an import of a publication offered to its principal is one contract, keyed by the publication's key",
            contractText ((bundle pg) [publisher "Web", web]) == "Web Web.Zone <- Qti Qti.items to visitor by id")
        , ("an import's barrier views are one per principal it is offered to, in the consumer's imports schema",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            viewsText ((bundle pg) [publisher "Web", web]) == "__grizzle__Web__imports.visitor__Zone")
=======
            isPrefixOf "__grizzle__Web__imports.pb__" (viewsText ((bundle pg) [publisher "Web", web])) && not (isInfixOf "," (viewsText ((bundle pg) [publisher "Web", web]))))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            isPrefixOf "__grizzle__Web__imports.pb__" (viewsText ((bundle pg) [publisher "Web", web])) && not (isInfixOf "," (viewsText ((bundle pg) [publisher "Web", web]))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            isPrefixOf "__grizzle__Web__imports.pb__" (viewsText ((bundle pg) [publisher "Web", web])) && not (isInfixOf "," (viewsText ((bundle pg) [publisher "Web", web]))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        , ("a publisher cannot create an import for a principal the consumer does not declare",
            refusedOnce ((bundle pg) [replaceFirst "\"visitor\"" "\"auditor\"" (publisher "Web"), web])
                        "Web" (zoneAt [AtKey "definition", AtKey "source", AtKey "publication"]) "GZ0105")
        , ("a barrier read keeps the grant and the key at its position in the import's narrower heading",
            narrowRead (pinnedRead pg wider narrower))
        , ("a composite key in the publisher's order binds",
            contractText (pinnedRead pg composite (consumer bothFields "id\",\"title" e2e)) ==
              "Web Web.Zone <- Qti Qti.items to visitor by id,title")
        , ("reversing a published composite key is refused at the imported key",
            refusedOnce (pinnedRead pg composite (consumer bothFields "title\",\"id" e2e)) "Web"
                        (zoneAt [AtKey "definition", AtKey "key"]) "GZ1104")
        , ("an import whose publisher the request does not hold is refused GZ1109 at its source's installation",
            refusedOnce ((bundle pg) [web]) "Web" (zoneAt [AtKey "definition", AtKey "source", AtKey "installation"]) "GZ1109")
        , ("an import of a publication offered to another installation is refused GZ1101 at its source's publication",
            refusedOnce ((bundle pg) [publisher "Other", web]) "Web" (zoneAt [AtKey "definition", AtKey "source", AtKey "publication"]) "GZ1101")
        , ("an import reading an attribute at another domain than its publication's is refused GZ1103 at that attribute",
            refusedOnce ((bundle pg) [publisher "Web", consumer "{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}}" "id" e2e])
                        "Web" (zoneAt [AtKey "definition", AtKey "heading", AtIndex 0]) "GZ1103")
        , ("an import keyed by no key of its publication is refused GZ1104 at its key",
            refusedOnce ((bundle pg) [publisher "Web", consumer (idInt4 ++ ",{\"name\":\"title\",\"type\":{\"kind\":\"int4\"}}") "title" e2e])
                        "Web" (zoneAt [AtKey "definition", AtKey "key"]) "GZ1104")
        , ("an import pinned to a definition its publisher no longer has is refused GZ1110 at its source's definition",
            refusedOnce ((bundle pg) [publisher "Web", replaceFirst pinned stale web]) "Web"
                        (zoneAt [AtKey "definition", AtKey "source", AtKey "definition"]) "GZ1110")
        , ("an import of an enumeration column whose reader's enumeration of that name holds the publisher's members is one contract",
            contractText (pinnedRead pg (colorPublisher "blue") (colorReader "blue" e2e)) == "Web Web.Zone <- Qti Qti.items to visitor by id")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        , ("an import of an enumeration column whose reader holds the publisher's enumeration in a layer of another name is one contract",
            contractText (pinnedRead pg (colorPublisher "blue") (inLayer "WebShared" (colorReader "blue" e2e))) == "Web Web.Zone <- Qti Qti.items to visitor by id")
        , ("an import of an enumeration column whose reader holds other members in a layer of another name is refused GZ1103 at that column",
            refusedOnce (pinnedRead pg (colorPublisher "blue") (inLayer "WebShared" (colorReader "green" e2e))) "Web"
                        [AtKey "schemas", AtIndex 1, AtKey "relations", AtIndex 2, AtKey "definition", AtKey "heading", AtIndex 0] "GZ1103")
        , ("an import reading an enumeration column as a set of that enumeration is refused GZ1103 at that column (the shape is the type's)",
            refusedOnce (pinnedRead pg (colorPublisher "blue") (colorSetReader e2e)) "Web"
                        [AtKey "schemas", AtIndex 1, AtKey "relations", AtIndex 2, AtKey "definition", AtKey "heading", AtIndex 0] "GZ1103")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        , ("an import of an enumeration column whose reader's enumeration of that name holds other members is refused GZ1103 at that column",
            refusedOnce (pinnedRead pg (colorPublisher "blue") (colorReader "green" e2e)) "Web"
                        [AtKey "schemas", AtIndex 1, AtKey "relations", AtIndex 2, AtKey "definition", AtKey "heading", AtIndex 0] "GZ1103")
        , ("a request holding two installations of one root is the request's own bug",
            case (bundle pg) [publisher "Web", publisher "Web"] of { Right (BundleIce _) => True; _ => False }) ]
  oks <- traverse (\(l, ok) => do putStrLn ((if ok then "ok   " else "FAIL ") ++ l); pure ok) (results ++ domainChecks pg web)
  pure (all id oks)
