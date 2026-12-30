#include <windows.h>
#include <shlobj.h>
#include <string.h>
#include <stdlib.h>

int APIENTRY wWinMain(HINSTANCE hinstance, HINSTANCE previnstance, LPWSTR cmdline, int cmdshow);

/* Minimal static IMalloc COM object backed by libc heap */
static HRESULT STDMETHODCALLTYPE stub_malloc_qi(IMalloc *This, REFIID riid, void **ppv) {
    (void)This; (void)riid; if (ppv) *ppv = NULL; return E_NOINTERFACE;
}
static ULONG STDMETHODCALLTYPE stub_malloc_addref(IMalloc *This) { (void)This; return 1; }
static ULONG STDMETHODCALLTYPE stub_malloc_release(IMalloc *This) { (void)This; return 0; }
static void *STDMETHODCALLTYPE stub_malloc_alloc(IMalloc *This, SIZE_T cb) { (void)This; return malloc(cb ? cb : 1); }
static void *STDMETHODCALLTYPE stub_malloc_realloc(IMalloc *This, void *pv, SIZE_T cb) { (void)This; return realloc(pv, cb ? cb : 1); }
static void STDMETHODCALLTYPE stub_malloc_free(IMalloc *This, void *pv) { (void)This; free(pv); }
static SIZE_T STDMETHODCALLTYPE stub_malloc_getsize(IMalloc *This, void *pv) { (void)This; (void)pv; return (SIZE_T)-1; }
static int STDMETHODCALLTYPE stub_malloc_didalloc(IMalloc *This, void *pv) { (void)This; (void)pv; return -1; }
static void STDMETHODCALLTYPE stub_malloc_minimize(IMalloc *This) { (void)This; }

static IMallocVtbl g_malloc_vtbl = {
    stub_malloc_qi, stub_malloc_addref, stub_malloc_release,
    stub_malloc_alloc, stub_malloc_realloc, stub_malloc_free,
    stub_malloc_getsize, stub_malloc_didalloc, stub_malloc_minimize
};
static IMalloc g_malloc_obj = { &g_malloc_vtbl };

/* Minimal static IShellFolder COM object returning E_NOTIMPL so winefile uses Win32 FS mode */
static HRESULT STDMETHODCALLTYPE stub_sf_qi(IShellFolder *This, REFIID riid, void **ppv) {
    (void)This; (void)riid; if (ppv) *ppv = NULL; return E_NOINTERFACE;
}
static ULONG STDMETHODCALLTYPE stub_sf_addref(IShellFolder *This) { (void)This; return 1; }
static ULONG STDMETHODCALLTYPE stub_sf_release(IShellFolder *This) { (void)This; return 0; }
static HRESULT STDMETHODCALLTYPE stub_sf_parse(IShellFolder *This, HWND hwnd, IBindCtx *pbc,
        LPOLESTR pszDisplayName, ULONG *pchEaten, LPITEMIDLIST *ppidl, ULONG *pdwAttributes) {
    (void)This; (void)hwnd; (void)pbc; (void)pszDisplayName; (void)pchEaten; (void)pdwAttributes;
    if (ppidl) *ppidl = NULL;
    return E_NOTIMPL;
}
static HRESULT STDMETHODCALLTYPE stub_sf_enum(IShellFolder *This, HWND hwnd, SHCONTF flags, IEnumIDList **ppenum) {
    (void)This; (void)hwnd; (void)flags; if (ppenum) *ppenum = NULL; return E_NOTIMPL;
}
static HRESULT STDMETHODCALLTYPE stub_sf_bind(IShellFolder *This, LPCITEMIDLIST pidl, IBindCtx *pbc, REFIID riid, void **ppv) {
    (void)This; (void)pidl; (void)pbc; (void)riid; if (ppv) *ppv = NULL; return E_NOTIMPL;
}
static HRESULT STDMETHODCALLTYPE stub_sf_bind_storage(IShellFolder *This, LPCITEMIDLIST pidl, IBindCtx *pbc, REFIID riid, void **ppv) {
    (void)This; (void)pidl; (void)pbc; (void)riid; if (ppv) *ppv = NULL; return E_NOTIMPL;
}
static HRESULT STDMETHODCALLTYPE stub_sf_compare(IShellFolder *This, LPARAM lParam, LPCITEMIDLIST p1, LPCITEMIDLIST p2) {
    (void)This; (void)lParam; (void)p1; (void)p2; return E_NOTIMPL;
}
static HRESULT STDMETHODCALLTYPE stub_sf_create_view(IShellFolder *This, HWND hwnd, REFIID riid, void **ppv) {
    (void)This; (void)hwnd; (void)riid; if (ppv) *ppv = NULL; return E_NOTIMPL;
}
static HRESULT STDMETHODCALLTYPE stub_sf_get_attrs(IShellFolder *This, UINT cidl, LPCITEMIDLIST *apidl, SFGAOF *rgfInOut) {
    (void)This; (void)cidl; (void)apidl; if (rgfInOut) *rgfInOut = 0; return E_NOTIMPL;
}
static HRESULT STDMETHODCALLTYPE stub_sf_get_ui(IShellFolder *This, HWND hwnd, UINT cidl, LPCITEMIDLIST *apidl, REFIID riid, UINT *res, void **ppv) {
    (void)This; (void)hwnd; (void)cidl; (void)apidl; (void)riid; (void)res; if (ppv) *ppv = NULL; return E_NOTIMPL;
}
static HRESULT STDMETHODCALLTYPE stub_sf_get_name(IShellFolder *This, LPCITEMIDLIST pidl, SHGDNF flags, STRRET *pName) {
    (void)This; (void)pidl; (void)flags; (void)pName; return E_NOTIMPL;
}
static HRESULT STDMETHODCALLTYPE stub_sf_set_name(IShellFolder *This, HWND hwnd, LPCITEMIDLIST pidl, LPCOLESTR name, SHGDNF flags, LPITEMIDLIST *ppidlOut) {
    (void)This; (void)hwnd; (void)pidl; (void)name; (void)flags; if (ppidlOut) *ppidlOut = NULL; return E_NOTIMPL;
}

static IShellFolderVtbl g_sf_vtbl = {
    stub_sf_qi, stub_sf_addref, stub_sf_release,
    stub_sf_parse, stub_sf_enum, stub_sf_bind, stub_sf_bind_storage,
    stub_sf_compare, stub_sf_create_view, stub_sf_get_attrs,
    stub_sf_get_ui, stub_sf_get_name, stub_sf_set_name
};
static IShellFolder g_sf_obj = { &g_sf_vtbl };

HRESULT WINAPI winefile_CoGetMalloc(DWORD dwMemContext, LPMALLOC *ppMalloc) {
    (void)dwMemContext;
    if (ppMalloc) *ppMalloc = &g_malloc_obj;
    return S_OK;
}

HRESULT WINAPI winefile_SHGetDesktopFolder(IShellFolder **ppshf) {
    if (ppshf) *ppshf = &g_sf_obj;
    return S_OK;
}

void _wsplitpath(const unsigned short *path, unsigned short *drive,
                 unsigned short *dir, unsigned short *fname, unsigned short *ext) {
    if (drive) drive[0] = 0;
    if (dir) dir[0] = 0;
    if (fname) fname[0] = 0;
    if (ext) ext[0] = 0;
    if (!path) return;

    const unsigned short *p = path;
    if (p[0] && p[1] == ':') {
        if (drive) { drive[0] = p[0]; drive[1] = ':'; drive[2] = 0; }
        p += 2;
    }

    const unsigned short *last_slash = NULL;
    const unsigned short *last_dot = NULL;
    const unsigned short *s = p;
    while (*s) {
        if (*s == '\\' || *s == '/') {
            last_slash = s;
            last_dot = NULL;
        } else if (*s == '.') {
            last_dot = s;
        }
        s++;
    }

    const unsigned short *name_start = p;
    if (last_slash) {
        size_t n = (size_t)(last_slash - p + 1);
        if (dir) {
            if (n >= 256) n = 255;
            memcpy(dir, p, n * sizeof(unsigned short));
            dir[n] = 0;
        }
        name_start = last_slash + 1;
    }

    const unsigned short *name_end = last_dot ? last_dot : s;
    if (fname) {
        size_t n = (size_t)(name_end - name_start);
        if (n >= 256) n = 255;
        memcpy(fname, name_start, n * sizeof(unsigned short));
        fname[n] = 0;
    }
    if (ext && last_dot) {
        size_t n = (size_t)(s - last_dot);
        if (n >= 256) n = 255;
        memcpy(ext, last_dot, n * sizeof(unsigned short));
        ext[n] = 0;
    }
}

int WINAPI WinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, LPSTR lpCmdLine, int nCmdShow) {
    WCHAR wcmd[512];
    int i = 0;
    if (lpCmdLine) {
        while (lpCmdLine[i] && i < 511) {
            wcmd[i] = (WCHAR)(unsigned char)lpCmdLine[i];
            i++;
        }
    }
    wcmd[i] = 0;
    return wWinMain(hInstance, hPrevInstance, wcmd, nCmdShow);
}
