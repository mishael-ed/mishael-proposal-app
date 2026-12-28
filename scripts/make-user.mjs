// Prints one account entry for APP_USERS. The password is read from PASSWORD so it isn't
// stored in shell history as an argument.
// Usage: PASSWORD='...' node scripts/make-user.mjs email@company.com "Full Name" salesperson|manager
import { randomBytes, scryptSync } from "node:crypto";

export function makeUser(email, name, role, password) {
  const salt = randomBytes(16);
  return { email: email.toLowerCase(), name, role, hash: `scrypt:${salt.toString("hex")}:${scryptSync(password, salt, 64).toString("hex")}` };
}

if (process.argv[1]?.endsWith("make-user.mjs")) {
  const [email, name, role] = process.argv.slice(2);
  if (!email || !name || !["salesperson", "manager"].includes(role) || !process.env.PASSWORD) {
    console.error('Usage: PASSWORD=... node scripts/make-user.mjs <email> "<name>" salesperson|manager');
    process.exit(1);
  }
  console.log(JSON.stringify(makeUser(email, name, role, process.env.PASSWORD)));
}
