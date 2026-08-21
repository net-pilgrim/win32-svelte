<script lang="ts">
  import type { Snippet } from "svelte";

  let {
    title,
    onClose,
    dialogClass = "",
    backdropClass = "",
    dialogStyle = "",
    dismissOnBackdrop = false,
    ariaLabel = undefined,
    children,
  }: {
    title: string;
    onClose: () => void;
    dialogClass?: string;
    backdropClass?: string;
    dialogStyle?: string;
    dismissOnBackdrop?: boolean;
    ariaLabel?: string;
    children: Snippet;
  } = $props();
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }}
/>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="modal-backdrop {backdropClass}"
  onclick={(e) => {
    if (dismissOnBackdrop && e.target === e.currentTarget) {
      onClose();
    }
  }}
>
  <div
    class="window active win32-dialog {dialogClass}"
    style={dialogStyle || undefined}
    role="dialog"
    aria-modal="true"
    aria-label={ariaLabel ?? title}
    tabindex="-1"
  >
    <div class="title-bar">
      <div class="title-bar-text">{title}</div>
      <div class="title-bar-controls">
        <button aria-label="Close" onclick={onClose}></button>
      </div>
    </div>
    {@render children()}
  </div>
</div>

<style>
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.25);
    z-index: 99999;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .win32-dialog {
    box-shadow: 3px 3px 12px rgba(0, 0, 0, 0.5);
  }
</style>
