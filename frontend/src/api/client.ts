import { ref } from 'vue'

export interface FieldError {
  code?: string
  fieldId?: string
  occurrenceKey?: string
  path?: string
  message: string
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fieldErrors: FieldError[] = [],
  ) {
    super(message)
  }
}

interface CsrfToken {
  headerName: string
  token: string
}

let csrf: CsrfToken | undefined
export const sessionExpired = ref(false)

export function resetCsrf() {
  csrf = undefined
}

export async function refreshCsrf() {
  csrf = await request<CsrfToken>('/auth/csrf')
}

function parseJson(body: string) {
  try {
    return JSON.parse(body)
  } catch {
    return null
  }
}

async function fetchResponse(path: string, init?: RequestInit) {
  const response = await fetch('/api' + path, {
    ...init,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...init?.headers },
  }).catch(() => {
    throw new Error('无法连接服务，请稍后重试。')
  })
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) {
      resetCsrf()
      sessionExpired.value = true
    }
    const data = parseJson(await response.text())
    throw new ApiError(
      response.status,
      data?.code ?? '',
      data?.message ??
        (response.status >= 500
          ? '服务暂不可用，请稍后重试。'
          : '请求未完成，请重试。'),
      data?.fieldErrors,
    )
  }
  return response
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetchResponse(path, init)
  if (response.status === 204) return undefined as T
  const body = await response.text()
  if (path === '/auth/logout' && !body.trim()) return undefined as T
  const data = parseJson(body)
  if (data === null) throw new Error('服务返回了无法读取的数据。')
  return data as T
}

export async function apiDownload(path: string, accept: string) {
  const response = await fetchResponse(path, { headers: { Accept: accept } })
  return response.blob()
}

export const apiGet = request

export async function apiWrite<T>(
  path: string,
  method: 'POST' | 'PATCH',
  body?: unknown,
) {
  const send = async () => {
    if (!csrf) await refreshCsrf()
    const token = csrf
    if (!token?.token || !token.headerName)
      throw new Error('无法获取会话令牌，请重试。')
    const multipart = body instanceof FormData
    return request<T>(path, {
      method,
      headers: {
        ...(multipart ? {} : { 'Content-Type': 'application/json' }),
        [token.headerName]: token.token,
      },
      body: multipart || body === undefined ? body : JSON.stringify(body),
    })
  }
  try {
    return await send()
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'CSRF_INVALID')
      throw error
    await refreshCsrf()
    return send()
  }
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作未完成，请重试。'
}
