# ==============================================================================
# Makefile: Win32 Controls Sampler WebAssembly Application
# ==============================================================================

# Compiler detection: prefer zig cc, fallback to clang
ZIG := $(shell which zig 2>/dev/null)
CLANG := $(shell which clang 2>/dev/null)

ifeq ($(origin CC),default)
  ifneq ($(ZIG),)
    CC := zig cc
    TARGET ?= wasm32-freestanding
  else ifneq ($(CLANG),)
    CC := clang
    TARGET ?= wasm32-unknown-unknown
  else
    CC := zig cc
    TARGET ?= wasm32-freestanding
  endif
else
  TARGET ?= wasm32-freestanding
endif

INCLUDE_DIR ?= ../../include
CFLAGS ?= -target $(TARGET) -nostdlib -I$(INCLUDE_DIR) -O2 -Wall
LDFLAGS ?= -Wl,--no-entry -Wl,--export=WinMain -Wl,--export-table

OUTPUT = controls_sampler.wasm
SOURCES = main.c

.PHONY: all build clean copy-to-public help

all: build

build: $(OUTPUT)

$(OUTPUT): $(SOURCES)
	$(CC) $(CFLAGS) $(SOURCES) $(LDFLAGS) -o $@
	@echo "Built $(OUTPUT) successfully!"
	@ls -lh $(OUTPUT)

copy-to-public: $(OUTPUT)
	@mkdir -p ../../public/wasm
	cp $(OUTPUT) ../../public/wasm/
	cp $(SOURCES) ../../public/wasm/controls_sampler.c
	@echo "Copied $(OUTPUT) and $(SOURCES) to public/wasm/ (as controls_sampler.c)"

clean:
	rm -f $(OUTPUT)
	@echo "Cleaned build artifacts."

help:
	@echo "Available targets:"
	@echo "  make build          - Compile controls_sampler.wasm"
	@echo "  make copy-to-public - Build and copy to ../../public/wasm/"
	@echo "  make clean          - Remove build artifacts"
