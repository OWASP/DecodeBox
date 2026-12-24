import { javaCrypto } from '../../src/engine/runtime/java-crypto.js';

async function run() {
  const api = javaCrypto();
  const message = Uint8Array.of(1, 2, 3);
  const ec = { name: 'ECDSA', namedCurve: 'P-256' };
  const sign = { name: 'ECDSA', hash: 'SHA-256' };
  const usages = ['sign', 'verify'];
  const pair = await api.generateKey(ec, false, usages);
  const signature = await api.sign(sign, pair.privateKey, message);
  const exported = await api.exportKey('jwk', pair.publicKey);
  const imported = await api.importKey('jwk', exported, ec, true, ['verify']);
  const macAlgorithm = { name: 'HMAC', hash: { name: 'SHA-256' } };
  const requested = ['verify'];
  const source = Uint8Array.of(9, 1, 2, 3, 8);
  const mac = await api.importKey('raw', source.subarray(1, 4), macAlgorithm, true, requested);
  source[1] = 77;
  requested.push('sign');
  macAlgorithm.hash.name = 'SHA-512';
  const aes = await api.importKey('raw', new Uint8Array(16), 'AES-CBC', false, ['encrypt']);
  const params = { name: 'AES-CBC', iv: new Uint8Array(16) };
  const encrypted = await api.encrypt(params, aes, message);
  const checks = [];
  const expect = (name, fn) => checks.push([name, fn]);
  const rejected = async (fn) => {
    try {
      await fn();
    } catch {
      return true;
    }
    return false;
  };
  expect('EC public JWK verifies', () => api.verify(sign, imported, signature, message));
  expect('generated public key is exportable', () => pair.publicKey.extractable === true);
  expect('private Java material is opaque', () => !('key' in pair.privateKey) && !('raw' in mac));
  expect('non-extractable private key rejects export', () =>
    rejected(() => api.exportKey('pkcs8', pair.privateKey)),
  );
  expect('wrong asymmetric export format rejects', () =>
    rejected(() => api.exportKey('pkcs8', pair.publicKey)),
  );
  expect('verify-only HMAC rejects signing', () => rejected(() => api.sign('HMAC', mac, message)));
  expect(
    'handle metadata is detached',
    () => mac.algorithm.hash.name === 'SHA-256' && mac.usages.join() === 'verify',
  );
  expect('raw secret export copies the input view', async () => {
    const result = new Uint8Array(await api.exportKey('raw', mac));
    result[0] = 99;
    const again = await api.exportKey('raw', mac);
    return again instanceof ArrayBuffer && Array.from(new Uint8Array(again)).join() === '1,2,3';
  });
  expect('foreign provider rejects handle', () =>
    rejected(() => javaCrypto().verify(sign, imported, signature, message)),
  );
  expect('copied handle rejects', () =>
    rejected(() => api.verify(sign, { ...imported }, signature, message)),
  );
  expect('encrypt-only key rejects decryption', () =>
    rejected(() => api.decrypt(params, aes, encrypted)),
  );
  expect('AES key rejects a different mode', () =>
    rejected(() => api.encrypt({ name: 'AES-CTR', counter: params.iv, length: 64 }, aes, message)),
  );
  expect('invalid EC usage rejects', () =>
    rejected(() => api.importKey('jwk', { ...exported, key_ops: ['sign'] }, ec, true, ['sign'])),
  );
  expect('non-extractable JWK can be imported', async () => {
    const k = await api.importKey('jwk', { ...exported, ext: false }, ec, false, ['verify']);
    return (
      (await api.verify(sign, k, signature, message)) &&
      (await rejected(() => api.exportKey('jwk', k)))
    );
  });
  expect('PBKDF2 rejects extractable import', () =>
    rejected(() => api.importKey('raw', message, 'PBKDF2', true, ['deriveBits'])),
  );
  expect('deriveKey-only password rejects deriveBits', async () => {
    const password = await api.importKey('raw', message, 'PBKDF2', false, ['deriveKey']);
    return rejected(() =>
      api.deriveBits(
        { name: 'PBKDF2', salt: message, iterations: 1, hash: 'SHA-256' },
        password,
        128,
      ),
    );
  });
  expect('malformed JWK key_ops rejects', () =>
    rejected(() => api.importKey('jwk', { ...exported, key_ops: 'verify' }, ec, true, ['verify'])),
  );
  const same = (left, right) => {
    const a = new Uint8Array(left);
    const b = new Uint8Array(right);
    return a.length === b.length && a.every((v, i) => v === b[i]);
  };
  const rsa = {
    name: 'RSA-PSS',
    hash: 'SHA-256',
    modulusLength: 2048,
    publicExponent: Uint8Array.of(1, 0, 1),
  };
  const original = await api.generateKey(rsa, true, usages);
  const spki = await api.exportKey('spki', original.publicKey);
  const pkcs8 = await api.exportKey('pkcs8', original.privateKey);
  const privateJwk = await api.exportKey('jwk', original.privateKey);
  const publicJwk = await api.exportKey('jwk', original.publicKey);
  for (const [name, alg, hash] of [
    ['RSA-OAEP', 'RSA-OAEP', 'SHA-1'],
    ['RSA-OAEP', 'RSA-OAEP-256', 'SHA-256'],
    ['RSA-OAEP', 'RSA-OAEP-384', 'SHA-384'],
    ['RSA-OAEP', 'RSA-OAEP-512', 'SHA-512'],
    ['RSA-PSS', 'PS256', 'SHA-256'],
    ['RSA-PSS', 'PS384', 'SHA-384'],
    ['RSA-PSS', 'PS512', 'SHA-512'],
    ['RSASSA-PKCS1-v1_5', 'RS256', 'SHA-256'],
    ['RSASSA-PKCS1-v1_5', 'RS384', 'SHA-384'],
    ['RSASSA-PKCS1-v1_5', 'RS512', 'SHA-512'],
  ]) {
    expect(alg + ' interoperable public and private JWK', async () => {
      const enc = name === 'RSA-OAEP';
      const p = { name, hash, saltLength: 16, label: message };
      const use = enc ? 'enc' : 'sig';
      async function roundTrip(format, bytes, usage) {
        const key = await api.importKey(format, bytes, p, true, [usage]);
        const jwk = await api.exportKey('jwk', key);
        if (jwk.alg !== alg || jwk.ext !== true || jwk.key_ops.join() !== usage)
          throw Error('wrong metadata');
        return api.importKey('jwk', { ...jwk, use }, p, false, [usage]);
      }
      const pub = await roundTrip('spki', spki, enc ? 'encrypt' : 'verify');
      const priv = await roundTrip('pkcs8', pkcs8, enc ? 'decrypt' : 'sign');
      if (!enc) return api.verify(p, pub, await api.sign(p, priv, message), message);
      const ciphertext = await api.encrypt(p, pub, message);
      return (
        same(await api.decrypt(p, priv, ciphertext), message) &&
        (await rejected(() => api.decrypt({ ...p, label: Uint8Array.of(0) }, priv, ciphertext)))
      );
    });
  }
  for (const [field, value] of Object.entries({
    kty: 'EC',
    alg: 'RS256',
    use: 'enc',
    ext: 'false',
    key_ops: ['sign', 'sign'],
    n: 'AQ',
    e: 'Ag',
    d: 'Ag',
    p: 'Ag',
    q: 'Ag',
    dp: 'Ag',
    dq: 'Ag',
    qi: 'Ag',
    oth: [],
  })) {
    expect('RSA rejects conflicting ' + field, () =>
      rejected(() => api.importKey('jwk', { ...privateJwk, [field]: value }, rsa, true, ['sign'])),
    );
  }
  for (const [label, patch] of [
    ['forbidden export', { ext: false }],
    ['padded integer', { e: 'AQAB=' }],
    ['nonminimal integer', { e: 'AAEAAQ' }],
    ['noncanonical final bits', { e: 'Ax' }],
    ['missing modulus', { n: undefined }],
    ['partial private key', { dp: privateJwk.dp }],
    ['unknown usage', { key_ops: ['verify', 'read'] }],
    ['missing requested usage', { key_ops: [] }],
    ['wrong key role', { key_ops: ['sign', 'verify'] }],
    ['nonstring usage', { key_ops: [42] }],
  ])
    expect('public RSA rejects ' + label, () =>
      rejected(() => api.importKey('jwk', { ...publicJwk, ...patch }, rsa, true, ['verify'])),
    );
  expect('missing private CRT field rejects', () =>
    rejected(() => api.importKey('jwk', { ...privateJwk, qi: undefined }, rsa, true, ['sign'])),
  );
  expect('duplicate requested usage rejects', () =>
    rejected(() => api.importKey('spki', spki, rsa, true, ['verify', 'verify'])),
  );
  for (const [namedCurve, alg, hash] of [
    ['P-256', 'ES256', 'SHA-256'],
    ['P-384', 'ES384', 'SHA-384'],
    ['P-521', 'ES512', 'SHA-512'],
  ]) {
    expect(alg + ' valid public/private components', async () => {
      const p = { name: 'ECDSA', namedCurve, hash };
      const keys = await api.generateKey(p, true, usages);
      const pub = await api.exportKey('jwk', keys.publicKey);
      const priv = await api.exportKey('jwk', keys.privateKey);
      const verifying = await api.importKey('jwk', { ...pub, alg }, p, true, ['verify']);
      const signing = await api.importKey('jwk', { ...priv, alg }, p, false, ['sign']);
      return api.verify(p, verifying, await api.sign(p, signing, message), message);
    });
  }
  for (const [label, patch] of [
    ['curve', { crv: 'P-384' }],
    ['alg', { alg: 'ES512' }],
    ['wrong width', { x: 'AQ' }],
    ['off-curve point', { x: 'A'.repeat(43), y: 'A'.repeat(43) }],
    ['zero private scalar', { d: 'A'.repeat(43) }],
    ['missing coordinate', { y: undefined }],
    ['invalid alphabet', { x: '%%%=' }],
  ])
    expect('EC rejects ' + label, () =>
      rejected(() =>
        api.importKey(
          'jwk',
          { ...exported, ...patch, key_ops: undefined },
          ec,
          true,
          patch.d ? ['sign'] : ['verify'],
        ),
      ),
    );
  expect('sign-only HMAC rejects verification', async () => {
    const key = await api.importKey('raw', message, macAlgorithm, false, ['sign']);
    return rejected(() => api.verify('HMAC', key, signature, message));
  });
  expect('decrypt-only AES rejects encryption', async () => {
    const key = await api.importKey('raw', new Uint8Array(16), 'AES-CBC', true, ['decrypt']);
    return (
      same(await api.decrypt(params, key, encrypted), message) &&
      (await rejected(() => api.encrypt(params, key, message)))
    );
  });
  expect('GCM authenticates associated data', async () => {
    const key = await api.importKey('raw', new Uint8Array(16), 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]);
    const p = { name: 'AES-GCM', iv: new Uint8Array(12), additionalData: message };
    const data = await api.encrypt(p, key, message);
    return (
      same(await api.decrypt(p, key, data), message) &&
      (await rejected(() => api.decrypt({ ...p, additionalData: new Uint8Array() }, key, data)))
    );
  });
  expect('CTR wraps only the counter field', async () => {
    const key = await api.importKey('raw', new Uint8Array(16), 'AES-CTR', false, ['encrypt']);
    const counter = new Uint8Array(16);
    counter[15] = 0xff;
    const p = { name: 'AES-CTR', counter, length: 1 };
    const first = await api.encrypt(p, key, new Uint8Array(32));
    counter[15] = 0xfe;
    return (
      same(first.slice(16), await api.encrypt(p, key, new Uint8Array(16))) &&
      (await rejected(() => api.encrypt(p, key, new Uint8Array(33))))
    );
  });
  expect('derived AES key keeps usages and extractability', async () => {
    const password = await api.importKey('raw', message, 'PBKDF2', false, ['deriveKey']);
    const key = await api.deriveKey(
      { name: 'PBKDF2', salt: message, iterations: 1, hash: 'SHA-256' },
      password,
      { name: 'AES-CBC', length: 128 },
      false,
      ['encrypt'],
    );
    return (
      (await api.encrypt(params, key, message)).byteLength === 16 &&
      (await rejected(() => api.exportKey('raw', key))) &&
      (await rejected(() => api.decrypt(params, key, encrypted)))
    );
  });
  expect('non-extractable AES rejects raw export', () => rejected(() => api.exportKey('raw', aes)));
  expect('forged key metadata cannot authorize an export', () =>
    rejected(() =>
      api.exportKey('raw', {
        type: 'secret',
        extractable: true,
        algorithm: aes.algorithm,
        usages: aes.usages,
      }),
    ),
  );
  expect('returned RSA exponent is an independent copy', () => {
    original.publicKey.algorithm.publicExponent[0] = 0;
    return original.publicKey.algorithm.publicExponent[0] === 1;
  });
  expect('EC private scalar must identify its supplied point', async () => {
    const keys = await api.generateKey(ec, true, usages);
    const privatePart = await api.exportKey('jwk', keys.privateKey);
    return rejected(() =>
      api.importKey('jwk', { ...privatePart, x: exported.x, y: exported.y }, ec, true, ['sign']),
    );
  });
  let passed = 0;
  for (const [name, test] of checks) {
    try {
      if (!(await test())) throw new Error('unexpected result');
      passed++;
    } catch (error) {
      print('FAIL ' + name + ': ' + error.message);
    }
  }
  print('Java key handles: ' + passed + '/' + checks.length);
  if (passed === checks.length) print('Java key handles passed');
}

run().catch((error) => print('FAIL Java key handles: ' + error.message));
