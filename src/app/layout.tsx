import type { ReactNode } from 'react';
import './globals.css';
export const metadata = { title: 'Slotwise | Scheduling made simple', description: 'Find professionals, request appointments and confirm times together.' };
export default function RootLayout({children}:{children:ReactNode}){return <html lang="en"><body>{children}</body></html>}
