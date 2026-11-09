# ==============================================================================
# Harness Top-Level Dispatcher Makefile
# ==============================================================================

.PHONY: all petzold prosise wine copy-wasm-files clean help

all: petzold wine prosise

petzold:
	$(MAKE) -C petzold

wine:
	$(MAKE) -C wine

prosise:
	$(MAKE) -C prosise

copy-wasm-files:
	@if [ -d petzold/programming-windows-5th-edition/src ]; then $(MAKE) -C petzold copy-wasm-files; fi
	$(MAKE) -C wine copy-wasm-files
	npx tsx ../scripts/generate_wasm_manifest.ts

clean:
	$(MAKE) -C petzold clean
	$(MAKE) -C wine clean
	$(MAKE) -C prosise clean
	@echo "Cleaned all test harness build artifacts."

help:
	@echo "Win32-Svelte Test Harness Dispatcher"
	@echo "==================================="
	@echo "Usage:"
	@echo "  make all             - Build Petzold, Wine, and Prosise apps"
	@echo "  make petzold         - Build Petzold chapters"
	@echo "  make wine            - Build Wine apps"
	@echo "  make prosise         - Build Prosise MFC apps"
	@echo "  make copy-wasm-files - Copy all WASM and assets to public/wasm-demo/"
	@echo "  make clean           - Clean all builds"
