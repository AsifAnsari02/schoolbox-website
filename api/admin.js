import { handler } from '../netlify/functions/admin-api.mjs';
import { toVercelHandler } from './_adapter.js';

export const config = { api: { bodyParser: false } };
export default toVercelHandler(handler);
