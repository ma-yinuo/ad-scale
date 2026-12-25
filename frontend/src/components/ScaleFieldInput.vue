<script setup lang="ts">
import { computed } from 'vue'
import type {
  Answer,
  AnswerCode,
  AnswerValue,
  ScaleField,
} from '../api/assessment'
import { fieldKey, toggleOption } from '../pages/forms/formRules'

const props = defineProps<{
  field: ScaleField
  answer?: Answer
  index: number
  disabled: boolean
  pendingPermission?: boolean
  error?: string
}>()
const emit = defineEmits<{ change: [value: AnswerValue] }>()
const id = computed(() => 'scale-field-' + props.index)
const inputType = computed(() =>
  props.field.type === 'integer' || props.field.type === 'number'
    ? 'number'
    : props.field.type === 'date'
      ? 'date'
      : 'text',
)
const value = computed(() =>
  props.answer?.answerState === 'ANSWERED' ? props.answer.value : null,
)
const displayValue = computed(() => {
  if (value.value === null)
    return props.answer?.answerState === 'NOT_APPLICABLE' ? '不适用' : '未记录'
  const entries = Array.isArray(value.value) ? value.value : [value.value]
  return entries
    .map(
      (entry) =>
        props.field.options?.find((option) => option.value === entry)?.label ??
        String(entry),
    )
    .join('、')
})

function editScalar(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.validity.badInput) return
  if (input.value === '') emit('change', null)
  else
    emit('change', input.type === 'number' ? input.valueAsNumber : input.value)
}

function editMultiple(code: AnswerCode, event: Event) {
  emit(
    'change',
    toggleOption(
      props.field,
      value.value,
      code,
      (event.target as HTMLInputElement).checked,
    ),
  )
}
</script>

<template>
  <fieldset
    class="question"
    :disabled="disabled"
    :aria-describedby="error ? id + '-error' : undefined"
  >
    <legend>{{ index + 1 }}. {{ field.label }}</legend>
    <p v-if="field.readOnly" class="muted">{{ displayValue }}</p>
    <div v-else-if="field.options?.length" class="options">
      <label
        v-for="option in field.options"
        :key="JSON.stringify(option.value)"
        class="option"
      >
        <input
          v-if="field.type === 'multiple'"
          type="checkbox"
          :checked="Array.isArray(value) && value.includes(option.value)"
          :aria-invalid="Boolean(error)"
          @change="editMultiple(option.value, $event)"
        />
        <input
          v-else
          type="radio"
          :name="fieldKey(field)"
          :checked="value === option.value"
          :aria-invalid="Boolean(error)"
          @change="emit('change', option.value)"
        />
        {{ option.label }}
      </label>
      <button
        v-if="!disabled && value !== null"
        type="button"
        class="text-button"
        :aria-label="'清除第 ' + (index + 1) + ' 题答案'"
        @click="emit('change', null)"
      >
        清除
      </button>
    </div>
    <input
      v-else
      :id="id"
      class="scale-scalar"
      :type="inputType"
      :step="
        field.type === 'integer'
          ? 1
          : field.type === 'number'
            ? 'any'
            : undefined
      "
      :value="value ?? ''"
      :aria-label="field.label"
      :aria-invalid="Boolean(error)"
      :aria-describedby="error ? id + '-error' : undefined"
      @input="editScalar"
    />
    <p v-if="pendingPermission" class="muted">保存前置答案后可填写此项。</p>
    <p v-if="error" :id="id + '-error'" class="field-error">{{ error }}</p>
  </fieldset>
</template>
