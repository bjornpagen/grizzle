module WatchRun

import Grizzle.UserName.Literal
import Grizzle.PgAxiom
import Data.List
import Data.Nat
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.Encode
import Grizzle.Encoding.Sha256
import Grizzle.Json
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Check.Catalogue
import Grizzle.Check.Installation
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Logical.Scan
import Grizzle.Check.Watch
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Watch.Tables
import Grizzle.Watch.Hub
import Grizzle.CallGate
import WatchAppendCases
import Grizzle.Desc.History

%default total

-- A watch built outside the checker.
failing "MkWatchProgram is private"
  forged : Decl (envOf s) KWatch -> ReadIR (rosterOf (envOf s)) -> Footprint s -> WatchProgram s
  forged w r f = MkWatchProgram w r f

-- A planner told no table is watched, so its writes print without their appends: the watched set is only
-- Watch.Tables.watchedOf's, from an installation's checked watches.
failing "MkWatched is private"
  unwatched : Watched
  unwatched = MkWatched []

replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

-- The e2e fixture's layer Web declaring a watch of each read a case checks, each a second fresh: itemsByTagWatch of
-- itemsByTag, and nowReadWatch and echoReadWatch, whose reads are built here, of itemsByTag (the one query the fixture
-- declares). withCopies adds copiesWatch of the query copies it adds.
withWatches : String -> String
withWatches = replaceFirst "\"watches\":[]" ("\"watches\":[" ++ watchOf "echoRead" "itemsByTag" ++ "," ++ watchOf "itemsByTag" "itemsByTag"
  ++ "," ++ watchOf "nowRead" "itemsByTag" ++ "]")
  where
    watchOf : String -> String -> String
    watchOf q r = "{\"freshnessMillis\":1000,\"name\":\"" ++ q ++ "Watch\",\"query\":\"" ++ r ++ "\"}"

watchNamed : (s : CheckedSchema) -> String -> Lookup (Decl (envOf s) KWatch)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
watchNamed s q = findFirst (\d => (declName (envOf s) d).name.userNameText == q ++ "Watch") (declarations (envOf s) KWatch)
=======
watchNamed s q = findFirst (\d => (declName (envOf s) d).name == q ++ "Watch") (declarations (envOf s) KWatch)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
watchNamed s q = findFirst (\d => (declName (envOf s) d).name == q ++ "Watch") (declarations (envOf s) KWatch)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

checkedWatch : (s : CheckedSchema) -> FunctionVolatility -> String -> ReadIR (rosterOf (envOf s)) -> Outcome (WatchProgram s)
checkedWatch s v q r = case watchNamed s q of
  Found w => checkWatch s v w r
  Missing => Internal (MkIce InTestDriver (Missed (LookupKind DeclWatch)))

-- The read the installation built for a query.
readNamed : String -> List (LogicalProgram r) -> Lookup (ReadIR r)
readNamed _ [] = Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
readNamed q (ReadLogical r :: rest) = if ((readPath r).declName).name.userNameText == q then Found r else readNamed q rest
=======
readNamed q (ReadLogical r :: rest) = if ((readPath r).declName).name == q then Found r else readNamed q rest
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
readNamed q (ReadLogical r :: rest) = if ((readPath r).declName).name == q then Found r else readNamed q rest
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readNamed q (WriteLogical _ :: rest) = readNamed q rest

literalText : Literal -> String
literalText (LitText s) = s
literalText (LitInteger i) = show i
literalText (LitDecimal d) = d
literalText (LitBool b) = if b then "true" else "false"
literalText (LitTyped s) = s

bindingText : Binding r -> String
bindingText (ToParam p) = "param " ++ p
bindingText (ToConst _ v) = "const " ++ literalText v
bindingText (ToClaim c f) = "claim " ++ c ++ "." ++ f

scanText : (s : CheckedSchema) -> Scan s -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
scanText s (MkScan r Whole) = (declName (envOf s) r).name.userNameText ++ " whole"
scanText s (MkScan r (Bound bs)) =
  (declName (envOf s) r).name.userNameText ++ " by " ++ joinBy ", " (map (\(c, b) => identNameText (columnName s c) ++ " = " ++ bindingText b) (neToList bs))
=======
scanText s (MkScan r Whole) = (declName (envOf s) r).name ++ " whole"
scanText s (MkScan r (Bound bs)) =
  (declName (envOf s) r).name ++ " by " ++ joinBy ", " (map (\(c, b) => userNameText (columnName s c) ++ " = " ++ bindingText b) (neToList bs))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
scanText s (MkScan r Whole) = (declName (envOf s) r).name ++ " whole"
scanText s (MkScan r (Bound bs)) =
  (declName (envOf s) r).name ++ " by " ++ joinBy ", " (map (\(c, b) => userNameText (columnName s c) ++ " = " ++ bindingText b) (neToList bs))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

footprintText : (s : CheckedSchema) -> Footprint s -> String
footprintText _ ClosedRowsOnly = "closed rows only"
footprintText s (Scans ss) = joinBy "; " (map (scanText s) (neToList ss))

changeText : (s : CheckedSchema) -> ChangeRelation s -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
changeText s (MkChangeRelation r cs) = (declName (envOf s) r).name.userNameText ++ "(" ++ joinBy ", " (map (identNameText . columnName s) cs) ++ ")"
=======
changeText s (MkChangeRelation r cs) = (declName (envOf s) r).name ++ "(" ++ joinBy ", " (map (userNameText . columnName s) cs) ++ ")"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
changeText s (MkChangeRelation r cs) = (declName (envOf s) r).name ++ "(" ++ joinBy ", " (map (userNameText . columnName s) cs) ++ ")"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The functions the description declares, by name, with their volatility.
volatilityOf : CompileInput -> FunctionVolatility
volatilityOf i f = findVol (concatMap (\sc => sc.functions) (neToList (layerList i.description)))
  where
    findVol : List FnDesc -> Lookup Volatility
    findVol [] = Missing
    findVol (d :: ds) = if d.name.text == f then Found d.volatility else findVol ds

-- A watch of the query `q` on the installation the description checks to: its footprint and the watched relations,
-- or its refusals' codes.
watched : (0 pg : Pg19Assumed) -> String -> String -> String
watched pg q text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case (checkInstallation pg) Fresh authorsOnly i of
    Refused rs => "the installation refused: " ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs))
    Internal m => "internal: " ++ (renderDoc (iceDoc m))
    Done c => case readNamed q (logicalPrograms (installationLogical c)) of
      Missing => "no read " ++ q
      Found r => case checkedWatch (schemaOf (installationLogical c)) (volatilityOf i) q r of
        Done w => footprintText (schemaOf (installationLogical c)) (watchFootprint w) ++ " | watched: "
                  ++ joinBy ", " (map (changeText (schemaOf (installationLogical c))) (watchedRelations [w]))
        Refused rs => "refused " ++ joinBy " " (map refusalCode (neToList rs))
        Internal m => "internal: " ++ (renderDoc (iceDoc m))

-- The fixture's query joins all its relations. Make each source in turn an import with its
-- own heading and key. The query must still build and only the watch should refuse it.
importedScans : (0 pg : Pg19Assumed) -> String -> List (String, String, String)
importedScans pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded e => [("watch inputs decode", e.message, "decoded")]
  Decoded i =>
    let layer = rootLayer i.description in
    case layer.relations of
      [] => [("watch inputs include relations", "none", "nonempty")]
      rs => map (\r => ("a watch cannot follow imported " ++ r.name.text, probe layer r.name, "refused at watch")) rs
  where
    importRefusal : Refusal -> Bool
    importRefusal (MkRefusal (InDescription _) (NotImplemented ReadOfImported)) = True
    importRefusal _ = False

    imported : Name -> RelationDesc -> RelationDesc
    imported n r@(MkRelation name (DefinitionBase key _ attrs)) =
      let publisher = MkName "Qti" Refl
          src = MkImportSource publisher publisher name (PinnedDigest (sha256 emptyBytes)) in
      if n.text == name.text
        then MkRelation name (DefinitionImported key src (neMap (\a => MkAttribute a.name a.type) attrs))
        else r
    imported _ r = r

    probe : SchemaDesc -> Name -> String
    probe layer n =
      let schema = oneLayer (MkSchema layer.name noNames layer.refinements [] [] (map (imported n) layer.relations)
                              [] [] [] [] [] layer.queries [] [] [] [] [] [] [] [] layer.watches)
          i = unspanned schema (MkEmitMap []) in
      case (checkInstallation pg) Fresh authorsOnly i of
        Internal err => renderDoc (iceDoc err)
        -- the installation checks its watches: each of the layer's watches (all of itemsByTag) refused, nothing else
        Refused rs => if length (neToList rs) == length layer.watches && all importRefusal (neToList rs)
                        then "refused at watch" else joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))
        Done c => case readNamed "itemsByTag" (logicalPrograms (installationLogical c)) of
          Missing => "missing ordinary read"
          Found read => case watchNamed (schemaOf (installationLogical c)) "itemsByTag" of
            Missing => "missing watch"
            Found w => case checkWatch (schemaOf (installationLogical c)) (volatilityOf i) w read of
              Refused (MkNonEmpty (MkRefusal (InDescription at) (NotImplemented ReadOfImported)) []) =>
                if at == declAt (envOf (schemaOf (installationLogical c))) w then "refused at watch" else "refused elsewhere"
              Refused rs => joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))
              Internal err => renderDoc (iceDoc err)
              Done _ => "admitted"

-- A read of one row projecting the transaction time as `now`.
nowHeading : Heading r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-0/compiler/ir/test/src/WatchRun.idr
nowHeading = MkHeading [MkAttribute (Authored (identNameLit "now")) TyTimestamp] Refl
=======
nowHeading = MkHeading [MkAttribute (Authored (identLit (userNameLit "now"))) TyTimestamp] Refl
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/ir/test/src/WatchRun.idr

nowRead : ReadIR r
nowRead = MkReadIR (MkDeclPath DeclQuery (MkQualName (MkSchemaName "Web") (userNameLit "nowRead"))) [] One []
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
nowHeading = MkHeading [MkAttribute (Authored (userNameLit "now")) TyTimestamp] Refl

nowRead : ReadIR r
nowRead = MkReadIR (MkDeclPath DeclQuery (MkQualName (MkSchemaName "Web") "nowRead")) [] One []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  (OutNode nowHeading []) (MkNestedPlan (mkJoin nowHeading AtomsNil [] (ProjCons ETransactionTime ProjNil) BagHead)
                                         ByResultKey NoChildren) Unpaged [] noScans NoPremise

clockWatched : (0 pg : Pg19Assumed) -> String -> String
clockWatched pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case (checkInstallation pg) Fresh authorsOnly i of
    Done c => case checkedWatch (schemaOf (installationLogical c)) (volatilityOf i) "nowRead" nowRead of
      Done _ => "admitted"
      Refused rs => "refused " ++ joinBy " " (map refusalCode (neToList rs))
      Internal m => "internal: " ++ (renderDoc (iceDoc m))
    Refused _ => "the installation refused"
    Internal m => "internal: " ++ (renderDoc (iceDoc m))

text32 : String
text32 = "{\"bytes\":{\"bytes\":32,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}"

attr : Nat -> String -> String
attr a n = "{\"atom\":" ++ show a ++ ",\"attribute\":\"" ++ n ++ "\",\"kind\":\"attribute\"}"

relationAtom : String -> String
relationAtom n = "{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"" ++ n ++ "\"}}"

-- item and tag, projected from the given terms.
itemTag : String -> String -> String
itemTag item tag = "\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":" ++ item ++ "},\"name\":\"item\"},"
  ++ "{\"head\":{\"kind\":\"term\",\"value\":" ++ tag ++ "},\"name\":\"tag\"}],\"selection\":[]}],\"kind\":\"rules\"}"

-- A derived relation (item, tag) keyed by both, over the given atoms and projection.
derived : String -> String -> String
derived name rule = "{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[" ++ rule ++ ",\"gates\":[],\"heading\":[{\"name\":\"item\",\"type\":"
  ++ "{\"kind\":\"refinement\",\"name\":\"ItemId\"}},{\"name\":\"tag\",\"type\":" ++ text32 ++ "}],"
  ++ "\"key\":{\"attributes\":[\"item\",\"tag\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"" ++ name ++ "\"}"

-- The function echo(t) returning its text as a relation, of the given volatility.
echoFunction : String -> String
echoFunction vol = "\"functions\":[{\"args\":[{\"name\":\"t\",\"type\":" ++ text32 ++ "}],\"body\":\"select t\","
  ++ "\"language\":\"sql\",\"name\":\"echo\",\"returns\":{\"heading\":[{\"name\":\"t\",\"type\":" ++ text32 ++ "}],"
  ++ "\"kind\":\"relation\",\"rows\":1},\"volatility\":\"" ++ vol ++ "\"}]"

-- The e2e fixture with TagCopy (Tag's rows) and TagCopy2 over TagCopy, and the query copies of TagCopy2: a footprint
-- two derived relations deep.
withCopies : String -> String
withCopies =
  let copy = relationAtom "Tag" ++ "]," ++ itemTag (attr 0 "item") (attr 0 "tag")
      copy2 = relationAtom "TagCopy" ++ "]," ++ itemTag (attr 0 "item") (attr 0 "tag")
      rule = relationAtom "TagCopy2" ++ "]," ++ itemTag (attr 0 "item") (attr 0 "tag")
      query = "{\"body\":{\"arms\":[{\"atoms\":[" ++ rule
              ++ ",\"cardinality\":\"many\",\"gates\":[],\"name\":\"copies\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}" in
  replaceFirst "\"kind\":\"insertOnly\"}},\"name\":\"Tag\"}]"
    ("\"kind\":\"insertOnly\"}},\"name\":\"Tag\"}," ++ derived "TagCopy" copy ++ "," ++ derived "TagCopy2" copy2 ++ "]")
  . replaceFirst "\"scans\":[]}],\"refinements\"" ("\"scans\":[]}," ++ query ++ "],\"refinements\"")
  . replaceFirst "\"watches\":[" "\"watches\":[{\"freshnessMillis\":1000,\"name\":\"copiesWatch\",\"query\":\"copies\"},"

-- A read of the rows echo(t) returns for a parameter t, on the e2e fixture declaring echo at the given volatility.
echo : Heading r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-0/compiler/ir/test/src/WatchRun.idr
echo = MkHeading [MkAttribute (Authored (identNameLit "t")) TyText] Refl
=======
echo = MkHeading [MkAttribute (Authored (identLit (userNameLit "t"))) TyText] Refl
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/ir/test/src/WatchRun.idr

echoRead : ReadIR r
echoRead = MkReadIR (MkDeclPath DeclQuery (MkQualName (MkSchemaName "Web") (userNameLit "echoRead"))) [] Many []
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
echo = MkHeading [MkAttribute (Authored (userNameLit "t")) TyText] Refl

echoRead : ReadIR r
echoRead = MkReadIR (MkDeclPath DeclQuery (MkQualName (MkSchemaName "Web") "echoRead")) [] Many []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  (OutNode echo []) (MkNestedPlan (mkJoin echo (AtomsSnoc AtomsNil (AtomCall "echo" echo (NamedCons "t" TyText (EParam "t" TyText) NamedNil))) []
                                        (ProjCons (ECol (MkRowIx Z Refl) (MkColIx Z TyText Refl)) ProjNil) BagHead) ByResultKey NoChildren) Unpaged [] noScans NoPremise

callWatched : (0 pg : Pg19Assumed) -> String -> String -> String
callWatched pg vol text = case decodeInputBytes (bytesFromUtf8 (replaceFirst "\"functions\":[]" (echoFunction vol) text)) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case (checkInstallation pg) Fresh authorsOnly i of
    Done c => case checkedWatch (schemaOf (installationLogical c)) (volatilityOf i) "echoRead" echoRead of
      Done w => footprintText (schemaOf (installationLogical c)) (watchFootprint w) ++ " | watched: " ++ joinBy ", " (map (changeText (schemaOf (installationLogical c))) (watchedRelations [w]))
      Refused rs => "refused " ++ joinBy " " (map refusalCode (neToList rs))
      Internal m => "internal: " ++ (renderDoc (iceDoc m))
    Refused rs => "the installation refused: " ++ joinBy " " (map refusalCode (neToList rs))
    Internal m => "internal: " ++ (renderDoc (iceDoc m))

-- The change relations of two watches together: itemsByTag and copies.
bothWatched : (0 pg : Pg19Assumed) -> String -> String
bothWatched pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case (checkInstallation pg) Fresh authorsOnly i of
    Done c => let ps = logicalPrograms (installationLogical c) in
      case (readNamed "itemsByTag" ps, readNamed "copies" ps) of
        (Found a, Found b) => case (checkedWatch (schemaOf (installationLogical c)) (volatilityOf i) "itemsByTag" a,
                                    checkedWatch (schemaOf (installationLogical c)) (volatilityOf i) "copies" b) of
          (Done wa, Done wb) => joinBy ", " (map (changeText (schemaOf (installationLogical c))) (watchedRelations [wa, wb]))
          _ => "a watch refused"
        _ => "a read missing"
    Refused rs => "the installation refused: " ++ joinBy " " (map refusalCode (neToList rs))
    Internal m => "internal: " ++ (renderDoc (iceDoc m))

||| The change tables of the two watches, in the root `Web`: each named in the internals schema, its route columns
||| and its key.
tablesWatched : (0 pg : Pg19Assumed) -> String -> String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
tablesWatched pg text = case (decodeInputBytes (bytesFromUtf8 text), identName "Web") of
  (Decoded i, IsIdentName root) => case (checkInstallation pg) Fresh authorsOnly i of
=======
tablesWatched pg text = case (decodeInputBytes (bytesFromUtf8 text), userName "Web") of
  (Decoded i, IsUserName root) => case (checkInstallation pg) Fresh authorsOnly i of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
tablesWatched pg text = case (decodeInputBytes (bytesFromUtf8 text), userName "Web") of
  (Decoded i, IsUserName root) => case (checkInstallation pg) Fresh authorsOnly i of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Done c => let ps = logicalPrograms (installationLogical c) in
      case (readNamed "itemsByTag" ps, readNamed "copies" ps) of
        (Found a, Found b) => case (checkedWatch (schemaOf (installationLogical c)) (volatilityOf i) "itemsByTag" a,
                                    checkedWatch (schemaOf (installationLogical c)) (volatilityOf i) "copies" b) of
          (Done wa, Done wb) => case changeTablesOf (schemaOf (installationLogical c)) root (watchedRelations [wa, wb]) of
            Done ts => joinBy "; " (map (\t => printQual t.table ++ "(" ++ joinBy ", " (printIdent t.xidColumn :: map (\c => printIdent c.name) t.route)
                                              ++ ") key " ++ printIdent t.key) ts)
            _ => "a change table unnamed"
          _ => "a watch refused"
        _ => "a read missing"
    _ => "the installation refused"
  _ => "the description or the root name"

||| The hub's two functions over the two e2e watches (itemsByTag routed by tag, copies whole), in the root `Web`:
||| `poll`, `gc` lines of name, parameters, result and body, which test/pg/watch/hub runs on PostgreSQL 19. The
||| floor stands in a `"watchFloor"` column of the internals installation table; route columns are text (Tag.tag).
hubPrinted : (0 pg : Pg19Assumed) -> String -> Either String (List String)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
hubPrinted pg text = case (decodeInputBytes (bytesFromUtf8 text), identName "Web", identName "watchFloor") of
  (Decoded i, IsIdentName root, IsIdentName floorName) => case (checkInstallation pg) Fresh authorsOnly i of
=======
hubPrinted pg text = case (decodeInputBytes (bytesFromUtf8 text), userName "Web", userName "watchFloor") of
  (Decoded i, IsUserName root, IsUserName floorName) => case (checkInstallation pg) Fresh authorsOnly i of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
hubPrinted pg text = case (decodeInputBytes (bytesFromUtf8 text), userName "Web", userName "watchFloor") of
  (Decoded i, IsUserName root, IsUserName floorName) => case (checkInstallation pg) Fresh authorsOnly i of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Done c => let ps = logicalPrograms (installationLogical c) in
      case (readNamed "itemsByTag" ps, readNamed "copies" ps) of
        (Found a, Found b) => case (checkedWatch (schemaOf (installationLogical c)) (volatilityOf i) "itemsByTag" a,
                                    checkedWatch (schemaOf (installationLogical c)) (volatilityOf i) "copies" b) of
          (Done wa, Done wb) => case changeTablesOf (schemaOf (installationLogical c)) root (watchedRelations [wa, wb]) of
            Done ts => case polledScans ts [wa, wb] of
              Found scans =>
                let floor = MkFloor (spellIn (InternalsSchema root) (Fixed InstallationTable)) (spell (UserColumn floorName))
                    poll = watchPoll (\_, _ => TyBuiltin TText) floor scans
                    gc = watchGc floor ts
                    line = \n, f => let (ps, r, b) = hubText f in n ++ "\t" ++ ps ++ "\t" ++ r ++ "\t" ++ b
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                 in Right [line "poll" poll, line "gc" gc, "gate\t" ++ callGateText root]
=======
                 in Right [line "poll" poll, line "gc" gc, "gate\t" ++ printSql (callGateStmt root)]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                 in Right [line "poll" poll, line "gc" gc, "gate\t" ++ printSql (callGateStmt root)]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                 in Right [line "poll" poll, line "gc" gc, "gate\t" ++ printSql (callGateStmt root)]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
              Missing => Left "a scan's change table missing"
            _ => Left "a change table unnamed"
          _ => Left "a watch refused"
        _ => Left "a read missing"
    _ => Left "the installation refused"
  _ => Left "the description or a name"

covering
main : IO ()
main = do
  pg <- assumePg19
  args <- getArgs
  case (drop 1 args, appendStatements) of
    (["print-appends"], Right ss) => do
      traverse_ (\(n, s) => putStrLn (n ++ "\t" ++ s)) ss
      exitSuccess
    (["print-appends"], Left why) => do
      putStrLn ("FAIL " ++ why)
      exitFailure
    (["print-hub"], _) => do
      Right t <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
        | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); exitFailure
      case (hubPrinted pg) (withCopies (withWatches t)) of
        Right ls => do traverse_ putStrLn ls; exitSuccess
        Left why => do putStrLn ("FAIL " ++ why); exitFailure
    _ => pure ()
  Right raw <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); exitFailure
  let text = withWatches raw
  let cases = importedScans pg text ++
        [ ("a watch of itemsByTag scans Tag by its tag parameter and Item whole; the change relations follow",
            (watched pg) "itemsByTag" text, "Tag by tag = param tag; Item whole | watched: Tag(tag), Item()")
        , ("a watch two derived relations deep (TagCopy2 over TagCopy over Tag) scans Tag whole",
            (watched pg) "copies" (withCopies text), "Tag whole | watched: Tag()")
        , ("two watches, one scanning Tag by tag and one whole: Tag's change relation holds tag, Item's none",
            (bothWatched pg) (withCopies text), "Tag(tag), Item()")
        , ("a watch of a read calling an immutable function (built here: no description builds one yet) reads no relation",
            (callWatched pg) "immutable" text, "closed rows only | watched: ")
        , ("a watch of a read calling a stable function (built here) is refused GZ0224", (callWatched pg) "stable" text, "refused GZ0224")
        , ("a watch of a read projecting the transaction time is refused GZ0223 (built here: no description builds one yet)", (clockWatched pg) text, "refused GZ0223")
        , ("each watched relation's change table is named in the internals schema, its route columns its own, its index on the transaction",
            (tablesWatched pg) (withCopies text), "\"__grizzle__Web\".\"ch__Web__Tag\"(__xact, \"tag\") key \"ch__Web__Tag__pkey\"; \"__grizzle__Web\".\"ch__Web__Item\"(__xact) key \"ch__Web__Item__pkey\"") ] ++ appendCases
  results <- traverse (\(l, got, want) => do
               let ok = got == want
               putStrLn ((if ok then "ok   " else "FAIL ") ++ l ++ (if ok then "" else "\n     want " ++ want ++ "\n     got  " ++ got))
               pure ok) cases
  if all id results then putStrLn (show (length results) ++ " watch checks hold") else exitFailure
