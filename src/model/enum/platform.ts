/**
 * 用户平台标识，对应后端 DefaultUserPlatformKeys。
 */
export const DefaultUserPlatformKeys = {
  WINDOWS: 1,
  MOBILE: 2,
  PAD: 3,
} as const

/**
 * 检测当前运行平台，返回对应的平台值。
 * 依据 userAgent 粗略判断：平板 → PAD，手机 → MOBILE，其它（桌面）→ WINDOWS。
 */
export function detectPlatform(): number {
  const ua = navigator.userAgent
  // 平板：iPad，或 Android 但不含 Mobile 关键字
  const isPad = /iPad/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))
  if (isPad) return DefaultUserPlatformKeys.PAD

  // 手机：常见移动设备关键字
  const isMobile = /Android.*Mobile|iPhone|iPod|Windows Phone|BlackBerry|webOS/i.test(ua)
  if (isMobile) return DefaultUserPlatformKeys.MOBILE

  // 其它默认按桌面（Windows）处理
  return DefaultUserPlatformKeys.WINDOWS
}
