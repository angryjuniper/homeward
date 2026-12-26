// Pairs with the TV using the PIN it displays, then stores the token in data/auth.json.
import { randomUUID } from 'node:crypto';
import readline from 'node:readline/promises';
import { AUTH_FILE, loadConfig, readAuth, writeAuth } from './config.js';
import { SmartCast } from './smartcast.js';

try {
  const config = loadConfig();
  const tv = new SmartCast({ ...config.tv, timeoutMs: 10_000 });
  // Kept between pairings so that pairing again replaces the old entry on the TV.
  const deviceId = readAuth()?.deviceId ?? `homeward-${randomUUID()}`;
  const challenge = await tv.startPairing(deviceId, 'Homeward');
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  const pin = (await prompt.question('PIN shown on the TV: ')).trim();
  prompt.close();
  writeAuth({ deviceId, authToken: await tv.finishPairing(challenge, pin) });
  tv.close();
  console.log(`Paired. Token saved to ${AUTH_FILE}`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
