SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
SET pg_plan_advice.advice = E''; PREPARE s__dwcphy37ukl2inp4h4cc37eclndygqsmzg3em3ignu4q4nf6ycvq AS SELECT * FROM "__grizzle__Shop".w__ldgxt7ux3dtf4cadwkzqz4whughbaqs67l2a75xkmnvjpudz6aja() AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__frf7b5akvvso6ikyisfxnsb2fge23hnrbs3jto6xdik2qmc3jtlq(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__p2tlzpl7j3sh6ajatkgdzcwagi7imwmfembleiloljwyy4z64mha($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__tb5igtjigeszvm6alndnnqijuaszsem7c2f4m36lguu7mi4azkyq("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__mmzgx7l2y3ik5ehzrfkihervqzccefhwgdlngxgfs7i22qb7fciq($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__wh3t4qgrpx6qpy4sojp4fgx6sco242n6auwi55ch453sd3oebxoa(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__zwyktjnm6i6b47qpqixst4ysw72sso45uywb772dlkbov6i7jjoa($1::text[], $2::"Shop"."Sku"[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__wl3vk6cer74tat4ap4ydj2z4d4x7avd5ng5rpczof3cgoatl6v6q AS SELECT * FROM "__grizzle__Shop".w__ivjawm7fsqg4hho3eu753uava3kq6egdjig7bbsmve7i7qwbo52a() AS __c;
<<<<<<< 63474151a5d491fc86114bf0b3b03f338fed91a6:.jjconflict-base-0/compiler/lower/test/golden/values/shop.statements.sql
SET pg_plan_advice.advice = E''; PREPARE s__fu27i6vnlhryjah65g72y5blzh3vr7v7w6cylmqsjns2r3psif5a(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__rumcbl43rm67d3rplz473iqowpkwzkns5pkx53v7poixzt6js2ra($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__d5e5xkw6jwrlxmgyqb3jhovd2vj34vcysrngzkv2r27rkzv2kwkq("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__opyxoyn6v6kb5ct66uscbhwecadyfcs3dll5k32goslj7keoqr7q($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__27bz4nxiux5uycxrxkbhmufrqt2nov7xyagfhqc44xg33uvqb2ja(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__zisgjdu2wikttcwnih2ebs57qcagnh2wvzbpjaupod5uqkieln7a($1::text[], $2::"Shop"."Sku"[]) AS __c;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
SET pg_plan_advice.advice = E''; PREPARE s__qo4uqnv4e7xy7hmug3ife5claahr2cetythsdq2xtpmq2zwmqobq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__uifrobpuubxwk35245bepvqx5mvprqnupiwwzoq6lwxhi3kqitiq($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__phdfhjnld47updnkzwggrh3op73paf3qktdmorv5vpydyv5f6vnq("__grizzle__Shop"."t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca"[]) AS SELECT * FROM "__grizzle__Shop".w__g6n4gv6mhvirtbo4drqh675rxijjsa4ypye6sjzyor57iko5hcya($1::"__grizzle__Shop".t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__o76ttqudrpibgc5drtszzhuwyvqavnnkr6zuhn65r5oq3iapgj6a("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__yrynulnisdfgzfxq4vpnczvuygji2fhzwowkwhpepvtnayb36eva($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
>>>>>>> 0648abf12f0c3ef66a6a3a6e0b6a0cb31b671e00:compiler/lower/test/golden/values/shop.statements.sql
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
SET pg_plan_advice.advice = E''; PREPARE s__wl3vk6cer74tat4ap4ydj2z4d4x7avd5ng5rpczof3cgoatl6v6q AS SELECT * FROM "__grizzle__Shop".w__ivjawm7fsqg4hho3eu753uava3kq6egdjig7bbsmve7i7qwbo52a() AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qo4uqnv4e7xy7hmug3ife5claahr2cetythsdq2xtpmq2zwmqobq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__uifrobpuubxwk35245bepvqx5mvprqnupiwwzoq6lwxhi3kqitiq($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__phdfhjnld47updnkzwggrh3op73paf3qktdmorv5vpydyv5f6vnq("__grizzle__Shop"."t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca"[]) AS SELECT * FROM "__grizzle__Shop".w__g6n4gv6mhvirtbo4drqh675rxijjsa4ypye6sjzyor57iko5hcya($1::"__grizzle__Shop".t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__o76ttqudrpibgc5drtszzhuwyvqavnnkr6zuhn65r5oq3iapgj6a("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__yrynulnisdfgzfxq4vpnczvuygji2fhzwowkwhpepvtnayb36eva($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
