import { nextTick, onScopeDispose, shallowRef } from 'vue'

interface ActionOptions {
  title: string
  message: string
  subject?: string
  confirmText?: string
  /** The way back in its own words, where "Cancel" would read like the act itself. */
  cancelText?: string
  danger?: boolean
}

interface InputOptions {
  label: string
  type: 'password' | 'text'
  required?: boolean
  readOnly?: boolean
  initial?: string
}

export interface PendingAction extends ActionOptions {
  input?: InputOptions
  finish: (value: string | null) => void
}

/** Keep each action with the view that requested it. No pending dialog survives navigation. */
export function useActionDialog() {
  const pendingAction = shallowRef<PendingAction | null>(null)
  let disposed = false

  function ask(options: ActionOptions, input?: InputOptions): Promise<string | null> {
    if (disposed || pendingAction.value) return Promise.resolve(null)
    return new Promise(resolve => {
      const request: PendingAction = {
        ...options,
        input,
        finish(value) {
          if (pendingAction.value !== request) return
          pendingAction.value = null
          // Restore focus before a subsequent step opens, and cancel if the owner closed.
          nextTick(() => resolve(disposed ? null : value))
        }
      }
      pendingAction.value = request
    })
  }

  onScopeDispose(() => {
    disposed = true
    pendingAction.value?.finish(null)
  })

  return {
    pendingAction,
    confirmAction: async (options: ActionOptions) => (await ask(options)) !== null,
    requestText: (options: ActionOptions, input: InputOptions) => ask(options, input)
  }
}
