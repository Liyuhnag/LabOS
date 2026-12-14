import { emptyCampaign, type Campaign } from './campaign'
import { openDatabase, readSnapshot } from './shared/database'

let sessionCampaign = emptyCampaign

export async function loadCampaign() {
  let db: IDBDatabase | undefined
  try {
    db = await openDatabase('kubelab-challenges-v1')
    const campaign = await readSnapshot<Campaign>(db, 'campaign')
    return { db, campaign: campaign ?? emptyCampaign }
  } catch {
    db?.close()
    return { db: undefined, campaign: sessionCampaign }
  }
}

export function saveCampaign(
  db: IDBDatabase | undefined,
  campaign: Campaign,
  status: (message: string) => void,
) {
  if (!db) {
    sessionCampaign = campaign
    status('仅本次会话')
    return
  }
  const tx = db.transaction('labs', 'readwrite')
  tx.objectStore('labs').put(campaign, 'campaign')
  tx.oncomplete = () => status('已本地保存')
  tx.onabort = () => status('挑战保存失败')
}
