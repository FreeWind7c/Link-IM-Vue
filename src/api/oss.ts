import request from '@/utils/LinkHttpRequest'
import type { AxiosResponse } from 'axios'
import type { R } from '@/model/common/R'
import type { OssResult } from '@/model/common/OssResult'

/**
 * 上传文件到 OSS。POST /oss/upload，multipart/form-data，字段名 file。
 * 对应后端 OssResult upload(@RequestParam("file") MultipartFile file)。
 * 返回 data 为 OssResult，含可访问的文件 url。
 */
export function uploadOss(file: File): Promise<AxiosResponse<R>> {
  const form = new FormData()
  form.append('file', file)
  return request.post('/oss/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}
