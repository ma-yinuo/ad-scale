<script setup lang="ts">
import { ref } from 'vue'
import {
  exchangeError,
  importPackage,
  type ImportReport,
} from '../../api/exchange'
import { importHospitals } from '../../api/session'

const emit = defineEmits<{
  imported: []
  conflict: [id: string, target: string]
}>()

const hospital = ref('')
const file = ref<File>()
const busy = ref(false)
const error = ref('')
const report = ref<ImportReport>()
const reportTarget = ref('')

const resultLabels = {
  CREATED: '新增',
  DUPLICATE: '重复',
  CONFLICT: '冲突',
  ERROR: '错误',
}

function selectFile(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0]
}

async function submit() {
  if (busy.value || !file.value || !hospital.value) return
  busy.value = true
  error.value = ''
  report.value = undefined
  reportTarget.value = hospital.value
  try {
    report.value = await importPackage(file.value, reportTarget.value)
    emit('imported')
  } catch (cause) {
    error.value = exchangeError(cause)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="panel stack" aria-labelledby="import-heading">
    <h2 id="import-heading">导入 JSON</h2>
    <form class="stack" @submit.prevent="submit">
      <fieldset :disabled="busy">
        <div class="fields">
          <label
            >接收医院
            <select v-model="hospital" required>
              <option value="">请选择接收医院</option>
              <option
                v-for="[id, name] in importHospitals"
                :key="id"
                :value="id"
              >
                {{ name }}
              </option>
            </select>
          </label>
          <label
            >JSON 文件
            <input
              type="file"
              accept=".json,application/json"
              required
              @change="selectFile"
            />
          </label>
        </div>
      </fieldset>
      <div class="actions">
        <button class="button primary" :disabled="busy || !file || !hospital">
          {{ busy ? '正在导入…' : '导入' }}
        </button>
      </div>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>

    <template v-if="report">
      <h3>导入报告</h3>
      <p role="status">
        新增 {{ report.created }} · 重复 {{ report.duplicate }} · 冲突
        {{ report.conflict }} · 错误 {{ report.error }}
      </p>
      <p>批次 {{ report.batchId }}</p>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">行号</th>
              <th scope="col">结果</th>
              <th scope="col">源记录 / 本地 ID</th>
              <th scope="col">详情</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in report.rows" :key="row.rowNo">
              <th scope="row">{{ row.rowNo }}</th>
              <td>{{ resultLabels[row.result] }}</td>
              <td>
                <span>{{ row.identityKey ?? '—' }}</span>
                <span v-if="row.localId" class="report-secondary">{{
                  row.localId
                }}</span>
              </td>
              <td>
                <p v-if="row.warning === 'POSSIBLE_SAME_PERSON'">
                  可能为同一人，已保留独立档案。
                </p>
                <p v-else-if="row.warning">{{ row.warning }}</p>
                <p v-if="row.sourceStatus">来源状态 {{ row.sourceStatus }}</p>
                <ul v-if="row.fieldErrors?.length">
                  <li v-for="(field, index) in row.fieldErrors" :key="index">
                    {{
                      [
                        field.fieldId || field.path,
                        field.occurrenceKey,
                        field.code,
                        field.message,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    }}
                  </li>
                </ul>
                <button
                  v-if="row.conflictId"
                  type="button"
                  class="text-button"
                  @click="emit('conflict', row.conflictId, reportTarget)"
                >
                  查看冲突
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
