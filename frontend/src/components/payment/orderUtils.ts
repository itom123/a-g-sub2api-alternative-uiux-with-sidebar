import { formatDateTime } from '@/utils/format'

/**
 * Shared utility functions for payment order display.
 * Used by AdminOrderDetail, AdminOrderTable, AdminRefundDialog, AdminOrdersView, etc.
 */

/** One mark per kind of state (ag-composition.css, badges): done, on its way or closed, waits for someone, went wrong. */
const STATUS_BADGE_MAP: Record<string, string> = {
  PENDING: 'badge-warning',
  PAID: 'badge-gray',
  RECHARGING: 'badge-gray',
  COMPLETED: 'badge-success',
  EXPIRED: 'badge-gray',
  CANCELLED: 'badge-gray',
  FAILED: 'badge-danger',
  REFUND_REQUESTED: 'badge-warning',
  REFUNDING: 'badge-gray',
  REFUND_PENDING: 'badge-warning',
  PARTIALLY_REFUNDED: 'badge-gray',
  REFUNDED: 'badge-gray',
  REFUND_FAILED: 'badge-danger',
}

const REFUNDABLE_STATUSES = ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUND_REQUESTED', 'REFUND_FAILED']

export function statusBadgeClass(status: string): string {
  return STATUS_BADGE_MAP[status] || 'badge-gray'
}

export function canRefund(status: string): boolean {
  return REFUNDABLE_STATUSES.includes(status)
}

export function formatOrderDateTime(dateStr: string): string {
  if (!dateStr) return '—'
  return formatDateTime(dateStr) || '—'
}
