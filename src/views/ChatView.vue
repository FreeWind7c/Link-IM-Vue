<script setup lang="ts">
import { useChatController } from '@/composables/useChatController'
import ChatSidebar from '@/components/chat/ChatSidebar.vue'
import ChatHeader from '@/components/chat/ChatHeader.vue'
import ChatEmpty from '@/components/chat/ChatEmpty.vue'
import MessageList from '@/components/chat/MessageList.vue'
import ChatComposer from '@/components/chat/ChatComposer.vue'
import AddFriendModal from '@/components/chat/AddFriendModal.vue'
import NewFriendsModal from '@/components/chat/NewFriendsModal.vue'
import GroupChatModal from '@/components/chat/GroupChatModal.vue'
import GroupInfoDrawer from '@/components/chat/GroupInfoDrawer.vue'
import InviteMemberModal from '@/components/chat/InviteMemberModal.vue'
import MemberPickModal from '@/components/chat/MemberPickModal.vue'
import MyProfileModal from '@/components/chat/MyProfileModal.vue'
import WalletModal from '@/components/chat/WalletModal.vue'
import RedPacketModal from '@/components/chat/RedPacketModal.vue'
import RedPacketDetailModal from '@/components/chat/RedPacketDetailModal.vue'
import RechargeModal from '@/components/chat/RechargeModal.vue'
import ForwardPickModal from '@/components/chat/ForwardPickModal.vue'
import CallModal from '@/components/chat/CallModal.vue'
import IncomingCallModal from '@/components/chat/IncomingCallModal.vue'
import { ref, watch } from 'vue'
import { RtcMediaType } from '@/model/entity/LinkRTCCall'
import { accept, reject } from '@/tcp/handler/LinkRtcEventHandler'
import { useCallController } from '@/composables/useCallController'
import '@/assets/chat.css'

const c = useChatController()

/**
 * 通话控制器：负责群通话的成员选择与弹窗状态。
 * 单聊通话仍用下方的 callOpen/callMode/… 一套（自研 WebRTC）。
 */
const call = useCallController()

// 通话弹窗状态
const callOpen = ref(false)
const callMode = ref<'voice' | 'video'>('voice')
// 通话对端 id（主叫时=当前会话；被叫接受时=来电方 sndId）
const callPeerId = ref('')
// 通话会话 id（主叫时=当前会话 chatId；被叫接受时=来电携带的 chatId）
const callChatId = ref('')

// MessageList 把它的滚动容器根元素回传，交给控制器的 messageListRef（用于滚动到底）
function onSetListEl(el: HTMLElement | null) {
  c.messageListRef.value = el
}

// 是否由本端发起：主叫=true（采集后发 CALL）；被叫接受=false（只采集渲染）
const callInitiate = ref(true)

/**
 * 发起通话（主叫）：按**会话类型**分流，不是按参与人数。
 *
 *  - 单聊会话 → 自研 WebRTC，直接拨号（会话 id 即对端 userId）；
 *  - 群聊会话 → TRTC，先弹成员选择，确认后才发起。
 *
 * 早期实现无论单聊群聊都走 WebRTC，且把群会话的 id（groupId）当作对端
 * userId 去拨号，所以在群里点通话必然打不通。
 */
/** 选人弹窗一次拉多少群成员（抽屉里那份是 4×4 网格的 14，这里不受网格限制） */
const GROUP_CALL_MEMBER_LIMIT = 200

function startCall(mode: 'voice' | 'video') {
  const conv = c.activeConversation.value
  if (!conv?.chatId) return

  if (conv.isGroup) {
    // 群聊：先选人。名单现拉（见 pickGroupCallMembers 注释），不用抽屉里那份缓存
    void call.pickGroupCallMembers(
      mode,
      conv.chatId,
      conv.id,
      c.getMyId(),
      (groupId) => c.fetchGroupMembers(groupId, GROUP_CALL_MEMBER_LIMIT),
      conv.name,
    )
    return
  }

  // 单聊：会话 id 即对端 userId，直接拨
  callMode.value = mode
  callPeerId.value = conv.id
  callChatId.value = conv.chatId
  callInitiate.value = true
  callOpen.value = true
}

const onVoiceCall = () => startCall('voice')
const onVideoCall = () => startCall('video')

// 接受来电（被叫）：回 ACCEPT 给主叫（回显来电的 chatId/messageId），再按 mediaType 采集渲染
function onAcceptCall() {
  const call = c.incomingCall.value
  if (!call) return
  accept(call.sndId, call.mediaType, call.chatId, call.messageId)
  callMode.value = call.mediaType === RtcMediaType.VIDEO ? 'video' : 'voice'
  callPeerId.value = call.sndId
  callChatId.value = call.chatId
  callInitiate.value = false
  c.showIncomingCall.value = false
  callOpen.value = true
}

// 拒绝来电（被叫）：回 CANCEL 给主叫（回显来电的 chatId/messageId），关闭来电框
function onRejectCall() {
  const call = c.incomingCall.value
  if (call) reject(call.sndId, call.mediaType, call.chatId, call.messageId)
  c.showIncomingCall.value = false
  c.incomingCall.value = null
}

// 本地流采集成功（父级可在此接入 WebRTC/信令）
function onCallStream(stream: MediaStream) {
  console.log('local stream ready:', stream)
}

// 对端挂断/取消：控制层自增 callEndTick，这里关闭进行中的通话弹窗
// （callOpen 置 false → CallModal 的 open watch 触发 stopCapture，关流不再回发信令）
watch(
  () => c.callEndTick.value,
  () => {
    callOpen.value = false
  },
)
</script>

<template>
  <div class="chat-layout">
    <!-- 左侧栏 -->
    <ChatSidebar
      :current-user="c.currentUser"
      :show-user-menu="c.showUserMenu.value"
      :pending-friend-count="c.pendingFriendCount.value"
      :search="c.search.value"
      :conversations="c.filteredConversations.value"
      :active-id="c.activeId.value"
      :loading-chats="c.loadingChats.value"
      @update:show-user-menu="c.showUserMenu.value = $event"
      @update:search="c.search.value = $event"
      @add-friend="c.onAddFriend"
      @new-friends="c.openNewFriends"
      @group-chat="c.openGroupChat"
      @wallet="c.openWallet"
      @logout="c.onLogout"
      @select="c.selectConversation"
      @avatar-click="c.openMyProfile"
    />

    <!-- 主聊天区 -->
    <section class="main">
      <!-- 未选中会话：空状态占位 -->
      <ChatEmpty v-if="!c.hasActiveConversation.value" />

      <!-- 已选中会话：正常聊天界面 -->
      <template v-else>
        <ChatHeader
          :conversation="c.activeConversation.value"
          :conn-status="c.connStatus.value"
          :conn-text="c.connText.value"
          :show-menu="c.showHeaderMenu.value"
          @toggle-menu="c.toggleHeaderMenu"
          @group-info="c.openGroupInfo"
          @profile-info="c.openProfileInfo"
        />

        <MessageList
          :conversation="c.activeConversation.value"
          :me-avatar="c.currentUser.avatar"
          :typing="!!c.typingMap[c.activeConversation.value.id]"
          :resolve-name="(uid) => c.resolveUserName(c.activeConversation.value.id, uid)"
          :highlight-msg-id="c.highlightMsgId.value"
          :select-mode="c.forwardMode.value"
          :selected-ids="c.forwardSelectedIds.value"
          @set-list-el="onSetListEl"
          @mention-click="c.onMentionClick"
          @reply="c.startReply"
          @forward="c.startForward"
          @quote-click="(msg) => msg.quote && c.jumpToQuote(msg.quote)"
          @toggle-select="c.toggleForwardSelect"
          @redpack-click="c.onRedPackClick"
        />

        <!-- 转发多选工具条：进入多选模式时替代输入区，显示已选数量 + 转发/取消 -->
        <div v-if="c.forwardMode.value" class="forward-toolbar">
          <span class="forward-count">已选 {{ c.forwardSelectedCount.value }} 条</span>
          <div class="forward-actions">
            <button class="forward-cancel" @click="c.cancelForward">取消</button>
            <button
              class="forward-confirm"
              :disabled="c.forwardSelectedCount.value < 1"
              @click="c.openForwardPick"
            >
              转发
            </button>
          </div>
        </div>

        <!-- @我 浮动跳转按钮：有未读 @我 时出现，点击依次跳转，点完自动消失 -->
        <Transition name="at-jump">
          <button v-if="c.showAtJump.value" class="at-jump-btn" @click="c.jumpNextAt">
            <span class="at-jump-icon">@</span>
            <span>有人@我</span>
          </button>
        </Transition>


        <ChatComposer
          v-if="!c.forwardMode.value"
          :ref="(el) => (c.composerRef.value = el as any)"
          :show-emoji="c.showEmoji.value"
          :emojis="c.emojis"
          :pending-images="c.pendingImages.value"
          :send-disabled="c.sendDisabled.value"
          :members="c.mentionMembers.value"
          :can-mention-all="c.canMentionAll.value"
          :disabled="c.composerDisabled.value"
          :reply-target="c.replyTarget.value"
          @update:show-emoji="c.showEmoji.value = $event"
          @update:empty="c.composerEmpty.value = $event"
          @trigger-image="c.triggerImage"
          @trigger-video="c.triggerVideo"
          @trigger-file="c.triggerFile"
          @red-packet="c.openRedPacket"
          @voice-call="onVoiceCall"
          @video-call="onVideoCall"
          @remove-pending="c.removePendingImage"
          @cancel-reply="c.cancelReply"
          @send="c.sendMessage"
        >
          <template #file-inputs>
            <input :ref="(el) => (c.imageInputRef.value = el as HTMLInputElement | null)" type="file" accept="image/*" hidden @change="c.onImagePicked" />
            <input :ref="(el) => (c.videoInputRef.value = el as HTMLInputElement | null)" type="file" accept="video/*" hidden @change="c.onVideoPicked" />
            <input :ref="(el) => (c.fileInputRef.value = el as HTMLInputElement | null)" type="file" hidden @change="c.onFilePicked" />
          </template>
        </ChatComposer>
      </template>
    </section>

    <!-- 添加好友弹窗 -->
    <AddFriendModal
      :open="c.showAddFriend.value"
      :keyword="c.searchKeyword.value"
      :searching="c.searching.value"
      :searched="c.searched.value"
      :result="c.searchResult.value"
      @update:open="c.showAddFriend.value = $event"
      @update:keyword="c.searchKeyword.value = $event"
      @search="c.doSearchUser"
      @add="c.addFriend"
      @close="c.closeAddFriend"
    />

    <!-- 新朋友弹窗 -->
    <NewFriendsModal
      :open="c.showNewFriends.value"
      :requests="c.friendRequests"
      @update:open="c.showNewFriends.value = $event"
      @accept="c.acceptFriend"
      @reject="c.rejectFriend"
      @close="c.closeNewFriends"
    />

    <!-- 发起群聊弹窗 -->
    <GroupChatModal
      :open="c.showGroupChat.value"
      :friends="c.groupCandidates.value"
      :selected-indexes="c.groupSelectedIndexes.value"
      :creating="c.creatingGroup.value"
      @update:open="c.showGroupChat.value = $event"
      @toggle="c.toggleGroupMember"
      @create="c.createGroupChat"
      @close="c.closeGroupChat"
    />

    <!-- 群信息抽屉（群成员展示，从右侧滑出） -->
    <GroupInfoDrawer
      :open="c.showGroupInfo.value"
      :members="c.groupMembers.value"
      :loading="c.loadingMembers.value"
      :can-manage="c.canManageMembers.value"
      :is-creator="c.isCreator.value"
      @update:open="c.showGroupInfo.value = $event"
      @close="c.closeGroupInfo"
      @invite="c.inviteGroupMember"
      @remove="c.removeGroupMember"
      @set-admin="c.setGroupAdmin"
    />

    <!-- 邀请成员进群弹窗 -->
    <InviteMemberModal
      :open="c.showInviteMember.value"
      :friends="c.inviteCandidates.value"
      :selected-indexes="c.inviteSelectedIndexes.value"
      :inviting="c.inviting.value"
      @update:open="c.showInviteMember.value = $event"
      @toggle="c.toggleInviteMember"
      @confirm="c.confirmInviteMembers"
      @close="c.closeInviteMember"
    />

    <!-- 移除群成员弹窗 -->
    <MemberPickModal
      :open="c.showRemoveMember.value"
      title="移除成员"
      confirm-text="确认移除"
      empty-text="没有可移除的成员"
      :members="c.removableMembers.value"
      :selected-ids="c.removeSelectedIds.value"
      :busy="c.removing.value"
      @update:open="c.showRemoveMember.value = $event"
      @toggle="c.toggleRemoveMember"
      @confirm="c.confirmRemoveMembers"
      @close="c.closeRemoveMember"
    />

    <!-- 设为管理员弹窗 -->
    <MemberPickModal
      :open="c.showSetAdmin.value"
      title="设为管理员"
      confirm-text="确认设置"
      empty-text="没有可设为管理员的成员"
      :members="c.adminCandidates.value"
      :selected-ids="c.adminSelectedIds.value"
      :busy="c.settingAdmin.value"
      @update:open="c.showSetAdmin.value = $event"
      @toggle="c.toggleSetAdmin"
      @confirm="c.confirmSetAdmins"
      @close="c.closeSetAdmin"
    />

    <!-- 我的个人信息弹窗（点击侧栏头像） -->
    <MyProfileModal
      :open="c.showMyProfile.value"
      :name="c.currentUser.name"
      :avatar-url="c.currentUser.avatarUrl"
      :user-no="c.currentUser.userNo"
      @update:open="c.showMyProfile.value = $event"
      @close="c.closeMyProfile"
      @copy="c.copyUserNo"
    />

    <!-- 钱包弹窗（未开通先设支付密码；已开通展示余额 + 流水） -->
    <WalletModal
      :open="c.showWallet.value"
      :created="c.walletCreated.value"
      :balance="c.walletBalance.value"
      :records="c.walletRecords"
      :loading="c.walletLoading.value"
      :loading-more="c.walletLoadingMore.value"
      :has-more="c.walletHasMore.value"
      :password="c.walletPassword.value"
      :password-confirm="c.walletPasswordConfirm.value"
      :initing="c.walletIniting.value"
      @update:open="c.showWallet.value = $event"
      @update:password="c.walletPassword.value = $event"
      @update:password-confirm="c.walletPasswordConfirm.value = $event"
      @init="c.submitInitWallet"
      @recharge="c.openRecharge"
      @withdraw="c.withdrawWallet"
      @load-more="c.loadMoreWallet"
      @close="c.closeWallet"
    />

    <!-- 充值弹窗（输入密钥兑换余额），叠在钱包弹窗之上 -->
    <RechargeModal
      :open="c.showRecharge.value"
      :secret-key="c.rechargeSecretKey.value"
      :redeeming="c.rechargeRedeeming.value"
      @update:open="c.showRecharge.value = $event"
      @update:secret-key="c.rechargeSecretKey.value = $event"
      @redeem="c.submitRecharge"
      @close="c.closeRecharge"
    />

    <!-- 发红包弹窗（单聊填金额+祝福语；群聊多填个数，走拼手气红包） -->
    <RedPacketModal
      :open="c.showRedPacket.value"
      :is-group="c.packetIsGroup.value"
      :peer-name="c.activeConversation.value.name"
      :amount="c.packetAmount.value"
      :count="c.packetCount.value"
      :blessing="c.packetBlessing.value"
      :password="c.packetPassword.value"
      :sending="c.packetSending.value"
      @update:open="c.showRedPacket.value = $event"
      @update:amount="c.packetAmount.value = $event"
      @update:count="c.packetCount.value = $event"
      @update:blessing="c.packetBlessing.value = $event"
      @update:password="c.packetPassword.value = $event"
      @send="c.sendRedPacket"
      @close="c.closeRedPacket"
    />

    <!-- 红包详情 / 拆红包弹窗：点消息里的红包封面弹出 -->
    <RedPacketDetailModal
      :open="c.showPacketDetail.value"
      :cover="c.packetDetailCover.value"
      :loading="c.packetDetailLoading.value"
      :grabbing="c.packetGrabbing.value"
      :detail="c.packetDetail.value"
      :blessing="c.packetDetailBlessing.value"
      :sender-name="c.packetDetailSender.value"
      @update:open="c.showPacketDetail.value = $event"
      @grab="c.grabRedPacket"
      @detail="c.viewPacketDetail"
      @close="c.closePacketDetail"
    />

    <!-- 转发：选接收者弹窗（从会话列表多选，最多 10 个单聊会话） -->
    <ForwardPickModal
      :open="c.showForwardPick.value"
      :conversations="c.filteredConversations.value"
      :selected-ids="c.forwardTargetIds.value"
      :message-count="c.forwardSelectedCount.value"
      :busy="c.forwarding.value"
      @update:open="c.showForwardPick.value = $event"
      @toggle="c.toggleForwardTarget"
      @confirm="c.confirmForward"
      @close="c.closeForwardPick"
    />

    <!-- 通话弹窗（语音 / 视频） -->
    <CallModal
      v-model:open="callOpen"
      :mode="callMode"
      :peer-id="callPeerId"
      :chat-id="callChatId"
      :initiate="callInitiate"
      :peer-name="c.activeConversation.value.name"
      :peer-avatar="c.activeConversation.value.avatar"
      @stream="onCallStream"
    />

    <!-- 来电弹窗（接受 / 拒绝）：仅单聊，走自研 WebRTC 信令 -->
    <IncomingCallModal
      v-model:open="c.showIncomingCall.value"
      :call="c.incomingCall.value"
      :caller-name="c.incomingCaller.value.name"
      :caller-avatar="c.incomingCaller.value.avatar"
      @accept="onAcceptCall"
      @reject="onRejectCall"
    />

    <!-- 群通话：选择参与成员（群人数可能很多，不能一点按钮就全员振铃） -->
    <MemberPickModal
      v-model:open="call.memberPickOpen.value"
      :title="call.pickTitle.value"
      confirm-text="发起通话"
      :members="call.pickableMembers.value"
      :selected-ids="call.pickedIds.value"
      :busy="false"
      :loading="call.loadingMembers.value"
      empty-text="群里没有其他成员"
      @toggle="call.toggleMember"
      @confirm="call.confirmGroupCall"
      @close="call.closeMemberPick"
    />
  </div>
</template>
