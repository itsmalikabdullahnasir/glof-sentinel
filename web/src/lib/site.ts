/** Public address. Vercel sets the variable while it builds. */
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE = host ? `https://${host}` : "http://localhost:3456";
