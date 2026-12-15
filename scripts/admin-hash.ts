/**
 * npm run admin:hash -- person@example.org
 *
 * Asks for a password (not echoed) and prints the `email:hash` entry to add
 * to ADMIN_USERS. The password itself is never stored anywhere.
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";

import { hashPassword } from "../src/lib/admin/auth";

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !email.includes("@")) {
  console.error("Usage: npm run admin:hash -- person@example.org");
  process.exit(1);
}

let muted = false;
const output = new Writable({
  write(chunk, _encoding, callback) {
    if (!muted) process.stdout.write(chunk);
    callback();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: true });

rl.question(`Password for ${email} (12+ characters): `, (password) => {
  rl.close();
  process.stdout.write("\n");
  if (password.length < 12) {
    console.error("Use at least 12 characters. A passphrase of a few words is ideal.");
    process.exit(1);
  }
  console.log(
    `\nAdd this to ADMIN_USERS (comma-separate several people):\n\n${email}:${hashPassword(password)}\n`,
  );
});
muted = true;
