||| End-to-end compiler tests for TySet (`Enum.set`): DDL column and refinement CHECKs (`set_canonical`),
||| `HelperSetCanonical` and `HelperSetSend` installation and privileges, `g.load` binary COPY (top-level, refined, and
||| sum arm), `g.constant` set literals, write read-backs, `Emit.Js`/`Emit.Http` codecs, and `Ddl.Published` cross-codebook
||| recoding (including non-monotonic order reversal, sum arms, and refinements over sets).
module EnumSetTest

import Data.List
import Data.List1
import Data.String
import System
import Grizzle.PgAxiom
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Name
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Sql.Advice
import Grizzle.Sql.Print
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print
import Grizzle.Ddl.Published
import Grizzle.Check.Installation
import Grizzle.Check.Published
import Grizzle.Lower.Locks
import Grizzle.Lower.Program
import Grizzle.Emit.TsAst
import Grizzle.Emit.Contract
import Grizzle.Emit.Js
import Grizzle.Emit.Http

%default total

okIf : Bool -> String -> Either String ()
okIf True _ = Right ()
okIf False msg = Left msg

failOf : Outcome a -> String
failOf (Done _) = "Done"
failOf (Refused rs) =
  "Refused(" ++ joinBy "; " (map (\r => codeText (refusalCodeNumber r.kind) ++ " " ++ renderDoc (refusalMessage r)) (neToList rs)) ++ ")"
failOf (Internal m) = "ICE(" ++ renderDoc (iceDoc m) ++ ")"

-- Installed codebook with retired slot 0 on Role (admin=1, editor=2, viewer=3) so codes are shifted.
shiftedRoleCodebook : Codebook
shiftedRoleCodebook =
  MkCodebook
    [ MkEnumCodes (MkQualName (MkSchemaName "Shop") (userNameLit "Role")) Ordered [Retired, Live "admin", Live "editor", Live "viewer"]
    , MkEnumCodes (MkQualName (MkSchemaName "Shop") (userNameLit "NoteTag")) Ordered [Live "empty", Live "tagged"] ]

-- Full installation exercising TySet in base column, checked refinement over TySet, sum arm, computed framedSha256,
-- g.constant with set + refined set literals, g.call write with read-back, g.load binary COPY, and read queries.
fullSetDesc : String
fullSetDesc =
  "{\"description\":{\"root\":\"Shop\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"NoteTag\",\"values\":{\"kind\":\"ordered\",\"values\":[\"empty\",\"tagged\"]}},{\"name\":\"Role\",\"values\":{\"kind\":\"ordered\",\"values\":[\"admin\",\"editor\",\"viewer\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":8,\"name\":\"app\",\"principals\":[\"writer\"],\"slaMillis\":1000}],\"name\":\"Shop\",\"policies\":[{\"principal\":\"writer\",\"relation\":\"BatchItem\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"writer\",\"relation\":\"Item\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"writer\",\"opens\":[],\"reads\":[\"defaults\",\"itemsByRole\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[\"addItem\",\"loadItems\"]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"DefaultRoles\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"req\",\"kind\":\"attribute\"}},\"name\":\"req\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"roles\",\"kind\":\"attribute\"}},\"name\":\"roles\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"defaults\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"args\":[{\"atom\":0,\"attribute\":\"roles\",\"kind\":\"attribute\"},{\"kind\":\"param\",\"name\":\"extra\"}],\"fn\":\"union\",\"kind\":\"compute\"}},\"name\":\"merged\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"digest\",\"kind\":\"attribute\"}},\"name\":\"digest\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"note\",\"kind\":\"attribute\"}},\"name\":\"note\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"req\",\"kind\":\"attribute\"}},\"name\":\"req\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"roles\",\"kind\":\"attribute\"}},\"name\":\"roles\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"roles\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"kind\":\"typed\",\"text\":\"[\\\"admin\\\"]\",\"type\":{\"enumeration\":\"Role\",\"kind\":\"set\"}}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"itemsByRole\",\"params\":[{\"name\":\"extra\",\"type\":{\"kind\":\"scalar\",\"type\":{\"enumeration\":\"Role\",\"kind\":\"set\"}}},{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[{\"base\":{\"enumeration\":\"Role\",\"kind\":\"set\"},\"check\":{\"kind\":\"check\",\"predicate\":{\"kind\":\"compare\",\"left\":{\"args\":[{\"kind\":\"value\"}],\"fn\":\"cardinality\",\"kind\":\"compute\"},\"op\":\"gt\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}},\"name\":\"NonEmptyRoles\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"digest\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"expr\":{\"args\":[{\"attribute\":\"roles\",\"kind\":\"field\"}],\"fn\":\"framedSha256\",\"kind\":\"compute\"},\"kind\":\"computed\"}},{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"note\",\"type\":{\"kind\":\"sum\",\"name\":\"Note\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"req\",\"type\":{\"kind\":\"refinement\",\"name\":\"NonEmptyRoles\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"roles\",\"type\":{\"enumeration\":\"Role\",\"kind\":\"set\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"note\",\"type\":{\"kind\":\"sum\",\"name\":\"Note\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"req\",\"type\":{\"kind\":\"refinement\",\"name\":\"NonEmptyRoles\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"roles\",\"type\":{\"enumeration\":\"Role\",\"kind\":\"set\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"BatchItem\"},{\"definition\":{\"body\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"req\",\"type\":{\"kind\":\"refinement\",\"name\":\"NonEmptyRoles\"}},{\"name\":\"roles\",\"type\":{\"enumeration\":\"Role\",\"kind\":\"set\"}}],\"kind\":\"values\",\"tuples\":[[{\"integer\":\"1\",\"kind\":\"integer\"},{\"kind\":\"typed\",\"text\":\"[\\\"admin\\\",\\\"viewer\\\"]\",\"type\":{\"kind\":\"refinement\",\"name\":\"NonEmptyRoles\"}},{\"kind\":\"typed\",\"text\":\"[]\",\"type\":{\"enumeration\":\"Role\",\"kind\":\"set\"}}],[{\"integer\":\"2\",\"kind\":\"integer\"},{\"kind\":\"typed\",\"text\":\"[\\\"editor\\\"]\",\"type\":{\"kind\":\"refinement\",\"name\":\"NonEmptyRoles\"}},{\"kind\":\"typed\",\"text\":\"[\\\"admin\\\",\\\"editor\\\"]\",\"type\":{\"enumeration\":\"Role\",\"kind\":\"set\"}}]]},\"gates\":[],\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"req\",\"type\":{\"kind\":\"refinement\",\"name\":\"NonEmptyRoles\"}},{\"name\":\"roles\",\"type\":{\"enumeration\":\"Role\",\"kind\":\"set\"}}],\"key\":{\"attributes\":[\"id\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"DefaultRoles\"}],\"snapshots\":[],\"sums\":[{\"arms\":[{\"attributes\":[],\"check\":{\"kind\":\"none\"},\"tag\":\"empty\"},{\"attributes\":[{\"name\":\"req\",\"type\":{\"kind\":\"refinement\",\"name\":\"NonEmptyRoles\"}},{\"name\":\"roles\",\"type\":{\"enumeration\":\"Role\",\"kind\":\"set\"}}],\"check\":{\"kind\":\"none\"},\"tag\":\"tagged\"}],\"name\":\"Note\",\"tags\":\"NoteTag\"}],\"updatePrograms\":[{\"expected\":[],\"gates\":[],\"mode\":\"call\",\"name\":\"addItem\",\"outcome\":[],\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int4\"}}},{\"name\":\"note\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"sum\",\"name\":\"Note\"}}},{\"name\":\"req\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"refinement\",\"name\":\"NonEmptyRoles\"}}},{\"name\":\"roles\",\"type\":{\"kind\":\"scalar\",\"type\":{\"enumeration\":\"Role\",\"kind\":\"set\"}}}],\"reads\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"roles\",\"kind\":\"attribute\"}},\"name\":\"roles\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"name\":\"added\"}],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"body\":{\"arms\":[{\"atoms\":[],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"note\"}},\"name\":\"note\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"req\"}},\"name\":\"req\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"roles\"}},\"name\":\"roles\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"expr\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"Item\"}}],\"lets\":[]}]},{\"expected\":[],\"gates\":[],\"mode\":\"load\",\"name\":\"loadItems\",\"outcome\":[],\"params\":[{\"name\":\"items\",\"type\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"note\",\"type\":{\"kind\":\"sum\",\"name\":\"Note\"}},{\"name\":\"req\",\"type\":{\"kind\":\"refinement\",\"name\":\"NonEmptyRoles\"}},{\"name\":\"roles\",\"type\":{\"enumeration\":\"Role\",\"kind\":\"set\"}}],\"kind\":\"relation\"}}],\"reads\":[],\"strata\":[{\"changes\":[{\"branches\":[{\"guards\":[],\"tuples\":{\"kind\":\"param\",\"name\":\"items\"}}],\"op\":\"insert\",\"target\":{\"kind\":\"relation\",\"name\":\"BatchItem\"}}],\"lets\":[]}]}],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"BatchItem\",\"kind\":\"relation\",\"module\":\"shop.schema.ts\",\"name\":\"BatchItem\"},{\"export\":\"DefaultRoles\",\"kind\":\"relation\",\"module\":\"shop.schema.ts\",\"name\":\"DefaultRoles\"},{\"export\":\"Item\",\"kind\":\"relation\",\"module\":\"shop.schema.ts\",\"name\":\"Item\"},{\"export\":\"NonEmptyRoles\",\"kind\":\"refinement\",\"module\":\"shop.schema.ts\",\"name\":\"NonEmptyRoles\"},{\"export\":\"Note\",\"kind\":\"sum\",\"module\":\"shop.schema.ts\",\"name\":\"Note\"},{\"export\":\"NoteTag\",\"kind\":\"enumeration\",\"module\":\"shop.schema.ts\",\"name\":\"NoteTag\"},{\"export\":\"Role\",\"kind\":\"enumeration\",\"module\":\"shop.schema.ts\",\"name\":\"Role\"},{\"export\":\"Shop\",\"kind\":\"schema\",\"module\":\"shop.schema.ts\",\"name\":\"Shop\"},{\"export\":\"addItem\",\"kind\":\"updateProgram\",\"module\":\"shop.schema.ts\",\"name\":\"addItem\"},{\"export\":\"app\",\"kind\":\"loginRole\",\"module\":\"shop.schema.ts\",\"name\":\"app\"},{\"export\":\"defaults\",\"kind\":\"query\",\"module\":\"shop.schema.ts\",\"name\":\"defaults\"},{\"export\":\"itemsByRole\",\"kind\":\"query\",\"module\":\"shop.schema.ts\",\"name\":\"itemsByRole\"},{\"export\":\"loadItems\",\"kind\":\"updateProgram\",\"module\":\"shop.schema.ts\",\"name\":\"loadItems\"},{\"export\":\"writer\",\"kind\":\"principal\",\"module\":\"shop.schema.ts\",\"name\":\"writer\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

checkFullLowering : (0 pg : Pg19Assumed) -> Either String ()
checkFullLowering pg = case decodeInputBytes (bytesFromUtf8 fullSetDesc) of
  NotDecoded u => Left ("decode error: " ++ u.message)
  Decoded inp => case checkInstallation pg (Installed shiftedRoleCodebook) authorsOnly inp of
    Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
      Done lp =>
        let ddl = unlines (installationDdl (loweredObjects lp)) in
        case moduleValues (servedBy (loweredLogins lp) (\_ => [])) (loweredPrograms lp) (loweredLogins lp) of
          Done decls =>
            let js = printTs Js (MkTsModule decls) in
            do okIf (isInfixOf "CREATE FUNCTION \"__grizzle__Shop\".set_canonical(" ddl)
                 ("missing HelperSetCanonical in DDL")
               okIf (isInfixOf "CREATE FUNCTION \"__grizzle__Shop\".set_send(" ddl)
                 ("missing HelperSetSend in DDL")
               okIf (isInfixOf "pg_catalog.string_agg(pg_catalog.int2send(" ddl)
                 ("missing string_agg(int2send) in HelperSetSend")
               okIf (isInfixOf "CREATE DOMAIN \"Shop\".\"NonEmptyRoles\" AS \"Shop\".\"Role\"[] NOT NULL" ddl)
                 ("missing NonEmptyRoles domain over Role[]")
               okIf (isInfixOf "CONSTRAINT \"roles__canonical__check\" CHECK (\"__grizzle__Shop\".set_canonical(\"roles\"::int2[]))" ddl)
                 ("missing table canonical CHECK on roles column")
               okIf (isInfixOf "GRANT EXECUTE ON FUNCTION \"__grizzle__Shop\".set_canonical(int2[]) TO \"w__Shop__writer\"" ddl)
                 ("missing writer EXECUTE grant on set_canonical")
               okIf (isInfixOf "GRANT USAGE ON SCHEMA \"__grizzle__Shop\" TO \"w__Shop__writer\"" ddl)
                 ("missing writer USAGE grant on internals schema")
               okIf (isInfixOf "OUT o__2 text[]" ddl)
                 ("expected write read-back OUT array for TySet as text[]")
               okIf (isInfixOf "1::\\\"Shop\\\".\\\"Role\\\", 3::\\\"Shop\\\".\\\"Role\\\"" js
                     || isInfixOf "1::\"Shop\".\"Role\", 3::\"Shop\".\"Role\"" js)
                 ("expected shifted codebook codes 1, 3 in NonEmptyRoles constant literal in JS")
               okIf (isInfixOf "R.kit.handleSetOf" js)
                 ("missing R.kit.handleSetOf in emitted JS")
               okIf (isInfixOf "c.handleSet(" js)
                 ("missing c.handleSet in emitted JS")
               okIf (isInfixOf "c.handleSetText(" js)
                 ("missing c.handleSetText for staged sum-arm set in emitted JS")
               okIf (isInfixOf "FORMAT binary" js)
                 ("missing binary COPY in emitted JS")
          other => Left ("moduleValues failed: " ++ failOf other)
      other => Left ("lower failed: " ++ failOf other)
    other => Left ("checkInstallation failed: " ++ failOf other)

-- Publisher and consumer with non-monotonic diverging codebooks for Tag:
-- Publisher: retired 0, b=1, z=2, c=3; Consumer: fresh b=0, c=1, z=2.
-- Tests top-level TySet, refined TySet, and sum-arm TySet across Ddl.Published.
pubSetDesc : String
pubSetDesc =
  "{\"description\":{\"root\":\"Pub\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Tag\",\"values\":{\"kind\":\"unordered\",\"values\":[\"b\",\"c\",\"z\"]}},{\"name\":\"WrapTag\",\"values\":{\"kind\":\"ordered\",\"values\":[\"none\",\"some\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Pub\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[{\"attributes\":[\"id\",\"reqTags\",\"tags\",\"wrap\"],\"name\":\"items\",\"recipients\":[{\"installation\":\"Con\",\"principal\":\"visitor\"}],\"relation\":\"Item\"}],\"queries\":[],\"refinements\":[{\"base\":{\"enumeration\":\"Tag\",\"kind\":\"set\"},\"check\":{\"kind\":\"none\"},\"name\":\"ReqTags\"}],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"reqTags\",\"type\":{\"kind\":\"refinement\",\"name\":\"ReqTags\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"tags\",\"type\":{\"enumeration\":\"Tag\",\"kind\":\"set\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"wrap\",\"type\":{\"kind\":\"sum\",\"name\":\"Wrap\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"}],\"snapshots\":[],\"sums\":[{\"arms\":[{\"attributes\":[],\"check\":{\"kind\":\"none\"},\"tag\":\"none\"},{\"attributes\":[{\"name\":\"tags\",\"type\":{\"enumeration\":\"Tag\",\"kind\":\"set\"}}],\"check\":{\"kind\":\"none\"},\"tag\":\"some\"}],\"name\":\"Wrap\",\"tags\":\"WrapTag\"}],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"Item\",\"kind\":\"relation\",\"module\":\"pub.schema.ts\",\"name\":\"Item\"},{\"export\":\"Pub\",\"kind\":\"schema\",\"module\":\"pub.schema.ts\",\"name\":\"Pub\"},{\"export\":\"ReqTags\",\"kind\":\"refinement\",\"module\":\"pub.schema.ts\",\"name\":\"ReqTags\"},{\"export\":\"Tag\",\"kind\":\"enumeration\",\"module\":\"pub.schema.ts\",\"name\":\"Tag\"},{\"export\":\"Wrap\",\"kind\":\"sum\",\"module\":\"pub.schema.ts\",\"name\":\"Wrap\"},{\"export\":\"WrapTag\",\"kind\":\"enumeration\",\"module\":\"pub.schema.ts\",\"name\":\"WrapTag\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

conSetDesc : String
conSetDesc =
  "{\"description\":{\"root\":\"Con\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[{\"name\":\"Tag\",\"values\":{\"kind\":\"unordered\",\"values\":[\"b\",\"c\",\"z\"]}},{\"name\":\"WrapTag\",\"values\":{\"kind\":\"ordered\",\"values\":[\"none\",\"some\"]}}],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Con\",\"policies\":[],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"visitor\",\"opens\":[],\"reads\":[],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[{\"base\":{\"enumeration\":\"Tag\",\"kind\":\"set\"},\"check\":{\"kind\":\"none\"},\"name\":\"ReqTags\"}],\"relations\":[{\"definition\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}},{\"name\":\"reqTags\",\"type\":{\"kind\":\"refinement\",\"name\":\"ReqTags\"}},{\"name\":\"tags\",\"type\":{\"enumeration\":\"Tag\",\"kind\":\"set\"}},{\"name\":\"wrap\",\"type\":{\"kind\":\"sum\",\"name\":\"Wrap\"}}],\"key\":[\"id\"],\"kind\":\"imported\",\"source\":{\"definition\":{\"kind\":\"sameBundle\"},\"installation\":\"Pub\",\"publication\":\"items\",\"publicationSchema\":\"Pub\"}},\"name\":\"ImportedItem\"}],\"snapshots\":[],\"sums\":[{\"arms\":[{\"attributes\":[],\"check\":{\"kind\":\"none\"},\"tag\":\"none\"},{\"attributes\":[{\"name\":\"tags\",\"type\":{\"enumeration\":\"Tag\",\"kind\":\"set\"}}],\"check\":{\"kind\":\"none\"},\"tag\":\"some\"}],\"name\":\"Wrap\",\"tags\":\"WrapTag\"}],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[{\"export\":\"Con\",\"kind\":\"schema\",\"module\":\"con.schema.ts\",\"name\":\"Con\"},{\"export\":\"ImportedItem\",\"kind\":\"relation\",\"module\":\"con.schema.ts\",\"name\":\"ImportedItem\"},{\"export\":\"ReqTags\",\"kind\":\"refinement\",\"module\":\"con.schema.ts\",\"name\":\"ReqTags\"},{\"export\":\"Tag\",\"kind\":\"enumeration\",\"module\":\"con.schema.ts\",\"name\":\"Tag\"},{\"export\":\"Wrap\",\"kind\":\"sum\",\"module\":\"con.schema.ts\",\"name\":\"Wrap\"},{\"export\":\"WrapTag\",\"kind\":\"enumeration\",\"module\":\"con.schema.ts\",\"name\":\"WrapTag\"},{\"export\":\"visitor\",\"kind\":\"principal\",\"module\":\"con.schema.ts\",\"name\":\"visitor\"}]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

pubShiftedTagCodebook : Codebook
pubShiftedTagCodebook =
  MkCodebook
    [ MkEnumCodes (MkQualName (MkSchemaName "Pub") (userNameLit "Tag")) Unordered [Retired, Live "b", Live "z", Live "c"]
    , MkEnumCodes (MkQualName (MkSchemaName "Pub") (userNameLit "WrapTag")) Ordered [Live "none", Live "some"] ]

Ev : Evidence
Ev = MkEvidence (\_, _, _ => Void) (\_, _ => Void)

checkPublishedRecoding : (0 pg : Pg19Assumed) -> Either String ()
checkPublishedRecoding pg = case (decodeInputBytes (bytesFromUtf8 pubSetDesc), decodeInputBytes (bytesFromUtf8 conSetDesc)) of
  (Decoded pInp, Decoded cInp) =>
    case (checkInstallation pg (Installed pubShiftedTagCodebook) authorsOnly pInp,
          checkInstallation pg Fresh authorsOnly cInp) of
      (Done pi, Done ci) => case checkBundle (MkNonEmpty pi [ci]) of
        Bundled b => case findFirst (\(r, _) => identNameText r == "Con") (bundleMembers b) of
          Found (conRoot, conInst) =>
            case publishedObjects {ev = Ev} conRoot conInst (bundleMembers b) [] (bundleContracts b) (bundleReferences b) of
              Done objs =>
                let sql = joinBy "\n" (concatMap (\o => map render (neToList (ddlSql o))) objs) in
                do okIf (isInfixOf "WHEN 1::int2 THEN 0::int2 WHEN 2::int2 THEN 2::int2 ELSE 1::int2 END" sql)
                     ("expected non-monotonic Tag recoding CASE (1->0, 2->2, 3->1), got:\n" ++ sql)
                   okIf (isInfixOf "ORDER BY CASE" sql)
                     ("expected consumer-order re-sort ORDER BY CASE in published view, got:\n" ++ sql)
                   okIf (isInfixOf "::\"Con\".\"Tag\"[]" sql)
                     ("expected cast to consumer Tag[] domain, got:\n" ++ sql)
                   okIf (isInfixOf "::\"Con\".\"ReqTags\"" sql)
                     ("expected cast to consumer ReqTags refinement domain, got:\n" ++ sql)
                   okIf (isInfixOf "GRANT USAGE ON SCHEMA \"Con\" TO \"Con__importer\"" sql)
                     ("expected importer USAGE on Con schema, got:\n" ++ sql)
              other => Left ("publishedObjects failed: " ++ failOf other)
          Missing => Left "missing Con member in bundle"
        BundleRefused rs => Left ("bundle refused: " ++ joinBy "; " (map (\r => refusalCode r.refusal) (neToList rs)))
        BundleIce ice => Left ("bundle ICE: " ++ renderDoc (iceDoc ice))
      (otherP, otherC) => Left ("checkInstallation failed: pub=" ++ failOf otherP ++ ", con=" ++ failOf otherC)
  _ => Left "decode failed"

checkJsonSchema : Either String ()
checkJsonSchema =
  let nonEmptyJs = printJson (jsonSchema (EnumSet "\"Shop\".\"Role\"[]" [(1, propKey "admin"), (2, propKey "editor")]))
      emptyJs = printJson (jsonSchema (EnumSet "\"Shop\".\"Empty\"[]" [])) in
  do okIf (isInfixOf "\"uniqueItems\":true" nonEmptyJs && isInfixOf "\"enum\":[\"admin\",\"editor\"]" nonEmptyJs)
       ("unexpected EnumSet jsonSchema: " ++ nonEmptyJs)
     okIf (isInfixOf "\"uniqueItems\":true" emptyJs && isInfixOf "\"maxItems\":0" emptyJs)
       ("unexpected empty EnumSet jsonSchema: " ++ emptyJs)

covering
main : IO ()
main = do
  pg <- assumePg19
  let checks : List (String, Either String ())
      checks =
        [ ("full TySet lowering (DDL, helpers, refinement, constant, call read-back, load COPY, JS)", checkFullLowering pg)
        , ("published non-monotonic codebook recoding (bare set, refined set, sum arm)", checkPublishedRecoding pg)
        , ("HTTP JSON Schema uniqueItems for EnumSet", checkJsonSchema) ]
      failed = mapMaybe (\(n, r) => case r of { Left e => Just (n ++ ": " ++ e); Right () => Nothing }) checks
  case failed of
    [] => putStrLn ("grizzle-lower-enumset: every check holds (" ++ show (length checks) ++ ")")
    es => do traverse_ (\e => putStrLn ("FAIL " ++ e)) es; exitFailure
