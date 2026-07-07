import request from '@/utils/LinkHttpRequest'
import type { AxiosResponse } from 'axios'
import type { LinkUserRegisterDTO } from '@/model/dto/LinkUserRegisterDTO'
import type { LinkUserAuthDTO } from '@/model/dto/LinkUserAuthDTO'
import type { UserInfo } from '@/model/entity/UserInfo'
import type { R } from '@/model/common/R'
import type { LinkUserAuthVO } from '@/model/entity/LinkUserAuthVO'

/**
 * 注册。POST /api/user/register，请求体 LinkUserRegisterDTO。
 * 返回响应，业务结果在 res.data.code / res.data.msg。
 */
export function register(dto: LinkUserRegisterDTO): Promise<AxiosResponse<R>> {
  return request.post('/user/register', dto)
}

/**
 * 登录。POST /api/user/auth，请求体 LinkUserAuthDTO。
 * 返回响应：成功时 res.data = { code:200, msg, data:LinkUserAuth, token }。
 */
export function auth(dto: LinkUserAuthDTO): Promise<AxiosResponse<R<LinkUserAuthVO>>> {
  return request.post('/user/auth', dto)
}

/**
 * 搜索用户。POST /api/user/search-user，userNo 走 query 参数（后端是 @RequestParam）。
 * 返回响应：成功时 res.data = { code:200, msg, data:UserInfo }。
 */
export function searchUser(userNo: string): Promise<AxiosResponse<R<UserInfo>>> {
  return request.post('/user/search-user', null, { params: { userNo } })
}
