<script setup lang="ts">
import { RouterLink } from 'vue-router'

const guides = [
  {
    title: '开始接诊',
    description:
      '在今日接诊打开患者，更新接诊状态。填写主诉和病史时可保存草稿。',
    route: 'home',
    label: '医生工作台',
  },
  {
    title: '创建和填写量表',
    description:
      '从患者档案创建评估，可同时选择多张量表。按表单章节导航填写并保存草稿。',
    route: 'patients',
    label: '患者档案',
  },
  {
    title: '继续填写或查看记录',
    description:
      '选择患者，切换待处理或全部记录。按日期、状态和量表筛选后打开相应条目。',
    route: 'scales',
    label: '量表记录',
  },
  {
    title: '发布摘要与记录随访',
    description:
      '在接诊页预览摘要后确认发布。在随访页面登记联系结果和下次计划。',
    route: 'care',
    label: '就诊摘要与随访',
  },
  {
    title: '查看和回复留言',
    description: '打开会话后可以标记已读、查看关联档案或填写回复。',
    route: 'inbox',
    label: '消息',
  },
]
const questions = [
  [
    '保存失败后，刚才的作答还在吗？',
    '当前页面会保留输入。重新进入记录时，可看到上一次成功保存的草稿。',
  ],
  [
    '接诊完成后，检查报告回传怎么办？',
    '从工作台的待办事项打开相应接诊，在报告区查看回传状态。',
  ],
  [
    '没有联系到患者，如何记录？',
    '在随访表单选择「未联系上」，记录本次情况和后续计划。该条记录将显示为待跟进。',
  ],
]
</script>

<template>
  <header class="page-heading"><h1>帮助</h1></header>
  <div class="doctor-columns">
    <section class="panel" aria-labelledby="guide-heading">
      <h2 id="guide-heading">常用操作</h2>
      <ul class="clinic-list">
        <li v-for="guide in guides" :key="guide.route">
          <div>
            <strong>{{ guide.title }}</strong>
            <p class="muted">{{ guide.description }}</p>
          </div>
          <RouterLink :to="{ name: guide.route }">{{ guide.label }}</RouterLink>
        </li>
      </ul>
    </section>
    <aside class="panel" aria-labelledby="faq-help-heading">
      <h2 id="faq-help-heading">常见问题</h2>
      <details
        v-for="[question, answer] in questions"
        :key="question"
        class="clinic-faq"
      >
        <summary>{{ question }}</summary>
        <p>{{ answer }}</p>
      </details>
    </aside>
  </div>
</template>
