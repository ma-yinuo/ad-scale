<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { apiGet, ApiError, apiWrite, errorMessage } from '../../api/client'
import type { Page, Patient } from '../../api/assessment'
import { writableHospitals } from '../../api/session'

const router = useRouter()
const result = ref<Page<Patient>>()
const loading = ref(false)
const listError = ref('')
const creating = ref(false)
const saving = ref(false)
const formError = ref('')
const numberError = ref('')
const form = ref({
  hospitalId: '',
  localNo: '',
  name: '',
  gender: '',
  birthDate: '',
  caseSource: '',
})
const nextPage = computed(
  () =>
    result.value && result.value.page * result.value.size < result.value.total,
)

async function load(page = result.value?.page ?? 1) {
  if (loading.value) return
  loading.value = true
  listError.value = ''
  try {
    result.value = await apiGet<Page<Patient>>(
      '/patients?page=' + page + '&size=20',
    )
  } catch (error) {
    listError.value = errorMessage(error)
  } finally {
    loading.value = false
  }
}

function openForm() {
  form.value.hospitalId = writableHospitals.value[0]?.hospitalId ?? ''
  creating.value = true
}

async function createPatient() {
  if (saving.value) return
  const { hospitalId, localNo, name, gender, birthDate, caseSource } =
    form.value
  if (!localNo.trim() || !name.trim()) {
    formError.value = '请填写患者编号和姓名。'
    return
  }
  saving.value = true
  formError.value = ''
  numberError.value = ''
  try {
    const patient = await apiWrite<Patient>('/patients', 'POST', {
      hospitalId,
      localNo: localNo.trim(),
      name: name.trim(),
      gender,
      birthDate,
      caseSource,
    })
    creating.value = false
    await router.push({
      name: 'patient',
      params: { patientId: patient.patientId },
    })
  } catch (error) {
    if (error instanceof ApiError && error.code === 'LOCAL_NO_CONFLICT') {
      numberError.value = error.message
    } else {
      formError.value = errorMessage(error)
    }
  } finally {
    saving.value = false
  }
}

onMounted(() => load())
</script>

<template>
  <header class="page-heading">
    <div>
      <h1>患者档案</h1>
      <p class="muted">打开患者档案，新建评估或继续填写草稿。</p>
    </div>
    <button
      v-if="writableHospitals.length && !creating"
      class="button primary"
      @click="openForm"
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
    <form class="stack" @submit.prevent="createPatient">
      <fieldset class="fields" :disabled="saving">
        <label
          >所属医院
          <select v-model="form.hospitalId" required>
            <option
              v-for="hospital in writableHospitals"
              :key="hospital.hospitalId"
              :value="hospital.hospitalId"
            >
              {{ hospital.hospitalName || hospital.hospitalId }}
            </option>
          </select>
        </label>
        <label
          >患者编号
          <input
            v-model="form.localNo"
            required
            :aria-invalid="Boolean(numberError)"
            :aria-describedby="numberError ? 'patient-number-error' : undefined"
            @input="numberError = ''"
          />
          <span
            v-if="numberError"
            id="patient-number-error"
            class="field-error"
            role="alert"
            >{{ numberError }}</span
          >
        </label>
        <label>姓名<input v-model="form.name" required /></label>
        <label
          >性别
          <select v-model="form.gender" required>
            <option value="" disabled>请选择</option>
            <option value="1">男</option>
            <option value="2">女</option>
          </select>
        </label>
        <label
          >出生日期<input v-model="form.birthDate" type="date" required
        /></label>
        <label
          >病例来源
          <select v-model="form.caseSource" required>
            <option value="" disabled>请选择</option>
            <option value="1">社区</option>
            <option value="2">医院</option>
          </select>
        </label>
      </fieldset>
      <p v-if="formError" class="error" role="alert">{{ formError }}</p>
      <div class="actions">
        <button class="button primary" :disabled="saving">
          {{ saving ? '正在建档…' : '保存并打开档案' }}
        </button>
        <button
          type="button"
          class="button"
          :disabled="saving"
          @click="creating = false"
        >
          取消
        </button>
      </div>
    </form>
  </section>

  <section class="panel" aria-labelledby="patient-list-heading">
    <div class="section-heading">
      <h2 id="patient-list-heading">患者列表</h2>
      <span v-if="result" class="muted">共 {{ result.total }} 人</span>
    </div>
    <p v-if="loading" role="status" class="muted">正在加载患者…</p>
    <div v-if="listError" class="stack">
      <p class="error" role="alert">{{ listError }}</p>
      <button class="button" @click="load()">重试</button>
    </div>
    <template v-else-if="result">
      <p v-if="!result.items.length && !loading" class="muted">
        当前没有可查看的患者档案。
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
                  }"
                  :aria-label="'打开' + patient.name + '的档案'"
                  >打开档案</RouterLink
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
