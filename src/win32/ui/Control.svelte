<script lang="ts">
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

  $effect(() => {
    if (childCanvasRef && win.customProps?.hasCanvas) {
      RegisterWindowCanvas(win.hwnd, childCanvasRef);
      SendMessage(win.hwnd, WM_PAINT, 0, 0);
    }
    return () => {
      UnregisterWindowCanvas(win.hwnd);
    };
  });

  function onCustomChildPointerDown(e: PointerEvent) {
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
  }
</style>
