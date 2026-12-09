import { randomUUID } from "node:crypto";

export function createJobs(runner) {
  // Results live until server restart; use distinct conversations for parallel jobs.
  const table = new Map();

  function submit(args) {
    const id = randomUUID();
    const job = { id, status: "running", text: "" };
    table.set(id, job);
    job.promise = Promise.resolve().then(() => runner(args)).then(text => {
      job.status = "done";
      job.text = text;
    }, error => {
      job.status = "error";
      job.text = String(error?.message ?? error);
    });
    return id;
  }

  async function collect(ids, timeoutMs = 30_000) {
    const jobs = ids.map(id => table.get(id) ?? { id, status: "error", text: "Unknown job" });
    const pending = jobs.filter(job => job.status === "running");
    if (pending.length && timeoutMs > 0) {
      let timer;
      try {
        await Promise.race([
          Promise.all(pending.map(job => job.promise)),
          new Promise(resolve => { timer = setTimeout(resolve, Math.min(timeoutMs, 2_147_483_647)); }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    }
    return jobs.map(({ id, status, text }) => ({ id, status, text }));
  }

  return { submit, collect };
}
