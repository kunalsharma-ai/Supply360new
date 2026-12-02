import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

/**
 * Reads a secret from the environment variable `name`, or, when it is unset and stdin is a terminal
 * (`docker compose exec -it …`), asks for it twice without echoing it. Returns null when neither is possible.
 */
export async function readSecret(name: string, prompt: string): Promise<string | null> {
  const fromEnv = process.env[name];
  if (fromEnv) return fromEnv;
  if (!process.stdin.isTTY) return null;
  const first = await ask(`${prompt}: `);
  const second = await ask('Type it again: ');
  if (first !== second) {
    console.error('The two entries differ. Nothing was changed.');
    process.exit(1);
  }
  return first;
}

function ask(question: string): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}
