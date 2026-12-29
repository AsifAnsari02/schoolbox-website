import { handler } from '../netlify/functions/site-stats.mjs';
import { toVercelHandler } from './_adapter.js';

export default toVercelHandler(handler);
