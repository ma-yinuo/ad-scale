import { shallowRef } from 'vue'
import { ApiError, apiGet, apiWrite } from './client'
import { identity } from './session'

export type VisitState =
  'BOOKED' | 'WAITING' | 'IN_PROGRESS' | 'FINISHED' | 'CANCELLED'
export type FollowUpState = '' | 'waiting' | 'pending' | 'done'

export interface VisitDraft {
  complaint: string
  history: string
  conclusion: string
  advice: string
  followUp: string
  note: string
}

export interface FollowUp {
  id: string
  date: string
  method: string
  outcome: 'reached' | 'unreached'
  result: string
  nextDate: string
  plan: string
}

export interface ClinicVisit {
  id: string
  patientId: string
  patientName: string
  patientNo: string
  date: string
  time: string
  state: VisitState
  draft?: VisitDraft
  published?: VisitDraft & { publishedAt: string }
  assessmentIds?: string[]
  followUps: FollowUp[]
  reports: {
    id: string
    title: string
    state: 'waiting' | 'returned' | 'published'
  }[]
}

export interface MessageThread {
  id: string
  sender: string
  role: string
  patientId: string
  patientName: string
  unread: boolean
  recordId?: string
  messages: {
    id: string
    from: 'sender' | 'doctor'
    time: string
    text: string
  }[]
}

export const emptyVisitDraft = (): VisitDraft => ({
  complaint: '',
  history: '',
  conclusion: '',
  advice: '',
  followUp: '',
  note: '',
})

export const visitStateLabel: Record<VisitState, string> = {
  BOOKED: '已预约',
  WAITING: '候诊',
  IN_PROGRESS: '接诊中',
  FINISHED: '已完成',
  CANCELLED: '已取消',
}

export const nextVisitAction = {
  BOOKED: '设为候诊',
  WAITING: '开始接诊',
  IN_PROGRESS: '完成接诊',
} as const

export const summaryLabels = {
  complaint: '主诉',
  history: '病史',
  conclusion: '诊断或初步判断',
  advice: '诊疗建议',
  followUp: '建议复诊日期',
  note: '复诊说明',
} as const

export function localDay() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
}

export function followUpHistory(visit: ClinicVisit) {
  return [...visit.followUps]
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date))
}

export function followUpState(visit: ClinicVisit): FollowUpState {
  const recent = followUpHistory(visit)[0]
  if (recent?.outcome === 'unreached') return 'pending'
  if (recent) return recent.nextDate ? 'waiting' : 'done'
  return visit.published?.followUp ? 'waiting' : ''
}

export const followUpLabel: Record<FollowUpState, string> = {
  '': '—',
  waiting: '待随访',
  pending: '待跟进',
  done: '已记录',
}

export function summaryState(visit: ClinicVisit) {
  if (!visit.published) return '待发布'
  return visit.draft &&
    (Object.keys(summaryLabels) as (keyof VisitDraft)[]).some(
      (key) => visit.draft?.[key] !== visit.published?.[key],
    )
    ? '更正待发布'
    : '已发布'
}

async function readCollection<T>(path: string, service: string) {
  try {
    return await apiGet<T[]>(path)
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 404) {
      throw new Error('当前预览尚未接入' + service + '。')
    }
    throw cause
  }
}

const visitPath = (id: string) => '/clinic/visits/' + encodeURIComponent(id)
export const getVisits = (params?: URLSearchParams) =>
  readCollection<ClinicVisit>(
    '/clinic/visits' + (params?.size ? '?' + params : ''),
    '接诊与随访服务',
  )
export const getVisit = (id: string) => apiGet<ClinicVisit>(visitPath(id))
export const saveVisit = (id: string, draft: VisitDraft, advance = false) =>
  apiWrite<ClinicVisit>(visitPath(id), 'PATCH', { draft, advance })
export const publishVisit = (id: string, draft: VisitDraft) =>
  apiWrite<ClinicVisit>(visitPath(id) + '/summary', 'POST', { draft })
export const addFollowUp = (id: string, followUp: Omit<FollowUp, 'id'>) =>
  apiWrite<ClinicVisit>(visitPath(id) + '/follow-ups', 'POST', followUp)
export const updateReport = (id: string, reportId: string) =>
  apiWrite<ClinicVisit>(
    visitPath(id) + '/reports/' + encodeURIComponent(reportId),
    'POST',
  )

export const inboxThreads = shallowRef<MessageThread[]>([])

export async function refreshInbox() {
  const accountId = identity.value?.accountId
  const items = await readCollection<MessageThread>('/clinic/inbox', '消息服务')
  if (accountId === identity.value?.accountId) inboxThreads.value = items
}

export async function updateThread(
  id: string,
  body: { unread: boolean } | { reply: string },
) {
  const accountId = identity.value?.accountId
  const thread = await apiWrite<MessageThread>(
    '/clinic/inbox/' + encodeURIComponent(id),
    'PATCH',
    body,
  )
  if (accountId === identity.value?.accountId) {
    inboxThreads.value = inboxThreads.value.map((item) =>
      item.id === id ? thread : item,
    )
  }
}

export const clinicDemo = import.meta.env.VITE_CLINIC_DEMO === 'true'
export const clinicServicesAvailable =
  clinicDemo || import.meta.env.VITE_ENABLE_CLINIC_SERVICES === 'true'
