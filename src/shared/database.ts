export function openDatabase(name = 'kubelab-v1') {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('labs')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
}

export async function readSnapshot<T>(db: IDBDatabase, key: string) {
  return new Promise<T | undefined>((resolve, reject) => {
    const request = db.transaction('labs').objectStore('labs').get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
