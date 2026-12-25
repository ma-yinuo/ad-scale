<script setup lang="ts">
import { computed } from 'vue'
import {
  mmseScale,
  recordStatus,
  type ScaleConfiguration,
  type ScaleRecord,
} from '../../api/assessment'
import { fieldKey } from './formRules'

const props = defineProps<{
  record: ScaleRecord
  fields: ScaleConfiguration['fields']
}>()

const entries = computed(
  () =>
    new Map(
      [...props.record.answers, ...(props.record.scores ?? [])].map((entry) => [
        fieldKey(entry),
        entry,
      ]),
    ),
)
const fields = computed(() =>
  props.fields.map((field) => {
    const match = /^mmse\.item_(\d+)\.(answer|score|retries)$/.exec(
      field.fieldId,
    )
    const labels: Record<string, string> = {
      answer: '作答',
      score: '评分',
      retries: '重试',
    }
    const label = match
      ? `第 ${Number(match[1])} 项${labels[match[2]!]}`
      : field.fieldId === 'mmse.total_score'
        ? '总分'
        : field.label || field.fieldId
    const answer = entries.value.get(fieldKey(field))
    let value = '未填写'
    if (answer?.answerState === 'ANSWERED' && answer.value != null) {
      value = Array.isArray(answer.value)
        ? answer.value.join('、')
        : String(answer.value)
    } else if (answer?.answerState === 'UNABLE_TO_COMPLETE') {
      value = '无法完成'
    } else if (answer?.answerState === 'NOT_APPLICABLE') {
      value = '不适用'
    }
    return { key: fieldKey(field), label, value }
  }),
)
</script>

<template>
  <header class="page-heading">
    <div>
      <h1>{{ mmseScale.label }}</h1>
      <p class="muted">版本 {{ record.scaleVersion }}</p>
    </div>
    <div class="actions">
      <span class="status">{{ recordStatus(record.status) }}</span>
      <slot name="header-actions" />
    </div>
  </header>
  <section class="panel stack">
    <h2>MMSE 记录</h2>
    <p v-if="!fields.length">当前账号没有可查看的题目。</p>
    <div v-else class="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">项目</th>
            <th scope="col">结果</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="field in fields" :key="field.key">
            <th scope="row">{{ field.label }}</th>
            <td>{{ field.value }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
  <footer v-if="$slots['draft-actions']" class="panel save-bar">
    <div class="actions">
      <slot name="draft-actions" />
    </div>
  </footer>
</template>
