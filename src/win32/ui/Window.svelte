<script lang="ts">
  import { untrack } from "svelte";
  import {
    kernel,
    SendMessage,
    MoveWindow,
  } from "../kernel.svelte";
  import {
    WM_CLOSE,
    WM_PAINT,
    WM_SIZE,
    WM_LBUTTONDOWN,
    WM_LBUTTONUP,
    WM_LBUTTONDBLCLK,
    WM_RBUTTONDOWN,
    WM_RBUTTONUP,
    WM_RBUTTONDBLCLK,
    WM_MBUTTONDOWN,
    WM_MBUTTONUP,
    WM_MBUTTONDBLCLK,
    WM_MOUSEMOVE,
    WM_DROPFILES,
    WM_KEYDOWN,
    WM_KEYUP,
    WM_CHAR,
    WS_THICKFRAME,
    WS_MINIMIZEBOX,
    WS_MAXIMIZEBOX,
    WS_EX_ACCEPTFILES,
    MK_LBUTTON,
    MK_RBUTTON,
    MK_MBUTTON,
    MK_SHIFT,
    MK_CONTROL,
    MAKELPARAM,
  } from "../constants";
  import type { WindowRecord, HDROP, DropFileInfo } from "../types";
  import Control from "./Control.svelte";
  import MenuBar from "./MenuBar.svelte";
  import Self from "./Window.svelte";
  import { RegisterWindowCanvas, UnregisterWindowCanvas } from "../gdi";

  interface Props {
    window: WindowRecord;
    isMdiChild?: boolean;
  }

  let { window: win, isMdiChild = false }: Props = $props();

  let canvasRef = $state<HTMLCanvasElement | null>(null);

  let clientCanvasWidth = $derived(
    Math.max(
      10,
      (win.maximized
        ? (isMdiChild
            ? (kernel.getWindow(win.parentHwnd ?? 0)?.width ?? 600)
            : (typeof window !== "undefined" ? window.innerWidth : 800))
        : win.width) - 8
    )
  );
  let clientCanvasHeight = $derived(
    Math.max(
      10,
      (win.maximized
        ? (isMdiChild
            ? (kernel.getWindow(win.parentHwnd ?? 0)?.height ?? 400)
            : (typeof window !== "undefined" ? window.innerHeight - 30 : 600))
        : win.height) - (win.hMenu ? 48 : 28)
    )
  );

  $effect(() => {
    const w = clientCanvasWidth;
    const h = clientCanvasHeight;
    const c = canvasRef;
    if (c && win.customProps?.hasCanvas) {
      untrack(() => {
        RegisterWindowCanvas(win.hwnd, c);
        if (win.customProps?.backgroundColor) {
          const ctx = c.getContext("2d");
          if (ctx) {
            ctx.fillStyle = win.customProps.backgroundColor;
            ctx.fillRect(0, 0, c.width, c.height);
          }
        }
        SendMessage(win.hwnd, WM_SIZE, 0, MAKELPARAM(w, h));
        SendMessage(win.hwnd, WM_PAINT, 0, 0);
      });
    }
    return () => {
      UnregisterWindowCanvas(win.hwnd);
    };
  });

  // Single-instance lock: if an instance of this top-level app window is already running, switch to it and close duplicate
  $effect(() => {
    untrack(() => {
      if (
        win.parentHwnd === null &&
        !win.ownerHwnd &&
        win.className &&
        win.className !== "#32770" &&
        win.className !== "STATIC" &&
        win.className !== "BUTTON" &&
        win.className !== "EDIT"
      ) {
        const existing = kernel.windows.find(
          (w) =>
            w.hwnd !== win.hwnd &&
            w.parentHwnd === null &&
            !w.ownerHwnd &&
            (w.className === win.className || (win.title && w.title === win.title))
        );
        if (existing) {
          kernel.SwitchToWindow(existing.hwnd);
          kernel.DestroyWindow(win.hwnd);
        }
      }
    });
  });

  function getCanvasCoords(e: PointerEvent | MouseEvent) {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return {
      x: Math.round(e.clientX - rect.left),
      y: Math.round(e.clientY - rect.top),
    };
  }

  function onCanvasPointerDown(e: PointerEvent) {
    onFocusWindow();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    let msg = WM_LBUTTONDOWN;
    let wParam = 0;
    if (e.button === 2) {
      msg = WM_RBUTTONDOWN;
      wParam |= MK_RBUTTON;
    } else if (e.button === 1) {
      msg = WM_MBUTTONDOWN;
      wParam |= MK_MBUTTON;
    } else {
      msg = WM_LBUTTONDOWN;
      wParam |= MK_LBUTTON;
    }
    if (e.shiftKey) wParam |= MK_SHIFT;
    if (e.ctrlKey) wParam |= MK_CONTROL;

    const pt = getCanvasCoords(e);
    SendMessage(win.hwnd, msg, wParam, MAKELPARAM(pt.x, pt.y));
  }

  function onCanvasPointerMove(e: PointerEvent) {
    let wParam = 0;
    if (e.buttons & 1) wParam |= MK_LBUTTON;
    if (e.buttons & 2) wParam |= MK_RBUTTON;
    if (e.buttons & 4) wParam |= MK_MBUTTON;
    if (e.shiftKey) wParam |= MK_SHIFT;
    if (e.ctrlKey) wParam |= MK_CONTROL;

    const pt = getCanvasCoords(e);
    SendMessage(
      win.hwnd,
      WM_MOUSEMOVE,
      wParam,
      MAKELPARAM(pt.x, pt.y)
    );
  }

  function onCanvasPointerUp(e: PointerEvent) {
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    let msg = WM_LBUTTONUP;
    let wParam = 0;
    if (e.button === 2) {
      msg = WM_RBUTTONUP;
    } else if (e.button === 1) {
      msg = WM_MBUTTONUP;
    } else {
      msg = WM_LBUTTONUP;
    }
    if (e.shiftKey) wParam |= MK_SHIFT;
    if (e.ctrlKey) wParam |= MK_CONTROL;
    if (e.buttons & 1) wParam |= MK_LBUTTON;
    if (e.buttons & 2) wParam |= MK_RBUTTON;
    if (e.buttons & 4) wParam |= MK_MBUTTON;

    const pt = getCanvasCoords(e);
    SendMessage(win.hwnd, msg, wParam, MAKELPARAM(pt.x, pt.y));
  }

  function onCanvasDblClick(e: MouseEvent) {
    let msg = WM_LBUTTONDBLCLK;
    let wParam = MK_LBUTTON;
    if (e.button === 2) {
      msg = WM_RBUTTONDBLCLK;
      wParam = MK_RBUTTON;
    } else if (e.button === 1) {
      msg = WM_MBUTTONDBLCLK;
      wParam = MK_MBUTTON;
    }
    if (e.shiftKey) wParam |= MK_SHIFT;
    if (e.ctrlKey) wParam |= MK_CONTROL;
    const pt = getCanvasCoords(e);
    SendMessage(win.hwnd, msg, wParam, MAKELPARAM(pt.x, pt.y));
  }

  const CODE_TO_SCANCODE: Record<string, number> = {
    Escape: 1,
    Digit1: 2, Digit2: 3, Digit3: 4, Digit4: 5, Digit5: 6, Digit6: 7, Digit7: 8, Digit8: 9, Digit9: 10, Digit0: 11,
    Minus: 12, Equal: 13, Backspace: 14,
    Tab: 15,
    KeyQ: 16, KeyW: 17, KeyE: 18, KeyR: 19, KeyT: 20, KeyY: 21, KeyU: 22, KeyI: 23, KeyO: 24, KeyP: 25,
    BracketLeft: 26, BracketRight: 27, Enter: 28,
    ControlLeft: 29,
    KeyA: 30, KeyS: 31, KeyD: 32, KeyF: 33, KeyG: 34, KeyH: 35, KeyJ: 36, KeyK: 37, KeyL: 38,
    Semicolon: 39, Quote: 40, Backquote: 41,
    ShiftLeft: 42, Backslash: 43,
    KeyZ: 44, KeyX: 45, KeyC: 46, KeyV: 47, KeyB: 48, KeyN: 49, KeyM: 50,
    Comma: 51, Period: 52, Slash: 53,
    ShiftRight: 54, NumpadMultiply: 55, AltLeft: 56, Space: 57, CapsLock: 58,
    F1: 59, F2: 60, F3: 61, F4: 62, F5: 63, F6: 64, F7: 65, F8: 66, F9: 67, F10: 68,
    NumLock: 69, ScrollLock: 70,
    Numpad7: 71, Numpad8: 72, Numpad9: 73, NumpadSubtract: 74,
    Numpad4: 75, Numpad5: 76, Numpad6: 77, NumpadAdd: 78,
    Numpad1: 79, Numpad2: 80, Numpad3: 81, Numpad0: 82, NumpadDecimal: 83,
    F11: 87, F12: 88,
    NumpadEnter: 28, ControlRight: 29, NumpadDivide: 53, AltRight: 56,
    Home: 71, ArrowUp: 72, PageUp: 73, ArrowLeft: 75, ArrowRight: 77, End: 79, ArrowDown: 80, PageDown: 81, Insert: 82, Delete: 83,
  };

  function onWindowKeyDown(e: KeyboardEvent) {
    if (isMdiChild || !isActive) return;
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      (e.target instanceof HTMLElement && e.target.closest(".monaco-editor"))
    ) {
      return;
    }
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) {
      e.preventDefault();
    }
    const scanCode = CODE_TO_SCANCODE[e.code] ?? ((e.keyCode || 0) & 0xff);
    const lParam = 1 | (scanCode << 16);
    const keyTarget =
      kernel.activeHwnd && isHwndOrDescendant(kernel.activeHwnd, win.hwnd)
        ? kernel.activeHwnd
        : win.hwnd;
    SendMessage(keyTarget, WM_KEYDOWN, e.keyCode, lParam);

    if (e.key.length === 1) {
      SendMessage(keyTarget, WM_CHAR, e.key.charCodeAt(0), lParam);
    } else if (e.key === "Backspace") {
      SendMessage(keyTarget, WM_CHAR, 8, lParam);
    } else if (e.key === "Enter") {
      SendMessage(keyTarget, WM_CHAR, 13, lParam);
    } else if (e.key === "Tab") {
      SendMessage(keyTarget, WM_CHAR, 9, lParam);
    } else if (e.key === "Escape") {
      SendMessage(keyTarget, WM_CHAR, 27, lParam);
    }
  }

  function onWindowKeyUp(e: KeyboardEvent) {
    if (isMdiChild || !isActive) return;
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      (e.target instanceof HTMLElement && e.target.closest(".monaco-editor"))
    ) {
      return;
    }
    const scanCode = CODE_TO_SCANCODE[e.code] ?? ((e.keyCode || 0) & 0xff);
    const lParam = 1 | (scanCode << 16) | (1 << 30) | (1 << 31);
    const keyTarget =
      kernel.activeHwnd && isHwndOrDescendant(kernel.activeHwnd, win.hwnd)
        ? kernel.activeHwnd
        : win.hwnd;
    SendMessage(keyTarget, WM_KEYUP, e.keyCode, lParam);
  }

  function isHwndOrDescendant(targetHwnd: number | null, ancestorHwnd: number): boolean {
    let cur = targetHwnd;
    let depth = 0;
    while (cur && depth < 10) {
      if (cur === ancestorHwnd) return true;
      cur = kernel.getWindow(cur)?.parentHwnd ?? null;
      depth++;
    }
    return false;
  }

  let isActive = $derived(isHwndOrDescendant(kernel.activeHwnd, win.hwnd));
  let children = $derived(kernel.windows.filter((w) => w.parentHwnd === win.hwnd));
  let visibleToolbarCount = $derived(
    children.filter((c) => c.visible && c.className.toUpperCase() === "TOOLBARWINDOW32").length
  );
  let hasVisibleStatusBar = $derived(
    children.some(
      (c) =>
        c.visible &&
        (c.className.toLowerCase() === "msctls_statusbar32" ||
          c.className.toUpperCase() === "STATUSBAR")
    )
  );

  // Dragging state
  let isDragging = $state(false);
  let dragPointerId: number | null = null;
  let dragOffset = { x: 0, y: 0 };

  // Resizing state
  let isResizing = $state(false);
  let resizePointerId: number | null = null;
  let resizeStart = { x: 0, y: 0, width: 0, height: 0 };

  function onFocusWindow(e?: PointerEvent) {
    if (isMdiChild) {
      e?.stopPropagation();
      const mdiClient = win.parentHwnd ? kernel.getWindow(win.parentHwnd) : null;
      const frameWin = mdiClient?.parentHwnd ? kernel.getWindow(mdiClient.parentHwnd) : null;
      if (frameWin) {
        kernel.BringToFront(frameWin.hwnd);
      }
    }
    kernel.BringToFront(win.hwnd);
    if (isMdiChild && win.parentHwnd) {
      SendMessage(win.parentHwnd, 0x0222 /* WM_MDIACTIVATE */, win.hwnd, 0);
    }
  }

  function onCloseClick(e: MouseEvent) {
    e.stopPropagation();
    SendMessage(win.hwnd, WM_CLOSE, 0, 0);
  }

  function onMinimizeClick(e: MouseEvent) {
    e.stopPropagation();
    win.minimized = true;
  }

  function onMaximizeClick(e: MouseEvent) {
    e.stopPropagation();
    win.maximized = !win.maximized;
    const w = clientCanvasWidth;
    const h = clientCanvasHeight;
    SendMessage(win.hwnd, WM_SIZE, win.maximized ? 2 /* SIZE_MAXIMIZED */ : 0, MAKELPARAM(w, h));
    SendMessage(win.hwnd, WM_PAINT, 0, 0);
  }

  function onTitleBarPointerDown(e: PointerEvent) {
    if (win.maximized || !e.isPrimary || e.button !== 0) return;
    if ((e.target as HTMLElement).closest(".title-bar-controls")) return;
    onFocusWindow();
    isDragging = true;
    dragPointerId = e.pointerId;
    dragOffset = {
      x: e.clientX - win.x,
      y: e.clientY - win.y,
    };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  }

  function onTitleBarPointerMove(e: PointerEvent) {
    if (!isDragging || e.pointerId !== dragPointerId) return;
    const rawX = e.clientX - dragOffset.x;
    const rawY = e.clientY - dragOffset.y;
    const viewW = isMdiChild
      ? (kernel.getWindow(win.parentHwnd ?? 0)?.width ?? 600)
      : (typeof window !== "undefined" ? window.innerWidth : 1024);
    const viewH = isMdiChild
      ? (kernel.getWindow(win.parentHwnd ?? 0)?.height ?? 400)
      : (typeof window !== "undefined" ? window.innerHeight - 30 : 738);
    // Allow sliding wide windows past the left edge on small screens while keeping the title bar grabbable
    const minX = isMdiChild ? 0 : Math.min(0, -(win.width - 64));
    const maxX = Math.max(0, viewW - 64);
    const maxY = Math.max(0, viewH - 28);
    const newX = Math.max(minX, Math.min(maxX, rawX));
    const newY = Math.max(0, Math.min(maxY, rawY));
    MoveWindow(win.hwnd, newX, newY, win.width, win.height);
  }

  function onTitleBarPointerUp(e: PointerEvent) {
    if (isDragging && (dragPointerId === null || e.pointerId === dragPointerId)) {
      isDragging = false;
      dragPointerId = null;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  }

  // Resizing
  function onResizePointerDown(e: PointerEvent) {
    e.stopPropagation();
    if (win.maximized || !e.isPrimary || e.button !== 0) return;
    onFocusWindow();
    isResizing = true;
    resizePointerId = e.pointerId;
    resizeStart = {
      x: e.clientX,
      y: e.clientY,
      width: win.width,
      height: win.height,
    };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  }

  function onResizePointerMove(e: PointerEvent) {
    if (!isResizing || e.pointerId !== resizePointerId) return;
    const deltaX = e.clientX - resizeStart.x;
    const deltaY = e.clientY - resizeStart.y;
    const newWidth = Math.max(160, resizeStart.width + deltaX);
    const newHeight = Math.max(80, resizeStart.height + deltaY);
    MoveWindow(win.hwnd, win.x, win.y, newWidth, newHeight);
  }

  function onResizePointerUp(e: PointerEvent) {
    if (isResizing && (resizePointerId === null || e.pointerId === resizePointerId)) {
      isResizing = false;
      resizePointerId = null;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
  }

  let acceptsDrops = $derived(
    (win.exStyle & WS_EX_ACCEPTFILES) !== 0 || !!win.customProps?.acceptDropFiles
  );
  let isDragOver = $state(false);

  function onDragOver(e: DragEvent) {
    if (!acceptsDrops || !e.dataTransfer?.types.some((type) => type === "Files" || type === "application/win32-file")) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "copy";
    }
    isDragOver = true;
  }

  function onDragLeave(e: DragEvent) {
    if (!acceptsDrops) return;
    isDragOver = false;
  }

  async function onDrop(e: DragEvent) {
    if (!acceptsDrops || !e.dataTransfer?.types.some((type) => type === "Files" || type === "application/win32-file")) return;
    e.preventDefault();
    isDragOver = false;

    const clientRect = (e.currentTarget as HTMLElement)
      .querySelector(".client-area")!
      .getBoundingClientRect();
    const dropPoint = {
      x: Math.round(e.clientX - clientRect.left),
      y: Math.round(e.clientY - clientRect.top),
    };
    const files: DropFileInfo[] = [];

    // 1. Check if internal Win32 drag payload (e.g. from Explorer or another window)
    const win32Data = e.dataTransfer?.getData("application/win32-file");
    if (win32Data) {
      try {
        const parsed = JSON.parse(win32Data);
        files.push({
          name: parsed.name,
          size: parsed.size,
          type: parsed.type,
          content: parsed.content ?? `[Content of ${parsed.name}]`,
          isInternal: true,
          data: parsed,
        });
      } catch {}
    }

    // 2. Check if host OS files were dropped via HTML5 File API
    const droppedFiles = Array.from(e.dataTransfer?.files ?? []);
    if (droppedFiles.length > 0) {
      for (const file of droppedFiles) {
        const ext = file.name.split(".").pop()?.toUpperCase() ?? "";
        const isBinary = ["WASM", "WAD", "EXE", "DLL", "BIN", "PNG", "JPG", "JPEG", "BMP", "ICO", "DAT", "EMF", "WMF"].includes(ext);
        let content: string | Uint8Array = "";
        if (isBinary) {
          const buf = await file.arrayBuffer();
          content = new Uint8Array(buf);
        } else {
          try {
            content = await file.text();
          } catch {
            const buf = await file.arrayBuffer();
            content = new Uint8Array(buf);
          }
        }
        files.push({
          name: file.name,
          size: file.size,
          type: file.type,
          content,
          isInternal: false,
        });
      }
    }

    if (files.length > 0) {
      const hDrop: HDROP = {
        files,
        pt: dropPoint,
        hwndTarget: win.hwnd,
      };
      SendMessage(win.hwnd, WM_DROPFILES, hDrop as any, 0);
    }
  }
</script>

<svelte:window onkeydown={onWindowKeyDown} onkeyup={onWindowKeyUp} />

{#if win.visible && !win.minimized}
  <div
    class="window win32-window {kernel.theme !== 'classic' ? `theme-${kernel.theme}` : ''} {isActive ? 'active' : 'inactive'} {win.maximized ? 'maximized' : ''} {isMdiChild ? 'is-mdi-child' : ''} {isDragOver ? 'drop-target-active' : ''}"
    style={win.maximized
      ? `left: 0; top: 0; width: 100%; height: 100%; z-index: ${win.zIndex};`
      : `left: ${win.x}px; top: ${win.y}px; width: ${win.width}px; height: ${win.height}px; z-index: ${win.zIndex};`}
    style:pointer-events={win.enabled ? "auto" : "none"}
    style:clip-path={win.customProps?.clipPath || undefined}
    onpointerdown={onFocusWindow}
    ondragover={onDragOver}
    ondragleave={onDragLeave}
    ondrop={onDrop}
    role="dialog"
    tabindex="-1"
  >
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="title-bar {isActive ? '' : 'inactive'}"
      onpointerdown={onTitleBarPointerDown}
      onpointermove={onTitleBarPointerMove}
      onpointerup={onTitleBarPointerUp}
      onpointercancel={onTitleBarPointerUp}
      onlostpointercapture={onTitleBarPointerUp}
      ondblclick={onMaximizeClick}
    >
      <div class="title-bar-text">
        {win.title || "Window"}
      </div>
      <div class="title-bar-controls">
        {#if win.style & WS_MINIMIZEBOX}
          <button aria-label="Minimize" onclick={onMinimizeClick}></button>
        {/if}
        {#if win.style & WS_MAXIMIZEBOX}
          <button
            aria-label={win.maximized ? "Restore" : "Maximize"}
            onclick={onMaximizeClick}
          ></button>
        {/if}
        <button aria-label="Close" onclick={onCloseClick}></button>
      </div>
    </div>

    {#if win.hMenu}
      <MenuBar hwnd={win.hwnd} hMenu={win.hMenu} />
    {/if}

    <div
      class="window-body client-area"
      style={children.some((c) => c.className.toUpperCase() === "MDICLIENT")
        ? "margin: 0; padding: 0; display: flex; flex-direction: column; overflow: hidden;"
        : ""}
    >
      {#if win.customProps?.hasCanvas}
        <canvas
          bind:this={canvasRef}
          class="win32-client-canvas"
          style="{isMdiChild && children.length > 0 ? 'background-color: #c0c0c0 !important;' : win.customProps?.backgroundColor ? `background-color: ${win.customProps.backgroundColor} !important;` : ''} {win.customProps?.canvasStyle ?? ''}"
          width={win.customProps?.canvasWidth ?? clientCanvasWidth}
          height={win.customProps?.canvasHeight ?? clientCanvasHeight}
          onpointerdown={onCanvasPointerDown}
          onpointermove={onCanvasPointerMove}
          onpointerup={onCanvasPointerUp}
          onpointercancel={onCanvasPointerUp}
          ondblclick={onCanvasDblClick}
          oncontextmenu={(e) => e.preventDefault()}
        ></canvas>
      {/if}
      {#if win.customProps?.caret?.visible}
        <div
          class="win32-caret"
          style="position: absolute; left: {win.customProps.caret.x}px; top: {win.customProps.caret.y}px; width: {win.customProps.caret.width}px; height: {win.customProps.caret.height}px; background-color: #000; pointer-events: none; animation: win32-caret-blink 1s step-start infinite; z-index: 10;"
        ></div>
      {/if}
      {#each children as child (child.hwnd)}
        {#if child.className.toUpperCase() === "MDICLIENT"}
          <div
            class="win32-control win32-mdiclient-viewport sunken-panel"
            style="width: 100%; height: 100%; position: relative; z-index: 0; isolation: isolate; overflow: hidden; background: #808080; flex: 1;{visibleToolbarCount > 0 ? ` margin-top: ${visibleToolbarCount * 26}px;` : ''}{hasVisibleStatusBar ? ' margin-bottom: 22px;' : ''}"
          >
            {#each kernel.windows.filter((w) => w.parentHwnd === child.hwnd) as mdiChild (mdiChild.hwnd)}
              <Self window={mdiChild} isMdiChild={true} />
            {/each}
          </div>
        {:else}
          <Control window={child} />
        {/if}
      {/each}
    </div>

    {#if !win.maximized && (win.style & WS_THICKFRAME)}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="resize-handle"
        onpointerdown={onResizePointerDown}
        onpointermove={onResizePointerMove}
        onpointerup={onResizePointerUp}
        onpointercancel={onResizePointerUp}
        onlostpointercapture={onResizePointerUp}
      ></div>
    {/if}
  </div>
{/if}

<style>
  .win32-window {
    position: absolute;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    user-select: none;
    padding: 3px;
    background: silver;
    box-shadow:
      inset -1px -1px #0a0a0a,
      inset 1px 1px #dfdfdf,
      inset -2px -2px grey,
      inset 2px 2px #fff,
      2px 2px 6px rgba(0, 0, 0, 0.4);
  }

  .win32-window.maximized {
    box-shadow:
      inset -1px -1px #0a0a0a,
      inset 1px 1px #dfdfdf,
      inset -2px -2px grey,
      inset 2px 2px #fff;
  }

  .win32-window.is-mdi-child {
    box-shadow:
      inset -1px -1px #0a0a0a,
      inset 1px 1px #dfdfdf,
      inset -2px -2px grey,
      inset 2px 2px #fff;
  }

  .title-bar {
    cursor: default;
    user-select: none;
    touch-action: none;
  }

  .client-area {
    position: relative;
    z-index: 1;
    isolation: isolate;
    flex: 1;
    overflow: hidden;
    margin: 1px;
    background: #c0c0c0;
  }

  .win32-client-canvas {
    position: absolute;
    top: 0;
    left: 0;
    display: block;
    width: 100%;
    height: 100%;
    background: #ffffff;
    cursor: default;
    touch-action: none;
  }

  .inactive .title-bar,
  .title-bar.inactive {
    background: linear-gradient(90deg, grey, #b5b5b5) !important;
  }

  .inactive .title-bar .title-bar-text,
  .title-bar.inactive .title-bar-text {
    color: #c0c0c0 !important;
  }

  .resize-handle {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 14px;
    height: 14px;
    cursor: se-resize;
    touch-action: none;
    z-index: 99;
  }

  @media (pointer: coarse) {
    .title-bar {
      min-height: 32px;
      padding: 4px 6px;
    }

    .title-bar-controls {
      gap: 4px;
    }

    .title-bar-controls button {
      min-width: 26px;
      min-height: 24px;
    }

    .resize-handle {
      width: 28px;
      height: 28px;
    }
  }

  .drop-target-active {
    box-shadow: 0 0 0 2px #000080, 2px 2px 8px rgba(0, 0, 128, 0.5) !important;
  }

  @keyframes win32-caret-blink {
    0%, 100% { opacity: 1; }
    50% { opacity: 0; }
  }
</style>
