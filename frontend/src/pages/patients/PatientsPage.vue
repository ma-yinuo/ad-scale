<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { apiGet, errorMessage } from '../../api/client'
import PatientProfileForm from '../../components/PatientProfileForm.vue'
import {
  normalizePatient,
  type Page,
  type Patient,
  type PatientResponse,
} from '../../api/assessment'
import { identity, writableHospitals } from '../../api/session'

const props = defineProps<{ picker?: boolean }>()
const router = useRouter()
const route = useRoute()
const recordsMode = computed(
  () => props.picker || route.query.view === 'records',
)
const result = ref<Page<Patient>>()
const loading = ref(false)
const listError = ref('')
const creating = ref(
  !recordsMode.value &&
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
    const pageResult = await apiGet<Page<PatientResponse>>('/patients?' + query)
    result.value = {
      ...pageResult,
      items: pageResult.items.map(normalizePatient),
    }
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

function clearSearch() {
  keyword.value = ''
  search()
}

function hospitalLabel(hospitalId: string) {
  return (
    identity.value?.hospitalRoles?.find(
      (role) => role.hospitalId === hospitalId,
    )?.hospitalName ?? hospitalId
  )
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
  <header v-if="!picker" class="page-heading">
    <h1>{{ recordsMode ? '量表记录' : '患者档案' }}</h1>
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
      <h2 id="patient-list-heading">{{ picker ? '选择患者' : '患者列表' }}</h2>
      <span v-if="result">共 {{ result.total }} 人</span>
    </div>
    <form class="actions patient-search" @submit.prevent="search">
      <input
        v-model="keyword"
        aria-label="患者姓名或编号"
        placeholder="例如 P-001"
        :disabled="loading"
      />
      <button class="button" :disabled="loading">搜索</button>
      <button
        type="button"
        class="button"
        :disabled="loading"
        @click="clearSearch"
      >
        清除
      </button>
    </form>
    <p v-if="loading" role="status">正在加载患者…</p>
    <div v-if="listError" class="stack">
      <p class="error" role="alert">{{ listError }}</p>
      <button class="button" @click="load()">重试</button>
    </div>
    <template v-else-if="result">
      <p v-if="!result.items.length && !loading">
        {{
          appliedKeyword ? '没有找到匹配的患者。' : '当前没有可查看的患者档案。'
        }}
      </p>
      <div v-if="result.items.length" class="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">患者 / 本院编号</th>
              <th scope="col">医院</th>
              <th scope="col">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="patient in result.items" :key="patient.patientId">
              <td>
                {{ patient.name }}
                <span class="report-secondary">{{ patient.localNo }}</span>
              </td>
              <td>{{ hospitalLabel(patient.hospitalId) }}</td>
              <td>
                <RouterLink
                  :to="{
                    name: recordsMode ? 'scales' : 'patient',
                    params: recordsMode ? {} : { patientId: patient.patientId },
                    query: recordsMode
                      ? { patientId: patient.patientId }
                      : undefined,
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
