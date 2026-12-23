// Tells every phone with notifications on to look at the new wallpaper list.
// Wallique itself then works out what is new there and shows it.
const { createSign } = require('crypto');

const TOKENS = 'https://oauth2.googleapis.com/token';

async function post(url, headers, body) {
  const response = await fetch(url, { method: 'POST', headers, body });
  const text = await response.text();
  if (!response.ok) throw new Error(`Google answered ${response.status}: ${text}`);
  return JSON.parse(text);
}

async function main() {
  if (!process.env.FIREBASE_KEY) throw new Error('The secret FIREBASE_KEY is missing.');
  let key;
  try {
    key = JSON.parse(process.env.FIREBASE_KEY);
  } catch (_) {
    throw new Error('FIREBASE_KEY is not the whole content of the key file.');
  }

  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const claim = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iss: key.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: TOKENS,
    iat: now,
    exp: now + 600,
  })}`;
  const signature = createSign('RSA-SHA256').update(claim).sign(key.private_key, 'base64url');
  const { access_token } = await post(
    TOKENS,
    { 'Content-Type': 'application/x-www-form-urlencoded' },
    new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${claim}.${signature}`,
    }).toString()
  );

  await post(
    `https://fcm.googleapis.com/v1/projects/${key.project_id}/messages:send`,
    { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
    JSON.stringify({
      message: {
        topic: 'new_wallpapers',
        data: { version: process.env.GITHUB_SHA },
        // phones that are off get it when they are back within three days
        android: { priority: 'HIGH', ttl: '259200s', collapse_key: 'new_wallpapers' },
      },
    })
  );
  console.log('Sent.');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
