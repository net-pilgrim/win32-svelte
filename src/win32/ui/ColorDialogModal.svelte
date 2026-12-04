<script lang="ts">
  import { kernel } from "../kernel.svelte";
  import {
    BASIC_COLORS,
    DEFAULT_CUSTOM_COLORS,
    colorRefToHex,
    hexToColorRef,
    normalizeColor,
  } from "./color_dialog_utils";
  import type { ChooseColorResult } from "../types";
  import ModalWindow from "./ModalWindow.svelte";

  let dlg = $derived(kernel.activeColorDialog);

  let currentColorHex = $state("#000000");
  let customColors = $state<number[]>([...DEFAULT_CUSTOM_COLORS]);
  let selectedCustomIndex = $state(0);

  $effect(() => {
    if (!dlg) return;
    const initial = normalizeColor(dlg.options.color);
    currentColorHex = initial.hex;
    if (dlg.options.customColors && dlg.options.customColors.length > 0) {
      const merged = [...DEFAULT_CUSTOM_COLORS];
      for (let i = 0; i < 16 && i < dlg.options.customColors.length; i++) {
        merged[i] = dlg.options.customColors[i];
      }
      customColors = merged;
    } else {
      customColors = [...DEFAULT_CUSTOM_COLORS];
    }
    selectedCustomIndex = 0;
  });

  function reply(result: ChooseColorResult | null) {
    if (dlg) {
      dlg.resolve(result);
    }
  }

  function confirm() {
    reply({
      color: currentColorHex,
      colorRef: hexToColorRef(currentColorHex),
      customColors: [...customColors],
    });
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!dlg) return;
    if (e.key === "Escape") {
      e.preventDefault();
      reply(null);
    } else if (e.key === "Enter") {
      e.preventDefault();
      confirm();
    }
  }

  function selectBasic(hex: string) {
    currentColorHex = hex;
  }

  function selectCustom(index: number) {
    selectedCustomIndex = index;
    currentColorHex = colorRefToHex(customColors[index]);
  }

  function addToCustomColors() {
    customColors[selectedCustomIndex] = hexToColorRef(currentColorHex);
    // Move to next slot cyclically
    selectedCustomIndex = (selectedCustomIndex + 1) % 16;
  }
</script>

{#if dlg}
  <ModalWindow
    title={dlg.options.title || "Color"}
    onClose={() => reply(null)}
    dialogClass="active color-dialog-window"
    backdropClass="color-dialog-backdrop"
    dismissOnBackdrop={true}
  >

      <div class="window-body color-dialog-body">
        <div class="palette-container">
          <!-- Basic Colors -->
          <div class="section-label">Basic colors:</div>
          <div class="swatch-grid basic-grid">
            {#each BASIC_COLORS as hex}
              <button
                type="button"
                class="swatch {currentColorHex.toLowerCase() === hex.toLowerCase() ? 'selected' : ''}"
                style="background-color: {hex};"
                title={hex}
                onclick={() => selectBasic(hex)}
              ></button>
            {/each}
          </div>

          <!-- Custom Colors -->
          <div class="section-label" style="margin-top: 10px;">Custom colors:</div>
          <div class="swatch-grid custom-grid">
            {#each customColors as cref, i}
              {@const hex = colorRefToHex(cref)}
              <button
                type="button"
                class="swatch {selectedCustomIndex === i ? 'selected' : ''}"
                style="background-color: {hex};"
                title="Custom Color {i + 1}: {hex}"
                onclick={() => selectCustom(i)}
              ></button>
            {/each}
          </div>

          <!-- Custom Color Tool -->
          <div class="custom-controls field-row">
            <label for="native-color-picker">Pick / Adjust:</label>
            <input
              id="native-color-picker"
              type="color"
              class="native-picker"
              bind:value={currentColorHex}
            />
            <button type="button" class="add-custom-btn" onclick={addToCustomColors}>
              Add to Custom Colors
            </button>
          </div>
        </div>

        <!-- Preview and Actions -->
        <div class="right-pane">
          <fieldset class="preview-box">
            <legend>Color|Solid</legend>
            <div class="preview-swatch" style="background-color: {currentColorHex};"></div>
            <div class="preview-label">{currentColorHex.toUpperCase()}</div>
          </fieldset>

          <div class="action-buttons">
            <button type="button" class="default-btn" onclick={confirm}>OK</button>
            <button type="button" onclick={() => reply(null)}>Cancel</button>
          </div>
        </div>
      </div>
  </ModalWindow>
{/if}

<style>
  :global(.color-dialog-window) {
    width: 440px;
    box-shadow: 2px 2px 10px rgba(0, 0, 0, 0.5);
  }

  .color-dialog-body {
    display: flex;
    gap: 16px;
    padding: 10px;
    user-select: none;
  }

  .palette-container {
    flex: 1;
  }

  .section-label {
    font-size: 11px;
    margin-bottom: 4px;
    font-weight: bold;
  }

  .swatch-grid {
    display: grid;
    grid-template-columns: repeat(8, 22px);
    gap: 3px;
    padding: 4px;
    background: #dfdfdf;
    border: inset 2px;
  }

  .swatch {
    width: 22px;
    height: 18px;
    padding: 0;
    margin: 0;
    min-width: 0;
    border: 1px solid #808080;
    cursor: pointer;
    box-sizing: border-box;
  }

  .swatch:hover {
    outline: 1px solid #000;
  }

  .swatch.selected {
    outline: 2px solid #000;
    outline-offset: 1px;
  }

  .custom-controls {
    margin-top: 10px;
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11px;
  }

  .native-picker {
    width: 36px;
    height: 24px;
    padding: 0;
    border: inset 1px;
    cursor: pointer;
  }

  .add-custom-btn {
    font-size: 11px;
    padding: 2px 6px;
  }

  .right-pane {
    width: 110px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .preview-box {
    padding: 6px;
    text-align: center;
  }

  .preview-swatch {
    width: 100%;
    height: 50px;
    border: inset 2px;
    box-sizing: border-box;
  }

  .preview-label {
    margin-top: 6px;
    font-size: 11px;
    font-family: monospace;
    font-weight: bold;
  }

  .action-buttons {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 14px;
  }

  .action-buttons button {
    width: 100%;
    min-width: 0;
    height: 23px;
    font-size: 11px;
  }

  .default-btn {
    font-weight: bold;
  }
</style>
