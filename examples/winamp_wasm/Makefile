# ==============================================================================
# WinAmp 98 (Win32/MFC + waveOut AudioWorklet + 10-Band EQ + Playlist) WASM
# ==============================================================================

include ../../mk/wasm.mk

CXX := $(WASM_CXX)
CXXFLAGS ?= $(WASM_CXXFLAGS) -Wall
LDFLAGS ?= $(WASM_LDFLAGS)

OUTPUT = winamp.wasm
SOURCES = main.cpp

.PHONY: all build clean copy-to-public

all: build

build: $(OUTPUT)

$(OUTPUT): $(SOURCES) $(INCLUDE_DIR)/afxwin.h $(INCLUDE_DIR)/win32_wasm_shim.h
	$(CXX) $(CXXFLAGS) $(SOURCES) $(LDFLAGS) -o $@
	@echo "Built $(OUTPUT) successfully!"
	@ls -lh $(OUTPUT)

copy-to-public: $(OUTPUT)
	@mkdir -p ../../public/wasm
	cp $(OUTPUT) ../../public/wasm/
	cp $(SOURCES) ../../public/wasm/winamp.cpp
	@echo "Copied $(OUTPUT) and winamp.cpp to public/wasm/"

clean:
	rm -f $(OUTPUT)
