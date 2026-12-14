||| The stub of grizzle-compile's pipeline: it answers every request the protocol admits with what the engine can
||| already decide, until lane C-MAIN replaces this module with the whole pipeline (architecture v6 section 3).
|||
||| What it decides: every refusal of the one check (Check.Installation.checkInstallation over each installation's
||| input), at the innermost node of its path; and, for an installation refused nothing, its admin module, documents and reports at the description itself, and each
||| export of its EmitMap at the node of the declaration it exports, refused GZ0090 (this engine generates no output
||| yet). So every generate request is answered refused: the stub never answers an output it did not compute.
||| migrateNew and plan are checked alike, and an installation the checks refuse nothing is refused GZ0090 at its
||| description. Each installation's input arrives decoded (Grizzle.Compile.Cli); the committed snapshot is not read.
module Grizzle.Compile.Pipeline

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Check.Schema
import Grizzle.Check.Installation
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer

%default total

-- A construct this engine does not compute yet, refused at one path of the description: the one site such a refusal
-- is made, so its path and its `at` are one value.
notImplementedAt : JsonPath -> String -> (JsonPath, Refusal)
notImplementedAt path construct = (path, MkRefusal (InDescription path) (NotImplemented construct))

-- A refusal of the description, at its path. The checks refuse only nodes of the description; a refusal anywhere else
-- is an internal error of this stub, which reads nothing else.
describedAt : Refusal -> Either Ice (JsonPath, Refusal)
describedAt r = case r.at of
  InDescription p => Right (p, r)
  _ => Left (MkIce "Compile.Pipeline: a checker's refusal stands outside the description")

-- An export the stub cannot generate: refused at its declaration's path, as the checker declared it
-- (installationDeclarationPath). Every export names a declaration of its installation, so one of none is an internal
-- error.
unimplemented : CheckedInstallation -> Export -> Either Ice (JsonPath, Refusal)
unimplemented c e = case installationDeclarationPath c e.kind e.name.text of
  Found p => Right (notImplementedAt p ("generating the schema module " ++ e.modulePath.text))
  Missing => Left (MkIce ("Compile.Pipeline: the export " ++ e.exportName.text ++ " names no declaration the checker declared"))

-- What a request computes for an installation the checks refused nothing, which this stub does not compute yet: a
-- generate's outputs, a migrateNew's draft, or a plan's verdict.
data Pending : Type where
  Outputs  : Pending
  Drafting : Pending
  Planning : Pending

-- What the stub refuses for a pending computation, never none: a generate's admin module, documents and reports at the
-- description (node 0) and every export of its EmitMap at its declaration, so the stub answers no generated output at
-- all; a migrateNew's draft or a plan's verdict at the description.
pendingRefusals : Pending -> Installation -> CheckedInstallation -> Either Ice (NonEmpty (JsonPath, Refusal))
pendingRefusals Outputs i c = do
  exports <- traverse (unimplemented c) i.input.emit.exports
  Right (MkNonEmpty
    (notImplementedAt [] ("generating installation " ++ installationRoot i ++ "'s admin module, documents and reports"))
    exports)
pendingRefusals Drafting _ _ = Right (MkNonEmpty (notImplementedAt [] "grizzle migrate new (drafting a migration)") [])
pendingRefusals Planning _ _ =
  Right (MkNonEmpty (notImplementedAt [] "grizzle plan (deciding the drafts against the running bindings)") [])

-- An installation's refusals, each at its path, never none: the one check's (Check.Installation.checkInstallation over
-- the installation's input, the one mint of a CheckedInstallation); else, the installation refused nothing, what the
-- request would compute for it.
installationRefusals : Pending -> Installation -> Either Ice (NonEmpty (JsonPath, Refusal))
installationRefusals pending i = case checkInstallation i.input of
  Internal ice => Left ice
  Refused (MkNonEmpty r rs) => do
    first <- describedAt r
    rest <- traverse describedAt rs
    Right (MkNonEmpty first rest)
  Done c => pendingRefusals pending i c

-- Whether `path` names a value of `json`.
reaches : Json -> JsonPath -> Bool
reaches _            []               = True
reaches (JObject ms) (AtKey k :: p)   = case member k ms of
  Found v => reaches v p
  Missing => False
reaches (JArray xs)  (AtIndex n :: p) = case indexList n xs of
  Found v => reaches v p
  Missing => False
reaches _            _                = False

-- Each refusal at the innermost node of its path: the deepest prefix of the path that names an object of the
-- installation's description. A node is an object (the protocol's At, which the command line locates through the
-- input's SpanTable at the TypeScript line that built it), so a refusal of a member that is no object (a relation's
-- key, one name of it) is answered at the object holding it; the description itself, node 0, holds every path. A path
-- naming no value of the description is an internal error. Every prefix of every path is indexed in one pass over the
-- description (Desc.Encode.nodeIndexes).
prefixesLongest : JsonPath -> List JsonPath
prefixesLongest p = go (reverse p)
  where
    go : List JsonSegment -> List JsonPath
    go []          = [[]]
    go (s :: rest) = reverse (s :: rest) :: go rest

-- The innermost node among a path's `k` prefixes' indices (longest first), and the indices after them.
innermost : Lookup Nat -> Nat -> List (Lookup Nat) -> Either Ice (Lookup Nat, List (Lookup Nat))
innermost got       Z     ns        = Right (got, ns)
innermost _         (S _) []        = Left (MkIce "Compile.Pipeline: nodeIndexes answered fewer indices than paths")
innermost Missing   (S k) (n :: ns) = innermost n k ns
innermost (Found m) (S k) (_ :: ns) = innermost (Found m) k ns

locate : SemanticDesc -> Json -> String -> NonEmpty (JsonPath, Refusal) -> Either Ice (NonEmpty Located)
locate d json root (MkNonEmpty r rs) = do
  (l, after) <- one r (nodeIndexes d (concatMap (prefixesLongest . fst) (r :: rs)))
  (ls, rest) <- many rs after
  case rest of
    [] => Right (MkNonEmpty l ls)
    _  => Left (MkIce "Compile.Pipeline: nodeIndexes answered more indices than paths")
  where
    one : (JsonPath, Refusal) -> List (Lookup Nat) -> Either Ice (Located, List (Lookup Nat))
    one (p, x) ns =
      if not (reaches json p)
        then Left (MkIce ("Compile.Pipeline: a refusal's path names nothing of its description: " ++ printJsonPath p))
        else do
          (node, later) <- innermost Missing (length (prefixesLongest p)) ns
          case node of
            Found n => Right (MkLocated (AtNode root n) x, later)
            Missing => Left (MkIce ("Compile.Pipeline: no node holds the refusal at " ++ printJsonPath p))
    many : List (JsonPath, Refusal) -> List (Lookup Nat) -> Either Ice (List Located, List (Lookup Nat))
    many []        ns = Right ([], ns)
    many (y :: ys) ns = do
      (l, after) <- one y ns
      (ls, rest) <- many ys after
      Right (l :: ls, rest)

-- One installation's refusals, each at its node.
refusedOf : Pending -> Installation -> Either Ice (NonEmpty Located)
refusedOf pending i =
  let described = i.input.description
      json = encodeDescJson described in
  installationRefusals pending i >>= locate described json (installationRoot i)

-- Every installation's refusals, in the request's order, as an answer.
checkAll : Pending -> NonEmpty Installation -> Answer
checkAll pending (MkNonEmpty i is) = case go of
  Left ice => AnswerIce ice
  Right rs => AnswerRefused rs
  where
    go : Either Ice (NonEmpty Located)
    go = do
      first <- refusedOf pending i
      others <- traverse (refusedOf pending) is
      Right (neConcat (MkNonEmpty first others))

||| The answer to one request: every request kind is checked alike (Check.Installation.checkInstallation), and an
||| installation the checks refuse nothing is refused what the request would compute, which the stub does not yet.
export
answer : (0 pg : Pg19Assumed) -> Request -> Answer
answer _ (Generate is)     = checkAll Outputs is
answer _ (MigrateNew ds _) = checkAll Drafting (neMap (.installation) ds)
answer _ (Plan ps _)       = checkAll Planning (neMap (.installation) ps)
