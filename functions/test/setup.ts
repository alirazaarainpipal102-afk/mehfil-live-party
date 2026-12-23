// One project per worker, set before any import, so parallel suites never share settings.
const project = `demo-t${process.env.VITEST_POOL_ID ?? 0}`;
process.env.GCLOUD_PROJECT = project;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: project });
