<script setup lang="ts">
import { avatarChar } from '@/utils/chat'

/**
 * 会话/联系人头像：有图显示图片，无图用昵称首字 + 稳定底色占位。
 * size="small" 用于聊天头部的小头像。
 */
const props = defineProps<{
  name: string
  avatar?: string
  color: string
  small?: boolean
  online?: boolean
}>()
</script>

<template>
  <div
    class="conv-avatar"
    :class="{ small: props.small }"
    :style="{ background: props.avatar ? 'transparent' : props.color }"
  >
    <img v-if="props.avatar" :src="props.avatar" :alt="props.name" />
    <template v-else>{{ avatarChar(props.name) }}</template>
    <i v-if="props.online" class="online-dot"></i>
  </div>
</template>
