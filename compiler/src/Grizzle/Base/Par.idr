||| Deterministic parallel evaluation over pure lists using Chez Scheme OS threads (`fork-thread`).
|||
||| Every element is evaluated independently into its own result slot and returned in the exact input order,
||| preserving deterministic output byte-for-byte. Dynamic work-stealing avoids straggler tails when one element
||| (such as a large multi-stratum write program) dominates its peers.
module Grizzle.Base.Par

import Data.List

%default total

%foreign "scheme:(lambda (u) '())"
prim__nil : Int -> AnyPtr

%foreign "scheme:(lambda (ty f rest) (cons f rest))"
prim__consThunk : {0 a : Type} -> (Int -> a) -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (nworkers thunks) (let* ((vec (list->vector (reverse thunks))) (len (vector-length vec))) (if (or (fx<= len 1) (fx<= nworkers 1)) (let ((res (make-vector len #f))) (let loop ((i 0)) (when (fx< i len) (vector-set! res i ((vector-ref vec i) 0)) (loop (fx+ i 1)))) res) (let* ((w (fxmin nworkers len)) (res (make-vector len #f)) (err #f) (next-idx 0) (done 0) (mtx (make-mutex)) (cond-done (make-condition))) (let spawn ((t 0)) (when (fx< t w) (fork-thread (lambda () (guard (ex (else (with-mutex mtx (unless err (set! err ex)) (set! done (fx+ done 1)) (when (fx= done w) (condition-signal cond-done))))) (let work () (let ((i (with-mutex mtx (if (or err (fx>= next-idx len)) -1 (let ((cur next-idx)) (set! next-idx (fx+ cur 1)) cur))))) (if (fx>= i 0) (begin (vector-set! res i ((vector-ref vec i) 0)) (work)) (with-mutex mtx (set! done (fx+ done 1)) (when (fx= done w) (condition-signal cond-done))))))))) (spawn (fx+ t 1)))) (with-mutex mtx (let wait () (unless (fx= done w) (condition-wait cond-done mtx) (wait)))) (when err (raise err)) res))))"
prim__parEval : Int -> AnyPtr -> AnyPtr

%foreign "scheme:(lambda (ty v i) (vector-ref v i))"
prim__parRef : {0 a : Type} -> AnyPtr -> Int -> a

||| Default worker thread cap (bounded for predictable memory and shared-host politeness).
export
defaultWorkers : Int
defaultWorkers = 8

||| Evaluate `f` across `xs` using up to `nw` worker threads, returning results in exact input order.
export
parMapWith : Int -> (a -> b) -> List a -> List b
parMapWith _ _ [] = []
parMapWith _ f [x] = [f x]
parMapWith nw f xs =
  let (len, thunks) = build 0 (prim__nil 0) xs
      vec = prim__parEval nw thunks
   in extract len (cast len - 1) vec []
  where
    build : Nat -> AnyPtr -> List a -> (Nat, AnyPtr)
    build n acc [] = (n, acc)
    build n acc (y :: ys) = build (S n) (prim__consThunk (\_ => f y) acc) ys

    extract : Nat -> Int -> AnyPtr -> List b -> List b
    extract Z _ _ acc = acc
    extract (S k) i v acc = extract k (i - 1) v (prim__parRef v i :: acc)

||| Evaluate `f` across `xs` using `defaultWorkers` threads, preserving input order.
export
parMap : (a -> b) -> List a -> List b
parMap = parMapWith defaultWorkers

||| Partition a list into contiguous chunks of size `k` (`k >= 1`), preserving element order.
export
chunksOf : Nat -> List a -> List (List a)
chunksOf _ [] = []
chunksOf Z xs = [xs]
chunksOf (S k) xs = go (length xs) xs []
  where
    takeDrop : Nat -> List a -> List a -> (List a, List a)
    takeDrop Z rest acc = (reverse acc, rest)
    takeDrop _ [] acc = (reverse acc, [])
    takeDrop (S m) (y :: ys) acc = takeDrop m ys (y :: acc)

    go : Nat -> List a -> List (List a) -> List (List a)
    go Z [] acc = reverse acc
    go Z rest acc = reverse (rest :: acc)
    go (S f) [] acc = reverse acc
    go (S f) ys acc =
      let (ch, rest) = takeDrop (S k) ys []
       in go f rest (ch :: acc)
