import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'KOC-Sync — Web Control Tower (Draft)',
  description: 'KOL/KOC Campaign Management Platform with AI-Assisted Video Review, Versioning, and Ad Usage Rights Management',
};

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard' },
  { href: '/campaigns', label: 'Campaigns' },
  { href: '/reviews', label: 'Video Review' },
  { href: '/rights', label: 'Ad Usage Rights' },
  { href: '/payouts', label: 'Affiliate & Payouts' },
  { href: '/kocs', label: 'KOC Directory' },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body style={{ margin: 0, fontFamily: 'Inter, sans-serif', background: '#F8FAFC', color: '#0F172A' }}>
        <div style={{ display: 'flex', minHeight: '100vh' }}>
          <aside style={{ width: 240, background: '#FFFFFF', borderRight: '1px solid #E2E8F0', padding: 20 }}>
            <div style={{ fontWeight: 700, fontSize: 18, color: '#4F46E5', marginBottom: 24 }}>
              KOC-Sync <span style={{ fontSize: 12, color: '#64748B' }}>Draft</span>
            </div>
            <nav style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  style={{ padding: '8px 12px', borderRadius: 8, textDecoration: 'none', color: '#0F172A' }}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </aside>
          <main style={{ flex: 1, padding: 24 }}>{children}</main>
        </div>
      </body>
    </html>
  );
}
