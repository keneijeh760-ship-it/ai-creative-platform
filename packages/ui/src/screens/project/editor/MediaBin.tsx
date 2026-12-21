import type { AssetView, ProjectDetailView, WorkspaceMode } from '@acp/contracts';
import { useEffect, useRef, useState } from 'react';
import { Badge, Button, EmptyState, MockBadge } from '../../../components/primitives';
import { describeError } from '../../../errors';
import type { ProjectCommands } from '../../../hooks/useProjectCommands';
import type { LocalMediaAsset } from '../../../platform';
import { useSession } from '../../../session';

const URL_REFRESH_MARGIN_MS = 60_000;

export function useStablePreviewUrls(assets: AssetView[]): (asset: AssetView) => string | undefined {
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

export function MediaBin({
  project,
  selectedAssetId,
  selectedLocalId,
  localAssets,
  onSelectAsset,
  onSelectLocal,
  onLocalAssetsChange,
  canEdit,
  canUpload,
  commands,
  view = 'grid',
  onViewChange,
}: {
  project: ProjectDetailView;
  selectedAssetId: string | null;
  selectedLocalId: string | null;
  localAssets: LocalMediaAsset[];
  onSelectAsset: (assetId: string | null) => void;
  onSelectLocal: (localId: string | null) => void;
  onLocalAssetsChange: (assets: LocalMediaAsset[]) => void;
  canEdit: boolean;
  canUpload: boolean;
  commands: ProjectCommands;
  view?: 'grid' | 'list';
  onViewChange?: (view: 'grid' | 'list') => void;
}) {
  const { api, platform } = useSession();
  const previewUrl = useStablePreviewUrls(project.assets ?? []);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [importingLocal, setImportingLocal] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const supportsLocal = platform.kind === 'desktop' && !!platform.importLocalMedia && !!platform.listLocalMedia;

  useEffect(() => {
    if (!supportsLocal || !platform.listLocalMedia) return;
    let active = true;
    void platform.listLocalMedia(project.id).then((assets) => {
      if (active) onLocalAssetsChange(assets);
    });
    return () => {
      active = false;
    };
  }, [project.id, supportsLocal, platform, onLocalAssetsChange]);

  const onFile = async (file: File | null) => {
    if (!file || !canUpload) return;
    setUploading(true);
    setUploadError(null);
    try {
      const kind = file.type.startsWith('video/') ? 'VIDEO' : file.type.startsWith('audio/') ? 'AUDIO' : 'IMAGE';
      const intent = await api.createUploadIntent(project.id, {
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        kind,
      });
      const put = await fetch(intent.putUrl, {
        method: 'PUT',
        headers: { 'Content-Type': intent.mimeType },
        body: file,
      });
      if (!put.ok) throw new Error(`Upload failed (${put.status})`);
      const buf = await file.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', buf);
      const sha256 = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
      let width: number | null = null;
      let height: number | null = null;
      if (kind === 'IMAGE') {
        const dims = await imageSize(file);
        width = dims?.width ?? null;
        height = dims?.height ?? null;
      }
      await commands.run('CompleteUpload', { uploadId: intent.uploadId, sha256, width, height });
    } catch (err) {
      setUploadError(describeError(err));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const onImportLocal = async () => {
    if (!supportsLocal || !platform.importLocalMedia || !canEdit) return;
    setImportingLocal(true);
    setUploadError(null);
    try {
      const added = await platform.importLocalMedia(project.id);
      if (added.length === 0) return;
      for (const a of added) {
        const registered = await commands.run('RegisterLocalAsset', {
          clientAssetId: a.id,
          fileName: a.fileName,
          mimeType: a.mimeType,
          sizeBytes: a.sizeBytes,
          kind: a.kind,
          sha256: a.sha256,
          width: a.width,
          height: a.height,
          durationSeconds: a.durationSeconds,
          codec: a.codec,
          frameRate: a.frameRate,
        });
        if (!registered) continue;
        // Build the detailed index on device, then sync only its portable metadata.
        if (platform.indexLocalMedia && (a.kind === 'VIDEO' || a.kind === 'AUDIO')) {
          try {
            const index = await platform.indexLocalMedia(project.id, a.id);
            await commands.run('SyncMediaIndex', { assetId: a.id, index: index.portableIndex });
          } catch {
            /* the asset remains usable and can be indexed again from Properties */
          }
        }
      }
      const next = await platform.listLocalMedia!(project.id);
      onLocalAssetsChange(next);
      onSelectAsset(null);
      onSelectLocal(added[added.length - 1]?.id ?? null);
    } catch (err) {
      setUploadError(describeError(err));
    } finally {
      setImportingLocal(false);
    }
  };

  const assets = project.assets ?? [];
  const localIds = new Set(localAssets.map((asset) => asset.id));
  const cloudAssets = assets.filter((asset) => !localIds.has(asset.id));
  const generatedAssets = cloudAssets.filter((asset) => asset.source === 'GENERATED');
  const uploadedAssets = cloudAssets.filter((asset) => asset.source !== 'GENERATED');
  const [bin, setBin] = useState<'master' | 'local' | 'generated' | 'uploads'>('master');
  const visibleLocal = bin === 'master' || bin === 'local' ? localAssets : [];
  const visibleGenerated = bin === 'master' || bin === 'generated' ? generatedAssets : [];
  const visibleUploads = bin === 'master' || bin === 'uploads' ? uploadedAssets : [];
  const visibleCount = visibleLocal.length + visibleGenerated.length + visibleUploads.length;

  return (
    <section className="editor-panel media-bin" aria-label="Media">
      <div className="nle-panel-title">
        <span>Media Pool</span>
        <span className="nle-panel-meta">{localAssets.length + cloudAssets.length}</span>
      </div>
      <div className="media-pool-body">
        <aside className="media-bins" aria-label="Bins">
          <button type="button" className={bin === 'master' ? 'active' : ''} onClick={() => setBin('master')}>
            Master
          </button>
          <button type="button" className={bin === 'local' ? 'active' : ''} onClick={() => setBin('local')}>
            Local media
          </button>
          <button type="button" className={bin === 'generated' ? 'active' : ''} onClick={() => setBin('generated')}>
            Generated
          </button>
          <button type="button" className={bin === 'uploads' ? 'active' : ''} onClick={() => setBin('uploads')}>
            Uploads
          </button>
        </aside>
        <div className="media-pool-main">
          <div className="media-pool-toolbar">
            {supportsLocal && canEdit ? (
              <Button variant="primary" busy={importingLocal} onClick={() => void onImportLocal()}>
                Import local
              </Button>
            ) : null}
            {canUpload ? (
              <>
                <input
                  ref={inputRef}
                  type="file"
                  accept="image/*,video/*,audio/*"
                  hidden
                  onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
                />
                <Button variant="ghost" busy={uploading} onClick={() => inputRef.current?.click()}>
                  Upload
                </Button>
              </>
            ) : null}
            {onViewChange ? (
              <>
                <Button variant={view === 'grid' ? 'secondary' : 'ghost'} onClick={() => onViewChange('grid')}>
                  Grid
                </Button>
                <Button variant={view === 'list' ? 'secondary' : 'ghost'} onClick={() => onViewChange('list')}>
                  List
                </Button>
              </>
            ) : null}
          </div>
          {uploadError ? <p className="field-error">{uploadError}</p> : null}
          {visibleCount === 0 ? (
            <EmptyState title="No media yet">Import local video or upload / generate images.</EmptyState>
          ) : (
            <div className={view === 'list' ? 'media-list' : 'media-grid'} role="list">
              {visibleLocal.map((a, i) => (
                <button
                  key={a.id}
                  type="button"
                  role="listitem"
                  className={`media-item${a.id === selectedLocalId ? ' selected' : ''}`}
                  aria-pressed={a.id === selectedLocalId}
                  aria-label={`Local media ${i + 1}: ${a.fileName}`}
                  draggable={canEdit && a.bindingStatus === 'available'}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-acp-asset', a.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={() => {
                    const next = a.id === selectedLocalId ? null : a.id;
                    onSelectAsset(next);
                    onSelectLocal(next);
                  }}
                >
                  <span className="media-thumb">
                    {a.bindingStatus === 'missing' ? (
                      <span className="media-fallback">Offline</span>
                    ) : a.kind === 'IMAGE' ? (
                      <img src={a.previewUrl} alt="" loading="lazy" />
                    ) : a.kind === 'VIDEO' ? (
                      <video src={a.previewUrl} muted preload="metadata" className="media-thumb-video" />
                    ) : (
                      <span className="media-fallback">{a.kind}</span>
                    )}
                    <Badge tone="accent" title="Masters stay on this device; not uploaded to object storage">
                      {a.indexStatus === 'ready' ? 'Local · indexed' : a.indexStatus === 'indexing' ? 'Indexing…' : 'Local'}
                    </Badge>
                    {canEdit && a.bindingStatus === 'available' ? (
                      <span
                        className="add-clip"
                        role="button"
                        tabIndex={0}
                        aria-label="Add local media to timeline"
                        onClick={(e) => {
                          e.stopPropagation();
                          void commands.run('AddClip', { assetId: a.id, trackKind: a.kind === 'AUDIO' ? 'AUDIO' : 'VIDEO' });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            void commands.run('AddClip', { assetId: a.id, trackKind: a.kind === 'AUDIO' ? 'AUDIO' : 'VIDEO' });
                          }
                        }}
                      >
                        +
                      </span>
                    ) : null}
                  </span>
                  <span className="media-local-name">{a.fileName}</span>
                  <span className="media-meta">
                    {a.kind}
                    {a.width && a.height ? ` · ${a.width}×${a.height}` : ''}
                    {a.durationSeconds != null ? ` · ${a.durationSeconds.toFixed(1)}s` : ''}
                    {a.codec ? ` · ${a.codec}` : ''}
                    {a.bindingStatus === 'missing' ? ' · Offline' : ''}
                  </span>
                </button>
              ))}
              {[...visibleGenerated, ...visibleUploads].map((a, i) => (
                <button
                  key={a.id}
                  type="button"
                  role="listitem"
                  className={`media-item${a.id === selectedAssetId ? ' selected' : ''}`}
                  aria-pressed={a.id === selectedAssetId}
                  aria-label={`Media ${i + 1}${a.provenance?.isMock ? ' (mock output)' : ''}`}
                  draggable={canEdit}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-acp-asset', a.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={() => {
                    onSelectLocal(null);
                    onSelectAsset(a.id === selectedAssetId ? null : a.id);
                  }}
                >
                  <span className="media-thumb">
                    {a.mimeType?.startsWith('image/') ? (
                      <img src={previewUrl(a)} alt="" loading="lazy" />
                    ) : (
                      <span className="media-fallback">{a.kind}</span>
                    )}
                    {a.provenance?.isMock ? <MockBadge /> : null}
                    {canEdit ? (
                      <span
                        className="add-clip"
                        role="button"
                        tabIndex={0}
                        aria-label="Add to timeline"
                        onClick={(e) => {
                          e.stopPropagation();
                          void commands.run('AddClip', { assetId: a.id, trackKind: a.kind === 'AUDIO' ? 'AUDIO' : 'VIDEO' });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            void commands.run('AddClip', { assetId: a.id, trackKind: a.kind === 'AUDIO' ? 'AUDIO' : 'VIDEO' });
                          }
                        }}
                      >
                        +
                      </span>
                    ) : null}
                  </span>
                  <span className="media-local-name">{a.fileName ?? a.provenance?.prompt ?? a.kind}</span>
                  <span className="media-meta">
                    {a.kind}
                    {a.width && a.height ? ` · ${a.width}×${a.height}` : ''}
                    {` · ${Math.round(a.sizeBytes / 1024)} KB`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function imageSize(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      resolve(null);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}

export type { WorkspaceMode };
