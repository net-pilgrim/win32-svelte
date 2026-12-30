/*
 * frhed_entry.cpp - WebAssembly entry point & Win32/UTF-16 CRT shims for upstream WinMerge/frhed.
 */

#include "frhed_prefix.h"
#include <stdlib.h>
#include <malloc.h>
#include <string.h>
#include <ctype.h>
#include <stdarg.h>

namespace std {
  const nothrow_t nothrow = {};
}

void* operator new(size_t size) { return malloc(size ? size : 1); }
void* operator new[](size_t size) { return malloc(size ? size : 1); }
void* operator new(size_t size, const std::nothrow_t&) noexcept { return malloc(size ? size : 1); }
void* operator new[](size_t size, const std::nothrow_t&) noexcept { return malloc(size ? size : 1); }
void operator delete(void* ptr) noexcept { free(ptr); }
void operator delete(void* ptr, size_t) noexcept { free(ptr); }
void operator delete[](void* ptr) noexcept { free(ptr); }
void operator delete[](void* ptr, size_t) noexcept { free(ptr); }
void operator delete(void* ptr, const std::nothrow_t&) noexcept { free(ptr); }
void operator delete[](void* ptr, const std::nothrow_t&) noexcept { free(ptr); }

extern "C" void __cxa_pure_virtual() {}

namespace NT4 {
  struct OPENFILENAME : public OPENFILENAME_NT4 {};
  extern "C" BOOL APIENTRY GetOpenFileName(OPENFILENAME *ofn) {
    return ::GetOpenFileNameW(reinterpret_cast<LPOPENFILENAMEW>(ofn));
  }
  extern "C" BOOL APIENTRY GetSaveFileName(OPENFILENAME *ofn) {
    return ::GetSaveFileNameW(reinterpret_cast<LPOPENFILENAMEW>(ofn));
  }
}

/* ---- UTF-16 (2-byte wchar_t) CRT helpers for -fshort-wchar ---- */
extern "C" {

size_t frhed_wcslen(const wchar_t *s) {
  if (!s) return 0;
  size_t n = 0;
  while (s[n]) n++;
  return n;
}

wchar_t *frhed_wcscpy(wchar_t *dst, const wchar_t *src) {
  wchar_t *d = dst;
  if (!src) { *d = 0; return dst; }
  while ((*d++ = *src++) != 0) {}
  return dst;
}

wchar_t *frhed_wcsncpy(wchar_t *dst, const wchar_t *src, size_t n) {
  size_t i = 0;
  if (src) {
    for (; i < n && src[i]; i++) dst[i] = src[i];
  }
  for (; i < n; i++) dst[i] = 0;
  return dst;
}

wchar_t *frhed_wcscat(wchar_t *dst, const wchar_t *src) {
  wchar_t *d = dst;
  while (*d) d++;
  if (src) {
    while ((*d++ = *src++) != 0) {}
  }
  return dst;
}

int frhed_wcscmp(const wchar_t *a, const wchar_t *b) {
  if (!a) return b ? -1 : 0;
  if (!b) return 1;
  while (*a && *a == *b) { a++; b++; }
  return (int)(uint16_t)*a - (int)(uint16_t)*b;
}

int frhed_wcsncmp(const wchar_t *a, const wchar_t *b, size_t n) {
  if (n == 0) return 0;
  if (!a) return b ? -1 : 0;
  if (!b) return 1;
  for (size_t i = 0; i < n; i++) {
    if (a[i] != b[i] || !a[i]) return (int)(uint16_t)a[i] - (int)(uint16_t)b[i];
  }
  return 0;
}

static inline wchar_t w_lower(wchar_t c) {
  return (c >= L'A' && c <= L'Z') ? (wchar_t)(c + 32) : c;
}

int frhed_wcsicmp(const wchar_t *a, const wchar_t *b) {
  if (!a) return b ? -1 : 0;
  if (!b) return 1;
  while (*a && *b) {
    wchar_t ca = w_lower(*a), cb = w_lower(*b);
    if (ca != cb) return (int)(uint16_t)ca - (int)(uint16_t)cb;
    a++; b++;
  }
  return (int)(uint16_t)w_lower(*a) - (int)(uint16_t)w_lower(*b);
}

int frhed_wcsnicmp(const wchar_t *a, const wchar_t *b, size_t n) {
  if (n == 0) return 0;
  if (!a) return b ? -1 : 0;
  if (!b) return 1;
  for (size_t i = 0; i < n; i++) {
    wchar_t ca = w_lower(a[i]), cb = w_lower(b[i]);
    if (ca != cb || !ca) return (int)(uint16_t)ca - (int)(uint16_t)cb;
  }
  return 0;
}

wchar_t *frhed_wcsrchr(const wchar_t *s, wchar_t c) {
  if (!s) return 0;
  const wchar_t *last = 0;
  for (; *s; s++) {
    if (*s == c) last = s;
  }
  return c == 0 ? (wchar_t *)s : (wchar_t *)last;
}

wchar_t *frhed_wcsstr(const wchar_t *hay, const wchar_t *needle) {
  if (!hay || !needle) return 0;
  if (!*needle) return (wchar_t *)hay;
  size_t nlen = frhed_wcslen(needle);
  for (; *hay; hay++) {
    if (*hay == *needle && frhed_wcsncmp(hay, needle, nlen) == 0) return (wchar_t *)hay;
  }
  return 0;
}

wchar_t *frhed_wcsdup(const wchar_t *s) {
  if (!s) return 0;
  size_t n = frhed_wcslen(s) + 1;
  wchar_t *p = (wchar_t *)malloc(n * sizeof(wchar_t));
  if (p) memcpy(p, s, n * sizeof(wchar_t));
  return p;
}

static uint64_t parse_wu64(const wchar_t *s, wchar_t **endptr, int base, bool is_signed, bool *neg_out) {
  const wchar_t *p = s;
  while (*p == L' ' || *p == L'\t' || *p == L'\r' || *p == L'\n') p++;
  bool neg = false;
  if (*p == L'-') { neg = true; p++; }
  else if (*p == L'+') { p++; }
  if (base == 0) {
    if (p[0] == L'0' && (p[1] == L'x' || p[1] == L'X')) { base = 16; p += 2; }
    else if (p[0] == L'0') { base = 8; }
    else { base = 10; }
  } else if (base == 16 && p[0] == L'0' && (p[1] == L'x' || p[1] == L'X')) {
    p += 2;
  }
  uint64_t val = 0;
  const wchar_t *start = p;
  while (*p) {
    int d = -1;
    if (*p >= L'0' && *p <= L'9') d = *p - L'0';
    else if (*p >= L'a' && *p <= L'z') d = *p - L'a' + 10;
    else if (*p >= L'A' && *p <= L'Z') d = *p - L'A' + 10;
    if (d < 0 || d >= base) break;
    val = val * (uint64_t)base + (uint64_t)d;
    p++;
  }
  if (endptr) *endptr = (wchar_t *)(p == start ? s : p);
  if (neg_out) *neg_out = neg && is_signed;
  return val;
}

int64_t frhed_wcstoi64(const wchar_t *s, wchar_t **endptr, int base) {
  bool neg = false;
  uint64_t v = parse_wu64(s, endptr, base, true, &neg);
  return neg ? -(int64_t)v : (int64_t)v;
}

uint64_t frhed_wcstoui64(const wchar_t *s, wchar_t **endptr, int base) {
  bool neg = false;
  uint64_t v = parse_wu64(s, endptr, base, true, &neg);
  return neg ? (uint64_t)(-(int64_t)v) : v;
}

long frhed_wcstol(const wchar_t *s, wchar_t **endptr, int base) {
  return (long)frhed_wcstoi64(s, endptr, base);
}

unsigned long frhed_wcstoul(const wchar_t *s, wchar_t **endptr, int base) {
  return (unsigned long)frhed_wcstoui64(s, endptr, base);
}

int frhed_wtoi(const wchar_t *s) {
  return (int)frhed_wcstoi64(s, 0, 10);
}

int frhed_memicmp(const void *a, const void *b, size_t n) {
  const unsigned char *pa = (const unsigned char *)a;
  const unsigned char *pb = (const unsigned char *)b;
  for (size_t i = 0; i < n; i++) {
    int ca = tolower(pa[i]), cb = tolower(pb[i]);
    if (ca != cb) return ca - cb;
  }
  return 0;
}

int frhed_vsnwprintf(wchar_t *buf, size_t maxCount, const wchar_t *fmt, va_list ap) {
  if (!buf || maxCount == 0 || !fmt) return 0;
  size_t pos = 0;
  auto emit = [&](wchar_t c) {
    if (pos + 1 < maxCount) buf[pos] = c;
    pos++;
  };
  while (*fmt) {
    if (*fmt != L'%') { emit(*fmt++); continue; }
    fmt++;
    if (*fmt == L'%') { emit(*fmt++); continue; }
    bool left = false, zero = false;
    while (*fmt == L'-' || *fmt == L'+' || *fmt == L' ' || *fmt == L'0' || *fmt == L'#') {
      if (*fmt == L'-') left = true;
      if (*fmt == L'0') zero = true;
      fmt++;
    }
    int width = 0;
    if (*fmt == L'*') { width = va_arg(ap, int); fmt++; }
    else while (*fmt >= L'0' && *fmt <= L'9') { width = width * 10 + (*fmt - L'0'); fmt++; }
    int prec = -1;
    if (*fmt == L'.') {
      fmt++;
      prec = 0;
      if (*fmt == L'*') { prec = va_arg(ap, int); fmt++; }
      else while (*fmt >= L'0' && *fmt <= L'9') { prec = prec * 10 + (*fmt - L'0'); fmt++; }
    }
    int is64 = 0;
    if (*fmt == L'I' && fmt[1] == L'6' && fmt[2] == L'4') { is64 = 1; fmt += 3; }
    else if (*fmt == L'l' && fmt[1] == L'l') { is64 = 1; fmt += 2; }
    else if (*fmt == L'l' || *fmt == L'h' || *fmt == L'z') { fmt++; }

    wchar_t spec = *fmt ? *fmt++ : 0;
    if (spec == L'd' || spec == L'i' || spec == L'u' || spec == L'x' || spec == L'X' || spec == L'p') {
      bool isSigned = (spec == L'd' || spec == L'i');
      uint64_t u = 0;
      bool neg = false;
      if (isSigned) {
        int64_t sv = is64 ? va_arg(ap, int64_t) : (int64_t)va_arg(ap, int);
        if (sv < 0) { neg = true; u = (uint64_t)(-sv); } else { u = (uint64_t)sv; }
      } else {
        u = is64 ? va_arg(ap, uint64_t) : (uint64_t)va_arg(ap, unsigned int);
      }
      unsigned base = (spec == L'x' || spec == L'X' || spec == L'p') ? 16 : 10;
      const char *digits = (spec == L'X') ? "0123456789ABCDEF" : "0123456789abcdef";
      char tmp[32];
      int n = 0;
      if (u == 0) tmp[n++] = '0';
      while (u > 0) { tmp[n++] = digits[u % base]; u /= base; }
      int totalLen = n + (neg ? 1 : 0);
      wchar_t pad = (zero && !left) ? L'0' : L' ';
      if (!left && !zero) for (int i = totalLen; i < width; i++) emit(L' ');
      if (neg) emit(L'-');
      if (!left && zero) for (int i = totalLen; i < width; i++) emit(pad);
      while (n > 0) emit((wchar_t)tmp[--n]);
      if (left) for (int i = totalLen; i < width; i++) emit(L' ');
    } else if (spec == L's' || spec == L'S') {
      if (spec == L'S') {
        const char *s = va_arg(ap, const char *);
        if (!s) s = "";
        int len = (int)strlen(s);
        if (prec >= 0 && prec < len) len = prec;
        if (!left) for (int i = len; i < width; i++) emit(L' ');
        for (int i = 0; i < len; i++) emit((wchar_t)(unsigned char)s[i]);
        if (left) for (int i = len; i < width; i++) emit(L' ');
      } else {
        const wchar_t *s = va_arg(ap, const wchar_t *);
        if (!s) s = L"";
        int len = (int)frhed_wcslen(s);
        if (prec >= 0 && prec < len) len = prec;
        if (!left) for (int i = len; i < width; i++) emit(L' ');
        for (int i = 0; i < len; i++) emit(s[i]);
        if (left) for (int i = len; i < width; i++) emit(L' ');
      }
    } else if (spec == L'c' || spec == L'C') {
      emit((wchar_t)va_arg(ap, int));
    } else if (spec == L'f' || spec == L'g' || spec == L'G' || spec == L'e' || spec == L'E') {
      double val = va_arg(ap, double);
      char fbuf[64];
      char fspec[16] = "%";
      int fi = 1;
      if (prec >= 0) {
        fi += snprintf(fspec + fi, sizeof(fspec) - fi, ".%d", prec);
      }
      fspec[fi++] = (char)spec;
      fspec[fi] = 0;
      snprintf(fbuf, sizeof(fbuf), fspec, val);
      for (const char *p = fbuf; *p; p++) emit((wchar_t)(unsigned char)*p);
    } else if (spec) {
      emit(spec);
    }
  }
  buf[pos < maxCount ? pos : maxCount - 1] = 0;
  return (int)pos;
}

int frhed_snwprintf(wchar_t *buf, size_t count, const wchar_t *fmt, ...) {
  va_list ap;
  va_start(ap, fmt);
  int r = frhed_vsnwprintf(buf, count, fmt, ap);
  va_end(ap);
  return r;
}

int frhed_swprintf_legacy(wchar_t *buf, const wchar_t *fmt, ...) {
  va_list ap;
  va_start(ap, fmt);
  int r = frhed_vsnwprintf(buf, 4096, fmt, ap);
  va_end(ap);
  return r;
}

int frhed_swscanf(const wchar_t *str, const wchar_t *fmt, ...) {
  if (!str || !fmt) return 0;
  va_list ap;
  va_start(ap, fmt);
  int matched = 0;
  const wchar_t *s = str;
  const wchar_t *f = fmt;
  while (*f && *s) {
    if (*f == L' ' || *f == L'\t') {
      while (*s == L' ' || *s == L'\t') s++;
      f++;
      continue;
    }
    if (*f != L'%') {
      if (*s != *f) break;
      s++; f++;
      continue;
    }
    f++;
    int is64 = 0;
    if (*f == L'I' && f[1] == L'6' && f[2] == L'4') { is64 = 1; f += 3; }
    else if (*f == L'l' && f[1] == L'l') { is64 = 1; f += 2; }
    else if (*f == L'l' || *f == L'h') { f++; }
    wchar_t spec = *f++;
    while (*s == L' ' || *s == L'\t') s++;
    if (spec == L'd' || spec == L'i' || spec == L'u' || spec == L'x' || spec == L'X') {
      wchar_t *end = 0;
      int base = (spec == L'x' || spec == L'X') ? 16 : (spec == L'i' ? 0 : 10);
      int64_t val = frhed_wcstoi64(s, &end, base);
      if (end == s) break;
      s = end;
      if (is64) *va_arg(ap, int64_t *) = val;
      else *va_arg(ap, int *) = (int)val;
      matched++;
    } else if (spec == L's') {
      wchar_t *out = va_arg(ap, wchar_t *);
      int n = 0;
      while (*s && *s != L' ' && *s != L'\t' && *s != L'\r' && *s != L'\n') {
        out[n++] = *s++;
      }
      out[n] = 0;
      if (n == 0) break;
      matched++;
    } else {
      break;
    }
  }
  va_end(ap);
  return matched;
}

/* ---- Win32 handle-backed POSIX CRT file I/O (_wopen/_read/_write/_close/_lseeki64) ---- */
static HANDLE g_fdHandles[64];
static bool g_fdUsed[64];

static int alloc_fd(HANDLE h) {
  for (int i = 3; i < 64; i++) {
    if (!g_fdUsed[i]) {
      g_fdUsed[i] = true;
      g_fdHandles[i] = h;
      return i;
    }
  }
  return -1;
}

int frhed_wopen(const wchar_t *path, int oflag, ...) {
  if (!path) return -1;
  DWORD access = GENERIC_READ;
  if (oflag & _O_WRONLY) access = GENERIC_WRITE;
  else if (oflag & _O_RDWR) access = GENERIC_READ | GENERIC_WRITE;
  DWORD disp = OPEN_EXISTING;
  if ((oflag & _O_CREAT) && (oflag & _O_TRUNC)) disp = CREATE_ALWAYS;
  else if (oflag & _O_CREAT) disp = OPEN_ALWAYS;
  else if (oflag & _O_TRUNC) disp = TRUNCATE_EXISTING;
  HANDLE h = CreateFileW(path, access, FILE_SHARE_READ | FILE_SHARE_WRITE, NULL, disp, FILE_ATTRIBUTE_NORMAL, NULL);
  if (h == INVALID_HANDLE_VALUE || !h) return -1;
  return alloc_fd(h);
}

int frhed_wsopen(const wchar_t *path, int oflag, int, ...) {
  return frhed_wopen(path, oflag);
}

int frhed_read(int fd, void *buf, unsigned int count) {
  if (fd < 3 || fd >= 64 || !g_fdUsed[fd]) return -1;
  DWORD nread = 0;
  if (!ReadFile(g_fdHandles[fd], buf, count, &nread, NULL)) return -1;
  return (int)nread;
}

int frhed_write(int fd, const void *buf, unsigned int count) {
  if (fd < 3 || fd >= 64 || !g_fdUsed[fd]) return -1;
  DWORD nwritten = 0;
  if (!WriteFile(g_fdHandles[fd], buf, count, &nwritten, NULL)) return -1;
  return (int)nwritten;
}

int frhed_close(int fd) {
  if (fd < 3 || fd >= 64 || !g_fdUsed[fd]) return -1;
  CloseHandle(g_fdHandles[fd]);
  g_fdUsed[fd] = false;
  g_fdHandles[fd] = NULL;
  return 0;
}

int64_t frhed_lseeki64(int fd, int64_t offset, int origin) {
  if (fd < 3 || fd >= 64 || !g_fdUsed[fd]) return -1;
  DWORD method = (origin == SEEK_CUR) ? FILE_CURRENT : (origin == SEEK_END ? FILE_END : FILE_BEGIN);
  DWORD pos = SetFilePointer(g_fdHandles[fd], (LONG)offset, NULL, method);
  return (int64_t)(int32_t)pos;
}

int64_t frhed_filelengthi64(int fd) {
  if (fd < 3 || fd >= 64 || !g_fdUsed[fd]) return -1;
  DWORD hi = 0;
  DWORD lo = GetFileSize(g_fdHandles[fd], &hi);
  return ((int64_t)hi << 32) | (int64_t)lo;
}

intptr_t frhed_get_osfhandle(int fd) {
  if (fd < 3 || fd >= 64 || !g_fdUsed[fd]) return -1;
  return (intptr_t)g_fdHandles[fd];
}

static struct { void *ptr; size_t size; } g_trackedAllocs[512];
static unsigned int g_trackedCursor = 0;

void *frhed_track_malloc(size_t n) {
  void *p = malloc(n);
  if (p) {
    unsigned int idx = g_trackedCursor++ & 511u;
    g_trackedAllocs[idx].ptr = p;
    g_trackedAllocs[idx].size = n;
  }
  return p;
}

size_t frhed_msize(void *p) {
  if (!p) return 0;
  for (int i = 511; i >= 0; i--) {
    if (g_trackedAllocs[i].ptr == p) return g_trackedAllocs[i].size;
  }
  return malloc_usable_size(p);
}

int frhed_waccess(const wchar_t *path, int) {
  if (!path) return -1;
  HANDLE h = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
  if (h == INVALID_HANDLE_VALUE || !h) return -1;
  CloseHandle(h);
  return 0;
}

int frhed_wchmod(const wchar_t *, int) { return 0; }

FILE *frhed_wfopen(const wchar_t *, const wchar_t *) { return NULL; }
int64_t frhed_ftelli64(FILE *f) { return f ? (int64_t)ftell(f) : -1; }
int frhed_fseeki64(FILE *f, int64_t off, int origin) { return f ? fseek(f, (long)off, origin) : -1; }
intptr_t _wfindfirst(const wchar_t *, struct _wfinddata_t *) { return -1; }
int _wfindnext(intptr_t, struct _wfinddata_t *) { return -1; }
int _findclose(intptr_t) { return 0; }
int _wremove(const wchar_t *path) {
  if (!path) return -1;
  char buf[260];
  int i = 0;
  while (path[i] && i < 259) { buf[i] = (char)path[i]; i++; }
  buf[i] = 0;
  return DeleteFileA(buf) ? 0 : -1;
}

wchar_t *frhed_wcsset(wchar_t *s, wchar_t c) {
  if (!s) return s;
  for (wchar_t *p = s; *p; p++) *p = c;
  return s;
}

wchar_t *frhed_wfullpath(wchar_t *absPath, const wchar_t *relPath, size_t maxLength) {
  if (!relPath) return NULL;
  if (!absPath) {
    absPath = (wchar_t *)malloc(260 * sizeof(wchar_t));
    maxLength = 260;
  }
  if (!absPath || maxLength == 0) return NULL;
  frhed_wcsncpy(absPath, relPath, maxLength - 1);
  absPath[maxLength - 1] = 0;
  return absPath;
}

int frhed_wchdir(const wchar_t *dir) {
  if (!dir) return -1;
  char buf[260];
  int i = 0;
  while (dir[i] && i < 259) { buf[i] = (char)dir[i]; i++; }
  buf[i] = 0;
  return SetCurrentDirectoryA(buf) ? 0 : -1;
}

int frhed_wcreat(const wchar_t *path, int pmode) {
  return frhed_wopen(path, _O_CREAT | _O_TRUNC | _O_RDWR, pmode);
}

int frhed_wrename(const wchar_t *, const wchar_t *) { return 0; }

void frhed_wsplitpath(const wchar_t *path, wchar_t *drive, wchar_t *dir, wchar_t *fname, wchar_t *ext) {
  if (drive) drive[0] = 0;
  if (dir) dir[0] = 0;
  if (fname) fname[0] = 0;
  if (ext) ext[0] = 0;
  if (!path) return;
  const wchar_t *p = path;
  if (p[0] && p[1] == L':') {
    if (drive) { drive[0] = p[0]; drive[1] = L':'; drive[2] = 0; }
    p += 2;
  }
  const wchar_t *lastSlash = 0;
  for (const wchar_t *q = p; *q; q++) {
    if (*q == L'\\' || *q == L'/') lastSlash = q;
  }
  const wchar_t *nameStart = p;
  if (lastSlash) {
    size_t dlen = (size_t)(lastSlash - p + 1);
    if (dir) { frhed_wcsncpy(dir, p, dlen < 255 ? dlen : 255); dir[dlen < 255 ? dlen : 255] = 0; }
    nameStart = lastSlash + 1;
  }
  const wchar_t *dot = frhed_wcsrchr(nameStart, L'.');
  if (dot && dot > nameStart) {
    size_t flen = (size_t)(dot - nameStart);
    if (fname) { frhed_wcsncpy(fname, nameStart, flen < 255 ? flen : 255); fname[flen < 255 ? flen : 255] = 0; }
    if (ext) { frhed_wcsncpy(ext, dot, 255); ext[255] = 0; }
  } else {
    if (fname) { frhed_wcsncpy(fname, nameStart, 255); fname[255] = 0; }
  }
}

} /* extern "C" */

/* ---- Entrypoint bridging WinMain -> DllMain + upstream wWinMain ---- */
BOOL WINAPI DllMain(HINSTANCE hInstance, DWORD dwReason, LPVOID lpReserved);
int WINAPI wWinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, LPWSTR lpCmdLine, int nCmdShow);

extern "C" __attribute__((export_name("WinMain")))
int WINAPI WinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, LPSTR lpCmdLine, int nCmdShow) {
  HINSTANCE hInst = hInstance ? hInstance : (HINSTANCE)1;
  DllMain(hInst, DLL_PROCESS_ATTACH, NULL);
  wchar_t wcmd[512];
  int i = 0;
  if (lpCmdLine) {
    while (lpCmdLine[i] && i < 511) { wcmd[i] = (wchar_t)(unsigned char)lpCmdLine[i]; i++; }
  }
  wcmd[i] = 0;
  return wWinMain(hInst, hPrevInstance, wcmd, nCmdShow);
}
