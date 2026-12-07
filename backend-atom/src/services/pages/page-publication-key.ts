import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

function encryptionKey() {
  const secret = process.env.PAGE_PUBLICATION_KEY_SECRET || process.env.JWT_ACCESS_SECRET;
  if ((!secret || secret.length < 32) && process.env.NODE_ENV !== 'development') {
    throw new Error('A page publication encryption secret of at least 32 characters is required');
  }
  return createHmac('sha256', secret || 'dev-access-secret').update('cubs:page-publication:key-encryption:v1').digest();
}

export function encryptPagePublicationKey(key: string, pageId: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(Buffer.from(pageId));
  const encrypted = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

export function decryptPagePublicationKey(value: string, pageId: string) {
  const data = Buffer.from(value, 'base64url');
  try {
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), data.subarray(0, 12));
    decipher.setAAD(Buffer.from(pageId));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return undefined;
  }
}
