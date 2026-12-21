import type { ProjectDetailView } from '@acp/contracts';

export type AgentIntent = 'brief' | 'directions' | 'edit' | 'generate';

/** Lightweight router so chat/voice share one path into existing commands. */
export function classifyAgentIntent(
  text: string,
  project: ProjectDetailView,
  localAssetCount = 0,
): AgentIntent {
  const t = text.trim().toLowerCase();
  const hasBrief = !!project.brief?.text?.trim();
  const assetCount = project.assets.length;

  if (/^\/(brief|b)\b/.test(t) || /^(brief|save brief|set brief)\b/.test(t)) return 'brief';
  if (/^\/(dir|directions?|interpret)\b/.test(t) || /^(interpret|directions?|propose directions)\b/.test(t)) return 'directions';
  if (/^\/(gen|generate|image)\b/.test(t) || /^(generate|make images?|create (an? )?images?)\b/.test(t)) return 'generate';
  if (/^\/(edit|timeline)\b/.test(t) || /^(edit|timeline|add clips?|arrange|cut|trim|reorder)\b/.test(t)) return 'edit';

  if (/\b(generate|images?|stills?)\b/.test(t) && /\b(make|create|generate|render)\b/.test(t)) return 'generate';
  if (/\b(direction|interpret|creative director)\b/.test(t)) return 'directions';
  if (/\b(timeline|clip|edit|sequence|arrange|trim|split|cut)\b/.test(t)) return 'edit';

  // Local footage is already an editing context, even though it is intentionally
  // absent from the cloud-backed project.assets collection.
  if (localAssetCount > 0) return 'edit';
  if (!hasBrief && text.trim().length >= 24) return 'brief';
  if (assetCount > 0) return 'edit';
  if (!hasBrief) return 'brief';
  return 'directions';
}

export function stripIntentPrefix(text: string): string {
  return text.replace(/^\/(brief|b|dir|directions?|interpret|gen|generate|image|edit|timeline)\b[:\s-]*/i, '').trim() || text.trim();
}
