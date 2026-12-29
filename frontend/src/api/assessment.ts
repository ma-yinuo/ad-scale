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
  revision?: number
}

export type PatientResponse =
  Patient | (Omit<Patient, 'patientId'> & { id: string })

export function normalizePatient(item: PatientResponse): Patient {
  if ('patientId' in item) return item
  const { id, ...profile } = item
  return { ...profile, patientId: id }
}

export interface RecordSummary {
  recordId: string
  scaleCode: string
  scaleVersion: string
  status: string
  revision: number
  respondent?: 'staff' | 'self' | 'family'
  latestSubmissionId?: string
}

export interface Assessment {
  assessmentId: string
  assessedAt: string
  records: RecordSummary[]
}

export type AnswerCode = string | number | boolean
export type AnswerValue = AnswerCode | AnswerCode[] | null

export interface Answer {
  fieldId: string
  occurrenceKey: string
  answerState: string
  value: AnswerValue
}

export interface ScaleRecord extends RecordSummary {
  scores?: Answer[]
  scoreReference?: { minimumInclusive: number; meetsMinimum: boolean }
  answers: Answer[]
  editableFieldIds: string[]
  effectiveActions: string[]
}

export interface DraftResult {
  revision: number
  status: string
  answers: Answer[]
  scores?: Answer[]
}

export interface ScaleField {
  fieldId: string
  label: string
  occurrenceKey?: string
  type?: 'single' | 'multiple' | 'text' | 'integer' | 'number' | 'date'
  options?: { label: string; value: AnswerCode; exclusive?: boolean }[]
  readOnly?: boolean
  manualRating?: boolean
  applicable?: boolean
  section?: string
  visibleWhen?: FieldCondition[]
}

export interface FieldCondition {
  fieldId: string
  occurrenceKey?: string
  values: AnswerCode[]
}

export interface ScaleConfiguration {
  fields: ScaleConfigurationField[]
  revision?: number
}

export interface ScaleConfigurationField extends Omit<
  ScaleField,
  'label' | 'type' | 'options'
> {
  label?: string
  type?: string
  options?: ScaleField['options'] | Record<string, string>
  displayCondition?: Omit<FieldCondition, 'values'> & {
    operator: 'EQUALS'
    value: AnswerCode
  }
}

export const ordinaryScales = [
  { code: 'GDS', label: 'GDS', version: '1' },
  { code: 'HAMA', label: 'HAMA', version: '1' },
  { code: 'HAMD', label: 'HAMD', version: '1' },
  { code: 'ESS', label: 'ESS', version: '1' },
  {
    code: 'SCD-Q9',
    label: 'SCD-Q9',
    description: '主观认知下降自测表',
    version: import.meta.env.VITE_SCD_Q9_VERSION || '1',
  },
  {
    code: 'DEMOGRAPHICS',
    label: '基本资料',
    version: import.meta.env.VITE_DEMOGRAPHICS_VERSION || '1',
  },
  {
    code: 'MEDICAL-HISTORY',
    label: '病史',
    version: import.meta.env.VITE_MEDICAL_HISTORY_VERSION || '1',
  },
  {
    code: 'FAQ',
    label: 'FAQ',
    description: '功能活动问卷',
    version: import.meta.env.VITE_FAQ_VERSION || '1',
  },
]

export const mmseScale = { code: 'MMSE', label: 'MMSE', version: '1' }
export const assessmentScales = [mmseScale, ...ordinaryScales]
export const assessmentScale = (code: string) =>
  assessmentScales.find((scale) => scale.code === code)

export const ordinaryScale = (code: string) =>
  ordinaryScales.find((scale) => scale.code === code)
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
