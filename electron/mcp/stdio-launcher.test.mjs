import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmod, mkdir, mkdtemp, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import {
  createStartupNewlineFilter,
  removeProfile,
} from './stdio-launcher.mjs';

async function filtered(chunks) {
  const output = [];
  for await (const chunk of Readable.from(chunks).pipe(
    createStartupNewlineFilter(),
  )) {
    output.push(chunk);
  }
  return Buffer.concat(output).toString('utf8');
}

describe('Electron startup newline filter', () => {
  const reply = '{"jsonrpc":"2.0","id":1,"result":{}}\n';

  it('removes exactly one CRLF even when split across pipe chunks', async () => {
    expect(await filtered([Buffer.from('\r'), Buffer.from('\n' + reply)])).toBe(
      reply,
    );
  });

  it('keeps protocol messages arriving with the startup prefix', async () => {
    expect(await filtered([Buffer.from('\r\n' + reply + reply)])).toBe(
      reply + reply,
    );
  });

  it('preserves output when there is no startup newline', async () => {
    expect(
      await filtered([Buffer.from(reply[0]), Buffer.from(reply.slice(1))]),
    ).toBe(reply);
  });

  it('preserves later blank lines and non-protocol output for strict client validation', async () => {
    expect(await filtered([Buffer.from('\r\n\r\ninvalid\n' + reply)])).toBe(
      '\r\ninvalid\n' + reply,
    );
  });

  it('does not discard an incomplete prefix at EOF', async () => {
    expect(await filtered([Buffer.from('\r')])).toBe('\r');
  });
});

describe('private profile removal', () => {
  it('gives up promptly on a locked nested directory, then removes it once released', async () => {
    const profile = await mkdtemp(path.join(tmpdir(), 'neanes-profile-'));
    const locked = path.join(profile, 'Default', 'Cache', 'Data');
    await mkdir(locked, { recursive: true });
    await writeFile(path.join(locked, 'entry'), '');
    // Windows refuses to remove the working directory of a live process. Other
    // platforms refuse to remove entries of a read-only directory.
    let holder;
    if (process.platform === 'win32') {
      holder = spawn(
        process.execPath,
        ['--eval', "process.stdout.write('ready'); process.stdin.resume();"],
        { cwd: locked, stdio: ['pipe', 'pipe', 'inherit'] },
      );
      await once(holder.stdout, 'data');
    } else {
      await chmod(locked, 0o555);
    }
    try {
      // The retry option of rm needs minutes here, even with this short delay.
      await expect(removeProfile(profile, { retryDelay: 5 })).rejects.toThrow();
    } finally {
      if (holder) {
        holder.stdin.end();
        await once(holder, 'close');
      } else {
        await chmod(locked, 0o755);
      }
    }
    await removeProfile(profile);
    await expect(stat(profile)).rejects.toMatchObject({ code: 'ENOENT' });
  }, 15_000);
});
