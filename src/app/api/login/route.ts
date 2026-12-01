import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';
import { verifyPassword, hashPassword, createToken } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const { username, password } = await req.json();

    if (!username || !password) {
      return NextResponse.json({ error: '请输入用户名和密码' }, { status: 400 });
    }

    const cleanUsername = username.trim();
    const db = await getDatabaseAdapter();
    const user = await db.users.findByUsername(cleanUsername);

    if (!user) {
      return NextResponse.json({ error: '账号或密码错误' }, { status: 401 });
    }

    const isValid = verifyPassword(password, user.password);
    if (!isValid) {
      return NextResponse.json({ error: '账号或密码错误' }, { status: 401 });
    }

    // 自动平滑升级为现代加盐哈希
    if (!user.password.startsWith('s1$')) {
      try {
        await db.users.update(user.id, { password: hashPassword(password) });
      } catch {
        // ignore
      }
    }

    const token = createToken(user.id, user.username);
    const response = NextResponse.json({
      id: user.id,
      username: user.username,
      email: user.email,
      score: user.score,
      wins: user.wins,
      losses: user.losses,
      token,
    });

    response.cookies.set('brightly_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 3600,
    });

    return response;
  } catch (error: any) {
    console.error('[API Legacy Login Error]', error);
    return NextResponse.json({ error: error.message || '登录失败' }, { status: 500 });
  }
}
