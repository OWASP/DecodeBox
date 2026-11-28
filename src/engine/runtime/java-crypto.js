import { checkSize } from './limits';
import { TextDecoder } from '@exodus/bytes/encoding.js';
import { javaBytes, jsBytes } from './java-bytes';
import { curveSpec, importAsymmetric, exportAsymmetric } from './java-keys';

const nameOf = (value) => (typeof value === 'string' ? value : value.name);
function hashName(value) {
  const hash = nameOf(value);
  if (!['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'].includes(hash))
    throw new Error('Unsupported hash.');
  return hash;
}
const hmacName = (hash) => 'Hmac' + nameOf(hash).replace('-', '');
const mgf = (hash) => new (Java.type('java.security.spec.MGF1ParameterSpec'))(hash);

function macFor(hash, raw) {
  const mac = Java.type('javax.crypto.Mac').getInstance(hmacName(hash));
  // HMAC pads a short key with zeros. JCA rejects a zero-length SecretKeySpec.
  const bytes = raw.length ? raw : new (Java.type('byte[]'))(1);
  mac.init(new (Java.type('javax.crypto.spec.SecretKeySpec'))(bytes, hmacName(hash)));
  return mac;
}
function derive(params, raw, length) {
  const hash = hashName(params.hash);
  checkSize(length / 8);
  const salt = javaBytes(params.salt);
  if (
    !Number.isSafeInteger(params.iterations) ||
    params.iterations < 1 ||
    params.iterations > 5_000_000 ||
    !Number.isSafeInteger(length) ||
    length < 8 ||
    length % 8
  ) {
    throw new Error('Invalid PBKDF2 parameters.');
  }
  let password;
  try {
    password = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(jsBytes(raw));
  } catch {}
  if (password !== undefined && salt.length) {
    const chars = Java.to(password.split(''), 'char[]');
    const spec = new (Java.type('javax.crypto.spec.PBEKeySpec'))(
      chars,
      salt,
      params.iterations,
      length,
    );
    try {
      const factory = Java.type('javax.crypto.SecretKeyFactory').getInstance(
        'PBKDF2With' + hmacName(hash),
      );
      return jsBytes(factory.generateSecret(spec).getEncoded()).buffer;
    } finally {
      spec.clearPassword();
    }
  }
  // PBEKeySpec accepts characters. Preserve arbitrary binary passwords using RFC 8018 F.
  const mac = macFor(hash, raw);
  const out = new Uint8Array(length / 8);
  for (let offset = 0, block = 1; offset < out.length; block++) {
    mac.update(salt);
    let u = mac.doFinal(javaBytes(Uint8Array.of(block >>> 24, block >>> 16, block >>> 8, block)));
    const t = jsBytes(u);
    for (let i = 1; i < params.iterations; i++) {
      u = mac.doFinal(u);
      for (let j = 0; j < t.length; j++) t[j] ^= u[j];
    }
    out.set(t.subarray(0, out.length - offset), offset);
    offset += t.length;
  }
  return out.buffer;
}
function signature(params, material) {
  const name = material.algorithm.name;
  const hash = name === 'ECDSA' ? hashName(params.hash) : material.algorithm.hash;
  const jca =
    name === 'RSA-PSS'
      ? 'RSASSA-PSS'
      : hash.replace('-', '') + (name === 'ECDSA' ? 'withECDSAinP1363Format' : 'withRSA');
  const signer = Java.type('java.security.Signature').getInstance(jca);
  if (name === 'RSA-PSS')
    signer.setParameter(
      new (Java.type('java.security.spec.PSSParameterSpec'))(
        hash,
        'MGF1',
        mgf(hash),
        params.saltLength,
        1,
      ),
    );
  return signer;
}
function crypt(params, material, input, encrypt) {
  const name = material.algorithm.name;
  const Cipher = Java.type('javax.crypto.Cipher');
  let spec, cipher, key;
  if (name === 'RSA-OAEP') {
    const hash = material.algorithm.hash;
    cipher = Cipher.getInstance('RSA/ECB/OAEPPadding');
    spec = new (Java.type('javax.crypto.spec.OAEPParameterSpec'))(
      hash,
      'MGF1',
      mgf(hash),
      params.label === undefined
        ? Java.type('javax.crypto.spec.PSource$PSpecified').DEFAULT
        : new (Java.type('javax.crypto.spec.PSource$PSpecified'))(javaBytes(params.label)),
    );
    key = material.key;
  } else {
    const modes = {
      'AES-GCM': 'AES/GCM/NoPadding',
      'AES-CBC': 'AES/CBC/PKCS5Padding',
      'AES-CTR': 'AES/CTR/NoPadding',
    };
    if (!Object.hasOwn(modes, name)) throw new Error('Unsupported cipher ' + name);
    cipher = Cipher.getInstance(modes[name]);
    key = new (Java.type('javax.crypto.spec.SecretKeySpec'))(material.raw, 'AES');
    spec =
      name === 'AES-GCM'
        ? new (Java.type('javax.crypto.spec.GCMParameterSpec'))(
            params.tagLength ?? 128,
            javaBytes(params.iv),
          )
        : new (Java.type('javax.crypto.spec.IvParameterSpec'))(
            javaBytes(name === 'AES-CTR' ? params.counter : params.iv),
          );
  }
  cipher.init(encrypt ? Cipher.ENCRYPT_MODE : Cipher.DECRYPT_MODE, key, spec);
  if (name === 'AES-GCM' && params.additionalData !== undefined)
    cipher.updateAAD(javaBytes(params.additionalData));
  // JCA increments the entire counter. Preserve the nonce when the low field wraps.
  if (name === 'AES-CTR') {
    const bits = params.length;
    if (!Number.isInteger(bits) || bits < 1 || bits > 128)
      throw new Error('Invalid AES counter length.');
    const range = 1n << BigInt(bits);
    if (BigInt(Math.ceil(input.byteLength / 16)) > range) throw new Error('AES counter exhausted.');
    const counter = jsBytes(spec.getIV());
    const view = new DataView(counter.buffer);
    const initial = (view.getBigUint64(0) << 64n) | view.getBigUint64(8);
    const low = initial % range;
    const beforeWrap = (range - low) * 16n;
    if (beforeWrap < BigInt(input.byteLength)) {
      const cut = Number(beforeWrap);
      const data = jsBytes(javaBytes(input));
      const output = new Uint8Array(data.length);
      output.set(jsBytes(cipher.doFinal(javaBytes(data.subarray(0, cut)))));
      const nonce = initial - low;
      view.setBigUint64(0, nonce >> 64n);
      view.setBigUint64(8, nonce);
      const next = new (Java.type('javax.crypto.spec.IvParameterSpec'))(javaBytes(counter));
      cipher.init(encrypt ? Cipher.ENCRYPT_MODE : Cipher.DECRYPT_MODE, key, next);
      output.set(jsBytes(cipher.doFinal(javaBytes(data.subarray(cut)))), cut);
      return output.buffer;
    }
  }
  return jsBytes(cipher.doFinal(javaBytes(input))).buffer;
}
const signing = { public: ['verify'], private: ['sign'] };
const encryption = { public: ['encrypt', 'wrapKey'], private: ['decrypt', 'unwrapKey'] };
const aes = { secret: [...encryption.public, ...encryption.private] };
const permissions = {
  ECDSA: signing,
  'RSASSA-PKCS1-v1_5': signing,
  'RSA-PSS': signing,
  'RSA-OAEP': encryption,
  'AES-GCM': aes,
  'AES-CBC': aes,
  'AES-CTR': aes,
  HMAC: { secret: ['sign', 'verify'] },
  PBKDF2: { secret: ['deriveBits', 'deriveKey'] },
};

function keyAlgorithm(params) {
  const name = nameOf(params);
  if (!Object.hasOwn(permissions, name)) throw new Error('Unsupported key algorithm.');
  if (name === 'ECDSA') return { name, namedCurve: params.namedCurve };
  if (name === 'HMAC' || !permissions[name].secret) {
    return { name, hash: hashName(params.hash) };
  }
  return { name };
}

function exponentBytes(integer) {
  const bytes = jsBytes(integer.toByteArray());
  return bytes[0] === 0 ? bytes.slice(1) : bytes;
}

function checkUsages(usages, allowed, requireUsage) {
  if (
    !Array.isArray(usages) ||
    new Set(usages).size !== usages.length ||
    (requireUsage && !usages.length) ||
    usages.some((usage) => !allowed.includes(usage))
  ) {
    throw new Error('Invalid usages for this key.');
  }
}

// Each provider owns its handles. Only this map holds JCA keys and secret byte arrays.
export function javaCrypto() {
  const materials = new WeakMap();
  function makeHandle(material, type, extractable, usages) {
    const algorithm = material.algorithm;
    const handle = Object.freeze({
      type,
      extractable: Boolean(extractable),
      usages: Object.freeze([...usages]),
      get algorithm() {
        const copy = { ...algorithm };
        if (algorithm.hash) copy.hash = { name: algorithm.hash };
        if (algorithm.publicExponent) copy.publicExponent = algorithm.publicExponent.slice();
        return copy;
      },
    });
    materials.set(handle, material);
    return handle;
  }

  function keyFor(handle, params, usage) {
    const key = materials.get(handle);
    if (!key || key.algorithm.name !== nameOf(params) || !handle.usages.includes(usage)) {
      throw new Error('Key does not permit this operation.');
    }
    return key;
  }
  return {
    async digest(hash, bytes) {
      return jsBytes(
        Java.type('java.security.MessageDigest')
          .getInstance(hashName(hash))
          .digest(javaBytes(bytes)),
      ).buffer;
    },
    async importKey(format, data, params, extractable, usages) {
      usages = Array.from(usages);
      if (format === 'jwk') {
        data = { ...data };
        if (Array.isArray(data.key_ops)) data.key_ops = Array.from(data.key_ops);
      }
      const algorithm = keyAlgorithm(params);
      const roles = permissions[algorithm.name];
      if (roles.secret) {
        if (format !== 'raw' || !(ArrayBuffer.isView(data) || data instanceof ArrayBuffer))
          throw new Error('Expected raw secret key bytes.');
        checkUsages(usages, roles.secret, true);
        if (algorithm.name === 'PBKDF2' && extractable)
          throw new Error('PBKDF2 keys cannot be exported.');
        if (roles === aes && ![16, 24, 32].includes(data.byteLength))
          throw new Error('Invalid AES key size.');
        if (
          algorithm.name === 'HMAC' &&
          (!data.byteLength ||
            (params.length !== undefined && params.length !== data.byteLength * 8))
        )
          throw new Error('Expected a non-empty, byte-aligned HMAC key.');
        if (algorithm.name !== 'PBKDF2') algorithm.length = data.byteLength * 8;
        return makeHandle({ raw: javaBytes(data), algorithm }, 'secret', extractable, usages);
      }
      if (!['jwk', 'pkcs8', 'spki'].includes(format))
        throw new Error('Unsupported asymmetric key format.');
      const type =
        format === 'pkcs8' || (format === 'jwk' && data.d !== undefined) ? 'private' : 'public';
      checkUsages(usages, roles[type], type === 'private');
      const key = importAsymmetric(format, data, algorithm, usages, extractable, roles[type]);
      if (algorithm.name !== 'ECDSA') {
        algorithm.modulusLength = key.key.getModulus().bitLength();
        if (key.key.getPublicExponent)
          algorithm.publicExponent = exponentBytes(key.key.getPublicExponent());
      }
      return makeHandle(key, type, extractable, usages);
    },
    async generateKey(params, extractable, usages) {
      usages = Array.from(usages);
      const algorithm = keyAlgorithm(params);
      const roles = permissions[algorithm.name];
      if (!roles.private) throw new Error('Unsupported key generation algorithm.');
      checkUsages(usages, [...roles.private, ...roles.public], true);
      const privateUsages = usages.filter((usage) => roles.private.includes(usage));
      checkUsages(privateUsages, roles.private, true);
      const ec = algorithm.name === 'ECDSA';
      const generator = Java.type('java.security.KeyPairGenerator').getInstance(ec ? 'EC' : 'RSA');
      if (ec) generator.initialize(curveSpec(algorithm.namedCurve));
      else {
        if (
          !Number.isInteger(params.modulusLength) ||
          params.modulusLength < 512 ||
          params.modulusLength > 16384 ||
          !(params.publicExponent instanceof Uint8Array)
        )
          throw new Error('Invalid RSA generation parameters.');
        const e = new (Java.type('java.math.BigInteger'))(1, javaBytes(params.publicExponent));
        if (!e.testBit(0) || e.bitLength() < 2 || e.bitLength() > 32)
          throw new Error('Unsupported RSA exponent.');
        generator.initialize(
          new (Java.type('java.security.spec.RSAKeyGenParameterSpec'))(params.modulusLength, e),
        );
        algorithm.modulusLength = params.modulusLength;
        algorithm.publicExponent = exponentBytes(e);
      }
      const pair = generator.generateKeyPair();
      return {
        publicKey: makeHandle(
          { key: pair.getPublic(), algorithm, secret: false },
          'public',
          true,
          usages.filter((usage) => roles.public.includes(usage)),
        ),
        privateKey: makeHandle(
          { key: pair.getPrivate(), algorithm, secret: true },
          'private',
          extractable,
          privateUsages,
        ),
      };
    },
    async exportKey(format, handle) {
      const key = materials.get(handle);
      if (!key || !handle.extractable) throw new Error('Key cannot be exported.');
      if (handle.type === 'secret') {
        if (format !== 'raw') throw new Error('Unsupported secret key export format.');
        return jsBytes(key.raw).buffer;
      }
      if (format !== 'jwk' && format !== (handle.type === 'private' ? 'pkcs8' : 'spki'))
        throw new Error('Export format does not match the key type.');
      return exportAsymmetric(format, { ...key, usages: [...handle.usages] });
    },
    async deriveBits(params, handle, length) {
      const key = keyFor(handle, params, 'deriveBits');
      return derive(params, key.raw, length);
    },
    async deriveKey(params, handle, target, extractable, usages) {
      const key = keyFor(handle, params, 'deriveKey');
      const algorithm = keyAlgorithm(target);
      const roles = permissions[algorithm.name];
      if (roles !== aes && algorithm.name !== 'HMAC') throw new Error('Unsupported derived key.');
      const length =
        target.length ??
        (algorithm.name === 'HMAC'
          ? ['SHA-384', 'SHA-512'].includes(algorithm.hash)
            ? 1024
            : 512
          : undefined);
      if (roles === aes && ![128, 192, 256].includes(length))
        throw new Error('Invalid AES key size.');
      usages = Array.from(usages);
      checkUsages(usages, roles.secret, true);
      algorithm.length = length;
      return makeHandle(
        { raw: javaBytes(derive(params, key.raw, length)), algorithm },
        'secret',
        extractable,
        usages,
      );
    },
    async sign(params, handle, input) {
      const key = keyFor(handle, params, 'sign');
      if (key.algorithm.name === 'HMAC')
        return jsBytes(macFor(key.algorithm.hash, key.raw).doFinal(javaBytes(input))).buffer;
      const s = signature(params, key);
      s.initSign(key.key);
      s.update(javaBytes(input));
      return jsBytes(s.sign()).buffer;
    },
    async verify(params, handle, sig, input) {
      const key = keyFor(handle, params, 'verify');
      if (key.algorithm.name === 'HMAC')
        return Java.type('java.security.MessageDigest').isEqual(
          javaBytes(sig),
          macFor(key.algorithm.hash, key.raw).doFinal(javaBytes(input)),
        );
      const s = signature(params, key);
      s.initVerify(key.key);
      s.update(javaBytes(input));
      return s.verify(javaBytes(sig));
    },
    async encrypt(params, handle, data) {
      const key = keyFor(handle, params, 'encrypt');
      return crypt(params, key, data, true);
    },
    async decrypt(params, handle, data) {
      const key = keyFor(handle, params, 'decrypt');
      return crypt(params, key, data, false);
    },
  };
}
