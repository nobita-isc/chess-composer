/**
 * What runs on Railway. Nothing is deployed by this file alone: see docs/conventions/deployment/production.md.
 *   npm run railway -- plan    shows the changes
 *   npm run railway -- apply   makes them; what is not named here is deleted
 * A merge into main that changes the app deploys by itself, after the tests on GitHub (checkSuites: "Wait for CI").
 */
import { bucket, defineRailway, github, postgres, preserve, project, ref, service, volume } from "railway/iac";

const UPLOADS = "/data";

export default defineRailway(() => {
  const db = postgres("postgres");
  const uploads = volume("uploads", { sizeMB: 5000, region: "asia-southeast1-eqsg3a" }); // 5000: Hobby plan limit
  // Private. The region cannot be changed later. Browsers read and upload with links the server signs.
  const files = bucket("files", {
    region: "sin",
    corsRules: [{ origins: ["https://chess.sotatek.app"], methods: ["GET", "HEAD", "PUT"], maxAgeSeconds: 3600 }],
    expiryRules: [{ prefix: "incoming/", days: 1 }], // uploads that were never finished
  });

  // A copy of every file: buckets have no backups. The server fills it once a day.
  const filesBackup = bucket("files-backup", { region: "sin" });

  const storage = {
    S3_ENDPOINT: ref(files, "ENDPOINT"),
    S3_REGION: ref(files, "REGION"),
    S3_BUCKET: ref(files, "BUCKET"),
    S3_ACCESS_KEY: ref(files, "ACCESS_KEY_ID"),
    S3_SECRET_KEY: ref(files, "SECRET_ACCESS_KEY"),
    S3_BACKUP_ENDPOINT: ref(filesBackup, "ENDPOINT"),
    S3_BACKUP_REGION: ref(filesBackup, "REGION"),
    S3_BACKUP_BUCKET: ref(filesBackup, "BUCKET"),
    S3_BACKUP_ACCESS_KEY: ref(filesBackup, "ACCESS_KEY_ID"),
    S3_BACKUP_SECRET_KEY: ref(filesBackup, "SECRET_ACCESS_KEY"),
  };
  const source = github("nobita-isc/chess-composer", { branch: "main", checkSuites: true });
  const draining = { RAILWAY_DEPLOYMENT_DRAINING_SECONDS: "10" }; // default 0 would cut running uploads on a deploy

  // The server. No public address: web passes requests on over the private network.
  const api = service("api", {
    source,
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "docker/api.Dockerfile",
      watchPatterns: ["/packages/server/**", "/docker/api.Dockerfile", "/.dockerignore", "/package.json", "/package-lock.json"],
    },
    healthcheck: "/health",
    replicas: 1, // sign-in limits and the blocked puzzles are in its memory
    env: {
      PORT: "3001",
      DATABASE_URL: db.env.DATABASE_URL,
      FILE_STORE: "bucket",
      ...storage,
      ...draining,
      JWT_SECRET: { generator: "${{secret(64)}}", isSealed: true },
      ADMIN_PASSWORD: preserve(), // set by hand, never in this file; needed only for a new database
    },
  });

  // The pages. Passes /api, /uploads and /health on to api.
  const web = service("web", {
    source,
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "docker/web.Dockerfile",
      watchPatterns: ["/packages/client/**", "/docker/web.Dockerfile", "/docker/Caddyfile", "/.dockerignore", "/package.json", "/package-lock.json"],
    },
    healthcheck: "/",
    replicas: 1,
    env: {
      PORT: "8080", // the domain points to it
      API_UPSTREAM: "api.railway.internal:3001",
      // Not used any more. They stay for a few days, so that the version before the two services can run again.
      DATABASE_URL: db.env.DATABASE_URL, // private network
      FILE_STORE: "bucket",
      UPLOADS_DIR: UPLOADS, // the files as they were before they moved to the bucket
      ...storage,
      ...draining,
      JWT_SECRET: { generator: "${{secret(64)}}", isSealed: true },
      ADMIN_PASSWORD: preserve(), // set by hand, never in this file
    },
  });

  return project("chess-composer", { resources: [db, uploads, files, filesBackup, api, web] });
});
