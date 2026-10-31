/*
 * process.h - Minimal Win32 thread startup shim for WASM32 (avoids MinGW exit() throw() clash with wasi-libc).
 */

#ifndef _WASM_PROCESS_H
#define _WASM_PROCESS_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

uintptr_t _beginthread(void (*start_address)(void *), unsigned stack_size, void *arglist);
void _endthread(void);
uintptr_t _beginthreadex(void *security, unsigned stack_size, unsigned (*start_address)(void *), void *arglist, unsigned initflag, unsigned *thrdaddr);
void _endthreadex(unsigned retval);

#ifdef __cplusplus
}
#endif

#endif /* _WASM_PROCESS_H */
