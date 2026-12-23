<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { errorMessage } from '../../api/client'
import {
  clinicServicesAvailable,
  followUpHistory,
  followUpLabel,
  followUpState,
  getVisits,
  summaryState,
  type ClinicVisit,
} from '../../api/clinic'
import ClinicDemoNote from '../../components/ClinicDemoNote.vue'

const route = useRoute()
const router = useRouter()
const items = ref<ClinicVisit[]>([])
const loading = ref(false)
const error = ref('')
const filter = computed({
  get: () => (typeof route.query.status === 'string' ? route.query.status : ''),
  set: (status: string) => {
    void router.replace({
      name: 'care',
      query: { status: status || undefined },
    })
  },
})
const rows = computed(() =>
  items.value.filter(
    (visit) =>
      (visit.state === 'FINISHED' ||
        visit.draft ||
        visit.published ||
        visit.followUps.length) &&
      (!filter.value || followUpState(visit) === filter.value),
  ),
)

async function load() {
  loading.value = true
  error.value = ''
  try {
    items.value = await getVisits()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    loading.value = false
  }
}
onMounted(() => {
  if (clinicServicesAvailable) void load()
})
</script>

<template>
  <header class="page-heading">
    <h1>就诊摘要与随访</h1>
    <ClinicDemoNote />
  </header>
  <section v-if="!clinicServicesAvailable" class="panel">
    <p>当前环境暂未开放就诊摘要与随访服务。</p>
  </section>
  <section v-else class="panel" aria-labelledby="care-records">
    <div class="section-heading">
      <h2 id="care-records">摘要与随访记录</h2>
      <label
        >随访状态
        <select v-model="filter">
          <option value="">全部状态</option>
          <option value="waiting">待随访</option>
          <option value="pending">待跟进</option>
          <option value="done">已记录</option>
        </select>
      </label>
    </div>
    <p v-if="loading" class="muted" role="status">正在读取记录…</p>
    <p v-else-if="error" class="error" role="alert">
      {{ error }} <button class="text-button" @click="load">重试</button>
    </p>
    <p v-else-if="!rows.length" class="muted">
      {{ filter ? '当前筛选条件下没有记录。' : '暂无摘要或随访记录。' }}
    </p>
    <div v-else class="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">患者</th>
            <th scope="col">就诊日期</th>
            <th scope="col">摘要状态</th>
            <th scope="col">建议复诊</th>
            <th scope="col">随访状态</th>
            <th scope="col">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="visit in rows" :key="visit.id">
            <td>{{ visit.patientName }}</td>
            <td>{{ visit.date }}</td>
            <td>{{ summaryState(visit) }}</td>
            <td>{{ visit.published?.followUp || '—' }}</td>
            <td>
              <span class="status">{{
                followUpLabel[followUpState(visit)]
              }}</span>
              <span
                v-if="followUpHistory(visit)[0]?.nextDate"
                class="report-secondary muted"
                >下次 {{ followUpHistory(visit)[0]?.nextDate }}</span
              >
            </td>
            <td>
              <div class="actions">
                <RouterLink
                  :to="{ name: 'encounter', params: { visitId: visit.id } }"
                  >查看接诊</RouterLink
                >
                <RouterLink
                  :to="{
                    name: 'follow-up',
                    params: { visitId: visit.id },
                    query: { status: filter || undefined },
                  }"
                  >{{
                    visit.followUps.length ? '随访详情' : '记录随访'
                  }}</RouterLink
                >
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
