import { copyFile, mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** Images people can upload (project covers for now). */
export const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export type ImageType = keyof typeof IMAGE_TYPES;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Profile pictures. */
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
/** Team fonts (Settings > Fonts). */
export const FONT_FORMATS = ["woff2", "woff", "ttf", "otf"] as const;
export type FontFormat = (typeof FONT_FORMATS)[number];
export const FONT_TYPES: Record<FontFormat, string> = { woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" };
export const MAX_FONT_BYTES = 10 * 1024 * 1024;
/** Floor plans under a sketch: a PDF page rendered large, or a big scan. */
export const MAX_PLAN_BYTES = 15 * 1024 * 1024;
/** Floor plans in a drawing package: a picture, or a page's own lines. */
export const PACKAGE_PLAN_TYPES = { ...IMAGE_TYPES, "image/svg+xml": "svg" } as const;
export type PackagePlanType = keyof typeof PACKAGE_PLAN_TYPES;
/** Pictures dropped or pasted on a sketch or flowmap. */
export const MAX_CANVAS_IMAGE_BYTES = 15 * 1024 * 1024;

/**
 * Private file storage. Browsers upload straight to it with a short-lived signed
 * form, and read files through short-lived signed links; the bucket stays private.
 */
export interface MediaStore {
  /** A signed form for one upload of at most `maxBytes` to `key`. */
  uploadForm(key: string, contentType: string, maxBytes: number): Promise<{ url: string; fields: Record<string, string> }>;
  /** Whether an object exists (the upload finished). */
  exists(key: string): Promise<boolean>;
  /** A link that reads the object for about an hour. */
  readUrl(key: string): Promise<string>;
  /** Store a file the server made itself (a cleaned SVG logo). */
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** Every object under `prefix`, with when it was last written (for the media sweep). */
  list(prefix: string): Promise<{ key: string; modifiedAt: Date }[]>;
  /** Copy an object to another key in the same store (the one-off orphan backup). */
  copy(from: string, to: string): Promise<void>;
}

/** S3 storage. Credentials come from the usual AWS chain (env keys or the server's role). */
export function s3Media(bucket: string, region: string): MediaStore {
  const s3 = new S3Client({ region });
  return {
    async uploadForm(key, contentType, maxBytes) {
      const { url, fields } = await createPresignedPost(s3, {
        Bucket: bucket,
        Key: key,
        Conditions: [
          ["content-length-range", 1, maxBytes],
          ["eq", "$Content-Type", contentType],
        ],
        Fields: { "Content-Type": contentType },
        Expires: 300,
      });
      return { url, fields };
    },
    async exists(key) {
      try {
        await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return true;
      } catch {
        return false;
      }
    },
    readUrl: (key) => getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 3600 }),
    async put(key, body, contentType) {
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
    },
    async remove(key) {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    async copy(from, to) {
      await s3.send(new CopyObjectCommand({ Bucket: bucket, Key: to, CopySource: `${bucket}/${from.split("/").map(encodeURIComponent).join("/")}` }));
    },
    async list(prefix) {
      const out: { key: string; modifiedAt: Date }[] = [];
      let token: string | undefined;
      do {
        const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
        for (const o of page.Contents ?? []) if (o.Key) out.push({ key: o.Key, modifiedAt: o.LastModified ?? new Date() });
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      return out;
    },
  };
}

/**
 * Local development only: files in a folder, uploaded and read through the API
 * itself at /dev-media (see app.ts). Never used when MEDIA_BUCKET is set.
 */
export interface DiskMediaStore extends MediaStore {
  dir: string;
}
const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,299}$/;
export const safeMediaKey = (key: string) => SAFE_KEY.test(key) && !key.split("/").includes("..");

export function diskMedia(dir: string, base: string): DiskMediaStore {
  const file = (key: string) => {
    if (!safeMediaKey(key)) throw new Error("Bad media key");
    return join(dir, key);
  };
  return {
    dir,
    async uploadForm(key, contentType) {
      return { url: `${base}/dev-media`, fields: { key, "Content-Type": contentType } };
    },
    async exists(key) {
      return stat(file(key)).then(
        () => true,
        () => false,
      );
    },
    readUrl: async (key) => `${base}/dev-media/${key.split("/").map(encodeURIComponent).join("/")}`,
    async put(key, body) {
      await mkdir(dirname(file(key)), { recursive: true });
      await writeFile(file(key), body);
    },
    async remove(key) {
      await rm(file(key), { force: true });
    },
    async copy(from, to) {
      await mkdir(dirname(file(to)), { recursive: true });
      await copyFile(file(from), file(to));
    },
    async list(prefix) {
      const root = join(dir, prefix);
      const out: { key: string; modifiedAt: Date }[] = [];
      const walk = async (d: string): Promise<void> => {
        const entries = await readdir(d, { withFileTypes: true }).catch(() => []);
        for (const e of entries) {
          const p = join(d, e.name);
          if (e.isDirectory()) await walk(p);
          else out.push({ key: relative(dir, p).split(sep).join("/"), modifiedAt: (await stat(p)).mtime });
        }
      };
      await walk(root);
      return out;
    },
  };
}

/** MEDIA_BUCKET (and AWS_REGION, default ap-southeast-1) turns uploads on; locally, MEDIA_DIR keeps them in a folder. */
export function mediaFromEnv(): MediaStore | null {
  const bucket = process.env.MEDIA_BUCKET?.trim();
  const dir = process.env.MEDIA_DIR?.trim();
  if (!bucket && dir && process.env.NODE_ENV !== "production") return diskMedia(dir, `http://localhost:${process.env.PORT ?? 8787}`);
  if (!bucket) return null;
  return s3Media(bucket, process.env.AWS_REGION?.trim() || "ap-southeast-1");
}
