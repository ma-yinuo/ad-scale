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
  scoreNotes?: Record<string, string>
  answers: Answer[]
  editableFieldIds: string[]
  effectiveActions: string[]
}

export interface DraftResult {
  revision: number
  status: string
  answers: Answer[]
  scores?: Answer[]
  scoreNotes?: Record<string, string>
}

export interface ScaleField {
  fieldId: string
  label: string
  occurrenceKey?: string
  type?:
    | 'single'
    | 'multiple'
    | 'text'
    | 'integer'
    | 'integer_or_na'
    | 'number'
    | 'date'
    | 'time'
  options?: { label: string; value: AnswerCode; exclusive?: boolean }[]
  answerStates?: string[]
  readOnly?: boolean
  manualRating?: boolean
  minimum?: number
  maximum?: number
  maxLength?: number
  applicable?: boolean
  section?: string
  visibleWhen?: FieldCondition[]
}

export interface FieldCondition {
  fieldId: string
  occurrenceKey?: string
  values: AnswerCode[]
  isNull?: boolean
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
  displayCondition?:
    | (Omit<FieldCondition, 'values'> & {
        operator: 'EQUALS'
        value: AnswerCode
      })
    | (Omit<FieldCondition, 'values'> & {
        operator: 'IN'
        values: AnswerCode[]
      })
    | (Omit<FieldCondition, 'values'> & {
        operator: 'IS_NULL'
      })
}

export const ordinaryScales = [
  { code: 'GDS', label: 'GDS', version: '1' },
  { code: 'HAMA', label: 'HAMA', version: '1' },
  { code: 'HAMD', label: 'HAMD', version: '1' },
  { code: 'ESS', label: 'ESS', version: '1' },
  { code: 'ECOG', label: 'ECog', description: '日常认知量表', version: '1' },
  {
    code: 'RBDSQ',
    label: 'RBDSQ',
    description: '快速眼动期睡眠行为障碍筛查量表',
    version: '1',
  },
  { code: 'SCENARIO', label: '情景选择题', version: '1' },
  { code: 'HANDEDNESS', label: '爱丁堡利手量表', version: '1' },
  { code: 'NPI', label: 'NPI', description: '神经精神问卷', version: '1' },
  {
    code: 'PSQI',
    label: 'PSQI',
    description: '匹兹堡睡眠质量指数量表',
    version: '1',
  },
  { code: 'LIFESTYLE', label: '个人史', version: '1' },
  { code: 'MAIN-COVER', label: '封面', version: '1' },
  { code: 'SCD-INTERVIEW-PAT', label: 'SCD 访谈（受访者）', version: '1' },
  { code: 'SCD-INTERVIEW-INF', label: 'SCD 访谈（知情者）', version: '1' },
  { code: 'CURRENT-HISTORY', label: '现病史', version: '1' },
  { code: 'LABS', label: '化验检查', version: '1' },
  { code: 'BIOMARKERS', label: '生物标志物', version: '1' },
  { code: 'DIAGNOSIS', label: '诊断', version: '1' },
  { code: 'FOLLOWUP', label: '随访', version: '1' },
  {
    code: 'SCD-Q9',
    label: 'SCD-Q9',
    description: '主观认知下降自测表',
    version: import.meta.env.VITE_SCD_Q9_VERSION || '1',
  },
  {
    code: 'DEMOGRAPHICS',
    label: '基本资料',
    version: import.meta.env.VITE_DEMOGRAPHICS_VERSION || '2',
  },
  {
    code: 'MEDICAL-HISTORY',
    label: '病史',
    version: import.meta.env.VITE_MEDICAL_HISTORY_VERSION || '2',
  },
  {
    code: 'FAQ',
    label: 'FAQ',
    description: '功能活动问卷',
    version: import.meta.env.VITE_FAQ_VERSION || '1',
  },
]

interface ComplexScaleForm {
  code: string
  label: string
  version: string
  description?: string
  sections: { title: string; fieldIds: string[] }[]
}

export const complexScaleForms: ComplexScaleForm[] = [
  {
    code: 'AVLT',
    label: 'AVLT',
    version: '1',
    sections: [{ title: '表头得分', fieldIds: ['avlt.reported_score'] }],
  },
  {
    code: 'VFT',
    label: 'VFT',
    version: '1',
    sections: [{ title: '结果', fieldIds: ['vft.total_score'] }],
  },
  {
    code: 'BNT',
    label: 'BNT',
    version: '1',
    sections: [{ title: '结果', fieldIds: ['bnt.total_score'] }],
  },
  {
    code: 'MES',
    label: 'MES',
    version: '1',
    sections: [{ title: '结果', fieldIds: ['mes.total_score'] }],
  },
  {
    code: 'MOCA-B',
    label: 'MoCA-B',
    version: '1',
    sections: [
      {
        title: '施测时间',
        fieldIds: [
          'moca_b.started_at',
          'moca_b.ended_at',
          'moca_b.elapsed_seconds',
        ],
      },
      { title: '结果', fieldIds: ['moca_b.total_score'] },
    ],
  },
  {
    code: 'CDR',
    label: 'CDR',
    version: '1',
    sections: [
      {
        title: '知情者访谈',
        fieldIds: [
          'cdr.inf.memory_record',
          'cdr.inf.orientation_record',
          'cdr.inf.judgment_record',
          'cdr.inf.social_record',
          'cdr.inf.home_hobby_record',
          'cdr.inf.selfcare_record',
        ],
      },
    ],
  },
  {
    code: 'ADAS-Cog',
    label: 'ADAS-Cog',
    description: '阿尔茨海默病评价量表－认知分表',
    version: '1',
    sections: [
      {
        title: '结果',
        fieldIds: ['adas.total', 'adas.reference_total'],
      },
    ],
  },
  {
    code: 'STT',
    label: 'STT',
    description: '形状连线测试',
    version: '1',
    sections: [
      {
        title: 'STT-A 练习',
        fieldIds: [
          'stt.a.practice.elapsed_seconds',
          'stt.a.practice.observation',
        ],
      },
      {
        title: 'STT-A 正式',
        fieldIds: ['stt.a.test.elapsed_seconds', 'stt.a.test.observation'],
      },
      {
        title: 'STT-B 练习',
        fieldIds: [
          'stt.b.practice.elapsed_seconds',
          'stt.b.practice.prompt_count',
          'stt.b.practice.observation',
        ],
      },
      {
        title: 'STT-B 正式',
        fieldIds: [
          'stt.b.test.elapsed_seconds',
          'stt.b.test.prompt_count',
          'stt.b.test.observation',
        ],
      },
    ],
  },
  {
    code: 'LOGICAL-MEMORY',
    label: 'LOGICAL-MEMORY',
    description: '逻辑记忆测试',
    version: '1',
    sections: [
      {
        title: '即刻回忆',
        fieldIds: [
          'logical_memory.immediate.spoken',
          'logical_memory.immediate.story_total',
          'logical_memory.immediate.theme_total',
        ],
      },
      {
        title: '延时回忆',
        fieldIds: [
          'logical_memory.delayed.spoken',
          'logical_memory.delayed.story_total',
          'logical_memory.delayed.theme_total',
        ],
      },
      { title: '结果', fieldIds: ['logical_memory.reported_score'] },
    ],
  },
]

export const complexScaleForm = (code: string) =>
  complexScaleForms.find((scale) => scale.code === code)

export const mmseScale = { code: 'MMSE', label: 'MMSE', version: '1' }
export const assessmentScales = [
  mmseScale,
  ...ordinaryScales,
  ...complexScaleForms,
]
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
