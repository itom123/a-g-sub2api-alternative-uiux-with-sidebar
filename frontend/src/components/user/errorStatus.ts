/** A failed request's status as a mark and its number: crossed where the service failed, a warning where it must wait. */
export function statusMark(code: number): 'badge-danger' | 'badge-warning' | 'badge-gray' {
  if (code >= 500) return 'badge-danger'
  if (code === 429) return 'badge-warning'
  return 'badge-gray'
}
