#pragma once
#include <windows.h>
static inline int _wmkdir(const wchar_t *) { return 0; }
static inline int _mkdir(const char *) { return 0; }
