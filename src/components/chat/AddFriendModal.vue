<script setup lang="ts">
import { Modal } from 'ant-design-vue'
import type { UserInfo } from '@/model/entity/UserInfo'

/**
 * 添加好友弹窗：输入用户编号 userNo 搜索，命中后可发送好友请求。
 * 显隐用 v-model:open；搜索关键词用 v-model:keyword。
 */
defineProps<{
  open: boolean
  keyword: string
  searching: boolean
  searched: boolean
  result: UserInfo | null
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'update:keyword', value: string): void
  (e: 'search'): void
  (e: 'add', user: UserInfo): void
  (e: 'close'): void
}>()
</script>

<template>
  <Modal
    :open="open"
    title="添加好友"
    :footer="null"
    :width="420"
    @update:open="emit('update:open', $event)"
    @cancel="emit('close')"
  >
    <div class="add-friend">
      <div class="search-row">
        <input
          :value="keyword"
          class="friend-search-input"
          type="text"
          placeholder="输入用户编号 userNo"
          @input="emit('update:keyword', ($event.target as HTMLInputElement).value)"
          @keydown.enter="emit('search')"
        />
        <button class="friend-search-btn" :disabled="searching" @click="emit('search')">
          {{ searching ? '搜索中…' : '搜索' }}
        </button>
      </div>

      <!-- 搜索结果 -->
      <div v-if="result" class="result-card">
        <div class="result-avatar">
          <img v-if="result.avatar" :src="result.avatar" :alt="result.nickname" />
          <span v-else>{{ (result.nickname || '?').charAt(0) }}</span>
        </div>
        <div class="result-info">
          <div class="result-name">{{ result.nickname || '未命名用户' }}</div>
          <div class="result-no">编号：{{ result.userNo }}</div>
        </div>
        <button class="result-add-btn" @click="emit('add', result)">添加</button>
      </div>

      <!-- 空状态 -->
      <div v-else-if="searched && !searching" class="result-empty">未找到该用户</div>
    </div>
  </Modal>
</template>
