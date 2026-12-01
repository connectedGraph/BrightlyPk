import crypto from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { getDatabaseAdapter } from '@/db';
import { User } from '@/db/schema';

const AUTH_SECRET =
  process.env.JWT_SECRET ||
  (() => {
    // 未显式配置时使用进程级随机密钥：更安全，但重启后旧登录态会失效
    if (process.env.NODE_ENV === 'production') {
      console.warn('⚠️ [Auth] 未设置 JWT_SECRET，已生成临时随机密钥（重启后登录态失效）。');
    }
    return crypto.randomBytes(32).toString('hex');
  })();

/**
 * 现代密码哈希：基于 Node.js 原生 scrypt 工业级抗 ASIC/GPU 加盐哈希
 * 格式：s1$<salt_hex>$<derived_key_hex>
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64, {
    N: 16384,
    r: 8,
    p: 1,
  });
  return `s1$${salt}$${derivedKey.toString('hex')}`;
}

/**
 * 现代密码校验（支持新版加盐 scrypt，并平滑兼容器内遗留的历史 HMAC/明文密码）
 * 全链路使用 timingSafeEqual 防止时序侧信道攻击
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !password) return false;

  // 1. 新版 scrypt 加盐哈希：以 s1$ 开头
  if (storedHash.startsWith('s1$')) {
    try {
      const parts = storedHash.split('$');
      if (parts.length !== 3) return false;
      const [, salt, originalKeyHex] = parts;
      const originalKey = Buffer.from(originalKeyHex, 'hex');

      const derivedKey = crypto.scryptSync(password, salt, originalKey.length, {
        N: 16384,
        r: 8,
        p: 1,
      });

      if (derivedKey.length !== originalKey.length) return false;
      return crypto.timingSafeEqual(derivedKey, originalKey);
    } catch {
      return false;
    }
  }

  // 2. 兼容旧版 HMAC-SHA256
  const legacyHmac = crypto.createHmac('sha256', AUTH_SECRET).update(password).digest('hex');
  if (storedHash.length === legacyHmac.length) {
    if (crypto.timingSafeEqual(Buffer.from(storedHash), Buffer.from(legacyHmac))) {
      return true;
    }
  }

  // 3. 兼容测试/历史明文密码
  if (storedHash.length === password.length) {
    return crypto.timingSafeEqual(Buffer.from(storedHash), Buffer.from(password));
  }

  return false;
}

export interface TokenPayload {
  sub: string;       // 用户 ID
  username: string;  // 用户名
  iat: number;       // 签发时间戳
  exp: number;       // 过期时间戳
}

/**
 * 签发现代规范 JWS 签名 Token（支持防篡改与负载自包含）
 */
export function createToken(userId: string, username = ''): string {
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload: TokenPayload = {
    sub: userId,
    username,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 7 * 24 * 3600, // 7 天有效期
  };

  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url');

  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

/**
 * 校验 Token 签名与有效期（时序安全比较）
 */
export function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [headerB64, payloadB64, signature] = parts;
    const expectedSig = crypto
      .createHmac('sha256', AUTH_SECRET)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');

    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const payload: TokenPayload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && now > payload.exp) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

/**
 * 获取当前登录用户（优先读取 Authorization: Bearer 头，其次读取 Cookie）
 */
export async function getCurrentUser(): Promise<User | null> {
  let token: string | undefined;

  // 1. 尝试从 Header Authorization 读取 (兼容 API / 移动端请求)
  try {
    const headerList = headers();
    const authHeader = headerList.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    }
  } catch {
    // ignore
  }

  // 2. 尝试从 Cookie 读取
  if (!token) {
    try {
      const cookieStore = cookies();
      token = cookieStore.get('brightly_token')?.value;
    } catch {
      // ignore
    }
  }

  if (!token) return null;

  return getUserFromToken(token);
}

/**
 * 从原始 Token 中解析用户实体
 */
export async function getUserFromToken(token: string): Promise<User | null> {
  const verified = verifyToken(token);
  if (!verified || !verified.sub) return null;

  const db = await getDatabaseAdapter();
  return db.users.findById(verified.sub);
}
