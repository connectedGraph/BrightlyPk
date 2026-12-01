import { NextResponse } from 'next/server';
import { getGlobalWSServer } from '@/lib/ws-server';

export async function GET() {
  try {
    const wsServer = getGlobalWSServer();
    const rooms = wsServer ? wsServer.getPublicRoomList() : [];
    return NextResponse.json({ success: true, rooms });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
