import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('versions', {
  node: () => process.versions.node,
  chrome: () => process.versions.chrome,
  electron: () => process.versions.electron,
});

contextBridge.exposeInMainWorld('api', {
  // --- CRUD ---
  getUsers: (): Promise<unknown[]> => ipcRenderer.invoke('db:getUsers'),
  addUser: (name: string, email: string): Promise<unknown> =>
    ipcRenderer.invoke('db:addUser', name, email),
  updateUser: (id: number, name: string, email: string): Promise<unknown> =>
    ipcRenderer.invoke('db:updateUser', id, name, email),
  deleteUser: (id: number): Promise<unknown> =>
    ipcRenderer.invoke('db:deleteUser', id),

  // --- メイン → レンダラー通知 ---
  onDataChanged: (callback: () => void): void => {
    ipcRenderer.on('app:data-changed', () => callback());
  },
});
