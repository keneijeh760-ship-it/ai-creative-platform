import type { ClipEffects, CompositionView, TextStyle } from '@acp/contracts';
import type { LocalMediaAsset, LocalProjectManifest, LocalProjectContentView } from '../platform';

/** A timeline that was kept under a name. */
export interface ProjectVersionView {
  id: string;
  name: string;
  createdAt: string;
}

export type FrameFormat = 'png' | 'jpg';
/** One moment of the video, as a picture. */
export interface FrameRequest {
  seconds: number;
  format: FrameFormat;
}

/** The parts of a clip that make its look. Place, sound and words belong to the one clip. */
export type ClipLookEffects = Pick<ClipEffects, 'color' | 'look' | 'videoEffects' | 'motion'>;
export type LookContent = { kind: 'clip'; effects: ClipLookEffects } | { kind: 'text'; style: TextStyle };
export type SavedLook = { id: string; name: string } & LookContent;

/** What the user keeps for all projects. */
export interface StyleKit {
  looks: SavedLook[];
  colors: string[];
  /** Ids of fonts of the app. */
  fonts: string[];
  /** `key` changes with the picture. */
  logo: { fileName: string; key: string } | null;
}

export type StyleChange =
  | { type: 'addLook'; name: string; look: LookContent }
  | { type: 'renameLook'; id: string; name: string }
  | { type: 'removeLook'; id: string }
  | { type: 'setBrand'; colors: string[]; fonts: string[] }
  | { type: 'setLogo'; fileName: string; data: Uint8Array<ArrayBuffer> }
  | { type: 'removeLogo' };

/** Everything stays on this computer, or in this browser. */
export interface ProjectToolsApi {
  /** Gives back the new project. The original does not change. */
  copy(projectId: string): Promise<LocalProjectManifest>;
  versions(projectId: string): Promise<ProjectVersionView[]>;
  saveVersion(projectId: string, name: string): Promise<ProjectVersionView[]>;
  removeVersion(projectId: string, versionId: string): Promise<ProjectVersionView[]>;
  /** One undo step. */
  restoreVersion(projectId: string, versionId: string): Promise<LocalProjectContentView>;
  /** Asks where to save the picture. */
  saveFrame(projectId: string, composition: CompositionView, request: FrameRequest): Promise<{ saved: boolean }>;
  style(): Promise<StyleKit>;
  changeStyle(change: StyleChange): Promise<StyleKit>;
  logo(): Promise<Uint8Array<ArrayBuffer> | null>;
  /** Puts the logo among the media of a project. Adding it again gives the same item. */
  addLogo(projectId: string): Promise<LocalMediaAsset>;
}
