||| Browser-safe HTTP client emission tests (Grizzle.Emit.Client):
||| - compile-time proofs of prelude-collision-free domain naming;
||| - full lowering + client emission over real HTTP fixtures (vector, keyset page, write read-back, multi-login)
|||   and MCP-only logins (emitting no client);
||| - rich inline HTTP installation covering GET/POST path params, POST path-param omission from JSON body,
|||   nested children, bigint/timestamp/sha256/enum/sum codecs, expected write conflict arms, prelude-colliding
|||   domain renaming, duplicate program route disambiguation, and zero forbidden Node/pg/run/edge/effect imports.
module ClientTest

import Data.List
import Data.String
import System
import System.File
import Grizzle.PgAxiom
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Name
import Grizzle.UserName
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Desc.Located
import Grizzle.Desc.History
import Grizzle.Program
import Grizzle.Sql.Advice
import Grizzle.Ddl.Object
import Grizzle.Check.Installation
import Grizzle.Check.Published
import Grizzle.Lower.Program
import Grizzle.Lower.Endpoints
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Client

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Derived reserved type-name collision checks (Item 22: every DOM/ES/preamble identifier is auto-renamed)

checkDomainCollision : UserName -> String -> List String
checkDomainCollision u want =
  let got = tsNameText (clientDomainName (MkDomainRef (MkQualName (MkSchemaName "Shop") u) NoPattern NoBounds)) in
  if got == want then [] else ["clientDomainName " ++ u.userNameText ++ ": got " ++ got ++ ", want " ++ want]

checkDomainCollisions : List String
checkDomainCollisions =
  checkDomainCollision (userNameLit "ItemId") "ItemId"
  ++ checkDomainCollision (userNameLit "Json") "Json$Domain"
  ++ checkDomainCollision (userNameLit "Client") "Client$Domain"
  ++ checkDomainCollision (userNameLit "Response") "Response$Domain"
  ++ checkDomainCollision (userNameLit "Headers") "Headers$Domain"
  ++ checkDomainCollision (userNameLit "RequestInit") "RequestInit$Domain"
  ++ checkDomainCollision (userNameLit "Promise") "Promise$Domain"
  ++ checkDomainCollision (userNameLit "Array") "Array$Domain"
  ++ checkDomainCollision (userNameLit "Map") "Map$Domain"
  ++ checkDomainCollision (userNameLit "ReadonlyMap") "ReadonlyMap$Domain"
  ++ checkDomainCollision (userNameLit "Float32Array") "Float32Array$Domain"
  ++ checkDomainCollision (userNameLit "ParseFrame") "ParseFrame$Domain"
  ++ checkDomainCollision (userNameLit "WriteStep") "WriteStep$Domain"
  ++ checkDomainCollision (userNameLit "EncodedPath") "EncodedPath$Domain"
  ++ checkDomainCollision (userNameLit "EncodedHeaders") "EncodedHeaders$Domain"

-- ---------------------------------------------------------------------------------------------------------------
-- Forbidden browser-safety tokens

forbiddenImports : List String
forbiddenImports =
  [ "import "
  , "node:"
  , "@bjornpagen/grizzle-run"
  , "@bjornpagen/grizzle-edge"
  , "@bjornpagen/grizzle/run"
  , "@bjornpagen/grizzle/edge"
  , "from \"pg\""
  , "from 'pg'"
  , "from \"effect\""
  , "from 'effect'"
  , "Buffer."
  , "process." ]

checkBrowserSafe : String -> String -> List String
checkBrowserSafe label src =
  concatMap (\tok => if isInfixOf tok src then [label ++ ": forbidden token " ++ tok] else []) forbiddenImports

checkContains : String -> String -> List String -> List String
checkContains label src needles =
  concatMap (\n => if isInfixOf n src then [] else [label ++ ": missing " ++ n]) needles

checkAbsent : String -> String -> List String -> List String
checkAbsent label src needles =
  concatMap (\n => if isInfixOf n src then [label ++ ": unexpected " ++ n] else []) needles

lowerClients : (0 pg : Pg19Assumed) -> String -> Either String (List (String, List ClientModule))
lowerClients pg raw = case decodeInputBytes (bytesFromUtf8 (trim raw)) of
  NotDecoded u => Left ("decode: " ++ u.message)
  Decoded inp => case (checkInstallation pg) Fresh authorsOnly inp of
    Refused rs => Left ("check refused: " ++ joinBy "; " (map refusalCode (neToList rs)))
    Internal e => Left ("check ICE: " ++ renderDoc (iceDoc e))
    Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
      Refused rs => Left ("lower refused: " ++ joinBy "; " (map refusalCode (neToList rs)))
      Internal e => Left ("lower ICE: " ++ renderDoc (iceDoc e))
      Done lp =>
        case gatherAll (\e => mapOutcome (\cs => (loginExport e.spec, cs)) (clientModule e.spec e.http)) (loweredEndpoints lp) of
          Done xs => Right xs
          Refused rs => Left ("client refused: " ++ joinBy "; " (map refusalCode (neToList rs)))
          Internal e => Left ("client ICE: " ++ renderDoc (iceDoc e))

-- Rich inline HTTP schema covering GET/POST/PUT/PATCH/DELETE, path params, required & defaulted query params,
-- nested read, snapshot GET (One + Many bodies), validator GET (If-None-Match excluded from input), immutable GET,
-- If-Match PUT (excluded from JSON body + 412 ExpectedRefusal), fully-bound DELETE 204 (NoContent + wire.noBody),
-- sum/enum/bigint/sha256/timestamp codecs, write read-back + expected arm (`duplicateSeq`), prelude-colliding
-- domain (`Json`), and two routes sharing `listItems`.
richDescWith : Bool -> String
richDescWith swapEndpoints =
  let listAll = "{\"cache\":{\"kind\":\"noCache\"},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"GET\",\"path\":[{\"kind\":\"literal\",\"text\":\"all-items\"}],\"program\":\"listItems\",\"query\":[],\"status\":\"200\"}"
      listMain = "{\"cache\":{\"kind\":\"noCache\"},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"GET\",\"path\":[{\"kind\":\"literal\",\"text\":\"items\"}],\"program\":\"listItems\",\"query\":[],\"status\":\"200\"}"
      (inApiA, inApiB) = if swapEndpoints then (listMain, listAll) else (listAll, listMain) in
  "{\"description\":{\"root\":\"Shop\",\"schemas\":[{\"bases\":[],\"claims\":[],"
  ++ "\"constraints\":["
  ++ "{\"disclosure\":\"hidden\",\"name\":\"taggedItem\",\"rule\":{\"from\":{\"relation\":\"Tag\",\"terms\":[{\"attribute\":\"item\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Item\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[]}}},"
  ++ "{\"disclosure\":\"hidden\",\"name\":\"uniqueSeq\",\"rule\":{\"kind\":\"key\",\"side\":{\"relation\":\"Item\",\"terms\":[{\"attribute\":\"seq\",\"kind\":\"attribute\"}],\"where\":[]}}}"
  ++ "],"
  ++ "\"endpoints\":["
  ++ "{\"kind\":\"http\",\"loginRole\":\"app\",\"name\":\"api\",\"principal\":\"editor\",\"routes\":["
  ++ "{\"cache\":{\"ifNoneMatchParam\":\"ifNoneMatchStamp\",\"kind\":\"validator\",\"matchedField\":\"matched\",\"stampField\":\"stamp\",\"target\":{\"body\":\"validator\",\"kind\":\"body\"}},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"GET\",\"path\":[{\"kind\":\"literal\",\"text\":\"screen\"},{\"kind\":\"param\",\"name\":\"id\"}],\"program\":\"itemScreen\",\"query\":[],\"status\":\"200\"},"
  ++ "{\"cache\":{\"kind\":\"immutable\"},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"GET\",\"path\":[{\"kind\":\"literal\",\"text\":\"items\"},{\"kind\":\"param\",\"name\":\"id\"}],\"program\":\"getItem\",\"query\":[],\"status\":\"200\"},"
  ++ inApiA ++ ","
  ++ "{\"cache\":{\"kind\":\"noCache\"},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"GET\",\"path\":[{\"kind\":\"literal\",\"text\":\"search\"}],\"program\":\"searchItem\",\"query\":[{\"name\":\"q\",\"param\":\"id\",\"presence\":{\"kind\":\"required\"}},{\"name\":\"tag\",\"param\":\"label\",\"presence\":{\"kind\":\"defaulted\",\"value\":\"alpha\"}}],\"status\":\"200\"},"
  ++ "{\"cache\":{\"kind\":\"noStore\"},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"DELETE\",\"path\":[{\"kind\":\"literal\",\"text\":\"items\"},{\"kind\":\"param\",\"name\":\"id\"},{\"kind\":\"literal\",\"text\":\"tags\"},{\"kind\":\"param\",\"name\":\"label\"}],\"program\":\"removeTag\",\"query\":[],\"status\":\"204\"},"
  ++ "{\"cache\":{\"kind\":\"noStore\"},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"PATCH\",\"path\":[{\"kind\":\"literal\",\"text\":\"items\"},{\"kind\":\"param\",\"name\":\"id\"},{\"kind\":\"literal\",\"text\":\"stamp\"}],\"program\":\"patchStamp\",\"query\":[],\"status\":\"202\"},"
  ++ "{\"cache\":{\"kind\":\"noStore\"},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"POST\",\"path\":[{\"kind\":\"literal\",\"text\":\"items\"},{\"kind\":\"param\",\"name\":\"id\"},{\"kind\":\"literal\",\"text\":\"tags\"}],\"program\":\"addTag\",\"query\":[],\"status\":\"201\"},"
  ++ "{\"cache\":{\"kind\":\"noStore\"},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"POST\",\"path\":[{\"kind\":\"literal\",\"text\":\"items\"}],\"program\":\"createItem\",\"query\":[],\"status\":\"200\"},"
  ++ "{\"cache\":{\"kind\":\"noStore\"},\"ifMatch\":{\"kind\":\"param\",\"name\":\"expectedStamp\"},\"method\":\"PUT\",\"path\":[{\"kind\":\"literal\",\"text\":\"items\"},{\"kind\":\"param\",\"name\":\"id\"},{\"kind\":\"literal\",\"text\":\"stamp\"}],\"program\":\"bumpStamp\",\"query\":[],\"status\":\"200\"}"
  ++ "]},"
  ++ "{\"kind\":\"http\",\"loginRole\":\"app\",\"name\":\"api2\",\"principal\":\"editor\",\"routes\":[" ++ inApiB ++ "]}"
  ++ "],"
  ++ "\"enumerations\":[{\"name\":\"PayloadTag\",\"values\":{\"kind\":\"ordered\",\"values\":[\"note\",\"score\",\"blank\"]}},{\"name\":\"Status\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"published\"]}}],"
  ++ "\"flows\":[],\"functions\":[],\"lockGroups\":["
  ++ "{\"firstInsert\":\"any\",\"key\":[{\"name\":\"id\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"StampLock\",\"retention\":{\"kind\":\"kept\"}},"
  ++ "{\"firstInsert\":\"any\",\"key\":[{\"name\":\"item\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"TagLock\",\"retention\":{\"kind\":\"kept\"}}"
  ++ "],"
  ++ "\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"editor\"],\"slaMillis\":5000}],"
  ++ "\"name\":\"Shop\","
  ++ "\"policies\":[{\"principal\":\"editor\",\"relation\":\"Item\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"editor\",\"relation\":\"Stamp\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"editor\",\"relation\":\"Tag\",\"rows\":{\"kind\":\"all\"}}],"
  ++ "\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"editor\",\"opens\":[],\"reads\":[\"getItem\",\"itemScreen\",\"listItems\",\"searchItem\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addTag\",\"bumpStamp\",\"createItem\",\"patchStamp\",\"removeTag\"]}],"
  ++ "\"psqlLogins\":[],\"publications\":[],"
  ++ "\"queries\":["
  ++ "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"createdAt\",\"kind\":\"attribute\"}},\"name\":\"createdAt\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"digest\",\"kind\":\"attribute\"}},\"name\":\"digest\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"payload\",\"kind\":\"attribute\"}},\"name\":\"payload\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"seq\",\"kind\":\"attribute\"}},\"name\":\"seq\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"status\",\"kind\":\"attribute\"}},\"name\":\"status\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"listItems\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"Item\"]},"
  ++ "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"item\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},{\"attribute\":\"label\",\"value\":{\"kind\":\"param\",\"name\":\"label\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Tag\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"item\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"label\"}},\"name\":\"label\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"searchItem\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"}}},{\"name\":\"label\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":40,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},"
  ++ "{\"body\":{\"cardinality\":\"many\",\"child\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"item\",\"value\":{\"attribute\":\"id\",\"kind\":\"outer\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Tag\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"label\",\"kind\":\"attribute\"}},\"name\":\"label\"}],\"selection\":[]}],\"kind\":\"rules\"},\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"createdAt\",\"kind\":\"attribute\"}},\"name\":\"createdAt\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"digest\",\"kind\":\"attribute\"}},\"name\":\"digest\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"payload\",\"kind\":\"attribute\"}},\"name\":\"payload\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"seq\",\"kind\":\"attribute\"}},\"name\":\"seq\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"status\",\"kind\":\"attribute\"}},\"name\":\"status\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"nest\",\"name\":\"tags\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"getItem\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}"
  ++ "],"
  ++ "\"refinements\":["
  ++ "{\"base\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"Json\"},"
  ++ "{\"base\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"check\":{\"kind\":\"none\"},\"name\":\"Response\"}"
  ++ "],"
  ++ "\"relations\":["
  ++ "{\"definition\":{\"attributes\":[{\"name\":\"createdAt\",\"type\":{\"kind\":\"timestamp\"},\"writing\":{\"kind\":\"transactionTime\"}},{\"name\":\"digest\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"payload\",\"type\":{\"kind\":\"sum\",\"name\":\"Payload\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"seq\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"status\",\"type\":{\"kind\":\"enum\",\"name\":\"Status\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},"
  ++ "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"stamp\",\"type\":{\"kind\":\"refinement\",\"name\":\"Response\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"StampLock\"}},\"name\":\"Stamp\"},"
  ++ "{\"definition\":{\"attributes\":[{\"name\":\"item\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"label\",\"type\":{\"bytes\":{\"bytes\":40,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"item\",\"label\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"TagLock\"}},\"name\":\"Tag\"}"
  ++ "],"
  ++ "\"snapshots\":["
  ++ "{\"bodies\":["
  ++ "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"count\"},\"name\":\"itemCount\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"one\",\"name\":\"summary\",\"scans\":[]},"
  ++ "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Stamp\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"stamp\",\"kind\":\"attribute\"}},\"name\":\"stamp\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"cond\",\"pred\":{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"stamp\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"param\",\"name\":\"ifNoneMatchStamp\"}},\"whenFalse\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"false\",\"type\":{\"kind\":\"bool\"}}},\"whenTrue\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"true\",\"type\":{\"kind\":\"bool\"}}}}},\"name\":\"matched\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"name\":\"validator\",\"scans\":[]},"
  ++ "{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"item\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Tag\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"label\",\"kind\":\"attribute\"}},\"name\":\"label\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"name\":\"tags\",\"scans\":[]}"
  ++ "],\"name\":\"itemScreen\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"}}},{\"name\":\"ifNoneMatchStamp\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Response\"}}}]}"
  ++ "],"
  ++ "\"sums\":[{\"arms\":[{\"attributes\":[],\"check\":{\"kind\":\"none\"},\"tag\":\"blank\"},{\"attributes\":[{\"name\":\"body\",\"type\":{\"bytes\":{\"bytes\":200,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}],\"check\":{\"kind\":\"none\"},\"tag\":\"note\"},{\"attributes\":[{\"name\":\"points\",\"type\":{\"kind\":\"int8\"}}],\"check\":{\"kind\":\"none\"},\"tag\":\"score\"}],\"name\":\"Payload\",\"tags\":\"PayloadTag\"}],"
  ++ "\"updatePrograms\":["
  ++ "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addTag\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"}}},{\"name\":\"label\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":40,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}}],\"reads\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"item\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Tag\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"label\",\"kind\":\"attribute\"}},\"name\":\"label\"}],\"selection\":[]}],\"kind\":\"rules\"},\"name\":\"tags\"}],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"item\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"label\"}},\"name\":\"label\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Tag\"}}],\"lets\":[]}]},"
  ++ "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"bumpStamp\",\"outcome\":[],\"params\":[{\"name\":\"expectedStamp\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Response\"}}},{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"}}},{\"name\":\"nextStamp\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Response\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},{\"attribute\":\"stamp\",\"value\":{\"kind\":\"param\",\"name\":\"expectedStamp\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Stamp\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"nextStamp\"}},\"name\":\"stamp\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"put\",\"target\":{\"kind\":\"relation\",\"name\":\"Stamp\"}}],\"lets\":[]}]},"
  ++ "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"patchStamp\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"}}},{\"name\":\"nextStamp\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Response\"}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Stamp\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"nextStamp\"}},\"name\":\"stamp\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"put\",\"target\":{\"kind\":\"relation\",\"name\":\"Stamp\"}}],\"lets\":[]}]},"
  ++ "{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"removeTag\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"}}},{\"name\":\"label\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":40,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"item\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"label\"}},\"name\":\"label\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"delete\",\"target\":{\"kind\":\"relation\",\"name\":\"Tag\"}}],\"lets\":[]}]},"
  ++ "{\"expected\":[{\"arm\":\"duplicateSeq\",\"constraint\":\"uniqueSeq\",\"status\":\"200\"}],\"gates\":[],\"mode\":\"call\",\"name\":\"createItem\",\"outcome\":[],\"params\":[{\"name\":\"digest\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"sha256\"}}},{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"Json\"}}},{\"name\":\"payload\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"sum\",\"name\":\"Payload\"}}},{\"name\":\"seq\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}},{\"name\":\"status\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"enum\",\"name\":\"Status\",\"only\":{\"kind\":\"every\"}}}},{\"name\":\"tag\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":40,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}}],\"reads\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"createdAt\",\"kind\":\"attribute\"}},\"name\":\"createdAt\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"digest\",\"kind\":\"attribute\"}},\"name\":\"digest\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"payload\",\"kind\":\"attribute\"}},\"name\":\"payload\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"seq\",\"kind\":\"attribute\"}},\"name\":\"seq\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"status\",\"kind\":\"attribute\"}},\"name\":\"status\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"name\":\"created\"}],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"digest\"}},\"name\":\"digest\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"payload\"}},\"name\":\"payload\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"seq\"}},\"name\":\"seq\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"status\"}},\"name\":\"status\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"lets\":[]},{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"item\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"tag\"}},\"name\":\"label\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Tag\"}}],\"lets\":[]}]}"
  ++ "],\"watches\":[]}]},"
  ++ "\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

checkRich : (0 pg : Pg19Assumed) -> List String
checkRich pg =
  let swappedErrs = case lowerClients pg (richDescWith True) of
        Left err => ["richDesc(swapped): " ++ err]
        Right [("app", [MkClientModule srcSwapped])] =>
          checkContains "richDesc(swapped)" srcSwapped
            [ "\t\tname: \"listItems$GET$all_hitems\",\n\t\tmethod: \"GET\",\n\t\tpath: \"/all-items\","
            , "\t\tname: \"listItems$GET$items\",\n\t\tmethod: \"GET\",\n\t\tpath: \"/items\","
            , "name: \"getItem\"" ]
          ++ checkAbsent "richDesc(swapped)" srcSwapped
            [ "name: \"listItems\","
            , "name: \"listItems$1\"" ]
        Right other => ["richDesc(swapped): unexpected login clients count: " ++ show (length other)] in
  swappedErrs ++ case lowerClients pg (richDescWith False) of
  Left err => ["richDesc: " ++ err]
  Right [("app", [MkClientModule src])] =>
    checkBrowserSafe "richDesc" src
    ++ checkContains "richDesc" src
         [ "export type Json$Domain = string;"
         , "export type Response$Domain = string;"
         , "export type StaleReason = \"Behind\" | \"Migrating\" | \"Migrated\" | \"NotInstalled\";"
         , "const send = transport.fetch;"
         , "path segment cannot be '.' or '..'"
         , "leading path segment cannot be empty"
         , "name: \"getItem\""
         , "\t\tname: \"listItems$GET$all_hitems\",\n\t\tmethod: \"GET\",\n\t\tpath: \"/all-items\","
         , "\t\tname: \"listItems$GET$items\",\n\t\tmethod: \"GET\",\n\t\tpath: \"/items\","
         , "name: \"searchItem\""
         , "name: \"itemScreen\""
         , "name: \"addTag\""
         , "name: \"createItem\""
         , "name: \"bumpStamp\""
         , "name: \"patchStamp\""
         , "name: \"removeTag\""
         , "kind: \"Snapshot\""
         , "cache: { kind: \"validator\" }"
         , "cache: { kind: \"immutable\" }"
         , "ifMatch: { kind: \"param\", name: \"expectedStamp\" }"
         , "status: 201"
         , "status: 202"
         , "status: 204"
         , "bodyMode: \"emptyOrJson\""
         , "readonly label: QueryDefault<string>;"
         , "readonly expectedStamp: IfMatchValue<Response$Domain>;"
         , "export type removeTag$Output = NoContent;"
         , "readonly summary: { readonly itemCount: bigint };"
         , "readonly tags: ReadonlyArray<{ readonly label: string }>;"
         , "export type createItem$Expected = \"duplicateSeq\";"
         , "export type createItem$Error = ExpectedRefusal<createItem$Expected> | ClientError;"
         , "const expected$createItem ="
         , "case \"committed\":"
         , "case \"duplicateSeq\":"
         , "encodeBody: (input: addTag$Request): EncodedBody => wire.body(wire.jsonObject([[\"label\", input.label]]))"
         , "encodeBody: (input: bumpStamp$Request): EncodedBody => wire.body(wire.jsonObject([[\"nextStamp\", input.nextStamp]]))"
         , "encodeHeaders: (input: bumpStamp$Request): EncodedHeaders => wire.ifMatchHeader(\"expectedStamp\", input.expectedStamp, (v: Response$Domain): string => v)"
         , "encodeBody: (_input: removeTag$Request): EncodedBody => wire.noBody"
         , "decodeOutputText: (text: string): DecodeResult<removeTag$Output> => wire.decNoContentText(text)"
         , "wire.decInt8("
         , "wire.decTimestamp("
         , "wire.decSha256("
         , "wire.decTag<"
         , "export const createClient = (transport: ClientTransport): Client =>" ]
    ++ checkAbsent "richDesc" src
         [ "encodeBody: (input: addTag$Request): EncodedBody => wire.body(wire.jsonObject([[\"id\","
         , "encodeBody: (input: bumpStamp$Request): EncodedBody => wire.body(wire.jsonObject([[\"expectedStamp\","
         , "readonly ifNoneMatchStamp:"
         , "\"Incompatible\""
         , "transport.fetch(" ]
  Right other => ["richDesc: unexpected login clients count: " ++ show (length other)]

covering
checkFixture : (0 pg : Pg19Assumed) -> String -> Bool -> List String -> IO (List String)
checkFixture pg path expectClient needles = do
  Right text <- readFile path
    | Left e => pure [path ++ ": read failed: " ++ show e]
  case lowerClients pg text of
    Left err => pure [path ++ ": " ++ err]
    Right ls =>
      let emitted = concatMap snd ls in
      if not expectClient
        then pure (if isNil emitted then [] else [path ++ ": expected no client for MCP-only login"])
        else case emitted of
          [] => pure [path ++ ": expected at least one emitted client"]
          _  =>
            let combined = joinBy "\n" (map (.source) emitted) in
            pure (concatMap (\c => checkBrowserSafe path c.source) emitted ++ checkContains path combined needles)

covering
main : IO ()
main = do
  pg <- assumePg19
  let richErrs = checkRich pg
  vecErrs <- checkFixture pg "fixtures/vector.desc" True ["wire.encVector(", "wire.decVector(", "name: \"distanceSmall\""]
  pageErrs <- checkFixture pg "fixtures/owner-page.desc" True ["wire.encPageRequest(", "wire.decPage<", "wire.decInt8(", "PageRequest<", "PageOf<"]
  writeErrs <- checkFixture pg "fixtures/owned-setwise.desc" True ["kind: \"Write\"", "wire.encBigInt(", "wire.decArray<"]
  mediaErrs <- checkFixture pg "fixtures/qti-media.desc" True ["wire.bytesToBase64(", "wire.decSha256("]
  doorErrs <- checkFixture pg "fixtures/door.desc" False []
  let allErrs = checkDomainCollisions ++ richErrs ++ vecErrs ++ pageErrs ++ writeErrs ++ mediaErrs ++ doorErrs
  case allErrs of
    [] => putStrLn "grizzle-lower-client: all client emission checks hold"
    errs => do
      traverse_ putStrLn errs
      die (show (length errs) ++ " client emission checks failed")
