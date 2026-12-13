import { randomBytes, scryptSync } from 'node:crypto';

let password = '';
for await (const chunk of process.stdin.setEncoding('utf8')) password += chunk;
password = password.replace(/\r?\n$/, '');
if (password.length < 12 || password.length > 128) {
  console.error('Introduce por stdin una contraseña de entre 12 y 128 caracteres.');
  process.exitCode = 1;
} else {
  const salt = randomBytes(16).toString('hex');
  console.log(salt + ':' + scryptSync(password, salt, 64).toString('hex'));
}
