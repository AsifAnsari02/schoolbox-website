import { handler } from '../netlify/functions/toggle-helpful.mjs';
import { toVercelHandler } from './_adapter.js';

export const config = { api: { bodyParser: false } };
export default toVercelHandler(handler);
