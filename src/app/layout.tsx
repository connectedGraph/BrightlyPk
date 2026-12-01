import type { Metadata } from 'next';
import './globals.css';
import { Navbar } from '@/components/Navbar';
import { ToastProvider } from '@/components/Toast';

export const metadata: Metadata = {
  title: 'BrightlyPK · 高中数学实时答题竞技与智能题库平台',
  description: '全栈 TypeScript Next.js 答题 PK 平台，集成内置 LLM 试题视觉 OCR 录入、提示词快捷键出题及 SQLite 抽象数据库层。',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased min-h-screen bg-slate-50 flex flex-col">
        <ToastProvider>
          <Navbar />
          <main className="flex-1 pb-16">{children}</main>
        </ToastProvider>
      </body>
    </html>
  );
}
