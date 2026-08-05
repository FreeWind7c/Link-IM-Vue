/**
 * 钱包充值（密钥兑换）请求参数，对应后端 LinkWalletTopUpDto。
 *
 * 后端字段名首字母大写（`private String SecretKey`），而 Lombok 生成的
 * getter 是 `getSecretKey()`，Jackson 按 getter 推导出的属性名是 `secretKey`。
 * 两种写法哪个生效取决于后端的序列化配置，因此这里两个键都带上：
 * Spring Boot 默认关闭 FAIL_ON_UNKNOWN_PROPERTIES，多带一个不会报错。
 * 确认后端实际接收的键名后，可以把另一个删掉。
 */
export interface LinkWalletTopUpDTO {
  userId: string
  /** 兑换密钥（Jackson 按 getter 推导的属性名） */
  secretKey: string
  /** 兑换密钥（与后端字段名字面一致的写法） */
  SecretKey: string
}

/** 由单个密钥构造请求体，避免调用处重复写两个同值字段 */
export function buildTopUpDTO(userId: string, secretKey: string): LinkWalletTopUpDTO {
  return { userId, secretKey, SecretKey: secretKey }
}
