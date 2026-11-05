import type {Metadata} from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  weight: ['400', '500', '600', '700'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  weight: ['400', '500', '600'],
});

export const metadata: Metadata = {
  title: 'FairRoom — Two-Phase Hostel Roommate & Room Allocation',
  description:
    "Explainable two-phase hostel roommate pairing and room allocation system using Irving's Stable Roommates, CP-SAT, Serial Dictatorship, and Top Trading Cycles.",
  openGraph: {
    title: 'FairRoom — Two-Phase Hostel Roommate & Room Allocation',
    description:
      "Explainable two-phase hostel roommate pairing and room allocation system using Irving's Stable Roommates, CP-SAT, Serial Dictatorship, and Top Trading Cycles.",
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FairRoom — Two-Phase Hostel Roommate & Room Allocation',
    description:
      "Explainable two-phase hostel roommate pairing and room allocation system using Irving's Stable Roommates, CP-SAT, Serial Dictatorship, and Top Trading Cycles.",
  },
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="en" className={`${jakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans antialiased bg-slate-50 text-slate-900" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
