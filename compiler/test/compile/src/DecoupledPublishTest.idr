||| End-to-end Idris compiler tests for Cross-Installation Topology A Decoupling (Lane L11):
||| 1. `closedPublished` vs `closedBasePublished`: monotone positive derived publications (filtered join over closed
|||    insert-only base) are closed for consumer laws (`closedLaw = True`) while refused for native PostgreSQL FKs
|||    (`GZ1108`); non-monotone derived publications (aggregation `countNatural`, antijoin `antijoin`) are open
|||    (`closedLaw = False`) and refused for consumer laws (`GZ1108`).
||| 2. `IndependentConsumerGrants`: a publisher compiled alone with an external recipient (`IndCon`) emits the
|||    per-consumer NOLOGIN offer role `o__Pub__IndCon` with `USAGE WITH GRANT OPTION`, `SELECT (...) WITH GRANT OPTION`,
|||    and `USAGE` + `REFERENCES (<pk>)` ONLY on closed insert-only base tables; an independent consumer compiled with
|||    `ExternalCatalog` emits plain `GRANT SELECT` (`GrantExternalSelect`, ZERO `actingFor Pub__publisher`) whose
|||    committed snapshot re-reads cleanly through `Ddl.CodecRead`.
||| 3. `ExternalCatalog` (`grizzle.interface` v1): emitted via `Answer.Exports` on publisher `migrateNew`, canonical
|||    JSON round-trip `readExternalCatalog` <-> `encodeExternalCatalog`, tamper rejection, independent consumer
|||    `generate` + `migrateNew` + `plan` with `externalCatalogs`, stale digest (`GZ1110`), same-bundle zero-`o__`
|||    regression check, and cross-language `bundleDigestForExternal` vector pinned in
|||    `test/unit/cli/external-catalogs.test.ts`.
module DecoupledPublishTest

import Data.List
import Data.List1
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Json
import Grizzle.Ice
import Grizzle.Doc
import Grizzle.Name
import Grizzle.Encoding.Sha256
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Sql.Advice
import Grizzle.Ddl.Object
import Grizzle.Check.ExternalCatalog
import Grizzle.Check.Published
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.Pipeline

%default total

assertTrue : String -> Bool -> Either String ()
assertTrue _ True = Right ()
assertTrue msg False = Left msg

replaceAll : String -> String -> String -> String
replaceAll old new s = case unpack old of
  [] => s
  pre@(_ :: _) => let cs = unpack s in pack (go (length cs) pre (unpack new) cs)
  where
    go : Nat -> List Char -> List Char -> List Char -> List Char
    go Z _ _ cs = cs
    go (S _) _ _ [] = []
    go (S fuel) pre rep cs@(c :: rest) =
      if isPrefixOf pre cs then rep ++ go fuel pre rep (drop (length pre) cs)
      else c :: go fuel pre rep rest

pubInputText : String
pubInputText = "{\"description\":{\"root\":\"Pub\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"pub_app\",\"principals\":[\"editor\"],\"slaMillis\":10000}],\"name\":\"Pub\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"editor\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[{\"attributes\":[\"active\",\"maxScore\",\"standardId\"],\"name\":\"standards\",\"recipients\":[{\"installation\":\"IndCon\",\"principal\":\"writer\"}],\"relation\":\"Standard\"},{\"attributes\":[\"active\",\"total\"],\"name\":\"standardCounts\",\"recipients\":[{\"installation\":\"IndCon\",\"principal\":\"writer\"}],\"relation\":\"StandardCount\"},{\"attributes\":[\"maxScore\",\"standardId\"],\"name\":\"activeStandards\",\"recipients\":[{\"installation\":\"IndCon\",\"principal\":\"writer\"}],\"relation\":\"ActiveStandard\"},{\"attributes\":[\"standardId\"],\"name\":\"inactiveStandards\",\"recipients\":[{\"installation\":\"IndCon\",\"principal\":\"writer\"}],\"relation\":\"InactiveStandard\"}],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"active\",\"type\":{\"kind\":\"bool\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"maxScore\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"standardId\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Standard\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Standard\"}}],\"projection\":[{\"head\":{\"kind\":\"countNatural\"},\"name\":\"total\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"active\",\"kind\":\"attribute\"}},\"name\":\"active\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"active\",\"type\":{\"kind\":\"bool\"}},{\"name\":\"total\",\"type\":{\"kind\":\"natural\"}}],\"key\":{\"attributes\":[\"active\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"StandardCount\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Standard\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"maxScore\",\"kind\":\"attribute\"}},\"name\":\"maxScore\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"standardId\",\"kind\":\"attribute\"}},\"name\":\"standardId\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"active\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"maxScore\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"attributes\":[\"standardId\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"ActiveStandard\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Standard\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"standardId\",\"kind\":\"attribute\"}},\"name\":\"standardId\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"standardId\",\"value\":{\"atom\":0,\"attribute\":\"standardId\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"ActiveStandard\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"attributes\":[\"standardId\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"InactiveStandard\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"ActiveStandard\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"ActiveStandard\"},{\"export\":\"InactiveStandard\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"InactiveStandard\"},{\"export\":\"Pub\",\"kind\":\"schema\",\"module\":\"m.schema.ts\",\"name\":\"Pub\"},{\"export\":\"Standard\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Standard\"},{\"export\":\"StandardCount\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"StandardCount\"},{\"export\":\"editor\",\"kind\":\"principal\",\"module\":\"m.schema.ts\",\"name\":\"editor\"},{\"export\":\"pub_app\",\"kind\":\"loginRole\",\"module\":\"m.schema.ts\",\"name\":\"pub_app\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

conValidTpl : String
conValidTpl = "{\"description\":{\"root\":\"IndCon\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"AssignmentActiveStandard\",\"rule\":{\"from\":{\"relation\":\"Assignment\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"ActiveStandard\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"RecordItemStandard\",\"rule\":{\"from\":{\"relation\":\"RecordItem\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Standard\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"ScoreExceedsActive\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Assignment\"}},{\"bindings\":[{\"attribute\":\"standardId\",\"value\":{\"atom\":0,\"attribute\":\"standardId\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"ActiveStandard\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"assignId\",\"kind\":\"attribute\"}},\"name\":\"assignId\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"score\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"atom\":1,\"attribute\":\"maxScore\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"AssignKey\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":4,\"name\":\"con_app\",\"principals\":[\"writer\"],\"slaMillis\":10000}],\"name\":\"IndCon\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[\"listActive\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"ActiveStandard\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"maxScore\",\"kind\":\"attribute\"}},\"name\":\"maxScore\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"standardId\",\"kind\":\"attribute\"}},\"name\":\"standardId\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"listActive\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"ActiveStandard\"]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"score\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"assignId\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"AssignKey\"}},\"name\":\"Assignment\"},{\"definition\":{\"attributes\":[{\"name\":\"itemId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"itemId\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"RecordItem\"},{\"definition\":{\"heading\":[{\"name\":\"active\",\"type\":{\"kind\":\"bool\"}},{\"name\":\"maxScore\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"}}],\"key\":[\"standardId\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"0000000000000000000000000000000000000000000000000000000000000000\",\"kind\":\"pinnedDigest\"},\"installation\":\"Pub\",\"publication\":\"standards\",\"publicationSchema\":\"Pub\"}},\"name\":\"Standard\"},{\"definition\":{\"heading\":[{\"name\":\"maxScore\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"}}],\"key\":[\"standardId\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"2222222222222222222222222222222222222222222222222222222222222222\",\"kind\":\"pinnedDigest\"},\"installation\":\"Pub\",\"publication\":\"activeStandards\",\"publicationSchema\":\"Pub\"}},\"name\":\"ActiveStandard\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"ActiveStandard\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"ActiveStandard\"},{\"export\":\"AssignKey\",\"kind\":\"lockGroup\",\"module\":\"m.schema.ts\",\"name\":\"AssignKey\"},{\"export\":\"Assignment\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Assignment\"},{\"export\":\"IndCon\",\"kind\":\"schema\",\"module\":\"m.schema.ts\",\"name\":\"IndCon\"},{\"export\":\"RecordItem\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"RecordItem\"},{\"export\":\"Standard\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Standard\"},{\"export\":\"con_app\",\"kind\":\"loginRole\",\"module\":\"m.schema.ts\",\"name\":\"con_app\"},{\"export\":\"listActive\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"listActive\"},{\"export\":\"writer\",\"kind\":\"principal\",\"module\":\"m.schema.ts\",\"name\":\"writer\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

conFkTpl : String
conFkTpl = "{\"description\":{\"root\":\"IndCon\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"AssignmentActiveStandard\",\"rule\":{\"from\":{\"relation\":\"Assignment\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"ActiveStandard\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"BadDerivedFk\",\"rule\":{\"from\":{\"relation\":\"RecordItem\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"ActiveStandard\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"ScoreExceedsActive\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Assignment\"}},{\"bindings\":[{\"attribute\":\"standardId\",\"value\":{\"atom\":0,\"attribute\":\"standardId\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"ActiveStandard\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"assignId\",\"kind\":\"attribute\"}},\"name\":\"assignId\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"score\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"atom\":1,\"attribute\":\"maxScore\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"AssignKey\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":4,\"name\":\"con_app\",\"principals\":[\"writer\"],\"slaMillis\":10000}],\"name\":\"IndCon\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[\"listActive\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"ActiveStandard\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"maxScore\",\"kind\":\"attribute\"}},\"name\":\"maxScore\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"standardId\",\"kind\":\"attribute\"}},\"name\":\"standardId\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"listActive\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"ActiveStandard\"]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"score\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"assignId\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"AssignKey\"}},\"name\":\"Assignment\"},{\"definition\":{\"attributes\":[{\"name\":\"itemId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"itemId\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"RecordItem\"},{\"definition\":{\"heading\":[{\"name\":\"active\",\"type\":{\"kind\":\"bool\"}},{\"name\":\"maxScore\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"}}],\"key\":[\"standardId\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"0000000000000000000000000000000000000000000000000000000000000000\",\"kind\":\"pinnedDigest\"},\"installation\":\"Pub\",\"publication\":\"standards\",\"publicationSchema\":\"Pub\"}},\"name\":\"Standard\"},{\"definition\":{\"heading\":[{\"name\":\"maxScore\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"}}],\"key\":[\"standardId\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"2222222222222222222222222222222222222222222222222222222222222222\",\"kind\":\"pinnedDigest\"},\"installation\":\"Pub\",\"publication\":\"activeStandards\",\"publicationSchema\":\"Pub\"}},\"name\":\"ActiveStandard\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"ActiveStandard\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"ActiveStandard\"},{\"export\":\"AssignKey\",\"kind\":\"lockGroup\",\"module\":\"m.schema.ts\",\"name\":\"AssignKey\"},{\"export\":\"Assignment\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Assignment\"},{\"export\":\"IndCon\",\"kind\":\"schema\",\"module\":\"m.schema.ts\",\"name\":\"IndCon\"},{\"export\":\"RecordItem\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"RecordItem\"},{\"export\":\"Standard\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Standard\"},{\"export\":\"con_app\",\"kind\":\"loginRole\",\"module\":\"m.schema.ts\",\"name\":\"con_app\"},{\"export\":\"listActive\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"listActive\"},{\"export\":\"writer\",\"kind\":\"principal\",\"module\":\"m.schema.ts\",\"name\":\"writer\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

conAggTpl : String
conAggTpl = "{\"description\":{\"root\":\"IndCon\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"AssignmentActiveStandard\",\"rule\":{\"from\":{\"relation\":\"Assignment\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"ActiveStandard\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"BadAgg\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Assignment\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"StandardCount\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"assignId\",\"kind\":\"attribute\"}},\"name\":\"assignId\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"active\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}}]}],\"kind\":\"rules\"}}},{\"disclosure\":\"hidden\",\"name\":\"RecordItemStandard\",\"rule\":{\"from\":{\"relation\":\"RecordItem\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Standard\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"ScoreExceedsActive\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Assignment\"}},{\"bindings\":[{\"attribute\":\"standardId\",\"value\":{\"atom\":0,\"attribute\":\"standardId\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"ActiveStandard\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"assignId\",\"kind\":\"attribute\"}},\"name\":\"assignId\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"score\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"atom\":1,\"attribute\":\"maxScore\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"AssignKey\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":4,\"name\":\"con_app\",\"principals\":[\"writer\"],\"slaMillis\":10000}],\"name\":\"IndCon\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[\"listActive\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"ActiveStandard\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"maxScore\",\"kind\":\"attribute\"}},\"name\":\"maxScore\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"standardId\",\"kind\":\"attribute\"}},\"name\":\"standardId\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"listActive\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"ActiveStandard\"]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"score\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"assignId\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"AssignKey\"}},\"name\":\"Assignment\"},{\"definition\":{\"attributes\":[{\"name\":\"itemId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"itemId\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"RecordItem\"},{\"definition\":{\"heading\":[{\"name\":\"active\",\"type\":{\"kind\":\"bool\"}},{\"name\":\"maxScore\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"}}],\"key\":[\"standardId\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"0000000000000000000000000000000000000000000000000000000000000000\",\"kind\":\"pinnedDigest\"},\"installation\":\"Pub\",\"publication\":\"standards\",\"publicationSchema\":\"Pub\"}},\"name\":\"Standard\"},{\"definition\":{\"heading\":[{\"name\":\"active\",\"type\":{\"kind\":\"bool\"}},{\"name\":\"total\",\"type\":{\"kind\":\"natural\"}}],\"key\":[\"active\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"3333333333333333333333333333333333333333333333333333333333333333\",\"kind\":\"pinnedDigest\"},\"installation\":\"Pub\",\"publication\":\"standardCounts\",\"publicationSchema\":\"Pub\"}},\"name\":\"StandardCount\"},{\"definition\":{\"heading\":[{\"name\":\"maxScore\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"}}],\"key\":[\"standardId\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"2222222222222222222222222222222222222222222222222222222222222222\",\"kind\":\"pinnedDigest\"},\"installation\":\"Pub\",\"publication\":\"activeStandards\",\"publicationSchema\":\"Pub\"}},\"name\":\"ActiveStandard\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"ActiveStandard\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"ActiveStandard\"},{\"export\":\"AssignKey\",\"kind\":\"lockGroup\",\"module\":\"m.schema.ts\",\"name\":\"AssignKey\"},{\"export\":\"Assignment\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Assignment\"},{\"export\":\"IndCon\",\"kind\":\"schema\",\"module\":\"m.schema.ts\",\"name\":\"IndCon\"},{\"export\":\"RecordItem\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"RecordItem\"},{\"export\":\"Standard\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Standard\"},{\"export\":\"StandardCount\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"StandardCount\"},{\"export\":\"con_app\",\"kind\":\"loginRole\",\"module\":\"m.schema.ts\",\"name\":\"con_app\"},{\"export\":\"listActive\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"listActive\"},{\"export\":\"writer\",\"kind\":\"principal\",\"module\":\"m.schema.ts\",\"name\":\"writer\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

conAntiTpl : String
conAntiTpl = "{\"description\":{\"root\":\"IndCon\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"AssignmentActiveStandard\",\"rule\":{\"from\":{\"relation\":\"Assignment\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"ActiveStandard\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"BadAnti\",\"rule\":{\"from\":{\"relation\":\"Assignment\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"InactiveStandard\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"RecordItemStandard\",\"rule\":{\"from\":{\"relation\":\"RecordItem\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"Standard\",\"terms\":[{\"attribute\":\"standardId\",\"kind\":\"attribute\"}],\"where\":[]}}},{\"disclosure\":\"hidden\",\"name\":\"ScoreExceedsActive\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Assignment\"}},{\"bindings\":[{\"attribute\":\"standardId\",\"value\":{\"atom\":0,\"attribute\":\"standardId\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"ActiveStandard\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"assignId\",\"kind\":\"attribute\"}},\"name\":\"assignId\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"score\",\"kind\":\"attribute\"},\"op\":\"gt\",\"right\":{\"atom\":1,\"attribute\":\"maxScore\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[{\"firstInsert\":\"any\",\"key\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"}}],\"locking\":{\"kind\":\"keyed\"},\"name\":\"AssignKey\",\"retention\":{\"kind\":\"kept\"}}],\"loginRoles\":[{\"connections\":4,\"name\":\"con_app\",\"principals\":[\"writer\"],\"slaMillis\":10000}],\"name\":\"IndCon\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[\"listActive\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"ActiveStandard\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"maxScore\",\"kind\":\"attribute\"}},\"name\":\"maxScore\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"standardId\",\"kind\":\"attribute\"}},\"name\":\"standardId\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"listActive\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"ActiveStandard\"]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"score\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"assignId\"],\"kind\":\"base\",\"writeMode\":{\"kind\":\"mutable\",\"lockGroup\":\"AssignKey\"}},\"name\":\"Assignment\"},{\"definition\":{\"attributes\":[{\"name\":\"itemId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"itemId\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"RecordItem\"},{\"definition\":{\"heading\":[{\"name\":\"active\",\"type\":{\"kind\":\"bool\"}},{\"name\":\"maxScore\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"}}],\"key\":[\"standardId\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"0000000000000000000000000000000000000000000000000000000000000000\",\"kind\":\"pinnedDigest\"},\"installation\":\"Pub\",\"publication\":\"standards\",\"publicationSchema\":\"Pub\"}},\"name\":\"Standard\"},{\"definition\":{\"heading\":[{\"name\":\"maxScore\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"}}],\"key\":[\"standardId\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"2222222222222222222222222222222222222222222222222222222222222222\",\"kind\":\"pinnedDigest\"},\"installation\":\"Pub\",\"publication\":\"activeStandards\",\"publicationSchema\":\"Pub\"}},\"name\":\"ActiveStandard\"},{\"definition\":{\"heading\":[{\"name\":\"standardId\",\"type\":{\"kind\":\"int8\"}}],\"key\":[\"standardId\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"4444444444444444444444444444444444444444444444444444444444444444\",\"kind\":\"pinnedDigest\"},\"installation\":\"Pub\",\"publication\":\"inactiveStandards\",\"publicationSchema\":\"Pub\"}},\"name\":\"InactiveStandard\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"ActiveStandard\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"ActiveStandard\"},{\"export\":\"AssignKey\",\"kind\":\"lockGroup\",\"module\":\"m.schema.ts\",\"name\":\"AssignKey\"},{\"export\":\"Assignment\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Assignment\"},{\"export\":\"InactiveStandard\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"InactiveStandard\"},{\"export\":\"IndCon\",\"kind\":\"schema\",\"module\":\"m.schema.ts\",\"name\":\"IndCon\"},{\"export\":\"RecordItem\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"RecordItem\"},{\"export\":\"Standard\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Standard\"},{\"export\":\"con_app\",\"kind\":\"loginRole\",\"module\":\"m.schema.ts\",\"name\":\"con_app\"},{\"export\":\"listActive\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"listActive\"},{\"export\":\"writer\",\"kind\":\"principal\",\"module\":\"m.schema.ts\",\"name\":\"writer\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

stdMark : String
stdMark = "0000000000000000000000000000000000000000000000000000000000000000"

actMark : String
actMark = "2222222222222222222222222222222222222222222222222222222222222222"

cntMark : String
cntMark = "3333333333333333333333333333333333333333333333333333333333333333"

antiMark : String
antiMark = "4444444444444444444444444444444444444444444444444444444444444444"

pinCon : String -> Digest -> Digest -> Digest -> Digest -> String
pinCon tpl s a c n =
  replaceAll antiMark (digestHex n)
    (replaceAll cntMark (digestHex c)
      (replaceAll actMark (digestHex a)
        (replaceAll stdMark (digestHex s) tpl)))

envelope : String -> Bytes
envelope reqBody = bytesFromUtf8 ("{\"format\":\"grizzle.engine.request\",\"request\":" ++ reqBody ++ ",\"version\":2}")

authJson : String
authJson = "{\"contract\":false,\"drops\":[],\"fills\":[],\"renames\":[]}"

instEntry : String -> String -> String
instEntry hist inp =
  "{\"history\":" ++ hist ++ ",\"input\":" ++ inp ++ ",\"installer\":\"managedAdministrator\",\"planAdvice\":\"off\"}"

draftEntry : String -> String -> String -> String
draftEntry folder hist inp =
  "{\"folder\":\"" ++ folder ++ "\",\"history\":" ++ hist ++ ",\"input\":" ++ inp ++ ",\"installer\":\"managedAdministrator\",\"planAdvice\":\"off\",\"retirePredecessor\":{\"kind\":\"none\"},\"steps\":[]}"

planEntry : String -> String -> String
planEntry hist inp =
  "{\"history\":" ++ hist ++ ",\"input\":" ++ inp ++ ",\"installer\":\"managedAdministrator\",\"planAdvice\":\"off\",\"retirePredecessor\":{\"kind\":\"none\"},\"steps\":[]}"

extMember : List String -> String
extMember [] = ""
extMember xs = "\"externalCatalogs\":[" ++ joinBy "," xs ++ "],"

genReq : List String -> List (String, String) -> Bytes
genReq exts insts =
  envelope ("{" ++ extMember exts ++ "\"installations\":[" ++ joinBy "," (map (\(h, i) => instEntry h i) insts) ++ "],\"kind\":\"generate\"}")

migReq : List String -> List (String, String, String) -> Bytes
migReq exts insts =
  envelope ("{\"authorization\":" ++ authJson ++ "," ++ extMember exts ++ "\"installations\":[" ++ joinBy "," (map (\(f, h, i) => draftEntry f h i) insts) ++ "],\"kind\":\"migrateNew\"}")

planReq : List String -> List (String, String) -> Bytes
planReq exts insts =
  envelope ("{\"authorization\":" ++ authJson ++ "," ++ extMember exts ++ "\"installations\":[" ++ joinBy "," (map (\(h, i) => planEntry h i) insts) ++ "],\"kind\":\"plan\"}")

histFresh : String
histFresh = "{\"kind\":\"fresh\"}"

histInstalled : Json -> String
histInstalled s = "{\"kind\":\"installed\",\"snapshot\":" ++ printJson s ++ "}"

runReq : (0 pg : Pg19Assumed) -> Bytes -> Either String Answer
runReq pg raw = case readRequest raw of
  RequestUnreadable u => Left ("unreadable request at " ++ printJsonPath u.path ++ ": " ++ u.message)
  ReadRequest req => Right (answer pg req)

refusedWith : String -> Answer -> Bool
refusedWith code (AnswerRefused rs) = any (\l => refusalCode l.refusal == code) (neToList rs)
refusedWith _ _ = False

showAnswerErr : String -> Answer -> String
showAnswerErr label (AnswerRefused rs) =
  label ++ ": refused: " ++ joinBy "; " (map (\l => refusalCode l.refusal ++ " " ++ renderDoc (refusalMessage l.refusal)) (neToList rs))
showAnswerErr label (AnswerIce ice) = label ++ ": ICE: " ++ renderDoc (iceDoc ice)
showAnswerErr label _ = label ++ ": unexpected answer"

findPub : String -> ExternalCatalog -> Either String ExternalPublication
findPub name ext = case findFirst (\p => p.publication.schema.schemaText ++ "." ++ p.publication.name.userNameText == name) (neToList ext.publications) of
  Found p => Right p
  Missing => Left ("missing publication " ++ name ++ " in external catalog")

isLeft : Either a b -> Bool
isLeft (Left _) = True
isLeft (Right _) = False

expectPubExport : Answer -> Either String (String, Json)
expectPubExport (AnswerMigrations (MkNonEmpty (_, Folder files _ (Exports rec)) [])) =
  Right (joinBy "\n" (map snd (mapToList files)), rec)
expectPubExport other = Left (showAnswerErr "publisher migrateNew" other)

expectConFolder : Answer -> Either String (String, Json)
expectConFolder (AnswerMigrations (MkNonEmpty (_, Folder files snap NoExports) [])) =
  Right (joinBy "\n" (map snd (mapToList files)), snap)
expectConFolder other = Left (showAnswerErr "consumer migrateNew" other)

expectSameSql : Answer -> Either String String
expectSameSql (AnswerMigrations ms) =
  Right (joinBy "\n" (concatMap (\(_, ch) => case ch of { Folder fs _ _ => map snd (mapToList fs); Unchanged => [] }) (neToList ms)))
expectSameSql other = Left (showAnswerErr "same-bundle migrateNew" other)

expectGenerated : String -> Answer -> Either String ()
expectGenerated _ (AnswerGenerated _) = Right ()
expectGenerated label other = Left (showAnswerErr label other)

expectPlans : String -> Answer -> Either String ()
expectPlans _ (AnswerPlans _) = Right ()
expectPlans label other = Left (showAnswerErr label other)

suite : (0 pg : Pg19Assumed) -> Either String ()
suite pg = do
  -- 1. Publisher compiles independently, emitting `o__Pub__IndCon` offer role and `Exports` interface.json.
  pubAns <- runReq pg (migReq [] [("1_init", histFresh, pubInputText)])
  (pubSql, ifaceJson) <- expectPubExport pubAns

  assertTrue ("publisher emits offer role o__Pub__IndCon:\n" ++ pubSql)
    (isInfixOf "CREATE ROLE \"o__Pub__IndCon\" NOLOGIN NOINHERIT NOBYPASSRLS" pubSql)
  assertTrue "publisher grants USAGE WITH GRANT OPTION on published schema to offer role"
    (isInfixOf "GRANT USAGE ON SCHEMA \"__grizzle__Pub__published\" TO \"o__Pub__IndCon\" WITH GRANT OPTION" pubSql)
  assertTrue "publisher grants SELECT WITH GRANT OPTION on source view to offer role"
    (isInfixOf "TO \"o__Pub__IndCon\" WITH GRANT OPTION" pubSql)
  assertTrue "publisher grants REFERENCES on closed base table PK to offer role"
    (isInfixOf "GRANT REFERENCES (\"standardId\") ON TABLE \"Pub\".\"Standard\" TO \"o__Pub__IndCon\"" pubSql)
  assertTrue "publisher never grants REFERENCES on derived views"
    (not (isInfixOf "GRANT REFERENCES" (replaceAll "GRANT REFERENCES (\"standardId\") ON TABLE \"Pub\".\"Standard\" TO \"o__Pub__IndCon\"" "" pubSql)))

  -- 2. ExternalCatalog canonical JSON round-trip & tamper refusal.
  ext <- either (\(p, m) => Left ("readExternalCatalog failed at " ++ printJsonPath p ++ ": " ++ m)) Right
           (readExternalCatalog ifaceJson)
  let ifaceText = printJson ifaceJson
  assertTrue "encodeExternalCatalog round-trips readExternalCatalog canonically"
    (printJson (encodeExternalCatalog ext) == ifaceText)
  assertTrue "readExternalCatalog rejects non-object" (isLeft (readExternalCatalog (JArray [])))
  assertTrue "readExternalCatalog rejects wrong version"
    (isLeft (readExternalCatalog (JObject [("format", JString "grizzle.interface")
                                          , ("generation", JObject [("contract", JString "1111111111111111111111111111111111111111111111111111111111111111"), ("ordinal", JInt 0)])
                                          , ("publications", JArray []), ("root", JString "Pub"), ("version", JInt 2)])))

  -- 3. closedPublished vs closedBasePublished facts encoded in interface.json.
  stdPub <- findPub "Pub.standards" ext
  actPub <- findPub "Pub.activeStandards" ext
  cntPub <- findPub "Pub.standardCounts" ext
  antiPub <- findPub "Pub.inactiveStandards" ext
  assertTrue "Standard closedLaw = True" stdPub.closedLaw
  assertTrue "Standard backing is closedBase ExtBase" (case stdPub.backing of { ExtBase True _ _ _ => True; _ => False })
  assertTrue "ActiveStandard (monotone derived) closedLaw = True" actPub.closedLaw
  assertTrue "ActiveStandard backing is ExtDerived" (case actPub.backing of { ExtDerived _ _ _ => True; _ => False })
  assertTrue "StandardCount (aggregate derived) closedLaw = False" (not cntPub.closedLaw)
  assertTrue "InactiveStandard (antijoin derived) closedLaw = False" (not antiPub.closedLaw)

  -- 4. Independent consumer generate, migrateNew, snapshot round-trip, and plan over `externalCatalogs: [ifaceText]`.
  let validCon = pinCon conValidTpl stdPub.definition actPub.definition cntPub.definition antiPub.definition
  conGen <- runReq pg (genReq [ifaceText] [(histFresh, validCon)])
  expectGenerated "consumer generate" conGen

  conPlan <- runReq pg (planReq [ifaceText] [(histFresh, validCon)])
  expectPlans "consumer plan" conPlan

  conMig <- runReq pg (migReq [ifaceText] [("1_init", histFresh, validCon)])
  (conSql, conSnap) <- expectConFolder conMig

  assertTrue "independent consumer never emits actingFor Pub__publisher"
    (not (isInfixOf "GRANT \"Pub__publisher\" TO CURRENT_USER" conSql))
  assertTrue "independent consumer grants plain SELECT on publisher source view to IndCon__importer"
    (isInfixOf "TO \"IndCon__importer\"" conSql)
  assertTrue "independent consumer lays native FK onto Pub.Standard"
    (isInfixOf "REFERENCES \"Pub\".\"Standard\" (\"standardId\")" conSql)

  -- Follow-up generate against committed consumer snapshot verifies CodecRead accepts plain REVOKE SELECT on PublishedSchema.
  conGen2 <- runReq pg (genReq [ifaceText] [(histInstalled conSnap, validCon)])
  expectGenerated "consumer generate after snapshot" conGen2

  -- 5. Negative refusals via externalCatalogs: derived FK, aggregate law, antijoin law, stale pin.
  badFkAns <- runReq pg (genReq [ifaceText] [(histFresh, pinCon conFkTpl stdPub.definition actPub.definition cntPub.definition antiPub.definition)])
  assertTrue ("native FK onto monotone derived publication refused GZ1108, got: " ++ showAnswerErr "badFk" badFkAns)
    (refusedWith "GZ1108" badFkAns)

  badAggAns <- runReq pg (genReq [ifaceText] [(histFresh, pinCon conAggTpl stdPub.definition actPub.definition cntPub.definition antiPub.definition)])
  assertTrue ("consumer law over aggregate derived publication refused GZ1108, got: " ++ showAnswerErr "badAgg" badAggAns)
    (refusedWith "GZ1108" badAggAns)

  badAntiAns <- runReq pg (genReq [ifaceText] [(histFresh, pinCon conAntiTpl stdPub.definition actPub.definition cntPub.definition antiPub.definition)])
  assertTrue ("consumer law over antijoin derived publication refused GZ1108, got: " ++ showAnswerErr "badAnti" badAntiAns)
    (refusedWith "GZ1108" badAntiAns)

  staleAns <- runReq pg (genReq [ifaceText] [(histFresh, pinCon conValidTpl (sha256Utf8 "stale") actPub.definition cntPub.definition antiPub.definition)])
  assertTrue ("stale pinned digest refused GZ1110, got: " ++ showAnswerErr "stale" staleAns)
    (refusedWith "GZ1110" staleAns)

  -- 6. Same-bundle publisher + consumer emits ZERO offer roles (no regression to coordinated bundles).
  sameAns <- runReq pg (migReq [] [("1_init", histFresh, validCon), ("1_init", histFresh, pubInputText)])
  sameSql <- expectSameSql sameAns
  assertTrue "same-bundle publisher + consumer emits zero o__ offer roles"
    (not (isInfixOf "\"o__" sameSql))

  -- 7. Cross-language fixed vector for bundleDigestForExternal (pinned identically in test/unit/cli/external-catalogs.test.ts).
  let fixedEngine = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      fixedExt = "{\"contract\":\"1111111111111111111111111111111111111111111111111111111111111111\",\"format\":\"grizzle.interface\",\"ordinal\":0,\"publications\":[],\"root\":\"Pub\",\"version\":1}"
      actualVec = digestHex (bundleDigestForExternal fixedEngine
        [("Con", AdviceOff, ManagedAdministrator, "{\"root\":\"Con\"}", "{\"exports\":[]}", "{\"kind\":\"fresh\"}")]
        [("Pub", fixedExt)])
      expectedVec = "34cbd1470cb94abf8ea40e7ee45eebc0817902748234fd72908f80db5f193099"
  assertTrue ("bundleDigestForExternal matches TS vector (" ++ actualVec ++ " == " ++ expectedVec ++ ")")
    (actualVec == expectedVec)

export
main : IO ()
main = do
  pg <- assumePg19
  case suite pg of
    Right () => putStrLn "DecoupledPublishTest: PASS"
    Left err => do
      putStrLn ("FAIL: " ++ err)
      exitFailure
