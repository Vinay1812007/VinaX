/**
 * VinaX AI artifacts — the gallery (/vinaxai/artifacts; README.md (VinaX AI)
 * "Artifacts"): everything VinaX AI made in your chats, newest first, with a
 * title search and a kind filter, a page at a time. A card opens the
 * artifact in the panel (every version from its chat); Open chat goes to
 * the reply that wrote it. Its own chunk.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { SearchIcon } from '@/components/Icons';
import { useLayoutClass } from '@/hooks/useLayoutClass';
import { useT } from '@/i18n';
import { chatLink, galleryDate, KIND_FILTERS, panelVersions, useGallery, useGalleryArtifact, type GalleryKind } from '../../engine/gallery';
import type { GalleryItem } from '../../engine/types';
import { Skeleton, StateView } from '../StateView';
import { KIND_ICON, useKindLabel } from './ArtifactCard';
import { DockedPanel, PanelLoading, ArtifactDock } from './ArtifactHost';
import type { PanelTab } from './panelStore';
import '@/styles/pages/vinaxai-artifacts.css';

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

function Viewer({ item, wide, onClose }: { item: GalleryItem; wide: boolean; onClose(): void }): ReactNode {
  const t = useT();
  const one = useGalleryArtifact(item);
  const versions = panelVersions(one.data?.artifact);
  const [index, setIndex] = useState<number | null>(null);
  const [tab, setTab] = useState<PanelTab>('preview');
  const at = index ?? Math.max(0, versions.length - 1);
  if (!versions.length) {
    return (
      <ArtifactDock wide={wide} label={t('Artifact: {title}', { title: item.title })} onClose={onClose}>
        {one.isError
          ? <StateView level={2} kind="error" title={t('This artifact didn’t load')} action={<span className="ax-art-row"><button type="button" className="ax-chip is-primary" onClick={() => void one.refetch()}>{t('Try again')}</button><button type="button" className="ax-chip" onClick={onClose}>{t('Close')}</button></span>} />
          : <PanelLoading />}
      </ArtifactDock>
    );
  }
  const v = versions[Math.min(at, versions.length - 1)];
  return (
    <DockedPanel
      wide={wide} versions={versions} index={Math.min(at, versions.length - 1)} onPick={(i) => setIndex(i)} tab={tab} onTab={setTab} onClose={onClose}
      conversationId={item.conversationId}
      extra={<Link className="ax-chip" to={chatLink(item.conversationId, v.messageId, item.artifactId)}>{t('Open chat')}</Link>}
    />
  );
}

export default function Gallery(): ReactNode {
  const t = useT();
  const kindLabel = useKindLabel();
  const layout = useLayoutClass();
  const wide = layout === 'expanded' || layout === 'large';
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<GalleryKind | null>(null);
  const [picked, setPicked] = useState<GalleryItem | null>(null);
  const q = useDebounced(query.trim(), 250);
  const list = useGallery(kind, q);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = !!q || !!kind;

  let content: ReactNode;
  if (list.isPending) content = <Skeleton shape="list" />;
  else if (list.isError && !items.length) content = <StateView level={2} kind="error" title={t('Your artifacts didn’t load')} action={<button type="button" className="ax-chip is-primary" onClick={() => void list.refetch()}>{t('Try again')}</button>} />;
  else if (!items.length) {
    content = filtered
      ? <StateView level={2} kind="empty" title={t('Nothing matches')} body={t('Try another word or kind.')} />
      : <StateView level={2} kind="empty" title={t('No artifacts yet')} body={t('Pages, documents, tables, slides and code VinaX AI makes in your chats show up here.')} />;
  } else {
    content = (
      <>
        <ul className="ax-art-grid">
          {items.map((it) => {
            const Icon = KIND_ICON[it.kind];
            const open = picked?.conversationId === it.conversationId && picked.artifactId === it.artifactId;
            return (
              <li key={`${it.conversationId}:${it.artifactId}`}>
                <button type="button" className={`ax-art-tile${open ? ' is-open' : ''}`} aria-pressed={open} onClick={() => setPicked(open ? null : it)}>
                  <span className="ax-art-tile-title">{it.title}</span>
                  <span className="ax-art-tile-top">
                    <span className="ax-art-card-icon"><Icon className="ax-ico" /></span>
                    <span className="ax-art-tile-kind">{kindLabel(it)}</span>
                  </span>
                  <span className="ax-art-tile-meta">
                    {[it.conversationTitle, galleryDate(it.createdAt) && t(galleryDate(it.createdAt)), it.versions > 1 ? t('{n} versions', { n: it.versions }) : null].filter(Boolean).join(' · ')}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {list.hasNextPage && (
          <div className="ax-art-more">
            <button type="button" className="ax-chip" onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage} aria-busy={list.isFetchingNextPage}>
              {list.isFetchingNextPage ? t('Loading') : t('Show more')}
            </button>
          </div>
        )}
        {list.isError && <p className="ax-art-note" role="alert">{t('More didn’t load. Try again.')}</p>}
      </>
    );
  }

  return (
    <div className={`ax-art-split${picked && wide ? ' has-panel' : ''}`}>
      <div className="ax-art-main">
        <div className="ax-page">
          <div className="ax-page-inner is-wide">
            <h1 className="ax-page-title">{t('Artifacts')}</h1>
            <label className="ax-search">
              <SearchIcon className="ax-ico-sm" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search artifacts')} aria-label={t('Search artifacts')} />
            </label>
            <div className="ax-art-filters" role="group" aria-label={t('Kind')}>
              {KIND_FILTERS.map((f) => (
                <button key={f.label} type="button" className="ax-art-filter" aria-pressed={kind === f.kind} onClick={() => setKind(f.kind)}>{t(f.label)}</button>
              ))}
            </div>
            {content}
          </div>
        </div>
      </div>
      {picked && <Viewer key={`${picked.conversationId}:${picked.artifactId}`} item={picked} wide={wide} onClose={() => setPicked(null)} />}
    </div>
  );
}
