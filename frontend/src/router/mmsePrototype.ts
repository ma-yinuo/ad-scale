import { writableHospitals } from '../api/session'

// T-005 原型 MMSE 页（新窗口整页打开，非内嵌），按 T-018 后端状态映射：
// 后端状态只有 DRAFT / PENDING_REVIEW / RETURNED / APPROVED（没有单独的「待评分」状态）：
// - 家属/患者 → 患者版
// - 医生 待复核（PENDING_REVIEW）→ 复核版
// - 医生 其余状态（DRAFT/RETURNED 评分中；APPROVED 只读查看；演示服务的 PENDING_SCORE 亦同）→ 评分版
// 评分版里可同时录原答与评分；未评分版仅作为原型直接打开（后端提交要求全部评分，未评分提交会被 422 拒绝）。
export function mmsePrototypeUrl(
  status: string,
  medical = writableHospitals.value.length > 0,
) {
  const page = !medical
    ? 'mmse-form-patient.html'
    : status === 'PENDING_REVIEW'
      ? 'mmse-review.html'
      : 'mmse-form-scored.html'
  return '/mmse-prototype/' + page
}
