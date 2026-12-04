<script lang="ts">
  import { kernel } from "../kernel.svelte";
  import MessageBoxModal from "./MessageBoxModal.svelte";
  import FileDialogModal from "./FileDialogModal.svelte";
  import PrintDialogModal from "./PrintDialogModal.svelte";
  import FontDialogModal from "./FontDialogModal.svelte";
  import ColorDialogModal from "./ColorDialogModal.svelte";
</script>

{#if kernel.activeMessageBox}
  <MessageBoxModal />
{/if}

{#if kernel.activeFileDialog}
  <FileDialogModal />
{/if}

{#if kernel.activePrintDialog}
  <PrintDialogModal />
{/if}

{#if kernel.activeFontDialog}
  <FontDialogModal />
{/if}

{#if kernel.activeColorDialog}
  <ColorDialogModal />
{/if}
