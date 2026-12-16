// Isolated, local walkthrough preview. No production host, token or database is inherited.
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
if (process.env.NODE_ENV === "production") throw Error("Demo unavailable in production.");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const env = {
  ...process.env,
  NODE_ENV: "development",
  MONGODB_URI: "mongodb://127.0.0.1:27017/hotel_arrival_preview",
  JWT_SECRET: randomBytes(32).toString("hex"),
  ENABLE_GUEST_DEMO: "true",
  PORT: "5307",
  CLIENT_ORIGIN: "http://127.0.0.1:4307",
  VITE_SERVER_URL: "http://127.0.0.1:5307",
  VITE_ARRIVAL_DEMO: "true",
};
const start = (args, cwd = root) =>
  spawn(process.execPath, args, { cwd, env, stdio: "inherit", windowsHide: true });
const [code] = await once(start(["server/src/setupGuest.js", "--demo"]), "exit");
if (code !== 0) process.exit(code || 1);
const server = start(["server/src/index.js"]);
const client = start(
  ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "4307", "--strictPort"],
  root + "client",
);
const stop = () => {
  server.kill();
  client.kill();
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
await Promise.race([once(server, "exit"), once(client, "exit")]);
stop();
