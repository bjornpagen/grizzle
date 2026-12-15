/*
 * Native standalone host for grizzle-compile (Chez Scheme 10.4.1 + statically linked libidris2_support.a).
 *
 * Contract (packages/engine/src/index.ts):
 * - Native ELF64/Mach-O executable, never a script.
 * - Locates petite.boot, scheme.boot and grizzle-compile.so beside its own real binary path, through
 *   any symlinks pnpm places before it, without reading PATH, SCHEMEHEAPDIRS, LD_LIBRARY_PATH or
 *   DYLD_LIBRARY_PATH (the CLI spawns the engine with env: {}).
 * - Linked only against the platform C/math/pthread/dl (+ iconv on macOS) libraries; libkernel.a,
 *   liblz4.a, libz.a and libidris2_support.a are linked statically.
 */
#define _POSIX_C_SOURCE 200809L

#include <errno.h>
#include <limits.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#if defined(__APPLE__)
#include <mach-o/dyld.h>
#endif

#include "scheme.h"

#ifndef PATH_MAX
#define PATH_MAX 4096
#endif

static void abnormal_exit(void) {
	_exit(1);
}

static int resolve_exe_dir(char *out, size_t out_sz) {
	char raw[PATH_MAX];
	char resolved[PATH_MAX];

#if defined(__APPLE__)
	uint32_t sz = (uint32_t)sizeof(raw);
	if (_NSGetExecutablePath(raw, &sz) != 0) {
		return -1;
	}
#elif defined(__linux__)
	ssize_t n = readlink("/proc/self/exe", raw, sizeof(raw) - 1);
	if (n <= 0 || (size_t)n >= sizeof(raw)) {
		return -1;
	}
	raw[n] = '\0';
#else
#error "Unsupported target platform for standalone-chez.c"
#endif

	if (realpath(raw, resolved) == NULL) {
		return -1;
	}
	char *slash = strrchr(resolved, '/');
	if (slash == NULL) {
		return -1;
	}
	size_t dir_len = (size_t)(slash - resolved);
	if (dir_len == 0) {
		dir_len = 1;
	}
	if (dir_len + 1 > out_sz) {
		return -1;
	}
	memcpy(out, resolved, dir_len);
	out[dir_len] = '\0';
	return 0;
}

static int child_path(char *out, size_t out_sz, const char *dir, const char *file) {
	int n = (strcmp(dir, "/") == 0)
		? snprintf(out, out_sz, "/%s", file)
		: snprintf(out, out_sz, "%s/%s", dir, file);
	return (n > 0 && (size_t)n < out_sz) ? 0 : -1;
}

int main(int argc, char **argv) {
	char dir[PATH_MAX];
	char petite_boot[PATH_MAX];
	char scheme_boot[PATH_MAX];
	char program_so[PATH_MAX];

	if (resolve_exe_dir(dir, sizeof(dir)) != 0 ||
		child_path(petite_boot, sizeof(petite_boot), dir, "petite.boot") != 0 ||
		child_path(scheme_boot, sizeof(scheme_boot), dir, "scheme.boot") != 0 ||
		child_path(program_so, sizeof(program_so), dir, "grizzle-compile.so") != 0) {
		fprintf(stderr, "grizzle-compile: failed to resolve artifact directory\n");
		return 70;
	}

	Sscheme_init(abnormal_exit);
	Sregister_boot_file(petite_boot);
	Sregister_boot_file(scheme_boot);
	Sbuild_heap(NULL, NULL);

	int status = Sscheme_program(program_so, argc, (const char **)argv);
	Sscheme_deinit();
	return status;
}
