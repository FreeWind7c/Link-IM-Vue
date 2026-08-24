/**
 * 输入框暂存的待发送媒体（图片/视频/文件，可与文字一起发送）。
 * uploading 期间禁用发送，url 为空表示上传失败。
 */
export interface PendingMedia {
  /** 本地唯一 key（用于列表渲染与移除） */
  key: string
  /** 媒体类型：图片、视频或文件 */
  mediaKind: 'image' | 'video' | 'file'
  /** 本地预览地址（object URL），上传成功后仍用它预览，发送后释放 */
  preview: string
  /** 上传后拿到的 OSS url，上传中为空 */
  url: string
  /** 图片原始宽高（视频、文件不用，留 0） */
  width: number
  height: number
  /** 上传状态 */
  uploading: boolean
  /** 上传是否失败 */
  failed: boolean
  /** 文件名（文件类型时有效） */
  fileName?: string
  /** 文件后缀（文件类型时有效） */
  suffix?: string
  /** 文件大小（字节，文件类型时有效） */
  size?: number
}

/** 图片/视频/文件消息附带的信息，文本消息不传 */
export interface MediaPayload {
  url: string
  /** 图片宽高（视频不用） */
  width?: number
  height?: number
  /**
   * 同一条消息里的全部媒体地址（机器人会话专用：一次提问可带多张图，
   * 后端 BotMediaData.urls 收的是列表）。普通会话一条消息一个媒体，不填。
   */
  urls?: string[]
  /** 文件名（kind === 'file' 时有效） */
  fileName?: string
  /** 文件后缀（kind === 'file' 时有效） */
  suffix?: string
  /** 文件大小（字节，kind === 'file' 时有效） */
  size?: number
}
