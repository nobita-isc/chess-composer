/** Copies the development database for the browser tests. Runs right before their server starts. */
import { seedTestDb } from '../../packages/server/test-utils/seed-test-db.js'

seedTestDb()
