import type {
  Answer,
  AnswerCode,
  AnswerValue,
  ScaleConfigurationField,
  ScaleField,
} from '../../api/assessment'

const inputTypes: Readonly<Record<string, ScaleField['type']>> = {
  CHOICE: 'single',
  RATING: 'single',
  DERIVED: 'number',
  CHOICES: 'multiple',
  NUMBER: 'number',
  INTEGER: 'integer',
  INTEGER_OR_NA: 'integer_or_na',
  DATE: 'date',
  TIME: 'time',
  TEXT: 'text',
  single: 'single',
  multiple: 'multiple',
  integer: 'integer',
  integer_or_na: 'integer_or_na',
  number: 'number',
  date: 'date',
  time: 'time',
  text: 'text',
}

export function normalizeScaleField({
  label,
  type,
  options,
  displayCondition,
  ...field
}: ScaleConfigurationField): ScaleField {
  const choices =
    options && !Array.isArray(options)
      ? Object.entries(options).map(([code, label]) => {
          // T-018 returns these choice codes as JSON numbers in saved answers.
          const value = /^(0|[1-9][0-9]{0,8})$/.test(code) ? Number(code) : code
          return { label, value }
        })
      : options
  const visibleWhen =
    displayCondition?.operator === 'EQUALS'
      ? [
          {
            fieldId: displayCondition.fieldId,
            occurrenceKey: displayCondition.occurrenceKey,
            values: [displayCondition.value],
          },
        ]
      : displayCondition?.operator === 'IN'
        ? [
            {
              fieldId: displayCondition.fieldId,
              occurrenceKey: displayCondition.occurrenceKey,
              values: displayCondition.values,
            },
          ]
        : displayCondition?.operator === 'IS_NULL'
          ? [
              {
                fieldId: displayCondition.fieldId,
                occurrenceKey: displayCondition.occurrenceKey,
                values: [],
                isNull: true,
              },
            ]
          : field.visibleWhen

  return {
    ...field,
    label: label ?? field.fieldId,
    type: type ? inputTypes[type] : undefined,
    options: choices,
    visibleWhen,
    readOnly: field.readOnly || type === 'DERIVED',
    manualRating: type === 'RATING',
  }
}

export const fieldKey = ({
  fieldId,
  occurrenceKey = 'default',
}: {
  fieldId: string
  occurrenceKey?: string
}) => JSON.stringify([fieldId, occurrenceKey])

export function sameValue(first: AnswerValue, second: AnswerValue) {
  if (Array.isArray(first) && Array.isArray(second)) {
    return (
      first.length === second.length &&
      first.every((value, index) => value === second[index])
    )
  }
  return first === second
}

export function sameAnswer(first?: Answer, second?: Answer) {
  return (
    (first?.answerState ?? 'UNANSWERED') ===
      (second?.answerState ?? 'UNANSWERED') &&
    sameValue(first?.value ?? null, second?.value ?? null)
  )
}

export function reconcileDraftChanges(
  original: Record<string, Answer>,
  latest: Record<string, Answer>,
  draft: Record<string, Answer>,
  editableKeys: ReadonlySet<string>,
  deferredKeys: ReadonlySet<string> = new Set(),
) {
  const changes: Record<string, Answer> = {}
  const conflicts: string[] = []
  const deferred: string[] = []
  let discarded = 0
  for (const [key, answer] of Object.entries(draft)) {
    if (sameAnswer(latest[key], answer)) continue
    if (!editableKeys.has(key)) {
      if (deferredKeys.has(key)) {
        changes[key] = answer
        deferred.push(key)
      } else discarded++
      continue
    }
    changes[key] = answer
    if (!sameAnswer(original[key], latest[key])) conflicts.push(key)
  }
  return { changes, conflicts, deferred, discarded }
}

export async function readConsistentScale<
  T extends { revision?: number },
  R extends { revision: number },
>(readConfiguration: () => Promise<T>, readRecord: () => Promise<R>) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const [configuration, record] = await Promise.all([
      readConfiguration(),
      readRecord(),
    ])
    if (
      configuration.revision === undefined ||
      configuration.revision === record.revision
    ) {
      return { configuration, record }
    }
  }
  throw new Error('量表记录正在更新，请重新读取。')
}

export function visibleFields(
  fields: ScaleField[],
  answerFor: (field: ScaleField) => Answer | undefined,
) {
  const byKey = new Map(fields.map((field) => [fieldKey(field), field]))
  const visiting = new Set<string>()
  const results = new Map<string, boolean>()
  function applicable(field: ScaleField): boolean {
    const key = fieldKey(field)
    const previous = results.get(key)
    if (previous !== undefined) return previous
    if (visiting.has(key)) return false
    visiting.add(key)
    const rules = field.visibleWhen ?? []
    // If the configuration omits an unreadable controlling field, the server
    // has already evaluated the condition without disclosing its answer.
    const result = rules.every((rule) => {
      const dependency = byKey.get(fieldKey(rule))
      if (!dependency) return field.applicable === true
      if (!applicable(dependency)) return false
      const answer = answerFor(dependency)
      if (rule.isNull) {
        return (
          !answer ||
          answer.answerState === 'UNANSWERED' ||
          answer.value === null
        )
      }
      if (answer?.answerState !== 'ANSWERED' || answer.value === null)
        return false
      const selected = Array.isArray(answer.value)
        ? answer.value
        : [answer.value]
      return selected.some((value) => rule.values.includes(value))
    })
    visiting.delete(key)
    results.set(key, result)
    return result
  }

  return fields.filter(applicable)
}

export function toggleOption(
  field: ScaleField,
  current: AnswerValue,
  code: AnswerCode,
  checked: boolean,
): AnswerValue {
  const selected = Array.isArray(current) ? current : []
  const options = field.options ?? []
  const option = options.find(({ value }) => value === code)
  if (!option) return current
  if (option.exclusive && checked) return [code]
  const next = options
    .filter(({ value, exclusive }) =>
      value === code
        ? checked
        : selected.includes(value) && (!checked || !exclusive),
    )
    .map(({ value }) => value)
  return next.length ? next : null
}
