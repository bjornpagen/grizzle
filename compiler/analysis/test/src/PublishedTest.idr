||| The access half of a publication (Access.Published) over real QTI policies (fixtures/publication.desc.json, the
||| timeback slice: the reader's Read policy on ModulePath grants configDigest, module and path at every row). A
||| publication of granted columns is proved; one naming a column outside the grant is refused ReadOutsideView naming
||| it; one of a relation the principal holds no Read policy on is refused NoReadPolicy.
module PublishedTest

import Data.List
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Build
import Grizzle.Access.Views
import Grizzle.Access.Published

%default total

viewsOfDesc : SemanticDesc -> Outcome PolicyViews
viewsOfDesc d =
  andThen (checkSchema d) $ \cs =>
  andThen (checkPolicies cs) $ \cp =>
  andThen (admitPrograms cs) $ \ap =>
  andThen (checkBindings cp ap) $ \cb =>
  andThen (buildLogical cs cp ap cb) $ \ls =>
  buildViews cp ls

reader : DeclPath
reader = MkDeclPath DeclPrincipal (MkQualName (MkSchemaName "TimebackLists") "timeback_reader_app_reader")

layer : String -> QualName
layer = MkQualName (MkSchemaName "TimebackLists")

data Expect = Proved | RefusedWith (RefusalKind -> Bool)

cases : List (String, String, List String, Expect)
cases =
  [ ("granted columns", "ModulePath", ["configDigest", "module"], Proved)
  , ("a column outside the grant", "ModulePath", ["configDigest", "owner"],
      RefusedWith (\k => case k of
        AccessRefused _ _ (ReadOutsideView _ (MissingAttributes (MkNonEmpty "owner" [])) _) => True
        _ => False))
  , ("a relation with no Read policy", "Absent", ["x"],
      RefusedWith (\k => case k of
        AccessRefused _ _ (NoReadPolicy _) => True
        _ => False)) ]

-- Each case's published heading: its relation's attributes by name, at sha256 (access does not decide types).
check : PolicyViews -> (String, String, List String, Expect) -> List String
check vs (name, rel, names, want) = case mkHeading (layer rel) (map (\n => MkAttribute n TySha256) names) of
  AttributeTwice n => ["published " ++ name ++ ": the case names " ++ n ++ " twice"]
  HeadingOk h => decided h
  where
   decided : Heading -> List String
   decided h = case (publishedWithin vs [] reader h, want) of
     (Done _, Proved) => []
     (Refused (MkNonEmpty r []), RefusedWith ok) => if ok r.kind then [] else ["published " ++ name ++ ": refused otherwise"]
     (Done _, RefusedWith _) => ["published " ++ name ++ ": proved"]
     (Refused _, Proved) => ["published " ++ name ++ ": refused"]
     (Refused _, RefusedWith _) => ["published " ++ name ++ ": refused more than once"]
     (Internal ice, _) => ["published " ++ name ++ ": internal: " ++ ice.iceMessage]

||| The publication cases' failures, none when every case holds.
export covering
publishedFailures : IO (List String)
publishedFailures = do
  Right text <- readFile "fixtures/publication.desc.json"
    | Left e => pure ["fixtures/publication.desc.json is unreadable: " ++ show e]
  pure (case decodeInputBytes (bytesFromUtf8 text) of
    NotDecoded u => ["the publication fixture does not decode at " ++ printJsonPath u.path]
    Decoded i => case viewsOfDesc i.description of
      Done vs => concatMap (check vs) cases
      _ => ["the publication fixture's views were not built"])
