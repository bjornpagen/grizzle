**Holds**

- **T2's `L` locks T1's committed row without error:**
  - T1's `L` inserts `tup1 = (k, r1, '0'::xid8)` (where `r1 = T1.now()`) via speculative insertion, completes the speculative tuple, and releases its speculative lock.
  - When T2 runs `L`, `ExecInsert` calls `ExecCheckIndexConstraints` -> `check_exclusion_or_unique_constraint` with `waitMode = CEOUC_WAIT` and `violationOK = true`. Scanning the primary-key index with `DirtySnapshot`, T2 sees `tup1` with in-progress `DirtySnapshot.xmin = x1` (and `speculativeToken = 0`), ends the scan, and blocks in `XactLockTableWait(x1, ...)`.
  - While T2 waits, T1's `R` sees `h.stamper = '0'::xid8` and returns `r1 = T1.now()`; T1 inserts its row at `r1`; T1's `S` matches `h.stamper <> pg_current_xact_id()` and updates `tup1` to `tup2 = (k, r1, x1)`; T1's `C` sees `head.at = r1` and passes; T1 commits.
  - When T2 wakes up, `check_exclusion_or_unique_constraint` executes `goto retry` and restarts the `DirtySnapshot` index scan. `tup1` is now dead (`xmax = x1` committed), so the scan reaches the live committed `tup2` (following the HOT chain or the new index entry for `tup2`), with `DirtySnapshot.xmin` and `DirtySnapshot.xmax` reset to invalid, and returns `false` with `conflictTid` pointing to `tup2`.
  - `ExecInsert` then calls `ExecOnConflictUpdate`. `ExecUpdateLockMode` selects `LockTupleNoKeyExclusive` (since `SET stamper = h.stamper` does not touch the key column `k`), and `ExecOnConflictLockRow` locks `tup2` (`TM_Ok`, setting `xmax = x2` with `HEAP_XMAX_LOCK_ONLY`). `ExecCheckTupleVisible` is a no-op under `READ COMMITTED` even though `tup2` committed after `L`'s statement snapshot. Finally, `ExecQual(onConflictSetWhere, econtext)` evaluates `WHERE FALSE` to `false`, skips `ExecUpdate`, and returns `true` without releasing the row lock on `tup2`.

- **T2's `R` returns `r2 > r1`:**
  - Running as its own statement under `READ COMMITTED`, `R` takes a fresh MVCC snapshot after T1's commit and sees `tup2 = (k, r1, x1)` (T2's `HEAP_XMAX_LOCK_ONLY` lock does not hide the row).
  - Neither `h.stamper = pg_current_xact_id()` (`x1 = x2`) nor `h.stamper = '0'::xid8` (`x1 = 0`) holds, so `R` evaluates the `ELSE` branch: `r2 = greatest(T2.now(), r1 + 1) >= r1 + 1 > r1`, regardless of whether `T2.now() < T1.now()`.

- **T2's `S` and `C` admit T2's row at `r2`:**
  - T2 holds `LockTupleNoKeyExclusive` on `tup2`, preventing concurrent `L`/`S` modifications to `head` at `k`.
  - T2's `S` matches `h.k = $k AND h.stamper <> pg_current_xact_id()` (`x1 <> x2`), computes `at = greatest(T2.now(), r1 + 1) = r2` (since `T2.now()` is fixed per transaction and `h.at` is still `r1`), and updates the row it itself locked to `(k, r2, x2)`.
  - T2's `C` (fresh snapshot) reads `head.at = r2`, matching the inserted row's instant `r2`, and admits it.

**Also seen**

- **`C` does not check `head.stamper = pg_current_xact_id()`:**
  - On a newly created `k`, `L` already writes `at = now()` with `stamper = '0'::xid8`, so if a code path omits `S` before `C`, `C` still admits the row at `now()` while leaving `stamper = '0'::xid8`; a subsequent transaction with a smaller `now()` then takes the `h.stamper = '0'::xid8` branch and gets `r2 <= r1`.
  - On an existing `k`, a caller that skips `L` and `S` and inserts a row at the previously committed `head.at` also passes `C` without holding a lock on `head` or advancing `head.at`. Requiring `head.stamper = pg_current_xact_id()` in `C` closes both gaps.
- **Unqualified `now()` name collision with `pg_catalog.now()`:** Unless `search_path` explicitly lists the custom function's schema ahead of `pg_catalog` (or calls are schema-qualified), unqualified `now()` in SQL/PL/pgSQL resolves to `pg_catalog.now()`, which returns `timestamptz` rather than `bigint` microseconds.