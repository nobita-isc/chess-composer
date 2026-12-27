/**
 * What runs on Railway. Nothing is deployed by this file alone: see docs/conventions/deployment/production.md.
 *   npm run railway -- plan    shows the changes
 *   npm run railway -- apply   makes them; what is not named here is deleted
 * No GitHub source on purpose: a merge must not deploy by itself. Deploy with `npm run railway -- deploy`.
 */
import { defineRailway, postgres, preserve, project, service, volume } from "railway/iac";

const UPLOADS = "/data";

export default defineRailway(() => {
  const db = postgres("postgres");
  const uploads = volume("uploads", { sizeMB: 5000, region: "asia-southeast1-eqsg3a" }); // 5000: Hobby plan limit

  const web = service("web", {
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    healthcheck: "/health",
    replicas: 1, // a volume belongs to one instance
    volumeMounts: { [UPLOADS]: uploads },
    env: {
      DATABASE_URL: db.env.DATABASE_URL, // private network
      UPLOADS_DIR: UPLOADS,
      RAILWAY_DEPLOYMENT_DRAINING_SECONDS: "10", // default 0 would cut running uploads on a deploy
      JWT_SECRET: { generator: "${{secret(64)}}", isSealed: true },
      ADMIN_PASSWORD: preserve(), // set by hand, never in this file
    },
  });

  return project("chess-composer", { resources: [db, uploads, web] });
});
