/**
 * Removes device paths and inline image payloads from text that may reach the UI, logs or a model provider.
 * An unquoted Windows path can contain spaces, so everything up to a quote, a line break or ": " is dropped with it.
 */
export function redactPrivatePaths(value: string): string {
  return value
    .replace(/data:image\/[^\s]+/gi, '[image-payload]')
    .replace(/file:\/\/[^\s"'<>]*/gi, '[local-path]')
    .replace(
      /(["'])(?:[a-zA-Z]:[\\/]|\\\\|\/(?:Users|home|private|var|tmp|mnt|media|Volumes)\/)[^"'\n]*\1/g,
      '$1[local-path]$1',
    )
    .replace(/(?<![a-zA-Z])[a-zA-Z]:[\\/](?:(?!: )[^"'<>|\r\n])*/g, '[local-path]')
    .replace(/\\\\[^\s\\]+\\(?:(?!: )[^"'<>|\r\n])*/g, '[local-path]')
    .replace(
      /(?<![\w.:/])\/(?:Users|home|private|var|tmp|mnt|media|Volumes)\/(?:(?!: )[^"'<>|\r\n])*/g,
      '[local-path]',
    )
    .slice(0, 500);
}
