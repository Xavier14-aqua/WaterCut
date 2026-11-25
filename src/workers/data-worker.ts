import {
  workerMethods,
  type DataModule,
  type DataRequest,
  type DataCancellation,
} from '../contracts/worker';
import { parentPort } from 'node:worker_threads';
import * as project from '../modules/project/index';
import * as library from '../modules/library/index';
import * as workspace from '../modules/workspace/index';
import * as revisions from '../modules/delivery';
import * as packages from '../modules/delivery';
import * as media from '../modules/media';
import * as proposals from '../modules/ai';
import * as handoff from '../modules/delivery';
const modules: Record<DataModule, Record<string, unknown>> = {
  project,
  library,
  workspace,
  revisions,
  packages,
  media,
  proposals,
  handoff,
};
const controllers = new Map<string, AbortController>();
// Fast requests (autosaves, reads) and long streaming file jobs run on
// separate chains so multi-GB file copies/hashes do not stall autosaves
// between I/O chunks.
let fastQueue: Promise<unknown> = Promise.resolve();
let jobQueue: Promise<unknown> = Promise.resolve();
let activeJobs = 0;
// Pooled project connections serve only short project edits and the envelope
// re-read that follows them when no file job is concurrently active.
const pooledRequest = (module: DataModule, method: string, job?: boolean) =>
  !job &&
  activeJobs === 0 &&
  (module === 'project' ||
    (module === 'workspace' && method === 'projectEnvelope'));
const keepsPool = (module: DataModule, method: string, job?: boolean) =>
  pooledRequest(module, method, job) ||
  (!job &&
    activeJobs === 0 &&
    (module === 'library' || module === 'media' || module === 'proposals'));
let idleClose: ReturnType<typeof setTimeout> | undefined;
let pending = 0;
parentPort!.on('message', (message: DataRequest | DataCancellation) => {
  if ('cancel' in message) {
    controllers.get(message.cancel)?.abort();
    return;
  }
  const { id, module, method, args, job } = message;
  const controller = job ? new AbortController() : undefined;
  if (controller) controllers.set(id, controller);
  pending++;
  clearTimeout(idleClose);
  const runRequest = async () => {
    if (job) activeJobs++;
    try {
      if (!keepsPool(module, method, job)) {
        project.closePooledDatabases();
        library.closePooledLibraries();
      }
      const pool = pooledRequest(module, method, job);
      project.setConnectionReuse(pool);
      library.setLibraryReuse(
        pool || (!job && activeJobs === 0 && module === 'library'),
      );
      const allowed =
        Object.hasOwn(workerMethods, module) &&
        (workerMethods[module] as readonly string[] | undefined)?.includes(
          method,
        );
      const fn = allowed ? modules[module]?.[method] : undefined;
      if (typeof fn !== 'function') throw new Error('未知数据操作');
      const values = [...args];
      if (job) {
        values.push({
          signal: controller!.signal,
          onProgress: (copied: number, total: number) =>
            parentPort!.postMessage({
              id,
              progress: {
                copied,
                total,
                jobId: id,
              },
            }),
        });
      }
      const result = await fn(...values);
      parentPort!.postMessage({
        id,
        result,
      });
    } catch (error) {
      parentPort!.postMessage({
        id,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      if (job) activeJobs--;
      controllers.delete(id);
      // Release project and library files shortly after the last request settles.
      if (--pending === 0)
        idleClose = setTimeout(() => {
          project.closePooledDatabases();
          library.closePooledLibraries();
        }, 3000);
    }
  };
  if (job) jobQueue = jobQueue.catch(() => undefined).then(runRequest);
  else fastQueue = fastQueue.catch(() => undefined).then(runRequest);
});
