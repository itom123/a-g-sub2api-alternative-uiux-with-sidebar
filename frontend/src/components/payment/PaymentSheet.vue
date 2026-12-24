<template>
  <!-- A payment page outside the app (the provider sends people back to it, or it is a small window of its own): its
       sheet (.ag-sheet.pay-card) stands in the middle of the window. -->
  <main class="pay-sheet"><slot /></main>
</template>

<style scoped>
/* Outside the app's shell the browser's 16px would rule: the page sets the body size itself. */
:root body .pay-sheet:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.pay-sheet { display: grid; align-items: center; justify-items: center; min-height: 100vh; min-height: 100dvh; padding: var(--ag-margin); }
/* In a low window the state gives way, so the longest receipt and its buttons stand whole under it. */
:root body .pay-sheet :deep(.pay-state):not(#ag) { min-height: clamp(calc(var(--ag-space-05) * 14), 100dvh - calc(var(--ag-space-05) * 29), calc(var(--ag-space-05) * 27)); }
</style>
