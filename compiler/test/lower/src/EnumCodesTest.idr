||| Lane N-EMIT: an enumeration's codes are installation history. Over shop's description with one ordered enumeration
||| Verdict: a fresh install of [x, y] codes them 0 and 1; [a, b, c, d] codes 0 to 3, and its next version [b, d] keeps
||| b at 1 and d at 3 (the gap left by a and c, never reused), its domain's CHECK admitting exactly 1 and 3 and a literal
||| of b printing as 1; the codebook read back from the snapshot's form is the one written, and the version after it,
||| [b, d, e], keeps 1 and 3 and appends e at 4. The installation lowered over [b, d] with [a, b, c, d] installed
||| states that same domain: the lowering reads the checked installation's codes.
module EnumCodesTest

import Grizzle.Lower.Locks
import Grizzle.Ddl.Function
import Grizzle.PgAxiom
import Grizzle.Sql.Print
import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Json
import Grizzle.Desc.Decode
import Grizzle.Check.Schema
import Grizzle.Check.Installation
import Grizzle.Refusal
import Grizzle.Ddl.Object
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Print
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Ddl.EnumCodes
import Grizzle.Lower.Program
import Grizzle.Check.Published
import Grizzle.Analysis.LockId
import Grizzle.Analysis.Robust

%default total
-- An object's statements as text.
printDdl : DbObject ev -> NonEmpty String
printDdl o = neMap render (ddlSql o)


verdict : QualName
verdict = MkQualName (MkSchemaName "Shop") (userNameLit "Verdict")

-- Shop's description with its one layer declaring Verdict, ordered, of these handles (where its first, empty,
-- enumerations stood).
withVerdict : String -> List String -> String
withVerdict shop hs =
  let empty = "\"enumerations\":[]"
      decl = "\"enumerations\":[{\"name\":\"Verdict\",\"values\":{\"kind\":\"ordered\",\"values\":["
               ++ joinBy "," (map (\h => "\"" ++ h ++ "\"") hs) ++ "]}}]" in
  case at empty 0 (unpack shop) of
    Found i => substr 0 i shop ++ decl ++ substr (i + length empty) (length shop) shop
    Missing => shop
  where
    at : String -> Nat -> List Char -> Lookup Nat
    at _ _ [] = Missing
    at needle i cs@(_ :: rest) = if isPrefixOf (unpack needle) cs then Found i else at needle (S i) rest

codebookOf : (0 pg : Pg19Assumed) -> String -> Codebook -> List String -> Either String Codebook
codebookOf pg shop prev hs = case decodeInputBytes (bytesFromUtf8 (trim (withVerdict shop hs))) of
  NotDecoded u => Left ("not a compile input: " ++ u.message)
  Decoded i => case (checkInstallation pg) Fresh authorsOnly i of
    Done ci => case nextCodebook prev (installationSchema ci) of
      Done cb => Right cb
      _ => Left "nextCodebook refused"
    _ => Left "the description is refused"

codes : Codebook -> List String -> List (String, Lookup Nat)
codes cb = map (\h => (h, enumCodeOf cb verdict h))

showCodes : List (String, Lookup Nat) -> String
showCodes = joinBy " " . map (\(h, c) => h ++ "=" ++ case c of { Found n => show n; Missing => "-" })

domainText : Codebook -> String
domainText cb = case enumDomains cb of
  Done ds => joinBy "; " (concatMap (\d => neToList (printDdl (the (DbObject NoBodies) (DbDomain d)))) ds)
  _ => "refused"

-- An enumeration of the snapshot's form with these codes (each a live handle, or "" for a retired code), named n.
enumJson : String -> List String -> Json
enumJson n hs =
  JObject [ ("codes", JArray (map (\h => if h == "" then JObject [("kind", JString "retired")]
                                           else JObject [("handle", JString h), ("kind", JString "live")]) hs))
          , ("layer", JString "Shop"), ("name", JString n), ("order", JString "ordered") ]

-- The Verdict domain of the installation lowered over these handles, checked against `h`'s codes: the DDL generate
-- installs, so the lowering's codes are the installation's, never a fresh install's.
loweredDomain : (0 pg : Pg19Assumed) -> String -> History Codebook -> List String -> Either String String
loweredDomain pg shop h hs = case decodeInputBytes (bytesFromUtf8 (trim (withVerdict shop hs))) of
  NotDecoded u => Left ("not decoded: " ++ u.message)
  Decoded i => case (checkInstallation pg) h authorsOnly i of
    Done ci => case lower BootstrapSuperuser AdviceOff ci noBundleImports of
      Done lp => case filter (isPrefixOf "CREATE DOMAIN \"Shop\".\"Verdict\"") (installationDdl (loweredObjects lp)) of
        [d] => Right d
        ds => Left ("the lowering states " ++ show (length ds) ++ " Verdict domains")
      _ => Left "lower refused"
    _ => Left "checkInstallation refused"

refusedBy : Json -> String
refusedBy j = case readCodebook j of
  Right _ => "read"
  Left u => u.expected

checksOf : (0 pg : Pg19Assumed) -> String -> Either String (List (String, String, String))
checksOf pg shop = do
  fresh <- (codebookOf pg) shop emptyCodebook ["x", "y"]
  v1 <- (codebookOf pg) shop emptyCodebook ["a", "b", "c", "d"]
  v2 <- (codebookOf pg) shop v1 ["b", "d"]
  back <- the (Either String Codebook) (case readCodebook (codebookJson v2) of
                                          Right cb => Right cb
                                          Left u => Left ("readCodebook: " ++ u.expected))
  v3 <- (codebookOf pg) shop back ["b", "d", "e"]
  installed <- (loweredDomain pg) shop (Installed v1) ["b", "d"]
  Right [ ("a fresh install codes x and y 0 and 1", showCodes (codes fresh ["x", "y"]), "x=0 y=1")
        , ("the next version keeps b at 1 and d at 3, a and c retired", showCodes (codes v2 ["a", "b", "c", "d"]), "a=- b=1 c=- d=3")
        , ("its domain admits exactly 1 and 3", domainText v2, "CREATE DOMAIN \"Shop\".\"Verdict\" AS int2 NOT NULL CONSTRAINT \"live__check\" CHECK (VALUE = ANY (ARRAY[1, 3]::int2[]))")
        , ("the lowering over the installed codes admits exactly 1 and 3", installed, "CREATE DOMAIN \"Shop\".\"Verdict\" AS int2 NOT NULL CONSTRAINT \"live__check\" CHECK (VALUE = ANY (ARRAY[1, 3]::int2[]));")
        , ("the snapshot's form reads back as written", if back == v2 then "equal" else "different", "equal")
        , ("the version after the read-back keeps 1 and 3 and appends e at 4", showCodes (codes v3 ["b", "d", "e"]), "b=1 d=3 e=4")
        , ("a live handle twice is no codebook", refusedBy (JArray [enumJson "Verdict" ["a", "a"]]), "each live handle once")
        , ("an enumeration of all retired handles (0 live) reads back as written",
            case readCodebook (JArray [enumJson "Verdict" ["", ""]]) of
              Right cb => if codebookJson cb == JArray [enumJson "Verdict" ["", ""]] then "admitted" else "changed"
              Left u => "refused: " ++ u.expected,
            "admitted")
        , ("an empty enumeration (0 codes) reads back as written",
            case readCodebook (JArray [enumJson "Empty" []]) of
              Right cb => if codebookJson cb == JArray [enumJson "Empty" []] then "admitted" else "changed"
              Left u => "refused: " ++ u.expected,
            "admitted")
        , ("two enumerations of one name are no codebook", refusedBy (JArray [enumJson "Verdict" ["a"], enumJson "Verdict" ["b"]]), "a unique enumeration name") ]

covering
main : IO ()
main = do
  pg <- assumePg19
  Right shop <- readFile "fixtures/shop.desc"
    | Left e => do putStrLn ("grizzle-lower-enum: fixtures/shop.desc: " ++ show e); exitFailure
  let results = (checksOf pg) shop
  case results of
    Left why => do putStrLn ("grizzle-lower-enum: " ++ why); exitFailure
    Right checks => do
      let bad = filter (\(_, got, want) => got /= want) checks
      traverse_ (\(what, got, want) => putStrLn ("FAILS " ++ what ++ ": " ++ got ++ " (expected " ++ want ++ ")")) bad
      if null bad then putStrLn ("grizzle-lower-enum: every check holds (" ++ show (length checks) ++ ")") else exitFailure
