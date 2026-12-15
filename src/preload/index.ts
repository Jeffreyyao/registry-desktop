import { contextBridge, ipcRenderer } from 'electron'
import {
  DeleteImageRequest,
  PageOptions,
  RegistryDesktopAPI,
  RegistryInput,
} from '../shared/types'

const api: RegistryDesktopAPI = {
  listRegistries: () => ipcRenderer.invoke('registry:list'),
  saveRegistry: (input: RegistryInput) => ipcRenderer.invoke('registry:save', input),
  deleteRegistry: (id: string) => ipcRenderer.invoke('registry:delete', id),
  markRegistryUsed: (id: string) => ipcRenderer.invoke('registry:markUsed', id),
  testConnection: (input: RegistryInput) => ipcRenderer.invoke('registry:testConnection', input),
  listRepositories: (registryId: string, options?: PageOptions) =>
    ipcRenderer.invoke('registry:listRepositories', registryId, options),
  pinRepository: (registryId: string, repository: string) =>
    ipcRenderer.invoke('registry:pinRepo', registryId, repository),
  unpinRepository: (registryId: string, repository: string) =>
    ipcRenderer.invoke('registry:unpinRepo', registryId, repository),
  listTags: (registryId: string, repository: string, options?: PageOptions) =>
    ipcRenderer.invoke('registry:listTags', registryId, repository, options),
  getImageDetails: (
    registryId: string,
    repository: string,
    tag: string,
    platformDigest?: string
  ) => ipcRenderer.invoke('registry:getImageDetails', registryId, repository, tag, platformDigest),
  deleteImage: (req: DeleteImageRequest) => ipcRenderer.invoke('registry:deleteImage', req),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
}

contextBridge.exposeInMainWorld('registryAPI', api)
