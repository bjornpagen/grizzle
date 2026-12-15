SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__azlwtzvkamqse42lhr6lpks3kf4hqctziawo57t7hncg4g5lt72a AS SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM "Shop"."Review" AS g__0 ORDER BY g__0."author", g__0."sku";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174:.jjconflict-side-0/compiler/lower/test/golden/parent-derived/shop.statements.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
SET pg_plan_advice.advice = E''; PREPARE s__rm2mnr5fmocb7xosvrqqgyph273uoqsoppvkbtrb7cbwief2tgea("__grizzle__Shop"."t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq"[]) AS SELECT * FROM "__grizzle__Shop".w__srnpadsx7a6q6eoklrlhpvtbrhxucabrqdc7lpbrnp4a62lod5wa($1::"__grizzle__Shop".t__typogsp6h42iymmmlaj2sgube3petgcqyhozu2kbrutkx2yvf6dq[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__lix5jmwy6sc22fpc5xzjdxdsy27re4e2dktvv57dhjfihcf5kvmq("__grizzle__Shop"."t__ixp3zeraled5tbcvcb4lj5s3bj5ofkuz5inv5pjviurjvjsx6cxa"[]) AS SELECT * FROM "__grizzle__Shop".w__dzxwerchench3yvgtwg3r6jaftcwliu65ajetqw5yfhmfk3cxxdq($1::"__grizzle__Shop".t__ixp3zeraled5tbcvcb4lj5s3bj5ofkuz5inv5pjviurjvjsx6cxa[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__zn2jocw2eetxwhmdf4a4omnic3lnfwnintthqsy4xt52zodhbjaq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__x2rorgf5wvwg7sylffn3cdymem5n5fqzou7qdqbfhft5qb6ob7sa($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__p3iaf62fa4gpg2epcyuzmqnmi6ajiuebyybdtldrst7fpwepcvza("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__dq5z2pvymjh2iqivsz2dweleohtiy2vl5ppcop6t77ct342new3a($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
SET pg_plan_advice.advice = E''; PREPARE s__cl3crx7um6w2e2rpoh3s332espwix45bb74kxydhmhl2ihumltta(text[], text[]) AS SELECT * FROM "__grizzle__Shop".w__3s2toib52ope6mbuykzpusqzf2xmvxsasqy2kwrs6jadcbqcaceq($1::text[], $2::text[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__5k5ouaqq2y3ybmfbdhuzfi5ds74lhbmgpj3ra47lkyyospufktxq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__m7qaz3jxiwhu5qa5pl3gkgeokfudk4ypqg7ztrc2sk4gxacwippq($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__dtdu67b4elhap76dgvwgamchqf5jbzoa5edgdiutpyx2xg4z4f7a(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__uibzlnckudkdwzvnz23xdr6h54w2jzn5wds6crsacqwtpezoruza($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__x5wutgtzahi7kfhchztjzvzvecyxqxf37pksrdoutwgykhepy6yq(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__dsadnjvboopck2n5dpxrvzdulyk3i5ddrffoggv6c7ctd62amzwq($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__ktfwtlstsvsgx5j46vp4yb6sejato5arbsf6pdpw7vscxvx6sqlq(text[], text[]) AS SELECT * FROM "__grizzle__Shop".w__r2kthjdm4rk47pjw66mybsqybwwl3xe5ejshsq2lyfj3jgi6pqla($1::text[], $2::text[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__vtzfsquy24xw4547dtphs2yait4sn2slgpqroxxsejokpaji4vya(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__4mrzq27zy6kdqklbfju74rncm2ze7wxoz7wjxyllhz4r4q3qjtba($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__5f4pbtptwoulqgxicyf3gwrhqlv6kkwv6cihqtsanyhubpbqecka(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__ztr6sdimkducivwun44ozlcgofqwuy2h7v2gw3uqvuukwee6jbya($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__i35zdnbvwoivssokketchybbe2qz4qd52c65y7mjyj2vkasfvxjq(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__kwgslf2htdswvu2s4tc5t7stggrrpgsvvc7wgvsfw4a66hvinilq($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675:compiler/lower/test/golden/parent-derived/shop.statements.sql
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
