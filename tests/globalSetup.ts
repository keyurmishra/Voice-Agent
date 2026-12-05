import type { TestProject } from 'vitest/node';

/**
 * Uses MONGO_TEST_URI when set (must be a replica set, for transactions).
 * Otherwise starts an in-memory single-node replica set with mongodb-memory-server.
 */
export default async function setup(project: TestProject) {
  if (process.env.MONGO_TEST_URI) {
    project.provide('mongoUri', process.env.MONGO_TEST_URI);
    return;
  }
  const { MongoMemoryReplSet } = await import('mongodb-memory-server');
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  project.provide('mongoUri', replSet.getUri());
  return async () => {
    await replSet.stop();
  };
}

declare module 'vitest' {
  export interface ProvidedContext {
    mongoUri: string;
  }
}
