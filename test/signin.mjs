import { signedIn } from '../server/worker.js';
import assert from 'assert';
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'k1' };
const env = { TEAM_DOMAIN: 't.cloudflareaccess.com', ACCESS_AUD: 'aud', OWNER_EMAIL: 'me@example.com' };
const enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const good = { iss: 'https://t.cloudflareaccess.com', aud: ['aud'], email: 'me@example.com', exp: Date.now() / 1000 + 600 };
async function req(claim, forge) { const h = enc({ alg: 'RS256', kid: 'k1' }), p = enc(claim); const s = Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${h}.${p}`))).toString('base64url');
  return new Request('https://x/', { headers: { 'cf-access-jwt-assertion': forge ? `${h}.${enc({ ...claim, x: 1 })}.${s}` : `${h}.${p}.${s}` } }); }
const certs = async () => ({ json: async () => ({ keys: [jwk] }) });
assert.equal(await signedIn(await req(good), env, certs), true);
for (const [name, r, e] of [['other email', await req({ ...good, email: 'a@b.c' }), env], ['expired', await req({ ...good, exp: 1 }), env], ['wrong app', await req({ ...good, aud: ['z'] }), env], ['forged', await req(good, true), env], ['no token', new Request('https://x/'), env], ['not configured', await req(good), {}]])
  assert.equal(await signedIn(r, e, certs), false, name);
console.log('sign-in checks passed');
