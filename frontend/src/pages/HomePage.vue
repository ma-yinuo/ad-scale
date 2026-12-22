<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { writableHospitals } from '../api/session'

const hospital = computed(() => writableHospitals.value[0]?.hospitalName)
</script>

<template>
  <header class="page-heading doctor-heading">
    <div>
      <h1>医生工作台</h1>
      <p v-if="hospital" class="muted">{{ hospital }}</p>
    </div>
    <div class="actions" aria-label="患者快捷操作">
      <RouterLink class="button" :to="{ name: 'patients' }"
        >查找患者</RouterLink
      >
      <RouterLink
        class="button primary"
        :to="{ name: 'patients', query: { create: '1' } }"
      >
        新建患者
      </RouterLink>
    </div>
  </header>
  <div class="doctor-columns">
    <section class="panel" aria-labelledby="patient-work-heading">
      <h2 id="patient-work-heading">患者档案</h2>
      <p class="muted">打开患者档案，查看历史评估或创建新的评估。</p>
      <RouterLink :to="{ name: 'patients' }">打开患者档案</RouterLink>
    </section>
    <aside class="panel" aria-labelledby="scale-work-heading">
      <h2 id="scale-work-heading">待办事项</h2>
      <p class="muted">从量表记录查看待处理的草稿、退回记录与待复核状态。</p>
      <RouterLink :to="{ name: 'scales' }">查看待处理量表</RouterLink>
    </aside>
  </div>
</template>
