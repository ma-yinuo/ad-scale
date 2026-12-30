<script setup lang="ts">
import { RouterLink, type LocationQueryRaw } from 'vue-router'
import { assessmentScale, recordStatus } from '../api/assessment'
import { clinicDemo } from '../api/clinic'
import type { RecordRow } from '../api/recordDirectory'
import { scaleRecordRoute } from '../router/scaleRecordRoute'
import { mmsePrototypeUrl } from '../router/mmsePrototype'

defineProps<{ rows: RecordRow[]; returnQuery: LocationQueryRaw }>()
const respondentLabels = {
  staff: '医生填写',
  self: '患者填写',
  family: '家属填写',
}
</script>

<template>
  <div class="table-scroll">
    <table>
      <thead>
        <tr>
          <th scope="col">患者 / 本院编号</th>
          <th scope="col">评估日期</th>
          <th scope="col">量表</th>
          <th scope="col">填写人</th>
          <th scope="col">状态</th>
          <th scope="col">操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.recordId">
          <td>
            {{ row.patientName || '患者 ' + row.patientId }}
            <span v-if="row.localNo" class="report-secondary">{{
              row.localNo
            }}</span>
          </td>
          <td>{{ row.day || '未登记' }}</td>
          <td>
            {{ assessmentScale(row.scaleCode)?.label ?? row.scaleCode }}
            <span>· {{ row.scaleVersion }}</span>
          </td>
          <td>
            {{
              row.respondent
                ? respondentLabels[row.respondent]
                : clinicDemo
                  ? '医生填写'
                  : '待分配'
            }}
          </td>
          <td>
            <span class="status">{{ recordStatus(row.status) }}</span>
            <span v-if="row.origin" class="report-secondary">
              {{ row.origin === 'IMPORT' ? '导入' : '本地'
              }}<template v-if="row.hospitalId">
                · 医院 {{ row.hospitalId }}</template
              >
            </span>
          </td>
          <td>
            <a
              v-if="row.scaleCode === 'MMSE' && assessmentScale(row.scaleCode)"
              class="record-action"
              :href="
                mmsePrototypeUrl(
                  row.status,
                  {
                    recordId: row.recordId,
                    submissionId: row.latestSubmissionId,
                    patientId: row.patientId,
                    assessedAt: row.assessedAt,
                  },
                  {
                    hospitalId: row.hospitalId,
                    patientId: row.patientId,
                    scaleCode: row.scaleCode,
                  },
                )
              "
              target="_blank"
              rel="noopener"
              >打开记录</a
            >
            <RouterLink
              v-else-if="assessmentScale(row.scaleCode)"
              class="record-action"
              :to="
                scaleRecordRoute(row.patientId, row.recordId, {
                  from: 'records',
                  ...returnQuery,
                })
              "
              >{{
                row.status === 'DRAFT'
                  ? '继续填写'
                  : row.status === 'RETURNED'
                    ? '继续修订'
                    : '查看记录'
              }}</RouterLink
            >
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
