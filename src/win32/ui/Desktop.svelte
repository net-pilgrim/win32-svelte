<script lang="ts">
  import { onMount } from "svelte";
  import { kernel, ShowWindow, MessageBox, vfs } from "../kernel.svelte";
  import { SW_RESTORE, SW_MINIMIZE, MB_OK } from "../constants";
  import Window from "./Window.svelte";
  import DialogHost from "./DialogHost.svelte";
  import DesktopIcon from "./DesktopIcon.svelte";
  import StartMenu from "./StartMenu.svelte";
  import { audio } from "../audio";
  import type { Win32Theme } from "../types";
  import { StartMinesweeper } from "../../samples/minesweeper";
  import { StartCalculator } from "../../samples/calculator";
  import { StartNotepad } from "../../samples/notepad";
  import { StartMonacoEditor } from "../../samples/monaco_editor";
  import { StartControlGallery } from "../../samples/control_gallery";
  import { StartPaintDemo } from "../../samples/paint_demo";
  import { StartExplorer } from "../../samples/explorer";
  import { StartMfcDemo } from "../../samples/mfc_demo";
  import { StartRcDemo } from "../../samples/rc_demo.ts";
  import { StartWasmApp } from "../../samples/wasm_app";
  import { StartOdbcAdmin } from "../../samples/odbc_admin";

  let topWindows = $derived(kernel.windows.filter((w) => w.parentHwnd === null));

  let timeString = $state("");
  let selectedIconId = $state<string | null>(null);
  let isStartMenuOpen = $state(false);
  let soundEnabled = $state(true);

  interface IconItem {
    id: string;
    title: string;
    icon: string;
    x: number;
    y: number;
    action: () => void;
    onDropFiles?: (data: any) => void;
  }

  let recycledItems = $state<string[]>([]);

  let icons = $state<IconItem[]>([
    {
      id: "computer",
      title: "My Computer",
      icon: "💻",
      x: 16,
      y: 16,
      action: () => StartControlGallery(180, 50),
    },
    {
      id: "explorer",
      title: "Windows Explorer",
      icon: "🗂️",
      x: 16,
      y: 96,
      action: () => StartExplorer(160, 70),
    },
    {
      id: "minesweeper",
      title: "Minesweeper",
      icon: "💣",
      x: 16,
      y: 176,
      action: () => StartMinesweeper(120, 80),
    },
    {
      id: "paint",
      title: "GDI Paint",
      icon: "🎨",
      x: 16,
      y: 256,
      action: () => StartPaintDemo(240, 100),
    },
    {
      id: "notepad",
      title: "Notepad",
      icon: "📝",
      x: 16,
      y: 336,
      action: () => StartNotepad(320, 70),
    },
    {
      id: "calculator",
      title: "Calculator",
      icon: "🔢",
      x: 16,
      y: 416,
      action: () => StartCalculator(380, 90),
    },
    {
      id: "mfc",
      title: "MFC Scribble",
      icon: "📐",
      x: 106,
      y: 16,
      action: () => StartMfcDemo(220, 80),
    },
    {
      id: "rcdemo",
      title: "RC Compiler",
      icon: "📦",
      x: 106,
      y: 96,
      action: () => StartRcDemo(240, 90),
    },
    {
      id: "wasm_app",
      title: "WASM C App",
      icon: "⚡",
      x: 106,
      y: 176,
      action: () => StartWasmApp(260, 110),
    },
    {
      id: "c_source",
      title: "sample_app.c",
      icon: "📄",
      x: 106,
      y: 256,
      action: () => StartMonacoEditor(180, 45, "C:\\wasm_application\\sample_app.c"),
    },
    {
      id: "windows_h",
      title: "windows.h",
      icon: "📋",
      x: 106,
      y: 336,
      action: () => StartMonacoEditor(180, 45, "C:\\wasm_application\\windows.h"),
    },
    {
      id: "lua_host",
      title: "Lua 5.3 IDE",
      icon: "🌙",
      x: 106,
      y: 416,
      action: () => launchLuaHost(160, 50),
    },
    {
      id: "doom",
      title: "DOOM 95",
      icon: "💀",
      x: 106,
      y: 496,
      action: () => launchDoom(100, 50),
    },
    {
      id: "regedit",
      title: "Registry Editor",
      icon: "🗃️",
      x: 196,
      y: 16,
      action: () => launchRegEdit(200, 80),
    },
    {
      id: "wine_clock",
      title: "Wine Clock",
      icon: "⏰",
      x: 196,
      y: 96,
      action: () => StartWasmApp(160, 120, "/wasm-demo/clock.wasm"),
    },
    {
      id: "wine_winemine",
      title: "WineMine",
      icon: "💣",
      x: 196,
      y: 176,
      action: () => StartWasmApp(140, 60, "/wasm-demo/winemine.wasm"),
    },
    {
      id: "odbc",
      title: "ODBC Admin",
      icon: "🗄️",
      x: 196,
      y: 256,
      action: () => StartOdbcAdmin(180, 80),
    },
    {
      id: "wine_notepad",
      title: "Wine Notepad",
      icon: "📝",
      x: 196,
      y: 336,
      action: () => StartWasmApp(150, 100, "/wasm-demo/notepad.wasm"),
    },
    {
      id: "wine_calc",
      title: "Wine Calculator",
      icon: "🧮",
      x: 196,
      y: 416,
      action: () => StartWasmApp(180, 120, "/wasm-demo/calc.wasm"),
    },
    {
      id: "controls_sampler",
      title: "Controls Sampler",
      icon: "🎛️",
      x: 196,
      y: 496,
      action: () => StartWasmApp(140, 50, "/wasm/controls_sampler.wasm"),
    },
    {
      id: "monaco_editor",
      title: "Monaco Code",
      icon: "⌨️",
      x: 286,
      y: 16,
      action: () => StartMonacoEditor(180, 45),
    },
    {
      id: "mspaint_wasm",
      title: "Paint (WASM)",
      icon: "🎨",
      x: 286,
      y: 96,
      action: () => StartWasmApp(80, 40, "/wasm/mspaint.wasm"),
    },
    {
      id: "northwind_erp",
      title: "Northwind ERP",
      icon: "🏢",
      x: 286,
      y: 176,
      action: () => StartWasmApp(90, 45, "/wasm/northwind_erp.wasm"),
    },
    {
      id: "migration_analyzer",
      title: "Migration Audit",
      icon: "📊",
      x: 286,
      y: 256,
      action: () => {
        import("../../samples/migration_analyzer_app").then(({ StartMigrationAnalyzer }) =>
          StartMigrationAnalyzer(120, 40)
        );
      },
    },
    {
      id: "waveplayer_wasm",
      title: "WavePlayer",
      icon: "🎵",
      x: 286,
      y: 336,
      action: () => StartWasmApp(140, 90, "/wasm/waveplayer.wasm"),
    },
    {
      id: "wine_file",
      title: "Wine File Manager",
      icon: "📂",
      x: 286,
      y: 416,
      action: () => StartWasmApp(125, 65, "/wasm-demo/winefile.wasm"),
    },
    {
      id: "frhed_wasm",
      title: "Frhed Hex Editor",
      icon: "🔢",
      x: 286,
      y: 496,
      action: () => StartWasmApp(110, 55, "/wasm-demo/frhed.wasm"),
    },
    {
      id: "winamp_wasm",
      title: "WinAmp 98",
      icon: "⚡",
      x: 376,
      y: 16,
      action: () => StartWasmApp(180, 50, "/wasm/winamp.wasm"),
    },
    {
      id: "recycle",
      title: "Recycle Bin",
      icon: "🗑️",
      x: 16,
      y: 496,
      action: () => {
        if (recycledItems.length === 0) {
          MessageBox(null, "The Recycle Bin is currently empty.", "Recycle Bin", MB_OK);
        } else {
          MessageBox(
            null,
            `The Recycle Bin contains ${recycledItems.length} item(s):\n\n${recycledItems.map((n) => `• ${n}`).join("\n")}`,
            "Recycle Bin",
            MB_OK
          );
        }
      },
      onDropFiles: (fileData: any) => {
        const name = fileData.name || "Item";
        recycledItems.push(name);
        audio.playChord();
        MessageBox(null, `'${name}' was deleted and sent to the Recycle Bin.`, "Recycle Bin", MB_OK);
      },
    },
  ]);

  onMount(() => {
    const updateTime = () => {
      const now = new Date();
      timeString = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  });

  function toggleTaskbarWindow(hwnd: number) {
    const win = kernel.getWindow(hwnd);
    if (!win || !win.enabled) return;
    if (win.minimized) {
      ShowWindow(hwnd, SW_RESTORE);
    } else if (kernel.activeHwnd === hwnd) {
      ShowWindow(hwnd, SW_MINIMIZE);
    } else {
      kernel.BringToFront(hwnd);
    }
  }

  function onDesktopSurfaceClick() {
    selectedIconId = null;
    isStartMenuOpen = false;
  }

  function onDesktopDragOver(e: DragEvent) {
    if (e.dataTransfer) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  }

  async function onDesktopDrop(e: DragEvent) {
    e.preventDefault();
    const droppedFiles = Array.from(e.dataTransfer?.files ?? []);
    if (droppedFiles.length === 0) return;

    for (const file of droppedFiles) {
      const ext = file.name.split(".").pop()?.toUpperCase() ?? "";
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);

      // Save to C:\My Documents\<file.name>
      await vfs.importFileFromHost("C:\\My Documents", file.name, bytes);

      if (ext === "WASM") {
        audio.playDing();
        await StartWasmApp(e.clientX, e.clientY, undefined, bytes);
      } else {
        audio.playDing();
        MessageBox(null, `Saved '${file.name}' to C:\\My Documents.`, "File Dropped", MB_OK);
      }
    }
  }

  function toggleStartMenu() {
    audio.playClick();
    isStartMenuOpen = !isStartMenuOpen;
  }

  function toggleSound() {
    soundEnabled = !soundEnabled;
    audio.enabled = soundEnabled;
  }

  function launchLuaHost(x?: number, y?: number, scriptPath?: string) {
    import("../../samples/lua_host").then(({ StartLuaHost }) => {
      StartLuaHost(x, y, scriptPath);
    });
  }

  function launchDoom(x = 100, y = 50) {
    import("../../samples/doom").then(({ StartDoom }) => {
      StartDoom(x, y);
    });
  }

  function launchRegEdit(x = 200, y = 80) {
    import("../../samples/regedit").then(({ StartRegEdit }) => {
      StartRegEdit(x, y);
    });
  }

  function minimizeAll() {
    const allMin = topWindows.every((w) => w.minimized);
    for (const win of topWindows) {
      ShowWindow(win.hwnd, allMin ? SW_RESTORE : SW_MINIMIZE);
    }
  }

  function cycleTheme() {
    const themes: Win32Theme[] = ["xp-blue", "xp-olive", "xp-silver", "modern", "classic"];
    const idx = themes.indexOf(kernel.theme);
    kernel.theme = themes[(idx + 1) % themes.length];
  }
</script>

<div class="desktop-container {kernel.theme !== 'classic' ? `theme-${kernel.theme}` : ''}">
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div
    class="desktop-surface"
    onclick={onDesktopSurfaceClick}
    ondragover={onDesktopDragOver}
    ondrop={onDesktopDrop}
  >
    <!-- Draggable Desktop Icons -->
    {#each icons as icon (icon.id)}
      <DesktopIcon
        id={icon.id}
        title={icon.title}
        icon={icon.icon}
        x={icon.x}
        y={icon.y}
        isSelected={selectedIconId === icon.id}
        onSelect={() => (selectedIconId = icon.id)}
        onMove={(newX, newY) => {
          icon.x = newX;
          icon.y = newY;
        }}
        onLaunch={icon.action}
        onDropFiles={icon.onDropFiles}
      />
    {/each}

    <!-- Windows -->
    {#each topWindows as win (win.hwnd)}
      <Window window={win} />
    {/each}
  </div>

  <!-- Start Menu -->
  <StartMenu
    isOpen={isStartMenuOpen}
    onClose={() => (isStartMenuOpen = false)}
    {soundEnabled}
    onToggleSound={toggleSound}
  />

  <div class="taskbar">
    <button
      class="start-button {isStartMenuOpen ? 'active' : ''}"
      onclick={toggleStartMenu}
    >
      <span class="start-flag">🪟</span>
      <strong>Start</strong>
    </button>

    <div class="taskbar-divider"></div>

    <!-- Quick Launch Toolbar -->
    <div class="quick-launch">
      <button class="quick-btn" title="Windows Explorer" onclick={() => StartExplorer(160, 70)}>
        🗂️
      </button>
      <button class="quick-btn" title="WASM C Application" onclick={() => StartWasmApp(260, 110)}>
        ⚡
      </button>
      <button class="quick-btn" title="Wine Clock" onclick={() => StartWasmApp(160, 120, "/wasm-demo/clock.wasm")}>
        ⏰
      </button>
      <button class="quick-btn" title="WineMine" onclick={() => StartWasmApp(140, 60, "/wasm-demo/winemine.wasm")}>
        💣
      </button>
      <button class="quick-btn" title="Wine Notepad" onclick={() => StartWasmApp(150, 100, "/wasm-demo/notepad.wasm")}>
        📝
      </button>
      <button class="quick-btn" title="Wine Calculator" onclick={() => StartWasmApp(180, 120, "/wasm-demo/calc.wasm")}>
        🧮
      </button>
      <button class="quick-btn" title="ODBC Administrator" onclick={() => StartOdbcAdmin(180, 80)}>
        🗄️
      </button>
      <button class="quick-btn" title="Lua 5.3 IDE" onclick={() => launchLuaHost(160, 50)}>
        🌙
      </button>
      <button class="quick-btn" title="DOOM 95" onclick={() => launchDoom(100, 50)}>
        💀
      </button>
      <button class="quick-btn" title="Registry Editor" onclick={() => launchRegEdit(200, 80)}>
        🗃️
      </button>
      <button class="quick-btn" title="Monaco Code Editor" onclick={() => StartMonacoEditor(180, 45)}>
        ⌨️
      </button>
      <button class="quick-btn" title="Notepad" onclick={() => StartNotepad(320, 70)}>
        📝
      </button>
      <button class="quick-btn" title="GDI Paint" onclick={() => StartPaintDemo(240, 100)}>
        🎨
      </button>
      <button class="quick-btn" title="Show Desktop" onclick={minimizeAll}>
        🖥️
      </button>
    </div>

    <div class="taskbar-divider"></div>

    <div class="taskbar-windows">
      {#each topWindows as win (win.hwnd)}
        <button
          class="taskbar-item {kernel.activeHwnd === win.hwnd && !win.minimized ? 'active' : ''}"
          onclick={() => toggleTaskbarWindow(win.hwnd)}
        >
          <span class="window-icon">🗔</span>
          <span class="window-title">{win.title || "Window"}</span>
        </button>
      {/each}
    </div>

    <div class="system-tray">
      <button
        class="tray-btn theme-btn"
        title="Current theme: {kernel.theme}. Click to switch theme."
        onclick={cycleTheme}
      >
        🎨 {kernel.theme === "classic" ? "Win 98" : kernel.theme === "xp-blue" ? "XP Luna" : kernel.theme === "xp-olive" ? "XP Olive" : "XP Silver"}
      </button>
      <button
        class="tray-btn"
        title={soundEnabled ? "Mute Audio" : "Unmute Audio"}
        onclick={toggleSound}
      >
        {soundEnabled ? "🔊" : "🔇"}
      </button>
      <span class="clock">{timeString}</span>
    </div>
  </div>

  <DialogHost />
</div>

<style>
  .desktop-container {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background-color: #008080;
    font-family: "MS Sans Serif", Tahoma, "Segoe UI", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    text-rendering: optimizeLegibility;
  }

  .desktop-surface {
    position: relative;
    flex: 1;
    overflow: hidden;
  }

  .taskbar {
    height: 30px;
    background: #c0c0c0;
    border-top: 2px solid #ffffff;
    box-shadow: inset 0 1px 0 #dfdfdf;
    display: flex;
    align-items: center;
    padding: 2px 4px;
    gap: 4px;
    z-index: 9999;
  }

  .start-button {
    height: 24px;
    padding: 2px 6px;
    display: flex;
    align-items: center;
    gap: 4px;
    font-weight: bold;
    font-size: 11px;
    cursor: default;
    color: #000000;
    text-shadow: none;
    font-family: inherit;
    -webkit-font-smoothing: antialiased;
  }

  .start-flag {
    font-size: 14px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    color: initial !important;
    text-shadow: none !important;
    font-family: "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif;
  }

  .start-button.active {
    background: #e0e0e0;
    box-shadow:
      inset -1px -1px #fff,
      inset 1px 1px #0a0a0a,
      inset -2px -2px #dfdfdf,
      inset 2px 2px grey;
  }

  .quick-launch {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 1px;
  }

  .quick-btn {
    width: 22px;
    height: 22px;
    min-width: 22px;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    line-height: 1;
    background: transparent;
    border: 1px solid transparent;
    cursor: default;
    border-radius: 0;
    box-shadow: none;
    color: initial !important;
    text-shadow: none !important;
    font-family: "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif;
  }

  .quick-btn:hover {
    box-shadow:
      inset -1px -1px #0a0a0a,
      inset 1px 1px #fff,
      inset -2px -2px grey,
      inset 2px 2px #dfdfdf;
  }

  .quick-btn:active {
    box-shadow:
      inset -1px -1px #fff,
      inset 1px 1px #0a0a0a,
      inset -2px -2px #dfdfdf,
      inset 2px 2px grey;
    background: #e0e0e0;
  }

  .taskbar-divider {
    width: 2px;
    height: 20px;
    border-left: 1px solid #808080;
    border-right: 1px solid #ffffff;
    margin: 0 2px;
  }

  .taskbar-windows {
    display: flex;
    flex: 1;
    gap: 3px;
    overflow-x: auto;
  }

  .taskbar-item {
    height: 24px;
    max-width: 160px;
    flex: 1;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 6px;
    font-size: 11px;
    text-align: left;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: #000000;
    text-shadow: none;
    font-family: inherit;
    -webkit-font-smoothing: antialiased;
  }

  .window-icon {
    font-size: 11px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    color: initial !important;
    text-shadow: none !important;
    font-family: "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif;
  }

  .taskbar-item.active {
    background: #e0e0e0;
    border: 2px inset #ffffff;
    font-weight: bold;
  }

  .window-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .system-tray {
    height: 22px;
    padding: 2px 4px;
    border: 2px inset #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #c0c0c0;
    gap: 4px;
  }

  .tray-btn {
    background: transparent;
    border: none;
    box-shadow: none;
    font-size: 12px;
    cursor: default;
    padding: 0 2px;
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: unset;
    min-height: unset;
    height: 18px;
    border-radius: 0;
    color: #000000;
    text-shadow: none;
  }

  .theme-btn {
    font-size: 11px;
    font-weight: bold;
    cursor: pointer;
    padding: 0 4px;
    background: rgba(0, 0, 0, 0.05);
    border-radius: 2px;
  }

  .theme-btn:hover {
    background: rgba(0, 0, 0, 0.15) !important;
  }

  .tray-btn:hover {
    box-shadow:
      inset -1px -1px #0a0a0a,
      inset 1px 1px #fff,
      inset -2px -2px grey,
      inset 2px 2px #dfdfdf;
  }

  .clock {
    font-size: 11px;
    color: #000000;
    text-shadow: none;
    padding-right: 2px;
    font-family: inherit;
    -webkit-font-smoothing: antialiased;
  }

  @media (max-width: 640px) {
    .quick-launch,
    .quick-launch + .taskbar-divider {
      display: none;
    }

    .theme-btn {
      display: none;
    }
  }

  @media (pointer: coarse) {
    .taskbar {
      height: 36px;
    }

    .start-button,
    .taskbar-item {
      height: 28px;
    }
  }
</style>
