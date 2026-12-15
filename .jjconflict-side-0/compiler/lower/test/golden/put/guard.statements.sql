SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Timeback"."CurrentDocument__pkey") NO_GATHER(g__0)'; PREPARE s__uwep3c6u2myf7zgnktvzan6tdfqodgrt3mhta4ma5wnokk5zz7oq("Timeback"."DocumentIdentifier", "Timeback"."DocumentRoot") AS SELECT g__0."digest" AS "digest", g__0."previous" AS "previous", g__0."revision" AS "revision" FROM "Timeback"."CurrentDocument" AS g__0 WHERE g__0."identifier" = $1::"Timeback"."DocumentIdentifier" AND g__0."kind" = $2::"Timeback"."DocumentRoot";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6:.jjconflict-side-0/compiler/lower/test/golden/put/guard.statements.sql
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__ztv5cjdqicrtweybvjrg7zmmmwkpuh5rwvh47x6lgihkupkc2nia("__grizzle__Timeback"."t__fezyo33wsxdkwzr44vltxkuq5ckvweiyblwdi6wmqb4i5l27kqpa"[]) AS SELECT * FROM "__grizzle__Timeback".w__4pjajhnhkagopa5kltvhvda74vnrytfps5h4uolmspyakamhqdeq($1::"__grizzle__Timeback".t__fezyo33wsxdkwzr44vltxkuq5ckvweiyblwdi6wmqb4i5l27kqpa[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__xnkpsmxoii2m5aisikddeivckblqxkurhg6ndre3ozv2vcbtvrha(bytea[], "Timeback"."DocumentIdentifier"[], "Timeback"."DocumentRoot"[], int8[], int8[]) AS SELECT * FROM "__grizzle__Timeback".w__f4axvas5cihmcm6hixzprihxbg74nt25u6bq2bduyvasisfdhd3q($1::bytea[], $2::"Timeback"."DocumentIdentifier"[], $3::"Timeback"."DocumentRoot"[], $4::int8[], $5::int8[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__ztv5cjdqicrtweybvjrg7zmmmwkpuh5rwvh47x6lgihkupkc2nia("__grizzle__Timeback"."t__fezyo33wsxdkwzr44vltxkuq5ckvweiyblwdi6wmqb4i5l27kqpa"[]) AS SELECT * FROM "__grizzle__Timeback".w__4pjajhnhkagopa5kltvhvda74vnrytfps5h4uolmspyakamhqdeq($1::"__grizzle__Timeback".t__fezyo33wsxdkwzr44vltxkuq5ckvweiyblwdi6wmqb4i5l27kqpa[]) AS __c;
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00:compiler/lower/test/golden/put/guard.statements.sql
=======
SET pg_plan_advice.advice = E''; PREPARE s__ztv5cjdqicrtweybvjrg7zmmmwkpuh5rwvh47x6lgihkupkc2nia("__grizzle__Timeback"."t__fezyo33wsxdkwzr44vltxkuq5ckvweiyblwdi6wmqb4i5l27kqpa"[]) AS SELECT * FROM "__grizzle__Timeback".w__4pjajhnhkagopa5kltvhvda74vnrytfps5h4uolmspyakamhqdeq($1::"__grizzle__Timeback".t__fezyo33wsxdkwzr44vltxkuq5ckvweiyblwdi6wmqb4i5l27kqpa[]) AS __c;
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__ztv5cjdqicrtweybvjrg7zmmmwkpuh5rwvh47x6lgihkupkc2nia("__grizzle__Timeback"."t__fezyo33wsxdkwzr44vltxkuq5ckvweiyblwdi6wmqb4i5l27kqpa"[]) AS SELECT * FROM "__grizzle__Timeback".w__4pjajhnhkagopa5kltvhvda74vnrytfps5h4uolmspyakamhqdeq($1::"__grizzle__Timeback".t__fezyo33wsxdkwzr44vltxkuq5ckvweiyblwdi6wmqb4i5l27kqpa[]) AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
