import { RegistryDesktopAPI } from '@shared/types'

declare global {
  interface Window {
    registryAPI: RegistryDesktopAPI
  }
}
