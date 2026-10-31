include ../../mk/wasm.mk

CC := $(WASM_CC)
CFLAGS ?= $(WASM_CFLAGS) -Wall
LDFLAGS ?= $(WASM_LDFLAGS)

OUTPUT = simple_app.wasm
SOURCES = main.c

.PHONY: all build clean copy-to-public

all: build

build: $(OUTPUT)

$(OUTPUT): $(SOURCES) $(INCLUDE_DIR)/win32_wasm_shim.h
	$(CC) $(CFLAGS) $(SOURCES) $(LDFLAGS) -o $@
	@echo "Built $(OUTPUT) successfully!"
	@ls -lh $(OUTPUT)

copy-to-public: $(OUTPUT)
	@mkdir -p ../../public/wasm
	cp $(OUTPUT) ../../public/wasm/
	cp $(SOURCES) ../../public/wasm/
	@echo "Copied $(OUTPUT) and $(SOURCES) to public/wasm/"

clean:
	rm -f $(OUTPUT)
