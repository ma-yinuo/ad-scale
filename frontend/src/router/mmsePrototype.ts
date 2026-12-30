import {
  canReadScaleRecord,
  canReviewScaleRecord,
  hasMedicalReadGrant,
} from '../api/session'

export interface MmsePrototypeQuery {
  recordId?: string
  submissionId?: string
  patientId?: string
  assessedAt?: string
}

export interface MmsePrototypeAccess {
  hospitalId?: string
  patientId?: string
  scaleCode?: string
  effectiveActions?: string[]
}

// 复杂量表 → T-005 原型页文件前缀（prototypes/week1/T-005-复杂记录与复核原型/）。
// MMSE 与 T-028 的 9 张复杂表（AVLT、BNT、MoCA-B、VFT、LOGICAL-MEMORY、STT、MES、CDR、ADAS-Cog）
// 均有 <prefix>-form-patient.html（患者端）、<prefix>-form-scored.html（评分端）与 <prefix>-review.html（复核端）。
export const prototypePrefixes: Readonly<Record<string, string>> = {
  MMSE: 'mmse',
  AVLT: 'avlt',
  BNT: 'bnt',
  'MOCA-B': 'moca',
  VFT: 'vft',
  'LOGICAL-MEMORY': 'lm',
  STT: 'stt',
  MES: 'mes',
  CDR: 'cdr',
  'ADAS-Cog': 'adas',
}

export const hasScalePrototype = (scaleCode: string) =>
  Object.prototype.hasOwnProperty.call(prototypePrefixes, scaleCode)

// T-005 原型页（新窗口整页打开，非内嵌），按 T-018 后端状态映射：
// 后端状态只有 DRAFT / PENDING_REVIEW / RETURNED / APPROVED（没有单独的「待评分」状态）：
// - 家属/患者（当前记录无医务 READ 可见性）→ 患者版
// - 医生 待复核（PENDING_REVIEW）且对该记录有 REVIEW → 复核版
// - 医生 其余状态（DRAFT/RETURNED 评分中；APPROVED 只读查看；待复核但无 REVIEW）→ 评分版
// 可见性/复核权限按当前记录所在医院、患者、量表范围判断，不能要求全院 EDIT（READ+REVIEW 也要能进复核页）；
// 优先使用服务端返回的 effectiveActions，其次按身份授权判断。
// 链接携带真实 recordId（以及复核页需要的 submissionId），原型页据此读写 T-018 接口。
// 未评分版仅作为原型直接打开（后端提交要求全部评分，未评分提交会被 422 拒绝）。
export function scalePrototypeUrl(
  status: string,
  query: MmsePrototypeQuery = {},
  access: MmsePrototypeAccess = {},
) {
  const scaleCode = access.scaleCode ?? 'MMSE'
  const prefix = prototypePrefixes[scaleCode] ?? prototypePrefixes.MMSE!
  const patientId = access.patientId ?? query.patientId ?? ''
  const hospitalId = access.hospitalId
  const medical =
    hospitalId && patientId
      ? canReadScaleRecord(hospitalId, patientId, scaleCode)
      : hasMedicalReadGrant()
  const review =
    status === 'PENDING_REVIEW' &&
    (access.effectiveActions
      ? access.effectiveActions.includes('REVIEW')
      : hospitalId && patientId
        ? canReviewScaleRecord(hospitalId, patientId, scaleCode)
        : false)
  const page = !medical
    ? prefix + '-form-patient.html'
    : review
      ? prefix + '-review.html'
      : prefix + '-form-scored.html'
  const params = new URLSearchParams()
  if (query.recordId) params.set('recordId', query.recordId)
  if (query.submissionId) params.set('submissionId', query.submissionId)
  if (query.patientId) params.set('patientId', query.patientId)
  if (query.assessedAt) params.set('assessedAt', query.assessedAt)
  const search = params.toString()
  return '/mmse-prototype/' + page + (search ? '?' + search : '')
}

// 兼容既有调用名：MMSE 与复杂表共用同一路由规则。
export const mmsePrototypeUrl = scalePrototypeUrl
