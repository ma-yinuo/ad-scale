import { ref } from 'vue'

export interface FieldError {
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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch('/api' + path, {
    ...init,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...init?.headers },
  }).catch(() => {
    throw new Error('无法连接服务，请稍后重试。')
  })
  if (response.status === 204) return undefined as T
  const body = await response.text()
  if (response.ok && path === '/auth/logout' && !body.trim()) {
    return undefined as T
  }
  const data = await Promise.resolve()
    .then(() => JSON.parse(body))
    .catch(() => null)
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) {
      resetCsrf()
      sessionExpired.value = true
    }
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
  if (data === null) throw new Error('服务返回了无法读取的数据。')
  return data as T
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
    return request<T>(path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        [token.headerName]: token.token,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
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
