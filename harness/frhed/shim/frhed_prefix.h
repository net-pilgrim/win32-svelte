#pragma once

#define _VA_LIST_DEFINED 1
#define __LONG32 int
#include <errno.h>
#include <stdio.h>
#include "win32_wasm_shim.h"

/* Single-threaded WASM32 64-bit interlocked helpers missing under -fms-compatibility */
static __inline__ long long _InterlockedIncrement64(long long volatile *p) { return ++(*p); }
static __inline__ long long _InterlockedDecrement64(long long volatile *p) { return --(*p); }
static __inline__ long long _InterlockedExchange64(long long volatile *p, long long v) { long long o = *p; *p = v; return o; }
static __inline__ long long _InterlockedExchangeAdd64(long long volatile *p, long long v) { long long o = *p; *p += v; return o; }
static __inline__ long long _InterlockedAnd64(long long volatile *p, long long v) { long long o = *p; *p &= v; return o; }
static __inline__ long long _InterlockedOr64(long long volatile *p, long long v) { long long o = *p; *p |= v; return o; }
static __inline__ long long _InterlockedXor64(long long volatile *p, long long v) { long long o = *p; *p ^= v; return o; }

#ifdef __cplusplus
namespace std {
  struct nothrow_t {};
  extern const nothrow_t nothrow;
}
void* operator new(size_t size, const std::nothrow_t&) noexcept;
void* operator new[](size_t size, const std::nothrow_t&) noexcept;
void operator delete(void* ptr, const std::nothrow_t&) noexcept;
void operator delete[](void* ptr, const std::nothrow_t&) noexcept;
#endif

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#undef WIN32_LEAN_AND_MEAN
#define OPENFILENAME _COMMDLG_OFN
#define _COMMDLG_OFNW OPENFILENAMEW
#define _COMMDLG_OFNA OPENFILENAMEA
#include <commdlg.h>
#undef OPENFILENAME
#undef _COMMDLG_OFNW
#undef _COMMDLG_OFNA
#include <shellapi.h>
#include <ole2.h>
#include <commctrl.h>
#include <shlwapi.h>
#include <shlobj.h>
#include <oleauto.h>
#include <wchar.h>
#include <tchar.h>

typedef struct tagNMTVITEMCHANGE {
  NMHDR hdr;
  UINT uChanged;
  HTREEITEM hItem;
  UINT uStateNew;
  UINT uStateOld;
  LPARAM lParam;
} NMTVITEMCHANGE;

#ifndef _MAX_PATH
#define _MAX_PATH 260
#endif
#ifndef _MAX_DRIVE
#define _MAX_DRIVE 3
#endif
#ifndef _MAX_DIR
#define _MAX_DIR 256
#endif
#ifndef _MAX_FNAME
#define _MAX_FNAME 256
#endif
#ifndef _MAX_EXT
#define _MAX_EXT 256
#endif
#ifndef _strdup
#define _strdup strdup
#endif
static __inline__ void __security_init_cookie(void) {}

/* Allow FRHED/precomp.h NT4::GetOpenFileName(NT4::OPENFILENAME*) without colliding with GetOpenFileNameW */
#undef GetOpenFileName
#undef GetSaveFileName

#ifndef _O_RDONLY
#define _O_RDONLY 0x0000
#define _O_WRONLY 0x0001
#define _O_RDWR   0x0002
#define _O_APPEND 0x0008
#define _O_CREAT  0x0100
#define _O_TRUNC  0x0200
#define _O_EXCL   0x0400
#define _O_BINARY 0x8000
#define _O_TEXT   0x4000
#endif
#ifndef _SH_DENYNO
#define _SH_DENYNO 0x40
#define _SH_DENYWR 0x20
#define _SH_DENYRD 0x30
#define _SH_DENYRW 0x10
#endif
#ifndef _S_IREAD
#define _S_IREAD  0x0100
#define _S_IWRITE 0x0080
#endif
#ifndef RTL_NUMBER_OF
#define RTL_NUMBER_OF(x) (sizeof(x) / sizeof((x)[0]))
#endif
#ifndef SecureZeroMemory
#define SecureZeroMemory(d, l) memset((d), 0, (l))
#endif
#ifndef CopyMemory
#define CopyMemory(d, s, l) memcpy((d), (s), (l))
#endif
#ifndef ZeroMemory
#define ZeroMemory(d, l) memset((d), 0, (l))
#endif
#ifndef MoveMemory
#define MoveMemory(d, s, l) memmove((d), (s), (l))
#endif

#ifdef __cplusplus
extern "C" {
#endif
int frhed_wopen(const wchar_t *path, int oflag, ...);
int frhed_wsopen(const wchar_t *path, int oflag, int shflag, ...);
int frhed_read(int fd, void *buf, unsigned int count);
int frhed_write(int fd, const void *buf, unsigned int count);
int frhed_close(int fd);
int64_t frhed_lseeki64(int fd, int64_t offset, int origin);
int64_t frhed_filelengthi64(int fd);
int frhed_waccess(const wchar_t *path, int mode);
int frhed_wchmod(const wchar_t *path, int pmode);
FILE *frhed_wfopen(const wchar_t *path, const wchar_t *mode);
int frhed_memicmp(const void *a, const void *b, size_t n);
int64_t frhed_ftelli64(FILE *f);
int frhed_fseeki64(FILE *f, int64_t offset, int origin);
wchar_t *frhed_wcsset(wchar_t *s, wchar_t c);
wchar_t *frhed_wfullpath(wchar_t *absPath, const wchar_t *relPath, size_t maxLength);
int frhed_wchdir(const wchar_t *dir);
int frhed_wcreat(const wchar_t *path, int pmode);
int frhed_wrename(const wchar_t *oldname, const wchar_t *newname);
intptr_t frhed_get_osfhandle(int fd);
size_t frhed_msize(void *p);
void *frhed_track_malloc(size_t n);
void frhed_wsplitpath(const wchar_t *path, wchar_t *drive, wchar_t *dir, wchar_t *fname, wchar_t *ext);

size_t frhed_wcslen(const wchar_t *s);
wchar_t *frhed_wcscpy(wchar_t *dst, const wchar_t *src);
wchar_t *frhed_wcsncpy(wchar_t *dst, const wchar_t *src, size_t n);
wchar_t *frhed_wcscat(wchar_t *dst, const wchar_t *src);
int frhed_wcscmp(const wchar_t *a, const wchar_t *b);
int frhed_wcsncmp(const wchar_t *a, const wchar_t *b, size_t n);
int frhed_wcsicmp(const wchar_t *a, const wchar_t *b);
int frhed_wcsnicmp(const wchar_t *a, const wchar_t *b, size_t n);
wchar_t *frhed_wcsrchr(const wchar_t *s, wchar_t c);
wchar_t *frhed_wcsstr(const wchar_t *hay, const wchar_t *needle);
long frhed_wcstol(const wchar_t *s, wchar_t **endptr, int base);
unsigned long frhed_wcstoul(const wchar_t *s, wchar_t **endptr, int base);
int64_t frhed_wcstoi64(const wchar_t *s, wchar_t **endptr, int base);
uint64_t frhed_wcstoui64(const wchar_t *s, wchar_t **endptr, int base);
int frhed_wtoi(const wchar_t *s);
int frhed_vsnwprintf(wchar_t *buf, size_t count, const wchar_t *fmt, va_list ap);
int frhed_snwprintf(wchar_t *buf, size_t count, const wchar_t *fmt, ...);
int frhed_swprintf_legacy(wchar_t *buf, const wchar_t *fmt, ...);
int frhed_swscanf(const wchar_t *str, const wchar_t *fmt, ...);
wchar_t *frhed_wcsdup(const wchar_t *s);
#ifdef __cplusplus
}
#endif

#define _wopen frhed_wopen
#define _topen frhed_wopen
#define _wsopen frhed_wsopen
#define _tsopen frhed_wsopen
#define _read frhed_read
#define _write frhed_write
#define _close frhed_close
#define _lseek(fd, off, org) ((long)frhed_lseeki64((fd), (off), (org)))
#define _lseeki64 frhed_lseeki64
#define _filelength(fd) ((long)frhed_filelengthi64(fd))
#define _filelengthi64 frhed_filelengthi64
#define _waccess frhed_waccess
#define _taccess frhed_waccess
#define _wchmod frhed_wchmod
#define _tchmod frhed_wchmod
#define _wfopen frhed_wfopen
#define _tfopen frhed_wfopen
#define _memicmp frhed_memicmp
#define _ftelli64 frhed_ftelli64
#define _fseeki64 frhed_fseeki64
#define _wcsset frhed_wcsset
#define _tcsset frhed_wcsset
#define _wfullpath frhed_wfullpath
#define _tfullpath frhed_wfullpath
#define _wchdir frhed_wchdir
#define _tchdir frhed_wchdir
#define _wcreat frhed_wcreat
#define _tcreat frhed_wcreat
#define _wrename frhed_wrename
#define _trename frhed_wrename
#define _wsplitpath frhed_wsplitpath
#define _tsplitpath frhed_wsplitpath
#define _get_osfhandle frhed_get_osfhandle
#define _msize frhed_msize

#define wcslen frhed_wcslen
#define wcscpy frhed_wcscpy
#define wcsncpy frhed_wcsncpy
#define wcscat frhed_wcscat
#define wcscmp frhed_wcscmp
#define wcsncmp frhed_wcsncmp
#undef _wcsicmp
#define _wcsicmp frhed_wcsicmp
#define _wcsnicmp frhed_wcsnicmp
#define wcsrchr frhed_wcsrchr
#define wcsstr frhed_wcsstr
#define wcstol frhed_wcstol
#define wcstoul frhed_wcstoul
#define _wcstoi64 frhed_wcstoi64
#define _wcstoui64 frhed_wcstoui64
#define _wtoi frhed_wtoi
#define _wtol(s) frhed_wcstol((s), 0, 10)
#define _vsnwprintf frhed_vsnwprintf
#define _vsntprintf frhed_vsnwprintf
#define _snwprintf frhed_snwprintf
#define _sntprintf frhed_snwprintf
#undef swprintf
#define swprintf frhed_swprintf_legacy
#define _stprintf frhed_swprintf_legacy
#define _stscanf frhed_swscanf
#define swscanf frhed_swscanf
#define _wcsdup frhed_wcsdup
#define _tcsdup frhed_wcsdup
#define _tcslen frhed_wcslen
#define _tcscpy frhed_wcscpy
#define _tcsncpy frhed_wcsncpy
#define _tcscat frhed_wcscat
#define _tcscmp frhed_wcscmp
#define _tcsncmp frhed_wcsncmp
#define _tcsicmp frhed_wcsicmp
#define _tcsnicmp frhed_wcsnicmp
#define _tcschr win32_wasm_wcschr
#define _tcsrchr frhed_wcsrchr
#define _tcsstr frhed_wcsstr
#define _tcstol frhed_wcstol
#define _tcstoul frhed_wcstoul
#define _tcstoi64 frhed_wcstoi64
#define _tcstoui64 frhed_wcstoui64
#define _ttoi frhed_wtoi
#define _ttol(s) frhed_wcstol((s), 0, 10)
#define _stricmp strcasecmp
#define _strnicmp strncasecmp
#define stricmp strcasecmp
#define strnicmp strncasecmp
#define _snprintf snprintf
#define _vsnprintf vsnprintf

#ifdef __cplusplus
class HGlobalStream;
HGlobalStream& hex(HGlobalStream& s);
HGlobalStream& nbsp(HGlobalStream& s);
HGlobalStream& escapefilter(HGlobalStream& s);
template <typename T>
inline T& frhed_lval(T&& v) { return v; }
#endif

#ifdef FRHED_DISTINCT_SIZE_T
#define size_t unsigned int
#endif
