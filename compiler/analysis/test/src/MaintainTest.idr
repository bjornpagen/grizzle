||| Lane C-DELTA: stored derived relations maintained on PostgreSQL 19, checked against their definitions.
|||
||| For each region below, this program writes one SQL script: the base relations and the stored relation as tables,
||| then a run of transactions, each a random sequence of inserts, updates and deletes of the base relations (each
||| filling the write's change tables as a write function does), then the maintenance statement `Storage.Maintain`
||| spells from the region's delta, then, in the same transaction, two checks that raise on failure: the delta
||| equation (the stored rows are exactly the definition's rows) and that no stored row the write left unchanged was
||| rewritten (its xmin is the one it had before the write). `compiler/analysis/test/maintain.sh` runs the scripts.
module MaintainTest

import Data.List
import Data.List1
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Sql
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Sql
import Grizzle.Analysis.Delta.Shape
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Delta
import Grizzle.Analysis.Storage.Input
import Grizzle.Analysis.Storage.Region
import Grizzle.Analysis.Storage.Decide
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Maintain

%default total

------------------------------------------------------------------------------------------------------------------------
-- The relations
------------------------------------------------------------------------------------------------------------------------

qual : String -> QualName
qual n = MkQualName (MkSchemaName "m") n

int8 : String -> Attribute
int8 n = MkAttribute n TyInt8

hR : Heading
hR = MkHeading (qual "p") [int8 "e", int8 "f"] Refl

hS : Heading
hS = MkHeading (qual "q") [int8 "f", int8 "g"] Refl

hT : Heading
hT = MkHeading (qual "u") [int8 "g", int8 "h"] Refl

hJ : Heading
hJ = MkHeading (qual "j") [int8 "e", int8 "f", int8 "g"] Refl

hK : Heading
hK = MkHeading (qual "k") [int8 "e", int8 "f", int8 "g", int8 "h"] Refl

key0 : NonEmpty (NonEmpty Nat)
key0 = MkNonEmpty (MkNonEmpty 0 []) []

refR : RelRef MaintainTest.hR
refR = MkRelRef (qual "p") hR key0

refS : RelRef MaintainTest.hS
refS = MkRelRef (qual "q") hS key0

refT : RelRef MaintainTest.hT
refT = MkRelRef (qual "u") hT key0

base : List (QualName, Heading)
base = [(qual "p", hR), (qual "q", hS), (qual "u", hT)]

col : (pos : Nat) -> (c : Nat) -> {auto 0 prfRow : headingAt ctx pos = Found h}
   -> {auto 0 prfCol : fieldTyAt (attributes h) c = Found TyInt8} -> Expr ctx TyInt8
col pos c = ECol (MkRowIx pos prfRow) (MkColIx c TyInt8 prfCol)

cmp : CmpOp -> Expr ctx TyInt8 -> Expr ctx TyInt8 -> Lookup (Expr ctx TyBool)
cmp op x y = case applyFn (FnCompare op TyInt8) [MkAnyExpr TyInt8 x, MkAnyExpr TyInt8 y] of
  Found e => case asTyped TyBool e of
    IsTyped b => Found b
    NotTyped _ => Missing
  Missing => Missing

one : Lookup a -> List a
one (Found x) = [x]
one Missing = []

lit8 : Integer -> Expr ctx TyInt8
lit8 i = ELit TyInt8 (LitInteger i)

------------------------------------------------------------------------------------------------------------------------
-- The regions
------------------------------------------------------------------------------------------------------------------------

-- p ⋈ q on p.f = q.f: (e, f, g) = (p.e, q.f, q.g). Rows: q is row 0, p row 1.
join2 : List (Expr [MaintainTest.hS, MaintainTest.hR] TyBool) -> Rel [] [] MaintainTest.hJ
join2 extra =
  mkJoin hJ (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel refR)) (AtomRel refS))
    (one (cmp CmpEq (col 1 1) (col 0 0)) ++ extra)
    (ProjCons (col 1 0) (ProjCons (col 0 0) (ProjCons (col 0 1) ProjNil))) SetHead

-- p1 ⋈ p2 on p1.f = p2.e: (e, f, g) = (p1.e, p2.e, p2.f). p2 is row 0, p1 row 1.
selfJoin : Rel [] [] MaintainTest.hJ
selfJoin =
  mkJoin hJ (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel refR)) (AtomRel refR))
    (one (cmp CmpEq (col 1 1) (col 0 0)))
    (ProjCons (col 1 0) (ProjCons (col 0 0) (ProjCons (col 0 1) ProjNil))) SetHead

-- p ⋈ q ⋈ u on p.f = q.f, q.g = u.g: (e, f, g, h) = (p.e, q.f, u.g, u.h). u is row 0, q row 1, p row 2.
join3 : Rel [] [] MaintainTest.hK
join3 =
  mkJoin hK (AtomsSnoc (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel refR)) (AtomRel refS)) (AtomRel refT))
    (one (cmp CmpEq (col 2 1) (col 1 0)) ++ one (cmp CmpEq (col 1 1) (col 0 0)))
    (ProjCons (col 2 0) (ProjCons (col 1 0) (ProjCons (col 0 0) (ProjCons (col 0 1) ProjNil)))) SetHead

------------------------------------------------------------------------------------------------------------------------
-- Spelling
------------------------------------------------------------------------------------------------------------------------

||| Every name here is a user name (`main` refuses to run otherwise), so the alias in the refused case is never spelled.
named : (UserName -> Obj) -> String -> SqlIdent
named kind s = case userName s of
  IsUserName u => spell (kind u)
  NotUserName _ _ => spell (Alias 0)

schemaIdent : SqlIdent
schemaIdent = named UserSchema "m"

tableOf : QualName -> QualIdent
tableOf q = MkQualIdent schemaIdent (named UserRelation q.name)

catalogueRender : RootName -> CatalogRender
catalogueRender root =
  MkCatalogRender (MkSqlNames root tableOf) tableOf (named UserColumn) (\_, _, _ => ELit (LitInt 0)) NoSumRender
                  (\n => spell (Alias (cast n)))

||| A derived relation's definition reads no parameter, claim or time (`admit` refuses them), so the statement's own
||| half spells only columns, which `underAtom` gives every atom.
render : RootName -> SqlRender
render root = MkSqlRender (catalogueRender root)
  (MkStatementSpelling (\_, _ => ELit (LitInt 0)) (\_, _ => ELit (LitInt 0)) (\_, _, _ => Done (ELit (LitInt 0)))
                       (ELit (LitInt 0)))

------------------------------------------------------------------------------------------------------------------------
-- The script
------------------------------------------------------------------------------------------------------------------------

tableText : QualName -> String
tableText q = printQual (tableOf q)

columnText : String -> String
columnText = printIdent . named UserColumn

tableDdl : Heading -> NonEmpty (NonEmpty Nat) -> String
tableDdl h (MkNonEmpty pk _) =
  let cols = map attributeName (attributes h)
      keyCols = map snd (filter (\c => elem (fst c) (neToList pk)) (zip [0 .. length cols] cols))
  in "CREATE TABLE " ++ tableText h.relation ++ " ("
     ++ joinBy ", " (map (\c => columnText c ++ " int8 NOT NULL") cols)
     ++ ", PRIMARY KEY (" ++ joinBy ", " (map columnText keyCols) ++ "));"

||| A pseudo-random stream (a 64-bit LCG), deterministic per seed.
next : Integer -> Integer
next x = mod (x * 6364136223846793005 + 1442695040888963407) 18446744073709551616

pick : Integer -> Integer -> Integer
pick x n = mod (div x 65536) n

||| One write of a base relation (each relation's columns are its key k and its value v), filling its change tables.
opText : Integer -> (Nat, QualName, Heading) -> String
opText x (number, rel, h) =
  let cols = map attributeName (attributes h)
      k = pick x 4
      v = pick (next x) 4
      t = tableText rel
      dp = printIdent (spell (DeltaOf DeltaPlus (cast number)))
      dm = printIdent (spell (DeltaOf DeltaMinus (cast number)))
      keyCol = case cols of { (c :: _) => columnText c; [] => "" }
      valCol = case cols of { (_ :: c :: _) => columnText c; _ => "" }
  in case pick (next (next x)) 3 of
       0 => "WITH w AS (INSERT INTO " ++ t ++ " VALUES (" ++ show k ++ ", " ++ show v
            ++ ") ON CONFLICT DO NOTHING RETURNING *) INSERT INTO " ++ dp ++ " SELECT * FROM w;"
       1 => "WITH w AS (DELETE FROM " ++ t ++ " WHERE " ++ keyCol ++ " = " ++ show k
            ++ " RETURNING *) INSERT INTO " ++ dm ++ " SELECT * FROM w;"
       _ => "INSERT INTO " ++ dm ++ " SELECT * FROM " ++ t ++ " WHERE " ++ keyCol ++ " = " ++ show k ++ "; "
            ++ "UPDATE " ++ t ++ " SET " ++ valCol ++ " = " ++ show v ++ " WHERE " ++ keyCol ++ " = " ++ show k ++ "; "
            ++ "INSERT INTO " ++ dp ++ " SELECT * FROM " ++ t ++ " WHERE " ++ keyCol ++ " = " ++ show k ++ ";"

||| A raise unless a boolean holds.
assertText : String -> String -> String
assertText cond message =
  "DO $$ BEGIN IF NOT (" ++ cond ++ ") THEN RAISE EXCEPTION '" ++ message ++ "'; END IF; END $$;"

||| The delta as derived, or the negative control: its first term alone (the change of every later atom dropped),
||| which the delta equation must catch.
data Reading = Telescoped | FirstTermOnly

record Case where
  constructor MkCase
  label : String
  heading : Heading
  keys : NonEmpty (NonEmpty Nat)
  definition : Rel [] [] heading
  writes : List (Nat, QualName, Heading)

||| The script of one case: its tables, then `count` transactions of random writes, each with its maintenance and
||| checks.
||| A case's script, and its parts for the two-session schedules (maintain-concurrent.sh): the tables, the
||| maintenance statement and the delta equation.
record Script where
  constructor MkScript
  run : String
  tables : String
  maintenance : String
  equation : String

script : RootName -> Nat -> Reading -> Case -> Either String Script
script root count reading c = case admit (map fst base) c.definition of
  NotAdmitted _ => Left (c.label ++ ": not admitted")
  Admitted region =>
    let effects = MkEffects (mapFromList (map (\w => (fst (snd w), [Inserts, Deletes, Updates (MkNonEmpty 1 [])])) c.writes))
    in case deltaOf (StoredAs Keyed) effects (shapeOf region) of
      Incremental full =>
        let d = case reading of
                  Telescoped => full
                  FirstTermOnly => { root := MkNonEmpty full.root.neHead [] } full
            m = MkMaintainedRelation c.heading.relation c.heading c.keys region
                  (MkStoredPlan [] (MkNonEmpty (ReaderRecomputes (MkDeclPath DeclRelation (qual "j"))) [])
                                Keyed c.keys (MkBoundedDeltaPlan []))
            stored = tableOf c.heading.relation
            tables = MkChangeTables (map (\w => (fst (snd w), cast (fst w))) c.writes)
                       (\sign, n, a => FromCte (spell (DeltaOf sign n)) a)
        in case (maintenanceStatement (render root) tables stored m d, equationHolds (render root) stored m) of
          (Done ins, Done eq) =>
            Right (MkScript (unlines (setup region.key ++ concatMap (transaction (printInsert ins) (printSelect eq)) [1 .. count]))
                            (unlines (setup region.key)) (printInsert ins ++ ";") (printSelect eq ++ ";"))
          (Internal ice, _) => Left (c.label ++ ": " ++ ice.iceMessage)
          (_, Internal ice) => Left (c.label ++ ": " ++ ice.iceMessage)
          _ => Left (c.label ++ ": a maintenance statement was refused")
      _ => Left (c.label ++ ": no incremental delta")
  where
    storedText : String
    storedText = tableText c.heading.relation

    cols : List String
    cols = map (columnText . attributeName) (attributes c.heading)

    declaredKeyDdl : String
    declaredKeyDdl = case c.keys of
      MkNonEmpty pk _ => "ALTER TABLE " ++ storedText ++ " ADD UNIQUE ("
        ++ joinBy ", " (map snd (filter (\x => elem (fst x) (neToList pk)) (zip [0 .. length cols] cols)))
        ++ ") DEFERRABLE INITIALLY IMMEDIATE;"

    setup : NonEmpty Nat -> List String
    setup provedKey =
      [ "\\set ON_ERROR_STOP on"
      , "SET client_min_messages = warning;"
      , "DROP SCHEMA IF EXISTS " ++ printIdent schemaIdent ++ " CASCADE;"
      , "CREATE SCHEMA " ++ printIdent schemaIdent ++ ";" ]
      ++ map (\b => tableDdl (snd b) key0) base
      -- The stored table's primary key is the key the region proves, the one the kernel writes by. A declared key is
      -- unique too, checked at the statement's end: the kernel's one statement may delete a row and insert another
      -- holding the same declared key (an update of a column of the proved key).
      ++ [tableDdl c.heading (MkNonEmpty provedKey []), declaredKeyDdl]
      ++ concatMap (\w => let n = printIdent (spell (DeltaOf DeltaPlus (cast (fst w))))
                              m = printIdent (spell (DeltaOf DeltaMinus (cast (fst w))))
                              t = tableText (fst (snd w)) in
                          [ "CREATE TEMP TABLE " ++ n ++ " (LIKE " ++ t ++ ") ON COMMIT DELETE ROWS;"
                          , "CREATE TEMP TABLE " ++ m ++ " (LIKE " ++ t ++ ") ON COMMIT DELETE ROWS;" ]) c.writes

    sameRow : String
    sameRow = joinBy " AND " (map (\x => "b." ++ x ++ " = s." ++ x) cols)

    transaction : String -> String -> Nat -> List String
    transaction ins eq n =
      let seed = next (cast n * 7919)
          ops = take (S (cast (pick seed 5))) (iterate' (S (cast (pick seed 5))) next (next seed))
      in [ "BEGIN;"
         , "CREATE TEMP TABLE before ON COMMIT DROP AS SELECT s.*, s.xmin::text AS x FROM " ++ storedText ++ " s;" ]
         ++ zipWith (\x, w => opText x w) ops (cycle' (length ops) c.writes)
         ++ [ ins ++ ";"
            , assertText eq ("delta equation fails at transaction " ++ show n)
            , assertText ("NOT EXISTS (SELECT 1 FROM before b JOIN " ++ storedText ++ " s ON " ++ sameRow
                          ++ " WHERE s.xmin::text <> b.x)") ("an unchanged row was rewritten at transaction " ++ show n)
            , "COMMIT;" ]
      where
        iterate' : Nat -> (Integer -> Integer) -> Integer -> List Integer
        iterate' Z _ _ = []
        iterate' (S k) f x = x :: iterate' k f (f x)

        cycle' : Nat -> List a -> List a
        cycle' _ [] = []
        cycle' k (y :: ys) = take k (concat (replicate k (y :: ys)))

cases : List Case
cases =
  [ MkCase "p join q" hJ key0 (join2 []) [(1, qual "p", hR), (2, qual "q", hS)]
  , MkCase "p join q where q.g > 1" hJ key0 (join2 (one (cmp CmpGt (col 0 1) (lit8 1)))) [(1, qual "p", hR), (2, qual "q", hS)]
  , MkCase "p join p" hJ key0 selfJoin [(1, qual "p", hR)]
  , MkCase "p join q join u" hK key0 join3 [(1, qual "p", hR), (2, qual "q", hS), (3, qual "u", hT)] ]

write : String -> Nat -> RootName -> (Nat, Case) -> (String, Reading) -> IO Bool
write dir count root (i, c) (suffix, reading) = case script root count reading c of
  Left err => do putStrLn err; pure False
  Right parts => do
    let name = dir ++ "/case-" ++ show i ++ suffix
    oks <- traverse (\f => map (either (const False) (const True)) (writeFile (name ++ fst f) (snd f)))
                    [(".sql", parts.run), (".tables.sql", parts.tables), (".maintain.sql", parts.maintenance),
                     (".equation.sql", parts.equation)]
    if all id oks then pure True else do putStrLn (name ++ ": not written"); pure False

||| Every name the scripts spell.
allNames : List String
allNames = ["m", "p", "q", "u", "j", "k", "e", "f", "g", "h"]

main : IO ()
main = do
  args <- getArgs
  case (args, userName "m", filter (\n => case userName n of { IsUserName _ => False; _ => True }) allNames) of
    ([_, dir, n], IsUserName root, []) => do
      results <- traverse (\ic => traverse (write dir (cast (the Integer (cast n))) root ic) [("", Telescoped), ("-control", FirstTermOnly)])
                           (zip [the Nat 1 .. length cases] cases)
      if all id (concat results) then exitSuccess else exitFailure
    _ => do putStrLn "usage: grizzle-maintain-test <directory> <transactions>"; exitFailure
