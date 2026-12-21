<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { RouterLink, onBeforeRouteLeave } from 'vue-router'
import { ApiError, apiGet, apiWrite, errorMessage } from '../../api/client'
import { identity } from '../../api/session'
import {
  recordPath,
  recordStatus,
  scdCode,
  type Answer,
  type AnswerValue,
  type DraftResult,
  type ScaleConfiguration,
  type ScaleField,
  type ScaleRecord,
} from '../../api/assessment'

const { patientId, recordId } = defineProps<{
  patientId: string
  recordId: string
}>()
const path = recordPath(recordId)
const record = ref<ScaleRecord>()
const fields = ref<ScaleField[]>([])
const saved = ref<Record<string, Answer>>({})
const changes = ref<Record<string, Answer>>({})
const errors = ref<Record<string, string>>({})
const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const saveError = ref('')
const needsReload = ref(false)
const savedMessage = ref('')
const errorSummary = ref<HTMLElement>()
const key = (field: { fieldId: string; occurrenceKey?: string }) =>
  JSON.stringify([field.fieldId, field.occurrenceKey ?? 'default'])
const canEdit = computed(() => record.value?.effectiveActions.includes('EDIT'))
const dirty = computed(() => Object.keys(changes.value).length > 0)
const optionFields = computed(() =>
  fields.value.filter((field) => field.options?.length),
)
const answered = computed(
  () =>
    optionFields.value.filter(
      (field) => current(field)?.answerState === 'ANSWERED',
    ).length,
)

function current(field: ScaleField) {
  return changes.value[key(field)] ?? saved.value[key(field)]
}

function editable(field: ScaleField) {
  return Boolean(
    canEdit.value && record.value?.editableFieldIds.includes(field.fieldId),
  )
}

function update(field: ScaleField, value: AnswerValue) {
  const fieldKey = key(field)
  const answerState = value === null ? 'UNANSWERED' : 'ANSWERED'
  const previous = saved.value[fieldKey]
  if (
    (previous?.answerState ?? 'UNANSWERED') === answerState &&
    (previous?.value ?? null) === value
  ) {
    delete changes.value[fieldKey]
  } else {
    changes.value[fieldKey] = {
      fieldId: field.fieldId,
      occurrenceKey: field.occurrenceKey ?? 'default',
      answerState,
      value,
    }
  }
  delete errors.value[fieldKey]
  savedMessage.value = ''
}

async function load(keepChanges = false) {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    const [configuration, detail] = await Promise.all([
      apiGet<ScaleConfiguration>(path + '/configuration'),
      apiGet<ScaleRecord>(path),
    ])
    if (detail.scaleCode !== scdCode)
      throw new Error('当前录入页仅支持 SCD-Q9。')
    if (
      !Array.isArray(configuration.fields) ||
      !configuration.fields.some((field) => field.options?.length)
    ) {
      throw new Error('未收到可用的 SCD-Q9 题目配置。请检查接口配置后重试。')
    }
    fields.value = configuration.fields
    record.value = detail
    saved.value = Object.fromEntries(
      detail.answers.map((answer) => [key(answer), answer]),
    )
    if (!keepChanges) changes.value = {}
    errors.value = {}
    needsReload.value = false
    saveError.value = ''
    if (keepChanges) {
      for (const [fieldKey, answer] of Object.entries(changes.value)) {
        if (
          saved.value[fieldKey]?.value === answer.value &&
          saved.value[fieldKey]?.answerState === answer.answerState
        ) {
          delete changes.value[fieldKey]
        }
        if (!detail.editableFieldIds.includes(answer.fieldId)) {
          saveError.value =
            '部分改动已不可编辑。请核对最新记录，再重新打开此页。'
          needsReload.value = true
        }
      }
      savedMessage.value = '已读入最新记录。请核对页面上的改动。'
    }
  } catch (error) {
    loadError.value = errorMessage(error)
  } finally {
    loading.value = false
  }
}

async function save() {
  if (
    !record.value ||
    !canEdit.value ||
    !dirty.value ||
    saving.value ||
    needsReload.value
  )
    return
  saving.value = true
  saveError.value = ''
  savedMessage.value = ''
  errors.value = {}
  try {
    const result = await apiWrite<DraftResult>(path + '/answers', 'PATCH', {
      expectedRevision: record.value.revision,
      changes: Object.values(changes.value),
    })
    // The PATCH response contains affected answers. Reload the full record and current permissions.
    Object.assign(
      saved.value,
      Object.fromEntries(result.answers.map((answer) => [key(answer), answer])),
    )
    record.value = {
      ...record.value,
      revision: result.revision,
      status: result.status,
    }
    changes.value = {}
    savedMessage.value = '草稿已保存。'
    await load()
    if (loadError.value) needsReload.value = true
  } catch (error) {
    if (error instanceof ApiError) {
      errors.value = Object.fromEntries(
        error.fieldErrors
          .filter((field) => field.fieldId)
          .map((field) => [
            key({
              fieldId: field.fieldId!,
              occurrenceKey: field.occurrenceKey,
            }),
            field.message,
          ]),
      )
      needsReload.value =
        error.code === 'REVISION_CONFLICT' || error.code === 'STATE_CONFLICT'
    }
    saveError.value = errorMessage(error)
    await nextTick()
    errorSummary.value?.focus()
  } finally {
    saving.value = false
  }
}

onMounted(() => load())
onBeforeRouteLeave(
  () =>
    !identity.value ||
    (!saving.value &&
      (!dirty.value || window.confirm('当前还有未保存的改动，确定离开吗？'))),
)
</script>

<template>
  <RouterLink class="back-link" :to="{ name: 'patient', params: { patientId } }"
    >返回患者档案</RouterLink
  >
  <header class="page-heading">
    <div>
      <h1>SCD-Q9</h1>
      <p class="muted">
        主观认知下降自测表<template v-if="record">
          · 版本 {{ record.scaleVersion }}</template
        >
      </p>
    </div>
    <span v-if="record" class="status">{{ recordStatus(record.status) }}</span>
  </header>

  <p v-if="loading" class="muted" role="status">正在读取量表记录…</p>
  <div v-if="loadError" class="stack">
    <p class="error" role="alert">{{ loadError }}</p>
    <button v-if="!needsReload" class="button" @click="load()">重试</button>
  </div>

  <form v-if="record" class="panel scale-form" @submit.prevent="save">
    <div class="section-heading">
      <h2>量表作答</h2>
      <span class="muted">已答 {{ answered }} / {{ optionFields.length }}</span>
    </div>
    <p v-if="!canEdit" class="muted">此记录当前仅可查看。</p>

    <fieldset
      v-for="(field, index) in optionFields"
      :key="key(field)"
      class="question"
      :disabled="saving || loading || !editable(field)"
      :aria-describedby="
        errors[key(field)] ? 'question-error-' + index : undefined
      "
    >
      <legend>{{ index + 1 }}. {{ field.label }}</legend>
      <div class="options">
        <label
          v-for="option in field.options"
          :key="JSON.stringify(option.value)"
          class="option"
        >
          <input
            type="radio"
            :name="key(field)"
            :checked="
              current(field)?.answerState === 'ANSWERED' &&
              current(field)?.value === option.value
            "
            :aria-invalid="Boolean(errors[key(field)])"
            @change="update(field, option.value)"
          />
          {{ option.label }}
        </label>
        <button
          v-if="editable(field) && current(field)?.answerState === 'ANSWERED'"
          type="button"
          class="text-button"
          :aria-label="'清除第 ' + (index + 1) + ' 题答案'"
          @click="update(field, null)"
        >
          清除
        </button>
      </div>
      <p
        v-if="errors[key(field)]"
        :id="'question-error-' + index"
        class="field-error"
      >
        {{ errors[key(field)] }}
      </p>
    </fieldset>

    <footer class="save-bar">
      <p
        v-if="saveError"
        ref="errorSummary"
        tabindex="-1"
        role="alert"
        class="error"
      >
        {{ saveError }}
      </p>
      <div class="actions">
        <button
          v-if="canEdit"
          class="button primary"
          :disabled="saving || loading || !dirty || needsReload"
        >
          {{ saving ? '正在保存…' : '保存草稿' }}
        </button>
        <button
          v-if="needsReload"
          class="button"
          type="button"
          :disabled="loading || saving"
          @click="load(dirty)"
        >
          {{ dirty ? '读取最新记录并保留改动' : '重新读取' }}
        </button>
        <span class="muted" role="status">{{
          savedMessage || (dirty ? '有未保存的改动' : '')
        }}</span>
      </div>
    </footer>
  </form>
</template>
