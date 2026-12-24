/**
 * Common component types
 */

export interface Column {
  key: string
  label: string
  fullLabel?: string
  width?: number
  minWidth?: number
  mobileLayout?: 'stacked'
  /**
   * Where the field sits on a phone card (DataTable below the desktop breakpoint). Without any role a card lists every
   * field as a label/value row; once a column opts in, the card reads: selection, title and corner on one line, the
   * lead line, pairs side by side, full-width blocks, then the remaining rows and the actions.
   *   select – the row's own selection box, first on the title line
   *   title  – the row's name, left-aligned beside the selection box (label kept for screen readers only)
   *   corner – a short mark at the end of the title line (id, status)
   *   lead   – a full-width line under the title (label for screen readers only)
   *   pair   – a small figure that shares a line with its neighbours, label above
   *   block  – a full-width section, label above
   *   more   – shown once the reader opens the card
   */
  mobileRole?: 'select' | 'title' | 'corner' | 'lead' | 'pair' | 'block' | 'more'
  sortable?: boolean
  /** A column of figures in the middle of a table: its values end flush right in the width of the longest one, on the
   *  axis of the head, so digits can be compared (DataTable.vue). Phone cards are unchanged. */
  numeric?: boolean
  class?: string
  formatter?: (value: any, row: any) => string
}
