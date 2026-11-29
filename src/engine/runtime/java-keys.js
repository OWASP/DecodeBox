import { p256, p384, p521 } from '@noble/curves/nist.js';
import { javaBytes, jsBytes } from './java-bytes';

const curves = {
  'P-256': ['secp256r1', p256, 32],
  'P-384': ['secp384r1', p384, 48],
  'P-521': ['secp521r1', p521, 66],
};
const rsaFields = {
  n: 'getModulus',
  e: 'getPublicExponent',
  d: 'getPrivateExponent',
  p: 'getPrimeP',
  q: 'getPrimeQ',
  dp: 'getPrimeExponentP',
  dq: 'getPrimeExponentQ',
  qi: 'getCrtCoefficient',
};

// RSA JWK integers use minimal unsigned encodings. EC fields have a fixed width.
function integer(text, width) {
  if (
    typeof text !== 'string' ||
    text.length > Math.ceil(((width ?? 2048) * 4) / 3) ||
    !/^[A-Za-z0-9_-]+$/.test(text)
  )
    throw new Error('Invalid JWK integer.');
  const bytes = Java.type('java.util.Base64').getUrlDecoder().decode(text);
  if (encode(jsBytes(bytes)) !== text || (width ? bytes.length !== width : bytes[0] === 0))
    throw new Error('Noncanonical JWK integer.');
  return new (Java.type('java.math.BigInteger'))(1, bytes);
}

function jwa(algorithm) {
  if (algorithm.name === 'ECDSA')
    return { 'P-256': 'ES256', 'P-384': 'ES384', 'P-521': 'ES512' }[algorithm.namedCurve];
  const bits = algorithm.hash.slice(4);
  if (algorithm.name === 'RSA-OAEP') return bits === '1' ? 'RSA-OAEP' : 'RSA-OAEP-' + bits;
  return (algorithm.name === 'RSA-PSS' ? 'PS' : 'RS') + bits;
}

function rsaSpec(data, secret) {
  const fields = Object.keys(rsaFields);
  if (data.oth !== undefined || (!secret && fields.slice(2).some((f) => data[f] !== undefined)))
    throw new Error('Expected a public or two-prime private RSA key.');
  const n = integer(data.n);
  const e = integer(data.e);
  if (!n.testBit(0) || !e.testBit(0) || e.bitLength() < 2 || e.compareTo(n) >= 0)
    throw new Error('Invalid RSA modulus or exponent.');
  if (!secret) return new (Java.type('java.security.spec.RSAPublicKeySpec'))(n, e);
  const [d, p, q, dp, dq, qi] = fields.slice(2).map((f) => integer(data[f]));
  const one = Java.type('java.math.BigInteger').ONE;
  if (
    !p.testBit(0) ||
    !q.testBit(0) ||
    p.equals(q) ||
    !p.multiply(q).equals(n) ||
    p.compareTo(one) <= 0 ||
    q.compareTo(one) <= 0 ||
    d.compareTo(n) >= 0
  )
    throw new Error('Inconsistent RSA private components.');
  const pm = p.subtract(one);
  const qm = q.subtract(one);
  if (
    !d.mod(pm).equals(dp) ||
    !d.mod(qm).equals(dq) ||
    !e.multiply(dp).mod(pm).equals(one) ||
    !e.multiply(dq).mod(qm).equals(one) ||
    qi.compareTo(p) >= 0 ||
    !qi.multiply(q).mod(p).equals(one) ||
    !p.isProbablePrime(100) ||
    !q.isProbablePrime(100)
  )
    throw new Error('Invalid RSA CRT components.');
  return new (Java.type('java.security.spec.RSAPrivateCrtKeySpec'))(n, e, d, p, q, dp, dq, qi);
}
function unsigned(integer, width) {
  let bytes = jsBytes(integer.toByteArray());
  if (bytes.length > 1 && bytes[0] === 0) bytes = bytes.subarray(1);
  if (!width) return bytes;
  const padded = new Uint8Array(width);
  padded.set(bytes, width - bytes.length);
  return padded;
}
function encode(bytes) {
  return String(
    Java.type('java.util.Base64').getUrlEncoder().withoutPadding().encodeToString(javaBytes(bytes)),
  );
}
export function curveSpec(name) {
  if (typeof name !== 'string' || !Object.hasOwn(curves, name))
    throw new Error('Unsupported EC curve.');
  return new (Java.type('java.security.spec.ECGenParameterSpec'))(curves[name][0]);
}
function ecParameters(name) {
  const ap = Java.type('java.security.AlgorithmParameters').getInstance('EC');
  ap.init(curveSpec(name));
  return ap.getParameterSpec(Java.type('java.security.spec.ECParameterSpec').class);
}
export function importAsymmetric(format, data, algorithm, usages, extractable, allowed) {
  const ec = algorithm.name === 'ECDSA';
  const factory = Java.type('java.security.KeyFactory').getInstance(ec ? 'EC' : 'RSA');
  const secret = format === 'pkcs8' || (format === 'jwk' && data.d !== undefined);
  let spec;
  if (format === 'jwk') {
    if (data.ext !== undefined && (typeof data.ext !== 'boolean' || (!data.ext && extractable))) {
      throw new Error('Requested extractability conflicts with the JWK.');
    }
    if (data.use !== undefined && data.use !== (algorithm.name === 'RSA-OAEP' ? 'enc' : 'sig'))
      throw new Error('JWK use conflicts with the requested algorithm.');
    if (data.alg !== undefined && data.alg !== jwa(algorithm))
      throw new Error('JWK algorithm does not match the requested algorithm.');
    if (
      data.kty !== (ec ? 'EC' : 'RSA') ||
      (data.key_ops !== undefined &&
        (!Array.isArray(data.key_ops) ||
          new Set(data.key_ops).size !== data.key_ops.length ||
          data.key_ops.some((u) => !allowed.includes(u)) ||
          !usages.every((u) => data.key_ops.includes(u))))
    ) {
      throw new Error('Key type or usage mismatch.');
    }
    if (ec) {
      if (data.crv !== algorithm.namedCurve) throw new Error('EC curve mismatch.');
      const params = ecParameters(data.crv);
      const [, curve, width] = curves[data.crv];
      const x = integer(data.x, width);
      const y = integer(data.y, width);
      const d = secret ? integer(data.d, width) : undefined;
      if (secret) {
        const point = curve.getPublicKey(unsigned(d, width), false);
        if (
          encode(point.slice(1, 1 + width)) !== data.x ||
          encode(point.slice(1 + width)) !== data.y
        ) {
          throw new Error('JWK public and private EC components do not match.');
        }
      } else {
        curve.Point.fromAffine({
          x: BigInt(x.toString()),
          y: BigInt(y.toString()),
        }).assertValidity();
      }
      spec = secret
        ? new (Java.type('java.security.spec.ECPrivateKeySpec'))(d, params)
        : new (Java.type('java.security.spec.ECPublicKeySpec'))(
            new (Java.type('java.security.spec.ECPoint'))(x, y),
            params,
          );
    } else {
      spec = rsaSpec(data, secret);
    }
  } else {
    const Spec = Java.type(
      secret ? 'java.security.spec.PKCS8EncodedKeySpec' : 'java.security.spec.X509EncodedKeySpec',
    );
    spec = new Spec(javaBytes(data));
  }
  const key = secret ? factory.generatePrivate(spec) : factory.generatePublic(spec);
  if (ec && !key.getParams().getOrder().equals(ecParameters(algorithm.namedCurve).getOrder())) {
    throw new Error('The key has a different named curve.');
  }
  return { key, secret, algorithm };
}
export function exportAsymmetric(format, { key, secret, algorithm, usages }) {
  if (format !== 'jwk') return jsBytes(key.getEncoded()).buffer;
  const jwk = { key_ops: usages, ext: true };
  if (algorithm.name === 'ECDSA') {
    const [, curve, width] = curves[algorithm.namedCurve];
    Object.assign(jwk, { kty: 'EC', crv: algorithm.namedCurve });
    if (secret) {
      const d = unsigned(key.getS(), width);
      const point = curve.getPublicKey(d, false);
      Object.assign(jwk, {
        d: encode(d),
        x: encode(point.slice(1, 1 + width)),
        y: encode(point.slice(1 + width)),
      });
    } else {
      jwk.x = encode(unsigned(key.getW().getAffineX(), width));
      jwk.y = encode(unsigned(key.getW().getAffineY(), width));
    }
  } else {
    jwk.kty = 'RSA';
    for (const name of secret ? Object.keys(rsaFields) : ['n', 'e'])
      jwk[name] = encode(unsigned(key[rsaFields[name]]()));
    jwk.alg = jwa(algorithm);
  }
  return jwk;
}
