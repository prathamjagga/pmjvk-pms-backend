const jose = require('jose');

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

async function decryptStringWithPrivateKey(encryptedJwe, privateKeySingleLine) {
  const privateKeyPem = singleLineToPem(privateKeySingleLine, 'PRIVATE KEY');
  const privateKey = await jose.importPKCS8(privateKeyPem, 'RSA-OAEP-256');

  const { plaintext } = await jose.compactDecrypt(encryptedJwe, privateKey);

  return new TextDecoder().decode(plaintext);
}

module.exports = {
  generatePublicPrivateKey,
  encryptStringWithPublicKey,
  decryptStringWithPrivateKey,
};