import { checkoutOpen } from './config';
import { List, Open, type Page, PageHead } from './parts';

export const download: Page = {
  id: 'download',
  title: 'Download for Windows | ClipAide',
  description: 'The ClipAide app for Windows: whether you can download it, what your computer needs, and how to check the file.',
  script: 'plain',
  body: ({ site, editor }) => {
    const release = site.windows;
    const file = decodeURIComponent(release?.installerUrl.split('/').pop() || 'installer.exe');
    return (
      <>
        <PageHead title={release ? 'ClipAide for Windows' : 'The Windows app is not ready to download'}>
          {release ? (
            <>
              <p>Free while we test it. The whole editor works without an account. The assistant needs a key, which testers get from us.</p>
              <div className="actions">
                <a className="button" href={release.installerUrl}>
                  Download for Windows
                </a>
                <a className="button is-quiet" href="/support/#limits">
                  What it cannot do
                </a>
              </div>
              <p>
                Version {release.version}, {release.sizeMb} MB
              </p>
            </>
          ) : (
            <>
              <p>
                {site.newFeatures
                  ? 'We have built an installer, but there is no release to download yet. You can use the web editor now.'
                  : 'The app runs, but its installer has not been tested, so there is nothing to download yet. You can use the web editor now.'}
              </p>
              <div className="actions">
                <Open to={editor} />
              </div>
            </>
          )}
        </PageHead>

        {release ? (
          <div className="wrap band columns">
            <section>
              <h2>What you need</h2>
              <List
                items={[
                  'Windows 11, 64-bit. We have not tested Windows 10.',
                  `${release.sizeMb} MB for the download, and more free space for the installed app and your exports`,
                  'A window at least 960 pixels wide',
                  'Internet for the download and for the assistant. Editing and export work without it.',
                  'About 200 MB more the first time you make captions, for the part that understands speech',
                ]}
              />
              <p>We have tested on one laptop with 14 GB of memory. We do not yet know how well it runs with 8 GB or less.</p>
            </section>
            <section>
              <h2>Check the file</h2>
              <p>The checksum shows that your copy is the same as ours. Open PowerShell in your Downloads folder and run:</p>
              <pre tabIndex={0} aria-label="PowerShell command">
                <code>Get-FileHash &quot;.\{file}&quot;</code>
              </pre>
              <p>The result must match this checksum:</p>
              <p className="hash">
                <code>{release.sha256}</code>
              </p>
              <p>If it does not match, delete the file and download it again.</p>
            </section>
            {release.signed ? null : (
              <section id="warning">
                <h2>Windows will probably warn you</h2>
                <p>
                  This version is not signed. A signature proves to Windows who made a program, and we do not have one yet. You may see a blue window that says “Windows protected your PC” and “Unknown publisher”.
                </p>
                <p>The warning does not mean that Windows found something bad. It also does not mean that the file is safe, so do not skip the checksum.</p>
                <p>If the checksum matches and you want to go on, choose “More info”, then “Run anyway”. If you are not sure, or the computer belongs to your employer, use the web editor instead.</p>
              </section>
            )}
          </div>
        ) : null}

        <div className={release ? 'mist' : undefined}>
          <div className="wrap band">
            <h2 id="compare-title">Same editor, different home</h2>
            <div className="table" role="region" aria-labelledby="compare-title" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <td />
                    <th scope="col">Web editor</th>
                    <th scope="col">Windows app</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Can you use it today', 'Yes', release ? 'Yes, as a beta' : 'Not yet'],
                    ['Your media', 'Copied into the browser. Very large files can stay in place in Edge and Chrome.', 'Stays where it is on your disk'],
                    ['The assistant with AI', 'No', checkoutOpen(site) ? 'With the paid plan' : 'With a tester key'],
                    ['Animated GIF', 'Yes', 'Yes'],
                    ['Projects survive clearing browser data', 'No', 'Yes'],
                    ...(site.newFeatures ? [] : [['Export', 'MP4, 1920 by 1080, 30 frames per second', 'MP4, 1920 by 1080, 30 frames per second']]),
                  ].map(([name, web, app]) => (
                    <tr key={name}>
                      <th scope="row">{name}</th>
                      <td>{web}</td>
                      <td>{app}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>Projects do not move between the two versions yet.</p>
          </div>
        </div>
      </>
    );
  },
};
