import type {
  Answer,
  AnswerCode,
  AnswerValue,
  ScaleField,
} from '../../api/assessment'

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
    const result = (field.visibleWhen ?? []).every((rule) => {
      const dependency = byKey.get(fieldKey(rule))
      if (!dependency || !applicable(dependency)) return false
      const answer = answerFor(dependency)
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
