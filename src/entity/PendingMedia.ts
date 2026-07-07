/**
 * 输入框暂存的待发送媒体（图片/视频，可与文字一起发送）。
 * uploading 期间禁用发送，url 为空表示上传失败。
 */
export interface PendingMedia {
  /** 本地唯一 key（用于列表渲染与移除） */
  key: string
  /** 媒体类型：图片或视频 */
  mediaKind: 'image' | 'video'
  /** 本地预览地址（object URL），上传成功后仍用它预览，发送后释放 */
  preview: string
  /** 上传后拿到的 OSS url，上传中为空 */
  url: string
  /** 图片原始宽高（视频不用，留 0） */
  width: number
  height: number
  /** 上传状态 */
  uploading: boolean
  /** 上传是否失败 */
  failed: boolean
}

/** 图片/视频消息附带的信息，文本消息不传 */
export interface MediaPayload {
  url: string
  /** 图片宽高（视频不用） */
  width?: number
  height?: number
}
