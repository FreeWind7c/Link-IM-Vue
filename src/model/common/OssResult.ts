/**
 * OSS 上传结果，对应后端 OssResult。
 * /oss/upload 上传成功后返回，url 为可访问的文件地址。
 */
export interface OssResult {
  /** 文件访问地址 */
  url: string
  [key: string]: unknown
}
