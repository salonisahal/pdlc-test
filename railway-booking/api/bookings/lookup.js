import { audit } from '../../lib/audit.js';
import { allowMethods, readJsonBody, sendJson, withErrors } from '../../lib/http.js';
import { authoriseBooking, bookingView } from '../../lib/manage.js';
import { validateManage } from '../../lib/validate.js';

// POST /api/bookings/lookup {pnr, manageToken}
export default withErrors('lookup', async (req, res) => {
  if (!allowMethods(req, res, ['POST'])) return;
  const input = validateManage(readJsonBody(req));
  const bookingId = await authoriseBooking(req, input);
  await audit('booking_viewed', input.pnr, req);
  sendJson(res, 200, { booking: await bookingView(bookingId) });
});
