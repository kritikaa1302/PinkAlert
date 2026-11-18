const transporter = require('./emailTransport');
const escapeHtml = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const sendSOSEmail = async ({ guardians, userName, lat, lon, accuracy, trackingUrl }) => {
  const recipients = guardians.filter((g) => g.guardianEmail);
  if (!recipients.length) return { sent: 0, failed: 0, sentTo: [] };
  const hasLocation = Number.isFinite(lat) && Number.isFinite(lon);
  const mapsLink = hasLocation ? `https://www.google.com/maps?q=${lat},${lon}` : null;
  const time = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const results = await Promise.allSettled(recipients.map((g) => transporter.sendMail({
    from: `"PinkAlert SOS" <${process.env.EMAIL_USER}>`, to: g.guardianEmail,
    subject: `🚨 SOS ALERT: ${userName} needs help`, priority: 'high',
    headers: { 'X-Priority': '1', Importance: 'high' },
    text: `SOS ALERT: ${userName} triggered an emergency at ${time}.\nLIVE TRACKING: ${trackingUrl}\nInitial location: ${mapsLink || 'Unavailable'}\nIf urgent, call 112.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:500px;margin:auto;border:2px solid #dc2626;border-radius:14px;padding:22px"><h2 style="color:#dc2626">🚨 PinkAlert Emergency</h2><p>Hi ${escapeHtml(g.guardianName)},</p><p><strong>${escapeHtml(userName)}</strong> has activated SOS.</p><p>Time: ${time}</p><a href="${trackingUrl}" style="display:inline-block;background:#8B4A6A;color:#fff;padding:14px 20px;border-radius:9px;text-decoration:none;font-weight:bold">📍 Track Live Location</a><p style="font-size:13px;color:#555">This link updates while the SOS is active. It becomes inactive when SOS is resolved.</p>${hasLocation ? `<p><a href="${mapsLink}">Open initial location in Google Maps</a><br>Coordinates: ${lat.toFixed(5)}, ${lon.toFixed(5)}${Number.isFinite(accuracy) ? ` (±${Math.round(accuracy)} m)` : ''}</p>` : ''}<p>Please call them immediately. Emergency number: 112.</p></div>`
  })));
  results.forEach((r, i) => { if (r.status === 'rejected') console.error(`SOS email to ${recipients[i].guardianEmail} failed:`, r.reason?.message); });
  const sentTo = recipients.filter((_, i) => results[i].status === 'fulfilled').map((g) => g._id);
  return { sent: sentTo.length, failed: results.length - sentTo.length, sentTo };
};
module.exports = sendSOSEmail;
