import { NextResponse } from 'next/server';
import { getDatabaseAdapter } from '@/db';
import { hashPassword, createToken } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const { username, password, email } = await req.json();

    if (!username || username.trim().length < 3) {
      return NextResponse.json({ error: '用户名至少需要3个字符' }, { status: 400 });
    }
    if (!password || password.length < 6) {
      return NextResponse.json({ error: '密码至少需要6个字符' }, { status: 400 });
    }

    const cleanUsername = username.trim();
    const db = await getDatabaseAdapter();
    const existing = await db.users.findByUsername(cleanUsername);
    if (existing) {
      return NextResponse.json({ error: '用户名已被注册' }, { status: 409 });
    }

    const hashedPassword = hashPassword(password);
    const user = await db.users.create({
      username: cleanUsername,
      password: hashedPassword,
      email: email ? email.trim() : `${cleanUsername}@brightly.pk`,
      score: 1000,
      wins: 0,
      losses: 0,
    });

    const token = createToken(user.id, user.username);
    const response = NextResponse.json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        score: user.score,
        wins: user.wins,
        losses: user.losses,
      },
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
    console.error('[API Register Error]', error);
    return NextResponse.json({ error: error.message || '注册失败' }, { status: 500 });
  }
}
