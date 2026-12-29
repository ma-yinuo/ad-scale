import {
  ApiError,
  apiDownload,
  apiGet,
  apiWrite,
  errorMessage,
  type FieldError,
} from './client'
import { reportQuery, type CrossRecordFilters } from './recordDirectory'

interface ImportRow {
  rowNo: number
  result: 'CREATED' | 'DUPLICATE' | 'CONFLICT' | 'ERROR'
  identityKey?: string
  localId?: string
  warning?: string
  sourceStatus?: string | null
  conflictId?: string
  fieldErrors?: FieldError[]
}

export interface ImportReport {
  batchId: string
  created: number
  duplicate: number
  conflict: number
  error: number
  rows: ImportRow[]
}

export type ConflictStatus = 'OPEN' | 'RESOLVED'
export type Decision = 'KEEP_EXISTING' | 'ACCEPT_INCOMING'
export interface ExchangeConflict {
  conflictId: string
  sourceHospitalCode: string
  targetHospitalId: string
  recordType: 'patient' | 'assessment' | 'scaleRecord'
  sourceId: string
  localId: string | null
  existingContent: unknown
  incomingContent: unknown
  status: ConflictStatus
  revision: number | null
  localStatus: string | null
  decision: Decision | null
  reason: string | null
  resolvedBy: string | null
  resolvedAt: string | null
}

export function importPackage(file: File, targetHospitalId: string) {
  const body = new FormData()
  body.append('targetHospitalId', targetHospitalId)
  body.append('file', file)
  return apiWrite<ImportReport>('/exchange/imports', 'POST', body)
}

export async function readConflicts(
  targetHospitalId: string,
  status: ConflictStatus | '',
  signal: AbortSignal,
) {
  const query = new URLSearchParams()
  if (targetHospitalId) query.set('targetHospitalId', targetHospitalId)
  if (status) query.set('status', status)
  const path = query.size
    ? '/exchange/conflicts?' + query
    : '/exchange/conflicts'
  return (await apiGet<{ items: ExchangeConflict[] }>(path, { signal })).items
}

export function resolveConflict(
  conflict: ExchangeConflict,
  decision: Decision,
  reason: string,
) {
  return apiWrite(
    '/exchange/conflicts/' +
      encodeURIComponent(conflict.conflictId) +
      '/resolution',
    'POST',
    {
      decision,
      reason,
      expectedRevision:
        decision === 'ACCEPT_INCOMING' ? conflict.revision : undefined,
    },
  )
}

export async function exportPackage(
  filters: Partial<CrossRecordFilters>,
  format: 'json' | 'csv',
) {
  const query = reportQuery(filters)
  query.set('format', format)
  const file = await apiDownload(
    '/exchange/export?' + query,
    'application/json, application/zip, text/csv',
  )
  const extensions: Record<string, string> = {
    'application/json': 'json',
    'application/zip': 'zip',
    'text/csv': 'csv',
  }
  const extension = extensions[file.type.split(';')[0] ?? '']
  if (!extension) throw new Error('服务返回了无法识别的导出格式。')

  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = 'exchange.' + extension
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return link.download
}

export function exchangeError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 403) return '当前账号没有执行此操作的医院授权。'
    if (error.code === 'UPLOAD_TOO_LARGE') return '文件超过服务端大小限制。'
    if (error.fieldErrors.length) {
      return error.fieldErrors
        .map((field) =>
          [field.fieldId || field.path, field.message || field.code]
            .filter(Boolean)
            .join(' · '),
        )
        .join('；')
    }
  }
  return errorMessage(error)
}
