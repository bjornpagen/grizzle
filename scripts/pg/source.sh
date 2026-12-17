#!/usr/bin/env bash
# Puts the pinned PostgreSQL release's source at $GRIZZLE_PG_SRC, and a build directory for it, configured to install at
# $GRIZZLE_PG_PREFIX, at $GRIZZLE_PG_BUILD. build.sh runs it first; run it alone to read the source the build is made
# from.
#
# The source is the release's tarball, PG_PIN_TARBALL, and nothing else: the official release, unpatched, as hosted
# providers build it. The tarball is fetched once to $GRIZZLE_PG_TARBALL, put there only after its SHA-256 is the pin's
# PG_PIN_SHA256, and verified again before every extraction, so a tarball that is not the pinned release is refused,
# never extracted. The source and the build directory are made anew on every run, so nothing of an earlier source or
# build is left in either, and nothing is ever built in the source.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
source "$here/pin.env"

# Whether the file $1 is the pinned release: its SHA-256 is PG_PIN_SHA256.
sha256_of() {
	if command -v sha256sum >/dev/null 2>&1; then
		sha256sum "$1" | awk '{print $1}'
	else
		shasum -a 256 "$1" | awk '{print $1}'
	fi
}
pinned_release() { [[ "$(sha256_of "$1")" == "$PG_PIN_SHA256" ]]; }

if [[ ! -e "$GRIZZLE_PG_TARBALL" ]]; then
	fetched="$GRIZZLE_PG_TARBALL.part"
	trap 'rm -f "$fetched"' EXIT
	mkdir -p "$(dirname "$GRIZZLE_PG_TARBALL")"
	curl --fail --silent --show-error --location --proto '=https' --output "$fetched" "$PG_PIN_TARBALL"
	if ! pinned_release "$fetched"; then
		echo "$PG_PIN_TARBALL is not the pinned release: its SHA-256 is $(sha256_of "$fetched"), not $PG_PIN_SHA256" >&2
		exit 1
	fi
	mv "$fetched" "$GRIZZLE_PG_TARBALL"
fi
if ! pinned_release "$GRIZZLE_PG_TARBALL"; then
	echo "$GRIZZLE_PG_TARBALL is not the pinned release: its SHA-256 is not $PG_PIN_SHA256. Remove it and run this again." >&2
	exit 1
fi

rm -rf "$GRIZZLE_PG_SRC"
mkdir -p "$GRIZZLE_PG_SRC"
tar -xjf "$GRIZZLE_PG_TARBALL" -C "$GRIZZLE_PG_SRC" --strip-components 1
echo "PostgreSQL $PG_PIN_VERSION at $GRIZZLE_PG_SRC: $PG_PIN_TARBALL, SHA-256 $PG_PIN_SHA256 ($PG_PIN_TAG, $PG_PIN_COMMIT)"

# On macOS, Homebrew keeps openssl@3 and readline keg-only outside default pkg-config search paths.
# Prepend /usr/local/opt first, then /opt/homebrew/opt so Apple Silicon arm64 Homebrew takes precedence.
if [[ "$(uname -s)" == "Darwin" ]]; then
	for keg_root in /usr/local/opt /opt/homebrew/opt; do
		for pkg in openssl@3 readline lz4 zstd; do
			pc="$keg_root/$pkg/lib/pkgconfig"
			if [[ -d "$pc" ]]; then
				PKG_CONFIG_PATH="$pc${PKG_CONFIG_PATH:+:$PKG_CONFIG_PATH}"
			fi
		done
	done
	export PKG_CONFIG_PATH
fi

# The OpenSSL the build links is the system's, which meson finds by pkg-config. Every network connection grizzle makes
# negotiates TLS 1.3 with the key exchange X25519MLKEM768 alone (packages/grizzle/src/adapter/connection/tls-policy.ts),
# which OpenSSL has from 3.5, so a server linked against an older one refuses every connection the tests make: the
# build is refused before it starts, never made against a library the policy cannot run on.
openssl_version="$(pkg-config --modversion openssl 2>/dev/null || true)"
if [[ -z "$openssl_version" ]]; then
	echo "pkg-config finds no OpenSSL: install its development package (3.5 or later) and run this again." >&2
	exit 1
fi
if [[ "$(printf '%s\n' 3.5.0 "$openssl_version" | sort -V | head -n 1)" != 3.5.0 ]]; then
	echo "PostgreSQL would link OpenSSL $openssl_version, older than 3.5, which has no X25519MLKEM768: grizzle's TLS policy needs it. Install OpenSSL 3.5 or later (Ubuntu 26.04's libssl-dev or Homebrew openssl@3) and run this again." >&2
	exit 1
fi

# The libraries go to the prefix's lib, where pgvector's run path names them, not to the multiarch directory meson picks
# on Ubuntu. The regression suites run the build's temporary installation, whose programs and modules carry the
# prefix's lib as their run path, and the prefix holds the previous build or none. meson's test environment puts the
# temporary installation's library directory first on LD_LIBRARY_PATH, which every program pg_regress starts inherits,
# and the loader searches LD_LIBRARY_PATH before a RUNPATH, so the suites test this build alone. The link writes the run
# path as RUNPATH on ELF linkers: an RPATH would come before LD_LIBRARY_PATH. Apple ld rejects --enable-new-dtags.
rm -rf "$GRIZZLE_PG_BUILD"
mkdir -p "$(dirname "$GRIZZLE_PG_BUILD")"
meson_link_args=()
if [[ "$(uname -s)" == "Linux" ]]; then
	meson_link_args+=(-Dc_link_args=-Wl,--enable-new-dtags)
fi
meson setup "$GRIZZLE_PG_BUILD" "$GRIZZLE_PG_SRC" \
	--prefix="$GRIZZLE_PG_PREFIX" --libdir=lib \
	"${meson_link_args[@]}" \
	-Dllvm=disabled -Dssl=openssl -Dlz4=enabled -Dzstd=enabled -Dreadline=enabled \
	-Dicu=disabled -Ddocs=disabled -Dtap_tests=disabled -Dcassert=false
