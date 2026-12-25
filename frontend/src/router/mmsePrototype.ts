import { writableHospitals } from '../api/session'

// T-005 原型 MMSE 页（新窗口整页打开，非内嵌）：
// 家属/患者 → 患者版；医生草稿/退回 → 未评分版；
// 待评分（PENDING_SCORE）→ 评分版；待复核（PENDING_REVIEW）→ 复核版。
export function mmsePrototypeUrl(
  status: string,
  medical = writableHospitals.value.length > 0,
) {
  const page = !medical
    ? 'mmse-form-patient.html'
    : status === 'PENDING_REVIEW'
      ? 'mmse-review.html'
      : status === 'PENDING_SCORE'
        ? 'mmse-form-scored.html'
        : 'mmse-form-unscored.html'
  return '/mmse-prototype/' + page
}
