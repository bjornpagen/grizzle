||| The order the engine checks a request's installations in: each after every installation it imports, since an
||| installation is checked against the checked catalogs of the installations whose published relations it reads.
||| It is the checking order only: the answer lists installations in the request's own order, ascending by root.
module Grizzle.Compile.Order

import Grizzle.Base.Prelude
import Grizzle.Base.Collections

%default total

||| Why a request's installations have no checking order.
public export
data OrderError : Type where
  ||| `importer` imports the installation `owner`, which the request does not hold.
  MissingOwner : (importer : String) -> (owner : String) -> OrderError
  ||| The installations import each other in a cycle: each imports the next, and the last the first (an installation
  ||| importing itself is a cycle of one).
  ImportCycle : NonEmpty String -> OrderError

export
Eq OrderError where
  MissingOwner a b == MissingOwner c d = a == c && b == d
  ImportCycle a == ImportCycle b = a == b
  _ == _ = False

export
Show OrderError where
  show (MissingOwner a b) = "MissingOwner " ++ show a ++ " " ++ show b
  show (ImportCycle c) = "ImportCycle " ++ show c

-- An installation ordered by its root: the request holds each root once (Grizzle.Compile.Cli), so the root is its
-- identity.
record ByRoot a where
  constructor MkByRoot
  rootOf : String
  item : a

Eq (ByRoot a) where
  x == y = x.rootOf == y.rootOf

Ord (ByRoot a) where
  compare x y = compare x.rootOf y.rootOf

-- Every import edge, owner to importer, or the first import of a root the request does not hold (importers by
-- ascending root, each one's imports in its order).
edgesOf : TotalMap String (ByRoot a) -> (a -> List String) -> List (ByRoot a) -> Either OrderError (List (ByRoot a, ByRoot a))
edgesOf _     _       []        = Right []
edgesOf owned imports (x :: xs) = do
  mine <- traverse (edge x) (imports x.item)
  rest <- edgesOf owned imports xs
  Right (mine ++ rest)
  where
    edge : ByRoot a -> String -> Either OrderError (ByRoot a, ByRoot a)
    edge importer owner = case lookupMap owner owned of
      Found o => Right (o, importer)
      Missing => Left (MissingOwner importer.rootOf owner)

||| The checking order of a request's installations (`root` each one's root, unique in the request; `imports` the roots
||| it imports): every installation after each one it imports, and among those ready the least root first, so the same
||| request is always checked in the same order. A permutation of the installations; O((V + E) log V) by Kahn's
||| algorithm (Grizzle.Base.Collections.topoSort).
export
checkingOrder : (root : a -> String) -> (imports : a -> List String) -> List a -> Either OrderError (List a)
checkingOrder root imports xs =
  let keyed = map (\x => MkByRoot (root x) x) xs
      owned = foldl (\m, k => insertMap k.rootOf k m) emptyMap keyed in do
  edges <- edgesOf owned imports (map snd (mapToList owned))
  case topoSort (graphFromEdges keyed edges) of
    Ordered order => Right (map (.item) order)
    -- topoSort's cycle runs along the edges, owner to importer; the error's runs importer to owner.
    Cyclic c => Left (ImportCycle (neReverse (neMap (.rootOf) c)))
