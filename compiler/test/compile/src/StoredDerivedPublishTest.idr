||| End-to-end Idris compiler tests for publishing StoredTable-backed derived relations (Qti.LiveEntry / B59):
||| 1. Independent publisher materializes antijoin LiveEntry as a physical StoredTable and publishes its source view
|||    directly from "StPub"."LiveEntry" (no re-expanded antijoin, publisherPolicy on LiveEntry, zero REFERENCES grant,
|||    offer grants on published columns only) and exports ExtBase(closedBase = False) with "StPub"."LiveEntry__pkey".
||| 2. Independent consumer (via externalCatalogs) and same-bundle consumer (via b.members) both compile under
|||    planAdvice: "on" with INDEX_SCAN on "StPub"."LiveEntry__pkey" and zero subplans (no GZ0090).
||| 3. Negative controls: non-stored inline antijoin publication stays ExtDerived and refuses consumer reads with GZ0090;
|||    native FK and integrity law onto antijoin stored derived publication refuse with GZ1108.
||| 4. Upgrade migrations: transitioning a published derived view from antijoin to StoredTable (both Computed -> Stored
|||    and already-Stored Qti upgrade from old-compiler antijoin ps__* view) draft clean online ReplaceView migrations
|||    with zero GZ0090, zero GZ0934, and zero SnapshotsDoNotDiff ICE.
module StoredDerivedPublishTest

import Data.List
import Data.List1
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Desc.Ast
import Grizzle.Json
import Grizzle.Ice
import Grizzle.Doc
import Grizzle.Name
import Grizzle.Encoding.Sha256
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Check.ExternalCatalog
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
pubInputText = "{\"description\":{\"root\":\"StPub\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Standing\",\"values\":{\"kind\":\"unordered\",\"values\":[\"live\",\"withdrawn\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"pub_app\",\"principals\":[\"editor\"],\"slaMillis\":10000}],\"name\":\"StPub\",\"policies\":[{\"principal\":\"editor\",\"relation\":\"DocChange\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"editor\",\"opens\":[],\"reads\":[\"listLiveByVersion\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"saveDocChanges\"]}],\"psqlLogins\":[],\"publications\":[{\"attributes\":[\"id\",\"version\"],\"name\":\"inlineLiveEntries\",\"recipients\":[{\"installation\":\"StCon\",\"principal\":\"reader\"}],\"relation\":\"InlineLiveEntry\"},{\"attributes\":[\"id\",\"version\"],\"name\":\"liveEntries\",\"recipients\":[{\"installation\":\"StCon\",\"principal\":\"reader\"}],\"relation\":\"LiveEntry\"}],\"queries\":[{\"body\":{\"count\":{\"count\":50,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"version\",\"direction\":\"asc\"},{\"attribute\":\"id\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"LiveEntry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"listLiveByVersion\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"note\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"prior\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"seq\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standing\",\"type\":{\"kind\":\"enum\",\"name\":\"Standing\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"seq\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"DocChange\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"standing\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"live\",\"type\":{\"kind\":\"enum\",\"name\":\"Standing\",\"only\":{\"kind\":\"every\"}}}}}],\"source\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"note\",\"kind\":\"attribute\"}},\"name\":\"note\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"seq\",\"kind\":\"attribute\"}},\"name\":\"seq\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"attribute\":\"prior\",\"value\":{\"atom\":0,\"attribute\":\"seq\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"note\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"seq\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"LiveEntry\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"standing\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"live\",\"type\":{\"kind\":\"enum\",\"name\":\"Standing\",\"only\":{\"kind\":\"every\"}}}}}],\"source\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"attribute\":\"prior\",\"value\":{\"atom\":0,\"attribute\":\"seq\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"InlineLiveEntry\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"saveDocChanges\",\"outcome\":[],\"params\":[{\"name\":\"changes\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"note\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"prior\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"seq\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"standing\",\"type\":{\"kind\":\"enum\",\"name\":\"Standing\",\"only\":{\"kind\":\"every\"}}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"changes\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"DocChange\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"DocChange\"},{\"export\":\"InlineLiveEntry\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"InlineLiveEntry\"},{\"export\":\"LiveEntry\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"LiveEntry\"},{\"export\":\"StPub\",\"kind\":\"schema\",\"module\":\"m.schema.ts\",\"name\":\"StPub\"},{\"export\":\"Standing\",\"kind\":\"enumeration\",\"module\":\"m.schema.ts\",\"name\":\"Standing\"},{\"export\":\"editor\",\"kind\":\"principal\",\"module\":\"m.schema.ts\",\"name\":\"editor\"},{\"export\":\"listLiveByVersion\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"listLiveByVersion\"},{\"export\":\"pub_app\",\"kind\":\"loginRole\",\"module\":\"m.schema.ts\",\"name\":\"pub_app\"},{\"export\":\"saveDocChanges\",\"kind\":\"updateProgram\",\"module\":\"m.schema.ts\",\"name\":\"saveDocChanges\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

pubNoOrderInputText : String
pubNoOrderInputText = "{\"description\":{\"root\":\"StPub\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Standing\",\"values\":{\"kind\":\"unordered\",\"values\":[\"live\",\"withdrawn\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"pub_app\",\"principals\":[\"editor\"],\"slaMillis\":10000}],\"name\":\"StPub\",\"policies\":[{\"principal\":\"editor\",\"relation\":\"DocChange\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"editor\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"saveDocChanges\"]}],\"psqlLogins\":[],\"publications\":[{\"attributes\":[\"id\",\"version\"],\"name\":\"inlineLiveEntries\",\"recipients\":[{\"installation\":\"StCon\",\"principal\":\"reader\"}],\"relation\":\"InlineLiveEntry\"},{\"attributes\":[\"id\",\"version\"],\"name\":\"liveEntries\",\"recipients\":[{\"installation\":\"StCon\",\"principal\":\"reader\"}],\"relation\":\"LiveEntry\"}],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"note\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"prior\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"seq\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standing\",\"type\":{\"kind\":\"enum\",\"name\":\"Standing\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"seq\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"DocChange\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"standing\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"live\",\"type\":{\"kind\":\"enum\",\"name\":\"Standing\",\"only\":{\"kind\":\"every\"}}}}}],\"source\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"note\",\"kind\":\"attribute\"}},\"name\":\"note\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"seq\",\"kind\":\"attribute\"}},\"name\":\"seq\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"attribute\":\"prior\",\"value\":{\"atom\":0,\"attribute\":\"seq\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"note\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"seq\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"LiveEntry\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"standing\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"live\",\"type\":{\"kind\":\"enum\",\"name\":\"Standing\",\"only\":{\"kind\":\"every\"}}}}}],\"source\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"attribute\":\"prior\",\"value\":{\"atom\":0,\"attribute\":\"seq\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"InlineLiveEntry\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"saveDocChanges\",\"outcome\":[],\"params\":[{\"name\":\"changes\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"note\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"prior\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"seq\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"standing\",\"type\":{\"kind\":\"enum\",\"name\":\"Standing\",\"only\":{\"kind\":\"every\"}}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"changes\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"DocChange\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"DocChange\"},{\"export\":\"InlineLiveEntry\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"InlineLiveEntry\"},{\"export\":\"LiveEntry\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"LiveEntry\"},{\"export\":\"StPub\",\"kind\":\"schema\",\"module\":\"m.schema.ts\",\"name\":\"StPub\"},{\"export\":\"Standing\",\"kind\":\"enumeration\",\"module\":\"m.schema.ts\",\"name\":\"Standing\"},{\"export\":\"editor\",\"kind\":\"principal\",\"module\":\"m.schema.ts\",\"name\":\"editor\"},{\"export\":\"pub_app\",\"kind\":\"loginRole\",\"module\":\"m.schema.ts\",\"name\":\"pub_app\"},{\"export\":\"saveDocChanges\",\"kind\":\"updateProgram\",\"module\":\"m.schema.ts\",\"name\":\"saveDocChanges\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

conValidText : String
conValidText = "{\"description\":{\"root\":\"StCon\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"con_app\",\"principals\":[\"reader\"],\"slaMillis\":10000}],\"name\":\"StCon\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"Assignment\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"assignmentLiveVersion\",\"getLiveById\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"saveAssignments\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"assignId\",\"value\":{\"kind\":\"param\",\"name\":\"assignId\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Assignment\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"docId\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"LiveEntry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"docId\",\"kind\":\"attribute\"}},\"name\":\"docId\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"label\",\"kind\":\"attribute\"}},\"name\":\"label\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"assignId\"}},\"name\":\"assignId\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"assignmentLiveVersion\",\"params\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"LiveEntry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"getLiveById\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"docId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"label\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"assignId\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Assignment\"},{\"definition\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"key\":[\"id\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"27916e63fbefebf80f6425dd7a38eef9f9b2f20451d235a622f8cfee1bfea895\",\"kind\":\"pinnedDigest\"},\"installation\":\"StPub\",\"publication\":\"liveEntries\",\"publicationSchema\":\"StPub\"}},\"name\":\"LiveEntry\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"saveAssignments\",\"outcome\":[],\"params\":[{\"name\":\"assignments\",\"type\":{\"heading\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"docId\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"label\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"assignments\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Assignment\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"Assignment\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Assignment\"},{\"export\":\"LiveEntry\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"LiveEntry\"},{\"export\":\"StCon\",\"kind\":\"schema\",\"module\":\"m.schema.ts\",\"name\":\"StCon\"},{\"export\":\"assignmentLiveVersion\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"assignmentLiveVersion\"},{\"export\":\"con_app\",\"kind\":\"loginRole\",\"module\":\"m.schema.ts\",\"name\":\"con_app\"},{\"export\":\"getLiveById\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"getLiveById\"},{\"export\":\"reader\",\"kind\":\"principal\",\"module\":\"m.schema.ts\",\"name\":\"reader\"},{\"export\":\"saveAssignments\",\"kind\":\"updateProgram\",\"module\":\"m.schema.ts\",\"name\":\"saveAssignments\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

conInlineText : String
conInlineText = "{\"description\":{\"root\":\"StCon\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"con_app\",\"principals\":[\"reader\"],\"slaMillis\":10000}],\"name\":\"StCon\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"Assignment\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"assignmentLiveVersion\",\"getLiveById\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"saveAssignments\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"assignId\",\"value\":{\"kind\":\"param\",\"name\":\"assignId\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Assignment\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"docId\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"LiveEntry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"docId\",\"kind\":\"attribute\"}},\"name\":\"docId\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"label\",\"kind\":\"attribute\"}},\"name\":\"label\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"assignId\"}},\"name\":\"assignId\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"assignmentLiveVersion\",\"params\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"LiveEntry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"getLiveById\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"docId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"label\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"assignId\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Assignment\"},{\"definition\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"key\":[\"id\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"deb23e868c825f9804dfa8d8c82fd6aa19357e981179821221ba869083fc577f\",\"kind\":\"pinnedDigest\"},\"installation\":\"StPub\",\"publication\":\"inlineLiveEntries\",\"publicationSchema\":\"StPub\"}},\"name\":\"LiveEntry\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"saveAssignments\",\"outcome\":[],\"params\":[{\"name\":\"assignments\",\"type\":{\"heading\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"docId\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"label\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"assignments\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Assignment\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"Assignment\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Assignment\"},{\"export\":\"LiveEntry\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"LiveEntry\"},{\"export\":\"StCon\",\"kind\":\"schema\",\"module\":\"m.schema.ts\",\"name\":\"StCon\"},{\"export\":\"assignmentLiveVersion\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"assignmentLiveVersion\"},{\"export\":\"con_app\",\"kind\":\"loginRole\",\"module\":\"m.schema.ts\",\"name\":\"con_app\"},{\"export\":\"getLiveById\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"getLiveById\"},{\"export\":\"reader\",\"kind\":\"principal\",\"module\":\"m.schema.ts\",\"name\":\"reader\"},{\"export\":\"saveAssignments\",\"kind\":\"updateProgram\",\"module\":\"m.schema.ts\",\"name\":\"saveAssignments\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

conBadFkText : String
conBadFkText = "{\"description\":{\"root\":\"StCon\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"BadStoredDerivedFk\",\"rule\":{\"from\":{\"relation\":\"Assignment\",\"terms\":[{\"attribute\":\"docId\",\"kind\":\"attribute\"}],\"where\":[]},\"kind\":\"inclusion\",\"to\":{\"relation\":\"LiveEntry\",\"terms\":[{\"attribute\":\"id\",\"kind\":\"attribute\"}],\"where\":[]}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"con_app\",\"principals\":[\"reader\"],\"slaMillis\":10000}],\"name\":\"StCon\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"Assignment\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"assignmentLiveVersion\",\"getLiveById\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"saveAssignments\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"assignId\",\"value\":{\"kind\":\"param\",\"name\":\"assignId\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Assignment\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"docId\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"LiveEntry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"docId\",\"kind\":\"attribute\"}},\"name\":\"docId\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"label\",\"kind\":\"attribute\"}},\"name\":\"label\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"assignId\"}},\"name\":\"assignId\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"assignmentLiveVersion\",\"params\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"LiveEntry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"getLiveById\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"docId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"label\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"assignId\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Assignment\"},{\"definition\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"key\":[\"id\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"27916e63fbefebf80f6425dd7a38eef9f9b2f20451d235a622f8cfee1bfea895\",\"kind\":\"pinnedDigest\"},\"installation\":\"StPub\",\"publication\":\"liveEntries\",\"publicationSchema\":\"StPub\"}},\"name\":\"LiveEntry\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"saveAssignments\",\"outcome\":[],\"params\":[{\"name\":\"assignments\",\"type\":{\"heading\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"docId\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"label\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"assignments\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Assignment\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"Assignment\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Assignment\"},{\"export\":\"LiveEntry\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"LiveEntry\"},{\"export\":\"StCon\",\"kind\":\"schema\",\"module\":\"m.schema.ts\",\"name\":\"StCon\"},{\"export\":\"assignmentLiveVersion\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"assignmentLiveVersion\"},{\"export\":\"con_app\",\"kind\":\"loginRole\",\"module\":\"m.schema.ts\",\"name\":\"con_app\"},{\"export\":\"getLiveById\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"getLiveById\"},{\"export\":\"reader\",\"kind\":\"principal\",\"module\":\"m.schema.ts\",\"name\":\"reader\"},{\"export\":\"saveAssignments\",\"kind\":\"updateProgram\",\"module\":\"m.schema.ts\",\"name\":\"saveAssignments\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

conBadLawTpl : String
conBadLawTpl = "{\"description\":{\"root\":\"StCon\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[{\"disclosure\":\"hidden\",\"name\":\"BadStoredDerivedLaw\",\"rule\":{\"kind\":\"denial\",\"violations\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Assignment\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"docId\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"LiveEntry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"assignId\",\"kind\":\"attribute\"}},\"name\":\"assignId\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"version\",\"kind\":\"attribute\"},\"op\":\"lt\",\"right\":{\"atom\":0,\"attribute\":\"label\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"}}}],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"con_app\",\"principals\":[\"reader\"],\"slaMillis\":10000}],\"name\":\"StCon\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"Assignment\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"assignmentLiveVersion\",\"getLiveById\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"saveAssignments\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"assignId\",\"value\":{\"kind\":\"param\",\"name\":\"assignId\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Assignment\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"docId\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"LiveEntry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"docId\",\"kind\":\"attribute\"}},\"name\":\"docId\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"label\",\"kind\":\"attribute\"}},\"name\":\"label\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"assignId\"}},\"name\":\"assignId\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"assignmentLiveVersion\",\"params\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"LiveEntry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"getLiveById\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"docId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"label\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"assignId\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Assignment\"},{\"definition\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"key\":[\"id\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"digest\":\"0000000000000000000000000000000000000000000000000000000000000000\",\"kind\":\"pinnedDigest\"},\"installation\":\"StPub\",\"publication\":\"liveEntries\",\"publicationSchema\":\"StPub\"}},\"name\":\"LiveEntry\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"saveAssignments\",\"outcome\":[],\"params\":[{\"name\":\"assignments\",\"type\":{\"heading\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"docId\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"label\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"assignments\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Assignment\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"Assignment\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"Assignment\"},{\"export\":\"LiveEntry\",\"kind\":\"relation\",\"module\":\"m.schema.ts\",\"name\":\"LiveEntry\"},{\"export\":\"StCon\",\"kind\":\"schema\",\"module\":\"m.schema.ts\",\"name\":\"StCon\"},{\"export\":\"assignmentLiveVersion\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"assignmentLiveVersion\"},{\"export\":\"con_app\",\"kind\":\"loginRole\",\"module\":\"m.schema.ts\",\"name\":\"con_app\"},{\"export\":\"getLiveById\",\"kind\":\"query\",\"module\":\"m.schema.ts\",\"name\":\"getLiveById\"},{\"export\":\"reader\",\"kind\":\"principal\",\"module\":\"m.schema.ts\",\"name\":\"reader\"},{\"export\":\"saveAssignments\",\"kind\":\"updateProgram\",\"module\":\"m.schema.ts\",\"name\":\"saveAssignments\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

sbPubInputText : String
sbPubInputText = "{\"description\":{\"root\":\"StPub\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Standing\",\"values\":{\"kind\":\"unordered\",\"values\":[\"live\",\"withdrawn\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"pub_app\",\"principals\":[\"editor\"],\"slaMillis\":10000}],\"name\":\"StPub\",\"policies\":[{\"principal\":\"editor\",\"relation\":\"DocChange\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"editor\",\"opens\":[],\"reads\":[\"listLiveByVersion\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"saveDocChanges\"]}],\"psqlLogins\":[],\"publications\":[{\"attributes\":[\"id\",\"version\"],\"name\":\"liveEntries\",\"recipients\":[{\"installation\":\"StCon\",\"principal\":\"reader\"}],\"relation\":\"LiveEntry\"}],\"queries\":[{\"body\":{\"count\":{\"count\":50,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"version\",\"direction\":\"asc\"},{\"attribute\":\"id\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"LiveEntry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"listLiveByVersion\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"note\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"prior\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"seq\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standing\",\"type\":{\"kind\":\"enum\",\"name\":\"Standing\",\"only\":{\"kind\":\"every\"}},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"seq\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"DocChange\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"standing\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"live\",\"type\":{\"kind\":\"enum\",\"name\":\"Standing\",\"only\":{\"kind\":\"every\"}}}}}],\"source\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"note\",\"kind\":\"attribute\"}},\"name\":\"note\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"seq\",\"kind\":\"attribute\"}},\"name\":\"seq\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"attribute\":\"prior\",\"value\":{\"atom\":0,\"attribute\":\"seq\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"note\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"seq\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"LiveEntry\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"standing\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"live\",\"type\":{\"kind\":\"enum\",\"name\":\"Standing\",\"only\":{\"kind\":\"every\"}}}}}],\"source\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"attribute\":\"prior\",\"value\":{\"atom\":0,\"attribute\":\"seq\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"key\":{\"attributes\":[\"id\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"InlineLiveEntry\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"saveDocChanges\",\"outcome\":[],\"params\":[{\"name\":\"changes\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"note\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"prior\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"seq\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"standing\",\"type\":{\"kind\":\"enum\",\"name\":\"Standing\",\"only\":{\"kind\":\"every\"}}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"changes\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"DocChange\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"DocChange\",\"kind\":\"relation\",\"module\":\"pub.schema.ts\",\"name\":\"DocChange\"},{\"export\":\"InlineLiveEntry\",\"kind\":\"relation\",\"module\":\"pub.schema.ts\",\"name\":\"InlineLiveEntry\"},{\"export\":\"LiveEntry\",\"kind\":\"relation\",\"module\":\"pub.schema.ts\",\"name\":\"LiveEntry\"},{\"export\":\"StPub\",\"kind\":\"schema\",\"module\":\"pub.schema.ts\",\"name\":\"StPub\"},{\"export\":\"Standing\",\"kind\":\"enumeration\",\"module\":\"pub.schema.ts\",\"name\":\"Standing\"},{\"export\":\"editor\",\"kind\":\"principal\",\"module\":\"pub.schema.ts\",\"name\":\"editor\"},{\"export\":\"listLiveByVersion\",\"kind\":\"query\",\"module\":\"pub.schema.ts\",\"name\":\"listLiveByVersion\"},{\"export\":\"pub_app\",\"kind\":\"loginRole\",\"module\":\"pub.schema.ts\",\"name\":\"pub_app\"},{\"export\":\"saveDocChanges\",\"kind\":\"updateProgram\",\"module\":\"pub.schema.ts\",\"name\":\"saveDocChanges\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

sbConInputText : String
sbConInputText = "{\"description\":{\"root\":\"StCon\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"con_app\",\"principals\":[\"reader\"],\"slaMillis\":10000}],\"name\":\"StCon\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"getLiveById\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"LiveEntry\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"version\",\"kind\":\"attribute\"}},\"name\":\"version\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"getLiveById\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"assignId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"docId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"label\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"assignId\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Assignment\"},{\"definition\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"version\",\"type\":{\"kind\":\"int4\"}}],\"key\":[\"id\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"kind\":\"sameBundle\"},\"installation\":\"StPub\",\"publication\":\"liveEntries\",\"publicationSchema\":\"StPub\"}},\"name\":\"LiveEntry\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"Assignment\",\"kind\":\"relation\",\"module\":\"con.schema.ts\",\"name\":\"Assignment\"},{\"export\":\"LiveEntry\",\"kind\":\"relation\",\"module\":\"con.schema.ts\",\"name\":\"LiveEntry\"},{\"export\":\"StCon\",\"kind\":\"schema\",\"module\":\"con.schema.ts\",\"name\":\"StCon\"},{\"export\":\"con_app\",\"kind\":\"loginRole\",\"module\":\"con.schema.ts\",\"name\":\"con_app\"},{\"export\":\"getLiveById\",\"kind\":\"query\",\"module\":\"con.schema.ts\",\"name\":\"getLiveById\"},{\"export\":\"reader\",\"kind\":\"principal\",\"module\":\"con.schema.ts\",\"name\":\"reader\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

envelope : String -> Bytes
envelope reqBody = bytesFromUtf8 ("{\"format\":\"grizzle.engine.request\",\"request\":" ++ reqBody ++ ",\"version\":2}")

authJson : String
authJson = "{\"contract\":false,\"drops\":[],\"fills\":[],\"renames\":[]}"

instEntry : String -> String -> String
instEntry hist inp =
  "{\"history\":" ++ hist ++ ",\"input\":" ++ inp ++ ",\"installer\":\"managedAdministrator\",\"planAdvice\":\"on\"}"

draftEntry : String -> String -> String -> String
draftEntry folder hist inp =
  "{\"folder\":\"" ++ folder ++ "\",\"history\":" ++ hist ++ ",\"input\":" ++ inp ++ ",\"installer\":\"managedAdministrator\",\"planAdvice\":\"on\",\"retirePredecessor\":{\"kind\":\"none\"},\"steps\":[]}"

planEntry : String -> String -> String
planEntry hist inp =
  "{\"history\":" ++ hist ++ ",\"input\":" ++ inp ++ ",\"installer\":\"managedAdministrator\",\"planAdvice\":\"on\",\"retirePredecessor\":{\"kind\":\"none\"},\"steps\":[]}"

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

expectPubFolder : String -> Answer -> Either String (String, Json, Json)
expectPubFolder _ (AnswerMigrations (MkNonEmpty (_, Folder files snap (Exports rec)) [])) =
  Right (joinBy "\n" (map snd (mapToList files)), snap, rec)
expectPubFolder label other = Left (showAnswerErr label other)

expectConFolder : String -> Answer -> Either String (String, Json)
expectConFolder _ (AnswerMigrations (MkNonEmpty (_, Folder files snap NoExports) [])) =
  Right (joinBy "\n" (map snd (mapToList files)), snap)
expectConFolder label other = Left (showAnswerErr label other)

expectGeneratedText : String -> Answer -> Either String String
expectGeneratedText _ (AnswerGenerated out) =
  Right (joinBy "\n" (map (\(_, MkModulePair js _) => js) (mapToList out.modules)))
expectGeneratedText label other = Left (showAnswerErr label other)

expectPlans : String -> Answer -> Either String ()
expectPlans _ (AnswerPlans _) = Right ()
expectPlans label other = Left (showAnswerErr label other)

expectSameSql : Answer -> Either String String
expectSameSql (AnswerMigrations ms) =
  Right (joinBy "\n" (concatMap (\(_, ch) => case ch of { Folder fs _ _ => map snd (mapToList fs); Unchanged => [] }) (neToList ms)))
expectSameSql other = Left (showAnswerErr "same-bundle migrateNew" other)

-- Replace the LiveEntry source view object (and its publisher grants/policy) inside a stored-LiveEntry snapshot
-- with the old antijoin source view object (and its DocChange grants/policy) from an unstored-LiveEntry snapshot,
-- simulating Qti upgrading from a pre-fix snapshot where LiveEntry was already a StoredTable but ps__* still expanded
-- the antijoin over DocChange.
swapSourceViewFromOld : String -> Json -> Json -> Either String Json
swapSourceViewFromOld svName (JObject newFields) (JObject oldFields) = do
  newObjs <- getArr "objects" newFields
  oldObjs <- getArr "objects" oldFields
  let isLiveSv = \o : Json => isInfixOf svName (printJson o) && isInfixOf "\"kind\":\"view\"" (printJson o)
      isLivePubObj = \o : Json => isInfixOf "\"StPub__publisher\"" (printJson o) && isInfixOf "\"LiveEntry\"" (printJson o)
  oldSv <- case filter isLiveSv oldObjs of
    [v] => Right v
    _ => Left ("expected unique old source view " ++ svName)
  -- Replace the LiveEntry source view in place (same ObjKey -> preserves strictly increasing key order) and drop
  -- LiveEntry's publisher grants/policy (DocChange's publisher grants/policy are already present for InlineLiveEntry).
  let swapped = concatMap (\o => if isLiveSv o then [oldSv] else if isLivePubObj o then [] else [o]) newObjs
  Right (JObject (map (\(k, v) => if k == "objects" then (k, JArray swapped) else (k, v)) newFields))
  where
    getArr : String -> List (String, Json) -> Either String (List Json)
    getArr k fs = case findFirst (\(n, _) => n == k) fs of
      Found (_, JArray xs) => Right xs
      _ => Left ("snapshot missing array field " ++ k)
swapSourceViewFromOld _ _ _ = Left "expected JObject snapshots"

suite : (0 pg : Pg19Assumed) -> Either String ()
suite pg = do
  -- 1. Independent publisher materializes LiveEntry and publishes directly from "StPub"."LiveEntry".
  pubAns <- runReq pg (migReq [] [("1_init", histFresh, pubInputText)])
  (pubSql, pubSnap, ifaceJson) <- expectPubFolder "publisher migrateNew" pubAns
  ext <- either (\(p, m) => Left ("readExternalCatalog failed at " ++ printJsonPath p ++ ": " ++ m)) Right
           (readExternalCatalog ifaceJson)
  let ifaceText = printJson ifaceJson
  livePub <- findPub "StPub.liveEntries" ext
  inlinePub <- findPub "StPub.inlineLiveEntries" ext
  let liveSv = identText livePub.sourceView.name

  assertTrue "LiveEntry created as physical StoredTable"
    (isInfixOf "CREATE TABLE \"StPub\".\"LiveEntry\"" pubSql)
  assertTrue ("liveEntries source view reads physical LiveEntry directly:\n" ++ pubSql)
    (isInfixOf ("CREATE VIEW \"__grizzle__StPub__published\"." ++ liveSv ++ " WITH (security_barrier = true) AS SELECT") pubSql
      && isInfixOf "FROM \"StPub\".\"LiveEntry\" AS g__0" pubSql)
  assertTrue "publisherPolicy installed on physical LiveEntry"
    (isInfixOf "CREATE POLICY \"publisher__published__policy\" ON \"StPub\".\"LiveEntry\"" pubSql)
  assertTrue "zero GRANT REFERENCES emitted for stored derived publication"
    (not (isInfixOf "GRANT REFERENCES" pubSql))
  assertTrue "offer role receives SELECT only on published subset (id, version), not note or seq"
    (isInfixOf ("GRANT SELECT (\"id\") ON TABLE \"__grizzle__StPub__published\"." ++ liveSv ++ " TO \"o__StPub__StCon\" WITH GRANT OPTION") pubSql
      && isInfixOf ("GRANT SELECT (\"version\") ON TABLE \"__grizzle__StPub__published\"." ++ liveSv ++ " TO \"o__StPub__StCon\" WITH GRANT OPTION") pubSql
      && not (isInfixOf ("GRANT SELECT (\"note\") ON TABLE \"__grizzle__StPub__published\"." ++ liveSv) pubSql)
      && not (isInfixOf ("GRANT SELECT (\"seq\") ON TABLE \"__grizzle__StPub__published\"." ++ liveSv) pubSql))

  assertTrue "stored LiveEntry exports ExtBase(closedBase = False) with LiveEntry__pkey"
    (case livePub.backing of
       ExtBase False rel _ [MkExternalKeyIndex cols ix] =>
         rel.name.userNameText == "LiveEntry"
           && map identNameText (neToList cols) == ["id"]
           && identText ix.name == "LiveEntry__pkey"
       _ => False)
  assertTrue "antijoin stored LiveEntry keeps closedLaw = False" (not livePub.closedLaw)
  assertTrue "non-stored InlineLiveEntry stays ExtDerived"
    (case inlinePub.backing of { ExtDerived _ _ _ => True; _ => False })

  -- 2. Independent consumer compiles with planAdvice: "on", INDEX_SCAN on LiveEntry__pkey, and 0 subplans.
  conGen <- runReq pg (genReq [ifaceText] [(histFresh, conValidText)])
  conJs <- expectGeneratedText "independent consumer generate" conGen
  assertTrue ("independent consumer uses INDEX_SCAN on StPub.LiveEntry__pkey:\\n" ++ conJs)
    (isInfixOf "INDEX_SCAN(" conJs && isInfixOf "\\\"StPub\\\".\\\"LiveEntry__pkey\\\"" conJs)
  let getLiveLines = filter (isInfixOf "export const getLiveById =") (lines conJs)
  assertTrue "getLiveById advice uses INDEX_SCAN on LiveEntry__pkey with zero subplan targets"
    (case getLiveLines of
       [line] => isInfixOf "INDEX_SCAN(" line && isInfixOf "\\\"StPub\\\".\\\"LiveEntry__pkey\\\"" line && not (isInfixOf "q__" line)
       _ => False)

  conPlan <- runReq pg (planReq [ifaceText] [(histFresh, conValidText)])
  expectPlans "independent consumer plan" conPlan

  conMig <- runReq pg (migReq [ifaceText] [("1_init", histFresh, conValidText)])
  (conSql, conSnap) <- expectConFolder "independent consumer migrateNew" conMig
  assertTrue "independent consumer never acts for StPub__publisher"
    (not (isInfixOf "GRANT \"StPub__publisher\" TO CURRENT_USER" conSql))
  conGen2 <- runReq pg (genReq [ifaceText] [(histInstalled conSnap, conValidText)])
  _ <- expectGeneratedText "independent consumer follow-up generate" conGen2

  -- 3. Same-bundle publisher + consumer compiles and migrates with INDEX_SCAN on LiveEntry__pkey and 0 subplans.
  sbGen <- runReq pg (genReq [] [(histFresh, sbConInputText), (histFresh, sbPubInputText)])
  sbJs <- expectGeneratedText "same-bundle generate" sbGen
  let sbGetLiveLines = filter (isInfixOf "export const getLiveById =") (lines sbJs)
  assertTrue "same-bundle consumer uses INDEX_SCAN on StPub.LiveEntry__pkey with zero subplans"
    (case sbGetLiveLines of
       [line] => isInfixOf "INDEX_SCAN(" line && isInfixOf "\\\"StPub\\\".\\\"LiveEntry__pkey\\\"" line && not (isInfixOf "q__" line)
       _ => False)
  sbMig <- runReq pg (migReq [] [("1_init", histFresh, sbConInputText), ("1_init", histFresh, sbPubInputText)])
  sbSql <- expectSameSql sbMig
  assertTrue "same-bundle emits zero o__ offer roles" (not (isInfixOf "\"o__" sbSql))

  -- 4. Negative controls:
  --    (a) non-stored inline antijoin publication still refuses with GZ0090 DerivedImportWithSubplans.
  negInline <- runReq pg (genReq [ifaceText] [(histFresh, conInlineText)])
  assertTrue ("inline antijoin publication must refuse GZ0090, got: " ++ showAnswerErr "negInline" negInline)
    (refusedWith "GZ0090" negInline)

  --    (b) native FK onto stored derived publication stays refused GZ1108.
  negFk <- runReq pg (genReq [ifaceText] [(histFresh, conBadFkText)])
  assertTrue ("native FK onto stored derived LiveEntry must refuse GZ1108, got: " ++ showAnswerErr "negFk" negFk)
    (refusedWith "GZ1108" negFk)

  --    (c) consumer denial constraint onto non-monotone antijoin stored derived LiveEntry stays refused GZ1108.
  let conBadLawText = replaceAll "0000000000000000000000000000000000000000000000000000000000000000" (digestHex livePub.definition) conBadLawTpl
  negLaw <- runReq pg (genReq [ifaceText] [(histFresh, conBadLawText)])
  assertTrue ("denial law onto antijoin stored derived LiveEntry must refuse GZ1108, got: " ++ showAnswerErr "negLaw" negLaw)
    (refusedWith "GZ1108" negLaw)

  -- 5. Upgrade migration (Computed -> Stored): adding listLiveByVersion materializes LiveEntry and upgrades ps__*
  --    in place via CREATE OR REPLACE VIEW with zero GZ0090 / GZ0934 / SnapshotsDoNotDiff.
  noOrdAns <- runReq pg (migReq [] [("1_init", histFresh, pubNoOrderInputText)])
  (noOrdSql, noOrdSnap, _) <- expectPubFolder "unstored publisher migrateNew" noOrdAns
  assertTrue "unstored publisher has no LiveEntry table" (not (isInfixOf "CREATE TABLE \"StPub\".\"LiveEntry\"" noOrdSql))
  upgComputedAns <- runReq pg (migReq [] [("2_store", histInstalled noOrdSnap, pubInputText)])
  (upgComputedSql, _, _) <- expectPubFolder "Computed -> Stored upgrade migrateNew" upgComputedAns
  assertTrue ("Computed -> Stored upgrade replaces ps__* in place from LiveEntry:\n" ++ upgComputedSql)
    (isInfixOf ("CREATE OR REPLACE VIEW \"__grizzle__StPub__published\"." ++ liveSv) upgComputedSql
      && isInfixOf "FROM \"StPub\".\"LiveEntry\" AS g__0" upgComputedSql)

  -- 6. Upgrade migration (already-Stored LiveEntry upgrading old-compiler antijoin ps__* -> LiveEntry, exact Qti shape):
  qtiLikeOldSnap <- swapSourceViewFromOld liveSv pubSnap noOrdSnap
  upgQtiAns <- runReq pg (migReq [] [("2_qti_live_view", histInstalled qtiLikeOldSnap, pubInputText)])
  (upgQtiSql, _, _) <- expectPubFolder "already-Stored Qti-shape ps__* upgrade migrateNew" upgQtiAns
  assertTrue ("Qti-shape upgrade replaces ps__* in place from LiveEntry without GZ0090/GZ0934:\n" ++ upgQtiSql)
    (isInfixOf ("CREATE OR REPLACE VIEW \"__grizzle__StPub__published\"." ++ liveSv) upgQtiSql
      && isInfixOf "FROM \"StPub\".\"LiveEntry\" AS g__0" upgQtiSql
      && isInfixOf "CREATE POLICY \"publisher__published__policy\" ON \"StPub\".\"LiveEntry\"" upgQtiSql)

export
main : IO ()
main = do
  pg <- assumePg19
  case suite pg of
    Right () => putStrLn "StoredDerivedPublishTest: PASS"
    Left err => do
      putStrLn ("FAIL: " ++ err)
      exitFailure
