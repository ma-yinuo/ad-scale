<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { errorMessage } from '../../api/client'
import {
  addFollowUp,
  followUpHistory,
  followUpLabel,
  followUpState,
  getVisit,
  localDay,
  type ClinicVisit,
  type FollowUp,
} from '../../api/clinic'
import ClinicDemoNote from '../../components/ClinicDemoNote.vue'

const { visitId } = defineProps<{ visitId: string }>()
const route = useRoute()
const visit = ref<ClinicVisit>()
const loading = ref(true)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const empty = (): Omit<FollowUp, 'id'> => ({
  date: localDay(),
  method: '电话',
  outcome: 'reached',
  result: '',
  nextDate: '',
  plan: '',
})
const draft = reactive(empty())

async function load() {
  loading.value = true
  error.value = ''
  try {
    visit.value = await getVisit(visitId)
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    loading.value = false
  }
}

async function save() {
  if (busy.value || visit.value?.state === 'CANCELLED') return
  error.value = ''
  notice.value = ''
  if (
    !draft.date ||
    draft.date > localDay() ||
    (draft.nextDate && draft.nextDate < draft.date)
  ) {
    error.value =
      !draft.date || draft.date > localDay()
        ? '请输入今天或之前的随访日期。'
        : '下次随访日期不能早于本次随访。'
    return
  }
  busy.value = true
  try {
    visit.value = await addFollowUp(visitId, {
      ...draft,
      result: draft.result.trim(),
      plan: draft.plan.trim(),
    })
    Object.assign(draft, empty())
    notice.value = '随访记录已保存。'
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}
onMounted(load)
</script>

<template>
  <RouterLink
    class="back-link"
    :to="{ name: 'care', query: { status: route.query.status } }"
    >返回摘要与随访</RouterLink
  >
  <header class="page-heading">
    <div>
      <h1>随访详情</h1>
      <p v-if="visit" class="muted">
        {{ visit.patientName }} · {{ visit.patientNo }} · 就诊日期
        {{ visit.date }}
      </p>
    </div>
    <div class="actions">
      <span v-if="visit" class="status">{{
        followUpLabel[followUpState(visit)]
      }}</span><ClinicDemoNote />
    </div>
  </header>
  <p v-if="loading" class="muted" role="status">正在读取随访记录…</p>
  <p v-if="error" class="error" role="alert">
    {{ error }}
    <button v-if="!visit" class="text-button" @click="load">重试</button>
  </p>
  <p v-if="notice" class="clinic-feedback" role="status">{{ notice }}</p>
  <div v-if="visit" class="doctor-columns clinic-columns">
    <section class="panel" aria-labelledby="follow-up-entry">
      <h2 id="follow-up-entry">记录本次随访</h2>
      <p v-if="visit.state === 'CANCELLED'" class="muted">
        本次接诊已取消，可查看已有随访。
      </p>
      <form v-else class="stack" @submit.prevent="save">
        <fieldset class="fields" :disabled="busy">
          <label
            >随访日期<input v-model="draft.date" type="date" required
          /></label>
          <label
            >随访方式<select v-model="draft.method">
              <option>电话</option>
              <option>线上</option>
              <option>门诊</option>
              <option>其他</option>
            </select></label
          >
          <label
            >联系状态<select v-model="draft.outcome">
              <option value="reached">已联系</option>
              <option value="unreached">未联系上，待跟进</option>
            </select></label
          >
          <label
            >下次随访日期<input v-model="draft.nextDate" type="date"
          /></label>
          <label
            >随访结果<textarea v-model="draft.result" maxlength="500" />
          </label>
          <label
            >下次计划<textarea v-model="draft.plan" maxlength="500" />
          </label>
        </fieldset>
        <button class="button primary" :disabled="busy">保存随访记录</button>
      </form>
    </section>
    <aside class="panel" aria-labelledby="follow-up-history">
      <h2 id="follow-up-history">随访历史</h2>
      <p v-if="!visit.followUps.length" class="muted">暂无随访记录。</p>
      <ul v-else class="clinic-list follow-up-list">
        <li v-for="item in followUpHistory(visit)" :key="item.id">
          <div class="section-heading">
            <strong>{{ item.date }} · {{ item.method }}</strong
            ><span class="status">{{
              item.outcome === 'reached' ? '已联系' : '未联系上'
            }}</span>
          </div>
          <p v-if="item.result">{{ item.result }}</p>
          <p v-if="item.nextDate || item.plan" class="muted">
            下次计划 {{ item.nextDate }} {{ item.plan }}
          </p>
        </li>
      </ul>
    </aside>
  </div>
</template>
