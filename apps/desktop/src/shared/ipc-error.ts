/** Electron prefixes every rejected invoke with the channel name and error class, which users should never read. */
export function cleanIpcErrorMessage(message: string): string {
  return (
    message.replace(/^Error invoking remote method '[^']*':\s*/, '').replace(/^(?:[A-Z]\w*)?Error:\s*/, '') ||
    'That request failed. Try again.'
  );
}
