||| Lower.Write on the e2e fixture (test/fixtures/e2e-v1, its compile input in compiler/core/test/desc-corpus): the
||| schema through the checkers, the logical IR with its CRUD programs, the index plan, the access proofs and a lock
||| plan, then every write program lowered. Checks: each write lowers (insertTag: rows parameter `rows`; tagItems:
||| rows parameter `tags`), one function per served principal, its parameters one array per attribute, its body one
||| INSERT per change. The SQL it prints (the functions and the calls) is what the PostgreSQL 19 run installs and calls.
|||
||| The lock plan here is planned over a hand-built catalogue (one insert statement per write, its foreign key's parent
||| probe): Analysis.SummaryGraph's catalogueOf is not on next yet; this is a stand-in for the catalogue only.
||| Second fixture, compiler/lower/test/order.desc (schema Shop: Item, Tag with Tag.item included in Item.id, and
||| `addTagged` inserting Tag, then Item, in its text): Logical.Build's strata run Item's insert first, so one call
||| inserting a new item and its tag satisfies the non-deferrable foreign key (the regression C-DEN-3 asked for; run on
||| PostgreSQL 19 by inserting a new item with its tag in one call).
module WriteTest

import Data.List
import Data.List1
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Encoding.Sha256
import Grizzle.Json
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Name
import Grizzle.Scalar.Sql
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Program
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Sql
import Grizzle.Logical.Build
import Grizzle.Logical.Crud
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Analysis.Index
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Access.Endpoint
import Grizzle.Ddl.Object
import Grizzle.Ddl.Role
import Grizzle.Ddl.Objects
import Grizzle.Ddl.TupleCheck
import Grizzle.Ddl.Print
import Grizzle.Lower.Input
import Grizzle.Lower.Change
import Grizzle.Lower.Write
import Grizzle.Logical.Expr
import Grizzle.Sql.Advice
import Grizzle.Base.Collections

%default total

record Front where
  constructor MkFront
  schema : CheckedSchema
  logical : LogicalSet
  storage : StoragePlan
  proofs : AccessProofs
  render : CatalogRender

rootOf : Front -> Outcome RootName
rootOf f = case userName (checkedDesc f.schema).root.text of
  IsUserName u => Done u
  NotUserName why _ => Internal (MkIce why)

namedType : QualName -> QualIdent
namedType (MkQualName (MkSchemaName l) n) = case (userName l, userName n) of
  (IsUserName lu, IsUserName nu) => spellIn (UserSchema lu) (UserRelation nu)
  _ => spellIn (Fixed InstallationTable) (Fixed InstallationTable)

front : CompileInput -> Outcome Front
front i =
  andThen (checkSchema i.description) $ \cs =>
  andThen (both (checkPolicies cs) (admitPrograms cs)) $ \(cp, ap) =>
  andThen (checkBindings cp ap) $ \cb =>
  andThen (buildLogical cs cp ap cb) $ \ls0 =>
  andThen (synthesizeCrud cs cp) $ \crud =>
  let ls = withCrud ls0 crud in
  andThen (entailConstraints cs ls) $ \plans =>
  andThen (decideStorage cs plans ls) $ \st =>
  andThen (proveAccess cs cp plans st ls) $ \pr =>
  andThen (case userName (checkedDesc cs).root.text of { IsUserName u => Done u; NotUserName why _ => Internal (MkIce why) }) $ \root =>
  andThen (catalogOf (checkedDesc cs)) $ \cat =>
  andThen (case sumFree cat of
             SumFree p => Done (NoSums p)
             HoldsSums => Internal (MkIce "the fixture holds no sum")) $ \sums =>
  mapOutcome (MkFront cs ls st pr) (baseRender cat (MkSqlNames root namedType) sums)

-- The stand-in catalogue: each write program one insert statement per change, on that change's target (the coarse
-- plan's whole-relation locks are what the test exercises).
catalogueFor : List WriteIR -> Catalogue
catalogueFor ws = MkCatalogue (map facts ws) []
  where
    stmt : Change -> Statement
    stmt c = MkStatement (MkNonEmpty (MkAccess (MkRelRef (relRefName c.target)) (Ins OneRow KeySlotOnly) [] ProgramAccess) [])
    facts : WriteIR -> ProgramFacts
    facts w = MkProgramFacts w.path (WriteBody [] (case map stmt (writeChanges w) of
      [] => MkNonEmpty (MkStatement (MkNonEmpty (MkAccess (MkRelRef w.path.declName) (Ins OneRow KeySlotOnly) [] ProgramAccess) [])) []
      (x :: xs) => MkNonEmpty x xs))

-- Each principal a write's access proofs admit, with its two database roles (C-DDL's builder is not on next).
rolesFor : RootName -> AccessProofs -> List WriteIR -> List GrizzleRole
rolesFor root proofs ws = nubBy (\a, b => a.path == b.path) (concatMap one ws)
  where
    one : WriteIR -> List GrizzleRole
    one w = case provedFor proofs w.path of
      ProvedFor pps => concatMap (\pp => case userName pp.principal.declName.name of
        IsUserName u => [MkGrizzleRole pp.principal (spell (ReadRole root u)) (spell (WriterRole root u))]
        NotUserName _ _ => []) pps
      NoSuchProgram => []

indexIdentOf : CheckedSchema -> Index -> QualIdent
indexIdentOf cs ix = case indexName cs ix of
  Done q => q
  _ => spellIn (Fixed InstallationTable) (Fixed InstallationTable)

-- The schema's own objects (Ddl.Objects), printed for the PostgreSQL run.
schemaDdl : Front -> IndexPlan -> Outcome (List String)
schemaDdl f ip = andThen (tupleChecks f.render (relationsIR f.logical)) (\tc => mapOutcome render (schemaObjects f.schema tc ip f.storage))
  where
    render : SchemaObjects -> List String
    render o = concatMap (neToList . printDdl {lockEv = \_, _ => ()})
      (map DbSchema o.schemas ++ map DbDomain o.domains ++ map DbTable o.tables ++ map DbForeignKey o.foreignKeys
        ++ map DbIndex o.indexes)

-- Keyed updates, puts and deletes. The checker on next refuses every change but an insert, so these programs are built
-- here, from Logical.Build's own assignment, and lowered by Lower.Change.lowerChange; their target-key seeks are the
-- demands Analysis.Index.demandsOf states for a keyed change's target (built here because the program is). Each is
-- printed as a function `"__grizzle_Web".<name>(p_0, ..)` for the PostgreSQL run:
-- - update_item_title(): Item's title from Item itself (its key proves each id once);
-- - put_items(ids, titles): Item from a relation parameter, ON CONFLICT (id) DO UPDATE;
-- - delete_tags(items, tags): Tag by its whole key; delete_items(ids): Item by id (Tag's foreign key restricts).
-- Refused: an update from a relation parameter (it proves no key); a delete whose input is not exactly the key.
web : String -> QualName
web = MkQualName (MkSchemaName "Web")

itemId : ScalarTy
itemId = TyRefinement (web "ItemId")

itemAttrs, tagAttrs : List Attribute
itemAttrs = [MkAttribute "id" itemId, MkAttribute "title" TyText]
tagAttrs = [MkAttribute "item" itemId, MkAttribute "tag" TyText]

-- A relation of the fixture: its name, attributes and primary key positions.
record Target where
  constructor MkTarget
  rel : QualName
  attrs : List Attribute
  pk : NonEmpty Nat

item, tag : Target
item = MkTarget (web "Item") itemAttrs (MkNonEmpty 0 [])
tag = MkTarget (web "Tag") tagAttrs (MkNonEmpty 0 [1])

keysOf : Target -> NonEmpty (NonEmpty Nat)
keysOf t = MkNonEmpty t.pk []

-- A source of a change's input: the relation parameter `rows`, or a relation's own rows.
data Source = FromRows | FromTable Target

-- A change of `op` on `t`, fed by `src` read at `inputAttrs`.
changeOf : Logical.Write.ChangeOp -> Target -> Source -> List Attribute -> Outcome Change
changeOf op t src inputAttrs =
  andThen (headingNamed t.rel t.attrs) $ \ht =>
  andThen (headingNamed (case src of { FromRows => web "Rows"; FromTable s => s.rel }) inputAttrs) $ \hin =>
  let atom : Atom [] [] hin
      atom = case src of
        FromRows => AtomRows "rows" hin
        FromTable s => AtomRel (MkRelRef s.rel hin (keysOf s))
      input = mkJoin hin (AtomsSnoc AtomsNil atom) [] (identityProj {ctx = []} hin) BagHead in
  mapOutcome (\asg => MkChange op ht (MkRelRef t.rel ht (keysOf t)) hin input [] asg)
    (assignmentOf op (mapFromList (map (\a => (attributeName a, Caller)) t.attrs)) hin (attributes ht))

-- What lowering answered a change.
data Answered = RefusedWith String | NotRefused

handPath : DeclPath
handPath = MkDeclPath DeclUpdateProgram (web "handBuilt")

-- The demands of a hand-built change: its target's key seek and its input's reads.
handDemands : Dependencies -> Target -> Change -> Outcome (List SeekDemand)
handDemands deps t ch =
  mapOutcome (MkSeekDemand t.rel (map (\n => fromInteger (natToInteger n)) (neToList t.pk)) [] TargetRow handPath [] ::)
    (demandsOfRel deps handPath [] ch.input)

-- One hand-built change lowered under its own demands: a function `name` printed, or the lowering's fault.
lowerHand : Front -> Dependencies -> String -> Target -> Change -> Outcome (Either WriteFault String)
lowerHand f deps name t ch =
  andThen (handDemands deps t ch) $ \ds =>
  andThen (planIndexes deps ds) $ \planned =>
  let params = case ch.input of { Join _ (AtomsSnoc AtomsNil (AtomRows _ _)) _ _ _ _ => [RowsParam "rows" ch.inputHeading]; _ => [] } in
  andThen (either (faultOutcome []) Done (layParams f.render.sqlNames params)) $ \l =>
  Done (map (fnText l) (lowerChange (MkWriteEnv handPath ds planned f.render l (indexIdentOf f.schema)) ch))
  where
    fnText : Laid -> LoweredChange -> String
    fnText l lc =
      let body = MkFnBody {lockEv = \_, _ => ()} {path = handPath} [] (laidGuards l) [] (MkLockStatement [] () noAdvice) [lc.statement] []
                   (ReturnsValue (EFnCall (Catalog FnPgCurrentXactId) []) (TyBuiltin TXid8))
          ps = joinBy ", " (map (\p => identText p.name ++ " " ++ printType p.type) (laidParams l)) in
      "CREATE FUNCTION \"__grizzle_Web\"." ++ name ++ "(" ++ ps ++ ") RETURNS xid8 LANGUAGE plpgsql "
        ++ "SET search_path = pg_catalog AS " ++ printTextLiteral (printFnBody body)

record HandCase where
  constructor MkHandCase
  name : String
  target : Target
  change : Outcome Change
  expect : Answered    -- NotRefused: lowers to a function

handCases : List HandCase
handCases =
  [ MkHandCase "update_item_title" item (changeOf UpdateOp item (FromTable item) itemAttrs) NotRefused
  , MkHandCase "update_from_rows" item (changeOf UpdateOp item FromRows itemAttrs)
      (RefusedWith "an update whose input may hold two rows of one key (a relation parameter proves no key)")
  , MkHandCase "put_items" item (changeOf PutOp item FromRows itemAttrs) NotRefused
  , MkHandCase "delete_tags" tag (changeOf DeleteOp tag FromRows tagAttrs) NotRefused
  , MkHandCase "delete_items" item (changeOf DeleteOp item FromRows [MkAttribute "id" itemId]) NotRefused
  , MkHandCase "delete_by_title" item (changeOf DeleteOp item FromRows [MkAttribute "title" TyText])
      (RefusedWith "a delete whose input is not exactly its relation's primary key") ]

-- Each case: its name, whether lowering answered as expected (and what), and the function it printed.
handFunctions : Front -> Outcome (List (String, Bool, String), List String)
handFunctions f =
  andThen (dependenciesOf f.schema) $ \deps =>
  mapOutcome (\rs => (map fst rs, concatMap snd rs)) (gatherAll (one deps) handCases)
  where
    judge : HandCase -> Either WriteFault String -> ((String, Bool, String), List String)
    judge c (Right fn) = ((c.name, case c.expect of { NotRefused => True; _ => False }, "lowers"), [fn])
    judge c (Left (Unsupported why)) =
      ((c.name, case c.expect of { RefusedWith w => w == why; NotRefused => False }, "refused: " ++ why), [])
    judge c (Left (Broken why)) = ((c.name, False, "ICE: " ++ why), [])
    judge c (Left (RefusedAs rs)) = ((c.name, False, "refused: " ++ formatRefusal rs.neHead), [])
    one : Dependencies -> HandCase -> Outcome ((String, Bool, String), List String)
    one deps c = andThen c.change $ \ch => mapOutcome (judge c) (lowerHand f deps c.name c.target ch)

-- The mirror fixture (mirror.desc: Doc's Component and ComponentTitle, each included in the other; addComponents
-- inserts both): its changes co-written as one statement (Lower.Change.lowerCoWrite), printed as
-- `"__grizzle_Doc".add_components(..)` for the PostgreSQL run, beside the program's two-statement function, which
-- PostgreSQL must refuse (23503: whichever side runs first lacks its other half at its statement's end).
coWriteFunction : Front -> Outcome (List String)
coWriteFunction f =
  case filter (\w => w.path.declName.name == "addComponents") (writePrograms f.logical) of
    [w] =>
      andThen (dependenciesOf f.schema) $ \deps =>
      andThen (demandsOf deps f.logical) $ \ds =>
      andThen (planIndexes deps ds) $ \planned =>
      andThen (either (faultOutcome []) Done (layParams f.render.sqlNames w.params)) $ \l =>
      case writeChanges w of
        [] => Internal (MkIce "addComponents changes nothing")
        (c :: cs) => case lowerCoWrite (MkWriteEnv w.path ds planned f.render l (indexIdentOf f.schema)) (c ::: cs) of
          Left fault => faultOutcome [] fault
          Right (stmt, _) =>
            let body = MkFnBody {lockEv = \_, _ => ()} {path = w.path} [] (laidGuards l) [] (MkLockStatement [] () noAdvice) [stmt] []
                         (ReturnsValue (EFnCall (Catalog FnPgCurrentXactId) []) (TyBuiltin TXid8))
                ps = joinBy ", " (map (\p => identText p.name ++ " " ++ printType p.type) (laidParams l)) in
            Done ["CREATE FUNCTION \"__grizzle_Doc\".add_components(" ++ ps ++ ") RETURNS xid8 LANGUAGE plpgsql "
                  ++ "SET search_path = pg_catalog AS " ++ printTextLiteral (printFnBody body)]
    _ => Internal (MkIce "the mirror fixture has no addComponents")

record Lowered where
  constructor MkLowered
  name : String
  ddl : List String
  calls : List String
  params : Nat
  statements : Nat

lowerAll : Front -> Outcome ((List String, (List (String, Bool, String), List String)), List Lowered)
lowerAll f =
  let ws = writePrograms f.logical in
  andThen (dependenciesOf f.schema) $ \deps =>
  andThen (demandsOf deps f.logical) $ \ds0 =>
  let ds = ds0 in
  andThen (planIndexes deps ds) $ \planned =>
  andThen (rootOf f) $ \root =>
  andThen (planLocks (catalogueFor ws)) $ \rp =>
  let ctx = MkWriteContext root ds planned f.render (indexIdentOf f.schema) f.storage (\_ => Missing) (\_ => 0) in
  both (both (schemaDdl f planned.plan) (case (checkedDesc f.schema).root.text of
       "Web" => handFunctions f
       "Doc" => mapOutcome (\fs => ([("co-written add_components", length fs == 1, "one statement")], fs)) (coWriteFunction f)
       _ => Done ([], [])))
    (gatherAll (\w => mapOutcome (summarize w) (lowerWrite ctx rp f.proofs (ddlRoles (rolesFor root f.proofs ws)) w {d = programDigest (WriteLogical w)})) ws)
  where
    summarize : WriteIR -> (Program p d CapWrite, List (DbObject ev), List Footprint) -> Lowered
    summarize w (WriteProgram meta calls _, objs, _) =
      MkLowered meta.name (concatMap (neToList . printDdl) objs) (map (\c => stmtText c.call) (forget calls))
                (length (params w)) (length objs)

-- Whether a function's text inserts Shop's Item before Shop's Tag.
parentFirst : Lowered -> Bool
parentFirst l = case l.ddl of
  (fn :: _) => case (indexOf "INSERT INTO \"Shop\".\"Item\"" fn, indexOf "INSERT INTO \"Shop\".\"Tag\"" fn) of
    (Found i, Found t) => i < t
    _ => False
  [] => False
  where
    indexOf : String -> String -> Lookup Nat
    indexOf needle hay = go 0 (unpack hay)
      where
        n : List Char
        n = unpack needle
        go : Nat -> List Char -> Lookup Nat
        go _ [] = Missing
        go k cs@(_ :: rest) = if isPrefixOf n cs then Found k else go (S k) rest

check : String -> Bool -> IO Bool
check what ok = do
  putStrLn ((if ok then "ok   " else "FAIL ") ++ what)
  pure ok

covering
main : IO ()
main = do
  args <- getArgs
  let (descPath, sqlPath) = case args of
        (_ :: d :: s :: _) => (d, s)
        _ => ("../../core/test/desc-corpus/e2e-v1-0.desc", "lower-write.sql")
  Right text <- readFile descPath
    | Left _ => do putStrLn ("cannot read " ++ descPath); exitWith (ExitFailure 2)
  case decodeInputBytes (bytesFromUtf8 text) of
    NotDecoded u => do putStrLn ("unreadable at " ++ printJsonPath (path u) ++ ": " ++ message u); exitWith (ExitFailure 1)
    Decoded i => case andThen (front i) (\f => mapOutcome (\ls => (f, ls)) (lowerAll f)) of
      Internal ice => do putStrLn ("ICE " ++ formatIce ice); exitWith (ExitFailure 1)
      Refused rs => do
        traverse_ (\r => putStrLn ("refused " ++ refusalCode r ++ " " ++ formatRefusal r)) (neToList rs)
        exitWith (ExitFailure 1)
      Done (f, ((schemaSql, (handResults, updateSql)), ls)) => do
        oks <- traverse (\l => check (l.name ++ ": one function, one call, " ++ show (length l.ddl) ++ " DDL statements")
                                      (length l.calls == 1)) ls
        o2 <- case (checkedDesc f.schema).root.text of
          "Web" => check "every write program of the fixture lowers (insertTag, tagItems)" (length ls == 2)
          "Doc" => check "the mirror's co-written function is one statement of two CTEs"
                     (any (\u => isInfixOf "WITH l_0 AS (INSERT" u && isInfixOf "l_1 AS (INSERT" u) updateSql)
          _ => check "the write inserting Tag then Item in its text runs Item's insert first (parents first)"
                 (any (\l => l.name == "Shop.addTagged" && parentFirst l) ls)
        hs <- traverse (\(n, ok, what) => check ("hand-built " ++ n ++ ": " ++ what) ok) handResults
        traverse_ putStrLn updateSql
        _ <- writeFile sqlPath (unlines (map (++ ";") (schemaSql ++ updateSql) ++ concatMap (\l => map (++ ";") l.ddl ++ map (\c => "-- call: " ++ c) l.calls) ls))
        traverse_ (\l => do putStrLn ("== " ++ l.name); traverse_ putStrLn l.ddl; traverse_ (putStrLn . ("call: " ++)) l.calls) ls
        if all id (o2 :: hs ++ oks) then pure () else exitWith (ExitFailure 1)
