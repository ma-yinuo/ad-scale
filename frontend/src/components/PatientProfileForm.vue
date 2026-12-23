<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { ApiError, apiWrite, errorMessage } from '../api/client'
import { patientPath, type Patient } from '../api/assessment'
import { writableHospitals } from '../api/session'

const { patient } = defineProps<{ patient?: Patient }>()
const emit = defineEmits<{ saved: [Patient]; cancel: [] }>()
const busy = ref(false)
const error = ref('')
const fieldErrors = ref<Record<string, string>>({})
const form = reactive({
  hospitalId:
    patient?.hospitalId ?? writableHospitals.value[0]?.hospitalId ?? '',
  localNo: patient?.localNo ?? '',
  name: patient?.name ?? '',
  gender: patient?.gender ?? '',
  birthDate: patient?.birthDate ?? '',
  caseSource: patient?.caseSource ?? '',
})
const values = computed(() => ({
  name: form.name.trim(),
  gender: form.gender,
  birthDate: form.birthDate,
  caseSource: form.caseSource,
}))
const changes = computed(() =>
  Object.fromEntries(
    Object.entries(values.value).filter(
      ([key, value]) =>
        value !== (patient?.[key as keyof typeof values.value] ?? ''),
    ),
  ),
)
const fields = [
  { key: 'localNo', label: '患者编号', type: 'text' },
  { key: 'name', label: '姓名', type: 'text' },
  {
    key: 'gender',
    label: '性别',
    options: [
      ['1', '男'],
      ['2', '女'],
    ],
  },
  { key: 'birthDate', label: '出生日期', type: 'date' },
  {
    key: 'caseSource',
    label: '病例来源',
    options: [
      ['1', '社区'],
      ['2', '医院'],
    ],
  },
] as const
const fieldNames: Record<string, string> = {
  'cover.study_no': 'localNo',
  'cover.name': 'name',
  'demographics.a1': 'gender',
  'demographics.a3': 'birthDate',
  'demographics.a10': 'caseSource',
}

async function save() {
  if (busy.value) return
  error.value = ''
  fieldErrors.value = {}
  if (!form.localNo.trim() || !values.value.name) {
    error.value = '请填写患者编号和姓名。'
    return
  }
  busy.value = true
  try {
    if (patient) {
      const updated = await apiWrite<Patient | undefined>(
        patientPath(patient.patientId),
        'PATCH',
        {
          ...Object.fromEntries(
            Object.entries(changes.value).map(([key, value]) => [
              key,
              value || null,
            ]),
          ),
          expectedRevision: patient.revision,
        },
      )
      emit('saved', { ...patient, ...changes.value, ...updated })
    } else {
      emit(
        'saved',
        await apiWrite<Patient>('/patients', 'POST', {
          hospitalId: form.hospitalId,
          localNo: form.localNo.trim(),
          ...values.value,
        }),
      )
    }
  } catch (cause) {
    error.value = errorMessage(cause)
    if (cause instanceof ApiError) {
      for (const issue of cause.fieldErrors) {
        const key =
          fieldNames[issue.fieldId ?? ''] ??
          issue.path?.split('/').pop() ??
          issue.fieldId
        if (key) fieldErrors.value[key] = issue.message
      }
      if (cause.code === 'LOCAL_NO_CONFLICT')
        fieldErrors.value.localNo = cause.message
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form class="stack" @submit.prevent="save">
    <fieldset class="fields" :disabled="busy">
      <label v-if="!patient"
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
      <label v-for="field in fields" :key="field.key">
        {{ field.label }}
        <select
          v-if="'options' in field"
          v-model="form[field.key]"
          :required="!patient"
          :aria-invalid="Boolean(fieldErrors[field.key])"
          :aria-describedby="
            fieldErrors[field.key] ? 'patient-error-' + field.key : undefined
          "
          @change="delete fieldErrors[field.key]"
        >
          <option value="">请选择</option>
          <option
            v-for="[code, label] in field.options"
            :key="code"
            :value="code"
          >
            {{ label }}
          </option>
        </select>
        <input
          v-else
          v-model="form[field.key]"
          :type="field.type"
          :required="!patient || field.key === 'name'"
          :readonly="Boolean(patient && field.key === 'localNo')"
          :aria-invalid="Boolean(fieldErrors[field.key])"
          :aria-describedby="
            fieldErrors[field.key] ? 'patient-error-' + field.key : undefined
          "
          @input="delete fieldErrors[field.key]"
        />
        <span
          v-if="fieldErrors[field.key]"
          :id="'patient-error-' + field.key"
          class="field-error"
          >{{ fieldErrors[field.key] }}</span
        >
      </label>
    </fieldset>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="actions">
      <button
        class="button primary"
        :disabled="busy || Boolean(patient && !Object.keys(changes).length)"
      >
        {{ busy ? '正在保存…' : patient ? '保存档案' : '保存并打开档案' }}
      </button>
      <button
        type="button"
        class="button"
        :disabled="busy"
        @click="emit('cancel')"
      >
        取消
      </button>
    </div>
  </form>
</template>
