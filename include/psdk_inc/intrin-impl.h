/*
 * psdk_inc/intrin-impl.h - WASM32 stub replacing MinGW-w64 x86 inline assembly intrinsics.
 */

#ifndef _INTRIN_IMPL_WASM_H
#define _INTRIN_IMPL_WASM_H

#define __buildmemorybarrier() {}

static __inline__ unsigned long __readfsdword(unsigned long offset) { (void)offset; return 0; }
static __inline__ unsigned short __readfsword(unsigned long offset) { (void)offset; return 0; }
static __inline__ unsigned char __readfsbyte(unsigned long offset) { (void)offset; return 0; }
static __inline__ void __writefsdword(unsigned long offset, unsigned long data) { (void)offset; (void)data; }
static __inline__ void YieldProcessor(void) {}

#endif /* _INTRIN_IMPL_WASM_H */
