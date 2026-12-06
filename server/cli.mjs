#!/usr/bin/env node
// Admin command line (#48, #49):
//   node server/cli.mjs set-password <username>   create the owner account or reset its password
//   node server/cli.mjs backup                    write a backup to the backups folder (nightly timer)
//   node server/cli.mjs publish                   rebuild the site and switch to the new release
import { createInterface } from 'node:readline';
import { createBackup } from './backup.mjs';
import { setPassword } from './auth.mjs';
import { loadConfig } from './config.mjs';
import { createPublisher } from './publish.mjs';

const config = loadConfig();
const [command, username] = process.argv.slice(2);

/** Reads a line from the terminal without echoing it. */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (text) => { if (text.includes(question)) process.stdout.write(text); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

if (command === 'set-password') {
  if (!username) { console.error('Cách dùng: node server/cli.mjs set-password <tên-đăng-nhập>'); process.exit(1); }
  let password = process.env.CMS_PASSWORD;
  if (!password) {
    password = await askHidden('Mật khẩu mới (ít nhất 10 ký tự): ');
    if ((await askHidden('Nhập lại mật khẩu: ')) !== password) { console.error('Hai lần nhập không khớp.'); process.exit(1); }
  }
  try {
    await setPassword(config.stateDir, username, password);
    console.log(`Đã lưu mật khẩu cho “${username}”.`);
  } catch (error) { console.error(error.message); process.exit(1); }
} else if (command === 'backup') {
  console.log(await createBackup({ root: config.root, backupsDir: config.backupsDir, keep: config.keepBackups }));
} else if (command === 'publish') {
  const publisher = createPublisher({ ...config, log: console.log });
  await publisher.request('lệnh publish');
  if (publisher.state.status !== 'ok') { console.error(publisher.state.error); process.exit(1); }
} else {
  console.error('Lệnh: set-password <tên> | backup | publish');
  process.exit(1);
}
