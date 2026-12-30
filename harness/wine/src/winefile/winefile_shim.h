#ifndef WINEFILE_SHIM_H
#define WINEFILE_SHIM_H

#ifndef _MAX_PATH
#define _MAX_PATH  260
#define _MAX_DRIVE 3
#define _MAX_DIR   256
#define _MAX_FNAME 256
#define _MAX_EXT   256
#endif

#include <wchar.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

void _wsplitpath(const unsigned short *path, unsigned short *drive,
                 unsigned short *dir, unsigned short *fname, unsigned short *ext);

#ifdef __cplusplus
}
#endif

#ifndef IExtractIconW_GetIconLocation
#define IExtractIconW_GetIconLocation(p, f, buf, cch, pi, pf) \
    ((p)->lpVtbl->GetIconLocation((p), (f), (buf), (cch), (pi), (pf)))
#endif
#ifndef IExtractIconW_Extract
#define IExtractIconW_Extract(p, f, idx, phl, phs, sz) \
    ((p)->lpVtbl->Extract((p), (f), (idx), (phl), (phs), (sz)))
#endif

/* Local COM vtable stubs so IShellFolder/IMalloc calls never dereference null;
 * ParseDisplayName returns E_NOTIMPL so winefile uses pure Win32 VFS traversal. */
#define SHGetDesktopFolder winefile_SHGetDesktopFolder
#define CoGetMalloc winefile_CoGetMalloc

#endif
