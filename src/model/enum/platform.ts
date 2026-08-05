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

    // 是否运行在 App 中（需 App 在 User-Agent 中添加 "LinkIMApp" 标识）
    const isApp = /LinkIMApp/i.test(ua)

    // 浏览器统一返回 1
    if (!isApp) {
        return DefaultUserPlatformKeys.WINDOWS
    }

    // App 中判断是否为平板
    const isPad =
        /iPad/i.test(ua) ||
        (/Android/i.test(ua) && !/Mobile/i.test(ua))

    if (isPad) {
        return DefaultUserPlatformKeys.PAD
    }

    // App 中其余均认为是手机
    return DefaultUserPlatformKeys.MOBILE
}
