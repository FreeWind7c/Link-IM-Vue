/**
 * 登录请求参数，对应后端 LinkUserAuthDTO。
 * platform 取值见 DefaultUserPlatformKeys。
 */
export interface LinkUserAuthDTO {
  account: string
  password: string
  platform: number
}
