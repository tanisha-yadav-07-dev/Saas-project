import type { ReactNode } from 'react';

export const metadata = { title: 'Bookings' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, padding: 0 }}>{children}</body>
    </html>
  );
}
