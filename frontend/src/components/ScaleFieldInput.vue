<script setup lang="ts">
import { computed } from 'vue'
import type {
  Answer,
  AnswerCode,
  AnswerValue,
  ScaleField,
} from '../api/assessment'
import { fieldKey, toggleOption } from '../pages/forms/formRules'
import SpeechButton from './SpeechButton.vue'

const props = defineProps<{
  field: ScaleField
  answer?: Answer
  index: number
  disabled: boolean
  readOnly: boolean
  pendingPermission?: boolean
  error?: string
}>()
const emit = defineEmits<{
  change: [value: AnswerValue, answerState?: string]
}>()
const id = computed(() => 'scale-field-' + props.index)
const inputType = computed(() =>
  props.field.type === 'integer' ||
  props.field.type === 'integer_or_na' ||
  props.field.type === 'number'
    ? 'number'
    : props.field.type === 'date'
      ? 'date'
      : props.field.type === 'time'
        ? 'time'
        : 'text',
)
const allowsUnable = computed(() =>
  Boolean(props.field.answerStates?.includes('UNABLE_TO_COMPLETE')),
)
const isUnable = computed(
  () => props.answer?.answerState === 'UNABLE_TO_COMPLETE',
)
const allowsNotChecked = computed(() =>
  Boolean(props.field.answerStates?.includes('NOT_CHECKED')),
)
const isNotChecked = computed(() => props.answer?.answerState === 'NOT_CHECKED')
const value = computed(() =>
  props.answer?.answerState === 'ANSWERED' ? props.answer.value : null,
)
const displayValue = computed(() => {
  if (props.answer?.answerState === 'UNABLE_TO_COMPLETE') return '无法回答'
  if (props.answer?.answerState === 'NOT_CHECKED') return '未查'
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
    :disabled="disabled || readOnly"
    :aria-describedby="error ? id + '-error' : undefined"
  >
    <legend>
      {{ index + 1 }}. {{ field.label }}
      <SpeechButton
        :text="field.label"
        :label="'朗读第 ' + (index + 1) + ' 题：' + field.label"
      />
    </legend>
    <p v-if="readOnly" class="muted">{{ displayValue }}</p>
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
        v-if="!disabled && (value !== null || isUnable || isNotChecked)"
        type="button"
        class="text-button"
        :aria-label="'清除第 ' + (index + 1) + ' 题答案'"
        @click="emit('change', null, 'UNANSWERED')"
      >
        清除
      </button>
    </div>
    <template v-else>
      <input
        :id="id"
        class="scale-scalar"
        :type="value === 'NA' ? 'text' : inputType"
        :min="inputType === 'number' ? field.minimum : undefined"
        :max="inputType === 'number' ? field.maximum : undefined"
        :maxlength="inputType === 'text' ? field.maxLength : undefined"
        :step="
          field.type === 'integer' || field.type === 'integer_or_na'
            ? 1
            : field.type === 'number'
              ? 'any'
              : undefined
        "
        :value="value ?? ''"
        :readonly="value === 'NA'"
        :aria-label="field.label"
        :aria-invalid="Boolean(error)"
        :aria-describedby="error ? id + '-error' : undefined"
        @input="editScalar"
      />
      <button
        v-if="!disabled && field.type === 'integer_or_na'"
        type="button"
        class="text-button"
        :aria-pressed="value === 'NA'"
        @click="
          emit(
            'change',
            value === 'NA' ? null : 'NA',
            value === 'NA' ? 'UNANSWERED' : 'ANSWERED',
          )
        "
      >
        {{ value === 'NA' ? '改填月数' : '标为 NA' }}
      </button>
    </template>
    <div
      v-if="!readOnly && !disabled && (allowsUnable || allowsNotChecked)"
      class="options"
    >
      <button
        v-if="allowsUnable"
        type="button"
        class="text-button"
        :aria-pressed="isUnable"
        @click="
          emit('change', null, isUnable ? 'UNANSWERED' : 'UNABLE_TO_COMPLETE')
        "
      >
        {{ isUnable ? '取消无法回答' : '无法回答' }}
      </button>
      <button
        v-if="allowsNotChecked"
        type="button"
        class="text-button"
        :aria-pressed="isNotChecked"
        @click="
          emit('change', null, isNotChecked ? 'UNANSWERED' : 'NOT_CHECKED')
        "
      >
        {{ isNotChecked ? '取消未查' : '未查' }}
      </button>
    </div>
    <p v-if="pendingPermission" class="muted">保存前置答案后可填写此项。</p>
    <p v-if="error" :id="id + '-error'" class="field-error">{{ error }}</p>
  </fieldset>
</template>
