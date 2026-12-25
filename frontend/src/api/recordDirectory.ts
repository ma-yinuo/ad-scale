import { ApiError, apiGet } from './client'
import {
  patientPath,
  normalizePatient,
  type PatientResponse,
  type Assessment,
  type Page,
  type RecordSummary,
} from './assessment'
import { clinicDemo } from './clinic'

export interface RecordRow extends RecordSummary {
  patientId: string
  patientName?: string
  localNo?: string
  assessedAt: string
  day: string
}

export const recordStatuses = [
  'DRAFT',
  'RETURNED',
  'PENDING_SCORE',
  'PENDING_REVIEW',
  'APPROVED',
] as const
export const recordsPageSize = 20
const date = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function assessmentDay(value: string) {
  const instant = new Date(value)
  return Number.isNaN(instant.getTime())
    ? ''
    : date.format(instant).replaceAll('/', '-')
}

async function readAll<T>(path: string, signal: AbortSignal) {
  let page = 1
  const items: T[] = []
  for (;;) {
    const query = new URLSearchParams({ page: String(page), size: '100' })
    const response = await apiGet<Page<T>>(path + '?' + query, { signal })
    items.push(...response.items)
    if (
      !response.items.length ||
      response.page * response.size >= response.total
    )
      return items
    page++
  }
}

export async function readHistory(id: string, signal: AbortSignal) {
  const items = await readAll<Assessment>(
    patientPath(id) + '/assessments',
    signal,
  )
  return [...new Map(items.map((item) => [item.assessmentId, item])).values()]
}

interface CrossRecordFilters {
  scaleCode: string
  status: string
}

async function recordsFromPatientHistories(
  filters: CrossRecordFilters,
  page: number,
  signal: AbortSignal,
): Promise<Page<RecordRow>> {
  const profiles = (await readAll<PatientResponse>('/patients', signal)).map(
    normalizePatient,
  )
  const matches: RecordRow[] = []
  for (let index = 0; index < profiles.length; index += 5) {
    const batch = await Promise.all(
      profiles.slice(index, index + 5).map(async (patient) => {
        const history = await readHistory(patient.patientId, signal)
        return history.flatMap(({ assessedAt, records }) =>
          records
            .filter(
              (record) =>
                (!filters.scaleCode ||
                  record.scaleCode === filters.scaleCode) &&
                (!filters.status || record.status === filters.status),
            )
            .map((record) => ({
              ...record,
              assessedAt,
              day: assessmentDay(assessedAt),
              patientId: patient.patientId,
              patientName: patient.name,
              localNo: patient.localNo,
            })),
        )
      }),
    )
    matches.push(...batch.flat())
  }
  matches.sort(
    (a, b) =>
      b.assessedAt.localeCompare(a.assessedAt) ||
      a.recordId.localeCompare(b.recordId),
  )
  const start = (page - 1) * recordsPageSize
  return {
    items: matches.slice(start, start + recordsPageSize),
    page,
    size: recordsPageSize,
    total: matches.length,
  }
}

export async function findCrossPatientRecords(
  filters: CrossRecordFilters,
  page: number,
  signal: AbortSignal,
): Promise<Page<RecordRow>> {
  if (clinicDemo) return recordsFromPatientHistories(filters, page, signal)

  const query = new URLSearchParams({
    page: String(page),
    size: String(recordsPageSize),
  })
  if (filters.scaleCode) query.set('scaleCode', filters.scaleCode)
  if (filters.status) query.set('status', filters.status)
  let result: Page<Omit<RecordRow, 'day'>>
  try {
    result = await apiGet<Page<Omit<RecordRow, 'day'>>>(
      '/reports/records?' + query,
      { signal },
    )
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 404)
      return recordsFromPatientHistories(filters, page, signal)
    throw cause
  }
  const ids = [
    ...new Set(
      result.items
        .filter((row) => !row.patientName || !row.localNo)
        .map((row) => row.patientId),
    ),
  ]
  const profiles = await Promise.all(
    ids.map(async (id) => {
      try {
        return [
          id,
          await apiGet<PatientResponse>(patientPath(id), { signal }).then(
            normalizePatient,
          ),
        ] as const
      } catch (cause) {
        if (cause instanceof ApiError && [403, 404].includes(cause.status))
          return [id, undefined] as const
        throw cause
      }
    }),
  )
  const byId = new Map(profiles)
  return {
    ...result,
    items: result.items.map((row) => ({
      ...row,
      day: assessmentDay(row.assessedAt),
      patientName: row.patientName ?? byId.get(row.patientId)?.name,
      localNo: row.localNo ?? byId.get(row.patientId)?.localNo,
    })),
  }
}
