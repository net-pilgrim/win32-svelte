include ../../mk/wasm.mk

.PHONY: all clean

all: sample_app.wasm

sample_app.wasm: sample_app.c $(INCLUDE_DIR)/win32_wasm_shim.h
	$(WASM_CC) $(WASM_CFLAGS) sample_app.c $(WASM_LDFLAGS) -o $@
	@ls -lh $@

clean:
	rm -f sample_app.wasm
