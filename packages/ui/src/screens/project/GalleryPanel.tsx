import type { AssetDependenciesView, AssetView, ProjectDetailView, WorkspaceMode } from '@acp/contracts';
import { useRef, useState } from 'react';
import { Button, EmptyState, MockBadge, Modal, Notice, formatDate } from '../../components/primitives';
import { describeError } from '../../errors';
import type { ProjectCommands } from '../../hooks/useProjectCommands';
import { useSession } from '../../session';

/** Re-fetching the project issues fresh presigned URLs; keep each asset's URL until it is close to expiry. */
const URL_REFRESH_MARGIN_MS = 60_000;

function useStablePreviewUrls(assets: AssetView[]): (asset: AssetView) => string | undefined {
  const cache = useRef(new Map<string, { url: string; expiresAt: number }>());
  const now = Date.now();
  for (const a of assets) {
    const cached = cache.current.get(a.id);
    if (a.previewUrl && a.previewUrlExpiresAt && (!cached || cached.expiresAt - now < URL_REFRESH_MARGIN_MS)) {
      cache.current.set(a.id, { url: a.previewUrl, expiresAt: Date.parse(a.previewUrlExpiresAt) });
    }
  }
  return (a) => cache.current.get(a.id)?.url ?? a.previewUrl ?? undefined;
}

export function GalleryPanel({ project, mode, canDelete, commands }: { project: ProjectDetailView; mode: WorkspaceMode; canDelete: boolean; commands: ProjectCommands }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const previewUrl = useStablePreviewUrls(project.assets);
  const selected = project.assets.find((a) => a.id === selectedId) ?? null;

  return (
    <section className="panel" aria-labelledby="gallery-heading">
      <div className="panel-header">
        <h2 id="gallery-heading">Assets</h2>
        <span className="panel-meta">{project.assets.length} images</span>
      </div>
      {project.assets.length === 0 ? (
        <EmptyState title="No images yet">Generated images appear here.</EmptyState>
      ) : (
        <div className="gallery" role="list">
          {project.assets.map((a, i) => (
            <button
              key={a.id}
              type="button"
              role="listitem"
              className={`gallery-item${a.id === selectedId ? ' selected' : ''}`}
              aria-pressed={a.id === selectedId}
              aria-label={`Image ${i + 1}${a.provenance.isMock ? ' (mock output)' : ''}`}
              onClick={() => setSelectedId(a.id === selectedId ? null : a.id)}
            >
              <img src={previewUrl(a)} alt="" loading="lazy" />
              {a.provenance.isMock ? <MockBadge /> : null}
            </button>
          ))}
        </div>
      )}
      {selected ? (
        <AssetInspector
          key={selected.id}
          asset={selected}
          previewUrl={previewUrl(selected) ?? ''}
          project={project}
          mode={mode}
          canDelete={canDelete}
          commands={commands}
          onDeleted={() => setSelectedId(null)}
        />
      ) : null}
    </section>
  );
}

function AssetInspector({
  asset,
  previewUrl,
  project,
  mode,
  canDelete,
  commands,
  onDeleted,
}: {
  asset: AssetView;
  previewUrl: string;
  project: ProjectDetailView;
  mode: WorkspaceMode;
  canDelete: boolean;
  commands: ProjectCommands;
  onDeleted: () => void;
}) {
  const { api, platform } = useSession();
  const [download, setDownload] = useState<{ busy: boolean; message: string | null; error: string | null }>({ busy: false, message: null, error: null });
  const [dependencies, setDependencies] = useState<AssetDependenciesView | null>(null);
  const [checking, setChecking] = useState(false);
  const p = asset.provenance;
  const direction = p.creativeDirectionId ? project.directions.find((d) => d.id === p.creativeDirectionId) : undefined;

  const save = async () => {
    setDownload({ busy: true, message: null, error: null });
    try {
      const signed = await api.downloadUrl(project.id, asset.id);
      const result = await platform.saveFile(signed.url, signed.fileName);
      setDownload({ busy: false, message: result.saved ? `Saved${result.path ? ` to ${result.path}` : ''}` : null, error: null });
    } catch (err) {
      setDownload({ busy: false, message: null, error: describeError(err) });
    }
  };

  const remove = async (acknowledgeDependencies: boolean) => {
    setDependencies(null);
    if (await commands.run('DeleteAsset', { assetId: asset.id, acknowledgeDependencies })) onDeleted();
  };

  const startDelete = async () => {
    setChecking(true);
    try {
      const deps = await api.assetDependencies(project.id, asset.id);
      if (deps.dependents.length > 0) setDependencies(deps);
      else await remove(false);
    } catch (err) {
      setDownload({ busy: false, message: null, error: describeError(err) });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="inspector" aria-label="Asset details">
      <img src={previewUrl} alt={p.prompt ? `Generated image: ${p.prompt}` : 'Generated image'} />
      {p.isMock ? (
        <Notice tone="warning">This is a mock placeholder produced for development. It was not generated by an AI model.</Notice>
      ) : null}
      <dl>
        {p.prompt ? (
          <>
            <dt>Prompt</dt>
            <dd>{p.prompt}</dd>
          </>
        ) : null}
        {direction ? (
          <>
            <dt>Direction</dt>
            <dd>{direction.title}</dd>
          </>
        ) : null}
        <dt>Model</dt>
        <dd>
          {p.modelKey ?? 'Unknown'}
          {p.isMock ? ' (mock)' : ''}
        </dd>
        <dt>Size</dt>
        <dd>
          {asset.width && asset.height ? `${asset.width} × ${asset.height} · ` : ''}
          {Math.round(asset.sizeBytes / 1024)} KB
        </dd>
        {p.creditsCharged !== null ? (
          <>
            <dt>Credits</dt>
            <dd>{p.creditsCharged}</dd>
          </>
        ) : null}
        <dt>Created</dt>
        <dd>{formatDate(asset.createdAt)}</dd>
        {mode === 'ADVANCED' ? (
          <>
            {p.negativePrompt ? (
              <>
                <dt>Negative prompt</dt>
                <dd>{p.negativePrompt}</dd>
              </>
            ) : null}
            {p.revisedPrompt ? (
              <>
                <dt>Revised prompt</dt>
                <dd>{p.revisedPrompt}</dd>
              </>
            ) : null}
            <dt>Seed</dt>
            <dd>{p.seed ?? '—'}</dd>
            <dt>SHA-256</dt>
            <dd>
              <code>{asset.sha256}</code>
            </dd>
          </>
        ) : null}
      </dl>
      {download.error ? <Notice tone="error">{download.error}</Notice> : null}
      {download.message ? <Notice tone="success">{download.message}</Notice> : null}
      <div className="inspector-actions">
        <Button variant="primary" busy={download.busy} onClick={() => void save()}>
          Download
        </Button>
        {canDelete ? (
          <Button variant="danger" busy={checking || commands.busy === 'DeleteAsset'} onClick={() => void startDelete()}>
            Delete
          </Button>
        ) : null}
      </div>
      {dependencies ? (
        <Modal
          title="This image is in use"
          onClose={() => setDependencies(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setDependencies(null)}>
                Keep image
              </Button>
              <Button variant="danger" onClick={() => void remove(true)}>
                Delete anyway
              </Button>
            </>
          }
        >
          <p>Other work in this project uses this image:</p>
          <ul className="reasons">
            {dependencies.dependents.map((d) => (
              <li key={d.id}>{d.description}</li>
            ))}
          </ul>
          <p>Those records keep their history, but the image itself will no longer be available.</p>
        </Modal>
      ) : null}
    </div>
  );
}
