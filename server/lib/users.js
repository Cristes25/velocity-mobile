'use strict';
/**
 * User directory for the demonstration server, persisted to server/data/users.json
 * (git-ignored). Only scrypt hashes are stored, never passwords.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ORG = /^[a-z0-9][a-z0-9-]{1,31}$/;

function writeAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/**
 * @param {{ file?: string | null, users?: object[] }} options
 *   `users` lets tests inject an in-memory directory.
 */
function createUserDirectory({ file = null, users = null } = {}) {
  let list = users ? [...users] : [];
  if (!users && file && fs.existsSync(file)) list = JSON.parse(fs.readFileSync(file, 'utf8')).users || [];
  return {
    findByUsername(username) {
      return list.find((u) => u.username === username) || null;
    },
    findById(id) {
      return list.find((u) => u.id === id) || null;
    },
    list() {
      return list.map(({ id, username, displayName, orgId, createdAt }) => ({ id, username, displayName, orgId, createdAt }));
    },
    add({ username, displayName, orgId, password }) {
      if (!ORG.test(orgId)) throw new Error('Organización no válida.');
      if (list.some((u) => u.username === username)) throw new Error('El usuario ya existe.');
      const user = { id: crypto.randomUUID(), username, displayName, orgId, password, createdAt: new Date().toISOString() };
      list.push(user);
      if (file) writeAtomic(file, { users: list });
      return user;
    },
    setPassword(username, password) {
      const user = list.find((u) => u.username === username);
      if (!user) throw new Error('El usuario no existe.');
      user.password = password;
      if (file) writeAtomic(file, { users: list });
    },
  };
}

module.exports = { createUserDirectory, ORG };
