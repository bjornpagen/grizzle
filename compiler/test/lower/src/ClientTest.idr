||| Browser-safe HTTP client emission tests (Grizzle.Emit.Client):
||| - compile-time proofs of prelude-collision-free domain naming;
||| - full lowering + client emission over real HTTP fixtures (vector, keyset page, write read-back, multi-login)
|||   and MCP-only logins (emitting no client);
||| - rich inline HTTP installation covering GET/POST path params, POST path-param omission from JSON body,
|||   nested children, bigint/timestamp/sha256/enum/sum codecs, expected write conflict arms, prelude-colliding
|||   domain renaming, duplicate program route disambiguation, and zero forbidden Node/pg/run/edge/effect imports.
module ClientTest

import Data.List
import Data.List1
import Data.String
import Data.Vect
import System
import System.File
import Grizzle.PgAxiom
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Encoding.Sha256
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
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Ddl.Object
import Grizzle.Check.Installation
import Grizzle.Check.Published
import Grizzle.Access.Program
import Grizzle.Access.Endpoint
import Grizzle.Lower.Program
import Grizzle.Lower.Endpoints
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Emit.Js
import Grizzle.Emit.Dts
import Grizzle.Emit.Http
import Grizzle.Emit.OpenApi
import Grizzle.Emit.Client
import Den.Flow
import Den.Lower.Endings
import Den.Lower.Standing
import Den.Lower.Manifest
import Den.Emit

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

-- ---------------------------------------------------------------------------------------------------------------
-- Synthetic ProgramSpec agreement property (JS decoder, .g.d.ts, HTTP schema & authorize, Client, OpenAPI, Den)
-- Independent column-offset oracle over arm counts 1..3, 0..2 fields per arm, with/without read-backs, and every
-- FromOutcomeArm status (200, 403, 404, 409, 412, 422) plus mixed constraint-backed arms and PlainCommit controls.

synBaseDesc : String
synBaseDesc =
  "{\"description\":{\"root\":\"Syn\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],"
  ++ "\"endpoints\":[{\"kind\":\"http\",\"loginRole\":\"app\",\"name\":\"api\",\"principal\":\"editor\",\"routes\":["
  ++ "{\"cache\":{\"kind\":\"noStore\"},\"ifMatch\":{\"kind\":\"none\"},\"method\":\"PUT\",\"path\":[{\"kind\":\"literal\",\"text\":\"op\"}],\"program\":\"op\",\"query\":[],\"status\":\"200\"}"
  ++ "]}],"
  ++ "\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],"
  ++ "\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"editor\"],\"slaMillis\":5000}],"
  ++ "\"name\":\"Syn\","
  ++ "\"policies\":[{\"principal\":\"editor\",\"relation\":\"Item\",\"rows\":{\"kind\":\"all\"}}],"
  ++ "\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"editor\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"op\"]}],"
  ++ "\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],"
  ++ "\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"}],"
  ++ "\"snapshots\":[],\"sums\":[],"
  ++ "\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"op\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"lets\":[]}]}],"
  ++ "\"watches\":[]}]},"
  ++ "\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

synSelectOne : {0 ar : Nat} -> SelectStmt ar
synSelectOne =
  MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [] NoWhere [] NoHaving)) [] NoLimit NoOffset

synText : Bits64 -> Wire
synText n = Text (MkTextFacts n CheckNfc PlainText)

synArmIdDom : DomainRef
synArmIdDom = MkDomainRef (MkQualName (MkSchemaName "Syn") (userNameLit "ArmId")) (Pattern "^a_[a-z]{1,8}$") NoBounds

synArmIdWire : Wire
synArmIdWire = Domain synArmIdDom (synText 32)

synConstraintIdent : SqlIdent
synConstraintIdent = spell (UserColumn (identLit (userNameLit "note_chk")))

synDupIdent : SqlIdent
synDupIdent = spell (UserColumn (identLit (userNameLit "dup_pkey")))

record SynArmField where
  constructor MkSynArmField
  fieldKey : PropKey
  fieldName : String
  fieldWire : Wire
  dtsType : String
  clientType : String
  clientDec : String
  jsReader : Nat -> String

synArmFieldsFor : Nat -> Nat -> List SynArmField
synArmFieldsFor 0 0 = []
synArmFieldsFor 0 1 =
  [ MkSynArmField "v0" "v0" (Scalar WInt4) "number" "number" "wire.decInt4(" (\c => "v0: R.wire.int4(R.kit.armCell(r, " ++ show c ++ "))") ]
synArmFieldsFor 0 _ =
  [ MkSynArmField "v0" "v0" (Scalar WInt4) "number" "number" "wire.decInt4(" (\c => "v0: R.wire.int4(R.kit.armCell(r, " ++ show c ++ "))")
  , MkSynArmField "k0" "k0" synArmIdWire "ArmId" "ArmId" "wire.decText(" (\c => "k0: R.kit.narrow(R.wire.text(R.kit.armCell(r, " ++ show c ++ ")), ArmId$Guard)") ]
synArmFieldsFor 1 0 = []
synArmFieldsFor 1 1 =
  [ MkSynArmField "ok1" "ok1" (Scalar WBool) "boolean" "boolean" "wire.decBool(" (\c => "ok1: R.wire.bool(R.kit.armCell(r, " ++ show c ++ "))") ]
synArmFieldsFor 1 _ =
  [ MkSynArmField "ok1" "ok1" (Scalar WBool) "boolean" "boolean" "wire.decBool(" (\c => "ok1: R.wire.bool(R.kit.armCell(r, " ++ show c ++ "))")
  , MkSynArmField "n1" "n1" (Scalar WInt8) "bigint" "bigint" "wire.decInt8(" (\c => "n1: R.wire.int8(R.kit.armCell(r, " ++ show c ++ "))") ]
synArmFieldsFor _ 0 = []
synArmFieldsFor _ 1 =
  [ MkSynArmField "msg2" "msg2" (synText 40) "string" "string" "wire.decText(" (\c => "msg2: R.wire.text(R.kit.armCell(r, " ++ show c ++ "))") ]
synArmFieldsFor _ _ =
  [ MkSynArmField "msg2" "msg2" (synText 40) "string" "string" "wire.decText(" (\c => "msg2: R.wire.text(R.kit.armCell(r, " ++ show c ++ "))")
  , MkSynArmField "ts2" "ts2" (Scalar WTimestamp) "bigint" "bigint" "wire.decTimestamp(" (\c => "ts2: R.wire.timestamp(R.kit.armCell(r, " ++ show c ++ "))") ]

synArmIdent : Nat -> IdentName
synArmIdent 0 = identLit (userNameLit "armZero")
synArmIdent 1 = identLit (userNameLit "armOne")
synArmIdent _ = identLit (userNameLit "armTwo")

synCommittedArm : Nat -> Nat -> (CommittedArmSpec, List SynArmField)
synCommittedArm idx nFields =
  let fs = synArmFieldsFor idx nFields in
  (MkCommittedArmSpec (synArmIdent idx) (map (\f => (f.fieldKey, f.fieldWire)) fs), fs)

synArmShapes : List (List Nat)
synArmShapes =
  [ [0], [1], [2] ]
  ++ [ [a, b] | a <- [0, 1, 2], b <- [0, 1, 2] ]
  ++ [ [a, b, c] | a <- [0, 1, 2], b <- [0, 1, 2], c <- [0, 1, 2] ]

synExpectedSets : List (String, List ExpectedArmSpec)
synExpectedSets =
  [ ("none", [])
  , ("ok200", [MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "alreadyDone")) ExpectedOk])
  , ("ref403", [MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "notOwner")) ExpectedForbidden])
  , ("ref404", [MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "notFound")) ExpectedNotFound])
  , ("ref409", [MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "blocked")) ExpectedConflict])
  , ("ref412", [MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "staleStamp")) ExpectedPreconditionFailed])
  , ("ref422", [MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "invalidState")) ExpectedUnprocessable])
  , ("allOutcomeStatuses",
      [ MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "alreadyDone")) ExpectedOk
      , MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "notOwner")) ExpectedForbidden
      , MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "notFound")) ExpectedNotFound
      , MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "blocked")) ExpectedConflict
      , MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "staleStamp")) ExpectedPreconditionFailed
      , MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "invalidState")) ExpectedUnprocessable ])
  , ("mixedConstraintAndOutcome",
      [ MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "notOwner")) ExpectedForbidden
      , MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "alreadyDone")) ExpectedOk
      , MkExpectedArmSpec (FromConstraint synConstraintIdent SqlCheckViolation) (identLit (userNameLit "badNote")) ExpectedUnprocessable
      , MkExpectedArmSpec (FromConstraint synDupIdent SqlUniqueViolation) (identLit (userNameLit "dupKey")) ExpectedOk ]) ]

-- Independent column-offset oracle (derives o__1, o__2.. and read-back start offsets without calling emitter helpers).
oracleArmLayout : Nat -> Nat -> List (String, List SynArmField) -> (List (Nat, String, List (SynArmField, Nat)), Nat)
oracleArmLayout _ col [] = ([], col)
oracleArmLayout idx col ((nm, fs) :: rest) =
  let numbered = goFields col fs
      nextCol = col + length fs
      (more, endCol) = oracleArmLayout (S idx) nextCol rest in
  ((idx, nm, numbered) :: more, endCol)
  where
    goFields : Nat -> List SynArmField -> List (SynArmField, Nat)
    goFields _ [] = []
    goFields c (f :: xs) = (f, c) :: goFields (S c) xs

oracleReadBackOffsets : Nat -> List (String, Nat) -> List (String, Nat, Nat)
oracleReadBackOffsets _ [] = []
oracleReadBackOffsets col ((rk, w) :: rest) = (rk, col, w) :: oracleReadBackOffsets (col + w) rest

jsonMember : String -> Json -> Maybe Json
jsonMember k (JObject ms) = map snd (find (\(k', _) => k' == k) ms)
jsonMember _ _ = Nothing

jsonPath : List String -> Json -> Maybe Json
jsonPath [] j = Just j
jsonPath (k :: ks) j = jsonMember k j >>= jsonPath ks

jsonHasConstProp : String -> String -> Json -> Bool
jsonHasConstProp prop want j = case jsonPath ["properties", prop, "const"] j of
  Just (JString s) => s == want
  _ => False

jsonHasProp : String -> Json -> Bool
jsonHasProp prop j = case jsonPath ["properties", prop] j of
  Just _ => True
  Nothing => False

mutual
  jsonContainsSchema : (Json -> Bool) -> Json -> Bool
  jsonContainsSchema p j@(JObject ms) = p j || jsonOneOfHas p ms
  jsonContainsSchema p j = p j

  jsonOneOfHas : (Json -> Bool) -> List (String, Json) -> Bool
  jsonOneOfHas _ [] = False
  jsonOneOfHas p (("oneOf", JArray items) :: rest) = jsonListHas p items || jsonOneOfHas p rest
  jsonOneOfHas p (_ :: rest) = jsonOneOfHas p rest

  jsonListHas : (Json -> Bool) -> List Json -> Bool
  jsonListHas _ [] = False
  jsonListHas p (x :: xs) = jsonContainsSchema p x || jsonListHas p xs

oracleIsOutcomeOrigin : ExpectedOrigin -> Bool
oracleIsOutcomeOrigin FromOutcomeArm = True
oracleIsOutcomeOrigin (FromConstraint _ _) = False

oracleIsConstraintOrigin : ExpectedOrigin -> Bool
oracleIsConstraintOrigin (FromConstraint _ _) = True
oracleIsConstraintOrigin FromOutcomeArm = False

synCheckOneSpec : LoginSpec -> (pe : ProvedEndpoint) -> (0 counted : 1 = length (provedEndpointPrograms pe))
               -> PreparedSpec NoBodies 1 WholeInput -> Maybe (List Nat) -> Bool -> (String, List ExpectedArmSpec) -> List String
synCheckOneSpec loginSpec pe counted call armCounts withReadBack (expLabel, expectedArms) =
  let label = "syn(" ++ show armCounts ++ ",rb=" ++ show withReadBack ++ "," ++ expLabel ++ ")"
      rbItems = [("id", synText 64), ("seq", Scalar WInt8)]
      rbFlags = [("active", Scalar WBool)]
      backs : List ReadBackSpec
      backs = if withReadBack then [MkReadBackSpec "items" rbItems [], MkReadBackSpec "flags" rbFlags []] else []
      outFields : List (PropKey, Wire)
      outFields = if withReadBack then [("items", Array (Record rbItems)), ("flags", Array (Record rbFlags))] else []
      rbWidths : List (String, Nat)
      rbWidths = if withReadBack then [("items", 2), ("flags", 1)] else []
      armPairs : List (CommittedArmSpec, List SynArmField)
      armPairs = case armCounts of
        Nothing => []
        Just cs => goBuild 0 cs
      commitShape : CommitShape
      commitShape = case armPairs of
        [] => PlainCommit
        ((c0, _) :: rest) => ArmedCommit (c0 ::: map fst rest)
      synProg : ProgramSpec NoBodies
      synProg = MkProgramSpec
        (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Syn") (userNameLit "op")))
        (sha256 emptyBytes) "op" [FieldInput "id" (synText 64)] outFields Columns 1024
        (WriteCase [] backs (MkCallFootprint 2 [] []) expectedArms commitShape (singletonMap (userNameLit "editor") call))
        Ungated Open
      synRoute : Route
      synRoute = MkRoute synProg RouteWrite
        (Declared MethodPut (MkNonEmpty (SegLiteral (MkName "op" Refl)) []) [] Status200 EmitNoStore EmitIfMatchNone)
      synEp : EndpointRoutes loginSpec.login.declared
      synEp = MkEndpointRoutes pe [synRoute] counted
      emitted : Outcome (List TsDecl, List ClientModule, List Json)
      emitted =
        andThen (moduleTypes [synProg] [loginSpec]) $ \tyDecls =>
        andThen (moduleValues (servedBy [loginSpec] (\_ => [])) [synProg] [loginSpec]) $ \valDecls =>
        andThen (endpointsDecls (\_ => []) loginSpec [synEp] []) $ \epDecls =>
        andThen (mergeDecls [tyDecls, valDecls, epDecls]) $ \merged =>
        andThen (clientModule loginSpec [synEp]) $ \cli =>
        mapOutcome (\oa => (merged, cli, oa)) (openApiDocument loginSpec loginSpec.login.contractId [synEp]) in
  case emitted of
    Done (merged, [MkClientModule cliSrc], [oaDoc]) =>
          let mod = MkTsModule merged
              jsSrc = printTs Js mod
              dtsSrc = printTs Dts mod
              hasArmed = case commitShape of { ArmedCommit _ => True; PlainCommit => False }
              hasOutcomeAny = any (oracleIsOutcomeOrigin . (.origin)) expectedArms
              isArmedWrite = hasArmed || hasOutcomeAny
              outcomeRef4xx = nub (map (.arm) (filter (\a => oracleIsOutcomeOrigin a.origin && a.status /= ExpectedOk) expectedArms))
              constraint4xx = nub (map (.arm) (filter (\a => oracleIsConstraintOrigin a.origin && a.status /= ExpectedOk) expectedArms))
              okArms = nub (map (.arm) (filter (\a => a.status == ExpectedOk) expectedArms))
              allExpArms = nub (map (.arm) expectedArms)
              usesArmId = any (\(_, fs) => any (\f => f.fieldName == "k0") fs) armPairs
              (oracleArms, rbStart) =
                if hasArmed
                  then oracleArmLayout 0 2 (map (\(c, fs) => (identNameText c.arm, fs)) armPairs)
                  else ([], 1)
              oracleRbs = oracleReadBackOffsets rbStart rbWidths
              -- 1. JS decoder & commitTags & expected checks
              jsErrs =
                (if hasArmed
                   then let tagsWant = "commitTags: [" ++ joinBy ", " (map (\(c, _) => tsString (identNameText c.arm)) armPairs) ++ "]"
                            lastIdx = minus (length oracleArms) 1
                            armChecks = concatMap (\(idx, nm, fcols) =>
                              let idxCheck = if idx == lastIdx
                                    then "R.kit.handleOf(R.kit.at(r, 1), { \"" ++ show idx ++ "\": " ++ tsString nm ++ " })"
                                    else "R.wire.int2(R.kit.at(r, 1)) === " ++ show idx
                                  fieldChecks = map (\(f, col) => f.jsReader col) fcols in
                              idxCheck :: fieldChecks) oracleArms in
                        checkContains (label ++ ":js") jsSrc (tagsWant :: "R.kit.one(rows, (r) =>" :: armChecks)
                   else checkAbsent (label ++ ":js") jsSrc ["commitTags:"])
                ++ checkContains (label ++ ":js-rb") jsSrc
                     (map (\(rk, col, w) => rk ++ ": R.kit.backRead(rows, " ++ show col ++ ", { width: " ++ show w ++ ", kids: [] }") oracleRbs)
                ++ checkContains (label ++ ":js-exp") jsSrc
                     (map (\a => case a.origin of
                        FromOutcomeArm =>
                          "{ sqlstate: \"GZ006\", arm: " ++ tsString (identNameText a.arm)
                          ++ ", status: " ++ show (expectedStatusCode a.status)
                          ++ ", answer: { tag: " ++ tsString (identNameText a.arm) ++ " } }"
                        FromConstraint c st =>
                          "{ constraint: " ++ tsString (identText c)
                          ++ ", sqlstate: " ++ tsString (pack (sqlstateChars st))
                          ++ ", arm: " ++ tsString (identNameText a.arm)
                          ++ ", status: " ++ show (expectedStatusCode a.status)
                          ++ ", answer: { tag: " ++ tsString (identNameText a.arm) ++ " } }") expectedArms)
              -- 2. .g.d.ts checks
              dtsArmStr = \(c, fs) =>
                "{ " ++ joinBy "; " (("readonly tag: " ++ tsString (identNameText c.arm))
                                     :: map (\f => "readonly " ++ f.fieldName ++ ": " ++ f.dtsType) fs
                                     ++ ["readonly row: op$Row"]) ++ " }"
              dtsErrs =
                (if usesArmId then checkContains (label ++ ":dts-dom") dtsSrc ["export type ArmId = R.Pattern<"] else [])
                ++ (if hasArmed
                      then checkContains (label ++ ":dts-arms") dtsSrc (map dtsArmStr armPairs)
                           ++ checkAbsent (label ++ ":dts-plain") dtsSrc ["readonly tag: \"committed\""]
                      else if not (isNil expectedArms)
                             then checkContains (label ++ ":dts-plain") dtsSrc ["{ readonly tag: \"committed\"; readonly row: op$Row }"]
                             else checkContains (label ++ ":dts-bare") dtsSrc ["R.Write<op$Input, op$Row,"])
                ++ checkContains (label ++ ":dts-exp") dtsSrc
                     (map (\a => "{ readonly tag: " ++ tsString (identNameText a) ++ " }") allExpArms)
              -- 3. HTTP authorize & outputSchema checks (printed in jsSrc)
              httpAuthChecks =
                if hasArmed
                  then "R.json.sumOf(o, {"
                       :: map (\(c, fs) =>
                            let pName = if isNil fs && not withReadBack then "_a" else "a" in
                            identNameText c.arm ++ ": (" ++ pName ++ ") => R.json.object([[\"tag\", " ++ tsString (identNameText c.arm) ++ "]") armPairs
                       ++ map (\a => identNameText a ++ ": (_a) => R.json.object([[\"tag\", " ++ tsString (identNameText a) ++ "]])") allExpArms
                  else if not (isNil expectedArms)
                         then "R.json.sumOf(o, { committed:" :: map (\a => identNameText a ++ ": (_a) => R.json.object([[\"tag\", " ++ tsString (identNameText a) ++ "]])") allExpArms
                         else []
              httpErrs = checkContains (label ++ ":http") jsSrc httpAuthChecks
              -- 4. Client checks
              cliArmTypeStr = \(c, fs) =>
                "{ " ++ joinBy "; " (("readonly tag: " ++ tsString (identNameText c.arm))
                                     :: map (\f => "readonly " ++ f.fieldName ++ ": " ++ f.clientType) fs
                                     ++ ["readonly row: op$Row"]) ++ " }"
              cliOutChecks =
                if hasArmed
                  then map cliArmTypeStr armPairs
                       ++ map (\a => "{ readonly tag: " ++ tsString (identNameText a) ++ " }") okArms
                       ++ map (\(c, fs) =>
                            let ks = "[" ++ commaSep ("\"tag\"" :: map (\f => tsString f.fieldName) fs ++ ["\"row\""]) ++ "]" in
                            "case " ++ tsString (identNameText c.arm) ++ ": return wire.decArm<op$Output>(o, " ++ ks ++ ",") armPairs
                       ++ map (\a => "case " ++ tsString (identNameText a) ++ ": return wire.decArm<op$Output>(o, [\"tag\"],") okArms
                  else if not (isNil expectedArms)
                         then "{ readonly tag: \"committed\"; readonly row: op$Row }"
                              :: map (\a => "{ readonly tag: " ++ tsString (identNameText a) ++ " }") okArms
                         else ["export type op$Output = op$Row;"]
              cliPreambleErrs =
                if isNil outcomeRef4xx
                  then checkAbsent (label ++ ":cli-no-or") cliSrc ["OutcomeRefusal", "noOutcomeRefusal", "decodeOutcome"]
                  else checkContains (label ++ ":cli-or") cliSrc
                         [ "export interface OutcomeRefusal<Code extends string> {"
                         , "tag === \"OutcomeRefusal\""
                         , "noOutcomeRefusal:"
                         , "export type op$OutcomeRefusal = " ++ joinBy " | " (map (tsString . identNameText) outcomeRef4xx) ++ ";"
                         , "const outcomeRefusal$op =" ]
              cliExpectedErrs =
                if isArmedWrite
                  then case constraint4xx of
                         [] => checkAbsent (label ++ ":cli-no-exp") cliSrc ["export type op$Expected =", "const expected$op ="]
                         cs => checkContains (label ++ ":cli-exp") cliSrc
                                 [ "export type op$Expected = " ++ joinBy " | " (map (tsString . identNameText) cs) ++ ";"
                                 , "const expected$op =" ]
                  else []
              wantErrType =
                let parts = (if isArmedWrite
                               then (if isNil constraint4xx then [] else ["ExpectedRefusal<op$Expected>"])
                               else (if isNil expectedArms then [] else ["ExpectedRefusal<op$Expected>"]))
                            ++ (if isNil outcomeRef4xx then [] else ["OutcomeRefusal<op$OutcomeRefusal>"])
                            ++ ["ClientError"] in
                "export type op$Error = " ++ joinBy " | " parts ++ ";"
              cliErrs =
                checkBrowserSafe (label ++ ":cli") cliSrc
                ++ (if usesArmId then checkContains (label ++ ":cli-dom") cliSrc ["export type ArmId = string;"] else [])
                ++ checkContains (label ++ ":cli-out") cliSrc (wantErrType :: cliOutChecks)
                ++ cliPreambleErrs
                ++ cliExpectedErrs
              -- 5. OpenAPI checks (structural JSON AST)
              oa200 = jsonPath ["paths", "/op", "put", "responses", "200", "content", "application/json", "schema"] oaDoc
              oa200Errs = case oa200 of
                Nothing => [label ++ ":oa missing 200 schema"]
                Just s200 =>
                  if hasArmed
                    then
                      let discOk = jsonPath ["discriminator", "propertyName"] s200 == Just (JString "tag")
                          armsOk = case jsonMember "oneOf" s200 of
                            Just (JArray xs) =>
                              let wantCount = length armPairs + length okArms
                                  cOk = all (\(c, fs) => any (\item =>
                                    jsonHasConstProp "tag" (identNameText c.arm) item
                                    && jsonHasProp "row" item
                                    && all (\f => jsonHasProp f.fieldName item) fs) xs) armPairs
                                  oOk = all (\a => any (\item =>
                                    jsonHasConstProp "tag" (identNameText a) item
                                    && not (jsonHasProp "row" item)) xs) okArms in
                              length xs == wantCount && cOk && oOk
                            _ => False in
                      (if discOk then [] else [label ++ ":oa 200 missing discriminator.propertyName=tag"])
                      ++ (if armsOk then [] else [label ++ ":oa 200 oneOf arms mismatch"])
                    else []
              oaStatusChecks = concatMap (\st =>
                let codeStr = show (expectedStatusCode st)
                    wantOut = filter (\a => a.status == st && oracleIsOutcomeOrigin a.origin) expectedArms
                    wantCon = filter (\a => a.status == st && oracleIsConstraintOrigin a.origin) expectedArms
                    schemaAt = jsonPath ["paths", "/op", "put", "responses", codeStr, "content", "application/json", "schema"] oaDoc in
                case (wantOut, wantCon, schemaAt) of
                  ([], [], Just _) =>
                    if st == ExpectedForbidden || st == ExpectedConflict then []
                    else [label ++ ":oa unexpected status " ++ codeStr]
                  ([], [], Nothing) => []
                  (_, _, Nothing) => [label ++ ":oa missing status " ++ codeStr]
                  (_, _, Just sch) =>
                    concatMap (\a =>
                      if jsonContainsSchema (\j => jsonHasConstProp "_tag" "OutcomeRefusal" j
                                                && jsonHasConstProp "code" (identNameText a.arm) j
                                                && not (jsonHasProp "constraint" j)) sch
                        then []
                        else [label ++ ":oa status " ++ codeStr ++ " missing OutcomeRefusal " ++ identNameText a.arm]) wantOut
                    ++ concatMap (\a => case a.origin of
                         FromConstraint c _ =>
                           if jsonContainsSchema (\j => jsonHasConstProp "_tag" "ExpectedRefusal" j
                                                     && jsonHasConstProp "code" (identNameText a.arm) j
                                                     && jsonHasConstProp "constraint" (identText c) j) sch
                             then []
                             else [label ++ ":oa status " ++ codeStr ++ " missing ExpectedRefusal " ++ identNameText a.arm]
                         FromOutcomeArm => []) wantCon)
                (the (List ExpectedStatus) [ExpectedForbidden, ExpectedNotFound, ExpectedConflict, ExpectedPreconditionFailed, ExpectedUnprocessable])
          in jsErrs ++ dtsErrs ++ httpErrs ++ cliErrs ++ oa200Errs ++ oaStatusChecks
    Done _ => [label ++ ": unexpected client/openapi count"]
    Refused rs => [label ++ ": refused " ++ joinBy "; " (map refusalCode (neToList rs))]
    Internal e => [label ++ ": ICE " ++ renderDoc (iceDoc e)]
  where
    goBuild : Nat -> List Nat -> List (CommittedArmSpec, List SynArmField)
    goBuild _ [] = []
    goBuild i (n :: ns) = synCommittedArm i n :: goBuild (S i) ns

checkDenArmedEmit : LoginSpec -> PreparedSpec NoBodies 1 WholeInput -> List String
checkDenArmedEmit loginSpec call =
  let mkWrite : (nm : String) -> {auto 0 ok : followsNameRule (nameRule nm) = True} -> List ExpectedArmSpec -> CommitShape -> Served NoBodies
      mkWrite nm exps cs =
        let p = MkProgramSpec
              (MkDeclPath DeclUpdateProgram (MkQualName (MkSchemaName "Syn") (userNameLit nm)))
              (sha256 emptyBytes) nm [FieldInput "root" (synText 64)] [] Columns 1024
              (WriteCase [] [] (MkCallFootprint 2 [] []) exps cs (singletonMap (userNameLit "editor") call))
              Ungated Open in
        MkServed p (loginName loginSpec ::: []) []
      mkRead : (nm : String) -> {auto 0 ok : followsNameRule (nameRule nm) = True} -> Served NoBodies
      mkRead nm =
        let p = MkProgramSpec
              (MkDeclPath DeclQuery (MkQualName (MkSchemaName "Syn") (userNameLit nm)))
              (sha256 emptyBytes) nm [FieldInput "root" (synText 64)] [] Columns 1024
              (ReadCase Many call [] (singletonMap (userNameLit "editor") ()))
              Ungated Open in
        MkServed p (loginName loginSpec ::: []) []
      arm0 = MkCommittedArmSpec (identLit (userNameLit "completed")) [("v0", Scalar WInt4)]
      arm1 = MkCommittedArmSpec (identLit (userNameLit "recorded")) []
      expOut = MkExpectedArmSpec FromOutcomeArm (identLit (userNameLit "blocked")) ExpectedConflict
      expCon = MkExpectedArmSpec (FromConstraint synDupIdent SqlUniqueViolation) (identLit (userNameLit "dup")) ExpectedConflict
      fixedProgs : List (Served NoBodies)
      fixedProgs =
        [ mkWrite "claim" [] PlainCommit
        , mkWrite "spend" [] PlainCommit
        , mkWrite "requeue" [] PlainCommit
        , mkWrite "lapse" [] PlainCommit
        , mkWrite "admit" [] PlainCommit
        , mkWrite "finishGroups" [] PlainCommit
        , mkWrite "failAttempt" [] PlainCommit
        , mkWrite "doneFallback" [] PlainCommit
        , mkRead "dueQ"
        , mkRead "expQ"
        , mkRead "endedQ" ]
      runDen : String -> Served NoBodies -> List (Name, Name) -> List String -> List String -> List String
      runDen lbl doneProg conflicts want absent =
        let km = MkKindManifest (MkName "Step" Refl) (Whole (MkName "doneProg" Refl) conflicts)
                   (Bare (MkName "failAttempt" Refl)) (MkName "dueQ" Refl) (MkName "expQ" Refl)
            fm = MkFlowManifest (MkName "Flow" Refl) (MkName "editor" Refl)
                   (MkName "claim" Refl) (MkName "spend" Refl) (MkName "requeue" Refl)
                   (MkName "lapse" Refl) (MkName "admit" Refl) (MkName "finishGroups" Refl)
                   (MkName "endedQ" Refl) [] [km] [] [] [] in
        case manifestDecl (doneProg :: fixedProgs) (MkName "Flow" Refl) fm of
          Done ds =>
            let js = printTs Js (MkTsModule ds) in
            checkContains lbl js want ++ checkAbsent lbl js absent
          Refused rs => [lbl ++ ": refused " ++ joinBy "; " (map refusalCode (neToList rs))]
          Internal e => [lbl ++ ": ICE " ++ renderDoc (iceDoc e)] in
  runDen "den-plain-bare" (mkWrite "doneProg" [] PlainCommit) []
    ["R.den.bind(doneProg,"] ["R.den.bindExpected("]
  ++ runDen "den-armed-no-expected" (mkWrite "doneProg" [] (ArmedCommit (arm0 ::: [arm1]))) []
    ["R.den.bindExpected(doneProg,", "(a) => a)"] ["R.den.bind(doneProg,"]
  ++ runDen "den-armed-one-outcome" (mkWrite "doneProg" [expOut] (ArmedCommit (arm0 ::: [arm1])))
    [(MkName "blocked" Refl, MkName "failAttempt" Refl)]
    ["R.den.bindExpected(doneProg,", "(_a) => R.den.bind(failAttempt,"] []
  ++ runDen "den-armed-two-expected" (mkWrite "doneProg" [expOut, expCon] (ArmedCommit (arm0 ::: [arm1])))
    [(MkName "blocked" Refl, MkName "failAttempt" Refl), (MkName "dup" Refl, MkName "doneFallback" Refl)]
    ["R.den.bindExpected(doneProg,", "a.tag === \"blocked\"", "R.den.bind(failAttempt,", "R.den.bind(doneFallback,"] []

checkSyntheticAgreement : (0 pg : Pg19Assumed) -> List String
checkSyntheticAgreement pg = case decodeInputBytes (bytesFromUtf8 synBaseDesc) of
  NotDecoded u => ["synBaseDesc decode: " ++ u.message]
  Decoded inp => case (checkInstallation pg) Fresh authorsOnly inp of
    Refused rs => ["synBaseDesc check: " ++ joinBy "; " (map refusalCode (neToList rs))]
    Internal e => ["synBaseDesc check ICE: " ++ renderDoc (iceDoc e)]
    Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
      Refused rs => ["synBaseDesc lower: " ++ joinBy "; " (map refusalCode (neToList rs))]
      Internal e => ["synBaseDesc lower ICE: " ++ renderDoc (iceDoc e)]
      Done lp => case loweredEndpoints lp of
        [e] => case e.http of
          [MkEndpointRoutes pe [_] counted] =>
            case preparedOf (mkStmt synSelectOne (Planned noAdvice ()) (fromList [TyBuiltin TText]) [MkColumn "o__0" (TyBuiltin TXid8)]) [FieldInput "id" (synText 64)] (everyMember [FieldInput "id" (synText 64)]) of
              Done call =>
                let armedErrs = concat [ synCheckOneSpec e.spec pe counted call (Just cs) rb ex
                                       | cs <- synArmShapes
                                       , rb <- [False, True]
                                       , ex <- synExpectedSets ]
                    plainErrs = concat [ synCheckOneSpec e.spec pe counted call Nothing rb ex
                                       | rb <- [False, True]
                                       , ex <- synExpectedSets ]
                    denErrs = checkDenArmedEmit e.spec call in
                armedErrs ++ plainErrs ++ denErrs
              _ => ["synBaseDesc preparedOf failed"]
          _ => ["synBaseDesc expected 1 endpoint route"]
        _ => ["synBaseDesc expected 1 login endpoint"]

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
  let synErrs = checkSyntheticAgreement pg
  vecErrs <- checkFixture pg "fixtures/vector.desc" True ["wire.encVector(", "wire.decVector(", "name: \"distanceSmall\""]
  pageErrs <- checkFixture pg "fixtures/owner-page.desc" True ["wire.encPageRequest(", "wire.decPage<", "wire.decInt8(", "PageRequest<", "PageOf<"]
  writeErrs <- checkFixture pg "fixtures/owned-setwise.desc" True ["kind: \"Write\"", "wire.encBigInt(", "wire.decArray<"]
  mediaErrs <- checkFixture pg "fixtures/qti-media.desc" True ["wire.bytesToBase64(", "wire.decSha256("]
  doorErrs <- checkFixture pg "fixtures/door.desc" False []
  let allErrs = checkDomainCollisions ++ richErrs ++ synErrs ++ vecErrs ++ pageErrs ++ writeErrs ++ mediaErrs ++ doorErrs
  case allErrs of
    [] => putStrLn "grizzle-lower-client: all client emission checks hold"
    errs => do
      traverse_ putStrLn (take 60 errs)
      die (show (length errs) ++ " client emission checks failed")
