import { LinkData } from './LinkData'

/**
 * 文件消息数据体（对应后端 FileData）
 */
export class LinkFileData extends LinkData {
  /** 文件 URL */
  url: string
  /** 文件名 */
  fileName: string
  /** 文件后缀（如 pdf, docx, zip） */
  suffix: string
  /** 文件大小（字节） */
  size: number

  constructor(url: string, fileName: string, suffix: string, size: number) {
    super()
    this.url = url
    this.fileName = fileName
    this.suffix = suffix
    this.size = size
  }
}
