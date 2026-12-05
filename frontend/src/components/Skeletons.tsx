/**
 * 8.0 — loading shapes that match the real cards and rows, so nothing jumps
 * when data lands: square 8px-radius art + a title line + a shorter subtitle
 * line for cards; 56px art + two lines for rows.
 */
function CardBones() {
  // The MediaCard's own boxes: square art, a 19 px title 12 px below it, an 18 px line 3 px under that.
  return (
    <>
      <div className="skeleton skeleton-art aspect-square rounded-lg" />
      <div className="skeleton h-[15px] w-4/5 rounded" style={{ marginTop: 14 }} />
      <div className="skeleton h-[13px] w-1/2 rounded" style={{ marginTop: 8 }} />
    </>
  );
}

export function ShelfSkeleton() {
  // The same boxes as the shelf it stands in for (1.12): the shelf's own
  // header (34 px with its 14 px gap), the rail's padding and the card's
  // text lines, so nothing below moves when the songs arrive (it was a
  // 0.02–0.03 layout shift on Home).
  return (
    <div className="vx-shelf" aria-hidden>
      <div className="vx-section-header"><div className="skeleton h-[26px] w-44 rounded" style={{ marginTop: 8 }} /></div>
      <div className="vx-media-rail overflow-hidden">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="w-40 md:w-44 shrink-0">
            <CardBones />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-1">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 min-h-[68px] px-2.5 py-1.5">
          <div className="skeleton skeleton-art w-14 h-14 rounded-md shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="skeleton h-3.5 w-1/2 rounded" />
            <div className="skeleton h-3 w-1/3 mt-2 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function HeaderSkeleton() {
  return (
    // The real header's own boxes (EntityHeader: .vx-ehead-main, .vx-ehead-art,
    // the title and meta lines, then the action row), sized by the same page
    // container rules, so nothing below moves when the data lands.
    <section className="vx-ehead" role="status" aria-label="Loading">
      <div className="vx-ehead-main">
        <div className="vx-ehead-art skeleton skeleton-art" />
        <div className="vx-ehead-body">
          <div className="skeleton h-3.5 w-16 mb-3 rounded" />
          <div className="skeleton h-12 w-2/3 mb-4 rounded-md" />
          <div className="skeleton h-3.5 w-1/3 rounded" />
        </div>
      </div>
      <div className="vx-ehead-actions" aria-hidden>
        <div className="skeleton w-14 h-14 rounded-full" />
        <div className="skeleton w-8 h-8 rounded-full" />
        <div className="skeleton w-8 h-8 rounded-full" />
      </div>
    </section>
  );
}

export function PageSkeleton() {
  return (
    <div className="pt-4" role="status" aria-label="Loading your listening space">
      <div className="skeleton h-8 w-56 mb-8 rounded-md" />
      <ShelfSkeleton />
      <ShelfSkeleton />
    </div>
  );
}

export function CardGridSkeleton({ cards = 12 }: { cards?: number }) {
  return (
    // auto-fill, not breakpoint counts: columns follow the space actually left
    // after the sidebar and the now-playing rail, not the viewport width.
    <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-x-3 gap-y-6 md:gap-x-4">
      {Array.from({ length: cards }).map((_, i) => (
        <div key={i}>
          <CardBones />
        </div>
      ))}
    </div>
  );
}
