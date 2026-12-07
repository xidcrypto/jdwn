import PublicNav from './PublicNav';
import SiteFooter from './SiteFooter';
import { getSettings } from '@/lib/settings';

export default async function StaticShell({
  title,
  subtitle,
  updated,
  children,
}: {
  title: string;
  subtitle?: string;
  updated?: string;
  children: React.ReactNode;
}) {
  const { siteName } = await getSettings();
  return (
    <div className="doc theme-light">
      <PublicNav siteName={siteName} />

      <main className="doc-main">
        <div className="doc-head">
          <h1 className="doc-title">{title}</h1>
          {subtitle ? <p className="doc-sub">{subtitle}</p> : null}
          {updated ? <p className="doc-updated">Terakhir diperbarui: {updated}</p> : null}
        </div>
        <article className="prose">{children}</article>
      </main>

      <SiteFooter siteName={siteName} />
    </div>
  );
}
