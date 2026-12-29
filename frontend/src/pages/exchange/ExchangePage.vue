<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { assessmentScale, recordStatus } from '../../api/assessment'
import { ApiError } from '../../api/client'
import { exchangeError, exportPackage } from '../../api/exchange'
import { canExportRecords, importHospitals } from '../../api/session'
import ImportPanel from './ImportPanel.vue'
import ConflictPanel from './ConflictPanel.vue'

const route = useRoute()
const importCount = ref(0)
const opened = ref<{ id: string; target: string }>()
const format = ref<'json' | 'csv'>('json')
const exporting = ref(false)
const exportMessage = ref('')
const exportError = ref('')

function filter(key: string) {
  const value = route.query[key]
  return typeof value === 'string' ? value : ''
}

const filters = computed(() => ({
  hospitalId: filter('hospitalId'),
  patientId: filter('patientId'),
  from: filter('fromDate'),
  to: filter('toDate'),
  scaleCode: filter('scale'),
  status: filter('status'),
}))
const filterLabels = computed(() => {
  const { hospitalId, patientId, from, to, scaleCode, status } = filters.value
  return [
    hospitalId && '医院 ' + hospitalId,
    patientId && '患者 ' + patientId,
    from && '起日 ' + from,
    to && '止日 ' + to,
    scaleCode && (assessmentScale(scaleCode)?.label ?? scaleCode),
    status && recordStatus(status),
  ].filter(Boolean)
})

async function download() {
  if (exporting.value) return
  exporting.value = true
  exportMessage.value = ''
  exportError.value = ''
  try {
    const filename = await exportPackage(filters.value, format.value)
    exportMessage.value = '已开始下载 ' + filename
  } catch (cause) {
    exportError.value =
      cause instanceof ApiError && cause.status === 404
        ? '当前筛选范围内没有可导出的记录。'
        : exchangeError(cause)
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <header class="page-heading">
    <h1>数据交换</h1>
    <RouterLink
      class="button"
      :to="{
        name: 'scales',
        query: { ...route.query, by: route.query.by || 'scale' },
      }"
    >
      返回量表查询
    </RouterLink>
  </header>
  <div class="stack">
    <template v-if="importHospitals.length">
      <ImportPanel
        @imported="importCount++"
        @conflict="(id, target) => (opened = { id, target })"
      />
      <ConflictPanel :import-count="importCount" :opened="opened" />
    </template>
    <section
      v-if="canExportRecords"
      class="panel stack"
      aria-labelledby="exchange-export-heading"
    >
      <h2 id="exchange-export-heading">导出</h2>
      <p>
        导出范围 ·
        {{ filterLabels.length ? filterLabels.join(' · ') : '全部授权记录' }}
      </p>
      <form class="stack" @submit.prevent="download">
        <label
          >文件格式
          <select v-model="format" :disabled="exporting">
            <option value="json">JSON 交换包（多来源院为 ZIP）</option>
            <option value="csv">CSV 统计数据</option>
          </select>
        </label>
        <div class="actions">
          <button class="button primary" :disabled="exporting">
            {{ exporting ? '正在导出…' : '下载' }}
          </button>
        </div>
      </form>
      <p v-if="exportMessage" role="status">{{ exportMessage }}</p>
      <p v-if="exportError" class="error" role="alert">{{ exportError }}</p>
    </section>
    <p v-if="!importHospitals.length && !canExportRecords" role="alert">
      当前账号没有数据交换授权。
    </p>
  </div>
</template>
