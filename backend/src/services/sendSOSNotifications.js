
const path = require('path');
const https = require('https');
const {
  getApps,
  initializeApp,
  cert
} = require('firebase-admin/app');

const {
  getMessaging
} = require('firebase-admin/messaging');
// -------------------- TWILIO HELPER --------------------

function postForm(url, form, username, password) {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams(form).toString();
    const parsed = new URL(url);

    const req = https.request({
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(
          `${username}:${password}`
        ).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
      },
    }, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(data);
        } else {
          reject(
            new Error(`Twilio SMS failed (${res.statusCode}): ${data.slice(0, 300)}`)
          );
        }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

// -------------------- PHONE NORMALIZATION --------------------

const normalizeIndianPhone = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');

  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+${digits}`;
  }

  if (String(phone || '').startsWith('+')) {
    return String(phone);
  }

  return null;
};

// -------------------- SEND GUARDIAN SMS --------------------

async function sendGuardianSms({
  guardians = [],
  userName,
  trackingUrl
}) {
  const guardianList = Array.isArray(guardians) ? guardians : [];

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;

  if (!sid || !token || !from) {
    return {
      attempted: 0,
      sent: 0,
      skipped: guardianList.length,
      reason: 'Twilio is not configured'
    };
  }

  const eligible = guardianList
    .map((guardian) => ({
      guardian,
      to: normalizeIndianPhone(guardian.guardianPhone)
    }))
    .filter((item) => item.to);

  const results = await Promise.allSettled(
    eligible.map(({ to }) =>
      postForm(
        `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
        {
          To: to,
          From: from,
          Body: 'PinkAlert SOS: An emergency has been activated. Please check your email for the live location.'
        },
        sid,
        token
      )
    )
  );

  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      console.error(
        `SMS failed for ${eligible[index].to}:`,
        result.reason?.message
      );
    }
  });

  return {
    attempted: eligible.length,
    sent: results.filter((r) => r.status === 'fulfilled').length,
    skipped: guardianList.length - eligible.length
  };
}

// -------------------- SEND GUARDIAN PUSH --------------------


async function sendGuardianPush({
  guardians = [],
  userName,
  trackingUrl
}) {
  const guardianList = Array.isArray(guardians) ? guardians : [];

  const tokens = [
    ...new Set(
      guardianList.flatMap((guardian) =>
        Array.isArray(guardian.fcmTokens)
          ? guardian.fcmTokens
          : []
      ).filter(Boolean)
    )
  ];

  if (tokens.length === 0) {
    return {
      attempted: 0,
      sent: 0,
      reason: 'No guardian FCM device tokens registered'
    };
  }

  try {
    const {
      getApps,
      initializeApp,
      cert
    } = require('firebase-admin/app');

    const {
      getMessaging
    } = require('firebase-admin/messaging');

    if (getApps().length === 0) {
      const serviceAccount = require(
        path.resolve(__dirname, '../../firebase-service-account.json')
      );

      initializeApp({
        credential: cert(serviceAccount)
      });
    }

    const messaging = getMessaging();

    const results = await Promise.allSettled(
      tokens.map((token) =>
        messaging.send({
          token,
          notification: {
            title: '🚨 PinkAlert SOS',
            body: `${userName || 'A PinkAlert user'} has activated SOS. Open your PinkAlert email to view the live location.`
          },
          data: {
            type: 'SOS',
            trackingUrl: String(trackingUrl || '')
          },
          android: {
            priority: 'high',
            notification: {
              channelId: 'pinkalert_emergency',
              sound: 'default'
            }
          },
          apns: {
            payload: {
              aps: {
                sound: 'default'
              }
            }
          }
        })
      )
    );

    const sent = results.filter(
      (result) => result.status === 'fulfilled'
    ).length;

    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        console.error(
          `Push failed for device ${index + 1}:`,
          result.reason?.message
        );
      } else {
        console.log(`Push sent successfully to device ${index + 1}`);
      }
    });

    console.log('Firebase push results:', {
      attempted: tokens.length,
      sent,
      failed: tokens.length - sent
    });

    return {
      attempted: tokens.length,
      sent,
      failed: tokens.length - sent
    };

  } catch (error) {
    console.error(
      'Guardian push notification failed:',
      error.stack || error
    );

    return {
      attempted: tokens.length,
      sent: 0,
      reason: error.message
    };
  }
}


// -------------------- EXPORTS --------------------

module.exports = {
  sendGuardianSms,
  sendGuardianPush
};
