import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

export function createStartupNewlineFilter() {
  let prefix = Buffer.alloc(0);
  let started = false;
  return new Transform({
    transform(chunk, _encoding, callback) {
      if (started) {
        callback(null, chunk);
        return;
      }
      const data = Buffer.concat([prefix, chunk]);
      if (data.length === 1 && data[0] === 13) {
        prefix = data;
        callback();
        return;
      }
      prefix = Buffer.alloc(0);
      started = true;
      callback(
        null,
        data[0] === 13 && data[1] === 10 ? data.subarray(2) : data,
      );
    },
    flush(callback) {
      callback(null, prefix);
    },
  });
}

// Opt-in, because MCP clients may show anything on stderr as a problem. The
// worker inherits the variable and reports its own stages in the same format.
function traceShutdown(stage) {
  if (process.env.NEANES_MCP_TRACE_SHUTDOWN === '1') {
    console.error(
      `[mcp-shutdown ${new Date().toISOString()}] launcher: ${stage}`,
    );
  }
}

// Retry the whole removal here instead of using the maxRetries option of rm.
// Node applies that option again at every directory level, so one locked file
// a few levels down multiplies the attempts and can block exit for many minutes.
export async function removeProfile(
  directory,
  { attempts = 11, retryDelay = 100 } = {},
) {
  for (let attempt = 1; ; attempt++) {
    try {
      await rm(directory, { recursive: true, force: true });
      return;
    } catch (error) {
      traceShutdown(`profile removal attempt ${attempt}: ${error.message}`);
      if (attempt >= attempts) {
        throw error;
      }
      await delay(attempt * retryDelay);
    }
  }
}

async function launch() {
  const privateProfile = await mkdtemp(path.join(tmpdir(), 'neanes-mcp-'));
  const env = { ...process.env, NEANES_MCP_USER_DATA_DIR: privateProfile };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(process.execPath, process.argv.slice(2), {
    env,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const stop = () => child.kill();
  child.once('error', (error) => {
    console.error(error);
    process.exitCode = 1;
  });
  child.stdin.on('error', (error) => {
    if (error.code !== 'EPIPE') {
      console.error(error);
    }
    stop();
  });
  process.stdout.once('error', stop);
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  process.stdin.once('end', () => traceShutdown('stdin ended'));
  child.stdin.once('close', () => traceShutdown('worker stdin closed'));
  child.once('exit', (code, signal) =>
    traceShutdown(`worker exited (code ${code}, signal ${signal})`),
  );
  process.once('exit', (code) => traceShutdown(`exiting (code ${code})`));
  process.stdin.pipe(child.stdin);
  // Electron emits this CRLF in native Windows startup, before app code runs.
  // Remove only that one prefix; all subsequent bytes stay visible to clients.
  const output =
    process.platform === 'win32'
      ? child.stdout.pipe(createStartupNewlineFilter())
      : child.stdout;
  output.pipe(process.stdout);
  const code = await new Promise((resolve) => child.once('close', resolve));
  traceShutdown('worker stdio closed');
  try {
    process.stdin.unpipe(child.stdin);
    process.stdin.pause();
    process.exitCode = code ?? 1;
  } finally {
    // Chromium keeps profile files open beyond BrowserWindow.destroy(). Remove
    // the directory only after the worker process and its stdio have closed.
    // A leftover temporary directory must not keep the client waiting or turn a
    // clean worker exit into a failure.
    try {
      await removeProfile(privateProfile);
      traceShutdown('profile removed');
    } catch (error) {
      console.error('Could not remove the private MCP profile', error);
    }
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await launch();
}
