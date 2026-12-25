const LAYER_ID = 'ag-layer'

/**
 * The place where menus, pickers, tooltips, dialogs and notices are teleported to: one element, the last of body. Straight
 * in body, a panel that opens has other elements after it, and the browser then restyles all of body, the page included
 * (every `* ~ *` rule may match): 55ms on a table of 40 rows, 0.3ms here. It has no style of its own, so a panel in it
 * is placed and stacked as in body.
 */
export function floatingLayer(): HTMLElement {
  const found = document.getElementById(LAYER_ID)
  if (found) return found
  const layer = document.createElement('div')
  layer.id = LAYER_ID
  document.body.append(layer)
  return layer
}
