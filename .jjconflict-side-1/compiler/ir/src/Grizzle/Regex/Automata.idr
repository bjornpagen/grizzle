||| The automata of grizzle's patterns: one on-the-fly automaton per pattern, decided by partial derivatives of the IR.
|||
||| A pattern's automaton is its IR (Grizzle.Regex.Ir): a state is a set of continuations, each the regexes still to
||| match of one partial derivative (Antimirov), so the subset construction runs only as far as a text or a decision
||| reaches, and a counted repetition keeps its counts symbolic (`a{0,1000000}` is one node, not a million states).
||| The membership a state answers is a search, as ECMAScript's `RegExp.prototype.test` and PostgreSQL's `~` ask: a
||| fresh match may start at every position, `^` holds only before the first code point and `$` only after the last.
|||
||| Everything here is plain data over lists (no arrays), so the Idris API can run an automaton inside its elaborator
||| and quote one into a definition (Grizzle.Edsl.Regex decides a literal's membership by dfaAccepts).
|||
||| Decisions between two patterns run over the alphabet's partition by every set the two patterns hold, one
||| representative code point per class: disjointness by the product of the two single-thread automata (polynomial in
||| the two patterns' continuations), inclusion by one pattern's thread against the other's subset construction.
|||
||| Every definition is `public export` (an accepted exception to the style rule of public export on matched data
||| alone): Grizzle.Edsl.Regex runs parseRegex and the automata inside its elaborator and in `Refl` proofs, where only
||| public definitions reduce. PatternWithin's constructor stays private.
module Grizzle.Regex.Automata

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Regex.Ir

%default total

--------------------------------------------------------------------------------
-- Continuations and partial derivatives
--------------------------------------------------------------------------------

||| What is left of one match: the regexes still to match, in order.
public export
Cont : Type
Cont = List Regex

public export
contCompare : Cont -> Cont -> Ordering
contCompare = regexListCompare

mutual
  ||| Whether r matches the empty string at a position where `^` holds exactly when atStart and `$` when atEnd.
  public export
  nullableAt : (atStart : Bool) -> (atEnd : Bool) -> Regex -> Bool
  nullableAt _ _ Never = False
  nullableAt _ _ Eps = True
  nullableAt _ _ (Chars _) = False
  nullableAt s _ Bol = s
  nullableAt _ e Eol = e
  nullableAt s e (Seq xs) = contNullable s e xs
  nullableAt s e (Alt xs) = anyNullable s e xs
  nullableAt s e (Repeat b m _) = if m == 0 then True else nullableAt s e b

  ||| Whether a continuation matches the empty string at such a position.
  public export
  contNullable : Bool -> Bool -> Cont -> Bool
  contNullable _ _ [] = True
  contNullable s e (x :: xs) = andB (nullableAt s e x) (contNullable s e xs)

  public export
  anyNullable : Bool -> Bool -> List Regex -> Bool
  anyNullable _ _ [] = False
  anyNullable s e (x :: xs) = orB (nullableAt s e x) (anyNullable s e xs)

public export
predCount : Count -> Count
predCount k = if k == 0 then 0 else k - 1

-- A repetition with no iteration left to take.
public export
isSpent : RepeatMax -> Bool
isSpent (UpTo n) = n == 0
isSpent NoLimit = False

public export
decMax : RepeatMax -> RepeatMax
decMax (UpTo n) = UpTo (predCount n)
decMax NoLimit = NoLimit

mutual
  -- The continuations after consuming code point c from r, at a position where `^` holds exactly when atStart (`$`
  -- never holds before a code point). A repetition whose body matches the empty string here may pass any of its
  -- remaining least iterations empty at this position, so the iterations left after this one are 0 to max - 1
  -- (their union is that interval); otherwise min - 1 to max - 1.
  public export
  derive : (atStart : Bool) -> CodePoint -> Regex -> List Cont
  derive _ _ Never = []
  derive _ _ Eps = []
  derive _ c (Chars set) = if csMember c set then [[]] else []
  derive _ _ Bol = []
  derive _ _ Eol = []
  derive s c (Seq xs) = deriveCont s c xs
  derive s c (Alt xs) = deriveAny s c xs
  derive s c (Repeat b m x) =
    if isSpent x then [] else
    let left = Repeat b (if nullableAt s False b then 0 else predCount m) (decMax x) in
    map (\k => k ++ [left]) (derive s c b)

  ||| The continuations after consuming c from a continuation.
  public export
  deriveCont : (atStart : Bool) -> CodePoint -> Cont -> List Cont
  deriveCont _ _ [] = []
  deriveCont s c (x :: xs) =
    map (\k => k ++ xs) (derive s c x) ++ (if nullableAt s False x then deriveCont s c xs else [])

  public export
  deriveAny : Bool -> CodePoint -> List Regex -> List Cont
  deriveAny _ _ [] = []
  deriveAny s c (x :: xs) = derive s c x ++ deriveAny s c xs

public export
insertCont : Cont -> List Cont -> List Cont
insertCont k [] = [k]
insertCont k (j :: js) = case contCompare k j of
  LT => k :: j :: js
  EQ => j :: js
  GT => j :: insertCont k js

-- A set of continuations: ascending, each once.
public export
contSet : List Cont -> List Cont -> List Cont
contSet acc [] = acc
contSet acc (k :: ks) = contSet (insertCont k acc) ks

public export
contSetEq : List Cont -> List Cont -> Bool
contSetEq [] [] = True
contSetEq (a :: as) (b :: bs) = case contCompare a b of
  EQ => contSetEq as bs
  _ => False
contSetEq _ _ = False

public export
anyCont : (Cont -> Bool) -> List Cont -> Bool
anyCont _ [] = False
anyCont p (k :: ks) = orB (p k) (anyCont p ks)

--------------------------------------------------------------------------------
-- One pattern's automaton: membership
--------------------------------------------------------------------------------

||| A pattern's automaton, determinized on the fly.
public export
record Dfa where
  constructor MkDfa
  pattern : Regex

||| A state of the subset construction: the continuations of the matches still open (one fresh match among them,
||| started here), whether a match has already ended needing no `$`, and whether no code point is consumed yet.
public export
record DfaState where
  constructor MkDfaState
  conts : List Cont
  matched : Bool
  atStart : Bool

public export
compileDfa : Regex -> Dfa
compileDfa = MkDfa

public export
dfaStart : Dfa -> DfaState
dfaStart d = MkDfaState [[d.pattern]] (contNullable True False [d.pattern]) True

||| The state after one more code point. A match that ended needing no `$` holds whatever follows.
public export
dfaAdvance : Dfa -> DfaState -> Char -> DfaState
dfaAdvance (MkDfa pat) (MkDfaState conts matched atStart) ch =
  if matched then MkDfaState [] True False
  else case insertCont [pat] (contSet [] (concatMap (deriveCont atStart (cast (ord ch))) conts)) of
    next => MkDfaState next (anyCont (contNullable False False) next) False

||| Whether the text read so far, ending here, holds a match.
public export
dfaAccepting : Dfa -> DfaState -> Bool
dfaAccepting _ (MkDfaState conts matched atStart) = orB matched (anyCont (contNullable atStart True) conts)

-- Reads the code points one by one, each state matched by a case before the next is built, so Idris's normaliser
-- (which shares a case's pattern variables but not a left-to-right accumulator's closures) does linear work in the text's length.
public export
runDfa : Dfa -> DfaState -> List Char -> Bool
runDfa d st [] = dfaAccepting d st
runDfa d st (c :: cs) = case dfaAdvance d st c of
  next@(MkDfaState _ _ _) => runDfa d next cs

||| Whether the text holds a match of the pattern.
public export
dfaAccepts : Dfa -> String -> Bool
dfaAccepts d s = runDfa d (dfaStart d) (unpack s)

--------------------------------------------------------------------------------
-- The alphabet's partition
--------------------------------------------------------------------------------

mutual
  public export
  setsOf : Regex -> List CharSet
  setsOf Never = []
  setsOf Eps = []
  setsOf (Chars s) = [s]
  setsOf Bol = []
  setsOf Eol = []
  setsOf (Seq xs) = setsOfAll xs
  setsOf (Alt xs) = setsOfAll xs
  setsOf (Repeat b _ _) = setsOf b

  public export
  setsOfAll : List Regex -> List CharSet
  setsOfAll [] = []
  setsOfAll (x :: xs) = setsOf x ++ setsOfAll xs

-- Splits every class by the set: its part inside and its part outside, each kept when it holds a code point.
public export
refine : CharSet -> List CharSet -> List CharSet
refine s [] = []
refine s (k :: ks) =
  let inside = csIntersect k s
      outside = csIntersect k (csComplement s)
  in (if csIsEmpty inside then [] else [inside]) ++ (if csIsEmpty outside then [] else [outside]) ++ refine s ks

||| The classes of code points no set of the patterns tells apart: each pattern's automaton reads every member of a
||| class alike, so one representative decides for the class.
public export
alphabetClasses : List Regex -> List CharSet
alphabetClasses rs = go (concatMap setsOf rs) [textUniverse]
  where
    go : List CharSet -> List CharSet -> List CharSet
    go [] acc = acc
    go (s :: ss) acc = go ss (refine s acc)

public export
representative : CharSet -> Lookup CodePoint
representative s = case intervalsOf s of
  [] => Missing
  (i :: _) => Found i.lo

public export
representatives : List CharSet -> List CodePoint
representatives = filterMapLookup representative

--------------------------------------------------------------------------------
-- Decisions between two patterns
--------------------------------------------------------------------------------

-- A bound on the continuations a pattern's automaton reaches: a cont is a position after some set, under the
-- counters of the repetitions around it, each repetition's counter at most (min + 1) * (max + 1) values.
mutual
  public export
  contBound : Regex -> Nat
  contBound Never = 0
  contBound Eps = 0
  contBound (Chars _) = 1
  contBound Bol = 0
  contBound Eol = 0
  contBound (Seq xs) = contBoundAll xs
  contBound (Alt xs) = contBoundAll xs
  contBound (Repeat b m x) = contBound b * S (cast m) * (case x of { UpTo n => S (cast n); NoLimit => 1 })

  public export
  contBoundAll : List Regex -> Nat
  contBoundAll [] = 0
  contBoundAll (x :: xs) = contBound x + contBoundAll xs

||| One thread of a pattern's search: before its match starts, inside it with a continuation, or after it ended.
public export
data Thread : Type where
  Before : Thread
  Inside : Cont -> Thread
  After : Thread

public export
threadCompare : Thread -> Thread -> Ordering
threadCompare Before Before = EQ
threadCompare Before _ = LT
threadCompare (Inside _) Before = GT
threadCompare (Inside a) (Inside b) = contCompare a b
threadCompare (Inside _) After = LT
threadCompare After After = EQ
threadCompare After _ = GT

-- The threads a thread reaches without consuming, at a position: a match may start before, and one whose
-- continuation matches the empty string here, needing no `$`, ends.
public export
closeThread : Regex -> Bool -> Thread -> List Thread
closeThread r s Before = Before :: insideOf [r]
  where
    insideOf : Cont -> List Thread
    insideOf k = Inside k :: (if contNullable s False k then [After] else [])
closeThread _ s (Inside k) = Inside k :: (if contNullable s False k then [After] else [])
closeThread _ _ After = [After]

-- The threads after consuming c, from a closed thread.
public export
advanceThread : Bool -> CodePoint -> Thread -> List Thread
advanceThread _ _ Before = [Before]
advanceThread s c (Inside k) = map Inside (deriveCont s c k)
advanceThread _ _ After = [After]

-- Whether a thread, closed, accepts at the text's end.
public export
threadAccepts : Regex -> Bool -> Thread -> Bool
threadAccepts r s Before = contNullable s True [r]
threadAccepts _ s (Inside k) = contNullable s True k
threadAccepts _ _ After = True

public export
anyOf : (a -> Bool) -> List a -> Bool
anyOf _ [] = False
anyOf p (x :: xs) = orB (p x) (anyOf p xs)

-- A product state: the two patterns' threads and whether no code point is consumed yet.
public export
record Joint where
  constructor MkJoint
  leftThread : Thread
  rightThread : Thread
  jointAtStart : Bool

public export
jointCompare : Joint -> Joint -> Ordering
jointCompare a b = case threadCompare a.leftThread b.leftThread of
  EQ => case threadCompare a.rightThread b.rightThread of
    EQ => compare a.jointAtStart b.jointAtStart
    o => o
  o => o

public export
memberJoint : Joint -> List Joint -> Bool
memberJoint _ [] = False
memberJoint p (q :: qs) = case jointCompare p q of
  EQ => True
  _ => memberJoint p qs

||| Whether two patterns share a member.
public export
data Overlap : Type where
  ||| No text matches both.
  Disjoint : Overlap
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| A text both match.
  Shared : String -> Overlap
=======
  ||| A text both match, as its code points in order.
  Shared : List CodePoint -> Overlap
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| A text both match, as its code points in order.
  Shared : List CodePoint -> Overlap
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| A text both match, as its code points in order.
  Shared : List CodePoint -> Overlap
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A text both match, as its code points in order.
  Shared : List CodePoint -> Overlap
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| The exploration passed the continuations' bound before deciding (the bound is a true upper bound of the
  ||| product's states, so this arm marks a bound computed wrong, never a language).
  OverlapUndecided : Overlap

public export
closeJoint : Regex -> Regex -> Joint -> List Joint
closeJoint r q p =
  concatMap (\l => map (\t => MkJoint l t p.jointAtStart) (closeThread q p.jointAtStart p.rightThread))
            (closeThread r p.jointAtStart p.leftThread)

||| Whether the two patterns' languages share a text, by the product of their search automata, breadth first, so the
||| shared text it names is a shortest one (in code points, over the classes' representatives).
public export
overlap : Regex -> Regex -> Overlap
overlap Never _ = Disjoint
overlap _ Never = Disjoint
overlap r q = explore (S ((contBound r + 3) * (contBound q + 3) * 2)) [] [(MkJoint Before Before True, [])]
  where
    cps : List CodePoint
    cps = representatives (alphabetClasses [r, q])

    accepts : Joint -> Bool
    accepts x = andB (threadAccepts r x.jointAtStart x.leftThread) (threadAccepts q x.jointAtStart x.rightThread)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    successors : List Char -> Joint -> List (Joint, List Char)
    successors text x =
      concatMap (\c => let ch = chr (cast c) in
                       concatMap (\l => map (\t => (MkJoint l t False, ch :: text))
=======
    successors : List CodePoint -> Joint -> List (Joint, List CodePoint)
    successors text x =
      concatMap (\c => concatMap (\l => map (\t => (MkJoint l t False, c :: text))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    successors : List CodePoint -> Joint -> List (Joint, List CodePoint)
    successors text x =
      concatMap (\c => concatMap (\l => map (\t => (MkJoint l t False, c :: text))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    successors : List CodePoint -> Joint -> List (Joint, List CodePoint)
    successors text x =
      concatMap (\c => concatMap (\l => map (\t => (MkJoint l t False, c :: text))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    successors : List CodePoint -> Joint -> List (Joint, List CodePoint)
    successors text x =
      concatMap (\c => concatMap (\l => map (\t => (MkJoint l t False, c :: text))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                                            (advanceThread x.jointAtStart c x.rightThread))
                                 (advanceThread x.jointAtStart c x.leftThread)) cps

    -- Adds the states neither seen (closed) nor already queued.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    enqueue : List Joint -> List (Joint, List Char) -> List (Joint, List Char) -> List (Joint, List Char)
=======
    enqueue : List Joint -> List (Joint, List CodePoint) -> List (Joint, List CodePoint) -> List (Joint, List CodePoint)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    enqueue : List Joint -> List (Joint, List CodePoint) -> List (Joint, List CodePoint) -> List (Joint, List CodePoint)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    enqueue : List Joint -> List (Joint, List CodePoint) -> List (Joint, List CodePoint) -> List (Joint, List CodePoint)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    enqueue : List Joint -> List (Joint, List CodePoint) -> List (Joint, List CodePoint) -> List (Joint, List CodePoint)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    enqueue _ queue [] = queue
    enqueue seen queue ((y, t) :: ys) =
      if orB (memberJoint y seen) (anyOf (\e => jointCompare (fst e) y == EQ) queue)
        then enqueue seen queue ys else enqueue seen (queue ++ [(y, t)]) ys

    -- Each queued state is unclosed; the seen states are closed ones.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    explore : Nat -> List Joint -> List (Joint, List Char) -> Overlap
=======
    explore : Nat -> List Joint -> List (Joint, List CodePoint) -> Overlap
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    explore : Nat -> List Joint -> List (Joint, List CodePoint) -> Overlap
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    explore : Nat -> List Joint -> List (Joint, List CodePoint) -> Overlap
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    explore : Nat -> List Joint -> List (Joint, List CodePoint) -> Overlap
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    explore _ _ [] = Disjoint
    explore Z _ (_ :: _) = OverlapUndecided
    explore (S f) seen ((p, text) :: queue) =
      let closed = closeJoint r q p
          fresh = filter (\x => not (memberJoint x seen)) closed
          seen' = fresh ++ seen
      in if anyOf accepts closed
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
           then Shared (pack (reverse text))
=======
           then Shared (reverse text)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
           then Shared (reverse text)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
           then Shared (reverse text)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
           then Shared (reverse text)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
           else explore f seen' (enqueue seen' queue (concatMap (successors text) fresh))



||| The states an inclusion decision explores: the left pattern's thread paired with the right pattern's subset
||| state. Inclusion is PSPACE-complete, and a subset construction can grow exponentially in its pattern
||| (`(a|b)*a(a|b){k}`), so the search stops here; past it the decision is InclusionUndecided, which proves nothing
||| and refuses nothing (a caller keeps the check the inclusion would have dropped). The number is main's measured
||| bound on its subset construction (grizzle-text regex/limits.ts regexDfaMaxStates, measured 2026-11-20 on a
||| Graviton3, Node 26.13.1, grizzle ecbb2ab91, `pnpm bench dfa` over 29 patterns, every construction it cut ending
||| within 1.1 s), held until this implementation is measured once idris2 builds.
|||
||| @limitKind measured
||| @owner grizzle's regex automata (Grizzle.Regex.Automata includedIn)
||| @quantity explored search states
public export
inclusionMaxStates : Nat
inclusionMaxStates = 2048

||| Whether every text of the first pattern matches the second.
public export
data Inclusion : Type where
  Included : Inclusion
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| A text of the first the second does not match.
  NotIncluded : String -> Inclusion
=======
  ||| A text of the first the second does not match, as its code points in order.
  NotIncluded : List CodePoint -> Inclusion
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| A text of the first the second does not match, as its code points in order.
  NotIncluded : List CodePoint -> Inclusion
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| A text of the first the second does not match, as its code points in order.
  NotIncluded : List CodePoint -> Inclusion
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A text of the first the second does not match, as its code points in order.
  NotIncluded : List CodePoint -> Inclusion
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  InclusionUndecided : Inclusion

-- A state of the inclusion search: the left pattern's thread, the right pattern's subset state, the position.
public export
record Probe where
  constructor MkProbe
  thread : Thread
  subset : DfaState

public export
probeEq : Probe -> Probe -> Bool
probeEq a b =
  andB (threadCompare a.thread b.thread == EQ)
       (andB (contSetEq a.subset.conts b.subset.conts)
             (andB (a.subset.matched == b.subset.matched) (a.subset.atStart == b.subset.atStart)))

public export
memberProbe : Probe -> List Probe -> Bool
memberProbe _ [] = False
memberProbe p (q :: qs) = orB (probeEq p q) (memberProbe p qs)

||| Whether L(r) is within L(q): r's search thread against q's subset construction, which stops at
||| inclusionMaxStates distinct right-hand states.
public export
includedIn : Regex -> Regex -> Inclusion
includedIn Never _ = Included
includedIn r q =
  explore (S inclusionMaxStates) [] [(MkProbe Before (dfaStart dq), [])]
  where
    dq : Dfa
    dq = compileDfa q

    cps : List CodePoint
    cps = representatives (alphabetClasses [r, q])

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    successors : List Char -> Probe -> List (Probe, List Char)
    successors text x =
      concatMap (\c => let ch = chr (cast c) in
                       map (\t => (MkProbe t (dfaAdvance dq x.subset ch), ch :: text))
                           (advanceThread x.subset.atStart c x.thread)) cps

    enqueue : List Probe -> List (Probe, List Char) -> List (Probe, List Char) -> List (Probe, List Char)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    successors : List CodePoint -> Probe -> List (Probe, List CodePoint)
    successors text x =
      concatMap (\c => let ch = chr (cast c) in
                       map (\t => (MkProbe t (dfaAdvance dq x.subset ch), c :: text))
                           (advanceThread x.subset.atStart c x.thread)) cps

    enqueue : List Probe -> List (Probe, List CodePoint) -> List (Probe, List CodePoint) -> List (Probe, List CodePoint)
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
      if orB y.subset.matched (orB (memberProbe y seen) (anyOf (\e => probeEq (fst e) y) queue))
        then enqueue seen queue ys else enqueue seen (queue ++ [(y, t)]) ys

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    explore : Nat -> List Probe -> List (Probe, List Char) -> Inclusion
=======
    explore : Nat -> List Probe -> List (Probe, List CodePoint) -> Inclusion
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    explore : Nat -> List Probe -> List (Probe, List CodePoint) -> Inclusion
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    explore : Nat -> List Probe -> List (Probe, List CodePoint) -> Inclusion
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    explore : Nat -> List Probe -> List (Probe, List CodePoint) -> Inclusion
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    explore _ _ [] = Included
    explore Z _ (_ :: _) = InclusionUndecided
    explore (S f) seen ((p, text) :: queue) =
      let at = p.subset.atStart
          closed = map (\t => MkProbe t p.subset) (closeThread r at p.thread)
          -- A probe whose right-hand state has matched is included in every extension: nothing to explore.
          fresh = filter (\x => andB (not x.subset.matched) (not (memberProbe x seen))) closed
          seen' = fresh ++ seen
      in if anyOf (\x => andB (threadAccepts r at x.thread) (not (dfaAccepting dq x.subset))) closed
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



<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Which of two patterns alone matches a text.
public export
data OnlyIn = OnlyInFirst | OnlyInSecond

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
||| Whether two patterns have one language.
public export
data Equivalence : Type where
  SameLanguage : Equivalence
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| A text one matches and the other does not.
  Differ : String -> Equivalence
=======
  ||| A text one pattern matches and the other does not: which one, and the text's code points in order.
  Differ : OnlyIn -> List CodePoint -> Equivalence
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  ||| A text one pattern matches and the other does not: which one, and the text's code points in order.
  Differ : OnlyIn -> List CodePoint -> Equivalence
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| A text one pattern matches and the other does not: which one, and the text's code points in order.
  Differ : OnlyIn -> List CodePoint -> Equivalence
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| A text one pattern matches and the other does not: which one, and the text's code points in order.
  Differ : OnlyIn -> List CodePoint -> Equivalence
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  EquivalenceUndecided : Equivalence

public export
sameLanguage : Regex -> Regex -> Equivalence
sameLanguage r q = case includedIn r q of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  NotIncluded t => Differ t
  InclusionUndecided => EquivalenceUndecided
  Included => case includedIn q r of
    NotIncluded t => Differ t
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  NotIncluded t => Differ OnlyInFirst t
  InclusionUndecided => EquivalenceUndecided
  Included => case includedIn q r of
    NotIncluded t => Differ OnlyInSecond t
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
    InclusionUndecided => EquivalenceUndecided
    Included => SameLanguage
