// Runs one exported function of a TypeScript module on several CPU cores and collects the results.
// Each worker loads the module itself, so jobs and results must be plain data.
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { runnerImport } from 'vite';

/** Calls `fn(job)` from `file` for every job; results come back in job order. */
export async function runJobs(file, fn, jobs, workers = availableParallelism()) {
  const results = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(workers, jobs.length) }, () =>
      new Promise((resolve, reject) => {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { file, fn } });
        let current = -1;
        const give = () => {
          if (next >= jobs.length) return void w.terminate().then(resolve);
          current = next++;
          w.postMessage(jobs[current]);
        };
        w.on('message', (m) => {
          if (m !== 'ready') results[current] = m;
          give();
        });
        w.on('error', reject);
      }),
    ),
  );
  return results;
}

if (!isMainThread) {
  const { module } = await runnerImport(workerData.file);
  parentPort.on('message', (job) => parentPort.postMessage(module[workerData.fn](job)));
  parentPort.postMessage('ready');
}
