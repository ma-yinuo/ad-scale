<script setup lang="ts">
import { clinicDemo } from '../api/clinic'
</script>

<template>
  <span v-if="clinicDemo" class="status">演示模式</span>
</template>
