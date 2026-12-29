import { handler } from '../netlify/functions/public-config.mjs';
import { toVercelHandler } from './_adapter.js';

export default toVercelHandler(handler);
