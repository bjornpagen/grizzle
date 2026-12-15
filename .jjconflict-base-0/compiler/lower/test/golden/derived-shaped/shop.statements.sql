SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__azlwtzvkamqse42lhr6lpks3kf4hqctziawo57t7hncg4g5lt72a AS SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM "Shop"."Review" AS g__0 ORDER BY g__0."author", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0@q__2 "Shop"."Review__pkey") NO_GATHER(g__0@q__2) NO_GATHER(q__2)'; PREPARE s__sipvvhbp4qfrbkdy5ta4kagyfp7kev2yafp5o4bdnu2rbnayjdaa AS WITH q__2(c__0, c__1) AS MATERIALIZED (SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM "Shop"."Review" AS g__0 ORDER BY g__0."sku" DESC LIMIT 1::int8) SELECT DISTINCT q__2.c__0 AS "author", q__2.c__1 AS "sku" FROM q__2 AS q__2;
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__jaomxixn3yt2ehfog5l2kgorpdt634gtvh4k2ejlrucxtioap2lq("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6:.jjconflict-base-0/compiler/lower/test/golden/derived-shaped/shop.statements.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__fx2cd2simpwwdbbrudz4hwhwd3b3yhvyph5cvjekl4glwlhm5coa(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__elzmku5bvzvu2vrj3nlxcxc6og5c6ewzqhido67dopdf3camlrcq($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__p7neyv3rqusuf4mzp4hw5soz4gblylvyv6jv2oluxamprrjqcv5a(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__idsrarwddfwu3fygpnok2itr5xtwzrphwd3qg2jicaw7dkkaxqdq($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__dtdu67b4elhap76dgvwgamchqf5jbzoa5edgdiutpyx2xg4z4f7a(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__uibzlnckudkdwzvnz23xdr6h54w2jzn5wds6crsacqwtpezoruza($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__lejoe4mrflk7fwmlf3lhdqyl2a2hrnellrzafqiozraqze626eza(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__fkllsup5w4qwlgm5qxy2al5pxijaqjazx7nr3iw7gfcojsxjajaa($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__zn2jocw2eetxwhmdf4a4omnic3lnfwnintthqsy4xt52zodhbjaq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__x2rorgf5wvwg7sylffn3cdymem5n5fqzou7qdqbfhft5qb6ob7sa($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__xhalageif73t5fvh2ms6p5q6wb6s4dbjgp6r5d55sjxmaezezj5q("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__u2t7akrzofyfnj5eceo565qgniucpcrup4r5d65r57ind5kydysa($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00:compiler/lower/test/golden/derived-shaped/shop.statements.sql
=======
SET pg_plan_advice.advice = E''; PREPARE s__zn2jocw2eetxwhmdf4a4omnic3lnfwnintthqsy4xt52zodhbjaq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__x2rorgf5wvwg7sylffn3cdymem5n5fqzou7qdqbfhft5qb6ob7sa($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__xhalageif73t5fvh2ms6p5q6wb6s4dbjgp6r5d55sjxmaezezj5q("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__u2t7akrzofyfnj5eceo565qgniucpcrup4r5d65r57ind5kydysa($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__zn2jocw2eetxwhmdf4a4omnic3lnfwnintthqsy4xt52zodhbjaq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__x2rorgf5wvwg7sylffn3cdymem5n5fqzou7qdqbfhft5qb6ob7sa($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__xhalageif73t5fvh2ms6p5q6wb6s4dbjgp6r5d55sjxmaezezj5q("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__u2t7akrzofyfnj5eceo565qgniucpcrup4r5d65r57ind5kydysa($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
