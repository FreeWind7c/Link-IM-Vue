/**
 * 本地调试用的 userSig 生成器（腾讯云官方 debug 脚本，无类型声明）。
 *
 * 仅供开发环境联调：它需要 SecretKey 出现在前端，
 * 生产环境必须改用后端签发（见 @/api/rtc.ts 的 getRtcUserSig）。
 */
declare module '@/debug/GenerateTestUserSig-es' {
  export function genTestUserSig(params: {
    userID: string
    SDKAppID: number
    SecretKey: string
  }): { userSig: string; sdkAppID?: number }
}
