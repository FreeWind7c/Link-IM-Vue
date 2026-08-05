import request from '@/utils/LinkHttpRequest'
import type { AxiosResponse } from 'axios'
import type { R } from '@/model/common/R'

/**
 * TRTC 登录凭证（后端签发）。
 * 对应后端接口 GET /api/rtc/user-sig。
 */
export interface RtcUserSigVO {
  /** 腾讯云应用 ID */
  sdkAppId: number
  /** 当前登录用户在 TRTC 侧的身份（应与我方 userId 一致） */
  userId: string
  /** 登录签名 */
  userSig: string
  /** 过期时间戳（毫秒），前端可据此提前刷新 */
  expireAt: number
}

/**
 * 获取 TRTC 登录凭证。
 *
 * ── 为什么必须走后端 ──
 * userSig 由 SDKAppID + userID + 有效期 经 SecretKey 做 HMAC-SHA256 签出。
 * SecretKey 一旦下发到前端，任何人都能签出**任意 userID** 的凭证，
 * 也就能以你系统里任何一个用户的身份登录腾讯云 IM、发起通话、接收他人来电。
 * 因此 SecretKey 必须只存在于后端，前端只拿签好的 userSig。
 *
 * ── 身份从哪来 ──
 * 请求不传 userId：网关（AuthGlobalFilter）校验 JWT 后把用户 ID 写进
 * `X-User-Id` 头透传给 restapi，并且在写入前会主动剥离客户端自带的同名头，
 * 所以后端拿到的身份是可信的。前端只要带上 Authorization 即可
 * （由 LinkHttpRequest 拦截器统一附加）。
 *
 * 这也是后端介入 RTC 流程的唯一卡点——TRTC 的呼叫信令走腾讯云 IM，
 * 后端全程看不见，能施加控制的时机只有「发不发凭证给你」。
 * 权限校验（禁言、封禁、会员等级限制通话）应加在后端的 checkPermission 里。
 */
export function getRtcUserSig(): Promise<AxiosResponse<R<RtcUserSigVO>>> {
  return request.get('/trtc/user-sig')
}
