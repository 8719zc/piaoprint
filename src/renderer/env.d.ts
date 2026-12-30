/// <reference types="vite/client" />
import type { PiaoPrintBridge } from '@shared/types'

declare global {
  const __APP_VERSION__: string
  const __APP_NAME__: string

  interface Window {
    piaoprint?: PiaoPrintBridge
  }
}

export {}
