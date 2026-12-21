export type EditorPageId = 'media' | 'edit' | 'color' | 'deliver';
export type LaterPageId = 'cut' | 'composite' | 'audio';

const ITEMS: { id: EditorPageId | LaterPageId; label: string; ready: boolean }[] = [
  { id: 'media', label: 'Media', ready: true },
  { id: 'cut', label: 'Cut', ready: false },
  { id: 'edit', label: 'Edit', ready: true },
  { id: 'composite', label: 'Composite', ready: false },
  { id: 'color', label: 'Color', ready: true },
  { id: 'audio', label: 'Audio', ready: false },
  { id: 'deliver', label: 'Deliver', ready: true },
];

export function PageBar({ page, onPage }: { page: EditorPageId; onPage: (page: EditorPageId) => void }) {
  return (
    <nav className="page-bar" aria-label="Editor pages">
      {ITEMS.map((item) =>
        item.ready ? (
          <button
            key={item.id}
            type="button"
            className={`page-bar-tab${page === item.id ? ' active' : ''}`}
            aria-current={page === item.id ? 'page' : undefined}
            onClick={() => onPage(item.id as EditorPageId)}
          >
            <PageIcon id={item.id} />
            {item.label}
          </button>
        ) : (
          <button key={item.id} type="button" className="page-bar-tab later" disabled title="Coming in a later slice">
            <PageIcon id={item.id} />
            {item.label}
          </button>
        ),
      )}
    </nav>
  );
}

function PageIcon({ id }: { id: string }) {
  return (
    <svg className="page-bar-icon" viewBox="0 0 16 16" aria-hidden="true">
      {id === 'media' ? <path d="M2 3h12v10H2zM4 6h3v4H4zm5 0h3v4H9z" /> : null}
      {id === 'cut' ? <path d="M2 4h12v2H2zm0 6h12v2H2z" /> : null}
      {id === 'edit' ? <path d="M2 3h5v10H2zm7 0h5v10H9z" /> : null}
      {id === 'composite' ? <path d="M3 3h6v6H3zm4 4h6v6H7z" /> : null}
      {id === 'color' ? <path d="M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm0 2a4 4 0 0 1 0 8z" /> : null}
      {id === 'audio' ? <path d="M3 6h2v4H3zm4-3h2v10H7zm4 2h2v6h-2z" /> : null}
      {id === 'deliver' ? <path d="M3 3h10v3H3zm0 5h10v5H3z" /> : null}
    </svg>
  );
}
