import sys,re
# The Sweeps admission's idle-gated statement and its advice, read from its function body, as plain SQL to EXPLAIN.
inst, fn = sys.argv[1], sys.argv[2]
line = next(l for l in open(inst) if l.startswith('CREATE FUNCTION "__grizzle__Jobs".' + fn))
body = line[line.index("AS E'")+5:]
body = body.replace("''", "'").replace('\\n', '\n').replace('\\t', '\t')
m = re.search(r"SET LOCAL pg_plan_advice\.advice = E'([^']*OthersOpen__pkey[^']*)';\n\s*(SELECT .*?);\n", body, re.S)
adv, stmt = m.group(1), m.group(2)
stmt = re.sub(r"INTO p__\d+(, p__\d+)* FROM", "FROM", stmt)
print(adv); print(stmt)
