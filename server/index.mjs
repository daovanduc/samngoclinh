// Starts the admin: `node server/index.mjs` (systemd runs this on the VPS, see deploy/).
import { createAdmin } from './app.mjs';
import { loadConfig } from './config.mjs';

const config = loadConfig();
const admin = await createAdmin(config);
admin.server.listen(config.port, config.host, () => {
  console.log(`admin: listening on http://${config.host}:${config.port}/admin/ (content: ${config.root})`);
  // Make sure there is a live release after a fresh install.
  if (!admin.publisher.state.release && config.autoPublish) admin.publisher.request('bản đầu tiên');
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, async () => {
    admin.server.close();
    await admin.publisher.idle(); // never leave a half-switched release behind
    process.exit(0);
  });
}
