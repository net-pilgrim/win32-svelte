<script lang="ts">
  import { onMount, untrack } from "svelte";
  import type * as Monaco from "monaco-editor";
  import { SendMessage } from "../kernel.svelte";
  import {
    WM_COMMAND,
    WM_NOTIFY,
    EN_CHANGE,
    MAKEWPARAM,
    MCN_CURSORCHANGE,
    MCN_SAVE,
    MCN_RUN,
  } from "../constants";
  import type { WindowRecord, NMHDR } from "../types";
  import { loadMonaco } from "./monaco_loader";

  interface Props {
    window: WindowRecord;
  }

  let { window: win }: Props = $props();

  let containerEl = $state<HTMLDivElement | null>(null);
  let monacoApi = $state<typeof Monaco | null>(null);
  let editorInstance = $state<Monaco.editor.IStandaloneCodeEditor | null>(null);
  let loadError = $state<string | null>(null);
  let isLoading = $state(true);

  let suppressModelChange = false;
  let lastActionSeq = 0;

  let containerStyle = $derived(
    win.customProps?.dockFill
      ? `left: ${win.customProps.dockLeft ?? 0}px; top: ${win.customProps.dockTop ?? 0}px; right: ${win.customProps.dockRight ?? 0}px; bottom: ${win.customProps.dockBottom ?? 0}px; ${win.customProps?.style ?? ""}`
      : `left: ${win.x}px; top: ${win.y}px; width: ${win.width}px; height: ${win.height}px; ${win.customProps?.style ?? ""}`
  );

  onMount(() => {
    let disposed = false;
    let resizeObserver: ResizeObserver | null = null;
    let contentDisposable: Monaco.IDisposable | null = null;
    let cursorDisposable: Monaco.IDisposable | null = null;

    loadMonaco()
      .then((monaco) => {
        if (disposed || !containerEl) return;
        monacoApi = monaco;

        const cs = win.controlState ?? (win.controlState = { value: "" });
        const initialValue = cs.value ?? "";
        const initialLanguage = cs.monacoLanguage ?? win.customProps?.language ?? "plaintext";
        const initialTheme = cs.monacoTheme ?? win.customProps?.theme ?? "vs";
        const initialWordWrap = cs.monacoWordWrap ?? win.customProps?.wordWrap ?? "off";
        const initialMinimap = cs.monacoMinimap ?? win.customProps?.minimap ?? true;
        const initialFontSize = cs.monacoFontSize ?? win.customProps?.fontSize ?? 13;
        const initialReadOnly = cs.monacoReadOnly ?? win.customProps?.readOnly ?? !win.enabled;
        const initialTabSize = cs.monacoTabSize ?? win.customProps?.tabSize ?? 2;

        const editor = monaco.editor.create(containerEl, {
          value: initialValue,
          language: initialLanguage,
          theme: initialTheme,
          wordWrap: initialWordWrap,
          minimap: { enabled: initialMinimap },
          fontSize: initialFontSize,
          readOnly: initialReadOnly,
          tabSize: initialTabSize,
          automaticLayout: false,
          scrollBeyondLastLine: false,
          roundedSelection: false,
          renderWhitespace: "selection",
          fontFamily: "'Cascadia Code', 'Fira Code', Consolas, 'Courier New', monospace",
        });

        editorInstance = editor;
        isLoading = false;

        const model = editor.getModel();
        if (model) {
          cs.monacoLineCount = model.getLineCount();
        }

        // Ctrl+S / Cmd+S notifies parent Win32 window via MCN_SAVE
        editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
          if (win.parentHwnd !== null) {
            const nmhdr: NMHDR = {
              hwndFrom: win.hwnd,
              idFrom: win.menuId ?? 0,
              code: MCN_SAVE,
            };
            SendMessage(win.parentHwnd, WM_NOTIFY, win.menuId ?? 0, nmhdr as any);
          }
        });

        // F5 notifies parent Win32 window via MCN_RUN (used by Lua IDE)
        editor.addCommand(monaco.KeyCode.F5, () => {
          if (win.parentHwnd !== null) {
            const nmhdr: NMHDR = {
              hwndFrom: win.hwnd,
              idFrom: win.menuId ?? 0,
              code: MCN_RUN,
            };
            SendMessage(win.parentHwnd, WM_NOTIFY, win.menuId ?? 0, nmhdr as any);
          }
        });

        contentDisposable = editor.onDidChangeModelContent(() => {
          if (suppressModelChange) return;
          const nextValue = editor.getValue();
          if (win.controlState) {
            win.controlState.value = nextValue;
            win.controlState.monacoLineCount = editor.getModel()?.getLineCount() ?? 1;
          }
          if (win.parentHwnd !== null) {
            const cmdWParam = MAKEWPARAM(win.menuId ?? 0, EN_CHANGE);
            SendMessage(win.parentHwnd, WM_COMMAND, cmdWParam, win.hwnd);
          }
        });

        cursorDisposable = editor.onDidChangeCursorSelection((e) => {
          const pos = e.selection.getPosition();
          const modelRef = editor.getModel();
          const selLen = modelRef ? modelRef.getValueInRange(e.selection).length : 0;
          const lineCount = modelRef ? modelRef.getLineCount() : 1;

          if (win.controlState) {
            win.controlState.monacoLine = pos.lineNumber;
            win.controlState.monacoColumn = pos.column;
            win.controlState.monacoSelectionLength = selLen;
            win.controlState.monacoLineCount = lineCount;
          }

          if (win.parentHwnd !== null) {
            const nmhdr: NMHDR = {
              hwndFrom: win.hwnd,
              idFrom: win.menuId ?? 0,
              code: MCN_CURSORCHANGE,
              line: pos.lineNumber,
              column: pos.column,
              selectionLength: selLen,
              lineCount,
            };
            SendMessage(win.parentHwnd, WM_NOTIFY, win.menuId ?? 0, nmhdr as any);
          }
        });

        resizeObserver = new ResizeObserver(() => {
          editor.layout();
        });
        resizeObserver.observe(containerEl);
        editor.layout();
      })
      .catch((err) => {
        if (!disposed) {
          isLoading = false;
          loadError = err instanceof Error ? err.message : String(err);
        }
      });

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      contentDisposable?.dispose();
      cursorDisposable?.dispose();
      editorInstance?.dispose();
      editorInstance = null;
    };
  });

  // Sync external WM_SETTEXT changes into Monaco without disrupting user typing
  $effect(() => {
    const nextValue = win.controlState?.value ?? "";
    const editor = editorInstance;
    if (!editor) return;
    untrack(() => {
      if (editor.getValue() !== nextValue) {
        suppressModelChange = true;
        try {
          editor.setValue(nextValue);
          if (win.controlState) {
            win.controlState.monacoLineCount = editor.getModel()?.getLineCount() ?? 1;
          }
        } finally {
          suppressModelChange = false;
        }
      }
    });
  });

  // Sync language changes (MCM_SETLANGUAGE)
  $effect(() => {
    const lang = win.controlState?.monacoLanguage ?? "plaintext";
    const editor = editorInstance;
    const monaco = monacoApi;
    if (!editor || !monaco) return;
    untrack(() => {
      const model = editor.getModel();
      if (model && model.getLanguageId() !== lang) {
        monaco.editor.setModelLanguage(model, lang);
      }
    });
  });

  // Sync theme changes (MCM_SETTHEME)
  $effect(() => {
    const theme = win.controlState?.monacoTheme ?? "vs";
    const monaco = monacoApi;
    if (!monaco) return;
    untrack(() => {
      monaco.editor.setTheme(theme);
    });
  });

  // Sync editor options (word wrap, minimap, font size, readOnly, tabSize)
  $effect(() => {
    const wordWrap = win.controlState?.monacoWordWrap ?? "off";
    const minimap = win.controlState?.monacoMinimap ?? true;
    const fontSize = win.controlState?.monacoFontSize ?? 13;
    const readOnly = (win.controlState?.monacoReadOnly ?? false) || !win.enabled;
    const tabSize = win.controlState?.monacoTabSize ?? 2;
    const editor = editorInstance;
    if (!editor) return;
    untrack(() => {
      editor.updateOptions({
        wordWrap,
        minimap: { enabled: minimap },
        fontSize,
        readOnly,
      });
      editor.getModel()?.updateOptions({ tabSize });
    });
  });

  // Execute triggered editor commands (MCM_TRIGGERACTION / MCM_GOTOLINE / MCM_FORMATDOCUMENT)
  $effect(() => {
    const pending = win.controlState?.monacoPendingAction;
    const editor = editorInstance;
    if (!editor || !pending || pending.seq === lastActionSeq) return;
    untrack(() => {
      lastActionSeq = pending.seq;
      if (pending.id === "__win32_goto_line__") {
        const line = pending.payload?.line ?? 1;
        const col = pending.payload?.col ?? 1;
        editor.revealLineInCenter(line);
        editor.setPosition({ lineNumber: line, column: col });
        editor.focus();
      } else if (pending.id === "undo" || pending.id === "redo") {
        editor.trigger("win32-menu", pending.id, null);
        editor.focus();
      } else if (pending.id === "selectAll") {
        const model = editor.getModel();
        if (model) {
          editor.setSelection(model.getFullModelRange());
          editor.focus();
        }
      } else if (pending.id) {
        const action = editor.getAction(pending.id);
        if (action) {
          void action.run();
        } else {
          editor.trigger("win32-menu", pending.id, pending.payload ?? null);
        }
        editor.focus();
      }
    });
  });

  // Trigger layout when explicit Win32 dimensions change
  $effect(() => {
    const _w = win.width;
    const _h = win.height;
    const editor = editorInstance;
    if (!editor) return;
    untrack(() => {
      editor.layout();
    });
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="win32-control win32-monaco-container sunken-panel {win.customProps?.className ?? ''}"
  style={containerStyle}
  onkeydown={(e) => e.stopPropagation()}
  onkeyup={(e) => e.stopPropagation()}
>
  <div class="monaco-host" bind:this={containerEl}></div>
  {#if isLoading}
    <div class="monaco-loading">Loading Monaco Editor...</div>
  {:else if loadError}
    <div class="monaco-error">Failed to load Monaco Editor: {loadError}</div>
  {/if}
</div>

<style>
  .win32-monaco-container {
    position: absolute;
    box-sizing: border-box;
    padding: 0;
    margin: 0;
    overflow: hidden;
    background: #ffffff;
    user-select: text;
  }

  .monaco-host {
    width: 100%;
    height: 100%;
    position: relative;
  }

  .monaco-loading,
  .monaco-error {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: "MS Sans Serif", Tahoma, Arial, sans-serif;
    font-size: 12px;
    background: #ffffff;
    color: #333333;
    pointer-events: none;
  }

  .monaco-error {
    color: #a00000;
    padding: 12px;
    text-align: center;
  }
</style>
