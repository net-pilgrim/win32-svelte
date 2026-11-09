# ==============================================================================
# Prosise MFC "Programming Windows with MFC (2nd Edition)" WASM Test Harness Makefile
# ==============================================================================

include ../../mk/wasm.mk

CC := $(WASM_CXX)
PROSISE_DIR := MFC
ENTRY := mfc_entry.cpp
OUT_DIR := $(ROOT_DIR)/public/wasm

ifeq ($(filter clean,$(MAKECMDGOALS)),)
  ifeq ($(wildcard $(PROSISE_DIR)/Chap01),)
    $(error "Prosise submodule not initialized at $(PROSISE_DIR). Run: git submodule update --init")
  endif
endif

CFLAGS ?= $(WASM_CXXFLAGS) -Wno-macro-redefined -Wall
LDFLAGS ?= $(WASM_LDFLAGS)

.PHONY: all clean

all:
	mkdir -p $(OUT_DIR)
	$(CC) $(CFLAGS) -I$(PROSISE_DIR)/Chap01/Hello/Hello $(PROSISE_DIR)/Chap01/Hello/Hello/Hello.cpp $(ENTRY) $(LDFLAGS) -o $(OUT_DIR)/ProsiseHello.wasm
	$(CC) $(CFLAGS) -I$(PROSISE_DIR)/Chap03/TicTac/TicTac $(PROSISE_DIR)/Chap03/TicTac/TicTac/TicTac.cpp $(ENTRY) $(LDFLAGS) -o $(OUT_DIR)/ProsiseTicTac.wasm
	$(CC) $(CFLAGS) -I$(PROSISE_DIR)/Chap03/MouseCap/MouseCap $(PROSISE_DIR)/Chap03/MouseCap/MouseCap/MouseCap.cpp $(ENTRY) $(LDFLAGS) -o $(OUT_DIR)/ProsiseMouseCap.wasm
	$(CC) $(CFLAGS) -I$(PROSISE_DIR)/Chap02/Ruler/Ruler $(PROSISE_DIR)/Chap02/Ruler/Ruler/Ruler.cpp $(ENTRY) $(LDFLAGS) -o $(OUT_DIR)/ProsiseRuler.wasm
	$(CC) $(CFLAGS) -I$(PROSISE_DIR)/Chap02/Accel/Accel $(PROSISE_DIR)/Chap02/Accel/Accel/Accel.cpp $(ENTRY) $(LDFLAGS) -o $(OUT_DIR)/ProsiseAccel.wasm
	@echo "All Prosise MFC apps built successfully!"

clean:
	rm -rf $(OUT_DIR)/Prosise*.wasm
	@echo "Cleaned Prosise build artifacts."
