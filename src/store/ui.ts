import { create } from 'zustand'
import { uid } from '../lib/utils'

export type ToastTone = 'info' | 'success' | 'warning' | 'danger'

export interface Toast {
  id: string
  message: string
  tone: ToastTone
}

interface UiState {
  toasts: Toast[]
  pushToast: (message: string, tone?: ToastTone) => void
  dismissToast: (id: string) => void
}

/** 全局轻量提示（不持久化）：让所有操作都有即时反馈 */
export const useUiStore = create<UiState>((set, get) => ({
  toasts: [],
  pushToast: (message, tone = 'info') => {
    const id = uid('toast')
    set((s) => ({ toasts: [...s.toasts, { id, message, tone }].slice(-4) }))
    window.setTimeout(() => {
      get().dismissToast(id)
    }, 2600)
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))

export const toast = (message: string, tone: ToastTone = 'info') =>
  useUiStore.getState().pushToast(message, tone)
