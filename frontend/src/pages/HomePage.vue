<script setup lang="ts">
import { RouterLink } from 'vue-router'
</script>

<template>
  <header class="page-heading doctor-heading">
    <h1>医生工作台</h1>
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
      <RouterLink :to="{ name: 'patients' }">打开患者档案</RouterLink>
    </section>
    <aside class="panel" aria-labelledby="scale-work-heading">
      <h2 id="scale-work-heading">待办事项</h2>
      <RouterLink :to="{ name: 'scales' }">查看待处理量表</RouterLink>
    </aside>
  </div>
</template>
