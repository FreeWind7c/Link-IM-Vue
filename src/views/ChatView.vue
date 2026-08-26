<script setup lang="ts">
import { useChatController, ACTIVE_NAV_TAB_KEY } from '@/composables/useChatController'
import NavigationBar from '@/components/chat/NavigationBar.vue'
import ChatSidebar from '@/components/chat/ChatSidebar.vue'
import ContactsView from '@/components/chat/ContactsView.vue'
import ContactEmpty from '@/components/chat/ContactEmpty.vue'
import FriendRequestDetail from '@/components/chat/FriendRequestDetail.vue'
import FriendDetail from '@/components/chat/FriendDetail.vue'
import ChatHeader from '@/components/chat/ChatHeader.vue'
import ChatEmpty from '@/components/chat/ChatEmpty.vue'
import MessageList from '@/components/chat/MessageList.vue'
import ChatComposer from '@/components/chat/ChatComposer.vue'
import ThemeToggle from '@/components/chat/ThemeToggle.vue'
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
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { RtcMediaType } from '@/model/entity/LinkRTCCall'
import { accept, reject } from '@/tcp/handler/LinkRtcEventHandler'
import { useCallController } from '@/composables/useCallController'
import type { LinkFriendRequestVO, LinkFriendInfoVO } from '@/api/friend'
import '@/assets/chat.css'

const c = useChatController()

// 导航栏状态
type NavTab = 'chats' | 'contacts' | 'files' | 'workspace' | 'notifications' | 'settings'

const NAV_TABS: NavTab[] = ['chats', 'contacts', 'files', 'workspace', 'notifications', 'settings']

// 刷新后恢复上次选中的导航页签；存的值非法或没存过时回到会话
function restoreNavTab(): NavTab {
  const saved = localStorage.getItem(ACTIVE_NAV_TAB_KEY)
  return saved && (NAV_TABS as string[]).includes(saved) ? (saved as NavTab) : 'chats'
}

const activeNavTab = ref<NavTab>(restoreNavTab())
const activeConvTab = ref<'all' | 'unread' | 'single' | 'group'>('all')
const navExpanded = ref(false)

// 记住当前页签，刷新后恢复。用 watch 而不是写在点击回调里，
// 是为了覆盖「从好友详情发消息/发起通话」这类直接改 activeNavTab 的场景。
watch(activeNavTab, (tab) => {
  localStorage.setItem(ACTIVE_NAV_TAB_KEY, tab)
})

// 通知数量（示例）
const notificationCount = ref(0)

// 计算所有会话的未读消息总数
const totalUnreadCount = computed(() => {
  return c.filteredConversations.value.reduce((sum, conv) => sum + (conv.unread || 0), 0)
})

// 通讯录选中状态
const selectedRequest = ref<LinkFriendRequestVO>()
const selectedFriend = ref<LinkFriendInfoVO>()
const processingFriendRequest = ref(false)

function onNavTabChange(tab: NavTab) {
  activeNavTab.value = tab
  // 切换到通讯录时，清空选中状态
  if (tab === 'contacts') {
    selectedRequest.value = undefined
    selectedFriend.value = undefined
  }
}

// 选中好友申请
function onSelectRequest(request: LinkFriendRequestVO) {
  selectedRequest.value = request
  selectedFriend.value = undefined
}

// 选中好友
function onSelectFriend(friend: LinkFriendInfoVO) {
  selectedFriend.value = friend
  selectedRequest.value = undefined
}

// 同意好友申请
async function onApproveFriendRequest() {
  if (!selectedRequest.value || processingFriendRequest.value) return
  processingFriendRequest.value = true
  try {
    await c.acceptFriend(selectedRequest.value.id, selectedRequest.value.friendId)
    // 更新选中的申请状态
    selectedRequest.value.status = 1
  } finally {
    processingFriendRequest.value = false
  }
}

// 拒绝好友申请
async function onRejectFriendRequest() {
  if (!selectedRequest.value || processingFriendRequest.value) return
  processingFriendRequest.value = true
  try {
    await c.rejectFriend(selectedRequest.value.id, selectedRequest.value.friendId)
    // 更新选中的申请状态
    selectedRequest.value.status = 2
  } finally {
    processingFriendRequest.value = false
  }
}

// 从好友详情发消息
function onSendMessageToFriend() {
  if (!selectedFriend.value) return
  // 切换到会话视图
  activeNavTab.value = 'chats'
  // 查找或创建与该好友的会话
  const friendId = selectedFriend.value.userId
  const existingConv = c.filteredConversations.value.find(conv => conv.chatId === friendId)
  if (existingConv) {
    c.selectConversation(existingConv.id)
  } else {
    // 创建新会话（通过发送空消息触发）
    c.selectConversation(friendId)
  }
}

// 从好友详情发起语音通话
function onVoiceCallToFriend() {
  if (!selectedFriend.value) return
  activeNavTab.value = 'chats'
  const friendId = selectedFriend.value.userId
  const existingConv = c.filteredConversations.value.find(conv => conv.chatId === friendId)
  if (existingConv) {
    c.selectConversation(existingConv.id)
  }
  // 发起语音通话
  void call.startSingleCall('voice', friendId, friendId, selectedFriend.value.nickname)
}

// 从好友详情发起视频通话
function onVideoCallToFriend() {
  if (!selectedFriend.value) return
  activeNavTab.value = 'chats'
  const friendId = selectedFriend.value.userId
  const existingConv = c.filteredConversations.value.find(conv => conv.chatId === friendId)
  if (existingConv) {
    c.selectConversation(existingConv.id)
  }
  // 发起视频通话
  void call.startSingleCall('video', friendId, friendId, selectedFriend.value.nickname)
}

// 主题切换
function onThemeToggle() {
  const currentTheme = document.documentElement.getAttribute('data-theme')
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark'
  document.documentElement.setAttribute('data-theme', newTheme)
  localStorage.setItem('chat-theme', newTheme)
}

// 点击空白处关闭所有弹出菜单
function handleClickOutside(event: MouseEvent) {
  const target = event.target as HTMLElement

  // 关闭header三个点菜单
  if (c.showHeaderMenu.value && !target.closest('.header-actions')) {
    c.showHeaderMenu.value = false
  }

  // 关闭表情面板
  if (c.showEmoji.value && !target.closest('.composer-tools')) {
    c.showEmoji.value = false
  }
}

// 监听activeId变化，关闭所有弹出菜单
watch(() => c.activeId.value, () => {
  c.showHeaderMenu.value = false
  c.showEmoji.value = false
})

/**
 * 通话控制器：统一管理单聊与群聊通话（都使用腾讯云 TRTC）。
 */
const call = useCallController()

// MessageList 把它的滚动容器根元素回传，交给控制器的 messageListRef（用于滚动到底）
function onSetListEl(el: HTMLElement | null) {
  c.messageListRef.value = el
}

/**
 * 发起通话（主叫）：按**会话类型**分流。
 *
 *  - 单聊会话 → 跳转通话页，直接拨号（1对1）；
 *  - 群聊会话 → 先弹成员选择，确认后跳转通话页拨号（1对多）。
 *
 * 单聊和群聊都使用腾讯云 TRTC。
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

  // 单聊：会话 id 即对端 userId，跳转通话页直接拨
  void call.startSingleCall(mode, conv.chatId, conv.id, conv.name)
}

const onVoiceCall = () => startCall('voice')
const onVideoCall = () => startCall('video')

// 挂载时添加全局点击监听
onMounted(() => {
  document.addEventListener('click', handleClickOutside)
})

// 卸载时移除监听
onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
})
</script>

<template>
  <div class="chat-layout" :class="{ 'nav-expanded': navExpanded }">
    <!-- 左侧主导航栏 -->
    <NavigationBar
      v-model:expanded="navExpanded"
      :active-tab="activeNavTab"
      :notification-count="notificationCount"
      :unread-count="totalUnreadCount"
      :pending-friend-count="c.pendingFriendCount.value"
      :current-user="c.currentUser"
      :conn-status="c.connStatus.value"
      @tab-change="onNavTabChange"
      @user-click="c.openMyProfile"
      @theme-toggle="onThemeToggle"
    />

    <!-- 会话列表栏 -->
    <ChatSidebar
      v-if="activeNavTab === 'chats'"
      :pending-friend-count="c.pendingFriendCount.value"
      :search="c.search.value"
      :conversations="c.filteredConversations.value"
      :active-id="c.activeId.value"
      :loading-chats="c.loadingChats.value"
      :active-conv-tab="activeConvTab"
      @update:search="c.search.value = $event"
      @update:active-conv-tab="activeConvTab = $event"
      @add-friend="c.onAddFriend"
      @new-friends="c.openNewFriends"
      @group-chat="c.openGroupChat"
      @wallet="c.openWallet"
      @logout="c.onLogout"
      @select="c.selectConversation"
    />

    <!-- 通讯录视图 -->
    <ContactsView
      v-if="activeNavTab === 'contacts'"
      :pending-friend-count="c.pendingFriendCount.value"
      @new-friends="c.openNewFriends"
      @mark-processed="c.markFriendRequestProcessed"
      @select-request="onSelectRequest"
      @select-friend="onSelectFriend"
    />

    <!-- 主聊天区或通讯录详情区 -->
    <section class="main">
      <!-- 通讯录模式：显示联系人详情 -->
      <template v-if="activeNavTab === 'contacts'">
        <!-- 未选中任何人：空状态 -->
        <ContactEmpty v-if="!selectedRequest && !selectedFriend" />

        <!-- 选中好友申请：显示申请详情 -->
        <FriendRequestDetail
          v-else-if="selectedRequest"
          :request="selectedRequest"
          :processing="processingFriendRequest"
          @approve="onApproveFriendRequest"
          @reject="onRejectFriendRequest"
        />

        <!-- 选中好友：显示好友详情 -->
        <FriendDetail
          v-else-if="selectedFriend"
          :friend="selectedFriend"
          @send-message="onSendMessageToFriend"
          @voice-call="onVoiceCallToFriend"
          @video-call="onVideoCallToFriend"
        />
      </template>

      <!-- 会话模式：正常聊天界面 -->
      <template v-else-if="activeNavTab === 'chats'">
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
