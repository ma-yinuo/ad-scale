import assert from 'node:assert/strict'
import test from 'node:test'
import {
  fieldKey,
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
