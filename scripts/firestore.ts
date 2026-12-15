// The few Firestore calls of the picks script, with a service account (it passes the rules,
// so its key is a secret: GitHub secret or a git-ignored file, never in the repo or a log).
import { createSign } from 'node:crypto'

interface ServiceAccount {
  client_email: string
  private_key: string
  project_id: string
}
interface Doc {
  name: string
  fields?: Record<string, { stringValue?: string; booleanValue?: boolean; nullValue?: null }>
}

const b64 = (x: string | Buffer) => Buffer.from(x).toString('base64url')

export function signedJwt(account: ServiceAccount, nowSeconds: number): string {
  const body = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({
    iss: account.client_email, scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token', iat: nowSeconds, exp: nowSeconds + 3600,
  }))}`
  return `${body}.${createSign('RSA-SHA256').update(body).sign(account.private_key).toString('base64url')}`
}

export async function openFirestore(keyJson: string) {
  const account = JSON.parse(keyJson) as ServiceAccount
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signedJwt(account, Math.floor(Date.now() / 1000)),
    }),
  })
  if (!res.ok) throw new Error(`Google sign-in ${res.status}`)
  const { access_token } = (await res.json()) as { access_token: string }
  const root = `https://firestore.googleapis.com/v1/projects/${account.project_id}/databases/(default)/documents`
  const call = async <T>(path: string, init?: RequestInit): Promise<T | null> => {
    const r = await fetch(`${root}/${path}`, { ...init, headers: { authorization: `Bearer ${access_token}`, 'content-type': 'application/json' } })
    if (r.status === 404) return null
    // without the address: it holds the user's id
    if (!r.ok) throw new Error(`Firestore ${r.status}`)
    return (await r.json()) as T
  }
  return {
    /** All documents of a collection; `showMissing` also finds those that only have sub-collections. */
    async list(path: string, showMissing = false): Promise<Doc[]> {
      const out: Doc[] = []
      let token = ''
      do {
        const page = await call<{ documents?: Doc[]; nextPageToken?: string }>(`${path}?pageSize=300&showMissing=${showMissing}&pageToken=${encodeURIComponent(token)}`)
        out.push(...(page?.documents ?? []))
        token = page?.nextPageToken ?? ''
      } while (token)
      return out
    },
    get: (path: string) => call<Doc>(path),
    setJson: (path: string, value: unknown) =>
      call(path, { method: 'PATCH', body: JSON.stringify({ fields: { json: { stringValue: JSON.stringify(value) } } }) }),
  }
}
export type Firestore = Awaited<ReturnType<typeof openFirestore>>
