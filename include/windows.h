/*
 * windows.h - Thin wrapper forwarding to Zig's bundled MinGW-w64 <windows.h>
 * with the win32-svelte wasm32-wasi compatibility shim preloaded.
 */

#ifndef _WIN32_WASM_WINDOWS_H
#define _WIN32_WASM_WINDOWS_H

#include "win32_wasm_shim.h"
#include_next <windows.h>

#endif /* _WIN32_WASM_WINDOWS_H */
