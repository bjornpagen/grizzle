||| The product of several patterns' search automata: the language every one of them matches at once, the language of
||| a text type of several patterns (`str.and`). Two decisions over it: the longest member in UTF-8 bytes (the byte
||| bound a key text has when only the intersection of its patterns bounds it, such as two patterns each unbounded alone
||| whose product admits at most 245 bytes), and whether the intersection lies inside another pattern's language (a
||| text attribute's language inside an inclusion dependency's target's).
|||
||| A state is one thread per pattern (Grizzle.Regex.Automata's Thread) and whether no code point is consumed yet; the
||| alphabet is the partition by every set the patterns hold, one representative per class, each edge weighed by its
||| class's widest UTF-8 code point. Every edge consumes at least one byte, so the longest member is bounded exactly when
||| no cycle stands between a start and an accepting state, and is then the heaviest path. The exploration is held by
||| the continuations' bound (contBound), a true upper bound on the states, so LongestUndecided marks a bound computed
||| wrong, never a language.
module Grizzle.Regex.Product

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Regex.Ir
import Grizzle.Regex.Automata

%default total

||| One thread per pattern, and whether no code point is consumed yet.
public export
record Tuple where
  constructor MkTuple
  threads : List Thread
  fresh : Bool

public export
threadsCompare : List Thread -> List Thread -> Ordering
threadsCompare [] [] = EQ
threadsCompare [] (_ :: _) = LT
threadsCompare (_ :: _) [] = GT
threadsCompare (x :: xs) (y :: ys) = case threadCompare x y of
  EQ => threadsCompare xs ys
  o => o

public export
tupleEq : Tuple -> Tuple -> Bool
tupleEq a b = andB (threadsCompare a.threads b.threads == EQ) (a.fresh == b.fresh)

-- Every choice of one element from each list, in order.
public export
cartesian : List (List a) -> List (List a)
cartesian [] = [[]]
cartesian (xs :: xss) = let rest = cartesian xss in concatMap (\x => map (x ::) rest) xs

-- The closed states a state reaches without consuming.
public export
closeTuple : List Regex -> Tuple -> List Tuple
closeTuple rs t = map (\ts => MkTuple ts t.fresh) (cartesian (zipWith (\r, th => closeThread r t.fresh th) rs t.threads))

-- The states after consuming c, unclosed.
public export
advanceTuple : CodePoint -> Tuple -> List Tuple
advanceTuple c t = map (\ts => MkTuple ts False) (cartesian (map (advanceThread t.fresh c) t.threads))

-- Whether every pattern accepts the text read so far, ending here.
public export
tupleAccepts : List Regex -> Tuple -> Bool
tupleAccepts rs t = all (\(r, th) => threadAccepts r t.fresh th) (zip rs t.threads)

public export
Eq Tuple where
  a == b = tupleEq a b

public export
Ord Tuple where
  compare a b = case threadsCompare a.threads b.threads of
    EQ => compare a.fresh b.fresh
    o => o

-- The class representatives and the widest UTF-8 width of each class.
public export
weighedClasses : List Regex -> List (CodePoint, Nat)
weighedClasses rs = filterMapLookup (\k => case intervalsOf k of
                                       [] => Missing
                                       (i :: _) => Found (i.lo, snd (csWidths k))) (alphabetClasses rs)

||| The product's reachable closed states (numbered in discovery order), its weighed edges (from, to, bytes) and its
||| start states; or the fuel ran out.
public export
data ProductGraph : Type where
  Explored : (nodes : TotalMap Tuple Nat) -> (edges : List (Nat, Nat, Nat)) -> (starts : List Nat) -> ProductGraph
  ExplorationSpent : ProductGraph

-- Adds a closed state, answering its number and whether it is new.
addNode : Tuple -> TotalMap Tuple Nat -> (Nat, TotalMap Tuple Nat, Bool)
addNode t nodes = case lookupMap t nodes of
  Found i => (i, nodes, False)
  Missing => let i = mapSize nodes in (i, insertMap t i nodes, True)

public export
exploreProduct : List Regex -> ProductGraph
exploreProduct rs =
  let starts0 = closeTuple rs (MkTuple (map (const Before) rs) True)
      (startIdx, nodes0, queue0) =
        foldl (\(is, ns, q), t => let (i, ns', new) = addNode t ns in (i :: is, ns', if new then q ++ [(i, t)] else q))
              ([], emptyMap, []) starts0
      fuel = S (foldl (\acc, r => acc * (contBound r + 3)) 2 rs)
  in go fuel nodes0 [] startIdx queue0
  where
    classes : List (CodePoint, Nat)
    classes = weighedClasses rs

    successorsOf : Tuple -> List (Tuple, Nat)
    successorsOf t = concatMap (\(c, w) => concatMap (\u => map (\v => (v, w)) (closeTuple rs u)) (advanceTuple c t)) classes

    go : Nat -> TotalMap Tuple Nat -> List (Nat, Nat, Nat) -> List Nat -> List (Nat, Tuple) -> ProductGraph
    go _ nodes edges starts [] = Explored nodes edges starts
    go Z _ _ _ (_ :: _) = ExplorationSpent
    go (S f) nodes edges starts ((i, t) :: queue) =
      let (nodes', edges', fresh) =
            foldl (\(ns, es, fr), (v, w) => let (j, ns', new) = addNode v ns in
                                            (ns', (i, j, w) :: es, if new then (j, v) :: fr else fr))
                  (nodes, edges, []) (successorsOf t)
      in go f nodes' edges' starts (queue ++ reverse fresh)

||| The longest member of the patterns' common language, in UTF-8 bytes.
public export
data LongestBytes : Type where
  LongestAtMost : Nat -> LongestBytes
  ||| A member of every length past some point: a cycle between a start and an acceptance.
  NoLongest : LongestBytes
  ||| No text matches every pattern.
  NoMember : LongestBytes
  LongestUndecided : LongestBytes

||| The longest text every pattern matches, in UTF-8 bytes: the heaviest path from a start to an accepting state over
||| the states that reach one, by a topological order of them (Kahn's); a cycle among them is a member of every length.
public export
longestBytes : List Regex -> LongestBytes
longestBytes [] = NoLongest
longestBytes rs = case exploreProduct rs of
  ExplorationSpent => LongestUndecided
  Explored nodes edges starts =>
    let accepting = filterMapLookup (\(t, i) => if tupleAccepts rs t then Found i else Missing) (mapToList nodes)
        backward = graphFromEdges (nodeNumbers (mapToList nodes)) (the (List (Nat, Nat)) (map (\(i, j, _) => (j, i)) edges))
        live = reached backward accepting
        liveEdges = filter (\(i, j, _) => andB (memberMap i live) (memberMap j live)) edges
        liveStarts = filter (\v => memberMap v live) starts
    in if null liveStarts then NoMember
       else case topoSort (graphFromEdges (liveNumbers (mapToList live)) (the (List (Nat, Nat)) (map (\(i, j, _) => (i, j)) liveEdges))) of
         Cyclic _ => NoLongest
         Ordered order =>
           let out = foldl (\m, (i, j, w) => insertWithMap (++) i [(j, w)] m) emptyMap liveEdges
               dist0 = foldl (\m, v => insertMap v 0 m) emptyMap liveStarts
               dist = foldl (relaxFrom out) dist0 order
           in LongestAtMost (foldl max 0 (filterMapLookup (\a => lookupMap a dist) accepting))
  where
    nodeNumbers : List (Tuple, Nat) -> List Nat
    nodeNumbers [] = []
    nodeNumbers ((_, i) :: rest) = i :: nodeNumbers rest

    liveNumbers : List (Nat, ()) -> List Nat
    liveNumbers [] = []
    liveNumbers ((i, _) :: rest) = i :: liveNumbers rest

    -- The vertices a graph reaches from the seeds, the seeds included.
    reached : Graph Nat -> List Nat -> TotalMap Nat ()
    reached g seeds = go (S (length (vertices g))) (foldl (\m, v => insertMap v () m) emptyMap seeds) seeds
      where
        go : Nat -> TotalMap Nat () -> List Nat -> TotalMap Nat ()
        go Z seen _ = seen
        go _ seen [] = seen
        go (S f) seen frontier =
          let next = filter (\v => not (memberMap v seen))
                       (concatMap (\v => case lookupSuccessors v g of { Found vs => vs; Missing => [] }) frontier)
          in go f (foldl (\m, v => insertMap v () m) seen next) (nub next)

    -- Carries a vertex's heaviest distance, when it has one, along its out-edges.
    relaxFrom : TotalMap Nat (List (Nat, Nat)) -> TotalMap Nat Nat -> Nat -> TotalMap Nat Nat
    relaxFrom out dist v = case lookupMap v dist of
      Missing => dist
      Found d => case lookupMap v out of
        Missing => dist
        Found es => foldl (\m, (j, w) => insertWithMap max j (d + w) m) dist es
-- A state of an intersection's inclusion search: the left patterns' tuple and the right pattern's subset state.
record Pairing where
  constructor MkPairing
  left : Tuple
  right : DfaState

pairingEq : Pairing -> Pairing -> Bool
pairingEq a b = andB (tupleEq a.left b.left)
  (andB (contSetEq a.right.conts b.right.conts) (andB (a.right.matched == b.right.matched) (a.right.atStart == b.right.atStart)))

||| Whether every text all the left patterns match also matches the right one: the left product against the right
||| pattern's subset construction, within inclusionMaxStates explored states.
public export
intersectionWithin : List Regex -> Regex -> Inclusion
intersectionWithin [] _ = InclusionUndecided
intersectionWithin ls q =
  explore (S inclusionMaxStates) [] [(MkPairing (MkTuple (map (const Before) ls) True) (dfaStart dq), [])]
  where
    dq : Dfa
    dq = compileDfa q

    cps : List CodePoint
    cps = representatives (alphabetClasses (q :: ls))

    member : Pairing -> List Pairing -> Bool
    member p = anyOf (pairingEq p)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    successors : List Char -> Pairing -> List (Pairing, List Char)
    successors text x =
      concatMap (\c => let ch = chr (cast c) in
                       map (\t => (MkPairing t (dfaAdvance dq x.right ch), ch :: text)) (advanceTuple c x.left)) cps

    enqueue : List Pairing -> List (Pairing, List Char) -> List (Pairing, List Char) -> List (Pairing, List Char)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    successors : List CodePoint -> Pairing -> List (Pairing, List CodePoint)
    successors text x =
      concatMap (\c => let ch = chr (cast c) in
                       map (\t => (MkPairing t (dfaAdvance dq x.right ch), c :: text)) (advanceTuple c x.left)) cps

    enqueue : List Pairing -> List (Pairing, List CodePoint) -> List (Pairing, List CodePoint) -> List (Pairing, List CodePoint)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    enqueue _ queue [] = queue
    enqueue seen queue ((y, t) :: ys) =
      if orB y.right.matched (orB (member y seen) (anyOf (\e => pairingEq (fst e) y) queue))
        then enqueue seen queue ys else enqueue seen (queue ++ [(y, t)]) ys

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    explore : Nat -> List Pairing -> List (Pairing, List Char) -> Inclusion
=======
    explore : Nat -> List Pairing -> List (Pairing, List CodePoint) -> Inclusion
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    explore : Nat -> List Pairing -> List (Pairing, List CodePoint) -> Inclusion
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    explore : Nat -> List Pairing -> List (Pairing, List CodePoint) -> Inclusion
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    explore : Nat -> List Pairing -> List (Pairing, List CodePoint) -> Inclusion
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    explore _ _ [] = Included
    explore Z _ (_ :: _) = InclusionUndecided
    explore (S f) seen ((p, text) :: queue) =
      let closed = map (\t => MkPairing t p.right) (closeTuple ls p.left)
          fresh = filter (\x => andB (not x.right.matched) (not (member x seen))) closed
          seen' = fresh ++ seen
      in if anyOf (\x => andB (tupleAccepts ls x.left) (not (dfaAccepting dq x.right))) closed
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
           then NotIncluded (pack (reverse text))
=======
           then NotIncluded (reverse text)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
           then NotIncluded (reverse text)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
           then NotIncluded (reverse text)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
           then NotIncluded (reverse text)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
           else explore f seen' (enqueue seen' queue (concatMap (successors text) fresh))
