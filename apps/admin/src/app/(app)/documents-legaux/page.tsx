'use client';

import { adminLegalDocumentsSchema, type AdminLegalDocuments } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { useState } from 'react';
import { z } from 'zod';
import { LoadError } from '@/components/LoadError';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/use-api';

const t = messages.admin.legalDocs;

const publishedSchema = z.object({ version: z.string(), published: z.boolean() });

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });

/**
 * Documents légaux (lot 27, ADR 0033) : conditions générales, règlement du club, politique de
 * confidentialité. Chaque publication crée une version datée, affichée dans l'application et
 * enregistrée avec les consentements des membres.
 */
export default function LegalDocumentsPage() {
  const docs = useApi('/legal/documents', adminLegalDocumentsSchema);

  if (docs.error instanceof ApiError && docs.error.status === 404) {
    return (
      <div className="stack">
        <h1>{messages.admin.nav.legal}</h1>
        <p className="muted">{t.unavailable}</p>
      </div>
    );
  }

  return (
    <div className="stack">
      <LoadError error={docs.error} onRetry={() => void docs.reload()} />
      <header className="page-head">
        <div>
          <h1>{messages.admin.nav.legal}</h1>
          <p>{t.intro}</p>
        </div>
      </header>
      {docs.data?.documents.map((d) => (
        <DocumentEditor
          key={`${d.kind}-${d.current?.version ?? 'none'}`}
          doc={d}
          legacy={d.kind === 'terms' ? (docs.data?.legacyTerms ?? null) : null}
          onPublished={() => void docs.reload()}
        />
      ))}
    </div>
  );
}

function DocumentEditor({
  doc,
  legacy,
  onPublished,
}: {
  doc: AdminLegalDocuments['documents'][number];
  legacy: string | null;
  onPublished: () => void;
}) {
  const { auth } = useSession();
  const [text, setText] = useState(doc.current?.body ?? legacy ?? '');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const publish = async () => {
    if (!text.trim()) return setStatus(t.empty);
    if (!window.confirm(t.confirmPublish)) return;
    setBusy(true);
    try {
      const r = await api(auth, `/legal/documents/${doc.kind}`, publishedSchema, {
        method: 'PUT',
        body: { body: text },
      });
      setStatus(r.published ? t.done(r.version) : t.unchanged);
      if (r.published) onPublished();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : messages.admin.common.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card stack" aria-labelledby={`legal-${doc.kind}`}>
      <h2 id={`legal-${doc.kind}`} style={{ margin: 0 }}>
        {t.titles[doc.kind]}
      </h2>
      <p className="muted" style={{ margin: 0 }}>
        {doc.current
          ? t.published(doc.current.version, day(doc.current.publishedAt), doc.current.publishedBy)
          : t.pending(doc.defaultVersion)}
      </p>
      {!doc.current && legacy ? <p className="banner info">{t.legacy}</p> : null}
      <textarea
        aria-label={t.titles[doc.kind]}
        rows={12}
        maxLength={100_000}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="row">
        <button type="button" className="primary" disabled={busy} onClick={() => void publish()}>
          {t.publish}
        </button>
        {status ? <span role="status">{status}</span> : null}
      </div>
      {doc.history.length > 0 ? (
        <details>
          <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 14 }}>
            {t.history}
          </summary>
          <ul>
            {doc.history.map((h) => (
              <li key={h.version}>
                {h.version} · {day(h.publishedAt)} · {h.publishedBy}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
