# ==============================================================================
# Wine Apps WASM Test Harness Makefile
# ==============================================================================

ZIG ?= $(shell which zig 2>/dev/null)
ifeq ($(ZIG),)
  $(error "zig compiler not found in PATH. Please install Zig 0.13.0+")
endif

CC := $(ZIG) cc
TARGET ?= wasm32-freestanding

ROOT_DIR := $(abspath ../..)
INCLUDE_DIR := $(ROOT_DIR)/include
HARNESS_DIR := $(abspath .)
SRC_DIR := $(HARNESS_DIR)/src
BUILD_DIR := $(HARNESS_DIR)/build

CFLAGS ?= -target $(TARGET) -nostdlib -I$(INCLUDE_DIR) -fms-extensions -Wno-missing-braces -Wno-nonportable-include-path -Wno-macro-redefined -Wno-implicit-int -Wno-unused-but-set-variable -Wno-incompatible-pointer-types -Wno-pointer-bool-conversion -Wno-parentheses -Wno-absolute-value -O2 -Wall
LDFLAGS ?= -Wl,--no-entry -Wl,--export=WinMain -Wl,--export-table

WINE_CLOCK_SRCS := src/clock/main.c src/clock/winclock.c
WINE_WINEMINE_SRCS := src/winemine/main.c src/winemine/dialog.c
WINE_NOTEPAD_SRCS := src/notepad/main.c src/notepad/dialog.c
WINE_CALC_SRCS := src/calc/winecalc.c src/calc/dialog.c src/calc/stats.c

$(BUILD_DIR)/clock.wasm: $(WINE_CLOCK_SRCS)
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -Isrc/clock $(WINE_CLOCK_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/winemine.wasm: $(WINE_WINEMINE_SRCS)
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -Isrc/winemine $(WINE_WINEMINE_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/notepad.wasm: $(WINE_NOTEPAD_SRCS)
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -fshort-wchar -Isrc/notepad $(WINE_NOTEPAD_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/calc.wasm: $(WINE_CALC_SRCS)
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -fshort-wchar -Isrc/calc $(WINE_CALC_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

all: $(BUILD_DIR)/clock.wasm $(BUILD_DIR)/winemine.wasm $(BUILD_DIR)/notepad.wasm $(BUILD_DIR)/calc.wasm

copy-wasm-files: all
	@mkdir -p $(ROOT_DIR)/public/wasm-demo
	@cp $(BUILD_DIR)/*.wasm $(ROOT_DIR)/public/wasm-demo/
	@echo "✓ Copied Wine WASM files to public/wasm-demo/"

clean:
	rm -rf $(BUILD_DIR)
	@echo "Cleaned wine build artifacts."
