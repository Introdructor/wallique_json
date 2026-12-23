// Sends what the admin app asks for to every phone with notifications on.
// For new wallpapers, Wallique itself works out what is new and shows it. News
// brings its own words: { kind: 'news', id, title, text, opens, category, update }.
const { createSign } = require('crypto');
const { readFileSync } = require('fs');

const TOKENS = 'https://oauth2.googleapis.com/token';

async function post(url, headers, body) {
  const response = await fetch(url, { method: 'POST', headers, body });
  const text = await response.text();
  if (!response.ok) throw new Error(`Google answered ${response.status}: ${text}`);
  return JSON.parse(text);
}

function message() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const asked = event.client_payload || {};
  const data = { version: process.env.GITHUB_SHA };
  if (asked.kind === 'news') {
    data.kind = 'news';
    for (const name of ['id', 'title', 'text', 'opens', 'category', 'update']) {
      if (asked[name]) data[name] = String(asked[name]).slice(0, 300);
    }
    if (!data.id || !data.title || !data.text) throw new Error('The message has no words.');
  }
  return {
    topic: 'new_wallpapers',
    data,
    android: {
      priority: 'HIGH',
      ttl: '259200s', // phones that are off get it when they are back within three days
      // only the newest list matters, but every piece of news does
      ...(data.kind ? {} : { collapse_key: 'new_wallpapers' }),
    },
  };
}

async function main() {
  // started by hand on GitHub: only tries whether everything is in place
  const check = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch';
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
    JSON.stringify({ message: message(), validate_only: check })
  );
  console.log(check ? 'The key works. Nothing was sent.' : 'Sent.');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
