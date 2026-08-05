<script setup lang="ts">
import { Modal } from 'ant-design-vue'
import { RtcMediaType, type LinkRTCCall } from '@/model/entity/LinkRTCCall'

/**
 * 来电弹窗：收到对端 RTCEventType.CALL 时弹出，展示「接受 / 拒绝」。
 *
 * 自身不采集媒体、不做信令；接受/拒绝仅向父级 emit，
 * 由父级决定后续（接受→采集本地媒体、回 ACCEPT；拒绝→回 CANCEL）。
 */
defineProps<{
  open: boolean
  /** 来电数据（含 sndId / mediaType） */
  call: LinkRTCCall | null
  /** 主叫显示名 */
  callerName?: string
  /** 主叫头像 */
  callerAvatar?: string
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'accept'): void
  (e: 'reject'): void
}>()
</script>

<template>
  <Modal
    :open="open"
    title="来电"
    :footer="null"
    :width="340"
    :mask-closable="false"
    :closable="false"
    @update:open="emit('update:open', $event)"
  >
    <div class="incoming-call">
      <div class="incoming-avatar">
        <img v-if="callerAvatar" :src="callerAvatar" :alt="callerName" />
        <span v-else>{{ (callerName || '?').charAt(0) }}</span>
      </div>
      <div class="incoming-name">{{ callerName || call?.sndId || '对方' }}</div>
      <div class="incoming-type">
        邀请你进行{{ call?.mediaType === RtcMediaType.VIDEO ? '视频' : '语音' }}通话…
      </div>
      <div class="incoming-actions">
        <button class="incoming-btn reject" title="拒绝" @click="emit('reject')">
          <span class="incoming-btn-icon">📵</span>
          <span>拒绝</span>
        </button>
        <button class="incoming-btn accept" title="接受" @click="emit('accept')">
          <span class="incoming-btn-icon">📞</span>
          <span>接受</span>
        </button>
      </div>
    </div>
  </Modal>
</template>

<style scoped>
.incoming-call {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 12px 0;
}
.incoming-avatar {
  width: 88px;
  height: 88px;
  border-radius: 50%;
  overflow: hidden;
  background: #1677ff;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 36px;
}
.incoming-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.incoming-name {
  font-size: 18px;
  font-weight: 600;
}
.incoming-type {
  color: #888;
  font-size: 14px;
}
.incoming-actions {
  display: flex;
  gap: 48px;
  margin-top: 12px;
}
.incoming-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 13px;
  color: #333;
}
.incoming-btn-icon {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  color: #fff;
}
.incoming-btn.reject .incoming-btn-icon {
  background: #ff4d4f;
}
.incoming-btn.accept .incoming-btn-icon {
  background: #52c41a;
}
</style>
