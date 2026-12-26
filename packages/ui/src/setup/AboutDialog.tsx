import { useEffect, useState } from 'react';
import { Button, Modal, Notice } from '../components/primitives';
import { describeError } from '../errors';
import { useSession } from '../session';
import { describePhase, SpeechSetupDialog } from './SpeechSetupDialog';
import type { AppInfoApi, CrashReportStatus } from './types';
import { useSpeechSetup } from './useSpeechSetup';

/** Version, speech recognition, crash reports and licences of the installed app. */
export function AboutDialog({ info, onClose }: { info: AppInfoApi; onClose: () => void }) {
  const { platform } = useSession();
  const speech = useSpeechSetup();
  const [crash, setCrash] = useState<CrashReportStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settingUp, setSettingUp] = useState(false);
  const run = (work: Promise<CrashReportStatus | void>) => {
    setError(null);
    work.then(
      (next) => next && setCrash(next),
      (reason: unknown) => setError(describeError(reason)),
    );
  };
  useEffect(() => {
    let live = true;
    info.crashReports().then(
      (next) => live && setCrash(next),
      (reason: unknown) => live && setError(describeError(reason)),
    );
    return () => {
      live = false;
    };
  }, [info]);

  if (settingUp) return <SpeechSetupDialog onClose={() => setSettingUp(false)} />;
  return (
    <Modal
      title="About Creative Studio"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={() => run(info.openNotices())}>
            Licences
          </Button>
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <p>Version {platform.appVersion}</p>
      {speech.api && speech.status ? (
        <section className="about-section">
          <h3>Speech recognition</h3>
          <p>{describePhase(speech.status)}</p>
          {speech.ready ? null : <Button onClick={() => setSettingUp(true)}>Set up speech recognition</Button>}
        </section>
      ) : null}
      {crash ? (
        <section className="about-section">
          <h3>Crash reports</h3>
          <label className="about-check">
            <input
              type="checkbox"
              checked={crash.enabled}
              onChange={(event) => run(info.setCrashReports(event.target.checked))}
            />
            Save a report on this computer when the app fails
          </label>
          <p>
            Off unless you turn it on. The report has the time, the app and Windows versions and the error text. File paths are
            removed. The app never sends it. You can read the file and send it to us yourself.
          </p>
          {crash.sizeBytes > 0 ? (
            <div className="about-actions">
              <Button onClick={() => run(info.showCrashReport())}>Show the report file</Button>
              <Button variant="ghost" onClick={() => run(info.deleteCrashReport())}>
                Delete reports
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Modal>
  );
}
