import { expect, test } from '@playwright/test';
import { assertServicesUp, launchApp, newUserDataDir, openSignIn, register, uniqueEmail, verifyEmailViaMailpit } from './support';

test.beforeAll(assertServicesUp);

async function openAgentTools(page: import('@playwright/test').Page) {
  const agent = page.getByRole('region', { name: 'Agent' });
  await expect(agent).toBeVisible();
  await agent.getByRole('tab', { name: 'Tools' }).click();
  return agent;
}

test('register, verify, create a project, edit the brief, switch modes and restore the session', async () => {
  const userDataDir = await newUserDataDir();
  const email = uniqueEmail();
  let { app, page } = await launchApp(userDataDir);

  await expect(page.getByRole('heading', { name: 'Local projects', exact: true })).toBeVisible();
  await register(page, email);

  const banner = page.getByText('to run AI jobs');
  await expect(banner).toBeVisible();
  await verifyEmailViaMailpit(email);
  await page.getByRole('button', { name: 'I have verified' }).click();
  await expect(banner).toBeHidden();

  await page.getByRole('button', { name: 'Create your first project' }).click();
  await page.getByLabel('Name').fill('Solar charger launch');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Solar charger launch' })).toBeVisible();

  await expect(page.getByRole('navigation', { name: 'Editor pages' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Timeline' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Preview' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Source' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Agent' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Chat' })).toHaveAttribute('aria-selected', 'true');

  // Simple mode shows only the essentials in Agent → Tools.
  await page.getByRole('radio', { name: 'Simple' }).click();
  const agent = await openAgentTools(page);
  await expect(agent.getByLabel('Audience')).toBeHidden();
  await agent.getByLabel('What do you want to create?').fill('A bright launch visual for a solar phone charger aimed at students.');
  await agent.getByRole('region', { name: 'Brief' }).getByLabel('Aspect ratio').selectOption('1:1');
  await agent.getByRole('button', { name: 'Save brief' }).click();
  await expect(agent.getByText(/Version 1/)).toBeVisible();

  // Guided mode exposes the full brief with explanations; the same data is shown.
  await page.getByRole('radio', { name: 'Guided' }).click();
  await openAgentTools(page);
  await agent.getByLabel('Audience').fill('University students');
  await agent.getByRole('button', { name: 'Save brief' }).click();
  await expect(agent.getByText(/Version 2/)).toBeVisible();

  // Advanced mode shows the operation history on the Agent History tab.
  await page.getByRole('radio', { name: 'Advanced' }).click();
  await agent.getByRole('tab', { name: 'History' }).click();
  const history = agent.getByRole('region', { name: 'History' });
  await expect(history.getByText('r3')).toBeVisible();

  await page.getByRole('button', { name: 'Rename' }).click();
  await page.getByLabel('Project name').fill('Solar charger launch v2');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Solar charger launch v2' })).toBeVisible();

  // The session survives an app restart (refresh token stored by the main process).
  await app.close();
  ({ app, page } = await launchApp(userDataDir));
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
  await expect(page.getByText('Solar charger launch v2')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Advanced' })).toHaveAttribute('aria-checked', 'true');
  await app.close();
});

test('a second session sees the project read-only while the first holds the edit lease', async () => {
  const email = uniqueEmail();
  const first = await launchApp(await newUserDataDir());
  await register(first.page, email);
  await first.page.getByRole('button', { name: 'Create your first project' }).click();
  await first.page.getByLabel('Name').fill('Lease test');
  await first.page.getByRole('button', { name: 'Create project' }).click();
  await expect(first.page.getByRole('heading', { name: 'Lease test' })).toBeVisible();
  await openAgentTools(first.page);
  await expect(first.page.getByRole('button', { name: 'Save brief' })).toBeVisible();

  const second = await launchApp(await newUserDataDir());
  await openSignIn(second.page);
  await second.page.getByLabel('Email').fill(email);
  await second.page.getByLabel('Password').fill('correct horse battery staple');
  await second.page.getByRole('button', { name: 'Sign in' }).click();
  await second.page.getByText('Lease test').click();
  await expect(second.page.getByText(/is editing this project, so it is read-only here/)).toBeVisible();
  await openAgentTools(second.page);
  await expect(second.page.getByRole('button', { name: 'Save brief' })).toBeHidden();

  // Closing the first session releases the lease; the second can take over.
  await first.page.getByRole('button', { name: 'Back to projects' }).click();
  await second.page.getByRole('button', { name: 'Try again' }).click();
  await openAgentTools(second.page);
  await expect(second.page.getByRole('button', { name: 'Save brief' })).toBeVisible();

  await first.app.close();
  await second.app.close();
});
