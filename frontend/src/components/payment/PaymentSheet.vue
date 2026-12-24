<template>
  <!-- A payment page outside the app (the provider sends people back to it, or it is a small window of its own): its
       frame stands in the middle of the window. -->
  <main class="pay-sheet"><slot /></main>
</template>

<style scoped>
/* Outside the app's shell the browser's 16px would rule: the page sets the body size itself. */
:root body .pay-sheet:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.pay-sheet { display: grid; align-items: center; justify-items: center; min-height: 100vh; min-height: 100dvh; padding: var(--ag-margin); }
.pay-sheet > :slotted(.ag-set) { width: 100%; max-width: 640px; }
</style>
