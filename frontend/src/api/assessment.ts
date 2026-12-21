export interface Page<T> {
  items: T[]
  total: number
  page: number
  size: number
}

export interface Patient {
  patientId: string
  hospitalId: string
  localNo: string
  name: string
  gender?: string
  birthDate?: string
  caseSource?: string
}

export interface RecordSummary {
  recordId: string
  scaleCode: string
  scaleVersion: string
  status: string
  revision: number
}

export interface Assessment {
  assessmentId: string
  assessedAt: string
  records: RecordSummary[]
}

export type AnswerValue = string | number | boolean | null

export interface Answer {
  fieldId: string
  occurrenceKey: string
  answerState: string
  value: AnswerValue
}

export interface ScaleRecord extends RecordSummary {
  answers: Answer[]
  editableFieldIds: string[]
  effectiveActions: string[]
}

export interface DraftResult {
  revision: number
  status: string
  answers: Answer[]
}

export interface ScaleField {
  fieldId: string
  label: string
  occurrenceKey?: string
  options?: { label: string; value: Exclude<AnswerValue, null> }[]
}

export interface ScaleConfiguration {
  fields: ScaleField[]
}

export const scdCode = 'SCD-Q9'
export const scdVersion = import.meta.env.VITE_SCD_Q9_VERSION || '1'
export const patientPath = (id: string) => '/patients/' + encodeURIComponent(id)
export const recordPath = (id: string) =>
  '/scale-records/' + encodeURIComponent(id)

export function recordStatus(status: string) {
  const labels: Record<string, string> = {
    DRAFT: '草稿',
    RETURNED: '已退回',
    PENDING_REVIEW: '待复核',
    APPROVED: '已通过',
  }
  return labels[status] ?? status
}
