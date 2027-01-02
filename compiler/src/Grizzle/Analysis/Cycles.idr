||| The dangerous cycles of the summary graph under a set of held locks.
|||
||| Architecture section 2.14; EDBT 2023, Theorem 6.4, with the refinement of `Grizzle.Analysis.SummaryGraph`
||| (every cycle of a schedule holds a counterflow edge between two write functions).
|||
||| A cycle may revisit programs and edges, so a dangerous closed walk exists exactly when some strongly
||| connected component of the graph holds, among its internal edges, a non-counterflow edge, a counterflow edge
||| between two write functions, and a dangerous site (an internal edge into a program followed by an internal
||| counterflow edge out of it, forming an adjacent-counterflow or ordered-counterflow pair): the walk enters the
||| site's pair, returns through the component, and detours through the other two edges.
|||
||| The graph is built through hubs, never edge by edge. Under the held locks the members of one access class with
||| one lock status are alike (a subclass); each program points to its subclasses' out-hubs (one per flow), each
||| out-hub to the in-hubs of the subclasses its class links to where the link survives the two statuses, and each
||| in-hub (one per flow and kind of source) to its members' programs. Non-counterflow links survive unconditionally
||| and share one precomputed unsplit out-hub / in-hub per class (`PreparedCycleGraph`), while counterflow links
||| group members by compact bitmasks of held targets and relevant whole-relation locks and run iterative Tarjan SCC
||| over dense vertex vectors.
module Grizzle.Analysis.Cycles

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.SummaryGraph

%default total

-- ===========================================================================================================
-- Bitwise and dense-graph Tarjan SCC primitives (pure, deterministic, no shared mutable state)
-- ===========================================================================================================

%foreign "scheme:bitwise-and"
prim__band : Integer -> Integer -> Integer

%foreign "scheme:bitwise-ior"
prim__bior : Integer -> Integer -> Integer

%foreign "scheme:bitwise-xor"
prim__bxor : Integer -> Integer -> Integer

%foreign "scheme:bitwise-arithmetic-shift-left"
prim__bshl : Integer -> Int -> Integer

%foreign "scheme:(lambda (u) '())"
prim__edgeNil : Int -> AnyPtr

%foreign "scheme:(lambda (u v rest) (cons (cons u v) rest))"
prim__edgeCons : Int -> Int -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (n edges) (if (fx<= n 0) (make-vector 1 0) (let ((adj (make-vector n '())) (disc (make-vector n -1)) (low (make-vector n 0)) (onst (make-vector n #f)) (comp (make-vector (fx+ n 1) -1)) (tstack '()) (timer 0) (cid 0)) (let loop ((es edges)) (when (pair? es) (let* ((e (car es)) (u (car e)) (v (cdr e))) (when (and (fx>= u 0) (fx< u n) (fx>= v 0) (fx< v n)) (vector-set! adj u (cons v (vector-ref adj u))))) (loop (cdr es)))) (let root-loop ((s 0)) (when (fx< s n) (when (fx= (vector-ref disc s) -1) (vector-set! disc s timer) (vector-set! low s timer) (set! timer (fx+ timer 1)) (vector-set! onst s #t) (set! tstack (cons s tstack)) (let dfs ((callstk (list (cons s (vector-ref adj s))))) (when (pair? callstk) (let* ((frame (car callstk)) (u (car frame)) (ns (cdr frame))) (if (pair? ns) (let ((v (car ns))) (set-cdr! frame (cdr ns)) (let ((dv (vector-ref disc v))) (cond ((fx= dv -1) (vector-set! disc v timer) (vector-set! low v timer) (set! timer (fx+ timer 1)) (vector-set! onst v #t) (set! tstack (cons v tstack)) (dfs (cons (cons v (vector-ref adj v)) callstk))) ((vector-ref onst v) (when (fx< dv (vector-ref low u)) (vector-set! low u dv)) (dfs callstk)) (else (dfs callstk))))) (begin (when (fx= (vector-ref low u) (vector-ref disc u)) (let pop () (let ((w (car tstack))) (set! tstack (cdr tstack)) (vector-set! onst w #f) (vector-set! comp w cid) (unless (fx= w u) (pop)))) (set! cid (fx+ cid 1))) (let ((rest (cdr callstk))) (when (pair? rest) (let* ((p (caar rest)) (lu (vector-ref low u))) (when (fx< lu (vector-ref low p)) (vector-set! low p lu)))) (dfs rest)))))))) (root-loop (fx+ s 1)))) (let ((last (fx- cid 1))) (let rev ((i 0)) (when (fx< i n) (vector-set! comp i (fx- last (vector-ref comp i))) (rev (fx+ i 1))))) (vector-set! comp n cid) comp)))"
prim__tarjanCompVec : Int -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (v i) (vector-ref v i))"
prim__vecRef : AnyPtr -> Int -> Int

%foreign "scheme:(lambda (x) '())"
prim__rawNil : Int -> AnyPtr

%foreign "scheme:(lambda (a r) (cons a r))"
prim__rawConsInt : Int -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (a b r) (cons (cons a b) r))"
prim__rawConsPairInt : Int -> Int -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (a b r) (cons (cons a b) r))"
prim__rawConsPairBig : Integer -> Integer -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (h p sr lat r) (cons (vector h p sr lat) r))"
prim__rawConsNcIn : Int -> Int -> Int -> Int -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (cid tsIds cg relIdx pmp r) (cons (vector cid tsIds cg relIdx pmp) r))"
prim__rawConsCfCls : Int -> AnyPtr -> Int -> Int -> AnyPtr -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (fc tc sr ws wc be pairs r) (cons (vector fc tc sr ws wc be pairs) r))"
prim__rawConsCfLnk : Int -> Int -> Int -> Int -> Int -> Int -> AnyPtr -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (p at et aw ew r) (cons (vector p at et aw ew) r))"
prim__rawConsProgMask : Int -> Integer -> Integer -> Integer -> Integer -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (ri mk r) (cons (cons ri mk) r))"
prim__rawConsRelMask : Int -> Integer -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (s) (vector-ref s 0))"
prim__stDangerous : AnyPtr -> Int

%foreign "scheme:(lambda (s p) (vector-ref (vector-ref s 1) p))"
prim__stComp : AnyPtr -> Int -> Int

%foreign "scheme:(lambda (s p) (vector-ref (vector-ref s 2) p))"
prim__stCfIn : AnyPtr -> Int -> Int

%foreign "scheme:(lambda (s p) (vector-ref (vector-ref s 3) p))"
prim__stNcRead : AnyPtr -> Int -> Int

%foreign "scheme:(lambda (s p) (vector-ref (vector-ref s 4) p))"
prim__stNcLatest : AnyPtr -> Int -> Int

%foreign "scheme:(lambda (s p) (vector-ref (vector-ref s 5) p))"
prim__stCfOut : AnyPtr -> Int -> Int

%foreign "scheme:(lambda (s c) (vector-ref (vector-ref s 6) c))"
prim__stHasNc : AnyPtr -> Int -> Int

%foreign "scheme:(lambda (s c) (vector-ref (vector-ref s 7) c))"
prim__stHasSite : AnyPtr -> Int -> Int

%foreign "scheme:(lambda (s c) (vector-ref (vector-ref s 8) c))"
prim__stHasWcf : AnyPtr -> Int -> Int

%foreign "scheme:(lambda (x) (fxarithmetic-shift-right x 1))"
prim__ashr1 : Int -> Int

%foreign "scheme:(lambda (x) (fxand x 1))"
prim__fxand1 : Int -> Int

%foreign "scheme:(lambda (progCount maxClassId numRels baseNextHub baseEdges ncLinksRaw ncInsRaw cfClassesRaw cfLinksRaw progMasks relMasks hasExcl) (let* ((anyTgt (make-vector (fxmax 1 progCount) 0)) (exclTgt (make-vector (fxmax 1 progCount) 0)) (anyW (make-vector (fxmax 1 progCount) 0)) (exclW (make-vector (fxmax 1 progCount) 0)) (relMaskVec (if (fx= hasExcl 1) (make-vector (fxmax 1 numRels) 0) #f)) (subsVec (make-vector (fx+ (fxmax 0 maxClassId) 1) '()))) (let loop ((pm progMasks)) (when (pair? pm) (let* ((v (car pm)) (p (vector-ref v 0))) (when (and (fx>= p 0) (fx< p progCount)) (vector-set! anyTgt p (vector-ref v 1)) (vector-set! exclTgt p (vector-ref v 2)) (vector-set! anyW p (vector-ref v 3)) (vector-set! exclW p (vector-ref v 4)))) (loop (cdr pm)))) (when (fx= hasExcl 1) (let loop ((rm relMasks)) (when (pair? rm) (let* ((pr (car rm)) (ri (car pr))) (when (and (fx>= ri 0) (fx< ri numRels)) (vector-set! relMaskVec ri (cdr pr)))) (loop (cdr rm))))) (let cloop ((cs cfClassesRaw)) (when (pair? cs) (let* ((c (car cs)) (cid (vector-ref c 0)) (tsIds (vector-ref c 1)) (canGlob (vector-ref c 2)) (relIdx (vector-ref c 3)) (pmp (vector-ref c 4)) (rMask (if (and (fx= hasExcl 1) (fx= canGlob 1) (fx>= relIdx 0)) (vector-ref relMaskVec relIdx) 0)) (useGlob (not (= rMask 0)))) (if (null? pmp) (vector-set! subsVec cid '()) (if (null? (cdr pmp)) (let* ((pr (car pmp)) (p (car pr)) (at (vector-ref anyTgt p)) (et (vector-ref exclTgt p))) (let tloop ((ts tsIds) (i 0) (as 0) (es 0)) (if (pair? ts) (let ((tid (car ts))) (if (bitwise-bit-set? at tid) (let ((bit (bitwise-arithmetic-shift-left 1 i))) (tloop (cdr ts) (fx+ i 1) (bitwise-ior as bit) (if (bitwise-bit-set? et tid) (bitwise-ior es bit) es))) (tloop (cdr ts) (fx+ i 1) as es))) (let ((aw (if useGlob (bitwise-and (vector-ref anyW p) rMask) 0)) (ew (if useGlob (bitwise-and (vector-ref exclW p) rMask) 0))) (vector-set! subsVec cid (list (vector 0 as es aw ew pmp))))))) (let ((groups '()) (gcnt 0)) (let ploop ((ps pmp)) (when (pair? ps) (let* ((pr (car ps)) (p (car pr)) (at (vector-ref anyTgt p)) (et (vector-ref exclTgt p))) (let tloop ((ts tsIds) (i 0) (as 0) (es 0)) (if (pair? ts) (let ((tid (car ts))) (if (bitwise-bit-set? at tid) (let ((bit (bitwise-arithmetic-shift-left 1 i))) (tloop (cdr ts) (fx+ i 1) (bitwise-ior as bit) (if (bitwise-bit-set? et tid) (bitwise-ior es bit) es))) (tloop (cdr ts) (fx+ i 1) as es))) (let ((aw (if useGlob (bitwise-and (vector-ref anyW p) rMask) 0)) (ew (if useGlob (bitwise-and (vector-ref exclW p) rMask) 0))) (let gloop ((gs groups)) (if (pair? gs) (let ((g (car gs))) (if (and (= (vector-ref g 1) as) (= (vector-ref g 2) es) (= (vector-ref g 3) aw) (= (vector-ref g 4) ew)) (vector-set! g 5 (cons pr (vector-ref g 5))) (gloop (cdr gs)))) (begin (set! groups (cons (vector gcnt as es aw ew (list pr)) groups)) (set! gcnt (fx+ gcnt 1))))))))) (ploop (cdr ps)))) (vector-set! subsVec cid groups))))) (cloop (cdr cs)))) (let ((nextHub baseNextHub) (edges baseEdges) (cfOutMap (make-eq-hashtable)) (cfInMap (make-eq-hashtable)) (cfWcfLinks '()) (cfIns '()) (cfOuts '())) (define (get-cf-out cid sub) (let* ((k (fx+ (fxarithmetic-shift-left cid 20) (vector-ref sub 0))) (found (hashtable-ref cfOutMap k -1))) (if (fx>= found 0) found (let ((hb nextHub)) (set! nextHub (fx+ hb 1)) (hashtable-set! cfOutMap k hb) (let loop ((ps (vector-ref sub 5))) (when (pair? ps) (let* ((pr (car ps)) (p (car pr)) (pos (cdr pr))) (set! edges (cons (cons p hb) edges)) (set! cfOuts (cons (vector hb pos p) cfOuts))) (loop (cdr ps)))) hb)))) (define (get-cf-in cid sub sr ws) (let* ((k (fx+ (fxarithmetic-shift-left (fx+ (fxarithmetic-shift-left cid 20) (vector-ref sub 0)) 2) (fx+ (fx* sr 2) ws))) (found (hashtable-ref cfInMap k -1))) (if (fx>= found 0) found (let ((hb nextHub)) (set! nextHub (fx+ hb 1)) (hashtable-set! cfInMap k hb) (let loop ((ps (vector-ref sub 5))) (when (pair? ps) (let ((q (caar ps))) (set! edges (cons (cons hb q) edges)) (set! cfIns (cons (cons hb q) cfIns))) (loop (cdr ps)))) hb)))) (define (survives a b be pairs) (let ((aa (vector-ref a 1)) (ae (vector-ref a 2)) (ba (vector-ref b 1)) (be2 (vector-ref b 2))) (let loop ((ps pairs)) (if (pair? ps) (let* ((pr (car ps)) (fm (car pr)) (tm (cdr pr))) (if (and (= (bitwise-and aa fm) fm) (= (bitwise-and ba tm) tm) (or (= (bitwise-and ae fm) fm) (= (bitwise-and be2 tm) tm))) #f (loop (cdr ps)))) (let ((aaw (vector-ref a 3)) (aew (vector-ref a 4)) (baw (vector-ref b 3)) (bew (vector-ref b 4))) (if (fx= be 1) (= (bitwise-ior (bitwise-and aew baw) (bitwise-and bew aaw)) 0) (let ((sha (bitwise-xor aaw aew)) (shb (bitwise-xor baw bew))) (= (bitwise-ior (bitwise-and aew shb) (bitwise-and bew sha)) 0)))))))) (let lloop ((ls cfLinksRaw)) (when (pair? ls) (let* ((l (car ls)) (fc (vector-ref l 0)) (tc (vector-ref l 1)) (sr (vector-ref l 2)) (ws (vector-ref l 3)) (wc (vector-ref l 4)) (be (vector-ref l 5)) (pairs (vector-ref l 6)) (froms (vector-ref subsVec fc)) (tos (vector-ref subsVec tc))) (let floop ((fs froms)) (when (pair? fs) (let ((a (car fs))) (let tloop ((ts tos)) (when (pair? ts) (let ((b (car ts))) (when (survives a b be pairs) (let ((o (get-cf-out fc a)) (i (get-cf-in tc b sr ws))) (set! edges (cons (cons o i) edges)) (when (fx= wc 1) (set! cfWcfLinks (cons (cons o i) cfWcfLinks)))))) (tloop (cdr ts))))) (floop (cdr fs))))) (lloop (cdr ls)))) (let* ((n nextHub) (adj (make-vector (fxmax 1 n) '())) (disc (make-vector (fxmax 1 n) -1)) (low (make-vector (fxmax 1 n) 0)) (onst (make-vector (fxmax 1 n) #f)) (comp (make-vector (fx+ (fxmax 1 n) 1) -1)) (tstack '()) (timer 0) (cid 0)) (when (fx> n 0) (let loop ((es edges)) (when (pair? es) (let* ((e (car es)) (u (car e)) (v (cdr e))) (when (and (fx>= u 0) (fx< u n) (fx>= v 0) (fx< v n)) (vector-set! adj u (cons v (vector-ref adj u))))) (loop (cdr es)))) (let root-loop ((s 0)) (when (fx< s n) (when (fx= (vector-ref disc s) -1) (vector-set! disc s timer) (vector-set! low s timer) (set! timer (fx+ timer 1)) (vector-set! onst s #t) (set! tstack (cons s tstack)) (let dfs ((callstk (list (cons s (vector-ref adj s))))) (when (pair? callstk) (let* ((frame (car callstk)) (u (car frame)) (ns (cdr frame))) (if (pair? ns) (let ((v (car ns))) (set-cdr! frame (cdr ns)) (let ((dv (vector-ref disc v))) (cond ((fx= dv -1) (vector-set! disc v timer) (vector-set! low v timer) (set! timer (fx+ timer 1)) (vector-set! onst v #t) (set! tstack (cons v tstack)) (dfs (cons (cons v (vector-ref adj v)) callstk))) ((vector-ref onst v) (when (fx< dv (vector-ref low u)) (vector-set! low u dv)) (dfs callstk)) (else (dfs callstk))))) (begin (when (fx= (vector-ref low u) (vector-ref disc u)) (let pop () (let ((w (car tstack))) (set! tstack (cdr tstack)) (vector-set! onst w #f) (vector-set! comp w cid) (unless (fx= w u) (pop)))) (set! cid (fx+ cid 1))) (let ((rest (cdr callstk))) (when (pair? rest) (let* ((p (caar rest)) (lu (vector-ref low u))) (when (fx< lu (vector-ref low p)) (vector-set! low p lu)))) (dfs rest)))))))) (root-loop (fx+ s 1)))) (let ((last (fx- cid 1))) (let rev ((i 0)) (when (fx< i n) (vector-set! comp i (fx- last (vector-ref comp i))) (rev (fx+ i 1)))))) (let* ((nc (fxmax 1 cid)) (hasNc (make-vector nc 0)) (hasWcf (make-vector nc 0)) (hasSite (make-vector nc 0)) (cfIn (make-vector (fxmax 1 progCount) 0)) (ncRead (make-vector (fxmax 1 progCount) 0)) (ncLatest (make-vector (fxmax 1 progCount) -1)) (cfOut (make-vector (fxmax 1 progCount) -1)) (dangerous 0)) (let loop ((ls ncLinksRaw)) (when (pair? ls) (let* ((e (car ls)) (cu (vector-ref comp (car e)))) (when (fx= cu (vector-ref comp (cdr e))) (vector-set! hasNc cu 1))) (loop (cdr ls)))) (let loop ((ls cfWcfLinks)) (when (pair? ls) (let* ((e (car ls)) (cu (vector-ref comp (car e)))) (when (fx= cu (vector-ref comp (cdr e))) (vector-set! hasWcf cu 1))) (loop (cdr ls)))) (let loop ((ls ncInsRaw)) (when (pair? ls) (let* ((r (car ls)) (hb (vector-ref r 0)) (p (vector-ref r 1))) (when (fx= (vector-ref comp hb) (vector-ref comp p)) (when (fx= (vector-ref r 2) 1) (vector-set! ncRead p 1)) (let ((lat (vector-ref r 3))) (when (fx> lat (vector-ref ncLatest p)) (vector-set! ncLatest p lat))))) (loop (cdr ls)))) (let loop ((ls cfIns)) (when (pair? ls) (let* ((r (car ls)) (hb (car r)) (p (cdr r))) (when (fx= (vector-ref comp hb) (vector-ref comp p)) (vector-set! cfIn p 1))) (loop (cdr ls)))) (let loop ((ls cfOuts)) (when (pair? ls) (let* ((r (car ls)) (hb (vector-ref r 0)) (pos (vector-ref r 1)) (p (vector-ref r 2))) (when (fx= (vector-ref comp p) (vector-ref comp hb)) (let ((cur (vector-ref cfOut p))) (when (or (fx< cur 0) (fx< pos cur)) (vector-set! cfOut p pos))))) (loop (cdr ls)))) (let loop ((p 0)) (when (fx< p progCount) (let ((out (vector-ref cfOut p))) (when (and (fx>= out 0) (or (fx= (vector-ref cfIn p) 1) (fx= (vector-ref ncRead p) 1) (let ((lat (vector-ref ncLatest p))) (and (fx>= lat 0) (fx<= (fx+ (fx* out 2) 1) lat))))) (let ((cp (vector-ref comp p))) (vector-set! hasSite cp 1) (when (and (fx= (vector-ref hasNc cp) 1) (fx= (vector-ref hasWcf cp) 1)) (set! dangerous 1))))) (loop (fx+ p 1)))) (vector dangerous comp cfIn ncRead ncLatest cfOut hasNc hasSite hasWcf))))))"
prim__evalCycleFast : Int -> Int -> Int -> Int -> AnyPtr -> AnyPtr -> AnyPtr -> AnyPtr -> AnyPtr -> AnyPtr -> AnyPtr -> Int -> AnyPtr

-- ===========================================================================================================
-- Subclasses and hubs
-- ===========================================================================================================

||| The members of one class with one lock status and whole-relation lock signature (empty for reads and pre-lock accesses).
public export
record Subclass where
  constructor MkSubclass
  ofClass : AccessClass
  status : List TargetMode
  wholeHeld : List (RelRef, LockMode)
  subMembers : List (Nat, Effect)

record TargetOrd where
  constructor MkTargetOrd
  unTargetOrd : LockTarget

Eq TargetOrd where
  MkTargetOrd a == MkTargetOrd b = a == b

Ord TargetOrd where
  compare (MkTargetOrd (GroupAt g1 k1)) (MkTargetOrd (GroupAt g2 k2)) =
    case compare g1 g2 of { EQ => compare k1 k2; o => o }
  compare (MkTargetOrd (GroupAt _ _)) (MkTargetOrd (RelationLock _)) = LT
  compare (MkTargetOrd (RelationLock _)) (MkTargetOrd (GroupAt _ _)) = GT
  compare (MkTargetOrd (RelationLock r1)) (MkTargetOrd (RelationLock r2)) = compare r1 r2

-- Flat 4-integer subclass signature with one static Ord dictionary (avoids nested Pair Ord dictionary allocation).
record SubMask where
  constructor MkSubMask
  smAnySt : Integer
  smExclSt : Integer
  smAnyW : Integer
  smExclW : Integer

Eq SubMask where
  a == b = a.smAnySt == b.smAnySt && a.smExclSt == b.smExclSt && a.smAnyW == b.smAnyW && a.smExclW == b.smExclW

Ord SubMask where
  compare a b =
    case compare a.smAnySt b.smAnySt of
      EQ => case compare a.smExclSt b.smExclSt of
        EQ => case compare a.smAnyW b.smAnyW of
          EQ => compare a.smExclW b.smExclW
          o => o
        o => o
      o => o

strongerMode : LockMode -> LockMode -> LockMode
strongerMode ExclusiveLock _ = ExclusiveLock
strongerMode _ ExclusiveLock = ExclusiveLock
strongerMode SharedLock SharedLock = SharedLock

record HoldingsIndex where
  constructor MkHoldingsIndex
  heldByProg : TotalMap Nat (TotalMap TargetOrd LockMode)
  wholeMasks : TotalMap Nat (Integer, Integer) -- (anyWholeMask, exclWholeMask)
  hasExclWhole : Bool

indexHoldings : Holdings -> HoldingsIndex
indexHoldings h =
  let entries = mapToList h.held
      exclRels = foldl (\m, (_, xs) =>
                   foldl (\acc, x => case (x.heldMode, x.target) of
                     (ExclusiveLock, RelationLock r) => insertMap r () acc
                     _ => acc) m xs) emptyMap entries
      hasExcl = mapSize exclRels > 0
      relBit = fst (foldl (\(m, b), (r, _) => (insertMap r (prim__bshl 1 b) m, b + 1)) (emptyMap, the Int 0) (mapToList exclRels))
      (hMap, wMap) = foldl (addProg hasExcl relBit) (emptyMap, emptyMap) entries
   in MkHoldingsIndex hMap wMap hasExcl
  where
    addProg : Bool -> TotalMap RelRef Integer
           -> (TotalMap Nat (TotalMap TargetOrd LockMode), TotalMap Nat (Integer, Integer))
           -> (Nat, List Held)
           -> (TotalMap Nat (TotalMap TargetOrd LockMode), TotalMap Nat (Integer, Integer))
    addProg hasExcl relBit (hm, wm) (p, xs) =
      let (pm, anyW, exclW) = foldl (\(m, aw, ew), x =>
            let m' = insertWithMap strongerMode (MkTargetOrd x.target) x.heldMode m
             in case (hasExcl, x.target) of
                  (True, RelationLock r) => case lookupMap r relBit of
                    Found bit =>
                      let aw' = prim__bior aw bit
                          ew' = case x.heldMode of { ExclusiveLock => prim__bior ew bit; SharedLock => ew }
                       in (m', aw', ew')
                    Missing => (m', aw, ew)
                  _ => (m', aw, ew)) (emptyMap, the Integer 0, the Integer 0) xs
          wm' = if anyW == 0 then wm else insertMap p (anyW, exclW) wm
       in (insertMap p pm hm, wm')

-- ===========================================================================================================
-- Components and sites
-- ===========================================================================================================

||| The latest non-counterflow edge into a program (its statement, and whether that statement writes), if any.
data LatestIn : Type where
  NoNcIn : LatestIn
  NcInAt : (pos : Nat) -> (writes : Bool) -> LatestIn

||| The earliest counterflow edge out of a program (its statement), if any.
data EarliestOut : Type where
  NoCfOut : EarliestOut
  CfOutAt : (pos : Nat) -> EarliestOut

||| What one program sees of its internal edges: a counterflow edge in, a non-counterflow edge in from a read,
||| the non-counterflow edge in at its latest statement (writing or not), and the earliest counterflow edge out.
record Site where
  constructor MkSite
  cfIn : Bool
  ncInRead : Bool
  ncInLatest : LatestIn
  cfOutEarliest : EarliestOut

||| The site of a program with no internal edge (every site starts from it, its edges added one by one).
noEdges : Site
noEdges = MkSite False False NoNcIn NoCfOut

later : (Nat, Bool) -> (Nat, Bool) -> Bool
later (p, w) (q, v) = orB (p > q) (andB (p == q) (andB w (not v)))

keepLater : LatestIn -> Nat -> Bool -> LatestIn
keepLater NoNcIn p w = NcInAt p w
keepLater (NcInAt q v) p w = if later (p, w) (q, v) then NcInAt p w else NcInAt q v

earliestOut : EarliestOut -> Nat -> EarliestOut
earliestOut NoCfOut p = CfOutAt p
earliestOut (CfOutAt x) p = CfOutAt (min x p)

withNcIn : Bool -> Nat -> Bool -> Site -> Site
withNcIn srcRead pos writes s =
  let s1 = if srcRead then { ncInRead := True } s else s
   in { ncInLatest := keepLater s1.ncInLatest pos writes } s1

withCfIn : Site -> Site
withCfIn s = { cfIn := True } s

withCfOut : Nat -> Site -> Site
withCfOut pos s = { cfOutEarliest := earliestOut s.cfOutEarliest pos } s

||| The dangerous pair at a program (Theorem 6.4): a counterflow edge out preceded by a counterflow edge in
||| (adjacent), or by a non-counterflow edge in from a read, or by a non-counterflow edge in at a later statement
||| than the counterflow edge out leaves from (ordered). At the same statement the pair is ordered when that
||| statement writes: it waits on a row lock of its target and EvalPlanQual re-reads the target row at the commit it
||| waited for, while every other relation it reads (a join, a subquery) keeps the statement's snapshot, taken
||| before that commit (RB-11-2, reproduced on PostgreSQL 19: an `UPDATE .. FROM` applied a joined row the commit
||| it waited for had changed). A statement that only reads makes all its accesses at one snapshot, and its
||| in-edge's commit then precedes its out-edge's (sound and kept out).
siteDanger : Site -> Bool
siteDanger (MkSite cfin ncread nclatest cfout) = case cfout of
  NoCfOut => False
  CfOutAt out =>
    if orB cfin ncread then True
    else case nclatest of
      NoNcIn => False
      NcInAt q writes => orB (out < q) (andB (out == q) writes)

||| A link between two subclasses that survives their statuses, with the hubs it joins.
public export
record SubLink where
  constructor MkSubLink
  linkFrom : Subclass
  linkTo : Subclass
  counter : Bool
  ||| Whether the link's source is a read as its target sees it (`ClassLink.sourceReads`).
  sourceReads : Bool
  ||| A counterflow link's serializers (none for a non-counterflow one).
  subSerializers : List SerializerAt
  fromHub : Nat
  toHub : Nat

||| A dangerous closed walk, as what makes it: its component's programs, the program where its dangerous pair
||| meets, and every counterflow link between write functions inside the component (the links a lock plan must
||| break there).
public export
record DangerousCycle where
  constructor MkDangerousCycle
  component : List Nat
  site : Nat
  writerLinks : NonEmpty SubLink

-- ===========================================================================================================
-- Holdings-invariant precomputation (`PreparedCycleGraph`), built once per `SummaryGraph`
-- ===========================================================================================================

record NcInRec where
  constructor MkNcInRec
  hub : Int
  srcRead : Bool
  pos : Nat
  writes : Bool
  prog : Nat

record CfInRec where
  constructor MkCfInRec
  hub : Int
  prog : Nat

record CfOutRec where
  constructor MkCfOutRec
  hub : Int
  pos : Nat
  prog : Nat

record CompiledSer where
  constructor MkCompiledSer
  bothExcl : Bool
  pairs : List (Integer, Integer)

compileSerializers : List SerializerAt -> CompiledSer
compileSerializers ss = MkCompiledSer (hasKeyedSerializer ss) (map one ss)
  where
    maskOf : NonEmpty (Nat, LockTarget) -> Integer
    maskOf ne = foldl (\acc, (i, _) => prim__bior acc (prim__bshl 1 (cast i))) 0 (neToList ne)
    one : SerializerAt -> (Integer, Integer)
    one s = (maskOf s.fromTargets, maskOf s.toTargets)

record PreppedCfClass where
  constructor MkPreppedCfClass
  cls : AccessClass
  ts : List LockTarget
  canGlobal : Bool
  progMinPos : List (Nat, Nat) -- unique programs with their minimum statement pos

record PreppedCfLink where
  constructor MkPreppedCfLink
  fromClass : AccessClass
  toClass : AccessClass
  srcRead : Bool
  writerSrc : Bool
  writerCf : Bool
  compiled : CompiledSer
  serializers : List SerializerAt

-- Post-lock-point non-read programs grouped by relation, for computing `relRelevantMasks` in O(unique pairs).
record RelProgs where
  constructor MkRelProgs
  rel : RelRef
  progs : List Nat

||| Holdings-invariant part of a summary graph's hub graph: all non-counterflow hubs/edges/members, all counterflow
||| classes pre-collapsed by unique program, and all compiled counterflow link serializer bitmasks.
export
record PreparedCycleGraph where
  constructor MkPreparedCycleGraph
  programCount : Nat
  maxClassId : Int
  numRels : Int
  baseNextHub : Int
  baseEdges : AnyPtr
  ncLinks : List (Int, Int)
  ncIns : List NcInRec
  relProgs : List RelProgs
  relProgsIdx : List (Int, List Nat)
  targetIds : TotalMap TargetOrd Int
  ncLinksRaw : AnyPtr
  ncInsRaw : AnyPtr
  cfClassesRaw : AnyPtr
  cfLinksRaw : AnyPtr
  cfClasses : List PreppedCfClass
  cfLinks : List PreppedCfLink

boolInt : Bool -> Int
boolInt True = 1
boolInt False = 0

ncMembersMax : List (Nat, Effect) -> List (Nat, Nat, Bool)
ncMembersMax ms =
  map (\(p, (pos, w)) => (p, pos, w))
      (mapToList (foldl (\m, (p, e) => insertWithMap keepMax p (e.pos, e.stmtWrites) m) emptyMap ms))
  where
    keepMax : (Nat, Bool) -> (Nat, Bool) -> (Nat, Bool)
    keepMax a b = if later a b then a else b

uniqueProgIds : List (Nat, Effect) -> List Nat
uniqueProgIds ms = mapKeys (foldl (\m, (p, _) => insertMap p () m) emptyMap ms)

record NcState where
  constructor MkNcState
  nextHub : Int
  edges : AnyPtr
  ncOutMap : TotalMap Int Int
  ncInMap : TotalMap Int Int -- key = classId * 4 + srcRead * 2 + writerSrc
  ncLinks : List (Int, Int)
  ncIns : List NcInRec

export
prepareCycleGraph : SummaryGraph -> PreparedCycleGraph
prepareCycleGraph g =
  let initNc = MkNcState (cast g.programCount) (prim__edgeNil 0) emptyMap emptyMap [] []
      (ncSt, cfClassIds, cfLsRev) = foldl stepLink (initNc, emptyMap, []) g.links
      cfLs = reverse cfLsRev
      maxCid = foldl (\mx, c => max mx (cast c.classId)) (the Int 0) g.classes
      cfCs = foldl (\acc, c =>
               if memberMap c.classId cfClassIds
                 then
                   let byP = mapToList (foldl (\m, (p, e) => insertWithMap min p e.pos m) emptyMap c.members)
                    in MkPreppedCfClass c (targets c) (andB (not c.fromRead) (isAfterLockPoint c.lockable)) byP :: acc
                 else acc) [] g.classes
      byRelProgs = foldl (\m, c =>
                     if andB (not c.fromRead) (isAfterLockPoint c.lockable)
                       then
                         let cur = case lookupMap c.sample.rel m of { Found s => s; Missing => emptyMap }
                             cur' = foldl (\s, (p, _) => insertMap p () s) cur c.members
                          in insertMap c.sample.rel cur' m
                       else m) emptyMap g.classes
      rps = map (\(r, pm) => MkRelProgs r (mapKeys pm)) (mapToList byRelProgs)
      (relIdxMap, rpsIdx, numRels) = indexRels 0 emptyMap [] rps
      tIds = fst (foldl (\st, pc => foldl addTgt st pc.ts) (emptyMap, the Int 0) cfCs)
      ncLinksR = foldl (\acc, (u, v) => prim__rawConsPairInt u v acc) (prim__rawNil 0) ncSt.ncLinks
      ncInsR = foldl (\acc, r => prim__rawConsNcIn r.hub (cast r.prog) (boolInt r.srcRead) (cast r.pos * 2 + boolInt r.writes) acc) (prim__rawNil 0) ncSt.ncIns
      cfClsR = foldl (\acc, pc =>
                 let tsRaw = foldr (\t, r => case lookupMap (MkTargetOrd t) tIds of
                                               Found tid => prim__rawConsInt tid r
                                               Missing => r) (prim__rawNil 0) pc.ts
                     rIdx = case lookupMap pc.cls.sample.rel relIdxMap of { Found i => i; Missing => -1 }
                     pmpRaw = foldl (\r, (p, pos) => prim__rawConsPairInt (cast p) (cast pos) r) (prim__rawNil 0) pc.progMinPos
                  in prim__rawConsCfCls (cast pc.cls.classId) tsRaw (boolInt pc.canGlobal) rIdx pmpRaw acc) (prim__rawNil 0) cfCs
      cfLnkR = foldl (\acc, l =>
                 let pairsRaw = foldl (\r, (fm, tm) => prim__rawConsPairBig fm tm r) (prim__rawNil 0) l.compiled.pairs
                  in prim__rawConsCfLnk (cast l.fromClass.classId) (cast l.toClass.classId)
                       (boolInt l.srcRead) (boolInt l.writerSrc) (boolInt l.writerCf)
                       (boolInt l.compiled.bothExcl) pairsRaw acc) (prim__rawNil 0) cfLs
   in MkPreparedCycleGraph g.programCount maxCid numRels ncSt.nextHub ncSt.edges ncSt.ncLinks ncSt.ncIns rps rpsIdx tIds ncLinksR ncInsR cfClsR cfLnkR cfCs cfLs
  where
    indexRels : Int -> TotalMap RelRef Int -> List (Int, List Nat) -> List RelProgs -> (TotalMap RelRef Int, List (Int, List Nat), Int)
    indexRels idx m acc [] = (m, reverse acc, idx)
    indexRels idx m acc (rp :: rest) = indexRels (idx + 1) (insertMap rp.rel idx m) ((idx, rp.progs) :: acc) rest

    addTgt : (TotalMap TargetOrd Int, Int) -> LockTarget -> (TotalMap TargetOrd Int, Int)
    addTgt st@(m, next) t =
      let k = MkTargetOrd t in
      case lookupMap k m of
        Found _ => st
        Missing => (insertMap k next m, next + 1)
    getNcOut : AccessClass -> NcState -> (Int, NcState)
    getNcOut c st =
      let k : Int = cast c.classId
       in case lookupMap k st.ncOutMap of
            Found hb => (hb, st)
            Missing =>
              let hb = st.nextHub
                  es' = foldl (\acc, p => prim__edgeCons (cast p) hb acc) st.edges (uniqueProgIds c.members)
               in (hb, { nextHub := hb + 1, edges := es', ncOutMap := insertMap k hb st.ncOutMap } st)

    getNcIn : AccessClass -> Bool -> Bool -> NcState -> (Int, NcState)
    getNcIn c srcRead writerSrc st =
      let k : Int = cast c.classId * 4 + boolInt srcRead * 2 + boolInt writerSrc
       in case lookupMap k st.ncInMap of
            Found hb => (hb, st)
            Missing =>
              let hb = st.nextHub
                  ms = ncMembersMax c.members
                  es' = foldl (\acc, (q, _, _) => prim__edgeCons hb (cast q) acc) st.edges ms
                  ins' = foldl (\acc, (q, pos, w) => MkNcInRec hb srcRead pos w q :: acc) st.ncIns ms
               in (hb, { nextHub := hb + 1, edges := es', ncInMap := insertMap k hb st.ncInMap, ncIns := ins' } st)

    stepLink : (NcState, TotalMap Nat (), List PreppedCfLink) -> ClassLink -> (NcState, TotalMap Nat (), List PreppedCfLink)
    stepLink (ncSt, cfSet, cfAcc) l = case l.linkFlow of
      NonCounterflowLink =>
        let (o, s1) = getNcOut l.fromClass ncSt
            (i, s2) = getNcIn l.toClass l.sourceReads (not l.fromClass.fromRead) s1
            s3 = { edges := prim__edgeCons o i s2.edges, ncLinks := (o, i) :: s2.ncLinks } s2
         in (s3, cfSet, cfAcc)
      CounterflowLink ss =>
        let cfSet' = insertMap l.fromClass.classId () (insertMap l.toClass.classId () cfSet)
            wSrc = not l.fromClass.fromRead
            wCf = andB wSrc (not l.toClass.fromRead)
            pl = MkPreppedCfLink l.fromClass l.toClass l.sourceReads wSrc wCf (compileSerializers ss) ss
         in (ncSt, cfSet', pl :: cfAcc)

-- ===========================================================================================================
-- Fast holdings-dependent counterflow expansion + Tarjan SCC
-- ===========================================================================================================

record FastSub where
  constructor MkFastSub
  subIdx : Int
  ofClass : AccessClass
  anySt : Integer
  exclSt : Integer
  anyW : Integer
  exclW : Integer
  progMinPos : List (Nat, Nat)

statusMasksFor : TotalMap TargetOrd LockMode -> List LockTarget -> (Integer, Integer)
statusMasksFor pm ts = go 0 0 0 ts
  where
    go : Int -> Integer -> Integer -> List LockTarget -> (Integer, Integer)
    go _ aw ew [] = (aw, ew)
    go i aw ew (t :: rest) = case lookupMap (MkTargetOrd t) pm of
      Missing => go (i + 1) aw ew rest
      Found SharedLock => go (i + 1) (prim__bior aw (prim__bshl 1 i)) ew rest
      Found ExclusiveLock =>
        let bit = prim__bshl 1 i
         in go (i + 1) (prim__bior aw bit) (prim__bior ew bit) rest

fastSubclassesOf : HoldingsIndex -> TotalMap RelRef Integer -> PreppedCfClass -> List FastSub
fastSubclassesOf hi relMasks pc =
  let rMask = case lookupMap pc.cls.sample.rel relMasks of { Found mk => mk; Missing => 0 }
      useGlobal = andB pc.canGlobal (rMask /= 0)
      grouped = mapToList (foldl (addOne useGlobal rMask) emptyMap pc.progMinPos)
   in number 0 grouped
  where
    addOne : Bool -> Integer -> TotalMap SubMask (List (Nat, Nat)) -> (Nat, Nat) -> TotalMap SubMask (List (Nat, Nat))
    addOne useGlobal rMask m pair@(p, _) =
      let (as, es) = case lookupMap p hi.heldByProg of
                       Found pm => statusMasksFor pm pc.ts
                       Missing => (0, 0)
          (aw, ew) = if useGlobal
                       then case lookupMap p hi.wholeMasks of
                         Found (a, e) => (prim__band a rMask, prim__band e rMask)
                         Missing => (0, 0)
                       else (0, 0)
       in insertWithMap (++) (MkSubMask as es aw ew) [pair] m

    number : Int -> List (SubMask, List (Nat, Nat)) -> List FastSub
    number _ [] = []
    number idx ((MkSubMask as es aw ew, ps) :: rest) =
      MkFastSub idx pc.cls as es aw ew ps :: number (idx + 1) rest

fastSurvives : FastSub -> FastSub -> CompiledSer -> Bool
fastSurvives a b cs =
  if any (\(fm, tm) =>
       prim__band a.anySt fm == fm
       && prim__band b.anySt tm == tm
       && (prim__band a.exclSt fm == fm || prim__band b.exclSt tm == tm)) cs.pairs
    then False
    else
      let globalSer =
            if cs.bothExcl
              then (prim__bior (prim__band a.exclW b.anyW) (prim__band b.exclW a.anyW)) /= 0
              else
                let shA = prim__bxor a.anyW a.exclW
                    shB = prim__bxor b.anyW b.exclW
                 in (prim__bior (prim__band a.exclW shB) (prim__band b.exclW shA)) /= 0
       in not globalSer

record CfLinkRec where
  constructor MkCfLinkRec
  fromHub : Int
  toHub : Int
  writerCf : Bool
  fromClass : AccessClass
  toClass : AccessClass
  srcRead : Bool
  serializers : List SerializerAt

record CfBuildState where
  constructor MkCfBuildState
  nextHub : Int
  edges : AnyPtr
  cfOutMap : TotalMap Int Int -- key = classId * 65536 + subIdx
  cfInMap : TotalMap Int Int  -- key = (classId * 65536 + subIdx) * 4 + srcRead * 2 + writerSrc
  cfLinks : List CfLinkRec
  cfIns : List CfInRec
  cfOuts : List CfOutRec

record BuiltHubGraph where
  constructor MkBuiltHubGraph
  hubCount : Int
  edges : AnyPtr
  ncLinks : List (Int, Int)
  cfLinks : List CfLinkRec
  ncIns : List NcInRec
  cfIns : List CfInRec
  cfOuts : List CfOutRec

buildFromPrepared : Holdings -> PreparedCycleGraph -> BuiltHubGraph
buildFromPrepared h pcg =
  let hi = indexHoldings h
      relMasks = if not hi.hasExclWhole then emptyMap
                 else foldl (\m, rp =>
                        let mk = foldl (\acc, p => case lookupMap p hi.wholeMasks of
                                   Found (_, ew) => prim__bior acc ew
                                   Missing => acc) (the Integer 0) rp.progs
                         in if mk == 0 then m else insertMap rp.rel mk m) emptyMap pcg.relProgs
      subs = foldl (\m, pc => insertMap pc.cls.classId (fastSubclassesOf hi relMasks pc) m) emptyMap pcg.cfClasses
      st0 = MkCfBuildState pcg.baseNextHub pcg.baseEdges emptyMap emptyMap [] [] []
      st = foldl (addCfLink subs) st0 pcg.cfLinks
   in MkBuiltHubGraph st.nextHub st.edges pcg.ncLinks st.cfLinks pcg.ncIns st.cfIns st.cfOuts
  where
    getCfOut : FastSub -> CfBuildState -> (Int, CfBuildState)
    getCfOut sub st =
      let k : Int = cast sub.ofClass.classId * 65536 + sub.subIdx
       in case lookupMap k st.cfOutMap of
            Found hb => (hb, st)
            Missing =>
              let hb = st.nextHub
                  es' = foldl (\acc, (p, _) => prim__edgeCons (cast p) hb acc) st.edges sub.progMinPos
                  outs' = foldl (\acc, (p, pos) => MkCfOutRec hb pos p :: acc) st.cfOuts sub.progMinPos
               in (hb, { nextHub := hb + 1, edges := es', cfOutMap := insertMap k hb st.cfOutMap, cfOuts := outs' } st)

    getCfIn : FastSub -> Bool -> Bool -> CfBuildState -> (Int, CfBuildState)
    getCfIn sub srcRead writerSrc st =
      let k : Int = (cast sub.ofClass.classId * 65536 + sub.subIdx) * 4 + boolInt srcRead * 2 + boolInt writerSrc
       in case lookupMap k st.cfInMap of
            Found hb => (hb, st)
            Missing =>
              let hb = st.nextHub
                  es' = foldl (\acc, (q, _) => prim__edgeCons hb (cast q) acc) st.edges sub.progMinPos
                  ins' = foldl (\acc, (q, _) => MkCfInRec hb q :: acc) st.cfIns sub.progMinPos
               in (hb, { nextHub := hb + 1, edges := es', cfInMap := insertMap k hb st.cfInMap, cfIns := ins' } st)

    addCfLink : TotalMap Nat (List FastSub) -> CfBuildState -> PreppedCfLink -> CfBuildState
    addCfLink subs st l =
      let froms = entriesAt l.fromClass.classId subs
          tos = entriesAt l.toClass.classId subs
       in foldl (\sAcc, a =>
            foldl (\sInner, b =>
              if fastSurvives a b l.compiled
                then
                  let (o, s1) = getCfOut a sInner
                      (i, s2) = getCfIn b l.srcRead l.writerSrc s1
                   in { edges := prim__edgeCons o i s2.edges
                      , cfLinks := MkCfLinkRec o i l.writerCf l.fromClass l.toClass l.srcRead l.serializers :: s2.cfLinks } s2
                else sInner) sAcc tos) st froms

record Internal where
  constructor MkInternal
  compVec : AnyPtr
  compOf : TotalMap Nat Nat
  sites : TotalMap Nat Site
  ncComps : TotalMap Nat ()
  dangerAt : TotalMap Nat Nat
  writerLinks : TotalMap Nat (List SubLink)
  writerCfComps : TotalMap Nat ()

buildProgCompMap : Nat -> AnyPtr -> TotalMap Nat Nat
buildProgCompMap n cv = go n emptyMap
  where
    go : Nat -> TotalMap Nat Nat -> TotalMap Nat Nat
    go Z m = m
    go (S k) m = go k (insertMap k (cast (prim__vecRef cv (cast k))) m)

internalOf : Bool -> Nat -> BuiltHubGraph -> Internal
internalOf needLinks progCount hg =
  let cv = prim__tarjanCompVec hg.hubCount hg.edges
      compOf = buildProgCompMap progCount cv
      sites1 = foldl (\m, r =>
                 if prim__vecRef cv r.hub == prim__vecRef cv (cast r.prog)
                   then
                     let cur = case lookupMap r.prog m of { Found s => s; Missing => noEdges }
                      in insertMap r.prog (withNcIn r.srcRead r.pos r.writes cur) m
                   else m) emptyMap hg.ncIns
      sites2 = foldl (\m, r =>
                 if prim__vecRef cv r.hub == prim__vecRef cv (cast r.prog)
                   then
                     let cur = case lookupMap r.prog m of { Found s => s; Missing => noEdges }
                      in insertMap r.prog (withCfIn cur) m
                   else m) sites1 hg.cfIns
      sites = foldl (\m, r =>
                if prim__vecRef cv (cast r.prog) == prim__vecRef cv r.hub
                  then
                    let cur = case lookupMap r.prog m of { Found s => s; Missing => noEdges }
                     in insertMap r.prog (withCfOut r.pos cur) m
                  else m) sites2 hg.cfOuts
      nc = foldl (\m, (u, v) =>
             let cu = prim__vecRef cv u
              in if cu == prim__vecRef cv v then insertMap (cast cu) () m else m) emptyMap hg.ncLinks
      (wcf, wl) = foldl (\(wSet, wMap), l =>
                    if not l.writerCf then (wSet, wMap)
                    else
                      let cu = prim__vecRef cv l.fromHub
                       in if cu == prim__vecRef cv l.toHub
                            then
                              let cNat : Nat = cast cu
                                  wSet' = insertMap cNat () wSet
                                  wMap' = if needLinks
                                            then
                                              let sl = MkSubLink (MkSubclass l.fromClass [] [] l.fromClass.members)
                                                                 (MkSubclass l.toClass [] [] l.toClass.members)
                                                                 True l.srcRead l.serializers (cast l.fromHub) (cast l.toHub)
                                               in insertWithMap (++) cNat [sl] wMap
                                            else wMap
                               in (wSet', wMap')
                            else (wSet, wMap)) (emptyMap, emptyMap) hg.cfLinks
      danger = foldl (\m, (p, st) =>
                 if siteDanger st
                   then
                     let c : Nat = cast (prim__vecRef cv (cast p))
                      in if memberMap c m then m else insertMap c p m
                   else m) emptyMap (mapToList sites)
   in MkInternal cv compOf sites nc danger wl wcf

||| Every dangerous cycle of a prepared graph under the held locks, one per component that holds one.
export
dangerousCyclesWith : Holdings -> PreparedCycleGraph -> List DangerousCycle
dangerousCyclesWith h pcg =
  let it = internalOf True pcg.programCount (buildFromPrepared h pcg)
      dangerComps = filter (\c => andB (memberMap c it.ncComps) (memberMap c it.writerCfComps)) (mapKeys it.dangerAt)
   in case dangerComps of
        [] => []
        _ =>
          let dangerSet = foldl (\m, c => insertMap c () m) emptyMap dangerComps
              progsByComp = collectProgs pcg.programCount it.compVec dangerSet emptyMap
           in filterMapLookup (buildOne it progsByComp) dangerComps
  where
    collectProgs : Nat -> AnyPtr -> TotalMap Nat () -> TotalMap Nat (List Nat) -> TotalMap Nat (List Nat)
    collectProgs Z _ _ acc = acc
    collectProgs (S k) cv want acc =
      let c : Nat = cast (prim__vecRef cv (cast k))
          acc' = if memberMap c want then insertWithMap (\new, old => new ++ old) c [k] acc else acc
       in collectProgs k cv want acc'

    buildOne : Internal -> TotalMap Nat (List Nat) -> Nat -> Lookup DangerousCycle
    buildOne it progsByComp c = case (entriesAt c it.writerLinks, lookupMap c it.dangerAt) of
      ((l :: ls), Found v) => Found (MkDangerousCycle (entriesAt c progsByComp) v (MkNonEmpty l ls))
      _ => Missing

||| Every dangerous cycle of the graph under the held locks, one per component that holds one. Empty exactly when
||| no dangerous closed walk exists.
export
dangerousCycles : Holdings -> SummaryGraph -> List DangerousCycle
dangerousCycles h g = dangerousCyclesWith h (prepareCycleGraph g)

-- ===========================================================================================================
-- Adding edges to a graph with no dangerous cycle
-- ===========================================================================================================

||| One edge between two programs, as adding it needs: its ends, flow, positions and kinds.
public export
record ProgramEdge where
  constructor MkProgramEdge
  edgeFrom : Nat
  edgeTo : Nat
  edgeCounter : Bool
  edgeSrcPos : Nat
  edgeSrcRead : Bool
  edgeSrcWriter : Bool
  edgeDstWriter : Bool
  edgeDstPos : Nat
  edgeDstWrites : Bool

||| A graph with no dangerous cycle, kept so that adding program edges can be decided locally: each program's
||| component, numbered in topological order of the condensation (every edge between components runs from a lower
||| number to a higher one), each program's site, and which components hold an internal non-counterflow edge, a
||| dangerous site, a counterflow edge between write functions.
export
record CycleState where
  constructor MkCycleState
  progCount : Int
  baseState : AnyPtr
  overlaySites : TotalMap Nat Site
  overlayNcComps : TotalMap Int ()
  overlaySiteComps : TotalMap Int ()
  overlayWcfComps : TotalMap Int ()

||| The state of a graph under held locks, where it has no dangerous cycle: only a graph whose every component
||| lacks one of an internal non-counterflow edge, a dangerous site and a writers' counterflow edge is a
||| `CycleState`, so adding edges to it starts from a safe graph.
public export
data CycleStateCheck : Type where
  SafeCycleState : CycleState -> CycleStateCheck
  HasDangerousCycle : CycleStateCheck

||| The state of a prepared graph under held locks.
export
cycleStateWith : Holdings -> PreparedCycleGraph -> CycleStateCheck
cycleStateWith h pcg =
  let entries = mapToList h.held
      exclRels = foldl (\m, (_, xs) =>
                   foldl (\acc, x => case (x.heldMode, x.target) of
                     (ExclusiveLock, RelationLock r) => insertMap r () acc
                     _ => acc) m xs) emptyMap entries
      hasExcl = mapSize exclRels > 0
      relBit = if not hasExcl then emptyMap
               else fst (foldl (\(m, b), (r, _) => (insertMap r (prim__bshl 1 b) m, b + 1)) (emptyMap, the Int 0) (mapToList exclRels))
      (progMasks, exclWByProg) = foldl (packProg hasExcl relBit) (prim__rawNil 0, emptyMap) entries
      relMasks = if not hasExcl then prim__rawNil 0
                 else foldl (\acc, (rIdx, ps) =>
                        let mk = foldl (\a, p => case lookupMap p exclWByProg of
                                   Found ew => prim__bior a ew
                                   Missing => a) (the Integer 0) ps
                         in if mk == 0 then acc else prim__rawConsRelMask rIdx mk acc) (prim__rawNil 0) pcg.relProgsIdx
      pCount : Int = cast pcg.programCount
      stRaw = prim__evalCycleFast pCount pcg.maxClassId pcg.numRels pcg.baseNextHub pcg.baseEdges
                pcg.ncLinksRaw pcg.ncInsRaw pcg.cfClassesRaw pcg.cfLinksRaw progMasks relMasks (boolInt hasExcl)
   in if prim__stDangerous stRaw == 1 then HasDangerousCycle
      else SafeCycleState (MkCycleState pCount stRaw emptyMap emptyMap emptyMap emptyMap)
  where
    packProg : Bool -> TotalMap RelRef Integer -> (AnyPtr, TotalMap Nat Integer) -> (Nat, List Held) -> (AnyPtr, TotalMap Nat Integer)
    packProg hasExcl relBit (pmAcc, ewMap) (p, xs) =
      let (at, et, aw, ew) = foldl (\(aT, eT, aW, eW), x =>
            let (aT', eT') = case lookupMap (MkTargetOrd x.target) pcg.targetIds of
                               Found tid =>
                                 let bit = prim__bshl 1 tid
                                  in (prim__bior aT bit, case x.heldMode of { ExclusiveLock => prim__bior eT bit; SharedLock => eT })
                               Missing => (aT, eT)
                (aW', eW') = case (hasExcl, x.target) of
                               (True, RelationLock r) => case lookupMap r relBit of
                                 Found bit =>
                                   (prim__bior aW bit, case x.heldMode of { ExclusiveLock => prim__bior eW bit; SharedLock => eW })
                                 Missing => (aW, eW)
                               _ => (aW, eW)
             in (aT', eT', aW', eW')) (the Integer 0, the Integer 0, the Integer 0, the Integer 0) xs
          pmAcc' = if at == 0 && aw == 0 then pmAcc else prim__rawConsProgMask (cast p) at et aw ew pmAcc
          ewMap' = if ew == 0 then ewMap else insertMap p ew ewMap
       in (pmAcc', ewMap')

||| The state of the graph under held locks: the hub graph's components restricted to programs (program
||| reachability is the hub graph's), its internal member edges' sites and its components' facts.
export
cycleState : Holdings -> SummaryGraph -> CycleStateCheck
cycleState h g = cycleStateWith h (prepareCycleGraph g)

||| What adding edges does to a graph with no dangerous cycle.
public export
data EdgeAddition : Type where
  ||| Every added edge runs forward between components or inside one, which stays without a dangerous cycle.
  StillSafe : CycleState -> EdgeAddition
  ||| An added edge inside a component completes a dangerous cycle there.
  MakesDangerous : EdgeAddition
  ||| An added edge runs backward between components and may join them: only a full check decides.
  JoinsComponents : EdgeAddition

decodeBaseSite : AnyPtr -> Int -> Site
decodeBaseSite raw p =
  let cfi = prim__stCfIn raw p == 1
      ncr = prim__stNcRead raw p == 1
      lat = prim__stNcLatest raw p
      ncl = if lat < 0 then NoNcIn else NcInAt (cast (prim__ashr1 lat)) (prim__fxand1 lat == 1)
      out = prim__stCfOut raw p
      cfo = if out < 0 then NoCfOut else CfOutAt (cast out)
   in MkSite cfi ncr ncl cfo

||| Decide added edges against the state. A forward edge between components joins none (the condensation stays
||| acyclic); an edge inside a component leaves the components as they are and updates its ends' sites and the
||| component's facts; a backward edge is left to a full check. O(k log V) for k edges.
export
addEdges : CycleState -> List ProgramEdge -> EdgeAddition
addEdges st [] = StillSafe st
addEdges st (e :: rest) =
  let u : Int = cast e.edgeFrom
      v : Int = cast e.edgeTo in
  if u < 0 || u >= st.progCount || v < 0 || v >= st.progCount then JoinsComponents
  else
    let cu = prim__stComp st.baseState u
        cv = prim__stComp st.baseState v in
    if cu < cv then addEdges st rest
    else if cu > cv then JoinsComponents
    else
      let su = case lookupMap e.edgeFrom st.overlaySites of
                 Found s => s
                 Missing => decodeBaseSite st.baseState u
          siteU = if e.edgeCounter then withCfOut e.edgeSrcPos su else su
          sv' = if e.edgeFrom == e.edgeTo then siteU
                else case lookupMap e.edgeTo st.overlaySites of
                       Found s => s
                       Missing => decodeBaseSite st.baseState v
          siteV = if e.edgeCounter then withCfIn sv' else withNcIn e.edgeSrcRead e.edgeDstPos e.edgeDstWrites sv'
          sites1 = insertMap e.edgeFrom siteU st.overlaySites
          st1 = { overlaySites := insertMap e.edgeTo siteV sites1
                , overlaySiteComps := if orB (siteDanger siteU) (siteDanger siteV) then insertMap cu () st.overlaySiteComps else st.overlaySiteComps
                , overlayNcComps := if e.edgeCounter then st.overlayNcComps else insertMap cu () st.overlayNcComps
                , overlayWcfComps := if all id [e.edgeCounter, e.edgeSrcWriter, e.edgeDstWriter] then insertMap cu () st.overlayWcfComps else st.overlayWcfComps
                } st
          hasNc = prim__stHasNc st1.baseState cu == 1 || memberMap cu st1.overlayNcComps
          hasSite = prim__stHasSite st1.baseState cu == 1 || memberMap cu st1.overlaySiteComps
          hasWcf = prim__stHasWcf st1.baseState cu == 1 || memberMap cu st1.overlayWcfComps
       in if hasNc && hasSite && hasWcf
            then MakesDangerous else addEdges st1 rest
