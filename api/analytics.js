import { handler } from '../netlify/functions/track-event.mjs';
import { toVercelHandler } from './_adapter.js';

export const config = { api: { bodyParser: false } };
export default toVercelHandler(handler);
