SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
SET pg_plan_advice.advice = E'JOIN_ORDER(g__0 g__1) SEQ_SCAN(g__0) NO_GATHER(g__0) INDEX_SCAN(g__1 "Shop"."Review__pkey") NO_GATHER(g__1) NESTED_LOOP_PLAIN(g__1)'; PREPARE s__hf7ci6foecad5cauyv4aippktbvo4unwh73wz7iwjco77ihycyla AS SELECT g__1."author" AS "author", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 JOIN "Shop"."Review" AS g__1 ON g__1."sku" = g__0."sku" ORDER BY g__1."author", g__0."sku";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 097864d43d7c3f62f776c0e0cf5b1ed51a73a339:.jjconflict-side-0/compiler/lower/test/golden/founded-law/shop.statements.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__xeky22ibal67i6nb2bvsn53khye7tsunwovw6vz53qu5r42gxz6q("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__xifunor7e2mvmf65hx6tf322bsi2e24nxcdcxw3mvdimekv4yxrq($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__hwk3yahom2muy6wwvqxsjebksaqmt667vwqyz6ispdjijvfr4xzq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__hgovw3heiolxwtokzviblolkv4bjlz5zok7rpwghiwvs742n5uzq($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__kyonkwn22zwlb67jxq63rdtsdbjdcp4s72txyuxw7jvrtehw74ka(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__dkukae35f6tdjyxaneajkltocnxkro5yajqczhyr3nbjtolbccnq($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__npaei2dnd3hyptmmx7pegj4gjhrm7o3zslt2ulrskrx5n2lheqea(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__yus7f2ahqldfpqexyk5tujmt2bmazdn47vtdltydxxodkn22efqa($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__xeky22ibal67i6nb2bvsn53khye7tsunwovw6vz53qu5r42gxz6q("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__xifunor7e2mvmf65hx6tf322bsi2e24nxcdcxw3mvdimekv4yxrq($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__hwk3yahom2muy6wwvqxsjebksaqmt667vwqyz6ispdjijvfr4xzq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__hgovw3heiolxwtokzviblolkv4bjlz5zok7rpwghiwvs742n5uzq($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
>>>>>>> 04ce3c9999e347c6b9485f1fb5ee133619eee5c7:compiler/lower/test/golden/founded-law/shop.statements.sql
=======
SET pg_plan_advice.advice = E''; PREPARE s__xeky22ibal67i6nb2bvsn53khye7tsunwovw6vz53qu5r42gxz6q("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__xifunor7e2mvmf65hx6tf322bsi2e24nxcdcxw3mvdimekv4yxrq($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__hwk3yahom2muy6wwvqxsjebksaqmt667vwqyz6ispdjijvfr4xzq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__hgovw3heiolxwtokzviblolkv4bjlz5zok7rpwghiwvs742n5uzq($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__xeky22ibal67i6nb2bvsn53khye7tsunwovw6vz53qu5r42gxz6q("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__xifunor7e2mvmf65hx6tf322bsi2e24nxcdcxw3mvdimekv4yxrq($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__hwk3yahom2muy6wwvqxsjebksaqmt667vwqyz6ispdjijvfr4xzq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__hgovw3heiolxwtokzviblolkv4bjlz5zok7rpwghiwvs742n5uzq($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
