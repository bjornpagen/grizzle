SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__azlwtzvkamqse42lhr6lpks3kf4hqctziawo57t7hncg4g5lt72a AS SELECT g__0."author" AS "author", g__0."sku" AS "sku" FROM "Shop"."Review" AS g__0 ORDER BY g__0."author", g__0."sku";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 52f349db3dd425ebe5af6aeddfcc1957f4c15174:.jjconflict-side-1/compiler/lower/test/golden/derived-query/shop.statements.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__zn2jocw2eetxwhmdf4a4omnic3lnfwnintthqsy4xt52zodhbjaq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__x2rorgf5wvwg7sylffn3cdymem5n5fqzou7qdqbfhft5qb6ob7sa($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__tasytgspikg5kgjf4bkfidu44qz4pfhfjhqmboirtp5su2c7ixhq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__svxowzt3amlqdz3rxanbxzwmmxmlsode4dunf6aphcdlczonbgra($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__dtdu67b4elhap76dgvwgamchqf5jbzoa5edgdiutpyx2xg4z4f7a(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__uibzlnckudkdwzvnz23xdr6h54w2jzn5wds6crsacqwtpezoruza($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__2nq4xk3ej5z667ynufrvuxdsbcux4owt6lfd3nwya32ethzrkkbq(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__r6b2qcno2hyqpbizsdtoanhuz6dgn6ufjf5pszg5uozxj2tqz42a($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__5f4pbtptwoulqgxicyf3gwrhqlv6kkwv6cihqtsanyhubpbqecka(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__ztr6sdimkducivwun44ozlcgofqwuy2h7v2gw3uqvuukwee6jbya($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__xs25szxghpkypohfqd7ao5dzgyuexx4degac2htp64s5gmj5x6iq(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__kkuwh5n3zzv6tw25dg6dfldgw4aafdop5yzm6pt2ak57mkjtvpaa($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
>>>>>>> 68786c0ce7d1f583a09824a8bbc754e0b4f85675:compiler/lower/test/golden/derived-query/shop.statements.sql
=======
SET pg_plan_advice.advice = E''; PREPARE s__zn2jocw2eetxwhmdf4a4omnic3lnfwnintthqsy4xt52zodhbjaq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__x2rorgf5wvwg7sylffn3cdymem5n5fqzou7qdqbfhft5qb6ob7sa($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__tasytgspikg5kgjf4bkfidu44qz4pfhfjhqmboirtp5su2c7ixhq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__svxowzt3amlqdz3rxanbxzwmmxmlsode4dunf6aphcdlczonbgra($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__zn2jocw2eetxwhmdf4a4omnic3lnfwnintthqsy4xt52zodhbjaq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__x2rorgf5wvwg7sylffn3cdymem5n5fqzou7qdqbfhft5qb6ob7sa($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__tasytgspikg5kgjf4bkfidu44qz4pfhfjhqmboirtp5su2c7ixhq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__svxowzt3amlqdz3rxanbxzwmmxmlsode4dunf6aphcdlczonbgra($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
