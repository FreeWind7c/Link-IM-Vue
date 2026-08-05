/**
 * 存活校验请求体，对应后端 LinkUserReportTokenDto。
 * 后端拿 userId + platform 去 Redis 取当前有效 token，与传入的 token 比对。
 */
export interface LinkUserReportTokenDTO {
  userId: string
  token: string
  /** 平台：1 桌面 / 2 手机 / 3 平板，见 DefaultUserPlatformKeys */
  platform: number
}
