SET pg_plan_advice.advice = E'SEQ_SCAN(g__0) NO_GATHER(g__0)'; PREPARE s__ezlgrk6zqxsgpxlpjesq7mett3gve655wju4itrlkhdfje24vava AS SELECT g__0."name" AS "name", g__0."sku" AS "sku" FROM "Shop"."Product" AS g__0 ORDER BY g__0."name", g__0."sku";
SET pg_plan_advice.advice = E'INDEX_SCAN(g__0 "Shop"."Review__pkey") NO_GATHER(g__0)'; PREPARE s__wz5yks4t7lmjt2ts2rv6kfv7inqligpdwjhrkudg7d2mxih7nssa("Shop"."Sku") AS SELECT g__0."author" AS "author", g__0."body" AS "body" FROM "Shop"."Review" AS g__0 WHERE g__0."sku" = $1::"Shop"."Sku" ORDER BY g__0."author";
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 93bbcf52e38d819ce891c80018b9fb07510e78dc:.jjconflict-base-0/compiler/lower/test/golden/stored-derived/shop.statements.sql
<<<<<<< 60de2421193d6abcb91077c81923bc8b88e699db:.jjconflict-base-0/compiler/lower/test/golden/stored-derived/shop.statements.sql
SET pg_plan_advice.advice = E''; PREPARE s__ci2yvz2vtyvf7gjpnckwshoc53hnt47kkkatbukqqt7hhszb3efa(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__s5efc56gmpakfyrp57qa4nv3k5iv7zizvfcueufszp5fumyba3ia($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__frf7b5akvvso6ikyisfxnsb2fge23hnrbs3jto6xdik2qmc3jtlq(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__p2tlzpl7j3sh6ajatkgdzcwagi7imwmfembleiloljwyy4z64mha($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__465bxqjagz6kwxzhlmyt7zuyao73rch3pfbag3plhypv7v7n46ja("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__co3rd35vkiaekpv4an3j2uh3gouak2sz47mg5upecysytpfig75a($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__jbxmsxjvnok364aa7n2x6wd62oe2mj7xxd2655ms7psgehmtxfcq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__2ejejtetlvug72jb4qjg772mozu73uvvjtlsstz42gtzxrz5libq($1::text[], $2::"Shop"."Sku"[]) AS __c;
=======
SET pg_plan_advice.advice = E''; PREPARE s__ahnskakunwnh2chsvxyufy47n6wtu2qtbzwhkkx6idgapy34iuxq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__nahhxsi7wbkz4itteigeecktyxrohmwuc7o4g63kulvfmnotg35a($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__fu27i6vnlhryjah65g72y5blzh3vr7v7w6cylmqsjns2r3psif5a(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__rumcbl43rm67d3rplz473iqowpkwzkns5pkx53v7poixzt6js2ra($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__7kbs2ncnc3ryloeq4l2twfend65pghzm2nwpdg65f2ftbpmjfyqq("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__7ao72sdaiftiuitlv6qlgcobdti7xysm3cbh3ajznd4mua7hntda($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qlpndliqc2oe2ngpl2b7rt3ufzephikcaacpuewt23ahje5e3raq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__skn7k5oxsdj6jsloty5rghpryahzuf4qdie6icbscarxbpgvuy3q($1::text[], $2::"Shop"."Sku"[]) AS __c;
>>>>>>> da0fb6baac62ab82a6212d525dbbaa3b8d8d18d5:compiler/lower/test/golden/stored-positioned/shop.statements.sql
=======
SET pg_plan_advice.advice = E''; PREPARE s__dyw7sueb2avyvsmhll6omi6sb7chhsw5ifgrphcxscr4kocqachq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__wh5n74qp3vdazt7dwvcfwh773u2avxtlb4xbgpalbyg4lw5meabq($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__frf7b5akvvso6ikyisfxnsb2fge23hnrbs3jto6xdik2qmc3jtlq(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__p2tlzpl7j3sh6ajatkgdzcwagi7imwmfembleiloljwyy4z64mha($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__nxsafqwv5jxgh5ysh7puigkpoafmpd7kgg7beamuwsbuo7yyxg5q("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__xhpxvg64r7sbqpekr3wehrqi2wtb33m3tmop76jsfs3albvklaiq($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__wsbnge6ogmlrgzpzjlyb6zmv7ggstyrxykpmaoeh4eomcziyhw7q(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__vajvlyca55m2zbitvi36nnxehs35rldiuuvi3ow7vaettkcphhsq($1::text[], $2::"Shop"."Sku"[]) AS __c;
>>>>>>> 8e5572a7aa510ec6cbacca0a35f6bf21a6ded0f7:compiler/lower/test/golden/stored-derived/shop.statements.sql
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
SET pg_plan_advice.advice = E''; PREPARE s__j4lftwznnoruksebftxwowkfjbillfchkaymghuz76yeyt54wrsq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__4po6m2btch6qlmxrud4lemgzn6dsdh7ilq6hp2p35zd4u7etxafa($1::text[], $2::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__fu27i6vnlhryjah65g72y5blzh3vr7v7w6cylmqsjns2r3psif5a(text[], text[], text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__rumcbl43rm67d3rplz473iqowpkwzkns5pkx53v7poixzt6js2ra($1::text[], $2::text[], $3::text[], $4::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__aurvzcxrefsa3wcfjqo4n7y2yfmi6vfx6mddc3zq7grlrupdzlba("Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__wtfqhtc4vroyksgezzcwvjmq26nctqokjr5x5v2ivexgvxj5qrma($1::"Shop"."Sku"[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__hnfkn2rgmraha3jae6v6fcnokf4enejcwliqehtvjxfqmbtu6qgq(text[], "Shop"."Sku"[]) AS SELECT * FROM "__grizzle__Shop".w__umqp62fdtngvt2sllanvgzushysuyh2sbhvojautyo5bk7hou5ka($1::text[], $2::"Shop"."Sku"[]) AS __c;
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
SET pg_plan_advice.advice = E''; PREPARE s__mfvltcmttykhu6z77q47nnqxgfdzov7vlswx3ml2qzkuh66kxqqq("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__2s4q4htxy66hdaf525sksasbs6lem5z5lgxo2sgu4oboiihvzuva($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__qo4uqnv4e7xy7hmug3ife5claahr2cetythsdq2xtpmq2zwmqobq("__grizzle__Shop"."t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba"[]) AS SELECT * FROM "__grizzle__Shop".w__uifrobpuubxwk35245bepvqx5mvprqnupiwwzoq6lwxhi3kqitiq($1::"__grizzle__Shop".t__omsfkraofhtlwxwh4sbqurkh3tfjwtrzyu67ozw2xua45pmypjba[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__tyz55k5y2ftjullccnc423hclhpr46ekhp4xnfwh2uze72hoyyeq("__grizzle__Shop"."t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca"[]) AS SELECT * FROM "__grizzle__Shop".w__n43hpm4jww7g3psapc7mamqb5cwyw3rydi5d5jandin7cbeo3bma($1::"__grizzle__Shop".t__ylhgg2x7h7rabkrrpwmvb5vf7vteo4rgjxghvu5tnpksrz5oxvca[]) AS __c;
SET pg_plan_advice.advice = E''; PREPARE s__tk5lrlhyojuyxaja7wsqrn7grj4jfnolumrxryvrlwp6na3gjx2q("__grizzle__Shop"."t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka"[]) AS SELECT * FROM "__grizzle__Shop".w__lum6czjnqjcnfk67dtmokh7xagotautwpstprrvuvj6n3cq3srpq($1::"__grizzle__Shop".t__biyefglf7xzyh2237gtsy6u7ktysovcf74ymi7ooo5p3scef3gka[]) AS __c;
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
