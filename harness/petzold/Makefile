# ==============================================================================
# Petzold "Programming Windows (5th Edition)" WASM Test Harness Makefile
# ==============================================================================

include ../../mk/wasm.mk

CXX := $(WASM_CXX)
HARNESS_DIR := $(abspath .)
SRC_REL := programming-windows-5th-edition/src
SRC_DIR := $(HARNESS_DIR)/$(SRC_REL)
BUILD_DIR := $(HARNESS_DIR)/build

VFS_OVERLAY := $(BUILD_DIR)/vfs.json

ifeq ($(filter clean help,$(MAKECMDGOALS)),)
  ifeq ($(wildcard $(SRC_DIR)/Chap01),)
    $(error "Petzold submodule not initialized at $(SRC_DIR). Run: git submodule update --init")
  endif
  _VFS_GEN := $(shell mkdir -p $(BUILD_DIR) && node -e 'const fs=require("fs"),p=require("path");const root=p.resolve("$(SRC_DIR)");function walk(d){return fs.readdirSync(d,{withFileTypes:true}).map(e=>{const fp=p.join(d,e.name);return e.isDirectory()?{name:e.name,type:"directory",contents:walk(fp)}:{name:e.name,type:"file","external-contents":fp};});}fs.writeFileSync("$(VFS_OVERLAY)",JSON.stringify({version:0,"case-sensitive":false,roots:[{name:root,type:"directory",contents:walk(root)}]}));')
endif

CXXFLAGS ?= $(WASM_CXXFLAGS) -ivfsoverlay $(VFS_OVERLAY) -Wno-missing-braces -Wno-nonportable-include-path -Wno-macro-redefined -Wno-unused-but-set-variable -Wno-parentheses -Wno-absolute-value -Wno-writable-strings -Wno-c++11-narrowing -Wall
LDFLAGS ?= $(WASM_LDFLAGS)

# --- Chapter 01 ---
CHAP01_SRC := $(SRC_REL)/Chap01/HelloMsg/HelloMsg.cpp
CHAP01_BIN := $(BUILD_DIR)/Chap01/HelloMsg/HelloMsg.wasm

# --- Chapter 02 ---
CHAP02_SRC := $(SRC_REL)/Chap02/ScrnSize/ScrnSize.cpp
CHAP02_BIN := $(BUILD_DIR)/Chap02/ScrnSize/ScrnSize.wasm

# --- Chapter 03 ---
CHAP03_SRC := $(SRC_REL)/Chap03/HelloWin/HelloWin.cpp
CHAP03_BIN := $(BUILD_DIR)/Chap03/HelloWin/HelloWin.wasm

# --- Chapter 04 ---
CHAP04_BINS := $(BUILD_DIR)/Chap04/SysMets1/SysMets1.wasm $(BUILD_DIR)/Chap04/SysMets2/SysMets2.wasm $(BUILD_DIR)/Chap04/SysMets3/SysMets3.wasm

# --- Chapter 05 ---
CHAP05_BINS := \
	$(BUILD_DIR)/Chap05/AltWind/AltWind.wasm \
	$(BUILD_DIR)/Chap05/Bezier/Bezier.wasm \
	$(BUILD_DIR)/Chap05/Clover/Clover.wasm \
	$(BUILD_DIR)/Chap05/DevCaps1/DevCaps1.wasm \
	$(BUILD_DIR)/Chap05/LineDemo/LineDemo.wasm \
	$(BUILD_DIR)/Chap05/RandRect/RandRect.wasm \
	$(BUILD_DIR)/Chap05/SineWave/SineWave.wasm \
	$(BUILD_DIR)/Chap05/WhatSize/WhatSize.wasm

# --- Chapter 06 ---
CHAP06_BINS := \
	$(BUILD_DIR)/Chap06/KeyView1/KeyView1.wasm \
	$(BUILD_DIR)/Chap06/KeyView2/KeyView2.wasm \
	$(BUILD_DIR)/Chap06/StokFont/StokFont.wasm \
	$(BUILD_DIR)/Chap06/SysMets4/SysMets4.wasm \
	$(BUILD_DIR)/Chap06/Typer/Typer.wasm

# --- Chapter 07 ---
CHAP07_BINS := \
	$(BUILD_DIR)/Chap07/BlokOut1/BlokOut1.wasm \
	$(BUILD_DIR)/Chap07/BlokOut2/BlokOut2.wasm \
	$(BUILD_DIR)/Chap07/Checker1/Checker1.wasm \
	$(BUILD_DIR)/Chap07/Checker2/Checker2.wasm \
	$(BUILD_DIR)/Chap07/Checker3/Checker3.wasm \
	$(BUILD_DIR)/Chap07/Checker4/Checker4.wasm \
	$(BUILD_DIR)/Chap07/Connect/Connect.wasm \
	$(BUILD_DIR)/Chap07/SysMets/SysMets.wasm

# --- Chapter 08 ---
CHAP08_BINS := \
	$(BUILD_DIR)/Chap08/Beeper1/Beeper1.wasm \
	$(BUILD_DIR)/Chap08/Beeper2/Beeper2.wasm \
	$(BUILD_DIR)/Chap08/Clock/Clock.wasm \
	$(BUILD_DIR)/Chap08/DigClock/DigClock.wasm \
	$(BUILD_DIR)/Chap08/WhatClr/WhatClr.wasm

# --- Chapter 09 ---
CHAP09_BINS := \
	$(BUILD_DIR)/Chap09/BtnLook/BtnLook.wasm \
	$(BUILD_DIR)/Chap09/Colors1/Colors1.wasm \
	$(BUILD_DIR)/Chap09/Environ/Environ.wasm \
	$(BUILD_DIR)/Chap09/OwnDraw/OwnDraw.wasm \
	$(BUILD_DIR)/Chap09/PopPad1/PopPad1.wasm \
	$(BUILD_DIR)/Chap09/head/head.wasm

# --- Chapter 10 ---
CHAP10_BINS := \
	$(BUILD_DIR)/Chap10/IconDemo/IconDemo.wasm \
	$(BUILD_DIR)/Chap10/MenuDemo/MenuDemo.wasm \
	$(BUILD_DIR)/Chap10/NoPopups/NoPopups.wasm \
	$(BUILD_DIR)/Chap10/PoePoem/PoePoem.wasm \
	$(BUILD_DIR)/Chap10/PoorMenu/PoorMenu.wasm \
	$(BUILD_DIR)/Chap10/PopMenu/PopMenu.wasm \
	$(BUILD_DIR)/Chap10/PopPad2/PopPad2.wasm

# --- Chapter 11 ---
CHAP11_POPPAD3_SRCS := \
	$(SRC_REL)/Chap11/PopPad3/PopFile.cpp \
	$(SRC_REL)/Chap11/PopPad3/PopFind.cpp \
	$(SRC_REL)/Chap11/PopPad3/PopFont.cpp \
	$(SRC_REL)/Chap11/PopPad3/PopPad.cpp \
	$(SRC_REL)/Chap11/PopPad3/PopPrnt0.cpp

CHAP11_BINS := \
	$(BUILD_DIR)/Chap11/About1/About1.wasm \
	$(BUILD_DIR)/Chap11/About2/About2.wasm \
	$(BUILD_DIR)/Chap11/About3/About3.wasm \
	$(BUILD_DIR)/Chap11/Colors2/Colors2.wasm \
	$(BUILD_DIR)/Chap11/Colors3/Colors3.wasm \
	$(BUILD_DIR)/Chap11/HexCalc/HexCalc.wasm \
	$(BUILD_DIR)/Chap11/PopPad3/PopPad3.wasm

# --- Chapter 12 ---
CHAP12_BINS := \
	$(BUILD_DIR)/Chap12/ClipText/ClipText.wasm \
	$(BUILD_DIR)/Chap12/ClipView/ClipView.wasm

# --- Chapter 13 ---
CHAP13_PRINT1_SRCS := \
	$(SRC_REL)/Chap13/Print1/Print1.cpp \
	$(SRC_REL)/Chap13/Print1/Print.cpp \
	$(SRC_REL)/Chap13/Print1/GetPrnDC.cpp

CHAP13_PRINT2_SRCS := \
	$(SRC_REL)/Chap13/Print2/Print2.cpp \
	$(SRC_REL)/Chap13/Print1/Print.cpp \
	$(SRC_REL)/Chap13/Print1/GetPrnDC.cpp

CHAP13_PRINT3_SRCS := \
	$(SRC_REL)/Chap13/Print3/Print3.cpp \
	$(SRC_REL)/Chap13/Print1/Print.cpp \
	$(SRC_REL)/Chap13/Print1/GetPrnDC.cpp

CHAP13_FORMFEED_SRCS := \
	$(SRC_REL)/Chap13/FormFeed/FormFeed.cpp \
	$(SRC_REL)/Chap13/Print1/GetPrnDC.cpp

CHAP13_POPPAD_SRCS := \
	$(SRC_REL)/Chap13/PopPad/PopFile.cpp \
	$(SRC_REL)/Chap13/PopPad/PopFind.cpp \
	$(SRC_REL)/Chap13/PopPad/PopFont.cpp \
	$(SRC_REL)/Chap13/PopPad/PopPad.cpp \
	$(SRC_REL)/Chap13/PopPad/PopPrnt.cpp

CHAP13_BINS := \
	$(BUILD_DIR)/Chap13/DevCaps2/DevCaps2.wasm \
	$(BUILD_DIR)/Chap13/FormFeed/FormFeed.wasm \
	$(BUILD_DIR)/Chap13/Print1/Print1.wasm \
	$(BUILD_DIR)/Chap13/Print2/Print2.wasm \
	$(BUILD_DIR)/Chap13/Print3/Print3.wasm \
	$(BUILD_DIR)/Chap13/PopPad/PopPad.wasm

# --- Chapter 14 ---
CHAP14_BINS := \
	$(BUILD_DIR)/Chap14/BitBlt/BitBlt.wasm \
	$(BUILD_DIR)/Chap14/BitMask/BitMask.wasm \
	$(BUILD_DIR)/Chap14/Blowup/Blowup.wasm \
	$(BUILD_DIR)/Chap14/Bounce/Bounce.wasm \
	$(BUILD_DIR)/Chap14/Bricks1/Bricks1.wasm \
	$(BUILD_DIR)/Chap14/Bricks2/Bricks2.wasm \
	$(BUILD_DIR)/Chap14/Bricks3/Bricks3.wasm \
	$(BUILD_DIR)/Chap14/GrafMenu/GrafMenu.wasm \
	$(BUILD_DIR)/Chap14/HelloBit/HelloBit.wasm \
	$(BUILD_DIR)/Chap14/Scramble/Scramble.wasm \
	$(BUILD_DIR)/Chap14/Sketch/Sketch.wasm \
	$(BUILD_DIR)/Chap14/Stretch/Stretch.wasm

CHAP15_BINS = \
	$(BUILD_DIR)/Chap15/Apollo11/Apollo11.wasm \
	$(BUILD_DIR)/Chap15/DibConv/DibConv.wasm \
	$(BUILD_DIR)/Chap15/DibHeads/DibHeads.wasm \
	$(BUILD_DIR)/Chap15/DibSect/DibSect.wasm \
	$(BUILD_DIR)/Chap15/SeqDisp/SeqDisp.wasm \
	$(BUILD_DIR)/Chap15/ShowDib1/ShowDib1.wasm \
	$(BUILD_DIR)/Chap15/ShowDib2/ShowDib2.wasm

CHAP16_BINS = \
	$(BUILD_DIR)/Chap16/AllColor/AllColor.wasm \
	$(BUILD_DIR)/Chap16/Bounce/Bounce.wasm \
	$(BUILD_DIR)/Chap16/Dibble/Dibble.wasm \
	$(BUILD_DIR)/Chap16/Fader/Fader.wasm \
	$(BUILD_DIR)/Chap16/Grays1/Grays1.wasm \
	$(BUILD_DIR)/Chap16/Grays2/Grays2.wasm \
	$(BUILD_DIR)/Chap16/Grays3/Grays3.wasm \
	$(BUILD_DIR)/Chap16/Pipes/Pipes.wasm \
	$(BUILD_DIR)/Chap16/ShowDib3/ShowDib3.wasm \
	$(BUILD_DIR)/Chap16/ShowDib4/ShowDib4.wasm \
	$(BUILD_DIR)/Chap16/ShowDib5/ShowDib5.wasm \
	$(BUILD_DIR)/Chap16/ShowDib6/ShowDib6.wasm \
	$(BUILD_DIR)/Chap16/ShowDib7/ShowDib7.wasm \
	$(BUILD_DIR)/Chap16/ShowDib8/ShowDib8.wasm \
	$(BUILD_DIR)/Chap16/SysPal1/SysPal1.wasm \
	$(BUILD_DIR)/Chap16/SysPal2/SysPal2.wasm \
	$(BUILD_DIR)/Chap16/SysPal3/SysPal3.wasm \
	$(BUILD_DIR)/Chap16/Tunnel/Tunnel.wasm

CHAP17_BINS = \
	$(BUILD_DIR)/Chap17/ChosFont/ChosFont.wasm \
	$(BUILD_DIR)/Chap17/EZTest/EZTest.wasm \
	$(BUILD_DIR)/Chap17/EndJoin/EndJoin.wasm \
	$(BUILD_DIR)/Chap17/FontClip/FontClip.wasm \
	$(BUILD_DIR)/Chap17/FontFill/FontFill.wasm \
	$(BUILD_DIR)/Chap17/FontOut1/FontOut1.wasm \
	$(BUILD_DIR)/Chap17/FontOut2/FontOut2.wasm \
	$(BUILD_DIR)/Chap17/FontRot/FontRot.wasm \
	$(BUILD_DIR)/Chap17/Justify1/Justify1.wasm \
	$(BUILD_DIR)/Chap17/Justify2/Justify2.wasm \
	$(BUILD_DIR)/Chap17/PickFont/PickFont.wasm \
	$(BUILD_DIR)/Chap17/UniChars/UniChars.wasm

CHAP18_BINS = \
	$(BUILD_DIR)/Chap18/Metafile/Metafile.wasm \
	$(BUILD_DIR)/Chap18/Emf1/Emf1.wasm \
	$(BUILD_DIR)/Chap18/Emf2/Emf2.wasm \
	$(BUILD_DIR)/Chap18/Emf3/Emf3.wasm \
	$(BUILD_DIR)/Chap18/Emf4/Emf4.wasm \
	$(BUILD_DIR)/Chap18/Emf5/Emf5.wasm \
	$(BUILD_DIR)/Chap18/Emf6/Emf6.wasm \
	$(BUILD_DIR)/Chap18/Emf7/Emf7.wasm \
	$(BUILD_DIR)/Chap18/Emf8/Emf8.wasm \
	$(BUILD_DIR)/Chap18/Emf9/Emf9.wasm \
	$(BUILD_DIR)/Chap18/Emf10/Emf10.wasm \
	$(BUILD_DIR)/Chap18/Emf11/Emf11.wasm \
	$(BUILD_DIR)/Chap18/Emf12/Emf12.wasm \
	$(BUILD_DIR)/Chap18/Emf13/Emf13.wasm \
	$(BUILD_DIR)/Chap18/EmfView/EmfView.wasm

CHAP19_BINS = \
	$(BUILD_DIR)/Chap19/MDIDemo/MDIDemo.wasm

# --- Chapter 20 ---
CHAP20_BINS = \
	$(BUILD_DIR)/Chap20/BigJob1/BigJob1.wasm \
	$(BUILD_DIR)/Chap20/BigJob2/BigJob2.wasm \
	$(BUILD_DIR)/Chap20/Multi1/Multi1.wasm \
	$(BUILD_DIR)/Chap20/Multi2/Multi2.wasm \
	$(BUILD_DIR)/Chap20/RndRctMT/RndRctMT.wasm

# --- Chapter 21 ---
CHAP21_EDRTEST_SRCS := $(SRC_REL)/Chap21/EdrTest/EdrTest.cpp $(SRC_REL)/Chap21/EdrTest/EdrLib.cpp
CHAP21_SHOWBIT_SRCS := $(SRC_REL)/Chap21/ShowBit/ShowBit.cpp $(SRC_REL)/Chap21/ShowBit/BitLib.cpp
CHAP21_STRPROG_SRCS := $(SRC_REL)/Chap21/StrProg/StrProg.cpp $(SRC_REL)/Chap21/StrProg/StrLib.cpp

CHAP21_BINS = \
	$(BUILD_DIR)/Chap21/EdrTest/EdrTest.wasm \
	$(BUILD_DIR)/Chap21/ShowBit/ShowBit.wasm \
	$(BUILD_DIR)/Chap21/StrProg/StrProg.wasm

# --- Chapter 22 ---
CHAP22_DRUM_SRCS := $(SRC_REL)/Chap22/Drum/Drum.cpp $(SRC_REL)/Chap22/Drum/DrumFile.cpp $(SRC_REL)/Chap22/Drum/DrumTime.cpp

CHAP22_BINS = \
	$(BUILD_DIR)/Chap22/AddSynth/AddSynth.wasm \
	$(BUILD_DIR)/Chap22/BachTocc/BachTocc.wasm \
	$(BUILD_DIR)/Chap22/Drum/Drum.wasm \
	$(BUILD_DIR)/Chap22/KBMidi/KBMidi.wasm \
	$(BUILD_DIR)/Chap22/Record1/Record1.wasm \
	$(BUILD_DIR)/Chap22/Record2/Record2.wasm \
	$(BUILD_DIR)/Chap22/Record3/Record3.wasm \
	$(BUILD_DIR)/Chap22/SineWave/SineWave.wasm \
	$(BUILD_DIR)/Chap22/TestMci/TestMci.wasm \
	$(BUILD_DIR)/Chap22/WakeUp/WakeUp.wasm

# --- Chapter 23 ---
CHAP23_BINS = \
	$(BUILD_DIR)/Chap23/NetTime/NetTime.wasm \
	$(BUILD_DIR)/Chap23/UpdDemo/UpdDemo.wasm

.PHONY: all clean help scan copy-wasm-files chap01 chap02 chap03 chap04 chap05 chap06 chap07 chap08 chap09 chap10 chap11 chap12 chap13 chap14 chap15 chap16 chap17 chap18 chap19 chap20 chap21 chap22 chap23

all: chap01 chap02 chap03 chap04 chap05 chap06 chap07 chap08 chap09 chap10 chap11 chap12 chap13 chap14 chap15 chap16 chap17 chap18 chap19 chap20 chap21 chap22 chap23

scan:
	npx tsx scan_chapters.ts

$(BUILD_DIR)/Chap11/PopPad3/PopPad3.wasm: $(CHAP11_POPPAD3_SRCS)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap11/PopPad3 $(CHAP11_POPPAD3_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap13/FormFeed/FormFeed.wasm: $(CHAP13_FORMFEED_SRCS)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap13/FormFeed -I$(SRC_REL)/Chap13/Print1 $(CHAP13_FORMFEED_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap13/Print1/Print1.wasm: $(CHAP13_PRINT1_SRCS)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap13/Print1 $(CHAP13_PRINT1_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap13/Print2/Print2.wasm: $(CHAP13_PRINT2_SRCS)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap13/Print2 -I$(SRC_REL)/Chap13/Print1 $(CHAP13_PRINT2_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap13/Print3/Print3.wasm: $(CHAP13_PRINT3_SRCS)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap13/Print3 -I$(SRC_REL)/Chap13/Print1 $(CHAP13_PRINT3_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap13/PopPad/PopPad.wasm: $(CHAP13_POPPAD_SRCS)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap13/PopPad $(CHAP13_POPPAD_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap14/Bricks3/Bricks3.wasm: $(SRC_REL)/Chap14/Bricks3/BRICKS3.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap14/Bricks3 $< $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap15/Apollo11/Apollo11.wasm: $(SRC_REL)/Chap15/Apollo11/Apollo11.cpp $(SRC_REL)/Chap15/ShowDib1/DibFile.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap15/Apollo11 -I$(SRC_REL)/Chap15/ShowDib1 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap15/ShowDib1/ShowDib1.wasm: $(SRC_REL)/Chap15/ShowDib1/ShowDib1.cpp $(SRC_REL)/Chap15/ShowDib1/DibFile.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap15/ShowDib1 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap15/ShowDib2/ShowDib2.wasm: $(SRC_REL)/Chap15/ShowDib2/Showdib2.cpp $(SRC_REL)/Chap15/ShowDib2/DibFile.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap15/ShowDib2 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap16/AllColor/AllColor.wasm: $(SRC_REL)/Chap16/AllColor/AllColor.cpp $(SRC_REL)/Chap16/Bounce/PalAnim.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap16/AllColor -I$(SRC_REL)/Chap16/Bounce $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap16/Bounce/Bounce.wasm: $(SRC_REL)/Chap16/Bounce/Bounce.cpp $(SRC_REL)/Chap16/Bounce/PalAnim.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap16/Bounce $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap16/Dibble/Dibble.wasm: $(SRC_REL)/Chap16/Dibble/Dibble.cpp $(SRC_REL)/Chap16/Dibble/DibConv.cpp $(SRC_REL)/Chap16/Dibble/DibHelp.cpp $(SRC_REL)/Chap16/Dibble/DibPal.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap16/Dibble $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap16/Fader/Fader.wasm: $(SRC_REL)/Chap16/Fader/Fader.cpp $(SRC_REL)/Chap16/Bounce/PalAnim.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap16/Fader -I$(SRC_REL)/Chap16/Bounce $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap16/Pipes/Pipes.wasm: $(SRC_REL)/Chap16/Pipes/Pipes.cpp $(SRC_REL)/Chap16/Bounce/PalAnim.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap16/Pipes -I$(SRC_REL)/Chap16/Bounce $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap16/ShowDib3/ShowDib3.wasm: $(SRC_REL)/Chap16/ShowDib3/ShowDib3.cpp $(SRC_REL)/Chap16/ShowDib3/PackeDib.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap16/ShowDib3 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap16/ShowDib4/ShowDib4.wasm: $(SRC_REL)/Chap16/ShowDib4/ShowDib4.cpp $(SRC_REL)/Chap16/ShowDib3/PackeDib.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap16/ShowDib4 -I$(SRC_REL)/Chap16/ShowDib3 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap16/ShowDib5/ShowDib5.wasm: $(SRC_REL)/Chap16/ShowDib5/ShowDib5.cpp $(SRC_REL)/Chap16/ShowDib3/PackeDib.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap16/ShowDib5 -I$(SRC_REL)/Chap16/ShowDib3 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap16/ShowDib6/ShowDib6.wasm: $(SRC_REL)/Chap16/ShowDib6/ShowDib6.cpp $(SRC_REL)/Chap16/ShowDib3/PackeDib.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap16/ShowDib6 -I$(SRC_REL)/Chap16/ShowDib3 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap16/ShowDib7/ShowDib7.wasm: $(SRC_REL)/Chap16/ShowDib7/ShowDib7.cpp $(SRC_REL)/Chap16/ShowDib3/PackeDib.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap16/ShowDib7 -I$(SRC_REL)/Chap16/ShowDib3 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap16/ShowDib8/ShowDib8.wasm: $(SRC_REL)/Chap16/ShowDib8/ShowDib8.cpp $(SRC_REL)/Chap16/ShowDib3/PackeDib.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap16/ShowDib8 -I$(SRC_REL)/Chap16/ShowDib3 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap16/Tunnel/Tunnel.wasm: $(SRC_REL)/Chap16/Tunnel/Tunnel.cpp $(SRC_REL)/Chap16/Bounce/PalAnim.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap16/Tunnel -I$(SRC_REL)/Chap16/Bounce $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap17/EZTest/EZTest.wasm: $(SRC_REL)/Chap17/EZTest/EZTest.cpp $(SRC_REL)/Chap17/EZTest/EZFont.cpp $(SRC_REL)/Chap17/EZTest/FontDemo.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap17/EZTest $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap17/FontClip/FontClip.wasm: $(SRC_REL)/Chap17/FontClip/FontClip.cpp $(SRC_REL)/Chap17/EZTest/EZFont.cpp $(SRC_REL)/Chap17/EZTest/FontDemo.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap17/FontClip -I$(SRC_REL)/Chap17/EZTest $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap17/FontFill/FontFill.wasm: $(SRC_REL)/Chap17/FontFill/FontFill.cpp $(SRC_REL)/Chap17/EZTest/EZFont.cpp $(SRC_REL)/Chap17/EZTest/FontDemo.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap17/FontFill -I$(SRC_REL)/Chap17/EZTest $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap17/FontOut1/FontOut1.wasm: $(SRC_REL)/Chap17/FontOut1/FontOut1.cpp $(SRC_REL)/Chap17/EZTest/EZFont.cpp $(SRC_REL)/Chap17/EZTest/FontDemo.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap17/FontOut1 -I$(SRC_REL)/Chap17/EZTest $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap17/FontOut2/FontOut2.wasm: $(SRC_REL)/Chap17/FontOut2/FontOut2.cpp $(SRC_REL)/Chap17/EZTest/EZFont.cpp $(SRC_REL)/Chap17/EZTest/FontDemo.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap17/FontOut2 -I$(SRC_REL)/Chap17/EZTest $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap17/FontRot/FontRot.wasm: $(SRC_REL)/Chap17/FontRot/FontRot.cpp $(SRC_REL)/Chap17/EZTest/EZFont.cpp $(SRC_REL)/Chap17/EZTest/FontDemo.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap17/FontRot -I$(SRC_REL)/Chap17/EZTest $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap17/UniChars/UniChars.wasm: $(SRC_REL)/Chap17/UniChars/Unichars.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap17/UniChars $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap18/Emf8/Emf8.wasm: $(SRC_REL)/Chap18/Emf8/Emf8.cpp $(SRC_REL)/Chap18/Emf8/Emf.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap18/Emf8 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap18/Emf9/Emf9.wasm: $(SRC_REL)/Chap18/Emf9/Emf9.cpp $(SRC_REL)/Chap18/Emf8/Emf.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap18/Emf9 -I$(SRC_REL)/Chap18/Emf8 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap18/Emf10/Emf10.wasm: $(SRC_REL)/Chap18/Emf10/Emf10.cpp $(SRC_REL)/Chap18/Emf8/Emf.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap18/Emf10 -I$(SRC_REL)/Chap18/Emf8 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap18/Emf11/Emf11.wasm: $(SRC_REL)/Chap18/Emf11/Emf11.cpp $(SRC_REL)/Chap18/Emf8/Emf.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap18/Emf11 -I$(SRC_REL)/Chap18/Emf8 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap18/Emf12/Emf12.wasm: $(SRC_REL)/Chap18/Emf12/Emf12.cpp $(SRC_REL)/Chap18/Emf8/Emf.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap18/Emf12 -I$(SRC_REL)/Chap18/Emf8 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap18/Emf13/Emf13.wasm: $(SRC_REL)/Chap18/Emf13/Emf13.cpp $(SRC_REL)/Chap18/Emf8/Emf.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap18/Emf13 -I$(SRC_REL)/Chap18/Emf8 $^ $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap21/EdrTest/EdrTest.wasm: $(CHAP21_EDRTEST_SRCS)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap21/EdrTest $(CHAP21_EDRTEST_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap21/ShowBit/ShowBit.wasm: $(CHAP21_SHOWBIT_SRCS)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap21/ShowBit $(CHAP21_SHOWBIT_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap21/StrProg/StrProg.wasm: $(CHAP21_STRPROG_SRCS)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap21/StrProg $(CHAP21_STRPROG_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap22/Drum/Drum.wasm: $(CHAP22_DRUM_SRCS)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(SRC_REL)/Chap22/Drum $(CHAP22_DRUM_SRCS) $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/Chap10/PoePoem/PoePoem.wasm: $(SRC_REL)/Chap10/PoePoem/PoePoem.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -std=gnu++98 -I$(dir $<) $< $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

$(BUILD_DIR)/%.wasm: $(SRC_REL)/%.cpp
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -I$(dir $<) $< $(LDFLAGS) -o $@
	@echo "✓ Compiled: $@"

# Target shortcuts
chap01: $(BUILD_DIR)/Chap01/HelloMsg/HelloMsg.wasm
chap02: $(BUILD_DIR)/Chap02/ScrnSize/ScrnSize.wasm
chap03: $(BUILD_DIR)/Chap03/HelloWin/HelloWin.wasm
chap04: $(CHAP04_BINS)
chap05: $(CHAP05_BINS)
chap06: $(CHAP06_BINS)
chap07: $(CHAP07_BINS)
chap08: $(CHAP08_BINS)
chap09: $(CHAP09_BINS)
chap10: $(CHAP10_BINS)
chap11: $(CHAP11_BINS)
chap12: $(CHAP12_BINS)
chap13: $(CHAP13_BINS)
chap14: $(CHAP14_BINS)
chap15: $(CHAP15_BINS)
chap16: $(CHAP16_BINS)
chap17: $(CHAP17_BINS)
chap18: $(CHAP18_BINS)
chap19: $(CHAP19_BINS)
chap20: $(CHAP20_BINS)
chap21: $(CHAP21_BINS)
chap22: $(CHAP22_BINS)
chap23: $(CHAP23_BINS)

copy-wasm-files:
	@mkdir -p $(ROOT_DIR)/public/wasm-demo
	@if [ -d "$(BUILD_DIR)" ]; then find $(BUILD_DIR) -name "*.wasm" -exec cp {} $(ROOT_DIR)/public/wasm-demo/ \;; fi
	@if [ -d "$(SRC_DIR)/Chap18" ]; then find $(SRC_DIR)/Chap18 -name "*.emf" -exec cp {} $(ROOT_DIR)/public/wasm-demo/ \;; fi
	@npx tsx $(ROOT_DIR)/scripts/generate_wasm_manifest.ts

clean:
	rm -rf $(BUILD_DIR)
	@echo "Cleaned harness build artifacts."

help:
	@echo "Petzold Win32 WASM Harness"
	@echo "=========================="
	@echo "Usage:"
	@echo "  git submodule update --init   - Fetch Petzold sources"
	@echo "  make all                      - Compile all chapters (01-23)"
	@echo "  make chap01                   - Compile Chapter 01 (HelloMsg)"
	@echo "  make copy-wasm-files          - Copy built WASM and EMF files to public/wasm-demo/"
	@echo "  make clean                    - Remove build artifacts"
