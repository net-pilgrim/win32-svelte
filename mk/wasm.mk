# ==============================================================================
# Shared Win32-on-WASM32 toolchain definitions (Zig MinGW-w64 + wasi-libc)
# Pure variable definitions — safe to include at the top of any Makefile.
# ==============================================================================

ZIG ?= $(shell which zig 2>/dev/null)
ifeq ($(ZIG),)
  $(error "zig compiler not found in PATH. Please install Zig 0.13.0+")
endif

MK_DIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
ROOT_DIR ?= $(abspath $(MK_DIR)/..)
INCLUDE_DIR ?= $(ROOT_DIR)/include
ZIG_LIB_DIR := $(shell $(ZIG) env | sed -n 's/.*"lib_dir": "\([^"]*\)".*/\1/p')
ZIG_WIN32_INC := $(ZIG_LIB_DIR)/libc/include/any-windows-any

WASM_CC := $(ZIG) cc
WASM_CXX := $(ZIG) c++
TARGET ?= wasm32-wasi

WASM_COMMON_FLAGS := -target $(TARGET) -mexec-model=reactor -fms-extensions \
	-include $(INCLUDE_DIR)/win32_wasm_shim.h -I$(INCLUDE_DIR) -isystem $(ZIG_WIN32_INC) -Os
WASM_CFLAGS := $(WASM_COMMON_FLAGS)
WASM_CXXFLAGS := $(WASM_COMMON_FLAGS) -nostdlib++ -fno-exceptions -fno-rtti
WASM_LDFLAGS := -Wl,--strip-debug -Wl,--export=WinMain -Wl,--export-table -Wl,--import-symbols
