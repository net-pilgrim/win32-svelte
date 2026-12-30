#pragma once
#include <stdint.h>
#include <fcntl.h>
#include <sys/stat.h>

#ifndef _A_SUBDIR
#define _A_SUBDIR 0x10
#endif

struct _wfinddata_t {
  unsigned attrib;
  int64_t time_create;
  int64_t time_access;
  int64_t time_write;
  unsigned long size;
  wchar_t name[260];
};

#ifdef __cplusplus
extern "C" {
#endif
intptr_t _wfindfirst(const wchar_t *filespec, struct _wfinddata_t *fileinfo);
int _wfindnext(intptr_t handle, struct _wfinddata_t *fileinfo);
int _findclose(intptr_t handle);
int _wremove(const wchar_t *path);
#ifdef __cplusplus
}
#endif

