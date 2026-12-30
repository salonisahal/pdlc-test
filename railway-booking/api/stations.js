import { getSql } from '../lib/db.js';
import { allowMethods, sendJson, withErrors } from '../lib/http.js';

export default withErrors('stations', async (req, res) => {
  if (!allowMethods(req, res, ['GET'])) return;
  const rows = await getSql().query('SELECT code, name, city FROM stations ORDER BY city, name LIMIT 500');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ stations: rows }));
});
