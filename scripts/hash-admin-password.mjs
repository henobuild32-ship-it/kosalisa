import { randomBytes, scryptSync } from "node:crypto";

const stdin = process.stdin;
const stdout = process.stdout;

if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
  console.error("Ouvrez un terminal interactif pour saisir le mot de passe sans l'afficher.");
  process.exit(1);
}

const passwordBytes = [];
let finished = false;

function restoreTerminal() {
  stdin.setRawMode(false);
  stdin.pause();
}

function finish(code) {
  if (finished) return;
  finished = true;
  restoreTerminal();
  stdout.write("\n");
  process.exit(code);
}

stdout.write("Nouveau mot de passe admin (14 caractères minimum) : ");
stdin.setRawMode(true);
stdin.resume();

stdin.on("data", (chunk) => {
  for (const byte of chunk) {
    if (byte === 3) {
      passwordBytes.fill(0);
      stdout.write("\nSaisie annulée.\n");
      finish(1);
      return;
    }

    if (byte === 10 || byte === 13) {
      const password = Buffer.from(passwordBytes);
      passwordBytes.fill(0);

      if (password.length < 14) {
        password.fill(0);
        stdout.write("Le mot de passe doit contenir au moins 14 caractères.\n");
        finish(1);
        return;
      }

      const salt = randomBytes(16).toString("hex");
      const hash = scryptSync(password, salt, 64, { N: 16_384, r: 8, p: 1 }).toString("hex");
      password.fill(0);
      stdout.write(`ADMIN_PASSWORD_HASH=scrypt.${salt}.${hash}\n`);
      finish(0);
      return;
    }

    if (byte === 8 || byte === 127) {
      if (passwordBytes.length > 0) {
        passwordBytes.pop();
        stdout.write("\b \b");
      }
      continue;
    }

    if (byte >= 32 && byte <= 126) {
      passwordBytes.push(byte);
      stdout.write("•");
    }
  }
});
