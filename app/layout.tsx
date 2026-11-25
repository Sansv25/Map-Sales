import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Peta Peluang WiFi Bali — Sales Opportunity Heatmap',
  description: 'Heatmap potensi penjualan WiFi seluruh Bali berbasis H3 hexagon proxy data terbuka',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className="h-full antialiased">
      <body className="h-full flex flex-col bg-slate-50 text-slate-900 selection:bg-orange-500 selection:text-white">
        {children}
      </body>
    </html>
  );
}
