<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { RouterLink, onBeforeRouteLeave } from 'vue-router'
import { errorMessage } from '../../api/client'
import {
  clinicDemo,
  emptyVisitDraft,
  getVisit,
  nextVisitAction,
  publishVisit,
  saveVisit,
  summaryLabels,
  summaryState,
  updateReport,
  visitStateLabel,
  type ClinicVisit,
  type VisitDraft,
} from '../../api/clinic'
import ClinicDemoNote from '../../components/ClinicDemoNote.vue'

const { visitId } = defineProps<{ visitId: string }>()
const visit = ref<ClinicVisit>()
const draft = ref(emptyVisitDraft())
const original = ref('')
const error = ref('')
const notice = ref('')
const busy = ref(false)
const loading = ref(true)
const preview = ref<HTMLDialogElement>()
const cancelled = computed(() => visit.value?.state === 'CANCELLED')
const next = computed(
  () => nextVisitAction[visit.value?.state as keyof typeof nextVisitAction],
)
const modified = computed(() =>
  Boolean(visit.value && JSON.stringify(draft.value) !== original.value),
)
const reportLabels = {
  waiting: '尚未回传',
  returned: '已回传，待发布',
  published: '已发布',
}

function apply(item: ClinicVisit) {
  visit.value = item
  const { publishedAt: _, ...published } = item.published ?? {}
  draft.value = { ...emptyVisitDraft(), ...(item.draft ?? published) }
  original.value = JSON.stringify(draft.value)
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    apply(await getVisit(visitId))
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    loading.value = false
  }
}

async function change(
  action: () => Promise<ClinicVisit>,
  message: string,
  keepDraft = false,
) {
  if (busy.value || cancelled.value) return false
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await action()
    if (keepDraft) visit.value = result
    else apply(result)
    notice.value = message
    return true
  } catch (cause) {
    error.value = errorMessage(cause)
    return false
  } finally {
    busy.value = false
  }
}

function tidy(): VisitDraft {
  const values = emptyVisitDraft()
  for (const key of Object.keys(values) as (keyof VisitDraft)[])
    values[key] = draft.value[key].trim()
  return values
}

function save(advance = false) {
  void change(
    () => saveVisit(visitId, tidy(), advance),
    advance ? '接诊状态已更新。' : '接诊草稿已保存。',
  )
}

function openPreview() {
  if (!draft.value.conclusion.trim() && !draft.value.advice.trim()) {
    error.value = '请先填写诊断或初步判断，或诊疗建议。'
    return
  }
  error.value = ''
  preview.value?.showModal()
}

async function publish() {
  if (await change(() => publishVisit(visitId, tidy()), '就诊摘要已发布。')) {
    preview.value?.close()
    await nextTick()
  }
}

function reportAction(id: string) {
  void change(() => updateReport(visitId, id), '检查报告状态已更新。', true)
}

onMounted(load)
onBeforeRouteLeave(
  () =>
    !busy.value &&
    (!modified.value || window.confirm('接诊内容尚未保存，确定离开吗？')),
)
</script>

<template>
  <RouterLink class="back-link" :to="{ name: 'home' }">返回工作台</RouterLink>
  <header class="page-heading">
    <h1>本次接诊</h1>
    <ClinicDemoNote />
  </header>
  <p v-if="loading" role="status" class="muted">正在读取接诊记录…</p>
  <div v-if="error" role="alert" class="error">
    {{ error }}
    <button v-if="!visit" class="text-button" @click="load">重试</button>
  </div>
  <p v-if="notice" role="status" class="clinic-feedback">{{ notice }}</p>

  <template v-if="visit">
    <div class="panel clinic-context">
      <div class="actions">
        <strong>{{ visit.patientName }}</strong><span class="muted"
          >{{ visit.patientNo }} · {{ visit.date }} {{ visit.time }}</span
        ><span class="status">{{ visitStateLabel[visit.state] }}</span>
      </div>
      <nav class="actions clinic-jumps" aria-label="本次接诊章节">
        <a href="#visit-note">本次记录</a><a href="#visit-scales">量表</a
        ><a href="#visit-report">报告</a><a href="#visit-summary">摘要与复诊</a>
      </nav>
      <div v-if="!cancelled" class="actions">
        <button class="button" :disabled="busy" @click="save()">
          保存草稿
        </button>
        <button
          v-if="next"
          class="button primary"
          :disabled="busy"
          @click="save(true)"
        >
          {{ next }}
        </button>
      </div>
    </div>

    <div class="doctor-columns clinic-columns">
      <div class="stack">
        <section
          id="visit-note"
          class="panel"
          aria-labelledby="visit-note-heading"
        >
          <h2 id="visit-note-heading">诊疗记录</h2>
          <fieldset class="fields" :disabled="cancelled || busy">
            <label
              >主诉<textarea v-model="draft.complaint" maxlength="500" />
            </label>
            <label
              >病史<textarea v-model="draft.history" maxlength="500" />
            </label>
          </fieldset>
        </section>

        <section
          id="visit-scales"
          class="panel"
          aria-labelledby="visit-scale-heading"
        >
          <h2 id="visit-scale-heading">本次评估与量表</h2>
          <div class="actions">
            <RouterLink
              :to="{ name: 'scales', query: { patientId: visit.patientId } }"
              >查看患者量表</RouterLink
            >
            <RouterLink
              v-if="!cancelled"
              :to="{
                name: 'patient',
                params: { patientId: visit.patientId },
                query: { createAssessment: '1', visit: visit.id },
              }"
              >创建评估</RouterLink
            >
          </div>
          <ul v-if="visit.assessmentIds?.length" class="clinic-list">
            <li v-for="(id, index) in visit.assessmentIds" :key="id">
              <span>本次评估 {{ index + 1 }}</span>
              <RouterLink
                :to="{
                  name: 'scales',
                  query: {
                    patientId: visit.patientId,
                    scope: 'all',
                    keyword: id,
                  },
                }"
                >打开量表记录</RouterLink
              >
            </li>
          </ul>
        </section>

        <section
          id="visit-summary"
          class="panel"
          aria-labelledby="visit-summary-heading"
        >
          <div class="section-heading">
            <h2 id="visit-summary-heading">就诊摘要与复诊</h2>
            <span class="status">{{ summaryState(visit) }}</span>
          </div>
          <fieldset class="fields" :disabled="cancelled || busy">
            <label
              >诊断或初步判断<textarea
                v-model="draft.conclusion"
                maxlength="500"
              />
            </label>
            <label
              >诊疗建议<textarea v-model="draft.advice" maxlength="500" />
            </label>
            <label
              >建议复诊日期<input v-model="draft.followUp" type="date"
            /></label>
            <label
              >复诊说明<input v-model="draft.note" maxlength="500"
            /></label>
          </fieldset>
          <div class="actions clinic-section-actions">
            <button
              v-if="!cancelled"
              class="button primary"
              type="button"
              :disabled="busy"
              @click="openPreview"
            >
              预览就诊摘要
            </button>
            <RouterLink
              v-if="visit.published || visit.followUps.length"
              :to="{ name: 'follow-up', params: { visitId } }"
              >记录随访</RouterLink
            >
          </div>
        </section>
      </div>

      <aside class="stack">
        <section class="panel" aria-labelledby="visit-reference">
          <h2 id="visit-reference">既往就诊</h2>
          <RouterLink
            :to="{
              name: 'patient',
              params: { patientId: visit.patientId },
              query: { visit: visit.id },
            }"
            >打开患者档案</RouterLink
          >
        </section>
        <section
          id="visit-report"
          class="panel"
          aria-labelledby="visit-report-heading"
        >
          <h2 id="visit-report-heading">检查与报告</h2>
          <p v-if="!visit.reports.length" class="muted">
            本次暂无关联检查报告。
          </p>
          <ul v-else class="clinic-list">
            <li v-for="report in visit.reports" :key="report.id">
              <div>
                <strong>{{ report.title }}</strong>
                <p class="muted">{{ reportLabels[report.state] }}</p>
              </div>
              <button
                v-if="clinicDemo && !cancelled && report.state !== 'published'"
                class="button"
                :disabled="busy"
                @click="reportAction(report.id)"
              >
                {{
                  report.state === 'waiting' ? '模拟报告回传' : '发布报告样例'
                }}
              </button>
            </li>
          </ul>
        </section>
      </aside>
    </div>

    <dialog
      ref="preview"
      class="clinic-dialog"
      aria-labelledby="summary-preview-heading"
    >
      <div class="stack">
        <h2 id="summary-preview-heading">预览患者可见摘要</h2>
        <dl class="clinic-summary">
          <div v-for="(label, key) in summaryLabels" :key="key">
            <dt>{{ label }}</dt>
            <dd>{{ draft[key].trim() || '暂无记录' }}</dd>
          </div>
        </dl>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div class="actions">
          <button class="button" :disabled="busy" @click="preview?.close()">
            返回编辑
          </button>
          <button class="button primary" :disabled="busy" @click="publish">
            {{ visit.published ? '发布更正版本' : '确认发布' }}
          </button>
        </div>
      </div>
    </dialog>
  </template>
</template>
