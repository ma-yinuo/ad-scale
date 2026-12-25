<script setup lang="ts">
import { clinicDemo } from '../api/clinic'
</script>

<template>
  <span v-if="clinicDemo" class="status">本机演示</span>
</template>
