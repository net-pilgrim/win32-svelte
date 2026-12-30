/*
 * win32_wasm_shim.h - Minimal Win32-on-WASM32 shim for Zig's bundled MinGW-w64 headers + wasi-libc.
 *
 * Included automatically via `-include include/win32_wasm_shim.h` (or `#include "windows.h"`).
 * Lets standard Win32 C/C++ code compile cleanly against MinGW-w64 <windows.h> while linking
 * against full wasi-libc (`-target wasm32-wasi -mexec-model=reactor`).
 */

#ifndef _WIN32_WASM_SHIM_H
#define _WIN32_WASM_SHIM_H

/* Pull in wasi-libc / clang core types FIRST so MinGW corecrt.h defers to them */
#include <stddef.h>
#include <stdint.h>
#include <stdarg.h>
#include <time.h>

#ifndef _SIZE_T_DEFINED
#define _SIZE_T_DEFINED
#endif
#ifndef _SSIZE_T_DEFINED
#define _SSIZE_T_DEFINED
typedef long ssize_t;
#endif
#ifndef _INTPTR_T_DEFINED
#define _INTPTR_T_DEFINED
#endif
#ifndef _UINTPTR_T_DEFINED
#define _UINTPTR_T_DEFINED
#endif
#ifndef _PTRDIFF_T_DEFINED
#define _PTRDIFF_T_DEFINED
#endif
#ifndef _WCHAR_T_DEFINED
#define _WCHAR_T_DEFINED 1
#endif
#ifndef _WCTYPE_T_DEFINED
#define _WCTYPE_T_DEFINED
#endif
#ifndef _TIME_T_DEFINED
#define _TIME_T_DEFINED
#endif
#ifndef _TIME32_T_DEFINED
#define _TIME32_T_DEFINED
typedef int32_t __time32_t;
#endif
#ifndef _TIME64_T_DEFINED
#define _TIME64_T_DEFINED
typedef int64_t __time64_t;
#endif
#ifndef _TIMEVAL_DEFINED
#define _TIMEVAL_DEFINED
#endif
#ifndef _ERRCODE_DEFINED
#define _ERRCODE_DEFINED
#endif
#ifndef _RSIZE_T_DEFINED
#define _RSIZE_T_DEFINED
#endif

/* Skip x86 stralign.h and POSIX sys/select.h (MinGW winsock.h owns fd_set) */
#ifndef _SYS_SELECT_H
#define _SYS_SELECT_H
#endif
#ifndef __STRALIGN_H_
#define __STRALIGN_H_
#endif
#ifndef __MINGW_NOTHROW
#define __MINGW_NOTHROW
#endif

/* 32-bit Windows target macros for MinGW-w64 headers */
#ifndef _WIN32
#define _WIN32 1
#endif
#ifndef WIN32
#define WIN32 1
#endif
#ifndef _X86_
#define _X86_ 1
#endif
#ifndef __i386__
#define __i386__ 1
#endif
#ifndef _M_IX86
#define _M_IX86 600
#endif
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#ifndef WINVER
#define WINVER 0x0A00
#endif
#ifndef _WIN32_IE
#define _WIN32_IE 0x0600
#endif

/* Suppress x86 calling conventions and dllimport on wasm32 */
#ifndef __stdcall
#define __stdcall
#endif
#ifndef _stdcall
#define _stdcall
#endif
#ifndef __cdecl
#define __cdecl
#endif
#ifndef _cdecl
#define _cdecl
#endif
#ifndef __fastcall
#define __fastcall
#endif
#ifndef _fastcall
#define _fastcall
#endif
#ifndef __thiscall
#define __thiscall
#endif
#ifndef __declspec
#define __declspec(x)
#endif
#define _CRTIMP
#define DECLSPEC_IMPORT
#define WINBASEAPI
#define WINUSERAPI
#define WINGDIAPI
#define WINADVAPI
#define WINMMAPI
#define WINCOMMDLGAPI
#define WINSHELLAPI
#define WINCOMMCTRLAPI
#define WINSCARDAPI
#define WINSPOOLAPI
#define WININETAPI

/* Legacy / Wine / MSVC CRT helpers */
#ifndef WIN32_IMPORT
#define WIN32_IMPORT(name) __attribute__((import_module("env"), import_name(name)))
#endif
#ifndef ARRAY_SIZE
#define ARRAY_SIZE(x) (sizeof(x) / sizeof((x)[0]))
#endif
#ifndef RtlUshortByteSwap
#define RtlUshortByteSwap(x) ((unsigned short)(((unsigned short)(x) << 8) | ((unsigned short)(x) >> 8)))
#endif
#ifndef NOMINMAX
#ifndef min
#define min(a, b) (((a) < (b)) ? (a) : (b))
#endif
#ifndef max
#define max(a, b) (((a) > (b)) ? (a) : (b))
#endif
#endif
#ifndef _vsnprintf
#define _vsnprintf vsnprintf
#endif
#ifndef _hypot
#define _hypot hypot
#endif

/* MSVC CRT extension used by Wine calc (not in POSIX/wasi-libc) */
static __inline__ char *win32_wasm_strrev(char *s) {
    if (!s) return s;
    char *a = s, *b = s;
    while (*b) b++;
    if (b > a) b--;
    while (a < b) {
        char t = *a;
        *a++ = *b;
        *b-- = t;
    }
    return s;
}
#ifndef strrev
#define strrev win32_wasm_strrev
#endif
#ifndef _strrev
#define _strrev win32_wasm_strrev
#endif

static __inline__ wchar_t *win32_wasm_wcsupr(wchar_t *s) {
    if (!s) return s;
    for (wchar_t *p = s; *p; p++) {
        if (*p >= L'a' && *p <= L'z') *p = (wchar_t)(*p - 32);
    }
    return s;
}
#ifndef _wcsupr
#define _wcsupr win32_wasm_wcsupr
#endif

static __inline__ int win32_wasm_wcsicmp(const wchar_t *a, const wchar_t *b) {
    if (!a) return b ? -1 : 0;
    if (!b) return 1;
    while (*a && *b) {
        wchar_t ca = (*a >= L'a' && *a <= L'z') ? (wchar_t)(*a - 32) : *a;
        wchar_t cb = (*b >= L'a' && *b <= L'z') ? (wchar_t)(*b - 32) : *b;
        if (ca != cb) return (int)ca - (int)cb;
        a++; b++;
    }
    return (int)*a - (int)*b;
}
#ifndef _wcsicmp
#define _wcsicmp win32_wasm_wcsicmp
#endif

/*
 * When compiling Win32 Unicode apps with -fshort-wchar (2-byte UTF-16 wchar_t),
 * avoid calling wasi-libc's precompiled 4-byte wchar_t string functions.
 */
#if defined(__SIZEOF_WCHAR_T__) && __SIZEOF_WCHAR_T__ == 2
static __inline__ wchar_t *win32_wasm_wcschr(const wchar_t *s, wchar_t c) {
    while (*s) {
        if (*s == c) return (wchar_t *)s;
        s++;
    }
    return c == 0 ? (wchar_t *)s : (wchar_t *)0;
}
#define wcschr win32_wasm_wcschr

static __inline__ int win32_wasm_swprintf(wchar_t *buf, size_t maxCount, const wchar_t *fmt, ...) {
    if (!buf || maxCount == 0 || !fmt) return 0;
    va_list ap;
    va_start(ap, fmt);
    size_t pos = 0;
    while (*fmt && pos + 1 < maxCount) {
        if (*fmt != L'%') {
            buf[pos++] = *fmt++;
            continue;
        }
        fmt++;
        while (*fmt == L'-' || *fmt == L'+' || *fmt == L' ' || *fmt == L'0' || (*fmt >= L'0' && *fmt <= L'9')) fmt++;
        if (*fmt == L'l' || *fmt == L'h') fmt++;
        if (*fmt == L'd' || *fmt == L'i') {
            long val = va_arg(ap, int);
            char tmp[24];
            int n = 0;
            unsigned long u = val < 0 ? (unsigned long)(-val) : (unsigned long)val;
            if (val < 0 && pos + 1 < maxCount) buf[pos++] = L'-';
            if (u == 0) tmp[n++] = '0';
            while (u > 0) { tmp[n++] = (char)('0' + (u % 10)); u /= 10; }
            while (n > 0 && pos + 1 < maxCount) buf[pos++] = (wchar_t)tmp[--n];
        } else if (*fmt == L'u' || *fmt == L'x' || *fmt == L'X') {
            unsigned long u = va_arg(ap, unsigned int);
            unsigned long base = (*fmt == L'u') ? 10 : 16;
            const char *digits = (*fmt == L'X') ? "0123456789ABCDEF" : "0123456789abcdef";
            char tmp[24];
            int n = 0;
            if (u == 0) tmp[n++] = '0';
            while (u > 0) { tmp[n++] = digits[u % base]; u /= base; }
            while (n > 0 && pos + 1 < maxCount) buf[pos++] = (wchar_t)tmp[--n];
        } else if (*fmt == L's') {
            const wchar_t *s = va_arg(ap, const wchar_t *);
            if (s) {
                while (*s && pos + 1 < maxCount) buf[pos++] = *s++;
            }
        } else if (*fmt == L'c') {
            buf[pos++] = (wchar_t)va_arg(ap, int);
        } else if (*fmt) {
            buf[pos++] = *fmt;
        }
        if (*fmt) fmt++;
    }
    buf[pos] = 0;
    va_end(ap);
    return (int)pos;
}
#define swprintf win32_wasm_swprintf
#endif /* __SIZEOF_WCHAR_T__ == 2 */

#endif /* _WIN32_WASM_SHIM_H */
