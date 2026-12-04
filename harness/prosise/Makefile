# ==============================================================================
# Prosise MFC "Programming Windows 95 with MFC" WASM Test Harness Makefile
# ==============================================================================

ZIG ?= $(shell which zig 2>/dev/null)
ifeq ($(ZIG),)
  $(error "zig compiler not found in PATH. Please install Zig 0.13.0+")
endif

CC := $(ZIG) c++
TARGET ?= wasm32-freestanding

ROOT_DIR := $(abspath ../..)
INCLUDE_DIR := $(ROOT_DIR)/include
PROSISE_DIR := src
ENTRY := mfc_entry.cpp
OUT_DIR := $(ROOT_DIR)/public/wasm

CFLAGS ?= -target $(TARGET) -nostdlib -fno-exceptions -fno-rtti -Wno-macro-redefined -I$(INCLUDE_DIR) -fms-extensions -O2 -Wall
LDFLAGS ?= -Wl,--no-entry -Wl,--export=WinMain -Wl,--export-table

all:
	mkdir -p $(OUT_DIR)
	$(CC) $(CFLAGS) -I$(PROSISE_DIR)/Ch1/Hello $(PROSISE_DIR)/Ch1/Hello/Hello.cpp $(ENTRY) $(LDFLAGS) -o $(OUT_DIR)/ProsiseHello.wasm
	$(CC) $(CFLAGS) -I$(PROSISE_DIR)/Ch3/TicTac $(PROSISE_DIR)/Ch3/TicTac/TicTac.cpp $(ENTRY) $(LDFLAGS) -o $(OUT_DIR)/ProsiseTicTac.wasm
	$(CC) $(CFLAGS) -I$(PROSISE_DIR)/Ch3/MouseCap $(PROSISE_DIR)/Ch3/MouseCap/MouseCap.cpp $(ENTRY) $(LDFLAGS) -o $(OUT_DIR)/ProsiseMouseCap.wasm
	$(CC) $(CFLAGS) -I$(PROSISE_DIR)/Ch2/Ruler $(PROSISE_DIR)/Ch2/Ruler/Ruler.cpp $(ENTRY) $(LDFLAGS) -o $(OUT_DIR)/ProsiseRuler.wasm
	$(CC) $(CFLAGS) -I$(PROSISE_DIR)/Ch2/Accel $(PROSISE_DIR)/Ch2/Accel/Accel.cpp $(ENTRY) $(LDFLAGS) -o $(OUT_DIR)/ProsiseAccel.wasm
	@echo "All Prosise MFC apps built successfully!"

clean:
	rm -rf $(OUT_DIR)/Prosise*.wasm
	@echo "Cleaned Prosise build artifacts."
