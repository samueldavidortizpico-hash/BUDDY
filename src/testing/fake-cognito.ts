/**
 * Cognito simulado para pruebas: sustituye `fetch`, así que la librería real hace su trabajo (SRP incluido). Reproduce la
 * rotación tal como se midió en buddy-dev (docs/backend/api-dev.md): dentro de la gracia de 60 s un refresh ya usado sirve,
 * pero anula al que se emitió después; rotar no alarga la vida de la sesión. Datos ficticios.
 */
import { createHash, createHmac, getDiffieHellman, hkdfSync, randomBytes, randomUUID } from 'crypto';

const N = BigInt(`0x${getDiffieHellman('modp15').getPrime('hex')}`);
const hex = (n: bigint) => {
  const h = n.toString(16);
  const even = h.length % 2 ? `0${h}` : h;
  return /^[89a-f]/i.test(even) ? `00${even}` : even;
};
const sha = (...parts: (string | Buffer)[]) => {
  const h = createHash('sha256');
  parts.forEach((p) => h.update(p));
  return h.digest();
};
const big = (b: Buffer) => BigInt(`0x${b.toString('hex')}`);
const fromHex = (h: string) => Buffer.from(h, 'hex');
function pow(base: bigint, exp: bigint) {
  let r = 1n;
  for (let b = base % N, e = exp; e > 0n; e >>= 1n, b = (b * b) % N) if (e & 1n) r = (r * b) % N;
  return r;
}
const K = big(sha(fromHex(hex(N)), fromHex('02')));

interface User {
  sub: string;
  clientId: string;
  password: string;
  temporary: boolean;
}
interface Family {
  user: User;
  signedInAt: number;
  revoked: boolean;
  /** El último emitido. */
  current: string;
  /** Refresh ya canjeados → cuándo. */
  used: Map<string, number>;
  dead: Set<string>;
}
export interface FakeCognitoOptions {
  poolId: string;
  refreshDays: Record<string, number>;
}

const GRACE_MS = 60_000;

export function fakeCognito({ poolId, refreshDays }: FakeCognitoOptions) {
  const users = new Map<string, User>();
  const families: Family[] = [];
  const challenges = new Map<string, { user: User; username: string; b: bigint; B: bigint; A: bigint; salt: bigint; secret: string; at: number }>();
  const calls: { operation: string; body: Record<string, unknown> }[] = [];
  let offline = false;

  const ok = (body: object) => new Response(JSON.stringify(body), { status: 200 });
  const fail = (type: string) => new Response(JSON.stringify({ __type: type, message: 'detalle del servidor' }), { status: 400 });

  function tokens(f: Family) {
    const iat = Math.floor(Date.now() / 1000);
    const jwt = (use: string) =>
      [{ alg: 'RS256', kid: 'prueba' }, { sub: f.user.sub, token_use: use, iat, exp: iat + 3600, jti: randomUUID(), origin_jti: 'origen', username: f.user.sub, client_id: f.user.clientId }]
        .map((p) => Buffer.from(JSON.stringify(p)).toString('base64url'))
        .join('.') + '.firma';
    f.current = `refresh-${randomUUID()}`;
    return { AccessToken: jwt('access'), IdToken: jwt('id'), RefreshToken: f.current, ExpiresIn: 3600, TokenType: 'Bearer' };
  }
  function signIn(user: User) {
    const f: Family = { user, signedInAt: Date.now(), revoked: false, current: '', used: new Map(), dead: new Set() };
    families.push(f);
    return ok({ ChallengeParameters: {}, AuthenticationResult: tokens(f) });
  }

  function handle(operation: string, body: Record<string, unknown>): Response {
    const params = (body.AuthParameters ?? body.ChallengeResponses ?? {}) as Record<string, string>;
    if (operation === 'InitiateAuth') {
      const user = users.get(params.USERNAME);
      if (body.AuthFlow !== 'USER_SRP_AUTH') return fail('InvalidParameterException');
      if (!user || user.clientId !== body.ClientId) return fail('NotAuthorizedException');
      const salt = big(randomBytes(16));
      const x = big(sha(fromHex(hex(salt)), sha(`${poolId.split('_')[1]}${user.sub}:${user.password}`)));
      const b = big(randomBytes(32));
      const B = (K * pow(2n, x) + pow(2n, b)) % N;
      const session = randomUUID();
      const secret = randomBytes(64).toString('base64');
      challenges.set(session, { user, username: params.USERNAME, b, B, A: BigInt(`0x${params.SRP_A}`), salt, secret, at: Date.now() });
      return ok({ ChallengeName: 'PASSWORD_VERIFIER', Session: session, ChallengeParameters: { SRP_B: B.toString(16), SALT: salt.toString(16), SECRET_BLOCK: secret, USERNAME: user.sub, USER_ID_FOR_SRP: user.sub } });
    }
    if (operation === 'RespondToAuthChallenge') {
      const c = challenges.get(String(body.Session));
      if (!c || Date.now() - c.at > 3 * 60_000) return fail('NotAuthorizedException');
      const { user } = c;
      if (body.ChallengeName === 'PASSWORD_VERIFIER') {
        const pool = poolId.split('_')[1];
        const x = big(sha(fromHex(hex(c.salt)), sha(`${pool}${user.sub}:${user.password}`)));
        const u = big(sha(fromHex(hex(c.A)), fromHex(hex(c.B))));
        const S = pow(c.A * pow(pow(2n, x), u), c.b);
        const key = Buffer.from(hkdfSync('sha256', fromHex(hex(S)), fromHex(hex(u)), 'Caldera Derived Key', 16));
        const expected = createHmac('sha256', key).update(pool + user.sub).update(Buffer.from(c.secret, 'base64')).update(params.TIMESTAMP).digest('base64');
        if (params.PASSWORD_CLAIM_SIGNATURE !== expected) return fail('NotAuthorizedException');
        if (!user.temporary) return signIn(user);
        const session = randomUUID();
        challenges.set(session, { ...c, at: Date.now() });
        return ok({ ChallengeName: 'NEW_PASSWORD_REQUIRED', Session: session, ChallengeParameters: { USER_ID_FOR_SRP: user.sub, requiredAttributes: '[]', userAttributes: '{}' } });
      }
      if (params.NEW_PASSWORD.length < 8) return fail('InvalidPasswordException');
      user.password = params.NEW_PASSWORD;
      user.temporary = false;
      return signIn(user);
    }
    if (operation === 'GetTokensFromRefreshToken') {
      const token = String(body.RefreshToken);
      const f = families.find((x) => x.current === token || x.used.has(token) || x.dead.has(token));
      if (!f || f.revoked || f.dead.has(token) || f.user.clientId !== body.ClientId) return fail('NotAuthorizedException');
      if (Date.now() - f.signedInAt >= refreshDays[f.user.clientId] * 86_400_000) return fail('NotAuthorizedException');
      const usedAt = f.used.get(token);
      if (usedAt !== undefined) {
        if (Date.now() - usedAt > GRACE_MS) {
          f.revoked = true;
          return fail('RefreshTokenReuseException');
        }
        f.dead.add(f.current); // lo medido: el reintento anula al último emitido
      } else f.used.set(token, Date.now());
      return ok({ AuthenticationResult: tokens(f) });
    }
    // Recuperar contraseña. El código válido es siempre 123456. Un correo desconocido responde igual (no delata quién existe).
    if (operation === 'ForgotPassword') return ok({ CodeDeliveryDetails: { DeliveryMedium: 'EMAIL', Destination: 'p***@example.com' } });
    if (operation === 'ConfirmForgotPassword') {
      const user = users.get(String(body.Username));
      if (!user || body.ConfirmationCode !== '123456') return fail('CodeMismatchException');
      if (String(body.Password).length < 8) return fail('InvalidPasswordException');
      user.password = String(body.Password);
      return ok({});
    }
    if (operation === 'GlobalSignOut') {
      const sub = (JSON.parse(Buffer.from(String(body.AccessToken).split('.')[1], 'base64url').toString()) as { sub: string }).sub;
      families.filter((f) => f.user.sub === sub).forEach((f) => (f.revoked = true));
      return ok({});
    }
    if (operation === 'RevokeToken') {
      const f = families.find((x) => x.current === body.Token);
      if (f) f.revoked = true;
      return ok({});
    }
    return fail('InvalidParameterException');
  }

  return {
    calls,
    count: (operation: string) => calls.filter((c) => c.operation === operation).length,
    addUser(username: string, clientId: string, password: string, temporary = false) {
      const user: User = { sub: randomUUID(), clientId, password, temporary };
      users.set(username, user);
      return user;
    },
    setOffline: (value: boolean) => void (offline = value),
    /** Contraseña temporal nueva o cierre global desde el servidor. */
    revokeAll: () => families.forEach((f) => (f.revoked = true)),
    /** Acepta las peticiones a Cognito; devuelve `null` si no son suyas. */
    async respond(url: string, init?: RequestInit): Promise<Response | null> {
      if (!url.startsWith('https://cognito-idp.')) return null;
      if (offline) throw new TypeError('Network request failed');
      const operation = (new Headers(init?.headers).get('x-amz-target') ?? '').split('.')[1];
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      calls.push({ operation, body });
      await new Promise((r) => setTimeout(r, 5)); // que dos llamadas simultáneas se solapen de verdad
      return handle(operation, body);
    },
  };
}
