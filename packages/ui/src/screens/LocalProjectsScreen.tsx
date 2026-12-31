import { rationalToSeconds } from '@acp/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { DEFAULT_FRAME_SHAPE, FRAME_SHAPES, type FrameShapeId } from '../../../media-local/src/frame-layout';
import { atSize, PROJECT_FRAME_RATES, PROJECT_SIZES, projectFrameRate, projectSize, type ProjectFrameRate, type ProjectSize } from '../../../media-local/src/project-format';
import { clipEnd, clipStart, displayTracks, shortDuration } from '../editor/composition';
import { IconButton, TooltipLayer } from '../editor/controls';
import { filmFrames, frameAt } from '../editor/mediaArtwork';
import { describeError } from '../errors';
import { type LocalProjectManifest, type PlatformAdapter, storagePlace } from '../platform';
import { queryKeys } from '../queryKeys';
import { useSession } from '../session';
import { AboutDialog } from '../setup/AboutDialog';
import { LicenceDialog } from '../licence/LicenceDialog';
import { Icon } from '../components/icons';
import { Button, Field, Modal, Notice, Select, Spinner, TextInput, formatDate } from '../components/primitives';

export function localProjectsAvailable(platform: PlatformAdapter): boolean {
  return Boolean(
    platform.listLocalProjects &&
    platform.createLocalProject &&
    platform.renameLocalProject &&
    platform.getLocalProject &&
    platform.getLocalProjectContent &&
    platform.importLocalProjectMedia &&
    platform.addLocalClip &&
    platform.moveLocalClip &&
    platform.trimLocalClip &&
    platform.splitLocalClip &&
    platform.removeLocalClip &&
    platform.undoLocalEdit &&
    platform.redoLocalEdit &&
    platform.getLocalProjectHistory &&
    platform.checkpointLocalProject &&
    platform.relinkLocalProjectMedia &&
    platform.confirmLocalProjectRelink &&
    platform.addLocalTrack &&
    platform.renameLocalTrack &&
    platform.reorderLocalTracks &&
    platform.removeLocalTrack &&
    platform.linkLocalClips &&
    platform.unlinkLocalClips,
  );
}

export function LocalProjectsScreen({
  notice,
  onOpen,
  onSignIn,
  onBack,
}: {
  notice: string | null;
  onOpen: (projectId: string) => void;
  onSignIn?: () => void;
  onBack?: () => void;
}) {
  const { platform } = useSession();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [about, setAbout] = useState(false);
  const [licenceOpen, setLicenceOpen] = useState(false);
  const [renaming, setRenaming] = useState<LocalProjectManifest | null>(null);
  const [deleting, setDeleting] = useState<LocalProjectManifest | null>(null);
  const projects = useQuery({
    queryKey: queryKeys.localProjects,
    queryFn: () => platform.listLocalProjects!(),
  });

  const copy = useMutation({
    mutationFn: (projectId: string) => platform.projectTools!.copy(projectId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.localProjects }),
  });

  return (
    <div className="app home">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span>ClipAide</span>
        </div>
        <div className="header-spacer" />
        {platform.licence ? (
          <Button variant="ghost" onClick={() => setLicenceOpen(true)}>
            AI and licence
          </Button>
        ) : null}
        {onBack ? (
          <Button variant="ghost" onClick={onBack}>
            Cloud projects
          </Button>
        ) : null}
        {onSignIn ? (
          <Button variant="ghost" onClick={onSignIn}>
            Sign in
          </Button>
        ) : null}
        {platform.appInfo ? (
          <Button variant="ghost" onClick={() => setAbout(true)}>
            About
          </Button>
        ) : null}
      </header>
      <main className="home-main">
        <div className="home-head">
          <div>
            <h1>Local projects</h1>
            <p>Stored {storagePlace(platform)}. No account or connection needed.</p>
          </div>
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Icon name="plus" size={14} />
            New local project
          </Button>
        </div>
        {notice ? <Notice tone="info">{notice}</Notice> : null}
        {copy.isError ? <Notice tone="error">{describeError(copy.error)}</Notice> : null}
        {copy.data ? <Notice tone="success">{`Copied as ${copy.data.name}. The original did not change.`}</Notice> : null}
        {projects.isPending ? <Spinner label="Loading local projects" /> : null}
        {projects.isError ? <Notice tone="error">{describeError(projects.error)}</Notice> : null}
        {projects.data?.issues.map((issue) => (
          <Notice key={`${issue.projectId}-${issue.reason}`} tone="error">
            {issue.message}
          </Notice>
        ))}
        {projects.data && projects.data.projects.length === 0 && projects.data.issues.length === 0 ? (
          <section className="home-empty">
            <h2>Start your first cut</h2>
            <p>
              Create a project, import footage, sound or stills from this computer, then arrange them on the
              timeline and export an MP4.
            </p>
            <Button variant="primary" onClick={() => setCreating(true)}>
              Create your first local project
            </Button>
          </section>
        ) : null}
        {projects.data && projects.data.projects.length > 0 ? (
          <ul className="home-grid">
            {projects.data.projects.map((project) => (
              <LocalProjectCard
                key={project.projectId}
                project={project}
                onOpen={() => onOpen(project.projectId)}
                onRename={() => setRenaming(project)}
                onCopy={platform.projectTools ? () => !copy.isPending && copy.mutate(project.projectId) : undefined}
                onDelete={platform.deleteLocalProject ? () => setDeleting(project) : undefined}
              />
            ))}
          </ul>
        ) : null}
        {about && platform.appInfo ? <AboutDialog info={platform.appInfo} onClose={() => setAbout(false)} /> : null}
        {licenceOpen && platform.licence ? <LicenceDialog api={platform.licence} onClose={() => setLicenceOpen(false)} /> : null}
        {creating ? (
          <CreateLocalProjectDialog
            onClose={() => setCreating(false)}
            onCreated={async (projectId) => {
              setCreating(false);
              await queryClient.invalidateQueries({ queryKey: queryKeys.localProjects });
              onOpen(projectId);
            }}
          />
        ) : null}
        {renaming ? (
          <RenameLocalProjectDialog
            project={renaming}
            onClose={() => setRenaming(null)}
            onRenamed={async () => {
              setRenaming(null);
              await queryClient.invalidateQueries({ queryKey: queryKeys.localProjects });
            }}
          />
        ) : null}
        {deleting ? (
          <DeleteLocalProjectDialog
            project={deleting}
            onClose={() => setDeleting(null)}
            onDeleted={async () => {
              setDeleting(null);
              await queryClient.invalidateQueries({ queryKey: queryKeys.localProjects });
            }}
          />
        ) : null}
      </main>
      <TooltipLayer />
    </div>
  );
}

function LocalProjectCard({
  project,
  onOpen,
  onRename,
  onCopy,
  onDelete,
}: {
  project: LocalProjectManifest;
  onOpen: () => void;
  onRename: () => void;
  onCopy?: (() => void) | undefined;
  onDelete?: () => void;
}) {
  const { platform } = useSession();
  const content = useQuery({
    queryKey: queryKeys.localProjectContent(project.projectId),
    queryFn: () => platform.getLocalProjectContent!(project.projectId),
    retry: false,
  });
  const composition = content.data?.composition;
  const clips = composition?.tracks.flatMap((track) => track.clips) ?? [];
  const duration = clips.reduce((end, clip) => Math.max(end, clipEnd(clip)), 0);
  const firstVideo = composition?.tracks
    .filter((track) => track.kind === 'VIDEO')
    .flatMap((track) => track.clips)
    .sort((a, b) => clipStart(a) - clipStart(b))
    .find((clip) =>
      content.data!.assets.some((asset) => asset.id === clip.assetId && asset.kind === 'VIDEO'),
    );
  // Uses frames the editor has already sampled. The start screen never indexes media itself.
  const poster = useQuery({
    queryKey: ['local-project-poster', firstVideo?.assetId ?? 'none'],
    enabled: Boolean(firstVideo && platform.getLocalMediaIndex),
    retry: false,
    queryFn: async () => {
      const index = await platform.getLocalMediaIndex!(firstVideo!.assetId);
      return index
        ? (frameAt(filmFrames(index), rationalToSeconds(firstVideo!.inPoint) + 0.5)?.url ?? null)
        : null;
    },
  });
  return (
    <li className="home-card">
      <button type="button" className="home-open" onClick={onOpen}>
        <span className="home-poster">
          {poster.data ? (
            <img src={poster.data} alt="" width={320} height={180} />
          ) : (
            <span className="home-blank">
              <Icon name="film" size={24} />
            </span>
          )}
          {composition && duration > 0 ? (
            <span className="home-map" aria-hidden="true">
              {displayTracks(composition)
                .filter((track) => track.clips.length > 0)
                .slice(0, 4)
                .map((track) => (
                  <span key={track.id} className={track.kind === 'AUDIO' ? 'is-audio' : undefined}>
                    {track.clips.map((clip) => (
                      <i
                        key={clip.id}
                        style={{
                          left: `${(clipStart(clip) / duration) * 100}%`,
                          width: `calc(${((clipEnd(clip) - clipStart(clip)) / duration) * 100}% - 1px)`,
                        }}
                      />
                    ))}
                  </span>
                ))}
            </span>
          ) : null}
        </span>
        <span className="home-name">{project.name}</span>
        <span className="home-meta">
          {duration > 0 ? `${shortDuration(duration)}, ` : ''}
          {formatDate(project.updatedAt)}
        </span>
      </button>
      <IconButton icon="edit" size={14} label={`Rename ${project.name}`} tip="Rename" onClick={onRename} />
      {onCopy ? <IconButton icon="copy" size={14} label={`Copy ${project.name}`} tip="Copy" onClick={onCopy} /> : null}
      {onDelete ? (
        <IconButton icon="trash" size={14} label={`Delete ${project.name}`} tip="Delete" onClick={onDelete} />
      ) : null}
    </li>
  );
}

function CreateLocalProjectDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (projectId: string) => Promise<void>;
}) {
  const { platform } = useSession();
  const [name, setName] = useState('');
  const [shape, setShape] = useState<FrameShapeId>(DEFAULT_FRAME_SHAPE);
  const [size, setSize] = useState<ProjectSize>(1080);
  const [frameRate, setFrameRate] = useState<ProjectFrameRate>(30);
  const frame = FRAME_SHAPES.find((item) => item.id === shape)!;
  const create = useMutation({
    mutationFn: () => platform.createLocalProject!(name.trim() || 'Untitled Project', { shape, size, frameRate }),
    onSuccess: (project) => onCreated(project.projectId),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <Modal
      title="New local project"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" busy={create.isPending} onClick={() => create.mutate()}>
            Create local project
          </Button>
        </>
      }
    >
      <form onSubmit={submit}>
        {create.isError ? <Notice tone="error">{describeError(create.error)}</Notice> : null}
        <Field label="Name" hint="Leave blank to use Untitled Project.">
          {(id) => (
            <TextInput
              id={id}
              autoFocus
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <fieldset className="shape-choice">
          <legend>Shape</legend>
          {FRAME_SHAPES.map((item) => (
            <label key={item.id}>
              <input
                type="radio"
                name="shape"
                value={item.id}
                checked={shape === item.id}
                onChange={() => setShape(item.id)}
              />
              <span className="shape-frame" aria-hidden="true">
                <span style={{ aspectRatio: `${item.width} / ${item.height}` }} />
              </span>
              <span>
                {item.label} {item.id}
              </span>
              <small>{item.use}</small>
            </label>
          ))}
        </fieldset>
        <div className="format-choice">
          <Field label="Size">
            {(id) => (
              <Select id={id} value={size} onChange={(e) => setSize(projectSize(Number(e.target.value))!)}>
                {PROJECT_SIZES.map((item) => {
                  const { width, height } = atSize(frame, item.id);
                  return (
                    <option key={item.id} value={item.id}>
                      {`${item.label} (${width} x ${height})`}
                    </option>
                  );
                })}
              </Select>
            )}
          </Field>
          <Field label="Frames a second">
            {(id) => (
              <Select id={id} value={frameRate} onChange={(e) => setFrameRate(projectFrameRate(Number(e.target.value))!)}>
                {PROJECT_FRAME_RATES.map((rate) => (
                  <option key={rate}>{rate}</option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <p className="field-hint">You can change all of this later in the editor.</p>
      </form>
    </Modal>
  );
}

function DeleteLocalProjectDialog({
  project,
  onClose,
  onDeleted,
}: {
  project: LocalProjectManifest;
  onClose: () => void;
  onDeleted: () => Promise<void>;
}) {
  const { platform } = useSession();
  const remove = useMutation({
    mutationFn: () => platform.deleteLocalProject!(project.projectId),
    onSuccess: () => onDeleted(),
  });
  return (
    <Modal
      title={`Delete ${project.name}?`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" busy={remove.isPending} onClick={() => remove.mutate()}>
            Delete project
          </Button>
        </>
      }
    >
      {remove.isError ? <Notice tone="error">{describeError(remove.error)}</Notice> : null}
      <p>
        This removes the timeline, its undo history and the copies of its media kept {storagePlace(platform)}. It
        cannot be undone. Your original files and any videos you saved are not touched.
      </p>
    </Modal>
  );
}

function RenameLocalProjectDialog({
  project,
  onClose,
  onRenamed,
}: {
  project: LocalProjectManifest;
  onClose: () => void;
  onRenamed: () => Promise<void>;
}) {
  const { platform } = useSession();
  const [name, setName] = useState(project.name);
  const rename = useMutation({
    mutationFn: () => platform.renameLocalProject!(project.projectId, name.trim()),
    onSuccess: () => onRenamed(),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    rename.mutate();
  };

  return (
    <Modal
      title="Rename local project"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={rename.isPending}
            disabled={!name.trim()}
            onClick={() => rename.mutate()}
          >
            Save name
          </Button>
        </>
      }
    >
      <form onSubmit={submit}>
        {rename.isError ? <Notice tone="error">{describeError(rename.error)}</Notice> : null}
        <Field label="Name">
          {(id) => (
            <TextInput
              id={id}
              autoFocus
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
      </form>
    </Modal>
  );
}
