# ==============================================================================
# Wine Apps WASM Test Harness Makefile
# ==============================================================================

include ../../mk/wasm.mk

CC := $(WASM_CC)
HARNESS_DIR := $(abspath .)
SRC_DIR := $(HARNESS_DIR)/src
BUILD_DIR := $(HARNESS_DIR)/build

CFLAGS ?= $(WASM_CFLAGS) -Wno-missing-braces -Wno-nonportable-include-path -Wno-macro-redefined -Wno-implicit-int -Wno-unused-but-set-variable -Wno-incompatible-pointer-types -Wno-pointer-bool-conversion -Wno-parentheses -Wno-absolute-value -Wall
LDFLAGS ?= $(WASM_LDFLAGS)

WINE_CLOCK_SRCS := src/clock/main.c src/clock/winclock.c
WINE_WINEMINE_SRCS := src/winemine/main.c src/winemine/dialog.c
WINE_NOTEPAD_SRCS := src/notepad/main.c src/notepad/dialog.c
WINE_CALC_SRCS := src/calc/winecalc.c src/calc/dialog.c src/calc/stats.c
WINE_WINEFILE_SRCS := src/winefile/winefile.c src/winefile/winefile_entry.c

$(BUILD_DIR)/clock.wasm: $(WINE_CLOCK_SRCS)
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -fno-lto -fshort-wchar -Isrc/clock $(WINE_CLOCK_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/winemine.wasm: $(WINE_WINEMINE_SRCS)
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -fno-lto -fshort-wchar -Isrc/winemine $(WINE_WINEMINE_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/notepad.wasm: $(WINE_NOTEPAD_SRCS)
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -fno-lto -fshort-wchar -Isrc/notepad $(WINE_NOTEPAD_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/calc.wasm: $(WINE_CALC_SRCS)
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -fno-lto -fshort-wchar -Isrc/calc $(WINE_CALC_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/winefile.wasm: $(WINE_WINEFILE_SRCS) src/winefile/winefile_shim.h
	@mkdir -p $(dir $@)
	$(CC) $(CFLAGS) -fno-lto -fshort-wchar -include $(SRC_DIR)/winefile/winefile_shim.h -Isrc/winefile $(WINE_WINEFILE_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

all: $(BUILD_DIR)/clock.wasm $(BUILD_DIR)/winemine.wasm $(BUILD_DIR)/notepad.wasm $(BUILD_DIR)/calc.wasm $(BUILD_DIR)/winefile.wasm

copy-wasm-files: all
	@mkdir -p $(ROOT_DIR)/public/wasm-demo
	@cp $(BUILD_DIR)/*.wasm $(ROOT_DIR)/public/wasm-demo/
	@echo "✓ Copied Wine WASM files to public/wasm-demo/"

clean:
	rm -rf $(BUILD_DIR)
	@echo "Cleaned wine build artifacts."
