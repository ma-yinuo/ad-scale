<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { apiGet, errorMessage } from '../../api/client'
import PatientProfileForm from '../../components/PatientProfileForm.vue'
import type { Page, Patient } from '../../api/assessment'
import { writableHospitals } from '../../api/session'

const { recordsMode } = defineProps<{ recordsMode?: boolean }>()
const router = useRouter()
const route = useRoute()
const result = ref<Page<Patient>>()
const loading = ref(false)
const listError = ref('')
const creating = ref(
  !recordsMode &&
    route.query.create === '1' &&
    writableHospitals.value.length > 0,
)
const keyword = ref('')
const appliedKeyword = ref('')
const nextPage = computed(
  () =>
    result.value && result.value.page * result.value.size < result.value.total,
)

async function load(page = result.value?.page ?? 1) {
  if (loading.value) return
  loading.value = true
  listError.value = ''
  try {
    const query = new URLSearchParams({ page: String(page), size: '20' })
    if (appliedKeyword.value) query.set('keyword', appliedKeyword.value)
    result.value = await apiGet<Page<Patient>>('/patients?' + query)
  } catch (error) {
    listError.value = errorMessage(error)
  } finally {
    loading.value = false
  }
}

function search() {
  appliedKeyword.value = keyword.value.trim()
  void load(1)
}

function patientCreated(patient: Patient) {
  creating.value = false
  return router.push({
    name: 'patient',
    params: { patientId: patient.patientId },
  })
}
onMounted(() => load())
</script>

<template>
  <header class="page-heading">
    <div>
      <h1>{{ recordsMode ? '量表记录' : '患者档案列表' }}</h1>
      <p class="muted">
        {{
          recordsMode
            ? '选择患者，查看其历史评估和量表。'
            : '打开患者档案，新建评估或继续填写草稿。'
        }}
      </p>
    </div>
    <button
      v-if="!recordsMode && writableHospitals.length && !creating"
      class="button primary"
      @click="creating = true"
    >
      新建患者
    </button>
  </header>

  <section
    v-if="creating"
    class="panel"
    aria-labelledby="patient-create-heading"
  >
    <h2 id="patient-create-heading">新建患者</h2>
    <PatientProfileForm @saved="patientCreated" @cancel="creating = false" />
  </section>

  <section class="panel" aria-labelledby="patient-list-heading">
    <div class="section-heading">
      <h2 id="patient-list-heading">患者列表</h2>
      <span v-if="result" class="muted">共 {{ result.total }} 人</span>
    </div>
    <form class="actions patient-search" @submit.prevent="search">
      <input
        v-model="keyword"
        aria-label="患者姓名或编号"
        placeholder="输入姓名或患者编号"
        :disabled="loading"
      />
      <button class="button" :disabled="loading">搜索</button>
    </form>
    <p v-if="loading" role="status" class="muted">正在加载患者…</p>
    <div v-if="listError" class="stack">
      <p class="error" role="alert">{{ listError }}</p>
      <button class="button" @click="load()">重试</button>
    </div>
    <template v-else-if="result">
      <p v-if="!result.items.length && !loading" class="muted">
        {{
          appliedKeyword ? '没有找到匹配的患者。' : '当前没有可查看的患者档案。'
        }}
      </p>
      <div v-if="result.items.length" class="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">姓名</th>
              <th scope="col">患者编号</th>
              <th scope="col">出生日期</th>
              <th scope="col">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="patient in result.items" :key="patient.patientId">
              <td>{{ patient.name }}</td>
              <td>{{ patient.localNo }}</td>
              <td>{{ patient.birthDate || '未登记' }}</td>
              <td>
                <RouterLink
                  :to="{
                    name: 'patient',
                    params: { patientId: patient.patientId },
                    query: recordsMode ? { view: 'records' } : undefined,
                  }"
                  :aria-label="
                    recordsMode
                      ? '查看' + patient.name + '的量表'
                      : '打开' + patient.name + '的档案'
                  "
                  >{{ recordsMode ? '查看量表' : '打开档案' }}</RouterLink
                >
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="result.page > 1 || nextPage" class="actions pagination">
        <button
          class="button"
          :disabled="result.page <= 1 || loading"
          @click="load(result.page - 1)"
        >
          上一页
        </button>
        <span>第 {{ result.page }} 页</span>
        <button
          class="button"
          :disabled="!nextPage || loading"
          @click="load(result.page + 1)"
        >
          下一页
        </button>
      </div>
    </template>
  </section>
</template>
