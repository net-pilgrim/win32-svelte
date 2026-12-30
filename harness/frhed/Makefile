# ==============================================================================
# Frhed (Free Hex Editor — WinMerge/frhed) WASM Build Harness
# ==============================================================================

include ../../mk/wasm.mk

CXX := $(WASM_CXX)
HARNESS_DIR := $(abspath .)
FRHED_DIR := $(HARNESS_DIR)/frhed/FRHED
SHIM_DIR := $(HARNESS_DIR)/shim
BUILD_DIR := $(HARNESS_DIR)/build
OBJ_DIR := $(BUILD_DIR)/obj

ifeq ($(filter clean,$(MAKECMDGOALS)),)
  ifeq ($(wildcard $(FRHED_DIR)/hexwnd.cpp),)
    $(error "Frhed submodule not initialized at $(FRHED_DIR). Run: git submodule update --init harness/frhed/frhed")
  endif
endif

COMMON_CXXFLAGS := -target $(TARGET) -mexec-model=reactor \
	-fms-extensions -fms-compatibility -fdelayed-template-parsing \
	-fshort-wchar -nostdlib++ -fno-exceptions -fno-rtti -Os \
	-include $(SHIM_DIR)/frhed_prefix.h \
	-I$(SHIM_DIR) -I$(INCLUDE_DIR) -I$(FRHED_DIR) -isystem $(ZIG_WIN32_INC) \
	-DWIN32 -D_WINDOWS -DNDEBUG -D_CRT_SECURE_NO_DEPRECATE -Wno-everything

HEKS_CXXFLAGS := $(COMMON_CXXFLAGS) -DUNICODE -D_UNICODE -DFRHED_DISTINCT_SIZE_T
MAIN_CXXFLAGS := $(COMMON_CXXFLAGS) -DhMainInstance=hExeInstance -DFRHED_DISTINCT_SIZE_T

LDFLAGS := $(WASM_LDFLAGS)

HEKS_SRCS := \
	AboutDlg.cpp AddBmkDlg.cpp AnsiConvert.cpp AppendDlg.cpp \
	BinaryModeDlg.cpp BinTrans.cpp BitManipDlg.cpp CharacterSetDlg.cpp \
	ChooseDiffDlg.cpp clipboard.cpp CopyDlg.cpp CopyHexdumpDlg.cpp \
	CutDlg.cpp DeleteDlg.cpp dllmain.cpp DllProxies.cpp \
	DragDropDlg.cpp EncoderLib.cpp EnterDecimalValueDlg.cpp FastPasteDlg.cpp \
	FillWithDlg.cpp FindCtxt.cpp FindDlg.cpp FindUtil.cpp \
	gktools.cpp GoToDlg.cpp gtools.cpp HexDump.cpp \
	hexwdlg.cpp hexwnd.cpp hgstream.cpp ido.cpp \
	ids.cpp idt.cpp InvokeHtmlHelp.cpp LangArray.cpp \
	LangTools.cpp LoadHexFile.cpp MoveCopyDlg.cpp offset.cpp \
	OpenPartiallyDlg.cpp OSTools.cpp PasteDlg.cpp PDriveNT.cpp \
	PhysicalDrive.cpp PMemoryBlock.cpp Registry.cpp RemoveBmkDlg.cpp \
	ReplaceDlg.cpp ReverseDlg.cpp SelectBlockDlg.cpp ShortcutsDlg.cpp \
	shtools.cpp StringTable.cpp Template.cpp ViewSettingsDlg.cpp \
	MAUtil/RefCounted.cpp MAUtil/String.cpp toolbar.cpp

HEKS_OBJS := $(patsubst %.cpp,$(OBJ_DIR)/%.o,$(HEKS_SRCS))
MAIN_OBJ := $(OBJ_DIR)/main.o
ENTRY_OBJ := $(OBJ_DIR)/frhed_entry.o

.PHONY: all copy-wasm-files clean

all: $(BUILD_DIR)/frhed.wasm

$(OBJ_DIR)/hexwnd.o: $(FRHED_DIR)/hexwnd.cpp
	@mkdir -p $(dir $@)
	@sed -e 's/load_hexfile(chexfile_stream(\([^)]*\)))/load_hexfile(frhed_lval(chexfile_stream(\1)))/g' \
	     -e 's/load_hexfile(fhexfile_stream(\([^)]*\)))/load_hexfile(frhed_lval(fhexfile_stream(\1)))/g' \
	     -e 's/malloc(len)/frhed_track_malloc(len)/g' \
	     $< > $(BUILD_DIR)/hexwnd_wasm.cpp
	$(CXX) $(HEKS_CXXFLAGS) -c $(BUILD_DIR)/hexwnd_wasm.cpp -o $@

$(OBJ_DIR)/%.o: $(FRHED_DIR)/%.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(HEKS_CXXFLAGS) -c $< -o $@

$(MAIN_OBJ): $(FRHED_DIR)/main.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(MAIN_CXXFLAGS) -c $< -o $@

$(ENTRY_OBJ): $(HARNESS_DIR)/frhed_entry.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(COMMON_CXXFLAGS) -DUNICODE -D_UNICODE -c $< -o $@

$(BUILD_DIR)/frhed.wasm: $(HEKS_OBJS) $(MAIN_OBJ) $(ENTRY_OBJ)
	@mkdir -p $(dir $@)
	$(CXX) -target $(TARGET) -mexec-model=reactor -nostdlib++ $(HEKS_OBJS) $(MAIN_OBJ) $(ENTRY_OBJ) $(LDFLAGS) -o $@
	@echo "✓ Built $@"

copy-wasm-files: all
	@mkdir -p $(ROOT_DIR)/public/wasm-demo
	@cp $(BUILD_DIR)/frhed.wasm $(ROOT_DIR)/public/wasm-demo/
	@echo "✓ Copied frhed.wasm to public/wasm-demo/"

clean:
	rm -rf $(BUILD_DIR)
	@echo "Cleaned frhed build artifacts."
