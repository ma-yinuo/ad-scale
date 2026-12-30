<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, onBeforeRouteLeave, useRoute } from 'vue-router'
import { ApiError, apiGet, apiWrite, errorMessage } from '../../api/client'
import { identity } from '../../api/session'
import ScaleFieldInput from '../../components/ScaleFieldInput.vue'
import {
  hasScalePrototype,
  scalePrototypeUrl,
  type MmsePrototypeQuery,
} from '../../router/mmsePrototype'
import {
  fieldKey as key,
  normalizeScaleField,
  readConsistentScale,
  reconcileDraftChanges,
  sameAnswer,
  visibleFields,
} from './formRules'
import {
  recordPath,
  recordStatus,
  ordinaryScale,
  complexScaleForm,
  type Assessment,
  type Page,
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
const route = useRoute()
const reportsBack = computed(() => {
  const {
    by,
    scope,
    keyword,
    start,
    end,
    scale,
    status,
    page,
    hospitalId,
    patientId: filterPatient,
    fromDate,
    toDate,
    search,
  } = route.query
  const crossMode = by === 'scale' || by === 'status'
  return {
    name: 'scales',
    query: {
      by,
      patientId: crossMode ? filterPatient : patientId,
      hospitalId,
      fromDate,
      toDate,
      search,
      scope,
      keyword,
      start,
      end,
      scale,
      status,
      page,
    },
  }
})
const record = ref<ScaleRecord>()
const fields = ref<ScaleField[]>([])
const saved = ref<Record<string, Answer>>({})
const changes = ref<Record<string, Answer>>({})
const conflictKeys = ref<string[]>([])
const deferredKeys = ref<string[]>([])
const errors = ref<Record<string, string>>({})
const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const saveError = ref('')
const needsReload = ref(false)
const savedMessage = ref('')
const errorSummary = ref<HTMLElement>()
const canEdit = computed(() =>
  record.value?.effectiveActions.some(
    (action) => action === 'EDIT' || action === 'ASSESS',
  ),
)
const dirty = computed(() => Object.keys(changes.value).length > 0)
const conflicts = computed(() =>
  fields.value.filter((field) => conflictKeys.value.includes(key(field))),
)
const scale = computed(
  () =>
    record.value &&
    (ordinaryScale(record.value.scaleCode) ??
      complexScaleForm(record.value.scaleCode)),
)
const visible = computed(() => visibleFields(fields.value, current))
const serverVisible = computed(
  () =>
    new Set(
      visibleFields(fields.value, (field) => saved.value[key(field)]).map(key),
    ),
)
const writableChanges = computed(() =>
  visible.value
    .filter(editable)
    .flatMap((field) =>
      changes.value[key(field)] ? [changes.value[key(field)]!] : [],
    ),
)
const ratingKeys = computed(
  () => new Set(fields.value.filter((field) => field.manualRating).map(key)),
)
const visibleQuestions = computed(() =>
  visible.value.filter((field) => !field.readOnly),
)
const answered = computed(
  () =>
    visibleQuestions.value.filter(
      (field) => current(field)?.answerState === 'ANSWERED',
    ).length,
)
const groups = computed(() => {
  const sections = new Map<string, { field: ScaleField; index: number }[]>()
  const scd = record.value?.scaleCode === 'SCD-Q9'
  visible.value.forEach((field, index) => {
    const range = index < 5 ? '第 1 至 5 题' : '第 6 至 9 题'
    const title =
      field.section ||
      (scd && !field.readOnly ? '量表填写 · ' + range : '量表作答')
    const items = sections.get(title) ?? []
    items.push({ field, index })
    sections.set(title, items)
  })
  return Array.from(sections, ([title, items], index) => {
    const questions = items.filter(({ field }) => !field.readOnly)
    return {
      id: 'scale-section-' + index,
      title,
      items,
      total: questions.length,
      answered: questions.filter(
        ({ field }) => current(field)?.answerState === 'ANSWERED',
      ).length,
    }
  })
})
const progress = computed(() =>
  visibleQuestions.value.length
    ? Math.round((answered.value * 100) / visibleQuestions.value.length)
    : 0,
)
const nextUnanswered = computed(() =>
  visible.value.findIndex(
    (field) =>
      editable(field) &&
      !current(field)?.answerState?.match(
        /^(ANSWERED|NOT_CHECKED|UNABLE_TO_COMPLETE)$/,
      ),
  ),
)

function jumpTo(id: string, focusControl = false) {
  const target = document.getElementById(id)
  if (!target) return
  const focus = focusControl
    ? target.querySelector<HTMLElement>(
        'input:not(:disabled), select:not(:disabled), textarea:not(:disabled)',
      )
    : target
  const focusTarget = focus ?? target
  focusTarget.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start' })
}
function current(field: ScaleField) {
  return changes.value[key(field)] ?? saved.value[key(field)]
}

function editable(field: ScaleField) {
  return Boolean(
    canEdit.value &&
    !field.readOnly &&
    record.value?.editableFieldIds.includes(field.fieldId),
  )
}

function update(field: ScaleField, value: AnswerValue, explicitState?: string) {
  const fieldKey = key(field)
  const answerState =
    explicitState ?? (value === null ? 'UNANSWERED' : 'ANSWERED')
  const answer = {
    fieldId: field.fieldId,
    occurrenceKey: field.occurrenceKey ?? 'default',
    answerState,
    value: answerState === 'ANSWERED' ? value : null,
  }
  if (sameAnswer(saved.value[fieldKey], answer)) {
    delete changes.value[fieldKey]
    conflictKeys.value = conflictKeys.value.filter((id) => id !== fieldKey)
  } else {
    changes.value[fieldKey] = answer
  }
  delete errors.value[fieldKey]
  savedMessage.value = ''
}

function describeAnswer(field: ScaleField, answer?: Answer) {
  if (answer?.answerState === 'NOT_APPLICABLE') return '不适用'
  if (answer?.answerState === 'UNABLE_TO_COMPLETE') return '无法回答'
  if (answer?.answerState === 'NOT_CHECKED') return '未查'
  if (answer?.value == null) return '未填写'
  const values = Array.isArray(answer.value) ? answer.value : [answer.value]
  return values
    .map(
      (value) =>
        field.options?.find((option) => option.value === value)?.label ??
        String(value),
    )
    .join('、')
}

function resolveConflict(field: ScaleField, keepMine: boolean) {
  const id = key(field)
  if (!keepMine) delete changes.value[id]
  conflictKeys.value = conflictKeys.value.filter((fieldKey) => fieldKey !== id)
}

async function load(keepChanges = false, afterSave = false) {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    const { configuration, record: detail } = await readConsistentScale(
      () => apiGet<ScaleConfiguration>(path + '/configuration'),
      () => apiGet<ScaleRecord>(path),
    )
    // MMSE 与 T-028 的 9 张复杂表（AVLT、BNT、MoCA-B、VFT、LOGICAL-MEMORY、STT、MES、CDR、ADAS-Cog）
    // 记录直接整页打开 T-005 原型页（新窗口 / 重定向），不在本页内嵌。
    // 链接携带真实 recordId；复核页还需要提交快照 submissionId（从评估历史条目取得）。
    if (hasScalePrototype(detail.scaleCode)) {
      const query: MmsePrototypeQuery = { recordId: detail.recordId, patientId }
      if (detail.status === 'PENDING_REVIEW') {
        try {
          const history = await apiGet<Page<Assessment>>(
            '/patients/' +
              encodeURIComponent(patientId) +
              '/assessments?page=1&size=100',
          )
          for (const item of history.items) {
            for (const entry of item.records) {
              if (
                entry.recordId === detail.recordId &&
                entry.latestSubmissionId
              ) {
                query.submissionId = entry.latestSubmissionId
                query.assessedAt = item.assessedAt
              }
            }
          }
        } catch {
          // 取不到提交号时，复核页会提示缺少 submissionId
        }
      }
      window.location.replace(
        scalePrototypeUrl(detail.status, query, {
          patientId,
          scaleCode: detail.scaleCode,
          effectiveActions: detail.effectiveActions,
        }),
      )
      return
    }
    const complexForm = complexScaleForm(detail.scaleCode)
    if (!ordinaryScale(detail.scaleCode) && !complexForm)
      throw new Error('当前录入页不支持此量表。')
    if (
      !Array.isArray(configuration.fields) ||
      configuration.fields.length === 0
    ) {
      throw new Error('未收到可用的题目配置。请检查接口配置后重试。')
    }
    const configuredFields = configuration.fields.map(normalizeScaleField)
    const currentFields = complexForm
      ? complexForm.sections.flatMap(({ title, fieldIds }) =>
          fieldIds.flatMap((id) =>
            configuredFields
              .filter((field) => field.fieldId === id)
              .map((field) => ({ ...field, section: title })),
          ),
        )
      : configuredFields
    if (!currentFields.length)
      throw new Error('当前账号没有可查看的公共录入字段。')
    const latest = Object.fromEntries(
      [...detail.answers, ...(detail.scores ?? [])].map((answer) => [
        key(answer),
        answer,
      ]),
    )
    if (keepChanges) {
      const editableKeys = new Set(
        currentFields
          .filter(
            (field) =>
              !field.readOnly &&
              detail.editableFieldIds.includes(field.fieldId),
          )
          .map(key),
      )
      const draft = reconcileDraftChanges(
        saved.value,
        latest,
        changes.value,
        editableKeys,
        new Set(
          currentFields
            .filter(
              (field) =>
                !field.readOnly &&
                field.applicable === false &&
                ['DRAFT', 'RETURNED'].includes(detail.status),
            )
            .map(key),
        ),
      )
      changes.value = draft.changes
      conflictKeys.value = draft.conflicts
      deferredKeys.value = draft.deferred
      savedMessage.value = draft.discarded
        ? '已读取最新记录。不可再编辑的改动已丢弃，请核对其余改动。'
        : afterSave
          ? '草稿已保存。'
          : '已读取最新记录。请核对本次改动。'
    } else {
      changes.value = {}
      conflictKeys.value = []
      deferredKeys.value = []
    }
    fields.value = currentFields
    record.value = detail
    saved.value = latest
    errors.value = {}
    needsReload.value = false
    saveError.value = ''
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
    !writableChanges.value.length ||
    saving.value ||
    needsReload.value ||
    conflictKeys.value.length
  )
    return
  saving.value = true
  saveError.value = ''
  savedMessage.value = ''
  errors.value = {}
  try {
    const result = await apiWrite<DraftResult>(path + '/answers', 'PATCH', {
      expectedRevision: record.value.revision,
      changes: writableChanges.value.filter(
        (answer) => !ratingKeys.value.has(key(answer)),
      ),
      scoreChanges: writableChanges.value.filter((answer) =>
        ratingKeys.value.has(key(answer)),
      ),
    })
    // The PATCH response contains affected answers. Reload the full record and current permissions.
    Object.assign(
      saved.value,
      Object.fromEntries(
        [...result.answers, ...(result.scores ?? [])].map((answer) => [
          key(answer),
          answer,
        ]),
      ),
    )
    record.value = {
      ...record.value,
      revision: result.revision,
      status: result.status,
    }
    changes.value = Object.fromEntries(
      Object.entries(changes.value).filter(([id]) =>
        deferredKeys.value.includes(id),
      ),
    )
    savedMessage.value = '草稿已保存。'
    await load(dirty.value, true)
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

function warnBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault()
  event.returnValue = ''
}

watch(dirty, (hasChanges) => {
  if (hasChanges) window.addEventListener('beforeunload', warnBeforeUnload)
  else window.removeEventListener('beforeunload', warnBeforeUnload)
})
onUnmounted(() => window.removeEventListener('beforeunload', warnBeforeUnload))

onBeforeRouteLeave(
  () =>
    !identity.value ||
    (!saving.value &&
      (!dirty.value || window.confirm('当前还有未保存的改动，确定离开吗？'))),
)
</script>

<template>
  <RouterLink
    class="back-link"
    :to="
      route.query.from === 'records'
        ? reportsBack
        : { name: 'patient', params: { patientId } }
    "
    >{{
      route.query.from === 'records' ? '返回量表记录' : '返回患者档案'
    }}</RouterLink
  >
  <RouterLink
    v-if="typeof route.query.thread === 'string'"
    class="back-link clinic-return"
    :to="{ name: 'inbox', query: { thread: route.query.thread } }"
    >返回消息</RouterLink
  >
  <RouterLink
    v-if="typeof route.query.visit === 'string'"
    class="back-link clinic-return"
    :to="{ name: 'encounter', params: { visitId: route.query.visit } }"
    >返回本次接诊</RouterLink
  >
  <header v-if="record" class="page-heading">
    <div>
      <h1>{{ scale?.label ?? '量表录入' }}</h1>
      <p class="muted">
        {{ scale?.description
        }}<template v-if="record">
          {{ scale?.description ? '· ' : '' }}版本
          {{ record.scaleVersion }}</template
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

  <div v-if="record" class="scale-workspace">
    <form class="scale-form" @submit.prevent="save">
      <p v-if="complexScaleForm(record.scaleCode)" class="muted">
        本页可录入并暂存该量表的公共字段。
      </p>
      <p v-if="!canEdit" class="muted">此记录当前仅可查看。</p>
      <p v-if="record?.scoreReference" class="muted">
        参考阈值 ≥{{ record.scoreReference.minimumInclusive }} 分，
        {{ record.scoreReference.meetsMinimum ? '已达到阈值' : '低于阈值' }}。
      </p>
      <ul v-if="record?.scoreNotes" class="muted">
        <li v-for="(note, fieldId) in record.scoreNotes" :key="fieldId">
          {{
            fields.find((field) => field.fieldId === fieldId)?.label ?? fieldId
          }}：{{ note }}
        </li>
      </ul>
      <section
        v-if="conflicts.length"
        class="panel stack"
        aria-labelledby="draft-conflicts"
      >
        <h2 id="draft-conflicts">请处理同时修改的答案</h2>
        <div v-for="field in conflicts" :key="key(field)" class="stack">
          <strong>{{ field.label }}</strong>
          <p>服务端最新值为 {{ describeAnswer(field, saved[key(field)]) }}</p>
          <p>我的改动为 {{ describeAnswer(field, changes[key(field)]) }}</p>
          <div class="actions">
            <button
              type="button"
              class="button"
              @click="resolveConflict(field, false)"
            >
              采用服务端值
            </button>
            <button
              type="button"
              class="button"
              @click="resolveConflict(field, true)"
            >
              保留我的改动
            </button>
          </div>
        </div>
      </section>

      <section v-for="group in groups" :key="group.title" class="panel">
        <h2 :id="group.id" class="form-section-title" tabindex="-1">
          {{ group.title }}
        </h2>
        <ScaleFieldInput
          v-for="{ field, index } in group.items"
          :id="'scale-question-' + index"
          tabindex="-1"
          :key="key(field)"
          :field="field"
          :index="index"
          :answer="current(field)"
          :error="errors[key(field)]"
          :pending-permission="
            Boolean(
              canEdit &&
              field.visibleWhen?.length &&
              !field.readOnly &&
              !editable(field) &&
              !serverVisible.has(key(field)),
            )
          "
          :read-only="!editable(field)"
          :disabled="saving || loading"
          @change="(val, state) => update(field, val, state)"
        />
      </section>
      <footer class="panel save-bar">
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
            :disabled="
              saving ||
              loading ||
              !writableChanges.length ||
              needsReload ||
              conflictKeys.length > 0
            "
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
          <p v-if="deferredKeys.length" class="muted">
            暂不适用的追问改动仍保留在本页。前置答案保存后可继续处理。
          </p>
        </div>
      </footer>
    </form>
    <aside class="panel scale-guide" aria-labelledby="scale-progress-heading">
      <div>
        <h2 id="scale-progress-heading">填写进度</h2>
        <p class="scale-percentage" aria-hidden="true">{{ progress }}%</p>
        <p class="muted" role="status">
          已答 {{ answered }} / {{ visibleQuestions.length }}
        </p>
      </div>
      <progress :value="progress" max="100" aria-label="量表作答进度">
        {{ progress }}%
      </progress>
      <nav class="scale-section-links" aria-label="表单章节">
        <a
          v-for="group in groups"
          :key="group.id"
          :href="'#' + group.id"
          @click.prevent="jumpTo(group.id)"
        >
          <span>{{ group.title }}</span><span
            v-if="group.total"
            class="section-progress"
            >{{ group.answered }} / {{ group.total }}</span
          >
        </a>
        <button
          v-if="nextUnanswered >= 0"
          type="button"
          class="text-button"
          :disabled="loading || saving"
          @click="jumpTo('scale-question-' + nextUnanswered, true)"
        >
          跳到下一道未答题
        </button>
      </nav>
    </aside>
  </div>
</template>
