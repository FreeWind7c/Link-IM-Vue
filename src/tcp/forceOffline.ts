/**
 * 顶号下线（被动下线）处理。
 *
 * 后端 LinkLoginAuthEventHandler 在「同一 userId + 同一 platform 重复登录」时，
 * 会先给**旧连接**推一帧 EventType.USER_EXIT(1021)、随后关闭旧连接。
 * 前端收到这一帧就意味着自己已被别处登录顶掉，需要做三件事：
 *
 *   1. 断开长连接，且**不能自动重连**（否则会立刻用旧 token 连回去，
 *      再次把新登录的那一端顶掉，两端来回互踢、无限重连）；
 *   2. 清空本地全部登录态与缓存（内存 store + localStorage + IndexedDB），
 *      避免下一个账号登录后串到上一个账号的会话/消息；
 *   3. 提示用户并跳回登录页。
 *
 * 为什么不按 tcp/handler/LinkXxxEventHandler 的惯例写成事件处理器：
 * 那一批处理器由 useChatController 在**聊天页** onMounted 时订阅、onUnmounted 时退订。
 * 用户停在群通话页(/group-call)或会议页(/meeting)时聊天页已卸载，就收不到踢下线帧了。
 * 顶号下线是与页面无关的全局行为，所以在 main.ts 里全局订阅一次。
 */

import { message } from 'ant-design-vue'
import router from '@/router'
import { EventType } from '@/enum/EventType'
import type { ReconnectDecision, TcpClient } from '@/tcp/client'
import { trtcManager } from '@/tcp/rtc/trtcManager'
import { clearAuthCredentials, getAuthCredentials } from '@/tcp/auth'
import { clearSessions } from '@/tcp/sessionStore'
import { clearMessages } from '@/tcp/messageStore'
import { clearRedPackets } from '@/tcp/redPacketDB'
import { clearAcks } from '@/tcp/ackStore'
import { verifySurvivalStatus } from '@/api/user'
import { detectPlatform } from '@/model/enum/platform'
import { userStore } from '@/store/user'
import { chatStore } from '@/store/chat'
import { friendStore } from '@/store/friend'
import { ACTIVE_CONV_KEY } from '@/composables/useChatController'
import { clearAllBrowserData } from '@/utils/clearBrowserData'

/** 顶号下线的默认提示文案 */
const DEFAULT_REASON = '你的账号已在其他设备登录，当前设备已下线'

/** 重连时发现 token 已失效的提示文案 */
const EXPIRED_REASON = '登录状态已失效，请重新登录'

/**
 * 正在执行下线流程的标记。
 * 后端理论上只推一帧，但重连竞态下可能连收两帧；置位后重复调用直接忽略，
 * 避免清理逻辑并发跑两遍、跳两次路由。
 */
let offlining = false

/**
 * 清空本地全部登录态与缓存（不含提示与跳转）。
 *
 * 主动登出与被顶下线共用这一份，避免两边各清一半、日后加了新缓存只改到一处。
 *
 * 清理流程：
 * 1. 断开长连接（同步）
 * 2. 清空内存态（Pinia stores，同步）
 * 3. 腾讯云 TRTC 登出（异步）
 * 4. 清除所有浏览器数据：localStorage、sessionStorage、IndexedDB、Cache Storage（异步）
 *
 * @param client 长连接客户端（由调用方传入，避免与 client.ts 形成循环依赖）
 */
export async function purgeLocalData(client: TcpClient): Promise<void> {
  console.log('[退出登录] 开始清理本地数据...')

  // --- 同步部分 ---
  // 断开长连接：close() 内部会置 manualClose=true，因此不会触发自动重连；
  // 同时清掉未发出的缓冲帧，避免下次连上（可能是别的账号）被补发出去。
  client.clearSendQueue()
  client.close()

  // 内存态（Pinia）：清空所有 store
  userStore().clear()
  chatStore().clear()
  friendStore().clear()

  // --- 异步部分 ---
  // 1. 腾讯云 IM：第二条独立长连接，不显式登出会一直挂着，
  //    下一个账号登录时会带着上一个人的 IM 登录态、接到本不该接的来电。
  // 2. 清除所有浏览器数据：localStorage、sessionStorage、IndexedDB、Cache Storage
  //    确保彻底清除所有缓存，避免多账号串数据
  const tasks = ['TRTC 登出', '清除所有浏览器数据']
  const results = await Promise.allSettled([
    trtcManager.destroy(),
    clearAllBrowserData(),
  ])

  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      console.error(`[退出登录] ${tasks[i]}失败：`, r.reason)
    } else {
      console.log(`[退出登录] ${tasks[i]}完成`)
    }
  })

  console.log('[退出登录] 本地数据清理完成')
}

/**
 * 执行被动下线：清空本地数据 → 提示 → 跳登录页。
 *
 * 也可复用于其它「登录态失效」场景（如接口返回 401），故单独导出。
 *
 * @param client 长连接客户端
 * @param reason 提示文案
 */
export async function forceOffline(
  client: TcpClient,
  reason: string = DEFAULT_REASON,
): Promise<void> {
  if (offlining) return
  offlining = true

  try {
    console.warn('[顶号下线]', reason)
    await purgeLocalData(client)

    // 提示 + 回登录页。用 replace 而非 push：不让用户按「后退」回到已失效的聊天页。
    message.warning(reason, 5)
    if (router.currentRoute.value.name !== 'login') {
      await router.replace({ name: 'login' })
    }
  } catch (err) {
    console.error('[顶号下线] 处理异常：', err)
  } finally {
    // 复位：同一次页面生命周期内用户可能重新登录，之后仍要能再次被顶下线。
    offlining = false
  }
}

/**
 * 全局订阅 USER_EXIT 事件。在 main.ts 中调用一次，与页面生命周期无关。
 * @returns 取消订阅函数（一般不需要，留给 HMR/测试用）
 */
export function installForceOfflineListener(client: TcpClient): () => void {
  // tcpClient 按 EventType[action] 的名称分发（见 client.ts handleMessage）
  return client.on(EventType[EventType.USER_EXIT], () => {
      console.log("頂號下綫")
    void forceOffline(client)
  })
}

/**
 * 重连前置校验：先问服务端「我这个 token 还活着吗」，失效就直接走下线清理。
 *
 * 为什么需要：客户端息屏 / 切后台 / 断网期间长连接会断，这段时间里服务端的登录态可能已经
 * 没了（在别处登录被顶掉、被踢、token 过期）。此时本地 token 已是废的，直接重连发 LOGIN，
 * 反而会把别处那个新登录的端顶下线。所以在**发起重连之前**先做一次 HTTP 校验，通过才连。
 *
 * 三态判定（对应 {@link ReconnectDecision}）：
 *  - 服务端明确回 data === false → 'stop'：登录态确实没了，就地清空数据回登录页；
 *  - 接口报错 / 网络还没恢复 / 后端参数校验不过 → 'retry'：结论未知，这次不连，等下次退避重试。
 *    **不能放行**——网络刚恢复时校验失败的概率最高，放行就等于拿着可能作废的 token 去顶别人；
 *  - 其余 → 'ok'。
 *
 * @param client 长连接客户端
 */
export async function verifyTokenOrOffline(client: TcpClient): Promise<ReconnectDecision> {
  const cred = getAuthCredentials()
  // 本地压根没凭据，连上去也只会被后端关掉
  if (!cred) return 'stop'

  let res
  try {
    res = await verifySurvivalStatus({
      userId: cred.userId,
      token: cred.token,
      platform: detectPlatform(),
    })
  } catch (err) {
    console.warn('[重连校验] 存活接口调用失败，本次不重连，等下次退避重试：', err)
    return 'retry'
  }

  const body = res.data
  if (body.code !== 200) {
    console.warn('[重连校验] 存活接口返回异常 code，本次不重连：', body.code, body.msg)
    return 'retry'
  }

  if (body.data === false) {
    console.warn('[重连校验] 服务端判定登录态已失效，执行下线清理')
    await forceOffline(client, EXPIRED_REASON)
    return 'stop'
  }

  return 'ok'
}
