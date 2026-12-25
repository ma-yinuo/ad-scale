// Synthetic workbench data. This module is only imported by the local demo server.
import { randomUUID } from 'node:crypto'

const labels = [
  'complaint',
  'history',
  'conclusion',
  'advice',
  'followUp',
  'note',
]
const nextState = {
  BOOKED: 'WAITING',
  WAITING: 'IN_PROGRESS',
  IN_PROGRESS: 'FINISHED',
}
const today = () =>
  new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
const clock = () =>
  new Date().toLocaleTimeString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
  })

export function clinicDemoHandler({ patients, assessments, seedScale }) {
  const visits = new Map()
  const threads = new Map()

  function seed() {
    if (visits.size) return
    const day = today()
    const examples = [
      ['示例患者周宁', '09:00', 'BOOKED'],
      ['示例患者林悦', '09:30', 'WAITING'],
      ['示例患者陈安', '10:00', 'IN_PROGRESS'],
      ['示例患者沈清', '10:30', 'FINISHED'],
      ['示例患者许禾', '11:00', 'CANCELLED'],
    ]
    examples.forEach(([name, time, state], index) => {
      const id = 'demo-visit-' + (index + 1)
      const localNo = 'DEMO-P-' + String(index + 1).padStart(3, '0')
      const patientId = 'demo-clinic-patient-' + (index + 1)
      patients.set(patientId, {
        patientId,
        hospitalId: 'h1',
        localNo,
        name,
        gender: index % 2 ? '2' : '1',
        birthDate: '1961-05-12',
        caseSource: '2',
      })
      assessments.set(patientId, [])
      visits.set(id, {
        id,
        patientId,
        patientName: name,
        patientNo: localNo,
        date: day,
        time,
        state,
        followUps: [],
        assessmentIds: [],
        reports:
          index === 1
            ? [
                {
                  id: 'demo-report-01',
                  title: '本次检查报告',
                  state: 'waiting',
                },
              ]
            : [],
        ...(state === 'FINISHED'
          ? {
              published: {
                complaint: '',
                history: '',
                conclusion: '本次演示接诊已完成。',
                advice: '',
                followUp: day,
                note: '',
                publishedAt: new Date().toISOString(),
              },
            }
          : {}),
      })
    })
    const waiting = visits.get('demo-visit-2')
    const completed = visits.get('demo-visit-4')
    const { recordId, assessmentId } = seedScale(waiting.patientId)
    waiting.assessmentIds.push(assessmentId)
    ;[
      [
        'demo-message-1',
        waiting.patientName + '家属',
        '家属',
        waiting,
        '这次评估从哪里继续填写？',
        recordId,
      ],
      [
        'demo-message-2',
        completed.patientName,
        '患者',
        completed,
        '想查看本次就诊摘要。',
      ],
    ].forEach(([id, sender, role, visit, text, relatedRecord]) =>
      threads.set(id, {
        id,
        sender,
        role,
        patientId: visit.patientId,
        patientName: visit.patientName,
        unread: true,
        recordId: relatedRecord,
        messages: [{ id: randomUUID(), from: 'sender', time: clock(), text }],
      }),
    )
  }

  function handle(req, url, body, { isFamily, send, error }) {
    const path = url.pathname
    if (isFamily) return error(403, 'FORBIDDEN', '此入口仅对医务人员开放。')
    seed()

    if (path === '/api/clinic/visits' && req.method === 'GET') {
      const patientId = url.searchParams.get('patientId')
      const date = url.searchParams.get('date')
      const results = [...visits.values()].filter(
        (visit) =>
          (!date || visit.date === date) &&
          (!patientId || visit.patientId === patientId),
      )
      return send(200, results)
    }
    if (path === '/api/clinic/inbox' && req.method === 'GET')
      return send(200, [...threads.values()])
    const threadRoute = path.match(/^\/api\/clinic\/inbox\/([^/]+)$/)
    if (threadRoute && req.method === 'PATCH') {
      const thread = threads.get(threadRoute[1])
      if (!thread) return error(404, 'NOT_FOUND', '会话不存在。')
      if (typeof body?.unread === 'boolean') {
        thread.unread = body.unread
      } else {
        const text = typeof body?.reply === 'string' ? body.reply.trim() : ''
        if (!text || text.length > 500)
          return error(422, 'VALIDATION_FAILED', '请输入 1 至 500 字的回复。')
        thread.messages.push({
          id: randomUUID(),
          from: 'doctor',
          time: clock(),
          text,
        })
        thread.unread = false
      }
      return send(200, thread)
    }

    const visitRoute = path.match(
      /^\/api\/clinic\/visits\/([^/]+)(?:\/(summary|follow-ups|reports\/[^/]+))?$/,
    )
    if (!visitRoute) return error(404, 'NOT_FOUND', '未找到演示接口。')
    const [, id, action] = visitRoute
    const visit = visits.get(id)
    if (!visit) return error(404, 'NOT_FOUND', '未找到就诊记录。')
    if (req.method === 'GET' && !action) return send(200, visit)
    if (visit.state === 'CANCELLED')
      return error(409, 'STATE_CONFLICT', '已取消接诊仅可查看。')

    if (
      (!action && req.method === 'PATCH') ||
      (action === 'summary' && req.method === 'POST')
    ) {
      const source = body?.draft ?? {}
      const draft = Object.fromEntries(
        labels.map((key) => [
          key,
          typeof source[key] === 'string'
            ? source[key].trim().slice(0, 500)
            : '',
        ]),
      )
      if (action === 'summary') {
        if (!draft.conclusion && !draft.advice)
          return error(422, 'VALIDATION_FAILED', '请填写诊断或诊疗建议。')
        visit.published = { ...draft, publishedAt: new Date().toISOString() }
      } else if (body?.advance) {
        const next = nextState[visit.state]
        if (!next)
          return error(409, 'STATE_CONFLICT', '当前没有可推进的接诊状态。')
        visit.state = next
      }
      visit.draft = draft
      return send(200, visit)
    }
    if (action === 'follow-ups' && req.method === 'POST') {
      const { date, method, outcome, result, nextDate, plan } = body
      if (
        !date ||
        date > today() ||
        (nextDate && nextDate < date) ||
        !['reached', 'unreached'].includes(outcome) ||
        !['电话', '线上', '门诊', '其他'].includes(method)
      ) {
        return error(
          422,
          'VALIDATION_FAILED',
          '请核对随访日期、方式和联系状态。',
        )
      }
      visit.followUps.push({
        id: randomUUID(),
        date,
        method,
        outcome,
        result,
        nextDate,
        plan,
      })
      return send(201, visit)
    }
    if (action?.startsWith('reports/') && req.method === 'POST') {
      const report = visit.reports.find(({ id }) => id === action.split('/')[1])
      if (!report) return error(404, 'NOT_FOUND', '未找到检查报告。')
      if (report.state === 'waiting') report.state = 'returned'
      else if (report.state === 'returned') report.state = 'published'
      return send(200, visit)
    }
    return error(404, 'NOT_FOUND', '未找到演示接口。')
  }
  function findVisit(id, patientId) {
    const visit = visits.get(id)
    return visit?.patientId === patientId && visit.state !== 'CANCELLED'
      ? visit
      : undefined
  }

  return { handle, findVisit }
}
