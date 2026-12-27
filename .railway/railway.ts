/**
 * What runs on Railway. Nothing is deployed by this file alone: see docs/conventions/deployment/production.md.
 *   npm run railway -- plan    shows the changes
 *   npm run railway -- apply   makes them; what is not named here is deleted
 * A merge into main that changes the app deploys by itself, after the tests on GitHub: "Wait for CI" must stay on in
 * the settings of web. It cannot be set here.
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

  const web = service("web", {
    source: github("nobita-isc/chess-composer", { branch: "main" }),
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "Dockerfile",
      watchPatterns: ["/packages/**", "/Dockerfile", "/.dockerignore", "/package.json", "/package-lock.json"], // what the image is made of
    },
    healthcheck: "/health",
    replicas: 1, // a volume belongs to one instance
    volumeMounts: { [UPLOADS]: uploads },
    env: {
      DATABASE_URL: db.env.DATABASE_URL, // private network
      UPLOADS_DIR: UPLOADS,
      S3_ENDPOINT: ref(files, "ENDPOINT"),
      S3_REGION: ref(files, "REGION"),
      S3_BUCKET: ref(files, "BUCKET"),
      S3_ACCESS_KEY: ref(files, "ACCESS_KEY_ID"),
      S3_SECRET_KEY: ref(files, "SECRET_ACCESS_KEY"),
      RAILWAY_DEPLOYMENT_DRAINING_SECONDS: "10", // default 0 would cut running uploads on a deploy
      JWT_SECRET: { generator: "${{secret(64)}}", isSealed: true },
      ADMIN_PASSWORD: preserve(), // set by hand, never in this file
    },
  });

  return project("chess-composer", { resources: [db, uploads, files, web] });
});
