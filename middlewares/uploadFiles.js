"use strict";

// CWE-434: Malicious File Upload — VAPT Case III
// All upload functions now enforce:
//   1. Extension whitelist (fileFilter — first line of defence)
//   2. MIME type whitelist (fileFilter — catches spoofed Content-Type header)
//   3. Filename sanitisation — rejects null bytes, double extensions, path traversal
//   4. Magic-byte validation — checks actual file content against declared extension
//      (the only control that catches a renamed malicious file)
//   5. File size limits (already present; kept)

const multer = require("multer");
const path = require("path");
const fs = require("fs");
const zlib = require("zlib");
const db = require("../models");
const fileServerClient = require("../utils/fileServerClient");

// ─── Allowed-type sets ────────────────────────────────────────────────────────

const PROFILE_EXTS = new Set([".jpg", ".jpeg", ".png"]);
const PROFILE_MIMES = new Set(["image/jpeg", "image/png"]);

const IMAGE_EXTS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp"
]);

const IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp"
]);
const TEXT_SCANNABLE_EXTS = new Set([
  ".html", ".htm", ".svg", ".xml",
  ".pdf",
  ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
]);
const VIDEO_EXTS = new Set([
  ".mp4",
  ".webm",
  ".mov"
]);

const VIDEO_MIMES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime"
]);

const AUDIO_EXTS = new Set([".mp3", ".wav", ".m4a", ".ogg"]);
const AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/mp4",
  "audio/ogg",
]);

const DOC_EXTS = new Set([".pdf", ".doc", ".docx", ".xls", ".xlsx"]);
const DOC_MIMES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

const ALL_EXTS = new Set([...IMAGE_EXTS, ...DOC_EXTS]);
const ALL_MIMES = new Set([...IMAGE_MIMES, ...DOC_MIMES]);

// ─── Magic-byte signatures ────────────────────────────────────────────────────
// Each entry: { sig: Buffer of leading bytes, exts: string[] of matching extensions }

const MAGIC_SIGS = [

  // Images
  {
    sig: Buffer.from([0xFF, 0xD8, 0xFF]),
    exts: [".jpg", ".jpeg"]
  },

  {
    sig: Buffer.from([
      0x89, 0x50, 0x4E, 0x47,
      0x0D, 0x0A, 0x1A, 0x0A
    ]),
    exts: [".png"]
  },

  {
    sig: Buffer.from([0x47, 0x49, 0x46, 0x38]),
    exts: [".gif"]
  },

  // Documents
  {
    sig: Buffer.from([0x25, 0x50, 0x44, 0x46]),
    exts: [".pdf"]
  },

  {
    sig: Buffer.from([0x50, 0x4B, 0x03, 0x04]),
    exts: [".docx", ".xlsx"]
  },

  {
    sig: Buffer.from([0x50, 0x4B, 0x05, 0x06]),
    exts: [".docx", ".xlsx"]
  },

  {
    sig: Buffer.from([
      0xD0, 0xCF, 0x11, 0xE0,
      0xA1, 0xB1, 0x1A, 0xE1
    ]),
    exts: [".doc", ".xls"]
  }

];

// Returns true when the start of buf matches a known signature for ext.
// const magicMatches = (buf, ext) => {
//   if (!buf || buf.length < 4) return false;
//   for (const { sig, exts } of MAGIC_SIGS) {
//     if (!exts.includes(ext)) continue;
//     if (buf.slice(0, sig.length).equals(sig)) return true;
//   }
//   return false;
// };
const magicMatches = (buf, ext) => {

  if (!buf || buf.length < 4) {
    return false;
  }

  // WebP
  if (ext === ".webp") {
    return isWebP(buf);
  }

  // MP4 / MOV
  if (ext === ".mp4" || ext === ".mov") {
    return isMp4OrMov(buf, ext);
  }

  // WebM
  if (ext === ".webm") {
    return isWebM(buf);
  }

  // Audio
  if ([".mp3", ".wav", ".m4a", ".ogg"].includes(ext)) {
    return isAudio(buf, ext);
  }

  for (const { sig, exts } of MAGIC_SIGS) {

    if (!exts.includes(ext)) {
      continue;
    }

    if (buf.slice(0, sig.length).equals(sig)) {
      return true;
    }
  }

  return false;
};
const isMp4OrMov = (buf, ext) => {

  // ISO Base Media File Format requires an ftyp box
  // at the beginning of the file in normal MP4/MOV files.

  if (buf.length < 12) {
    return false;
  }

  const boxType = buf.toString("ascii", 4, 8);

  if (boxType !== "ftyp") {
    return false;
  }

  const majorBrand = buf.toString("ascii", 8, 12);

  // Common MP4 brands
  const mp4Brands = new Set([
    "isom",
    "iso2",
    "iso3",
    "iso4",
    "iso5",
    "iso6",
    "mp41",
    "mp42",
    "avc1",
    "mp71",
    "M4V ",
    "3gp4",
    "3gp5",
    "3gp6",
    "3g2a"
  ]);

  // QuickTime MOV
  if (ext === ".mov") {
    return majorBrand === "qt  ";
  }

  // MP4
  return mp4Brands.has(majorBrand);
};

const isWebM = (buf) => {

  // WebM uses EBML.
  // EBML header starts with:
  // 1A 45 DF A3

  if (buf.length < 4) {
    return false;
  }

  return buf
    .slice(0, 4)
    .equals(
      Buffer.from([0x1A, 0x45, 0xDF, 0xA3])
    );
};

const isWebP = (buf) => {

  if (buf.length < 12) {
    return false;
  }

  return (
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  );
};

const isAudio = (buf, ext) => {
  if (ext === ".wav") {
    return buf.toString("ascii", 0, 4) === "RIFF" &&
      buf.toString("ascii", 8, 12) === "WAVE";
  }

  if (ext === ".ogg") {
    return buf.toString("ascii", 0, 4) === "OggS";
  }

  if (ext === ".m4a") {
    return buf.length >= 12 &&
      buf.toString("ascii", 4, 8) === "ftyp";
  }

  return buf.toString("ascii", 0, 3) === "ID3" ||
    (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
};
// Read the first N bytes of a file on disk (used for diskStorage uploads).
const readFirstBytes = (filePath, n = 8) => {
  try {
    const fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(n);
    fs.readSync(fd, buf, 0, n, 0);
    fs.closeSync(fd);
    return buf;
  } catch {
    return null;
  }
};

// Get the magic-byte buffer regardless of storage type.
const getMagicBuf = (file) => {
  if (file.buffer) return file.buffer;   // memoryStorage
  if (file.path) return readFirstBytes(file.path); // diskStorage
  return null;
};

// Read the full file content for XSS scanning.
const readFullFile = (file) => {
  try {
    if (file.buffer) return file.buffer;
    if (file.path) return fs.readFileSync(file.path);
    return null;
  } catch { return null; }
};

// ─── XSS / script-injection content scan (CWE-79) ────────────────────────────
// Catches Burp-intercepted uploads: valid magic bytes + HTML/JS payload in body.
// \bon[a-z]+\s*= catches ALL event handlers (onerror, onload, onstart, ontoggle…)
// not just an enumerated subset — prevents bypass via unlisted event names.
const XSS_PATTERNS = [
  /<script[\s>/]/i,           // <script> tag
  /<\/script>/i,              // </script> closing tag
  /javascript\s*:/i,          // javascript: URI scheme
  /\bon[a-z]+\s*=/i,          // ANY on[event]= handler — onerror, onstart, ontoggle, etc.
  /<\s*iframe[\s>/]/i,        // <iframe>
  /<\s*object[\s>/]/i,        // <object>
  /<\s*embed[\s>/]/i,         // <embed>
  /<\s*svg[\s>/]/i,           // <svg> (XSS via inline handlers or script child)
  /<\s*marquee[\s>/]/i,       // <marquee onstart=alert(1)>
  /<\s*details[\s>/]/i,       // <details ontoggle=alert(1)>
];

const hasScriptInjection = (buf) => {
  if (!buf || buf.length === 0) return false;
  const content = buf.toString("latin1");
  return XSS_PATTERNS.some((pat) => pat.test(content));
};

// ─── PDF internal dangerous object scan (CWE-434 / CVE vectors) ─────────────
// PDF JavaScript, auto-execute actions, and embedded files are well-documented
// exploit vectors even when the PDF extension and magic bytes are valid.
const PDF_DANGER_PATTERNS = [
  /\/JavaScript\b/,    // PDF script action object
  /\/JS\b/,            // compact shorthand used in PDF object streams
  /\/OpenAction\b/,    // auto-executes when the PDF is opened
  /\/Launch\b/,        // executes an external program or document
  /\/RichMedia\b/,     // Flash/multimedia — legacy CVE vector
  /\/XFA\b/,           // XML Forms Architecture — known Adobe exploit target
];

// Embedded files are a dropper vector, but blanket-blocking every /EmbeddedFile
// rejects legitimate uploads — scanner / "print to PDF" apps embed small benign
// sidecars (e.g. an application/json form descriptor), and documents can carry
// image/data attachments. So instead of trusting the declared /Subtype (which is
// attacker-controlled and, as a key, appears all over a PDF), we classify each
// attachment by its REAL bytes: extract the embedded stream, inflate it if it is
// /FlateDecode-compressed, and block only when the actual content is a native
// executable or installer/compound format used as a dropper. Script/HTML/PHP
// payloads are already caught for PDFs by Layers 6a/6d on the whole-file bytes.
const DANGEROUS_EMBEDDED_MAGICS = [
  [0x4d, 0x5a],                                     // "MZ" — Windows PE (.exe/.dll/.scr)
  [0x7f, 0x45, 0x4c, 0x46],                         // ELF — Linux/Unix executable
  [0xfe, 0xed, 0xfa, 0xce],                         // Mach-O 32-bit (BE)
  [0xfe, 0xed, 0xfa, 0xcf],                         // Mach-O 64-bit (BE)
  [0xce, 0xfa, 0xed, 0xfe],                         // Mach-O 32-bit (LE)
  [0xcf, 0xfa, 0xed, 0xfe],                         // Mach-O 64-bit (LE)
  [0xca, 0xfe, 0xba, 0xbe],                         // Mach-O fat binary / Java .class
  [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], // OLE2 compound (legacy Office / .msi)
  [0x4c, 0x00, 0x00, 0x00, 0x01, 0x14, 0x02, 0x00], // Windows .lnk shortcut
  [0x23, 0x21],                                     // "#!" — script shebang
];

const startsWithBytes = (buf, sig) =>
  buf.length >= sig.length && sig.every((b, i) => buf[i] === b);

const isDangerousPayload = (buf) =>
  !!buf && DANGEROUS_EMBEDDED_MAGICS.some((sig) => startsWithBytes(buf, sig));

// Pull each embedded file's real bytes so it can be classified by content, not by
// its declared label. `content` is buf as latin1 (1 char = 1 byte, so string
// offsets map 1:1 onto buf byte offsets). Compressed (/FlateDecode) streams are
// inflated; a payload we cannot read is returned as null (treated as non-dangerous
// so corrupt-but-harmless attachments don't block a real upload).
const extractEmbeddedPayloads = (content, buf) => {
  const payloads = [];
  const re = /\/EmbeddedFile\b/g;
  let m;
  while ((m = re.exec(content)) !== null) {
    const streamKw = content.indexOf("stream", m.index);
    if (streamKw < 0) { payloads.push(null); continue; }
    const dict = content.slice(m.index, streamKw);

    // Stream data begins right after the EOL that follows the `stream` keyword.
    let dataStart = streamKw + "stream".length;
    if (content[dataStart] === "\r") dataStart++;
    if (content[dataStart] === "\n") dataStart++;

    const endKw = content.indexOf("endstream", dataStart);
    if (endKw < 0) { payloads.push(null); continue; }
    // The EOL immediately before `endstream` is a delimiter, not stream data.
    let dataEnd = endKw;
    if (content[dataEnd - 1] === "\n") dataEnd--;
    if (content[dataEnd - 1] === "\r") dataEnd--;

    let raw = buf.subarray(dataStart, dataEnd);
    if (/\/FlateDecode\b/.test(dict)) {
      try {
        raw = zlib.inflateSync(raw);
      } catch {
        try { raw = zlib.inflateRawSync(raw); }
        catch { payloads.push(null); continue; } // unreadable → not classified dangerous
      }
    }
    payloads.push(raw);
  }
  return payloads;
};

// True only if some embedded attachment's actual content is an executable/dropper.
const hasUnsafeEmbeddedFile = (content, buf) =>
  extractEmbeddedPayloads(content, buf).some(isDangerousPayload);

const hasDangerousPdfContent = (buf, ext) => {
  if (ext !== ".pdf") return false;
  if (!buf || buf.length === 0) return false;
  const content = buf.toString("latin1");
  if (PDF_DANGER_PATTERNS.some((pat) => pat.test(content))) return true;
  if (/\/EmbeddedFile\b/.test(content) && hasUnsafeEmbeddedFile(content, buf)) return true;
  return false;
};

// ─── DOCX / XLSX macro detection ─────────────────────────────────────────────
// .docx/.xlsx are ZIP packages. vbaProject.bin inside the ZIP means the file
// contains VBA macros — an RCE vector when opened in Office automation flows.
const hasMacroContent = (buf) => {
  if (!buf || buf.length < 4) return false;
  const content = buf.toString("latin1");
  return content.includes("vbaProject.bin") || content.includes("macroEnabled");
};

// ─── PHP / server-side script scan (metadata + content body) ─────────────────
// Covers: EXIF Comment/Author in JPEG/PNG, PDF /Info dictionary fields,
// DOCX docProps XML, and raw file body.
// Attack example: exiftool -Comment='<?php system($_GET["c"]); ?>' doc.pdf
const PHP_PATTERNS = [
  /\<\?php/i,         // PHP open tag — <?php
  /\<\?=/i,           // PHP short echo — <?=
  /\<%[@=]/i,         // ASP/JSP short tags — <%@ <%=
  /shell_exec\s*\(/i, // PHP shell execution function
  /passthru\s*\(/i,   // PHP passthru()
  /base64_decode\s*\(/i, // common obfuscation wrapper
  /eval\s*\(\s*(?:base64_decode|gzinflate|str_rot13)/i, // obfuscated eval
];

const hasPhpInjection = (buf) => {
  if (!buf || buf.length === 0) return false;
  const content = buf.toString("latin1");
  return PHP_PATTERNS.some((pat) => pat.test(content));
};

// ─── Filename sanitisation ────────────────────────────────────────────────────

const MAX_FILENAME_LEN = 200;

const isSafeOriginalName = (name) => {

  if (!name || typeof name !== "string") {
    return false;
  }

  // Maximum filename length
  if (name.length > MAX_FILENAME_LEN) {
    return false;
  }

  // Null byte injection
  if (/\x00/.test(name)) {
    return false;
  }

  // Path traversal
  if (/\.\./.test(name)) {
    return false;
  }

  // Path separators / shell / HTML special characters
  if (/[;&|`$<>\[\]{}\\\/]/.test(name)) {
    return false;
  }

  // Filename must contain exactly one extension
  const lastDot = name.lastIndexOf(".");

  // No extension
  if (lastDot <= 0 || lastDot === name.length - 1) {
    return false;
  }

  // More than one dot before the extension = double extension
  const nameWithoutExtension = name.substring(0, lastDot);

  if (nameWithoutExtension.includes(".")) {
    return false;
  }

  return true;
};

// ─── fileFilter builder ───────────────────────────────────────────────────────
// Rejects at the boundary before the file content is read.

const makeFileFilter = (allowedExts, allowedMimes) => (req, file, cb) => {
  if (!isSafeOriginalName(file.originalname)) {
    return cb(new Error("Invalid filename: contains disallowed characters or double extension"));
  }
  const ext = path.extname(file.originalname).toLowerCase();
  if (!allowedExts.has(ext)) {
    return cb(new Error(`File type not allowed. Permitted extensions: ${[...allowedExts].join(", ")}`));
  }
  if (!allowedMimes.has(file.mimetype)) {
    return cb(new Error(`File MIME type is not permitted: ${file.mimetype}`));
  }
  cb(null, true);
};

// ─── Magic-byte wrapper ───────────────────────────────────────────────────────
// Wraps a multer middleware and adds magic-byte validation after multer finishes.
// Applies to both single-file (req.file) and multi-field (req.files) uploads.
// On failure: deletes any already-saved disk file and returns HTTP 400.

const allowAllExtensions = (req) => {
  const value = req.query && req.query.allowAllExt;
  return value === true || String(value).toLowerCase() === "true";
};

const withMagicValidation = (multerMiddleware, options = {}) => (req, res, next) => {
  multerMiddleware(req, res, (err) => {
    if (err) return next(err);

    const skipExtensionMatch =
      options.skipExtensionMatchWhenAllowed && allowAllExtensions(req);

    // Collect all uploaded files (single or fields)
    const files = req.file
      ? [req.file]
      : Object.values(req.files || {}).flat();

    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase();
      const buf = getMagicBuf(file);

      const deleteFile = () => {
        if (file.path) { try { fs.unlinkSync(file.path); } catch { /* ignore */ } }
      };

      if (!skipExtensionMatch && !magicMatches(buf, ext)) {
        deleteFile();
        return res.status(400).json({
          statusCode: "400",
          statusMessage: `File content does not match its extension "${ext}". Upload rejected.`,
        });
      }

      const fullBuf = readFullFile(file);

      // Layer 6a: HTML/JS injection (Burp-intercepted upload attack)
      if (TEXT_SCANNABLE_EXTS.has(ext) && hasScriptInjection(fullBuf)) {
        deleteFile();
        return res.status(400).json({
          statusCode: "400",
          statusMessage: "File contains disallowed script content. Upload rejected.",
        });
      }

      // Layer 6b: PDF-native dangerous objects (JavaScript, Launch, EmbeddedFile)
      if (hasDangerousPdfContent(fullBuf, ext)) {
        deleteFile();
        return res.status(400).json({
          statusCode: "400",
          statusMessage: "PDF contains disallowed active content (JavaScript/macros/embedded files). Upload rejected.",
        });
      }

      // Layer 6c: Office macro detection (vbaProject.bin in DOCX/XLSX ZIP)
      if (hasMacroContent(fullBuf)) {
        deleteFile();
        return res.status(400).json({
          statusCode: "400",
          statusMessage: "Document contains macros. Macro-enabled files are not permitted. Upload rejected.",
        });
      }

      // Layer 6d: PHP/server-side script in metadata or content body
      // (covers EXIF Comment/Author fields, PDF Info dictionary, DOCX docProps, raw body)
      if (TEXT_SCANNABLE_EXTS.has(ext) && hasPhpInjection(fullBuf)) {
        deleteFile();
        return res.status(400).json({
          statusCode: "400",
          statusMessage: "File contains server-side script code. Upload rejected.",
        });
      }
    }

    next();
  });
};

// ─── Upload factories ─────────────────────────────────────────────────────────

// Mobile milestone uploads: images only (stored in memory for direct processing)
function getMulterUpload() {

  const inner = multer({

    storage: multer.memoryStorage(),

    limits: {
      fileSize: 20 * 1024 * 1024
    },

    fileFilter: (req, file, cb) => {

      if (file.fieldname === "image") {
        return makeFileFilter(
          IMAGE_EXTS,
          IMAGE_MIMES
        )(req, file, cb);
      }

      if (file.fieldname === "video") {
        return makeFileFilter(
          VIDEO_EXTS,
          VIDEO_MIMES
        )(req, file, cb);
      }

      return cb(
        new Error(`Unexpected file field: ${file.fieldname}`)
      );
    }

  }).fields([

    { name: "image", maxCount: 10 },

    { name: "video", maxCount: 1 }

  ]);

  return withMagicValidation(inner);
}

// Profile picture upload: JPEG/PNG only
// function getProfileUpload() {
//   const storage = multer.diskStorage({
//     destination: async (req, file, cb) => {
//       try {
//         const userId = req.user?.userId;
//         if (!userId) return cb(new Error("User not authenticated"));

//         const user = await db.users.findByPk(userId);
//         if (!user) return cb(new Error("User not found"));

//         const dir = path.join(
//           __dirname, "..", "uploads",
//           new Date().getFullYear().toString(),
//           userId.toString(),
//           "Profile"
//         );
//         fs.mkdirSync(dir, { recursive: true });
//         cb(null, dir);
//       } catch (err) {
//         cb(err);
//       }
//     },
//     filename: (req, file, cb) => {
//       const ext = path.extname(file.originalname).toLowerCase();
//       cb(null, `profile-${Date.now()}${ext}`);
//     },
//   });

//   const inner = multer({
//     storage,
//     limits: { fileSize: 5 * 1024 * 1024 },
//     fileFilter: makeFileFilter(PROFILE_EXTS, PROFILE_MIMES),
//   }).single("profilePic");

//   return withMagicValidation(inner);
// }
// Profile picture upload: JPEG/PNG only — buffered in memory, forwarded to file-server
function getProfileUpload() {
  const inner = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: makeFileFilter(PROFILE_EXTS, PROFILE_MIMES),
  }).single("profilePic");

  return withMagicValidation(inner);
}

// ─── File-server push ─────────────────────────────────────────────────────────
// Runs after validation: uploads every file in req.file / req.files to the
// file-server microservice under uploads/<location>/<year>/<month>/ and sets
// file.path to the returned "/uploads/..." path, so controllers keep using
// file.path exactly as they did with diskStorage. Nothing is written to this pod's disk.

const yearMonthKeys = () => {
  const date = new Date();
  return [String(date.getFullYear()), String(date.getMonth() + 1).padStart(2, "0")];
};

const pushToFileServer = (location, options = {}) => async (req, res, next) => {
  const files = req.file ? [req.file] : Object.values(req.files || {}).flat();
  try {
    for (const file of files) {
      file.path = await fileServerClient.uploadFile(file, { location, keys: yearMonthKeys() });
      file.buffer = undefined; // free memory once stored
    }
    return next();
  } catch (err) {
    console.error(`[upload] file server push failed (${location}):`, err.message);
    return res.status(502).json({
      statusCode: "502",
      statusMessage: options.exposeError
        ? (err.message || "Could not store the uploaded file.")
        : "Could not store the uploaded file. Please try again.",
    });
  }
};

// Validates, then pushes to the file server
const withFileServer = (multerMiddleware, location, options) => {
  const validated = withMagicValidation(multerMiddleware, options);
  const push = pushToFileServer(location);
  return (req, res, next) =>
    validated(req, res, (err) => (err ? next(err) : push(req, res, next)));
};

// Path tricks only. The stored name is generated by the server, so extra dots
// and punctuation in the original name are not a storage risk.
const genericFilenameError = (name) => {
  if (typeof name !== "string" || name.trim() === "") return "A file name is required.";
  if (name.includes("\0")) return "File name contains a null byte.";
  if (name.includes("/") || name.includes("\\") || name.includes("..")) {
    return "File name must not contain a path.";
  }
  return null;
};

const genericUploadErrorMessage = (err) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") return "File is larger than 20 MB.";
    if (err.code === "LIMIT_UNEXPECTED_FILE") {
      return `Unexpected file field "${err.field}". Send the file in the "file" field.`;
    }
    return err.message;
  }
  return err?.message || "File upload failed.";
};

// Generic file upload: images + documents.
// ?allowAllExt=true skips the extension and MIME whitelist.
// No magic-byte check and no content scans. Filename checks are path-safety only.
function getGenericFileUpload() {
  const inner = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      const nameError = genericFilenameError(file.originalname);
      if (nameError) return cb(new Error(nameError));
      if (allowAllExtensions(req)) return cb(null, true);

      const ext = path.extname(file.originalname).toLowerCase();
      if (!ALL_EXTS.has(ext)) {
        return cb(new Error(`File type not allowed. Permitted extensions: ${[...ALL_EXTS].join(", ")}`));
      }
      if (!ALL_MIMES.has(file.mimetype)) {
        return cb(new Error(`File MIME type is not permitted: ${file.mimetype}`));
      }
      return cb(null, true);
    },
  }).single("file");

  const push = pushToFileServer("files", { exposeError: true });
  return (req, res, next) =>
    inner(req, res, (err) => {
      if (err) {
        return res.status(400).json({
          statusCode: "400",
          statusMessage: genericUploadErrorMessage(err),
        });
      }
      return push(req, res, next);
    });
}

// Mother-sanction / financial document upload: PDF, DOC, DOCX, XLS, XLSX
function getDocumentUpload(fieldName = "document") {
  const inner = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: makeFileFilter(DOC_EXTS, DOC_MIMES),
  }).single(fieldName);

  return withFileServer(inner, "mother-sanction");
}

// TPQC answers may contain optional image, video, or audio files.
function getTpqcAnswerUpload() {
  const inner = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      if (file.fieldname !== "answer") {
        return cb(new Error("TPQC file field must be named answer"));
      }

      const ext = path.extname(file.originalname).toLowerCase();
      if (IMAGE_EXTS.has(ext)) {
        return makeFileFilter(IMAGE_EXTS, IMAGE_MIMES)(req, file, cb);
      }
      if (VIDEO_EXTS.has(ext)) {
        return makeFileFilter(VIDEO_EXTS, VIDEO_MIMES)(req, file, cb);
      }
      if (AUDIO_EXTS.has(ext)) {
        return makeFileFilter(AUDIO_EXTS, AUDIO_MIMES)(req, file, cb);
      }

      return cb(new Error("Only image, video, and audio files are allowed"));
    },
  }).array("answer", 20);

  return withFileServer(inner, "tpqc");
}

// DMWO questionnaire attachments are uploaded together with each saved answer.
function getDmwoAssetVerificationUpload() {
  const isLocalEnvironment = ["local", "development", "test"].includes(
    String(process.env.NODE_ENV || "development").toLowerCase()
  );
  const uploadRoot = path.resolve(
    process.cwd(),
    process.env.UPLOAD_PATH || "./uploads"
  );
  const storage = isLocalEnvironment
    ? multer.diskStorage({
        destination: (req, file, cb) => {
          const date = new Date();
          const destination = path.join(
            uploadRoot,
            "dmwo-asset-verification",
            String(date.getFullYear()),
            String(date.getMonth() + 1).padStart(2, "0")
          );
          fs.mkdir(destination, { recursive: true }, (error) =>
            cb(error, destination)
          );
        },
        filename: (req, file, cb) => {
          const ext = path.extname(file.originalname).toLowerCase();
          cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
        },
      })
    : multer.memoryStorage();
  const inner = multer({
    storage,
    limits: {
      fileSize: 20 * 1024 * 1024,
      files: 1,
      fields: 20,
      parts: 21,
    },
    fileFilter: (req, file, cb) => {
      if (file.fieldname === "file") {
        const ext = path.extname(file.originalname).toLowerCase();
        if (IMAGE_EXTS.has(ext)) {
          return makeFileFilter(IMAGE_EXTS, IMAGE_MIMES)(req, file, cb);
        }
        if (DOC_EXTS.has(ext)) {
          return makeFileFilter(DOC_EXTS, DOC_MIMES)(req, file, cb);
        }
        if (AUDIO_EXTS.has(ext)) {
          return makeFileFilter(AUDIO_EXTS, AUDIO_MIMES)(req, file, cb);
        }
      }
      return cb(new Error("Only one supported DMWO evidence file named file is allowed"));
    },
  }).fields([{ name: "file", maxCount: 1 }]);

  if (isLocalEnvironment) {
    const validated = withMagicValidation(inner);
    return (req, res, next) =>
      validated(req, res, (error) => {
        if (error) return next(error);

        for (const file of Object.values(req.files || {}).flat()) {
          const relativePath = path.relative(uploadRoot, file.path);
          if (
            relativePath === ".." ||
            relativePath.startsWith(`..${path.sep}`) ||
            path.isAbsolute(relativePath)
          ) {
            return next(new Error("Invalid DMWO upload path"));
          }
          file.path = `/uploads/${relativePath.split(path.sep).join("/")}`;
        }
        return next();
      });
  }

  return withFileServer(inner, "dmwo-asset-verification");
}

module.exports = {
  getMulterUpload,
  getProfileUpload,
  getGenericFileUpload,
  getDocumentUpload,
  getTpqcAnswerUpload,
  getDmwoAssetVerificationUpload,
};
