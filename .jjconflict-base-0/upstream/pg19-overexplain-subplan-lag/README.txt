README: pg_overexplain's EXPLAIN (RANGE_TABLE) prints entries a subplan behind after a subplan that added no entry,
PostgreSQL 19, with a patch for master and REL_19_STABLE

Status: ready to send, NOT sent. Nothing in this folder has gone to any list, site or PostgreSQL remote. The owner
sends it, by hand.

1. WHAT THIS IS
   - The bug: EXPLAIN (RANGE_TABLE) prints, for each range table entry, the subplan it was planned in ("Subplan:
     name"). overexplain_range_table() walks PlannedStmt.subrtinfos beside the range table and advances at most one
     SubPlanRTInfo per entry. But two SubPlanRTInfos can share an rtoffset: when setrefs.c's add_rtes_to_flat_rtable()
     recurses into a dummy subquery it adds only relation RTEs, so a dummy subquery whose range table holds only an
     unflattened subquery appends a SubPlanRTInfo and adds no entry. From there on each entry is printed with the
     previous subplan's name, until a subplan with more than one entry takes the lag up (EVIDENCE.txt 1, 2a).
   - The effect: a wrong debugging display, not a wrong plan or result. The printed range table then disagrees with
     the advice pg_plan_advice generates for the same plan, whose identifiers advance in a loop and are right: in
     repro.sql's UNION the subquery a is printed in b, and the advice names it a@setop_1 (EVIDENCE.txt 2).
   - Introduced by adbad833f3d "Store information about range-table flattening in the final plan" (Robert Haas,
     2026-02-10), first in REL_19_BETA1. Affected: 19.0, REL_19_STABLE (146be62d9c2) and master (5fb7b34d541) as of
     2026-12-08. 18 and older have no subrtinfos. No earlier report was found (CHECKLIST.txt A).
   - The fix (master/, REL_19_STABLE/): overexplain_range_table() advances in a loop, as
     pgpa_create_identifiers_for_planned_stmt() does; the comment there, which says that loop "probably shouldn't
     ever iterate more than once", is corrected; pg_overexplain's regression test gets the case over its own
     vegetables table. Only Subplan lines change, and only after such a subplan.

2. WHAT TO SEND, TO WHOM
   - A new thread on pgsql-hackers, with the patch: nothing on it exists (bug-reporting.html 5.1), patches go to
     pgsql-hackers (https://wiki.postgresql.org/wiki/Submitting_a_Patch), the code is new in 19 and was reviewed there
     (the "pg_plan_advice" thread), and master has the bug too (CHECKLIST.txt C). Plain text.
   - email.txt is that message: To pgsql-hackers, Cc Robert Haas (the code's author and committer).
   - Attach master/v1-0001-Fix-pg_overexplain-s-Subplan-display-after-a-subp.patch and repro.sql. One patch file: the
     master one applies to REL_19_STABLE as is and gives the same change as REL_19_STABLE/v1-0001, which is here for
     checking (EVIDENCE.txt 5); cfbot applies every .patch attachment of a message to master, and a second copy of
     the change would not apply after the first.
   - Before attaching, set the author: in a PostgreSQL clone at master,
         git am master/v1-0001-Fix-pg_overexplain-s-Subplan-display-after-a-subp.patch
         git commit --amend --reset-author --no-edit    # From: is the GitHub noreply address until then
         git format-patch -v1 -1
     The sending address is deliberately not written anywhere in this public repository. The commit message ends
     with a Co-Authored-By line for Claude; committers write their own messages, so whether to keep it is the
     owner's call.
   - Afterwards, once the message is in the archive: add it to the open commitfest
     (https://commitfest.postgresql.org/, community account) as a bug fix, so that it waits for a committer in the
     list of patches rather than in the archive.

3. HOW TO APPLY AND TEST
       git clone https://git.postgresql.org/git/postgresql.git && cd postgresql
       git am .../master/v1-0001-*.patch
           # for 19 instead: git checkout REL_19_STABLE && git am .../REL_19_STABLE/v1-0001-*.patch
       meson setup build -Dcassert=true && ninja -C build
       meson test -C build --suite setup --suite pg_overexplain --suite pg_plan_advice
   - The kill: put back the old `if` in overexplain_range_table(), and pg_overexplain's test fails in the three
     Subplan lines of the new case and nowhere else (EVIDENCE.txt 3b).
   - The display, against any 19 or master build with contrib: psql -X -f repro.sql as a superuser (it LOADs both
     modules; no preload needed). Unpatched, RTIs 3, 4 and 5 show setop_2, b and setop_1; patched, b, setop_1 and a.

4. FILES
   master/v1-0001-Fix-pg_overexplain-s-Subplan-display-after-a-subp.patch
                    git format-patch of the commit on master 5fb7b34d541 (2026-12-08)
   REL_19_STABLE/v1-0001-Fix-pg_overexplain-s-Subplan-display-after-a-subp.patch
                    the same on REL_19_STABLE 146be62d9c2 (2026-12-08, 19.0+); it differs only in hunk offsets
   email.txt        the message to send
   EVIDENCE.txt     the cause in the source, the SubPlanRTInfo list, repro.sql's output on 19.0 without and with the
                    fix, the regression test on master and 19.0 without and with it, the whole suite, the builds
   repro.sql        the reproduction, psql -X
   CHECKLIST.txt    the contribution policy, item by item, with what the search for prior reports found
   NOTES.txt        grizzle's side: the advice oracle's adaptation to the lag, and when it goes
