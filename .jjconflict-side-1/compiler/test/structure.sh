#!/bin/bash
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
# The compiler's structural rule, checked before anything builds: no package cycle. Each package depends only on
# packages before it in the one order (compiler/README.md), so no lower package can reach a higher one (analysis never
# depends on plan).
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# The compiler's structural rules, checked before anything builds: no package cycle, each package depending only on
# packages before it in the one order (compiler/README.md), so no lower package can reach a higher one (analysis never
# depends on plan); and no unary Nat arithmetic, Prelude's divNatNZ, modNatNZ and their kin, which take one step per
# unit of the dividend (Emit.Codecs' maxBodyBytes divided a 2^30-byte budget so, 24 s for a one-query request).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
set -euo pipefail
compiler=$(cd "$(dirname "$0")/.." && pwd)
failed=0
order=(core ir edsl analysis plan ddl lower den oracle compile)

# Packages a manifest depends on, by their directory names.
depends_of() {
	awk '/^depends[ \t]*=/{l=1; sub(/^depends[ \t]*=/,"")} l && /^[a-z]+[ \t]*=/ && !/^depends/{l=0} l{gsub(/[ \t,]/," "); for(i=1;i<=NF;i++) print $i}' "$1" \
		| sed 's/^grizzle-//'
}
for i in "${!order[@]}"; do
	p=${order[$i]}
	earlier=" ${order[*]:0:$i} "
	for d in $(depends_of "$compiler/$p/grizzle-$p.ipkg"); do
		if [[ "$earlier" != *" $d "* ]]; then
			echo "structure: grizzle-$p depends on grizzle-$d, which is not before it (${order[*]}): a package cycle" >&2
			failed=1
		fi
	done
done

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
# Unary Nat division: each named function recurses once per unit of its dividend. Divide in Integer (`div`/`mod` on
# Integer, a machine operation) and cast back.
unary='\b(divNatNZ|modNatNZ|divCeilNZ|divCeil|divNat|modNat|divmodNatNZ)\b'
if hits=$(grep -rnE "$unary" --include="*.idr" "$compiler"/*/src); then
	echo "structure: unary Nat arithmetic, one step per unit of the dividend; divide in Integer and cast back:" >&2
	echo "$hits" >&2
	failed=1
fi

# A declaration count is the roster's (Schema.Env declarationCount, O(1)), never the length of a list of every
# declaration of the kind, built per call.
if hits=$(grep -rnE 'length \(?\$? ?\(?declarations ' --include="*.idr" "$compiler"/*/src); then
	echo "structure: a declaration count built as a list's length; read declarationCount (the roster's count) instead:" >&2
	echo "$hits" >&2
	failed=1
fi

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
exit $failed
