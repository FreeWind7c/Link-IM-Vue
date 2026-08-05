/**
 * 初始化钱包请求参数，对应后端 LinkInitWalletDTO。
 * password 传 MD5 后的十六进制串，不传明文。
 */
export interface LinkInitWalletDTO {
  userId: string
  password: string
}
