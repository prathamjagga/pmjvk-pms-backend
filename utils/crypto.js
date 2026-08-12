const jose = require('jose');
const { privateDecrypt, constants } = require('crypto');

function pemToSingleLine(pem) {
  return pem
    .replace(/-----BEGIN.*-----|-----END.*-----/g, '') // remove headers
    .replace(/\s+/g, ''); // remove all whitespace and newlines
}

function singleLineToPem(singleLine, type) {
  const chunks = singleLine.match(/.{1,64}/g).join('\n'); // wrap at 64 chars
  return `-----BEGIN ${type}-----\n${chunks}\n-----END ${type}-----\n`;
}

async function generatePublicPrivateKey() {
  const { publicKey, privateKey } = await jose.generateKeyPair('RSA-OAEP-256', {
    modulusLength: 2048,
    extractable: true,
  });

  const publicKeySpki = await jose.exportSPKI(publicKey);
  const privateKeyPkcs8 = await jose.exportPKCS8(privateKey);

  return {
    publicKey: pemToSingleLine(publicKeySpki),
    privateKey: pemToSingleLine(privateKeyPkcs8)
  };
}

async function encryptStringWithPublicKey(plainText, publicKeySingleLine) {
  const publicKeyPem = singleLineToPem(publicKeySingleLine, 'PUBLIC KEY');
  const publicKey = await jose.importSPKI(publicKeyPem, 'RSA-OAEP-256');

  const encrypted = await new jose.CompactEncrypt(new TextEncoder().encode(plainText))
    .setProtectedHeader({ alg: 'RSA-OAEP-256', enc: 'A256GCM' })
    .encrypt(publicKey);

  return encrypted;
}

async function decryptStringWithPrivateKey(encryptedStr, privateKeySingleLine) {
  const privateKeyPem = singleLineToPem(privateKeySingleLine, 'PRIVATE KEY');

  if (encryptedStr.startsWith('forge:')) {
    // RSA-OAEP-256 ciphertext produced by node-forge on HTTP clients (no SubtleCrypto)
    const cipherBuf = Buffer.from(encryptedStr.slice(6), 'base64');
    const plainBuf = privateDecrypt(
      { key: privateKeyPem, oaepHash: 'sha256', padding: constants.RSA_PKCS1_OAEP_PADDING },
      cipherBuf
    );
    return plainBuf.toString('utf8');
  }

  // Default: JWE compact serialization produced by jose on HTTPS clients
  const privateKey = await jose.importPKCS8(privateKeyPem, 'RSA-OAEP-256');
  const { plaintext } = await jose.compactDecrypt(encryptedStr, privateKey);
  return new TextDecoder().decode(plaintext);
}

async function encryptObject(inputObject, publicKeySingleLine) {
  if (
    !inputObject ||
    (typeof inputObject !== "object" && !Array.isArray(inputObject))
  ) {
    throw new Error("encryptObject expects an object or array");
  }

  const encryptValueRecursively = async (value) => {
    if (value === null || value === undefined) {
      return value;
    }

    if (Array.isArray(value)) {
      const encryptedArray = [];
      for (const item of value) {
        encryptedArray.push(await encryptValueRecursively(item));
      }
      return encryptedArray;
    }

    if (typeof value === "object") {
      const encryptedNestedObject = {};
      for (const [nestedKey, nestedValue] of Object.entries(value)) {
        encryptedNestedObject[nestedKey] = await encryptValueRecursively(nestedValue);
      }
      return encryptedNestedObject;
    }

    return encryptStringWithPublicKey(String(value), publicKeySingleLine);
  };

  return encryptValueRecursively(inputObject);
}

async function decryptObject(inputObject, privateKeySingleLine) {
  if (
    !inputObject ||
    (typeof inputObject !== "object" && !Array.isArray(inputObject))
  ) {
    throw new Error("decryptObject expects an object or array");
  }

  const decryptValueRecursively = async (value) => {
    if (value === null || value === undefined) {
      return value;
    }

    if (Array.isArray(value)) {
      const decryptedArray = [];
      for (const item of value) {
        decryptedArray.push(await decryptValueRecursively(item));
      }
      return decryptedArray;
    }

    if (typeof value === "object") {
      const decryptedNestedObject = {};
      for (const [nestedKey, nestedValue] of Object.entries(value)) {
        decryptedNestedObject[nestedKey] = await decryptValueRecursively(nestedValue);
      }
      return decryptedNestedObject;
    }

    return decryptStringWithPrivateKey(String(value), privateKeySingleLine);
  };

  return decryptValueRecursively(inputObject);
}

module.exports = {
  generatePublicPrivateKey,
  encryptStringWithPublicKey,
  decryptStringWithPrivateKey,
  encryptObject,
  decryptObject,
};