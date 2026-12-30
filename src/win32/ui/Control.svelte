<script lang="ts">
  import { untrack } from "svelte";
  import {
    kernel,
    SendMessage,
    PostMessage,
    getRadioGroupName,
  } from "../kernel.svelte";
  import { splitMnemonic, unescapeMnemonic } from "./mnemonic";
  import {
    WM_LBUTTONDOWN,
    WM_LBUTTONUP,
    WM_RBUTTONDOWN,
    WM_RBUTTONUP,
    WM_COMMAND,
    WM_NOTIFY,
    EN_CHANGE,
    CBN_SELCHANGE,
    LBN_SELCHANGE,
    LBN_DBLCLK,
    BS_CHECKBOX,
    BS_AUTOCHECKBOX,
    BS_RADIOBUTTON,
    BS_AUTORADIOBUTTON,
    BS_GROUPBOX,
    BST_CHECKED,
    BST_UNCHECKED,
    MAKEWPARAM,
    TCN_SELCHANGE,
    TVN_SELCHANGED,
    LVN_ITEMCHANGED,
    NM_DBLCLK,
    STATUSCLASSNAME,
    WC_TABCONTROL,
    WC_TREEVIEW,
    WC_LISTVIEW,
    WM_MOUSEMOVE,
    WM_PAINT,
    MAKELPARAM,
  } from "../constants";
  import { RegisterWindowCanvas, UnregisterWindowCanvas } from "../gdi";
  import MonacoControl from "./MonacoControl.svelte";
  import type { WindowRecord, TreeNodeItem, ListViewRow, NMHDR } from "../types";

  interface Props {
    window: WindowRecord;
  }

  let { window: win }: Props = $props();

  let childCanvasRef = $state<HTMLCanvasElement | null>(null);

  let isOwnerDrawListbox = $derived(
    win.className.toUpperCase() === "LISTBOX" && (win.style & 0x0030) !== 0
  );

  let toolbarTopOffset = $derived.by(() => {
    if (win.className.toUpperCase() !== "TOOLBARWINDOW32" || !win.parentHwnd) return win.y;
    const siblings = kernel.windows
      .filter(
        (w) => w.parentHwnd === win.parentHwnd && w.visible && w.className.toUpperCase() === "TOOLBARWINDOW32"
      )
      .sort((a, b) => a.y - b.y);
    const idx = siblings.findIndex((w) => w.hwnd === win.hwnd);
    return idx >= 0 ? idx * 26 : win.y;
  });

  let ownerDrawContentWidth = $derived.by(() => {
    const rows = win.controlState?.ownerDrawRows ?? [];
    let maxW = 0;
    for (const r of rows) {
      for (const t of r.texts) {
        const right = t.x + (t.width ?? Math.max(80, t.text.length * 7));
        if (right > maxW) maxW = right;
      }
    }
    return maxW;
  });

  function isNonWhiteBg(color?: string): boolean {
    if (!color) return false;
    const c = color.toLowerCase().replace(/\s+/g, "");
    return c !== "#ffffff" && c !== "#fff" && c !== "rgb(255,255,255)";
  }

  $effect(() => {
    if (childCanvasRef && win.customProps?.hasCanvas && !isOwnerDrawListbox) {
      RegisterWindowCanvas(win.hwnd, childCanvasRef);
      SendMessage(win.hwnd, WM_PAINT, 0, 0);
    }
    return () => {
      UnregisterWindowCanvas(win.hwnd);
    };
  });

  $effect(() => {
    if (!isOwnerDrawListbox) return;
    // Track reactive inputs that require regenerating ownerDrawRows
    const _len = win.controlState?.items?.length ?? 0;
    const _sel = win.controlState?.selectedIndex ?? -1;
    const _w = win.width;
    const _h = win.height;
    void _len; void _sel; void _w; void _h;
    untrack(() => {
      SendMessage(win.hwnd, WM_PAINT, 0, 0);
    });
  });

  function repaintSiblingOwnerDrawListboxes() {
    if (win.parentHwnd === null) return;
    for (const sib of kernel.windows) {
      if (
        sib.parentHwnd === win.parentHwnd &&
        sib.className.toUpperCase() === "LISTBOX" &&
        (sib.style & 0x0030) !== 0
      ) {
        SendMessage(sib.hwnd, WM_PAINT, 0, 0);
      }
    }
  }

  function onOwnerDrawRowClick(e: MouseEvent, idx: number) {
    e.stopPropagation();
    kernel.activeHwnd = win.hwnd;
    if (win.controlState) {
      win.controlState.selectedIndex = idx;
    }
    if (win.parentHwnd !== null) {
      const cmdWParam = MAKEWPARAM(win.menuId ?? 0, LBN_SELCHANGE);
      SendMessage(win.parentHwnd, WM_COMMAND, cmdWParam, win.hwnd);
    }
    repaintSiblingOwnerDrawListboxes();
  }

  function onOwnerDrawRowDblClick(e: MouseEvent, idx: number) {
    e.stopPropagation();
    kernel.activeHwnd = win.hwnd;
    if (win.controlState) {
      win.controlState.selectedIndex = idx;
    }
    if (win.parentHwnd !== null) {
      const cmdWParam = MAKEWPARAM(win.menuId ?? 0, LBN_DBLCLK);
      SendMessage(win.parentHwnd, WM_COMMAND, cmdWParam, win.hwnd);
    }
    repaintSiblingOwnerDrawListboxes();
  }

  function findMenuCommandLabel(hMenu: number | null | undefined, cmdId: number): string {
    if (!hMenu || !cmdId) return "";
    const rec = kernel.GetMenuRecord(hMenu);
    if (!rec) return "";
    for (const item of rec.items) {
      if (item.id === cmdId && item.text) {
        return item.text.split("\t")[0].replace(/&/g, "");
      }
      if (item.hSubMenu) {
        const sub = findMenuCommandLabel(item.hSubMenu, cmdId);
        if (sub) return sub;
      }
    }
    return "";
  }

  function getToolbarButtonLabel(btn: { idCommand: number; text?: string }): string {
    if (btn.text) return btn.text;
    const parent = win.parentHwnd ? kernel.getWindow(win.parentHwnd) : null;
    return findMenuCommandLabel(parent?.hMenu, btn.idCommand) || `#${btn.idCommand}`;
  }

  function getToolbarIconKind(label: string, iBitmap: number): string {
    const l = label.toLowerCase();
    if (l.includes("cascade")) return "cascade";
    if (l.includes("tile") && l.includes("hor")) return "tile-h";
    if (l.includes("tile") && l.includes("ver")) return "tile-v";
    if (l.includes("new window")) return "new-window";
    if (l.includes("open")) return "open";
    if (l.includes("save")) return "save";
    if (l.includes("cut")) return "cut";
    if (l.includes("copy")) return "copy";
    if (l.includes("paste")) return "paste";
    if (l.includes("replace")) return "replace";
    if (l.includes("find")) return "find";
    if (l.includes("help")) return "help";
    if (l.includes("first")) return "first";
    if (l.includes("prev")) return "prev";
    if (l.includes("next")) return "next";
    if (l.includes("last")) return "last";
    if (l.includes("new")) return "new-file";
    if (iBitmap === 1) return "cascade";
    if (iBitmap === 2) return "tile-h";
    if (iBitmap === 3) return "tile-v";
    return "new-window";
  }

  function onToolbarButtonClick(e: MouseEvent, cmdId: number) {
    e.stopPropagation();
    if (win.parentHwnd !== null && cmdId) {
      SendMessage(win.parentHwnd, WM_COMMAND, MAKEWPARAM(cmdId, 0), win.hwnd);
    }
  }

  function onCustomChildPointerDown(e: PointerEvent) {
    kernel.activeHwnd = win.hwnd;
    SendMessage(win.hwnd, WM_LBUTTONDOWN, 1, MAKELPARAM(Math.round(e.offsetX), Math.round(e.offsetY)));
  }

  function onCustomChildPointerUp(e: PointerEvent) {
    SendMessage(win.hwnd, WM_LBUTTONUP, 0, MAKELPARAM(Math.round(e.offsetX), Math.round(e.offsetY)));
  }

  function onCustomChildPointerMove(e: PointerEvent) {
    SendMessage(
      win.hwnd,
      WM_MOUSEMOVE,
      e.buttons === 1 ? 1 : 0,
      MAKELPARAM(Math.round(e.offsetX), Math.round(e.offsetY))
    );
  }

  let btnType = $derived(win.className.toUpperCase() === "BUTTON" ? (win.style & 0x0f) : -1);

  let isGroupbox = $derived(btnType === BS_GROUPBOX);
  let isCheckbox = $derived(
    btnType === BS_CHECKBOX ||
    btnType === BS_AUTOCHECKBOX ||
    btnType === 5 || // BS_3STATE
    btnType === 6    // BS_AUTO3STATE
  );
  let isRadio = $derived(btnType === BS_RADIOBUTTON || btnType === BS_AUTORADIOBUTTON);

  function onButtonPointerDown(e: PointerEvent) {
    e.stopPropagation();
    if (e.button === 0) {
      SendMessage(win.hwnd, WM_LBUTTONDOWN, 0, 0);
    } else if (e.button === 2) {
      SendMessage(win.hwnd, WM_RBUTTONDOWN, 0, 0);
    }
  }

  let lastClickTime = 0;
  function onButtonPointerUp(e: PointerEvent) {
    e.stopPropagation();
    if (e.button === 0) {
      lastClickTime = Date.now();
      SendMessage(win.hwnd, WM_LBUTTONUP, 0, 0);
    } else if (e.button === 2) {
      SendMessage(win.hwnd, WM_RBUTTONUP, 0, 0);
    }
  }

  function onButtonClick(e: MouseEvent) {
    e.stopPropagation();
    if (Date.now() - lastClickTime < 150) return;
    lastClickTime = Date.now();
    SendMessage(win.hwnd, WM_LBUTTONDOWN, 0, 0);
    SendMessage(win.hwnd, WM_LBUTTONUP, 0, 0);
  }

  function onContextMenu(e: MouseEvent) {
    e.preventDefault();
  }

  function onCheckToggle(e: Event) {
    e.stopPropagation();
    SendMessage(win.hwnd, WM_LBUTTONDOWN, 0, 0);
    SendMessage(win.hwnd, WM_LBUTTONUP, 0, 0);
  }

  function onRadioSelect(e: Event) {
    e.stopPropagation();
    SendMessage(win.hwnd, WM_LBUTTONDOWN, 0, 0);
    SendMessage(win.hwnd, WM_LBUTTONUP, 0, 0);
  }

  function onEditInput(e: Event) {
    const target = e.target as HTMLInputElement | HTMLTextAreaElement;
    if (win.controlState) {
      win.controlState.value = target.value;
    }
    if (win.parentHwnd !== null) {
      const cmdWParam = MAKEWPARAM(win.menuId ?? 0, EN_CHANGE);
      SendMessage(win.parentHwnd, WM_COMMAND, cmdWParam, win.hwnd);
    }
  }

  function onComboboxChange(e: Event) {
    const target = e.target as HTMLSelectElement;
    if (win.controlState) {
      win.controlState.selectedIndex = Number(target.value);
    }
    if (win.parentHwnd !== null) {
      const cmdWParam = MAKEWPARAM(win.menuId ?? 0, CBN_SELCHANGE);
      SendMessage(win.parentHwnd, WM_COMMAND, cmdWParam, win.hwnd);
    }
  }

  function onListboxChange(e: Event) {
    const target = e.target as HTMLSelectElement;
    if (win.controlState) {
      win.controlState.selectedIndex = Number(target.value);
    }
    if (win.parentHwnd !== null) {
      const cmdWParam = MAKEWPARAM(win.menuId ?? 0, LBN_SELCHANGE);
      SendMessage(win.parentHwnd, WM_COMMAND, cmdWParam, win.hwnd);
    }
  }

  function onListboxDblClick() {
    if (win.parentHwnd !== null) {
      const cmdWParam = MAKEWPARAM(win.menuId ?? 0, LBN_DBLCLK);
      SendMessage(win.parentHwnd, WM_COMMAND, cmdWParam, win.hwnd);
    }
  }

  function onTrackbarInput(e: Event) {
    const target = e.target as HTMLInputElement;
    const val = Number(target.value);
    if (win.controlState) {
      win.controlState.progressPos = val;
    }
    if (win.parentHwnd !== null) {
      const cmdWParam = MAKEWPARAM(win.menuId ?? 0, val);
      SendMessage(win.parentHwnd, WM_COMMAND, cmdWParam, win.hwnd);
    }
  }

  function onTabSelect(e: MouseEvent, index: number) {
    e.preventDefault();
    e.stopPropagation();
    if (win.controlState) {
      win.controlState.selectedTab = index;
    }
    if (win.parentHwnd !== null) {
      const nmhdr: NMHDR = {
        hwndFrom: win.hwnd,
        idFrom: win.menuId ?? 0,
        code: TCN_SELCHANGE,
        tabIndex: index,
      };
      SendMessage(win.parentHwnd, WM_NOTIFY, win.menuId ?? 0, nmhdr as any);
    }
  }

  function onTreeNodeSelect(e: MouseEvent, node: TreeNodeItem) {
    e.stopPropagation();
    if (win.controlState) {
      win.controlState.selectedNodeId = node.id;
    }
    if (win.parentHwnd !== null) {
      const nmhdr: NMHDR = {
        hwndFrom: win.hwnd,
        idFrom: win.menuId ?? 0,
        code: TVN_SELCHANGED,
        item: node,
        nodeId: node.id,
      };
      SendMessage(win.parentHwnd, WM_NOTIFY, win.menuId ?? 0, nmhdr as any);
    }
  }

  function onListRowClick(e: Event, row: ListViewRow, index: number) {
    e.stopPropagation();
    if (win.controlState) {
      win.controlState.selectedRowIndex = index;
      win.controlState.listRows?.forEach((r, idx) => {
        r.selected = idx === index;
      });
    }
    if (win.parentHwnd !== null) {
      const nmhdr: NMHDR = {
        hwndFrom: win.hwnd,
        idFrom: win.menuId ?? 0,
        code: LVN_ITEMCHANGED,
        itemIndex: index,
        row,
      };
      SendMessage(win.parentHwnd, WM_NOTIFY, win.menuId ?? 0, nmhdr as any);
    }
  }

  function onListRowDblClick(e: Event, row: ListViewRow, index: number) {
    e.stopPropagation();
    if (win.parentHwnd !== null) {
      const nmhdr: NMHDR = {
        hwndFrom: win.hwnd,
        idFrom: win.menuId ?? 0,
        code: NM_DBLCLK,
        itemIndex: index,
        row,
      };
      SendMessage(win.parentHwnd, WM_NOTIFY, win.menuId ?? 0, nmhdr as any);
    }
  }


  function onRowDragStart(e: DragEvent, row: ListViewRow) {
    if (!e.dataTransfer) return;
    const filePayload = {
      name: row.text,
      path: typeof row.id === "string" && row.id.includes("\\") ? row.id : undefined,
      size: row.subItems?.[0] ?? "",
      type: row.subItems?.[1] ?? "",
      modified: row.subItems?.[2] ?? "",
      icon: row.icon ?? "📄",
      content: row.content ?? `[File: ${row.text}]\nCreated/Modified: ${row.subItems?.[2] ?? "Unknown"}\nType: ${row.subItems?.[1] ?? "Document"}\nSize: ${row.subItems?.[0] ?? "Unknown"}\n\nThis file content was transferred via Win32 Shell Drag & Drop (WM_DROPFILES)!`,
    };
    e.dataTransfer.setData("application/win32-file", JSON.stringify(filePayload));
    e.dataTransfer.setData("text/plain", row.text);
    e.dataTransfer.effectAllowed = "copyMove";
  }
</script>

{#snippet mnemonic(text: string)}
  {@const m = splitMnemonic(text)}
  {#if m}{m.before}<u>{m.char}</u>{m.after}{:else}{unescapeMnemonic(text)}{/if}
{/snippet}

{#if win.visible}
  {#if win.className.toUpperCase() === "BUTTON"}
    {#if isGroupbox}
      <fieldset
        class="win32-control win32-groupbox {win.customProps?.className ?? ''}"
        style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; {win.customProps?.style ?? ''}"
      >
        <legend>{@render mnemonic(win.title)}</legend>
      </fieldset>
    {:else if isCheckbox}
      <div
        class="win32-control field-row win32-checkbox-row {win.customProps?.className ?? ''}"
        style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; {win.customProps?.style ?? ''}"
      >
        <input
          type="checkbox"
          id={"chk_" + win.hwnd}
          checked={win.controlState?.checked === BST_CHECKED}
          onchange={onCheckToggle}
          disabled={!win.enabled}
        />
        <label for={"chk_" + win.hwnd}>{@render mnemonic(win.title)}</label>
      </div>
    {:else if isRadio}
      <div
        class="win32-control field-row win32-radio-row {win.customProps?.className ?? ''}"
        style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; {win.customProps?.style ?? ''}"
      >
        <input
          type="radio"
          id={"rad_" + win.hwnd}
          name={getRadioGroupName(win)}
          checked={win.controlState?.checked === BST_CHECKED}
          onchange={onRadioSelect}
          disabled={!win.enabled}
        />
        <label for={"rad_" + win.hwnd}>{@render mnemonic(win.title)}</label>
      </div>
    {:else}
      <button
        class="win32-control win32-button {win.customProps?.className ?? ''}"
        style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; {win.customProps?.style ?? ''}"
        onpointerdown={onButtonPointerDown}
        onpointerup={onButtonPointerUp}
        onclick={onButtonClick}
        oncontextmenu={onContextMenu}
        disabled={!win.enabled}
      >
        {@render mnemonic(win.title)}
      </button>
    {/if}
  {:else if win.className.toUpperCase() === "STATIC"}
    {#if (win.style & 0x0010) === 0x0010}
      <!-- SS_ETCHEDHORZ separator line -->
      <div
        class="win32-control win32-etched-line {win.customProps?.className ?? ''}"
        style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height || 2}px; border-top: 1px solid #808080; border-bottom: 1px solid #ffffff; {win.customProps?.style ?? ''}"
      ></div>
    {:else if (win.style & 0x0003) === 0x0003}
      <!-- SS_ICON -->
      <div
        class="win32-control win32-static-icon {win.customProps?.className ?? ''}"
        style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; display: flex; align-items: center; justify-content: center; font-size: 24px; {win.customProps?.style ?? ''}"
      >
        {win.title === "IDI_APP" || win.title === "IDI_CALCULATOR" ? "🧮" :
         win.title === "IDI_INFORMATION" || win.title === "IDI_ASTERISK" ? "ℹ️" :
         win.title === "IDI_QUESTION" ? "❓" :
         win.title === "IDI_WARNING" || win.title === "IDI_EXCLAMATION" ? "⚠️" :
         win.title === "IDI_ERROR" || win.title === "IDI_HAND" ? "🛑" :
         win.title || "📁"}
      </div>
    {:else if win.customProps?.pageDataUrl}
      <!-- Print Preview Viewport -->
      <div
        class="win32-control win32-print-preview-viewport"
        style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; background: #505050; overflow: auto; display: flex; flex-direction: column; align-items: center; padding: 20px; {win.customProps?.style ?? ''}"
      >
        <div
          class="preview-paper-sheet"
          style="width: {win.customProps.scaledW}px; height: {win.customProps.scaledH}px; background: #ffffff; box-shadow: 0 4px 12px rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center;"
        >
          <img
            src={win.customProps.pageDataUrl}
            alt="Print Page Preview"
            style="width: 100%; height: 100%; display: block;"
          />
        </div>
      </div>
    {:else}
      <div
        class="win32-control win32-static {win.customProps?.className ?? ''}"
        style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; {(win.style & 0x0001) ? 'text-align: center;' : (win.style & 0x0002) ? 'text-align: right;' : ''} {win.customProps?.style ?? ''}"
      >
        {#if win.customProps?.href}
          <a
            href={win.customProps.href}
            target="_blank"
            rel="noopener noreferrer"
            class="win32-link"
            onclick={(e) => e.stopPropagation()}
          >
            {win.title}
          </a>
        {:else}
          {#if (win.style & 0x0080) !== 0}{win.title}{:else}{@render mnemonic(win.title)}{/if}
        {/if}
      </div>
    {/if}

  {:else if win.className.toUpperCase() === "SYSLINK" || win.className.toUpperCase() === "LINK"}
    <div
      class="win32-control win32-syslink {win.customProps?.className ?? ''}"
      style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; {win.customProps?.style ?? ''}"
    >
      <a
        href={win.customProps?.href || win.title}
        target="_blank"
        rel="noopener noreferrer"
        class="win32-link"
        onclick={(e) => e.stopPropagation()}
      >
        {win.customProps?.linkText || win.title}
      </a>
    </div>

  {:else if win.className.toUpperCase() === "EDIT"}
    {#if win.style & 0x0004}
      <!-- ES_MULTILINE -->
      <textarea
        class="win32-control win32-edit {win.customProps?.className ?? ''}"
        style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; {win.customProps?.style ?? ''}"
        value={win.controlState?.value ?? ""}
        oninput={onEditInput}
        disabled={!win.enabled}
      ></textarea>
    {:else}
      <input
        type="text"
        class="win32-control win32-edit {win.customProps?.className ?? ''}"
        style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; {win.customProps?.style ?? ''}"
        value={win.controlState?.value ?? ""}
        oninput={onEditInput}
        disabled={!win.enabled}
      />
    {/if}
  {:else if win.className.toUpperCase() === "COMBOBOX"}
    <select
      class="win32-control win32-combobox {win.customProps?.className ?? ''}"
      style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height > 28 ? 22 : win.height}px; {win.customProps?.style ?? ''}"
      onchange={onComboboxChange}
      disabled={!win.enabled}
    >
      {#each win.controlState?.items ?? [] as item, i}
        <option value={i} selected={win.controlState?.selectedIndex === i}>{item}</option>
      {/each}
    </select>
  {:else if win.className.toUpperCase() === "LISTBOX" && (win.style & 0x0030) === 0}
    <select
      size={win.customProps?.size ?? 6}
      class="win32-control win32-listbox {win.customProps?.className ?? ''}"
      style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; overflow-y: auto; {win.customProps?.style ?? ''}"
      onchange={onListboxChange}
      ondblclick={onListboxDblClick}
      disabled={!win.enabled}
    >
      {#each win.controlState?.items ?? [] as item, i}
        <option value={i} selected={win.controlState?.selectedIndex === i}>{item}</option>
      {/each}
    </select>
  {:else if win.className.toUpperCase() === "LISTBOX" && (win.style & 0x0030) !== 0}
    <!-- Owner-Draw LISTBOX rendered as native Svelte DOM + 98.css (no canvas) -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="win32-control sunken-panel win32-ownerdraw-listbox {win.customProps?.className ?? ''}"
      style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; {win.customProps?.style ?? ''}"
      role="listbox"
      tabindex="0"
    >
      {#each win.controlState?.ownerDrawRows ?? [] as row (row.index)}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <div
          class="win32-od-row {row.selected ? 'selected' : ''}"
          style="height: {row.height}px; min-width: {Math.max(win.width - 4, ownerDrawContentWidth)}px;"
          role="option"
          aria-selected={row.selected}
          tabindex="-1"
          onclick={(e) => onOwnerDrawRowClick(e, row.index)}
          ondblclick={(e) => onOwnerDrawRowDblClick(e, row.index)}
        >
          {#if isNonWhiteBg(row.bgColor)}
            <div
              class="win32-od-bg"
              style="left: {Math.max(0, row.bgLeft ?? 0)}px; background: {row.bgColor};"
            ></div>
          {/if}
          {#if row.lines.length > 0}
            <svg class="win32-od-lines" width="100%" height={row.height}>
              {#each row.lines as ln}
                <line
                  x1={ln.x1 + 0.5}
                  y1={ln.y1}
                  x2={ln.x2 + 0.5}
                  y2={ln.y2}
                  stroke="#808080"
                  stroke-width="1"
                  stroke-dasharray="1,1"
                />
              {/each}
            </svg>
          {/if}
          {#each row.icons as ic}
            <span
              class="win32-od-icon"
              style="left: {ic.x}px; top: {Math.max(0, Math.floor((row.height - 13) / 2))}px; width: {ic.width}px; height: 13px;"
            >
              {#if ic.imageIndex === 4 || ic.imageIndex === 6 || ic.imageIndex === 7}
                <!-- Open Win98 folder -->
                <svg viewBox="0 0 16 13" width="16" height="13">
                  <path d="M1 2h5l1.5 1.5H13v2H3.5L1 11V2z" fill="#e6c229" stroke="#806000" stroke-width="0.9"/>
                  <path d="M3.5 5.5H15L13 11.5H1.5L3.5 5.5z" fill="#ffff80" stroke="#806000" stroke-width="0.9"/>
                </svg>
              {:else if ic.imageIndex === 3 || ic.imageIndex === 5 || ic.imageIndex === 8 || ic.imageIndex === 9}
                <!-- Closed Win98 folder -->
                <svg viewBox="0 0 16 13" width="16" height="13">
                  <path d="M1 2.5h5l1.5 1.5H14.5v7.5H1V2.5z" fill="#f7da54" stroke="#806000" stroke-width="0.9"/>
                  <path d="M1.5 4.5h12.5" stroke="#fff9c4" stroke-width="0.9"/>
                  {#if ic.imageIndex === 8}
                    <path d="M8 9.5V6M6 7.5L8 5.5l2 2" fill="none" stroke="#000080" stroke-width="1.2"/>
                  {:else if ic.imageIndex === 5}
                    <path d="M8 6v4M6 8h4" stroke="#000" stroke-width="1"/>
                  {/if}
                </svg>
              {:else if ic.imageIndex === 2}
                <!-- Win98 executable window icon -->
                <svg viewBox="0 0 16 13" width="16" height="13">
                  <rect x="2" y="1" width="12" height="11" fill="#ffffff" stroke="#404040" stroke-width="1"/>
                  <rect x="2.5" y="1.5" width="11" height="2.5" fill="#000080"/>
                  <rect x="4" y="6" width="8" height="1" fill="#808080"/>
                  <rect x="4" y="8" width="5" height="1" fill="#808080"/>
                </svg>
              {:else if ic.imageIndex === 1}
                <!-- Win98 document icon -->
                <svg viewBox="0 0 16 13" width="16" height="13">
                  <path d="M3 1h7l3 3v8H3V1z" fill="#ffffff" stroke="#404040" stroke-width="0.9"/>
                  <path d="M10 1v3h3" fill="#dfdfdf" stroke="#404040" stroke-width="0.8"/>
                  <path d="M5 5.5h6M5 7.5h6M5 9.5h4" stroke="#000080" stroke-width="0.9"/>
                </svg>
              {:else}
                <!-- Generic Win98 file icon -->
                <svg viewBox="0 0 16 13" width="16" height="13">
                  <path d="M3 1h7l3 3v8H3V1z" fill="#ffffff" stroke="#404040" stroke-width="0.9"/>
                  <path d="M10 1v3h3" fill="#dfdfdf" stroke="#404040" stroke-width="0.8"/>
                </svg>
              {/if}
            </span>
          {/each}
          {#each row.texts as t}
            <span
              class="win32-od-text"
              style="left: {t.x}px; line-height: {row.height}px; color: {t.color}; {t.width ? `width: ${t.width}px;` : ''} {t.align ? `text-align: ${t.align};` : ''}"
            >{t.text}</span>
          {/each}
        </div>
      {/each}
    </div>
  {:else if win.className.toUpperCase() === "SYSHEADER32"}
    <div
      class="win32-control win32-header {win.customProps?.className ?? ''}"
      style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height || 20}px; {win.customProps?.style ?? ''}"
    >
      {#each win.controlState?.headerColumns ?? [] as col}
        {#if col.width > 0}
          <div
            class="win32-header-col"
            style="width: {col.width}px; {(col.fmt ?? 0) & 1 ? 'justify-content: flex-end;' : ''}"
          >{col.text}</div>
        {/if}
      {/each}
      <div class="win32-header-col win32-header-filler"></div>
    </div>
  {:else if win.className.toUpperCase() === "TOOLBARWINDOW32"}
    <div
      class="win32-control win32-toolbar {win.customProps?.className ?? ''}"
      style="left: 0; right: 0; top: {toolbarTopOffset}px; height: 26px; width: auto; {win.customProps?.style ?? ''}"
      role="toolbar"
    >
      {#each win.controlState?.toolbarButtons ?? [] as btn}
        {#if (btn.fsStyle & 0x01) !== 0}
          <div class="win32-tb-sep"></div>
        {:else}
          {@const label = getToolbarButtonLabel(btn)}
          {@const isDisabled = btn.fsState !== undefined && (btn.fsState & 0x04) === 0}
          <button
            type="button"
            class="win32-tb-btn {btn.text ? '' : 'win32-tb-icon-only'}"
            title={label}
            disabled={isDisabled}
            onclick={(e) => !isDisabled && onToolbarButtonClick(e, btn.idCommand)}
          >
            {#if btn.text}
              <svg viewBox="0 0 16 13" width="14" height="12" class="win32-tb-icon">
                {#if btn.text.includes(":")}
                  <rect x="1" y="3" width="14" height="7" rx="1" fill="#dfdfdf" stroke="#404040" stroke-width="1"/>
                  <rect x="11" y="5.5" width="2" height="2" fill="#008000"/>
                {:else}
                  <path d="M1 2.5h5l1.5 1.5H14.5v7.5H1V2.5z" fill="#f7da54" stroke="#806000" stroke-width="0.9"/>
                {/if}
              </svg>
              <span>{btn.text}</span>
            {:else}
              {@const kind = getToolbarIconKind(label, btn.iBitmap)}
              <svg viewBox="0 0 16 15" width="16" height="15" class="win32-tb-icon" aria-label={label}>
                {#if kind === "cascade"}
                  <rect x="1" y="1" width="9" height="8" fill="#ffffff" stroke="#404040" stroke-width="1"/>
                  <rect x="1.5" y="1.5" width="8" height="2" fill="#000080"/>
                  <rect x="6" y="5" width="9" height="8" fill="#ffffff" stroke="#404040" stroke-width="1"/>
                  <rect x="6.5" y="5.5" width="8" height="2" fill="#000080"/>
                {:else if kind === "tile-h"}
                  <rect x="1" y="1" width="14" height="6" fill="#ffffff" stroke="#404040" stroke-width="1"/>
                  <rect x="1.5" y="1.5" width="13" height="2" fill="#000080"/>
                  <rect x="1" y="8" width="14" height="6" fill="#ffffff" stroke="#404040" stroke-width="1"/>
                  <rect x="1.5" y="8.5" width="13" height="2" fill="#000080"/>
                {:else if kind === "tile-v"}
                  <rect x="1" y="1" width="6.5" height="13" fill="#ffffff" stroke="#404040" stroke-width="1"/>
                  <rect x="1.5" y="1.5" width="5.5" height="2" fill="#000080"/>
                  <rect x="8.5" y="1" width="6.5" height="13" fill="#ffffff" stroke="#404040" stroke-width="1"/>
                  <rect x="9" y="1.5" width="5.5" height="2" fill="#000080"/>
                {:else if kind === "new-file"}
                  <path d="M3 1h7l3 3v10H3V1z" fill="#ffffff" stroke="#404040" stroke-width="1"/>
                  <path d="M10 1v3h3" fill="#dfdfdf" stroke="#404040" stroke-width="0.9"/>
                {:else if kind === "open"}
                  <path d="M1 3h5l1.5 1.5H13v2H3.5L1 12V3z" fill="#e6c229" stroke="#806000" stroke-width="0.9"/>
                  <path d="M3.5 6.5H15L13 12.5H1.5L3.5 6.5z" fill="#ffff80" stroke="#806000" stroke-width="0.9"/>
                {:else if kind === "save"}
                  <rect x="2" y="1" width="12" height="13" fill="#4060a0" stroke="#202040" stroke-width="1"/>
                  <rect x="4" y="1.5" width="7" height="4.5" fill="#dfdfdf" stroke="#404040" stroke-width="0.8"/>
                  <rect x="9" y="2.2" width="1.5" height="3" fill="#404040"/>
                  <rect x="4" y="8" width="8" height="5.5" fill="#ffffff" stroke="#404040" stroke-width="0.8"/>
                {:else if kind === "cut"}
                  <circle cx="4.5" cy="11.5" r="2" fill="none" stroke="#000080" stroke-width="1.2"/>
                  <circle cx="11.5" cy="11.5" r="2" fill="none" stroke="#000080" stroke-width="1.2"/>
                  <path d="M5.5 9.8L11.5 2M10.5 9.8L4.5 2" stroke="#404040" stroke-width="1.2"/>
                {:else if kind === "copy"}
                  <path d="M2 1h6l2 2v7H2V1z" fill="#ffffff" stroke="#404040" stroke-width="0.9"/>
                  <path d="M6 4h6l2 2v8H6V4z" fill="#ffffff" stroke="#000080" stroke-width="0.9"/>
                  <path d="M8 8h4M8 10.5h4" stroke="#808080" stroke-width="0.9"/>
                {:else if kind === "paste"}
                  <rect x="2" y="2.5" width="9" height="11" rx="1" fill="#c09040" stroke="#604010" stroke-width="0.9"/>
                  <rect x="4.5" y="1" width="4" height="2.2" fill="#808080" stroke="#404040" stroke-width="0.8"/>
                  <rect x="6" y="5" width="8" height="8.5" fill="#ffffff" stroke="#000080" stroke-width="0.9"/>
                  <path d="M7.5 7.5h5M7.5 9.5h5M7.5 11.5h3" stroke="#808080" stroke-width="0.9"/>
                {:else if kind === "find"}
                  <circle cx="6.5" cy="6.5" r="4" fill="#d8f0ff" stroke="#000080" stroke-width="1.2"/>
                  <path d="M9.5 9.5L14 14" stroke="#404040" stroke-width="1.8" stroke-linecap="round"/>
                {:else if kind === "replace"}
                  <circle cx="5.5" cy="5.5" r="3.2" fill="#d8f0ff" stroke="#000080" stroke-width="1.1"/>
                  <path d="M8 8l3 3" stroke="#404040" stroke-width="1.5"/>
                  <path d="M10 3h4v4M14 3l-3.5 3.5" fill="none" stroke="#008000" stroke-width="1.1"/>
                {:else if kind === "help"}
                  <circle cx="8" cy="7.5" r="6" fill="#ffffc0" stroke="#000080" stroke-width="1"/>
                  <text x="8" y="11" text-anchor="middle" font-size="10" font-weight="bold" fill="#000080">?</text>
                {:else if kind === "first"}
                  <path d="M4 3v9M12 3L6 7.5 12 12V3z" fill="#000080" stroke="#000080" stroke-width="1"/>
                {:else if kind === "prev"}
                  <path d="M11 3L5 7.5 11 12V3z" fill="#000080"/>
                {:else if kind === "next"}
                  <path d="M5 3l6 4.5L5 12V3z" fill="#000080"/>
                {:else if kind === "last"}
                  <path d="M12 3v9M4 3l6 4.5L4 12V3z" fill="#000080" stroke="#000080" stroke-width="1"/>
                {:else}
                  <rect x="2" y="2" width="12" height="11" fill="#ffffff" stroke="#404040" stroke-width="1"/>
                  <rect x="2.5" y="2.5" width="11" height="2.5" fill="#000080"/>
                  <path d="M8 6.5v4M6 8.5h4" stroke="#008000" stroke-width="1.2"/>
                {/if}
              </svg>
            {/if}
          </button>
        {/if}
      {/each}
    </div>
  {:else if win.className.toUpperCase() === "PROGRESS" || win.className.toUpperCase() === "MSCTLS_PROGRESS32"}
    <div
      class="win32-control progress-indicator segmented {win.customProps?.className ?? ''}"
      style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; {win.customProps?.style ?? ''}"
    >
      <span
        class="progress-indicator-bar"
        style="width: {win.controlState?.progressPos ?? 0}%;"
      ></span>
    </div>
  {:else if win.className.toUpperCase() === "TRACKBAR" || win.className.toUpperCase() === "MSCTLS_TRACKBAR32"}
    <input
      type="range"
      class="win32-control win32-trackbar {win.customProps?.className ?? ''}"
      style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; {win.customProps?.style ?? ''}"
      min={win.controlState?.rangeMin ?? 0}
      max={win.controlState?.rangeMax ?? 100}
      value={win.controlState?.progressPos ?? 50}
      oninput={onTrackbarInput}
      disabled={!win.enabled}
    />
  {:else if win.className.toUpperCase() === "STATUSBAR" || win.className.toUpperCase() === "MSCTLS_STATUSBAR32"}
    <div
      class="win32-control status-bar win32-statusbar {win.customProps?.className ?? ''}"
      style={(win.width === 0 && win.height === 0) || (win.x === 0 && win.y === 0) ? `left: 0; right: 0; bottom: 0; top: auto; height: 22px; width: auto; ${win.customProps?.style ?? ''}` : `left: ${win.x}px; top: ${win.y}px; width: ${win.width}px; height: ${win.height}px; ${win.customProps?.style ?? ''}`}
    >
      {#each win.controlState?.statusParts ?? [{ text: win.title || "Ready" }] as part}
        <p
          class="status-bar-field"
          style={part.width ? `flex-grow: 0; width: ${part.width}px; min-width: ${part.width}px;` : "flex-grow: 1;"}
        >
          {part.text}
        </p>
      {/each}
    </div>
  {:else if win.className.toUpperCase() === "TABCONTROL" || win.className.toUpperCase() === "SYSTABCONTROL32"}
    <div
      class="win32-control win32-tabcontrol-container {win.customProps?.className ?? ''}"
      style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; {win.customProps?.style ?? ''}"
    >
      <menu role="tablist">
        {#each win.controlState?.tabs ?? [] as tab, i}
          <li role="tab" aria-selected={win.controlState?.selectedTab === i}>
            <a href="#tab" onclick={(e) => onTabSelect(e, i)}>{tab.text}</a>
          </li>
        {/each}
      </menu>
    </div>
  {:else if win.className.toUpperCase() === "TREEVIEW" || win.className.toUpperCase() === "SYSTREEVIEW32"}
    <ul
      class="win32-control tree-view {win.customProps?.className ?? ''}"
      style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; overflow: auto; {win.customProps?.style ?? ''}"
    >
      {#each win.controlState?.treeNodes ?? [] as node}
        <li>
          {#if node.children && node.children.length > 0}
            <details open={node.expanded ?? true}>
              <summary onclick={(e) => e.stopPropagation()}>
                <a
                  href="#node"
                  class={win.controlState?.selectedNodeId === node.id ? "selected-tree-node" : ""}
                  onclick={(e) => onTreeNodeSelect(e, node)}
                >
                  {node.icon ? node.icon + " " : ""}{node.text}
                </a>
              </summary>
              {@render renderTreeNodes(node.children)}
            </details>
          {:else}
            <a
              href="#node"
              class={win.controlState?.selectedNodeId === node.id ? "selected-tree-node" : ""}
              onclick={(e) => onTreeNodeSelect(e, node)}
            >
              {node.icon ? node.icon + " " : ""}{node.text}
            </a>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if win.className.toUpperCase() === "LISTVIEW" || win.className.toUpperCase() === "SYSLISTVIEW32"}
    <div
      class="win32-control sunken-panel win32-listview-container {win.customProps?.className ?? ''}"
      style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; overflow: auto; {win.customProps?.style ?? ''}"
    >
      <table class="interactive win32-listview-table">
        <thead>
          <tr>
            {#each win.controlState?.listColumns ?? [] as col}
              <th style={col.width ? `width: ${col.width}px; min-width: ${col.width}px;` : ""}>
                {col.text}
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each win.controlState?.listRows ?? [] as row, rIdx}
            <tr
              class={row.selected || win.controlState?.selectedRowIndex === rIdx ? "highlighted" : ""}
              draggable="true"
              role="option"
              aria-selected={row.selected || win.controlState?.selectedRowIndex === rIdx}
              tabindex="0"
              ondragstart={(e) => onRowDragStart(e, row)}
              onclick={(e) => onListRowClick(e, row, rIdx)}
              ondblclick={(e) => onListRowDblClick(e, row, rIdx)}
              onkeydown={(e) => { if (e.key === " ") { e.preventDefault(); onListRowClick(e, row, rIdx); } else if (e.key === "Enter") { e.preventDefault(); onListRowDblClick(e, row, rIdx); } }}
            >
              <td>
                {row.icon ? row.icon + " " : ""}{row.text}
              </td>
              {#each row.subItems ?? [] as sub}
                <td>{sub}</td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if win.className.toUpperCase() === "MONACO_EDIT" || win.className.toUpperCase() === "MONACO"}
    <MonacoControl window={win} />
  {:else}
    <!-- Custom / User-registered child window class (e.g. Petzold Checker3 / Checker4) -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="win32-control win32-custom-child {win.customProps?.className ?? ''}"
      style="left: {win.x}px; top: {win.y}px; width: {win.width}px; height: {win.height}px; position: absolute; box-sizing: border-box; overflow: hidden; {win.customProps?.style ?? ''}"
      onpointerdown={onCustomChildPointerDown}
      onpointerup={onCustomChildPointerUp}
      onpointermove={onCustomChildPointerMove}
    >
      {#if win.customProps?.hasCanvas}
        <canvas
          bind:this={childCanvasRef}
          class="win32-child-canvas"
          style="width: 100%; height: 100%; display: block;"
          width={win.width}
          height={win.height}
        ></canvas>
      {/if}
    </div>
  {/if}
{/if}

{#snippet renderTreeNodes(nodes: TreeNodeItem[])}
  <ul>
    {#each nodes as node}
      <li>
        {#if node.children && node.children.length > 0}
          <details open={node.expanded ?? true}>
            <summary onclick={(e) => e.stopPropagation()}>
              <a
                href="#node"
                class={win.controlState?.selectedNodeId === node.id ? "selected-tree-node" : ""}
                onclick={(e) => onTreeNodeSelect(e, node)}
              >
                {node.icon ? node.icon + " " : ""}{node.text}
              </a>
            </summary>
            {@render renderTreeNodes(node.children)}
          </details>
        {:else}
          <a
            href="#node"
            class={win.controlState?.selectedNodeId === node.id ? "selected-tree-node" : ""}
            onclick={(e) => onTreeNodeSelect(e, node)}
          >
            {node.icon ? node.icon + " " : ""}{node.text}
          </a>
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<style>
  .win32-control {
    position: absolute;
    box-sizing: border-box;
    font-family: "MS Sans Serif", "Pixelated MS Sans Serif", Arial, sans-serif;
    font-size: 11px;
    user-select: none;
  }

  .win32-static {
    display: flex;
    align-items: center;
    overflow: hidden;
    white-space: pre-wrap;
    color: #000;
  }

  .win32-syslink {
    display: flex;
    align-items: center;
    font-size: 11px;
    user-select: text;
  }

  :global(.win32-link) {
    color: #0000ee !important;
    text-decoration: underline !important;
    cursor: pointer !important;
  }

  :global(.win32-link:hover) {
    color: #000080 !important;
  }

  :global(.win32-link:active) {
    color: #ff0000 !important;
  }

  .win32-button {
    min-width: unset;
    min-height: unset;
    padding: 0 2px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    line-height: 1;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: clip;
    box-sizing: border-box;
  }

  .win32-checkbox-row,
  .win32-radio-row {
    display: inline-flex;
    align-items: center;
    margin: 0;
    padding: 0;
    white-space: nowrap;
    overflow: visible;
  }

  .win32-checkbox-row label,
  .win32-radio-row label {
    font-size: 11px;
    cursor: default;
  }

  .win32-groupbox {
    margin: 0;
    pointer-events: none;
  }

  .win32-groupbox legend {
    font-weight: bold;
    padding: 0 4px;
  }

  .win32-edit {
    user-select: text;
    font-family: "Courier New", monospace, sans-serif;
    font-size: 12px;
  }

  :global(.win32-led) {
    background: #000 !important;
    color: #ff0000 !important;
    font-family: "Courier New", monospace !important;
    font-weight: bold !important;
    font-size: 15px !important;
    letter-spacing: 2px !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    border: 1px inset #808080 !important;
  }

  :global(.mine-cell) {
    min-width: unset !important;
    min-height: unset !important;
    padding: 0 !important;
    font-size: 11px !important;
    font-weight: bold !important;
    line-height: 1 !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
  }

  :global(.mine-cell-revealed) {
    background: #bdbdbd !important;
    border: 1px solid #7b7b7b !important;
    box-shadow: none !important;
    cursor: default !important;
  }

  :global(.mine-cell-boom) {
    background: #ff0000 !important;
    border: 1px solid #7b7b7b !important;
    box-shadow: none !important;
  }

  :global(.smiley-button) {
    min-width: 26px !important;
    min-height: 26px !important;
    padding: 0 !important;
    font-size: 16px !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
  }

  .selected-tree-node {
    background-color: var(--dialog-blue, #000080) !important;
    color: #fff !important;
    outline: 1px dotted #ff0;
  }

  .win32-listbox {
    position: absolute;
    box-sizing: border-box;
    background: #ffffff;
    font-family: inherit;
    font-size: 11px;
    padding: 0;
  }

  .win32-tabcontrol-container {
    display: flex;
    flex-direction: column;
  }

  .win32-tabcontrol-container menu[role="tablist"] {
    margin-bottom: 0;
  }

  .win32-listview-container {
    background: #fff;
    box-sizing: border-box;
  }

  .win32-listview-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11px;
  }

  .win32-listview-table th {
    text-align: left;
    white-space: nowrap;
    user-select: none;
  }

  .win32-listview-table td {
    padding: 2px 4px;
    white-space: nowrap;
  }

  .win32-statusbar {
    margin: 0;
    align-items: center;
    background: var(--surface, #c0c0c0);
    z-index: 2;
  }

  .win32-ownerdraw-listbox {
    background: #ffffff;
    overflow: auto;
    box-sizing: border-box;
    padding: 1px 0;
    font-family: "MS Sans Serif", "Pixelated MS Sans Serif", Tahoma, Arial, sans-serif;
    font-size: 11px;
    color: #000000;
  }

  .win32-od-row {
    position: relative;
    width: 100%;
    cursor: default;
    user-select: none;
    box-sizing: border-box;
  }

  .win32-od-bg {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    pointer-events: none;
  }

  .win32-od-lines {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
    overflow: visible;
  }

  .win32-od-icon {
    position: absolute;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }

  .win32-od-text {
    position: absolute;
    top: 0;
    bottom: 0;
    display: block;
    white-space: pre;
    overflow: hidden;
    text-overflow: ellipsis;
    font-family: "MS Sans Serif", "Pixelated MS Sans Serif", Tahoma, Arial, sans-serif;
    font-size: 11px;
    pointer-events: none;
  }

  .win32-header {
    display: flex;
    align-items: stretch;
    background: #c0c0c0;
    overflow: hidden;
    box-sizing: border-box;
    border-bottom: 1px solid #808080;
  }

  .win32-header-col {
    display: flex;
    align-items: center;
    padding: 0 5px;
    font-family: "MS Sans Serif", "Pixelated MS Sans Serif", Tahoma, Arial, sans-serif;
    font-size: 11px;
    color: #000000;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex-shrink: 0;
    box-sizing: border-box;
    background: #c0c0c0;
    box-shadow:
      inset -1px -1px #0a0a0a,
      inset 1px 1px #ffffff,
      inset -2px -2px #808080,
      inset 2px 2px #dfdfdf;
  }

  .win32-header-filler {
    flex: 1;
    min-width: 0;
  }

  .win32-toolbar {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 1px 4px;
    background: #c0c0c0;
    border-bottom: 1px solid #808080;
    box-shadow: inset 0 1px 0 #ffffff;
    box-sizing: border-box;
    overflow: hidden;
    z-index: 2;
  }

  .win32-tb-sep {
    width: 2px;
    height: 18px;
    margin: 0 3px;
    border-left: 1px solid #808080;
    border-right: 1px solid #ffffff;
    flex-shrink: 0;
  }

  .win32-tb-btn {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 21px;
    min-width: unset;
    min-height: unset;
    padding: 0 6px;
    margin: 0;
    background: transparent;
    border: 1px solid transparent;
    box-shadow: none;
    border-radius: 0;
    font-family: "MS Sans Serif", "Pixelated MS Sans Serif", Tahoma, Arial, sans-serif;
    font-size: 11px;
    color: #000000;
    cursor: default;
    white-space: nowrap;
  }

  .win32-tb-btn.win32-tb-icon-only {
    padding: 0 3px;
  }

  .win32-tb-btn:disabled {
    opacity: 0.4;
    box-shadow: none !important;
  }

  .win32-tb-btn:not(:disabled):hover {
    box-shadow:
      inset -1px -1px #0a0a0a,
      inset 1px 1px #ffffff,
      inset -2px -2px #808080,
      inset 2px 2px #dfdfdf;
  }

  .win32-tb-btn:not(:disabled):active {
    box-shadow:
      inset -1px -1px #ffffff,
      inset 1px 1px #0a0a0a,
      inset -2px -2px #dfdfdf,
      inset 2px 2px #808080;
  }

  .win32-tb-icon {
    flex-shrink: 0;
  }
</style>
