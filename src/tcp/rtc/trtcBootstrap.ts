import { ref } from 'vue'
import { trtcManager } from '@/tcp/rtc/trtcManager'
import { userStore } from '@/store/user'

/**
 * TRTC 初始化的**全局**状态。
 *
 * 为什么放在模块级而不是某个 composable 里：聊天页和通话页是两个独立组件，
 * composable 内部的 ref 各建各的，互相看不见。而「腾讯云 IM 是否已登录」
 * 是整个应用唯一一份事实——通话页判断能不能拨号，靠的就是聊天页那次初始化的结果。
 *
 * 另外，群通话依赖腾讯云 IM 长连接（`TUICallKitAPI.init()` 内部会登录一个 chat 实例），
 * 不 init 就不只是打不出去——**别人的来电也收不到**，引擎根本不会触发 onCallReceived。
 * 所以进聊天页就要无条件初始化，而不是等用户点通话按钮。
 */

/** 腾讯云 IM / TRTC 引擎是否已就绪 */
export const trtcReady = ref(false)
/** 最近一次初始化失败的原因，用于给出具体提示而不是干瞪眼 */
export const trtcError = ref('')

/**
 * 确保 TRTC 已初始化，返回是否可用。
 *
 * 幂等：`trtcManager.init()` 内部对「同一 userId 已初始化」直接返回，
 * 对「初始化在途」复用同一个 Promise，因此重复调用、并发调用都安全——
 * 页面挂载时调一次，用户点通话时再调一次做补救，都不会重复登录。
 */
export async function ensureTrtc(): Promise<boolean> {
  const store = userStore()
  const userId = store.userId
  if (!userId) {
    trtcError.value = '未登录'
    return false
  }

  try {
    await trtcManager.init(userId)
    trtcReady.value = true
    trtcError.value = ''
    // 通话界面上展示的昵称头像；取不到就用 TRTC 默认的 userId 显示
    const info = store.userInfo
    if (info?.nickName) void trtcManager.setSelfInfo(info.nickName, info.avatar)
    return true
  } catch (err) {
    trtcReady.value = false
    trtcError.value = err instanceof Error ? err.message : String(err)
    // 最常见的原因是后端没配 TRTC_SECRET_KEY，签发 userSig 直接失败
    console.error('[TRTC] 初始化失败，群通话不可用：', err)
    return false
  }
}
