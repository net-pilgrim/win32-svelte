include ../../mk/wasm.mk

CXX := $(WASM_CXX)
CXXFLAGS ?= $(WASM_CXXFLAGS) -Wall
LDFLAGS ?= $(WASM_LDFLAGS)

OUTPUT = northwind_erp.wasm
SOURCES = main.cpp

.PHONY: all build clean copy-to-public

all: build

build: $(OUTPUT)

$(OUTPUT): $(SOURCES) resource.h $(INCLUDE_DIR)/afxwin.h $(INCLUDE_DIR)/win32_wasm_shim.h
	$(CXX) $(CXXFLAGS) $(SOURCES) $(LDFLAGS) -o $@
	@echo "Built $(OUTPUT) successfully!"
	@ls -lh $(OUTPUT)

copy-to-public: $(OUTPUT)
	@mkdir -p ../../public/wasm
	cp $(OUTPUT) ../../public/wasm/
	cp $(SOURCES) ../../public/wasm/northwind_erp.cpp
	@echo "Copied $(OUTPUT) and $(SOURCES) to public/wasm/"

clean:
	rm -f $(OUTPUT)
