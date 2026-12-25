import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { LICENCE_IPC, parseLicenceKey, parsePage } from '../../shared/licence-ipc';
import { userFacingError } from '../ipc-validation';
import type { LicenceService } from './licence-service';

/** `changed` runs after every answer, so other parts of the window show the new state at once. */
export function registerLicenceIpc(licence: LicenceService, assertTrustedSender: (event: IpcMainInvokeEvent) => void, changed: () => void): void {
  const handle = (channel: string, listener: (value: unknown) => unknown) =>
    ipcMain.handle(channel, async (event, value: unknown) => {
      try {
        assertTrustedSender(event);
        const answer = await listener(value);
        changed();
        return answer;
      } catch (error) {
        throw userFacingError(error);
      }
    });
  handle(LICENCE_IPC.get, (check) => (check === true ? licence.refresh() : licence.view()));
  handle(LICENCE_IPC.setKey, (key) => licence.setKey(parseLicenceKey(key)));
  handle(LICENCE_IPC.removeKey, () => licence.removeKey());
  handle(LICENCE_IPC.setAiWanted, (wanted) => licence.setAiWanted(wanted === true));
  handle(LICENCE_IPC.open, (page) => licence.open(parsePage(page)));
}
