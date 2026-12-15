SET pg_plan_advice.advice = E''; PREPARE s__qjiqbkmaqhfeutjxdp27t6za4m4lavwrp6jr7wemsnwtvalf6r4a AS SELECT "__grizzle__NGates".gate("__grizzle__NGates"."cr__Staff__role"() = E'admin'::text);
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "NGates"."Item__pkey") NO_GATHER(g__0)'; PREPARE s__kpxewjghj3b4sj2j6jazbbz6rxyoxyyk3dobbuccvwp3g3denm5q AS SELECT g__0."id" AS "id" FROM "NGates"."Item" AS g__0 ORDER BY g__0."id";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "NGates"."Item__pkey") NO_GATHER(g__0)'; PREPARE s__cjs4esayazhqyvssupc2otuuqbe4oq6tk3dlejpmot5lqiuq3y6a AS SELECT g__0."id" AS "id", g__0."title" AS "title" FROM "NGates"."Item" AS g__0 ORDER BY g__0."id";
SET pg_plan_advice.advice = E'JOIN_ORDER(g__0 g__1) INDEX_SCAN(g__0 "NGates"."Tag__tag__idx") NO_GATHER(g__0) INDEX_SCAN(g__1 "NGates"."Item__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'; PREPARE s__44hkdnbfam6izpyfd4batvb4mdstu2hxn2lk5bpn4ydu2h4ze3xa(text) AS SELECT g__1."id" AS "id", g__1."title" AS "title" FROM "NGates"."Tag" AS g__0 JOIN "NGates"."Item" AS g__1 ON g__1."id" = g__0."item" WHERE g__0."tag" = $1::text ORDER BY g__1."id";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/gated/web.statements.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__eyg5pxwt7zxwpgp2qxzzifu6ukk63qjlhcw7gpzphqexavg6al6a("__grizzle__NGates"."t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada"[]) AS SELECT * FROM "__grizzle__NGates".w__ndpidamr3ddu6zyswq7j3kg6r2tvzyitm2ztzfo2z7lttxwgt7eq($1::"__grizzle__NGates".t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__ncr6u726dkvsid2eb7ywze4vq7j7qahp6ficibdlg4g43bpqs7ca("__grizzle__NGates"."t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq"[]) AS SELECT * FROM "__grizzle__NGates".w__rg6aj35ts5xfw3uhy67xuhtuljtb2h2tldefz56vziru5bnx5ubq($1::"__grizzle__NGates".t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__evr2e5e6woa6kzve2cuctt7yvdbrwovxgyghkboh6qh3ugses6gq("NGates"."ItemId"[], text[]) AS SELECT * FROM "__grizzle__NGates".w__xio7llmijnla2qhs45kdmlplwuxhqdn2ct5twrqhgwteabi2d33q($1::"NGates"."ItemId"[], $2::text[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__y2fskn36t2mdz5sged7pik4hasluh6hkr5rh6wpkynlduusci66a("NGates"."ItemId"[], text[]) AS SELECT * FROM "__grizzle__NGates".w__ytpyqco4hszkbbkg6llvipbce6kqumijnrbbsfr5mivdnwjtreaq($1::"NGates"."ItemId"[], $2::text[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__eyg5pxwt7zxwpgp2qxzzifu6ukk63qjlhcw7gpzphqexavg6al6a("__grizzle__NGates"."t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada"[]) AS SELECT * FROM "__grizzle__NGates".w__ndpidamr3ddu6zyswq7j3kg6r2tvzyitm2ztzfo2z7lttxwgt7eq($1::"__grizzle__NGates".t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__ncr6u726dkvsid2eb7ywze4vq7j7qahp6ficibdlg4g43bpqs7ca("__grizzle__NGates"."t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq"[]) AS SELECT * FROM "__grizzle__NGates".w__rg6aj35ts5xfw3uhy67xuhtuljtb2h2tldefz56vziru5bnx5ubq($1::"__grizzle__NGates".t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq[]) AS __c;
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/gated/web.statements.sql
=======
SET pg_plan_advice.advice = E''; PREPARE s__eyg5pxwt7zxwpgp2qxzzifu6ukk63qjlhcw7gpzphqexavg6al6a("__grizzle__NGates"."t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada"[]) AS SELECT * FROM "__grizzle__NGates".w__ndpidamr3ddu6zyswq7j3kg6r2tvzyitm2ztzfo2z7lttxwgt7eq($1::"__grizzle__NGates".t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__ncr6u726dkvsid2eb7ywze4vq7j7qahp6ficibdlg4g43bpqs7ca("__grizzle__NGates"."t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq"[]) AS SELECT * FROM "__grizzle__NGates".w__rg6aj35ts5xfw3uhy67xuhtuljtb2h2tldefz56vziru5bnx5ubq($1::"__grizzle__NGates".t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq[]) AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__eyg5pxwt7zxwpgp2qxzzifu6ukk63qjlhcw7gpzphqexavg6al6a("__grizzle__NGates"."t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada"[]) AS SELECT * FROM "__grizzle__NGates".w__ndpidamr3ddu6zyswq7j3kg6r2tvzyitm2ztzfo2z7lttxwgt7eq($1::"__grizzle__NGates".t__rfvaqbmmwhm2y62f5jwllcbk2ly2rsx3kvydcuext3kcwzdbsada[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__ncr6u726dkvsid2eb7ywze4vq7j7qahp6ficibdlg4g43bpqs7ca("__grizzle__NGates"."t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq"[]) AS SELECT * FROM "__grizzle__NGates".w__rg6aj35ts5xfw3uhy67xuhtuljtb2h2tldefz56vziru5bnx5ubq($1::"__grizzle__NGates".t__hsouvqurwnshurg65n2k422phyae2pfebcqe4j3x5hkarb4m3yqq[]) AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
