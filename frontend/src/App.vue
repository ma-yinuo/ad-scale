<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
</script>

<template>
  <div class="app">
    <nav aria-label="主导航">
      <RouterLink to="/">首页</RouterLink>
      <RouterLink to="/login">登录</RouterLink>
    </nav>
    <main>
      <RouterView />
    </main>
  </div>
</template>

<style>
:root {
  color: #1f2937;
  font-family: system-ui, 'Microsoft YaHei', sans-serif;
  line-height: 1.5;
}

body {
  margin: 0;
}

.app {
  max-width: 48rem;
  margin-inline: auto;
  padding: 1.5rem;
}

nav {
  display: flex;
  gap: 1.25rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid #d1d5db;
}

a {
  color: #1454a4;
}

a[aria-current='page'] {
  font-weight: 700;
}
</style>
