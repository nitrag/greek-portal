import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * Thin S3-API wrapper. Works with AWS S3 (leave S3_ENDPOINT blank) or any S3-compatible
 * service (MinIO locally). The bucket is private: the browser only ever gets short-lived presigned URLs.
 */
let client: S3Client | null = null;

export function bucketName(): string {
  const b = process.env.S3_BUCKET;
  if (!b) throw new Error("S3_BUCKET is not set");
  return b;
}

function s3(): S3Client {
  if (client) return client;
  const endpoint = process.env.S3_ENDPOINT?.trim() || undefined;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  client = new S3Client({
    region: process.env.S3_REGION || "us-east-1",
    endpoint,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    // Without explicit keys the SDK falls back to its default credential chain (IAM role etc).
    credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
    // Presigned URLs must not require extra checksum headers the browser would not send.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

export const UPLOAD_URL_TTL_SECONDS = 10 * 60;
export const DOWNLOAD_URL_TTL_SECONDS = 5 * 60;

/** Stored as object metadata on display/thumb/avatar uploads; the browser must send the same header on the PUT. */
export const IMMUTABLE_IMAGE_CACHE_CONTROL = "private, max-age=86400";

/** Presigned PUT bound to the exact Content-Type and Content-Length (and Cache-Control when given). */
export function presignPut(key: string, contentType: string, size: number, opts: { cacheControl?: string } = {}): Promise<string> {
  const signable = new Set(["content-type", "content-length"]);
  if (opts.cacheControl) signable.add("cache-control");
  return getSignedUrl(
    s3(),
    new PutObjectCommand({ Bucket: bucketName(), Key: key, ContentType: contentType, ContentLength: size, CacheControl: opts.cacheControl }),
    { expiresIn: UPLOAD_URL_TTL_SECONDS, signableHeaders: signable },
  );
}

export function presignGet(
  key: string,
  opts: { contentType: string; contentDisposition: string },
): Promise<string> {
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: bucketName(),
      Key: key,
      ResponseContentType: opts.contentType,
      ResponseContentDisposition: opts.contentDisposition,
    }),
    { expiresIn: DOWNLOAD_URL_TTL_SECONDS },
  );
}

/** Size in bytes of the stored object, or null when it does not exist. */
export async function headObjectSize(key: string): Promise<number | null> {
  try {
    const r = await s3().send(new HeadObjectCommand({ Bucket: bucketName(), Key: key }));
    return r.ContentLength ?? null;
  } catch (e) {
    const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (err.name === "NotFound" || err.$metadata?.httpStatusCode === 404) return null;
    throw e;
  }
}

export async function deleteObject(key: string): Promise<void> {
  await s3().send(new DeleteObjectCommand({ Bucket: bucketName(), Key: key }));
}

/** Daily-stable URLs are on unless `S3_DAILY_URLS=false`. */
export const dailyUrlsEnabled = () => process.env.S3_DAILY_URLS?.trim().toLowerCase() !== "false";

const DAY_MS = 24 * 60 * 60 * 1000;
/** 48 hours: from the start of today's UTC day that is valid through the end of tomorrow. */
export const DAILY_URL_TTL_SECONDS = 48 * 60 * 60;

/**
 * Presigned GET whose signing date is the start of the current UTC day, so the URL is byte-identical all day
 * and the browser HTTP cache keeps hitting. Valid from 24h to 48h after issue. Needs long-lived IAM user keys:
 * temporary credentials cap validity at the session lifetime. Falls back to a 5-minute URL when disabled.
 */
export function presignGetDaily(
  key: string,
  opts: { contentType: string; contentDisposition: string },
  now: Date = new Date(),
): Promise<string> {
  if (!dailyUrlsEnabled()) return presignGet(key, opts);
  const signingDate = new Date(Math.floor(now.getTime() / DAY_MS) * DAY_MS);
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: bucketName(),
      Key: key,
      ResponseContentType: opts.contentType,
      ResponseContentDisposition: opts.contentDisposition,
      ResponseCacheControl: IMMUTABLE_IMAGE_CACHE_CONTROL,
    }),
    { expiresIn: DAILY_URL_TTL_SECONDS, signingDate },
  );
}

/** `Cache-Control` for the app's 302 to a daily URL: reuse the redirect until the UTC day ends (min 60s). */
export function dailyRedirectCacheControl(fallbackSeconds: number, now: Date = new Date()): string {
  if (!dailyUrlsEnabled()) return `private, max-age=${fallbackSeconds}`;
  const left = Math.floor((DAY_MS - (now.getTime() % DAY_MS)) / 1000);
  return `private, max-age=${Math.max(60, left)}`;
}

export type StoredObject = { body: ReadableStream<Uint8Array>; contentType: string | undefined; etag: string | undefined; size: number | undefined };

/** Stream an object through the app (public branding images). Null when it does not exist. */
export async function getObject(key: string): Promise<StoredObject | null> {
  try {
    const r = await s3().send(new GetObjectCommand({ Bucket: bucketName(), Key: key }));
    if (!r.Body) return null;
    return { body: r.Body.transformToWebStream() as ReadableStream<Uint8Array>, contentType: r.ContentType, etag: r.ETag, size: r.ContentLength };
  } catch (e) {
    const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (err.name === "NoSuchKey" || err.$metadata?.httpStatusCode === 404) return null;
    throw e;
  }
}
