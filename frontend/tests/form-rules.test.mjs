import assert from 'node:assert/strict'
import test from 'node:test'
import {
  fieldKey,
  normalizeScaleField,
  readConsistentScale,
  reconcileDraftChanges,
  sameValue,
  toggleOption,
  visibleFields,
} from '../src/pages/forms/formRules.ts'

const parent = { fieldId: 'faq.informant_present' }
const relation = {
  fieldId: 'faq.informant_relation',
  visibleWhen: [{ fieldId: parent.fieldId, values: [1] }],
}
const detail = {
  fieldId: 'faq.informant_relation_detail',
  visibleWhen: [{ fieldId: relation.fieldId, values: [3] }],
}

test('ordinary scale configuration from T-018 yields typed inputs and original choice codes', () => {
  const faq = normalizeScaleField({
    fieldId: 'faq.item_01.answer',
    label: '使用电话',
    type: 'CHOICE',
    options: { 0: '无困难', 1: '需指导监督', NA: '不适合或从不做' },
  })
  assert.equal(faq.type, 'single')
  assert.deepEqual(faq.options, [
    { value: 0, label: '无困难' },
    { value: 1, label: '需指导监督' },
    { value: 'NA', label: '不适合或从不做' },
  ])
  const field = { fieldId: 'sample' }
  assert.equal(
    normalizeScaleField({ ...field, type: 'INTEGER' }).type,
    'integer',
  )
  assert.equal(normalizeScaleField({ ...field, type: 'DATE' }).type, 'date')
  assert.equal(
    normalizeScaleField({ ...field, type: 'DERIVED' }).readOnly,
    true,
  )

  const legacy = normalizeScaleField({
    ...field,
    type: 'multiple',
    options: [
      { value: '02', label: '原码 02' },
      { value: 'NA', label: '不适用', exclusive: true },
    ],
  })
  assert.equal(legacy.type, 'multiple')
  assert.deepEqual(toggleOption(legacy, ['02'], 'NA', true), ['NA'])
})

test('server display conditions match the numeric choice after save and reload', () => {
  const parent = normalizeScaleField({
    fieldId: 'history.b2',
    occurrenceKey: 'default',
    type: 'CHOICE',
    options: { 1: '是', 2: '否' },
  })
  const child = normalizeScaleField({
    fieldId: 'history.b2_1',
    type: 'INTEGER',
    displayCondition: {
      fieldId: parent.fieldId,
      occurrenceKey: 'default',
      operator: 'EQUALS',
      value: 1,
    },
  })
  const visible = (value) =>
    visibleFields([parent, child], (field) =>
      field === parent ? { value, answerState: 'ANSWERED' } : undefined,
    )
  assert.deepEqual(visible(parent.options[0].value), [parent, child])
  assert.deepEqual(visible(1), [parent, child])
  assert.deepEqual(visible(2), [parent])
})

test('a field-only grant uses server applicability when the controlling field is absent', () => {
  const child = normalizeScaleField({
    fieldId: 'demographics.a7_other',
    type: 'TEXT',
    applicable: true,
    displayCondition: {
      fieldId: 'demographics.a7',
      operator: 'EQUALS',
      value: 5,
    },
  })
  assert.deepEqual(
    visibleFields([child], () => undefined),
    [child],
  )
  assert.deepEqual(
    visibleFields([{ ...child, applicable: false }], () => undefined),
    [],
  )
  const parent = { fieldId: 'demographics.a7' }
  assert.deepEqual(
    visibleFields([parent, child], () => ({
      answerState: 'ANSWERED',
      value: 1,
    })),
    [parent],
  )
})

test('draft reload detects only divergent edits and discards writes that lost permission', () => {
  const answer = (value) => ({ value, answerState: 'ANSWERED' })
  const old = {
    same: answer(1),
    overlap: answer(1),
    local: answer(1),
    revoked: answer(1),
  }
  const latest = { same: answer(2), overlap: answer(3), local: answer(1) }
  const draft = {
    same: answer(2),
    overlap: answer(2),
    local: answer(2),
    revoked: answer(2),
  }
  assert.deepEqual(
    reconcileDraftChanges(
      old,
      latest,
      draft,
      new Set(['same', 'overlap', 'local']),
    ),
    {
      changes: { overlap: answer(2), local: answer(2) },
      conflicts: ['overlap'],
      deferred: [],
      discarded: 1,
    },
  )
})

test('a temporarily inapplicable answer survives a conflict reload', () => {
  const answer = { answerState: 'ANSWERED', value: 12 }
  const latest = { child: { answerState: 'NOT_APPLICABLE', value: null } }
  const result = reconcileDraftChanges(
    {},
    latest,
    { child: answer },
    new Set(),
    new Set(['child']),
  )
  assert.deepEqual(result.changes, { child: answer })
  assert.deepEqual(result.deferred, ['child'])
  assert.deepEqual(result.conflicts, [])
})

test('detail and configuration are read again when revisions disagree', async () => {
  let reads = 0
  const { configuration, record } = await readConsistentScale(
    async () => ({ revision: ++reads }),
    async () => ({ revision: 2 }),
  )
  assert.equal(configuration.revision, record.revision)
  assert.equal(reads, 2)
})

test('a closed parent hides its entire follow-up chain even with a previous answer', () => {
  const answers = new Map([
    [fieldKey(parent), { value: 1, answerState: 'ANSWERED' }],
    [fieldKey(relation), { value: 3, answerState: 'ANSWERED' }],
  ])
  const applicable = () =>
    visibleFields([parent, relation, detail], (field) =>
      answers.get(fieldKey(field)),
    )
  assert.deepEqual(applicable(), [parent, relation, detail])
  answers.set(fieldKey(parent), { value: 2, answerState: 'ANSWERED' })
  assert.deepEqual(applicable(), [parent])
})

test('condition matching preserves numeric zero, active NA, blank and occurrence keys', () => {
  const answer = { fieldId: 'row', occurrenceKey: 'a' }
  const another = { ...answer, occurrenceKey: 'b' }
  const followUp = {
    fieldId: 'child',
    visibleWhen: [{ ...another, values: [0] }],
  }
  const values = new Map([
    [fieldKey(answer), { value: 0, answerState: 'ANSWERED' }],
    [fieldKey(another), { value: 'NA', answerState: 'ANSWERED' }],
  ])
  const applicable = () =>
    visibleFields([answer, another, followUp], (field) =>
      values.get(fieldKey(field)),
    )
  assert.equal(applicable().includes(followUp), false)
  values.set(fieldKey(another), { value: null, answerState: 'UNANSWERED' })
  assert.equal(applicable().includes(followUp), false)
  values.set(fieldKey(another), { value: 0, answerState: 'ANSWERED' })
  assert.equal(applicable().includes(followUp), true)
  assert.equal(sameValue('NA', null), false)
  assert.equal(sameValue(0, '0'), false)
})

test('multi-select preserves configured ordering and exclusive NA code', () => {
  const field = {
    options: [{ value: 1 }, { value: 3 }, { value: 6, exclusive: true }],
  }
  const chosen = toggleOption(field, [3], 1, true)
  assert.equal(sameValue(chosen, [1, 3]), true)
  assert.deepEqual(toggleOption(field, chosen, 6, true), [6])
  assert.deepEqual(toggleOption(field, [6], 3, true), [3])
  assert.equal(toggleOption(field, [3], 3, false), null)
})
