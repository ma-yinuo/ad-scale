<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { errorMessage } from '../api/client'
import {
  clinicServicesAvailable,
  getVisits,
  localDay,
  summaryState,
  followUpState,
  visitStateLabel,
  type ClinicVisit,
} from '../api/clinic'
import ClinicDemoNote from '../components/ClinicDemoNote.vue'

const items = ref<ClinicVisit[]>([])
const error = ref('')
const loading = ref(false)
const today = localDay()
const visits = computed(() =>
  items.value
    .filter((visit) => visit.date === today)
    .sort((a, b) => a.time.localeCompare(b.time)),
)
const tasks = computed(() =>
  items.value.flatMap((visit) => {
    if (visit.state === 'CANCELLED') return []
    const result: { label: string; route: 'encounter' | 'follow-up' }[] = []
    if (visit.reports.some((report) => report.state === 'returned'))
      result.push({ label: '新回传报告', route: 'encounter' })
    if (visit.state === 'FINISHED' && summaryState(visit) !== '已发布')
      result.push({ label: summaryState(visit), route: 'encounter' })
    if (['waiting', 'pending'].includes(followUpState(visit)))
      result.push({ label: '复诊随访', route: 'follow-up' })
    return result.map((task) => ({ ...task, visit }))
  }),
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
  <header class="page-heading doctor-heading">
    <div class="actions">
      <h1>医生工作台</h1>
      <ClinicDemoNote />
    </div>
    <div class="actions" aria-label="患者快捷操作">
      <RouterLink class="button" :to="{ name: 'patients' }"
        >查找患者</RouterLink
      >
      <RouterLink
        class="button primary"
        :to="{ name: 'patients', query: { create: '1' } }"
        >新建患者</RouterLink
      >
    </div>
  </header>
  <div class="doctor-columns clinic-columns">
    <section class="panel" aria-labelledby="clinic-home-heading">
      <div class="section-heading">
        <h2 id="clinic-home-heading">今日接诊</h2>
        <span
          v-if="clinicServicesAvailable && !loading && !error"
          class="status"
          >{{ visits.length }} 人</span
        >
      </div>
      <p v-if="!clinicServicesAvailable">当前环境暂未开放接诊服务。</p>
      <p v-else-if="loading" role="status" class="muted">正在读取今日接诊…</p>
      <p v-else-if="error" role="alert" class="error">
        {{ error }} <button class="text-button" @click="load">重试</button>
      </p>
      <p v-else-if="!visits.length" class="muted">今日暂无接诊安排。</p>
      <div v-else class="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">患者</th>
              <th scope="col">预约时间</th>
              <th scope="col">状态</th>
              <th scope="col">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="visit in visits" :key="visit.id">
              <td>
                <strong>{{ visit.patientName }}</strong><span
                  class="report-secondary muted"
                  >{{ visit.patientNo }}</span
                >
              </td>
              <td>{{ visit.time }}</td>
              <td>
                <span class="status">{{ visitStateLabel[visit.state] }}</span>
              </td>
              <td>
                <RouterLink
                  :to="{ name: 'encounter', params: { visitId: visit.id } }"
                  >{{
                    ['FINISHED', 'CANCELLED'].includes(visit.state)
                      ? '查看接诊'
                      : '进入接诊'
                  }}</RouterLink
                >
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <aside class="panel" aria-labelledby="scale-work-heading">
      <h2 id="scale-work-heading">待办事项</h2>
      <RouterLink :to="{ name: 'scales' }">查看待处理量表</RouterLink>
      <ul v-if="tasks.length" class="clinic-list">
        <li v-for="task in tasks" :key="task.visit.id + task.label">
          <div>
            <strong>{{ task.visit.patientName }}</strong>
            <p class="muted">{{ task.label }}</p>
          </div>
          <RouterLink
            :to="{ name: task.route, params: { visitId: task.visit.id } }"
            >处理</RouterLink
          >
        </li>
      </ul>
    </aside>
  </div>
</template>
