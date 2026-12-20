import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

export async function waitForArtifact({
  url, token, id, name, fetcher = fetch, pause = sleep,
  delays = [0, 2000, 4000, 8000, 16000, 30000],
}) {
  for (const delay of delays) {
    if (delay) await pause(delay);
    let response;
    try {
      response = await fetcher(url, {
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
    } catch (error) {
      if (error.name !== 'TimeoutError' && !(error instanceof TypeError)) throw error;
      continue;
    }
    if ([404, 429, 500, 502, 503, 504].includes(response.status)) continue;
    if (!response.ok) throw new Error('Artifact lookup failed: HTTP ' + response.status);
    const { artifacts } = await response.json();
    if (!Array.isArray(artifacts)) throw new Error('Invalid artifact list response');
    const matches = artifacts.filter(artifact => artifact.name === name);
    if (matches.length > 1) throw new Error('Duplicate Pages artifacts for this attempt');
    if (!matches.length) continue;
    const artifact = matches[0];
    if (String(artifact.id) !== id || artifact.expired !== false || !(artifact.size_in_bytes > 0)) {
      throw new Error('Pages artifact does not match the uploaded artifact or is unusable');
    }
    return artifact;
  }
  throw new Error('Uploaded Pages artifact did not become visible before the retry limit');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID, GH_TOKEN,
    PAGES_ARTIFACT_ID, PAGES_ARTIFACT_NAME } = process.env;
  if (!GITHUB_API_URL || !GITHUB_REPOSITORY || !GH_TOKEN ||
    !/^\d+$/.test(GITHUB_RUN_ID ?? '') || !/^\d+$/.test(PAGES_ARTIFACT_ID ?? '') ||
    !/^github-pages-\d+$/.test(PAGES_ARTIFACT_NAME ?? '')) {
    throw new Error('Missing GitHub workflow or uploaded artifact metadata');
  }
  const url = new URL(GITHUB_API_URL + '/repos/' + GITHUB_REPOSITORY +
    '/actions/runs/' + GITHUB_RUN_ID + '/artifacts');
  url.searchParams.set('name', PAGES_ARTIFACT_NAME);
  await waitForArtifact({ url, token: GH_TOKEN, id: PAGES_ARTIFACT_ID, name: PAGES_ARTIFACT_NAME });
  console.log('Uploaded Pages artifact is visible: ' + PAGES_ARTIFACT_ID);
}
