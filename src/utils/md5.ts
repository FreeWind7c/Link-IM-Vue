/**
 * MD5（RFC 1321）纯前端实现。
 *
 * 为什么不用现成库/浏览器 API：WebCrypto 的 SubtleCrypto 只提供 SHA 系列，
 * 不含 MD5（它已不被视为安全摘要）；而项目里只有支付密码这一处需要 MD5，
 * 为此引一个依赖不划算，故内置一份约百行的实现。
 *
 * 注意：MD5 不是密码哈希，6 位纯数字的 MD5 用彩虹表可瞬间反查。
 * 这里只是与后端约定的传输编码，真正的强度必须由后端加盐再哈希来保证。
 */

/** 每轮左移位数 */
const S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14,
  20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6,
  10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]

/** 常量表 K[i] = floor(2^32 × |sin(i + 1)|) */
const K = new Uint32Array(64)
for (let i = 0; i < 64; i++) {
  K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296)
}

/** 循环左移（补上 JS 位运算得到有符号数的坑，最后统一 >>> 0） */
function rotl(x: number, c: number): number {
  return ((x << c) | (x >>> (32 - c))) >>> 0
}

/** UTF-8 编码：与后端 String.getBytes(UTF_8) 对齐，中文密码也不会算错 */
function utf8Bytes(input: string): Uint8Array {
  return new TextEncoder().encode(input)
}

/**
 * 计算字符串的 MD5，返回 32 位小写十六进制串
 * （与 Java 端 DigestUtils.md5Hex / MessageDigest("MD5") 的输出一致）。
 */
export function md5(input: string): string {
  const msg = utf8Bytes(input)
  const bitLen = msg.length * 8

  // 填充：先补 0x80，再补 0 直到长度 ≡ 56 (mod 64)，最后 8 字节放原始比特长度（小端）
  const padded = new Uint8Array(((msg.length + 8) >> 6 << 6) + 64)
  padded.set(msg)
  padded[msg.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(padded.length - 8, bitLen >>> 0, true)
  view.setUint32(padded.length - 4, Math.floor(bitLen / 4294967296), true)

  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476

  const m = new Uint32Array(16)
  for (let chunk = 0; chunk < padded.length; chunk += 64) {
    for (let i = 0; i < 16; i++) m[i] = view.getUint32(chunk + i * 4, true)

    let a = a0
    let b = b0
    let c = c0
    let d = d0

    for (let i = 0; i < 64; i++) {
      let f: number
      let g: number
      if (i < 16) {
        f = (b & c) | (~b & d)
        g = i
      } else if (i < 32) {
        f = (d & b) | (~d & c)
        g = (5 * i + 1) % 16
      } else if (i < 48) {
        f = b ^ c ^ d
        g = (3 * i + 5) % 16
      } else {
        f = c ^ (b | ~d)
        g = (7 * i) % 16
      }
      const tmp = d
      d = c
      c = b
      // 下标都由循环上界保证在范围内，用 ! 跳过 noUncheckedIndexedAccess 的检查
      b = (b + rotl((a + f + K[i]! + m[g]!) >>> 0, S[i]!)) >>> 0
      a = tmp
    }

    a0 = (a0 + a) >>> 0
    b0 = (b0 + b) >>> 0
    c0 = (c0 + c) >>> 0
    d0 = (d0 + d) >>> 0
  }

  // 输出为小端字节序的十六进制串
  const out = new Uint8Array(16)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, a0, true)
  outView.setUint32(4, b0, true)
  outView.setUint32(8, c0, true)
  outView.setUint32(12, d0, true)
  return Array.from(out, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
