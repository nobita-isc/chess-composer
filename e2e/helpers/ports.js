/** Ports of the browser tests: not those of the dev servers, so both can run at the same time. */
export const CLIENT_PORT = Number(process.env.E2E_CLIENT_PORT) || 3200
export const API_PORT = Number(process.env.E2E_API_PORT) || 3201
export const API_BASE = `http://localhost:${API_PORT}/api`
