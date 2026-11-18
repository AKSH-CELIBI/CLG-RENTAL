import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/components/auth/AuthProvider';

export const metadata: Metadata = {
  title: 'College Rentals',
  description: 'Campus-only reverse marketplace for short-term academic gear rentals.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{localStorage.getItem('theme')==='dark'&&document.documentElement.classList.add('dark')}catch(e){}` }} />
      </head>
      <body><AuthProvider>{children}</AuthProvider></body>
    </html>
  );
}
