'use strict';
/**
 * Velocity demo server — user administration (run on the server computer only).
 *
 *   npm run users -- add <usuario> <organización> ["Nombre visible"]
 *   npm run users -- passwd <usuario>
 *   npm run users -- list
 *
 * Passwords are read from a hidden prompt (never from command-line arguments,
 * which end up in shell history) and stored only as scrypt hashes in
 * server/data/users.json (git-ignored).
 */
const path = require('node:path');
const readline = require('node:readline');

const { hashPassword, validateNewPassword, validateUsername } = require('./lib/auth');
const { createUserDirectory } = require('./lib/users');

const USERS_FILE = path.join(__dirname, 'data', 'users.json');

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = (s) => {
      if (!muted) process.stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function readNewPassword() {
  const first = await askHidden('Contraseña (mín. 10 caracteres): ');
  const problem = validateNewPassword(first);
  if (problem) throw new Error(problem);
  const second = await askHidden('Repita la contraseña: ');
  if (first !== second) throw new Error('Las contraseñas no coinciden.');
  return first;
}

async function main() {
  const [command, username, orgId, displayName] = process.argv.slice(2);
  const directory = createUserDirectory({ file: USERS_FILE });

  if (command === 'list') {
    const users = directory.list();
    if (users.length === 0) console.log('No hay usuarios.');
    for (const u of users) console.log(`${u.username}\t${u.orgId}\t${u.displayName}\t${u.createdAt}`);
    return;
  }
  if (command === 'add') {
    const name = String(username || '').toLowerCase();
    if (!validateUsername(name)) throw new Error('Usuario no válido: 3–32 caracteres a-z, 0-9, punto, guion o guion bajo.');
    if (!orgId) throw new Error('Indique la organización (por ejemplo: demo).');
    const password = await hashPassword(await readNewPassword());
    const user = directory.add({ username: name, orgId, displayName: displayName || name, password });
    console.log(`Usuario ${user.username} creado en la organización ${user.orgId}.`);
    return;
  }
  if (command === 'passwd') {
    const name = String(username || '').toLowerCase();
    if (!directory.findByUsername(name)) throw new Error('El usuario no existe.');
    directory.setPassword(name, await hashPassword(await readNewPassword()));
    console.log('Contraseña actualizada. Las sesiones existentes siguen vigentes hasta expirar.');
    return;
  }
  console.log('Uso: npm run users -- add <usuario> <organización> ["Nombre"] | passwd <usuario> | list');
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
