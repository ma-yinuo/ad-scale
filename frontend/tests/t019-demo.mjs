// Local QA fixture with synthetic accounts and in-memory records.
import { randomUUID } from 'node:crypto'
import { clinicDemoHandler } from './clinic-demo.mjs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const csv = await readFile('../docs/week1/field-dictionary.csv', 'utf8')
const fields = csv
  .split(/\r?\n/)
  .filter((line) => /^SCD-Q9,scdq9.item_/.test(line))
  .map((line) => {
    const [, fieldId, , , , , label, , , , codes] = line.split(',')
    return {
      fieldId,
      label,
      options: codes.split('；').map((option) => {
        const [value, label] = option.split('=')
        return { value: Number(value), label }
      }),
    }
  })
if (fields.length !== 9) throw new Error('Expected nine SCD-Q9 fields')
const rows = csv
  .split(/\r?\n/)
  .map((line) =>
    Array.from(line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g), (match) =>
      (match[1] ?? match[2]).replaceAll('""', '"'),
    ),
  )
const types = {
  单选: 'single',
  多选: 'multiple',
  文本: 'text',
  整数: 'integer',
  数值: 'number',
  日期: 'date',
}
const sectionNames = { DEMOGRAPHICS: '基本资料', 'MEDICAL-HISTORY': '既往史' }
const byField = new Map(rows.map((row) => [row[1], row]))
function fromDictionary(id) {
  const row = byField.get(id)
  if (!row) throw new Error('Missing dictionary field: ' + id)
  const [scale, , , , , , label, , type, , codes, , , condition] = row
  const numericCode = (raw) =>
    /^\d+/.test(raw) ? Number.parseInt(raw, 10) : raw
  const options = codes
    ? codes.split('；').map((entry) => {
        const [raw, label] = entry.split('=')
        const value = numericCode(raw)
        return {
          value,
          label: label ?? raw,
          exclusive: id === 'demographics.a9_2' && value === 6,
        }
      })
    : undefined
  const visibleWhen = [...condition.matchAll(/([a-z0-9_.]+)\s*=\s*(\d+)/g)].map(
    ([, fieldId, value]) => ({ fieldId, values: [Number(value)] }),
  )
  return {
    fieldId: id,
    label,
    type: types[type],
    options,
    visibleWhen,
    readOnly: id.endsWith('.total_score'),
    section:
      sectionNames[scale] ??
      (id.includes('.item_') || id.endsWith('.total_score')
        ? '功能活动'
        : '回答来源'),
  }
}
const configurations = {
  MMSE: Array.from({ length: 30 }, (_, index) => {
    const prefix = 'mmse.item_' + String(index + 1).padStart(2, '0')
    return [
      { fieldId: prefix + '.answer', occurrenceKey: 'default', type: 'TEXT' },
      { fieldId: prefix + '.score', occurrenceKey: 'default', type: 'SCORE' },
      ...(index >= 10 && index <= 12
        ? [
            {
              fieldId: prefix + '.repeat_presented',
              occurrenceKey: 'default',
              type: 'BOOLEAN',
            },
            {
              fieldId: prefix + '.retries',
              occurrenceKey: 'default',
              type: 'TEXTS',
            },
          ]
        : []),
    ]
  })
    .flat()
    .concat({
      fieldId: 'mmse.total_score',
      occurrenceKey: 'default',
      type: 'DERIVED',
      readOnly: true,
    }),
  'SCD-Q9': fields,
  DEMOGRAPHICS: [
    'a1',
    'a2',
    'a3',
    'a4',
    'a5',
    'a6',
    'a7',
    'a7_other',
    'a9_2',
  ].map((id) => fromDictionary('demographics.' + id)),
  'MEDICAL-HISTORY': [
    'b1',
    'b1_1',
    'b6',
    'b6_1',
    'b11',
    'b11_1',
    'b12',
    'b12_1',
    'b13',
  ].map((id) => fromDictionary('history.' + id)),
  FAQ: [
    'faq.respondent_source',
    'faq.informant_present',
    'faq.informant_relation',
    'faq.informant_relation_detail',
    ...Array.from(
      { length: 10 },
      (_, index) =>
        'faq.item_' + String(index + 1).padStart(2, '0') + '.answer',
    ),
    'faq.total_score',
  ].map(fromDictionary),
}
function applicable(field, config, answers) {
  return (field.visibleWhen ?? []).every((rule) => {
    const parent = config.find((item) => item.fieldId === rule.fieldId)
    const answer = answers.find((item) => item.fieldId === rule.fieldId)
    return (
      parent &&
      applicable(parent, config, answers) &&
      answer?.answerState === 'ANSWERED' &&
      rule.values.includes(answer.value)
    )
  })
}
function validValue(field, value) {
  if (field.type === 'multiple') {
    return (
      Array.isArray(value) &&
      value.every((code) =>
        field.options.some((option) => option.value === code),
      ) &&
      !(
        value.length > 1 &&
        field.options.some(
          (option) => option.exclusive && value.includes(option.value),
        )
      )
    )
  }
  if (field.options)
    return field.options.some((option) => option.value === value)
  if (field.fieldId === 'demographics.a2')
    return Number.isInteger(value) && value >= 0 && value <= 120
  if (field.type === 'integer') return Number.isInteger(value)
  if (field.type === 'number')
    return typeof value === 'number' && Number.isFinite(value)
  if (field.type === 'BOOLEAN') return typeof value === 'boolean'
  if (field.type === 'SCORE')
    return Number.isInteger(value) && value >= 0 && value <= 1
  if (field.type === 'TEXTS')
    return (
      Array.isArray(value) &&
      value.length <= 5 &&
      value.every((entry) => typeof entry === 'string')
    )
  return typeof value === 'string'
}
const account = {
  accountId: 'demo-doctor',
  displayName: '演示医生',
  hospitalRoles: [
    { hospitalId: 'h1', hospitalName: '虚构甲医院', role: 'DOCTOR' },
  ],
}
const family = {
  accountId: 'demo-family',
  displayName: '演示家属',
  hospitalRoles: [
    { hospitalId: 'h1', hospitalName: '虚构甲医院', role: 'FAMILY' },
  ],
}
const sessions = new Map()
const familyFields = new Set([
  'demographics.a4',
  'demographics.a5',
  'demographics.a6',
  'demographics.a7',
  'demographics.a7_other',
])
// 家属/患者账号可见的量表：基本资料（白名单字段）与 MMSE（答题）。
const familyScales = ['DEMOGRAPHICS', 'MMSE']
const patients = new Map()
const assessments = new Map()
const records = new Map()
const clinic = clinicDemoHandler({
  patients,
  assessments,
  seedScale(patientId) {
    const assessmentId = randomUUID()
    const recordId = randomUUID()
    records.set(recordId, {
      patientId,
      recordId,
      scaleCode: 'SCD-Q9',
      scaleVersion: '1',
      status: 'DRAFT',
      revision: 0,
      answers: [],
      effectiveActions: ['READ', 'EDIT'],
      editableFieldIds: configurations['SCD-Q9'].map(({ fieldId }) => fieldId),
    })
    assessments.set(patientId, [
      {
        assessmentId,
        assessedAt: new Date().toISOString(),
        recordIds: [recordId],
      },
    ])
    return { recordId, assessmentId }
  },
})

// 模拟患者问卷（与复核页显示一致）：预置待复核记录的提交快照
const simulatedQuestionnaire = JSON.parse(
  await readFile('prototype-chrome/simulated-questionnaire.json', 'utf8'),
)
function questionnaireEntries() {
  const answers = []
  const scores = []
  for (let n = 1; n <= 30; n++) {
    const item = simulatedQuestionnaire.items[String(n)]
    if (!item) continue
    const p = String(n).padStart(2, '0')
    if (item.answer) {
      answers.push({
        fieldId: `mmse.item_${p}.answer`,
        occurrenceKey: 'default',
        answerState: 'ANSWERED',
        value: item.answer,
      })
    }
    if (item.score === 'ANSWERED:1' || item.score === 'ANSWERED:0') {
      scores.push({
        fieldId: `mmse.item_${p}.score`,
        occurrenceKey: 'default',
        answerState: 'ANSWERED',
        value: item.score === 'ANSWERED:1' ? 1 : 0,
      })
    } else if (item.score === 'UNABLE_TO_COMPLETE') {
      scores.push({
        fieldId: `mmse.item_${p}.score`,
        occurrenceKey: 'default',
        answerState: 'UNABLE_TO_COMPLETE',
        value: null,
      })
    } else {
      scores.push({
        fieldId: `mmse.item_${p}.score`,
        occurrenceKey: 'default',
        answerState: 'UNANSWERED',
        value: null,
      })
    }
  }
  return { answers, scores }
}
const isScoreFieldId = (fieldId) => /\.score$/.test(fieldId)
function splitEntries(record) {
  const all = record.answers ?? []
  return {
    answers: all.filter((entry) => !isScoreFieldId(entry.fieldId)),
    scores: all.filter((entry) => isScoreFieldId(entry.fieldId)),
  }
}
// 按 T-018 后端语义计算当前账号在记录上的操作权限
function recordPermissions(record, isFamily) {
  if (record.scaleCode === 'MMSE') {
    if (isFamily) return { effectiveActions: ['READ'], editableFieldIds: [] }
    if (record.status === 'PENDING_REVIEW')
      return { effectiveActions: ['READ', 'REVIEW'], editableFieldIds: [] }
    if (record.status === 'APPROVED')
      return { effectiveActions: ['READ'], editableFieldIds: [] }
    const editable = configurations.MMSE.filter((field) => !field.readOnly).map(
      (field) => field.fieldId,
    )
    return {
      effectiveActions: ['READ', 'ASSESS', 'SUBMIT'],
      editableFieldIds: editable,
    }
  }
  const editable =
    record.editableFieldIds ??
    configurations[record.scaleCode]
      .filter((field) => !field.readOnly && !field.visibleWhen?.length)
      .map((field) => field.fieldId)
  if (isFamily) {
    const familyEditable = editable.filter((fieldId) =>
      familyFields.has(fieldId),
    )
    return {
      effectiveActions: familyEditable.length ? ['READ', 'EDIT'] : ['READ'],
      editableFieldIds: familyEditable,
    }
  }
  return { effectiveActions: ['READ', 'EDIT'], editableFieldIds: editable }
}

// 预置演示患者与 MMSE 评估：家属/患者登录后可从「评估协助」直接点进去作答。
const seededPatientId = randomUUID()
patients.set(seededPatientId, {
  patientId: seededPatientId,
  hospitalId: 'h1',
  localNo: 'T019-001',
  name: '演示患者',
  gender: '女',
  birthDate: '1950-03-12',
  caseSource: '社区筛查',
})
const seededRecordId = randomUUID()
records.set(seededRecordId, {
  patientId: seededPatientId,
  recordId: seededRecordId,
  scaleCode: 'MMSE',
  scaleVersion: '1',
  status: 'DRAFT',
  revision: 0,
  answers: [],
})
// 另预置一份待复核的 MMSE 记录：待复核快照来自模拟患者问卷（28 / 30 分）。
const seededEntries = questionnaireEntries()
const seededReviewRecordId = randomUUID()
const seededSubmissionId = 'sub-' + randomUUID().slice(0, 8)
records.set(seededReviewRecordId, {
  patientId: seededPatientId,
  recordId: seededReviewRecordId,
  scaleCode: 'MMSE',
  scaleVersion: '1',
  status: 'PENDING_REVIEW',
  revision: 2,
  answers: [...seededEntries.answers, ...seededEntries.scores],
  latestSubmissionId: seededSubmissionId,
  submissions: [
    {
      submissionId: seededSubmissionId,
      sourceRevision: 1,
      submittedAt: new Date(Date.now() - 86400000 + 3600000).toISOString(),
      submittedBy: '演示医生',
      snapshot: {
        answers: seededEntries.answers,
        scores: seededEntries.scores,
      },
      reviewId: null,
      decision: null,
      reason: null,
      reviewedBy: null,
      reviewedAt: null,
    },
  ],
})
assessments.set(seededPatientId, [
  {
    assessmentId: randomUUID(),
    assessedAt: new Date().toISOString(),
    recordIds: [seededRecordId],
  },
  {
    assessmentId: randomUUID(),
    assessedAt: new Date(Date.now() - 86400000).toISOString(),
    recordIds: [seededReviewRecordId],
  },
])

function list(values, url) {
  const page = Number(url.searchParams.get('page') || 1)
  const size = Number(url.searchParams.get('size') || 20)
  return {
    items: values.slice((page - 1) * size, page * size),
    total: values.length,
    page,
    size,
  }
}
function summary({ answers, submissions, ...record }) {
  return record
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost')
  const path = url.pathname
  const sessionId = req.headers.cookie?.match(
    /(?:^|;\s*)t019-session=([^;]+)/,
  )?.[1]
  let session = sessions.get(sessionId)
  const send = (status, data, headers = {}) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    })
    res.end(data === undefined ? undefined : JSON.stringify(data))
  }
  const error = (status, code, message, extra) =>
    send(status, { code, message, ...extra })
  const cookie = (id) => ({
    'Set-Cookie': 't019-session=' + id + '; HttpOnly; SameSite=Lax; Path=/',
  })
  const begin = (identity) => {
    const id = randomUUID()
    session = { token: randomUUID(), identity }
    sessions.set(id, session)
    return id
  }
  if (path === '/api/auth/csrf') {
    const id = session ? sessionId : begin(null)
    return send(
      200,
      { headerName: 'X-XSRF-TOKEN', token: session.token },
      cookie(id),
    )
  }
  if (
    req.method !== 'GET' &&
    (!session || req.headers['x-xsrf-token'] !== session.token)
  ) {
    return error(403, 'CSRF_INVALID', '令牌已过期。')
  }
  let body
  if (req.method !== 'GET') {
    let input = ''
    for await (const chunk of req) {
      input += chunk
      if (input.length > 65536)
        return error(400, 'INVALID_REQUEST', '输入过长。')
    }
    try {
      body = input ? JSON.parse(input) : {}
    } catch {
      return error(400, 'INVALID_REQUEST', '无法读取输入。')
    }
  }
  if (path === '/api/auth/login' && req.method === 'POST') {
    const identity =
      body.username === 'doctor'
        ? account
        : body.username === 'family'
          ? family
          : null
    if (!identity || body.password !== 'test-fixture') {
      return error(401, 'AUTH_REQUIRED', '账号或密码错误。')
    }
    sessions.delete(sessionId)
    return send(200, identity, cookie(begin(identity)))
  }
  if (!session?.identity) return error(401, 'AUTH_REQUIRED', '请登录。')
  if (path === '/api/auth/me') return send(200, session.identity)
  const isFamily = session.identity === family
  if (path === '/api/auth/logout') {
    sessions.delete(sessionId)
    return send(204, undefined, {
      'Set-Cookie': 't019-session=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/',
    })
  }
  if (path.startsWith('/api/clinic/'))
    return clinic.handle(req, url, body, { isFamily, send, error })
  if (path === '/api/patients') {
    if (req.method === 'GET') {
      const keyword =
        url.searchParams.get('keyword')?.trim().toLowerCase() ?? ''
      const visible = [...patients.values()].filter(
        (patient) =>
          (!isFamily || patient.localNo === 'T019-001') &&
          (!keyword ||
            [patient.name, patient.localNo].some((value) =>
              value.toLowerCase().includes(keyword),
            )),
      )
      return send(200, list(visible.reverse(), url))
    }
    if (isFamily) return error(403, 'FORBIDDEN', '家属账号无法建档。')
    const { hospitalId, localNo, name, gender, birthDate, caseSource } = body
    if (
      hospitalId !== 'h1' ||
      !localNo?.trim() ||
      !name?.trim() ||
      !gender ||
      !birthDate ||
      !caseSource
    ) {
      return error(422, 'VALIDATION_FAILED', '请补齐患者资料。')
    }
    if ([...patients.values()].some((patient) => patient.localNo === localNo)) {
      return error(409, 'LOCAL_NO_CONFLICT', '本院已存在该患者编号。')
    }
    const patient = {
      patientId: randomUUID(),
      hospitalId,
      localNo,
      name,
      gender,
      birthDate,
      caseSource,
    }
    patients.set(patient.patientId, patient)
    assessments.set(patient.patientId, [])
    return send(201, patient)
  }
  const patientRoute = path.match(/^\/api\/patients\/([^/]+)(\/assessments)?$/)
  if (patientRoute) {
    const [, patientId, history] = patientRoute
    const patient = patients.get(patientId)
    if (!patient || (isFamily && patient.localNo !== 'T019-001'))
      return error(404, 'NOT_FOUND', '未找到患者。')
    if (!history) {
      if (req.method === 'GET') return send(200, patient)
      if (isFamily) return error(403, 'FORBIDDEN', '家属账号无法编辑档案。')
      const changes = Object.fromEntries(
        Object.entries(body).filter(([key]) =>
          ['name', 'gender', 'birthDate', 'caseSource'].includes(key),
        ),
      )
      Object.assign(patient, changes)
      return send(200, patient)
    }
    const evaluations = assessments.get(patientId)
    if (req.method === 'GET') {
      const visible = evaluations
        .map((item) => ({
          ...item,
          records: item.recordIds
            .map((id) => records.get(id))
            .filter(
              (record) => !isFamily || familyScales.includes(record.scaleCode),
            )
            .map(summary),
        }))
        .filter((item) => !isFamily || item.records.length)
      return send(200, list(visible, url))
    }
    if (isFamily) return error(403, 'FORBIDDEN', '家属账号无法创建评估。')
    const scales = Array.isArray(body.scales) ? body.scales : []
    if (
      !scales.length ||
      !body.assessedAt ||
      (scales.some((scale) => scale.scaleCode === 'MMSE') &&
        (scales.length !== 1 || body.confirmedProfileFields?.length)) ||
      scales.some(
        (scale) =>
          !configurations[scale.scaleCode] || scale.scaleVersion !== '1',
      )
    ) {
      return error(422, 'VALIDATION_FAILED', '请选择可用量表和评估时间。')
    }
    const visit = body.visitId
      ? clinic.findVisit(body.visitId, patientId)
      : undefined
    if (body.visitId && !visit)
      return error(404, 'NOT_FOUND', '未找到此患者可关联的接诊。')
    const created = scales.map((scale) => {
      const answers = []
      if (
        scale.scaleCode === 'DEMOGRAPHICS' &&
        body.confirmedProfileFields?.includes('birthDate') &&
        patient.birthDate
      ) {
        answers.push({
          fieldId: 'demographics.a3',
          occurrenceKey: 'default',
          answerState: 'ANSWERED',
          value: patient.birthDate,
        })
      }
      const record = {
        ...scale,
        patientId,
        recordId: randomUUID(),
        status: 'DRAFT',
        revision: 0,
        answers,
        effectiveActions: ['READ', 'EDIT'],
        editableFieldIds: configurations[scale.scaleCode]
          .filter((field) => !field.readOnly && !field.visibleWhen?.length)
          .map(({ fieldId }) => fieldId),
      }
      records.set(record.recordId, record)
      return record
    })
    const assessment = {
      assessmentId: randomUUID(),
      assessedAt: body.assessedAt,
      recordIds: created.map((record) => record.recordId),
    }
    evaluations.unshift(assessment)
    visit?.assessmentIds.push(assessment.assessmentId)
    return send(201, { ...assessment, records: created.map(summary) })
  }
  const recordRoute = path.match(
    /^\/api\/scale-records\/([^/]+)(?:\/(configuration|answers))?$/,
  )
  if (recordRoute) {
    const [, id, endpoint] = recordRoute
    const record = records.get(id)
    if (
      !record ||
      (isFamily &&
        (!familyScales.includes(record.scaleCode) ||
          patients.get(record.patientId)?.localNo !== 'T019-001'))
    ) {
      return error(404, 'NOT_FOUND', '未找到量表记录。')
    }
    const canReadField = ({ fieldId }) =>
      !isFamily || record.scaleCode === 'MMSE' || familyFields.has(fieldId)
    const perms = recordPermissions(record, isFamily)
    const editableIds = perms.editableFieldIds
    const canEditField = (fieldId) =>
      editableIds.includes(fieldId) && canReadField({ fieldId })
    if (!endpoint) {
      const split = splitEntries(record)
      const returned =
        record.status === 'RETURNED'
          ? record.submissions?.find(
              (item) => item.submissionId === record.latestSubmissionId,
            )
          : undefined
      return send(200, {
        recordId: record.recordId,
        scaleCode: record.scaleCode,
        scaleVersion: record.scaleVersion,
        ruleVersion:
          record.scaleCode === 'MMSE' ? 'ad-course-mmse-v1' : undefined,
        status: record.status,
        revision: record.revision,
        latestSubmissionId: record.latestSubmissionId,
        assessmentId: record.assessmentId,
        returnReview: returned && {
          reason: returned.reason,
          reviewedBy: returned.reviewedBy,
        },
        answers: split.answers.filter(canReadField),
        scores: split.scores.filter(canReadField),
        effectiveActions: perms.effectiveActions,
        editableFieldIds: editableIds.filter((fieldId) =>
          canReadField({ fieldId }),
        ),
      })
    }
    const config = configurations[record.scaleCode]
    if (endpoint === 'configuration')
      return send(200, {
        revisions: record.revision,
        revision: record.revision,
        fields: config.filter(canReadField),
      })
    // T-020：MMSE 记录按 T-018 语义保存（changes 原答/重试 + scoreChanges 评分）
    if (record.scaleCode === 'MMSE') {
      if (isFamily) return error(403, 'FORBIDDEN', '当前账号无操作权限')
      if (record.status !== 'DRAFT' && record.status !== 'RETURNED')
        return error(409, 'STATE_CONFLICT', '记录状态或提交对象不符')
      if (body.expectedRevision !== record.revision)
        return error(409, 'REVISION_CONFLICT', '记录修订号已变更')
      const changes = Array.isArray(body.changes) ? body.changes : []
      const scoreChanges = Array.isArray(body.scoreChanges)
        ? body.scoreChanges
        : []
      if (!changes.length && !scoreChanges.length)
        return error(400, 'INVALID_REQUEST', '请求格式有误')
      const validEntry = (answer, scoreGroup) => {
        const field = config.find(({ fieldId }) => fieldId === answer.fieldId)
        if (
          !field ||
          !canEditField(answer.fieldId) ||
          isScoreFieldId(answer.fieldId) !== scoreGroup ||
          answer.occurrenceKey !== 'default'
        )
          return false
        if (answer.answerState === 'ANSWERED')
          return validValue(field, answer.value)
        if (answer.answerState === 'UNANSWERED') return answer.value === null
        if (answer.answerState === 'UNABLE_TO_COMPLETE')
          return answer.value === null && field.type !== 'BOOLEAN'
        return false
      }
      const combined = [
        ...changes.map((answer) => ({ answer, scoreGroup: false })),
        ...scoreChanges.map((answer) => ({ answer, scoreGroup: true })),
      ]
      const invalid = combined.find(
        ({ answer, scoreGroup }) => !validEntry(answer, scoreGroup),
      )
      if (invalid) {
        const fieldId = invalid.answer?.fieldId
        return error(422, 'VALIDATION_FAILED', '提交的数据未通过校验', {
          fieldErrors: [
            {
              fieldId,
              occurrenceKey: invalid.answer?.occurrenceKey ?? null,
              path: null,
              message: '值、缺失状态或实例不合法',
            },
          ],
        })
      }
      const incoming = combined.map(({ answer }) => answer)
      // 同一请求开启重复呈现并填写重试（repeat_presented + retries）
      const byField = new Map(incoming.map((entry) => [entry.fieldId, entry]))
      const nextRetries = []
      for (const entry of incoming) {
        if (entry.fieldId.endsWith('.retries')) {
          const control = entry.fieldId.replace(
            /\.retries$/,
            '.repeat_presented',
          )
          const presented = byField.get(control)
          const current = (record.answers ?? []).find(
            (prior) => prior.fieldId === control,
          )
          const active =
            (presented ?? current)?.answerState === 'ANSWERED' &&
            (presented ?? current)?.value === true
          if (!active)
            return error(422, 'VALIDATION_FAILED', '提交的数据未通过校验', {
              fieldErrors: [
                {
                  fieldId: entry.fieldId,
                  occurrenceKey: 'default',
                  path: null,
                  message: '当前显示条件未满足',
                },
              ],
            })
        }
      }
      record.answers = (record.answers ?? [])
        .filter(
          (prior) => !incoming.some(({ fieldId }) => prior.fieldId === fieldId),
        )
        .concat(incoming)
      record.revision++
      const split = splitEntries(record)
      return send(200, {
        recordId: record.recordId,
        scaleCode: record.scaleCode,
        scaleVersion: record.scaleVersion,
        ruleVersion: 'ad-course-mmse-v1',
        status: record.status,
        revision: record.revision,
        answers: incoming.filter((entry) => !isScoreFieldId(entry.fieldId)),
        scores: incoming.filter((entry) => isScoreFieldId(entry.fieldId)),
        editableFieldIds: editableIds.filter((fieldId) =>
          canReadField({ fieldId }),
        ),
      })
    }
    if (body.expectedRevision !== record.revision)
      return error(409, 'REVISION_CONFLICT', '记录已更新，请读取最新草稿。')
    const changes = Array.isArray(body.changes) ? body.changes : []
    const invalid = changes.find((answer) => {
      const field = config.find(({ fieldId }) => fieldId === answer.fieldId)
      return (
        !field ||
        !canReadField(field) ||
        !canEditField(answer.fieldId) ||
        answer.occurrenceKey !== 'default' ||
        !(
          (answer.answerState === 'ANSWERED' &&
            validValue(field, answer.value)) ||
          (answer.answerState === 'UNANSWERED' && answer.value === null)
        )
      )
    })
    if (invalid)
      return error(422, 'VALIDATION_FAILED', '请核对作答。', {
        fieldErrors: [
          {
            fieldId: invalid.fieldId,
            occurrenceKey: invalid.occurrenceKey,
            message: '请选择题目允许的选项。',
          },
        ],
      })
    record.answers = record.answers
      .filter(
        (prior) => !changes.some(({ fieldId }) => prior.fieldId === fieldId),
      )
      .concat(changes)
    const affected = [...changes]
    const visible = config.filter((field) =>
      applicable(field, config, record.answers),
    )
    for (const field of config.filter((field) => field.visibleWhen?.length)) {
      const index = record.answers.findIndex(
        (answer) => answer.fieldId === field.fieldId,
      )
      const state = !visible.includes(field)
        ? 'NOT_APPLICABLE'
        : record.answers[index]?.answerState === 'NOT_APPLICABLE'
          ? 'UNANSWERED'
          : null
      if (!state) continue
      const result = {
        fieldId: field.fieldId,
        occurrenceKey: 'default',
        answerState: state,
        value: null,
      }
      if (index < 0) record.answers.push(result)
      else record.answers[index] = result
      affected.push(result)
    }
    record.editableFieldIds = visible
      .filter((field) => !field.readOnly)
      .map((field) => field.fieldId)
    record.revision++
    return send(200, {
      revision: record.revision,
      status: record.status,
      answers: affected.filter(canReadField),
    })
  }
  // T-020：真实提交、快照与复核（API 模式原型页使用）
  const reviewRoute = path.match(
    /^\/api\/scale-records\/([^/]+)\/submissions\/([^/]+)\/review$/,
  )
  if (reviewRoute && req.method === 'POST') {
    const [, id, submissionId] = reviewRoute
    const record = records.get(id)
    if (!record || record.scaleCode !== 'MMSE')
      return error(404, 'NOT_FOUND', '未找到量表记录。')
    if (isFamily) return error(403, 'FORBIDDEN', '当前账号无操作权限')
    const submission = (record.submissions ?? []).find(
      (item) => item.submissionId === submissionId,
    )
    if (
      !submission ||
      record.status !== 'PENDING_REVIEW' ||
      submission.reviewId
    )
      return error(409, 'STATE_CONFLICT', '记录状态或提交对象不符')
    if (body.expectedRevision !== record.revision)
      return error(409, 'REVISION_CONFLICT', '记录修订号已变更')
    const decision = body.decision
    if (decision !== 'APPROVE' && decision !== 'RETURN')
      return error(422, 'VALIDATION_FAILED', '提交的数据未通过校验', {
        fieldErrors: [
          {
            fieldId: null,
            occurrenceKey: null,
            path: 'decision',
            message: '请选择通过或退回',
          },
        ],
      })
    const reason = String(body.reason ?? '').trim()
    if (
      (decision === 'APPROVE' && reason !== '') ||
      (decision === 'RETURN' && (reason === '' || reason.length > 1000))
    )
      return error(422, 'VALIDATION_FAILED', '提交的数据未通过校验', {
        fieldErrors: [
          {
            fieldId: null,
            occurrenceKey: null,
            path: 'reason',
            message: '仅退回时填写原因，长度为 1 至 1000 字符',
          },
        ],
      })
    const reviewId = 'rev-' + randomUUID().slice(0, 8)
    submission.reviewId = reviewId
    submission.decision = decision
    submission.reason = decision === 'RETURN' ? reason : null
    submission.reviewedBy = session.identity.displayName
    submission.reviewedAt = new Date().toISOString()
    record.status = decision === 'APPROVE' ? 'APPROVED' : 'RETURNED'
    record.revision++
    return send(201, {
      recordId: record.recordId,
      submissionId,
      reviewId,
      status: record.status,
      revision: record.revision,
    })
  }
  const submissionRoute = path.match(
    /^\/api\/scale-records\/([^/]+)\/submissions(?:\/([^/]+))?$/,
  )
  if (submissionRoute) {
    const [, id, submissionId] = submissionRoute
    const record = records.get(id)
    if (
      !record ||
      record.scaleCode !== 'MMSE' ||
      (isFamily && patients.get(record.patientId)?.localNo !== 'T019-001')
    )
      return error(404, 'NOT_FOUND', '未找到量表记录。')
    if (req.method === 'POST' && !submissionId) {
      if (isFamily) return error(403, 'FORBIDDEN', '当前账号无操作权限')
      if (record.status !== 'DRAFT' && record.status !== 'RETURNED')
        return error(409, 'STATE_CONFLICT', '记录状态或提交对象不符')
      if (body.expectedRevision !== record.revision)
        return error(409, 'REVISION_CONFLICT', '记录修订号已变更')
      const split = splitEntries(record)
      const missing = []
      for (let n = 1; n <= 30; n++) {
        const fieldId = 'mmse.item_' + String(n).padStart(2, '0') + '.score'
        const entry = split.scores.find((item) => item.fieldId === fieldId)
        const scored =
          entry &&
          (entry.answerState === 'UNABLE_TO_COMPLETE' ||
            (entry.answerState === 'ANSWERED' &&
              (entry.value === 0 || entry.value === 1)))
        if (!scored)
          missing.push({
            fieldId,
            occurrenceKey: 'default',
            path: null,
            message: '请填写当前适用的必填字段',
          })
      }
      if (missing.length)
        return error(422, 'VALIDATION_FAILED', '提交的数据未通过校验', {
          fieldErrors: missing,
        })
      const newSubmissionId = 'sub-' + randomUUID().slice(0, 8)
      record.submissions = record.submissions ?? []
      record.submissions.unshift({
        submissionId: newSubmissionId,
        sourceRevision: record.revision,
        submittedAt: new Date().toISOString(),
        submittedBy: session.identity.displayName,
        snapshot: split,
        reviewId: null,
        decision: null,
        reason: null,
        reviewedBy: null,
        reviewedAt: null,
      })
      record.latestSubmissionId = newSubmissionId
      record.status = 'PENDING_REVIEW'
      record.revision++
      return send(201, {
        recordId: record.recordId,
        submissionId: newSubmissionId,
        status: 'PENDING_REVIEW',
        revision: record.revision,
      })
    }
    if (req.method === 'GET' && submissionId) {
      const submission = (record.submissions ?? []).find(
        (item) => item.submissionId === submissionId,
      )
      if (!submission) return error(404, 'NOT_FOUND', '未找到提交快照。')
      const out = {
        recordId: record.recordId,
        submissionId,
        submittedAt: submission.submittedAt,
        submittedBy: submission.submittedBy,
        answers: (submission.snapshot?.answers ?? []).filter(
          (entry) => !isScoreFieldId(entry.fieldId),
        ),
        scores: (submission.snapshot?.scores ?? []).filter((entry) =>
          isScoreFieldId(entry.fieldId),
        ),
      }
      if (submission.reviewId)
        out.review = {
          reviewId: submission.reviewId,
          decision: submission.decision,
          reason: submission.reason,
          reviewedBy: submission.reviewedBy,
          reviewedAt: submission.reviewedAt,
        }
      return send(200, out)
    }
  }
  return error(404, 'NOT_FOUND', '未找到接口。')
}

const fixture = createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error(error.message)
    if (!res.headersSent)
      res.writeHead(500, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({ code: 'INTERNAL_ERROR', message: '模拟接口暂不可用。' }),
    )
  })
})
await new Promise((resolve, reject) => {
  fixture.once('error', reject)
  fixture.listen(0, '127.0.0.1', resolve)
})
const apiPort = fixture.address().port
process.env.AD_SCALE_API_TARGET = 'http://127.0.0.1:' + apiPort
const demoPort = Number(process.env.AD_SCALE_DEMO_PORT || 52921)
process.env.VITE_CLINIC_DEMO = 'true'
for (const code of ['SCD_Q9', 'DEMOGRAPHICS', 'MEDICAL_HISTORY', 'FAQ']) {
  process.env['VITE_' + code + '_VERSION'] = '1'
}
const { createServer: createViteServer } = await import(
  pathToFileURL(join(process.cwd(), 'node_modules/vite/dist/node/index.js'))
    .href
)
try {
  const frontend = await createViteServer({
    cacheDir: 'node_modules/.vite-t019-demo-' + demoPort,
    server: { host: '127.0.0.1', port: demoPort, strictPort: true },
  })
  await frontend.listen()
  frontend.printUrls()
} catch (error) {
  console.error(error)
  fixture.close()
  process.exitCode = 1
}
