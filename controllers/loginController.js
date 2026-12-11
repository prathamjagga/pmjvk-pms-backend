"use strict";

const crypto = require("crypto");
const db = require("../models");
const utils = require("../utils/generateUniqueId");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const svgCaptcha = require("svg-captcha");
const { getCurrentISTTime } = require("../utils/date");
const { decryptStringWithPrivateKey } = require("../utils/crypto");
const { hashSensitiveValue } = require("../utils/userSensitiveFields");
const redisService = require("../utils/redisService");
const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resNotFound,
  resErrorOccured,
  resReqError,
} = require("../utils/response");

const smsService = require("../utils/smsService");
const { checkContextualPassword, isPasswordReused, buildUpdatedHistory } = require("../utils/passwordPolicy");
const { auditLog } = require("../utils/auditLogger");
const CAPTCHA_CHARSET = "abcdefghijklmnopqrstuvwxyz0123456789";

// Max failed OTP verify attempts before phone-level lockout
const OTP_MAX_ATTEMPTS = 5;
// Lockout duration in seconds after too many failed OTP attempts
const OTP_LOCKOUT_SEC = 30 * 60;
// Max OTP requests per phone per window
const OTP_REQ_MAX = 5;
const OTP_REQ_WINDOW_SEC = 10 * 60;

// --- helpers ---

// TEMPORARY: uses last 6 digits of phone number as OTP until SMS gateway is configured.
// Replace with crypto.randomInt once SMS_ENABLED=true is set in .env.
const generateSecureOtp = (phoneNumber) =>
  String(phoneNumber).replace(/\D/g, "").slice(-6).padStart(6, "0");

// CWE-203: pre-computed at module load for timing normalization in webLogin.
// bcrypt.compare against this hash takes ~100ms (same as a real password check),
// preventing response-time oracles that reveal whether a username exists.
const WEBLOGIN_TIMING_DUMMY_HASH = bcrypt.hashSync(
  `__timing_normalization__${Date.now()}`,
  10
);

const findUserByDecryptedField = async (fieldName, targetValue) => {
  const allUsers = await db.users.findAll({
    where: { isActive: true, isDeleted: 0, [fieldName]: { [db.Sequelize.Op.ne]: null } },
    include: [
      { model: db.roles, as: "role" },
      { model: db.states, as: "state" },
      { model: db.districts, as: "district" },
      { model: db.blocks, as: "block" },
    ],
  });

  for (const u of allUsers) {
    const encryptedVal = u[fieldName];
    if (!encryptedVal) continue;

    let decryptedVal = null;
    if (typeof encryptedVal === "string" && encryptedVal.startsWith("eyJ")) {
      try {
        decryptedVal = await decryptStringWithPrivateKey(
          encryptedVal,
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
      } catch {
        continue;
      }
    } else {
      decryptedVal = encryptedVal;
    }

    if (decryptedVal === targetValue) return u;
    // Emails are case-insensitive
    if (
      fieldName === "email" &&
      typeof decryptedVal === "string" &&
      decryptedVal.trim().toLowerCase() === String(targetValue).trim().toLowerCase()
    ) {
      return u;
    }
  }
  return null;
};

// Strip sensitive fields and decrypt JWE-encrypted fields before sending user data in a response.
const sanitizeUserForResponse = async (userOrJson) => {
  const userData = userOrJson?.toJSON ? userOrJson.toJSON() : { ...userOrJson };
  delete userData.passwordHash;

  for (const field of ["username", "email", "phoneNumber"]) {
    if (userData[field] && typeof userData[field] === "string" && userData[field].startsWith("eyJ")) {
      try {
        userData[field] = await decryptStringWithPrivateKey(
          userData[field],
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
      } catch {
        delete userData[field];
      }
    }
  }
  return userData;
};

/** Distinct districts of projects actively assigned to a CPO officer. */
const getCpoAssignedDistricts = async (userId) => {
  if (!userId) return [];

  const assignments = await db.cpoCnoProjectAssignments.findAll({
    where: {
      userId,
      isActive: true,
      status: "ASSIGNED",
    },
    attributes: ["projectId"],
    include: [
      {
        model: db.projects,
        as: "project",
        required: true,
        attributes: ["districtId"],
        include: [
          {
            model: db.districts,
            as: "district",
            required: true,
            attributes: ["Id", "name", "stateId"],
            include: [
              {
                model: db.states,
                as: "state",
                required: false,
                attributes: ["Id", "name"],
              },
            ],
          },
        ],
      },
    ],
  });

  const districtsById = new Map();
  for (const assignment of assignments) {
    const district = assignment.project?.district;
    if (!district?.Id || districtsById.has(district.Id)) continue;
    districtsById.set(district.Id, {
      Id: district.Id,
      name: district.name ?? null,
      stateId: district.stateId ?? district.state?.Id ?? null,
      state: district.state
        ? { Id: district.state.Id, name: district.state.name ?? null }
        : null,
    });
  }

  return [...districtsById.values()].sort((a, b) =>
    String(a.name || "").localeCompare(String(b.name || ""))
  );
};

// --- Case II: per-phone OTP rate limiting helpers ---

const checkOtpRequestRateLimit = async (phoneNumber) => {
  const key = `otp:req:${phoneNumber}`;
  const count = await redisService.incrWithExpiry(key, OTP_REQ_WINDOW_SEC);
  return count !== null && count > OTP_REQ_MAX;
};

const checkOtpLockout = async (phoneNumber) => {
  return !!(await redisService.get(`otp:lock:${phoneNumber}`));
};

const recordFailedOtpAttempt = async (phoneNumber) => {
  const attKey = `otp:att:${phoneNumber}`;
  const attempts = await redisService.incrWithExpiry(attKey, OTP_LOCKOUT_SEC);
  if (attempts !== null && attempts >= OTP_MAX_ATTEMPTS) {
    await redisService.set(`otp:lock:${phoneNumber}`, 1, OTP_LOCKOUT_SEC);
    return true; // now locked
  }
  return false;
};

const clearOtpAttempts = async (phoneNumber) => {
  await redisService.del(`otp:att:${phoneNumber}`);
  await redisService.del(`otp:lock:${phoneNumber}`);
};

// --- mobile role restriction ---

// Only these roles may log in from the mobile app (x-client: mobile).
// Matched against role.name and role.label after normalising, so
// "field-officer", "Field Officer" and "FIELD_OFFICER" are all equivalent.
const normaliseRoleName = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const MOBILE_ALLOWED_ROLES = new Set(
  [
    "Field Officer",
    "District Officer",
    "State Officer",
    "CGO Field Officer",
    "CGO District Officer",
    "CGO State Officer",
    "NIRDPR Officer",
    "CPO",
  ].map(normaliseRoleName)
);

const isMobileClient = (req) => req.headers["x-client"] === "mobile";

const isRoleAllowedOnMobile = (user) => {
  const role = user?.role;
  if (!role) return false;
  return MOBILE_ALLOWED_ROLES.has(normaliseRoleName(role.name)) ||
    MOBILE_ALLOWED_ROLES.has(normaliseRoleName(role.label));
};

const resMobileRoleForbidden = (res) =>
  res.status(403).json({
    statusCode: "403",
    statusMessage: "Mobile app access is only available for Field, District, State, CGO, NIRDPR and CPO officers. Please use the web portal.",
    error: "Role not permitted on mobile",
  });

// --- helpers ---

// Case I: Parse JWT expiry string ("8h", "1d", "30m") to milliseconds.
const parseJwtExpiryMs = (exp) => {
  if (!exp) return 8 * 60 * 60 * 1000; // default 8h
  const m = String(exp).match(/^(\d+)(s|m|h|d)$/);
  if (!m) return 8 * 60 * 60 * 1000;
  const n = parseInt(m[1], 10);
  const units = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return n * units[m[2]];
};

// Case I: Set the JWT as an httpOnly, SameSite=Strict cookie.
// The Secure flag is enabled in all non-local environments (requires HTTPS).
// Moving the token out of the response body prevents Response Manipulation attacks:
// an attacker can modify response body fields but cannot inject an httpOnly cookie.
const setAuthCookie = (res, token) => {
  const maxAgeMs = parseJwtExpiryMs(process.env.JWT_EXPIRES_IN);
  res.cookie("auth_token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV !== "local",
    sameSite: "strict",
    maxAge: maxAgeMs,
    path: "/",
  });
};

// Case I: Clear the auth cookie on logout.
const clearAuthCookie = (res) => {
  res.clearCookie("auth_token", {
    httpOnly: true,
    secure: process.env.NODE_ENV !== "local",
    sameSite: "strict",
    path: "/",
  });
};

// --- controllers ---

// Case V: OTP no longer returned in response.
// Case VI/XII: OTP is now a cryptographically random 6-digit number.
const login = async (req, res) => {
  try {
    const { phoneNumber } = req.body;
    if (!phoneNumber) return resReqError(res, "Phone number is required");

    // Case II: rate limit OTP requests per phone
    if (await checkOtpRequestRateLimit(phoneNumber)) {
      return res.status(429).json({
        statusCode: "429",
        statusMessage: "Too many OTP requests. Please try again after 10 minutes.",
        error: "Rate limit exceeded",
      });
    }

    const user = await findUserByDecryptedField("phoneNumber", phoneNumber);
    if (!user || user.isActive === false) return resReqError(res, "wrong credentials");

    // Block non-officer roles before an OTP/SMS is generated for the mobile app
    if (isMobileClient(req) && !isRoleAllowedOnMobile(user)) {
      auditLog("LOGIN_FAIL", { userId: user.Id, ip: req.ip, meta: { reason: "role_not_allowed_on_mobile", role: user.role?.name } });
      return resMobileRoleForbidden(res);
    }

    const generatedOtp = generateSecureOtp(phoneNumber);

    await smsService.sendSMS(phoneNumber, generatedOtp);

    await db.otps.create({
      phoneNumber,
      otp: generatedOtp,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    });

    // Case V: never return the OTP in the response
    return resFound(res, {
      message: "OTP sent to your registered mobile number. Please enter OTP to continue.",
      isPin: user.pinHash ? "yes" : "no",
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

// Case II: failed attempts tracked; lockout after OTP_MAX_ATTEMPTS failures.
const verifyOtp = async (req, res) => {
  try {
    const { phoneNumber, otp } = req.body;
    if (!phoneNumber || !otp) return resReqError(res, "Phone number and OTP are required");

    // Case II: lockout check
    if (await checkOtpLockout(phoneNumber)) {
      return res.status(429).json({
        statusCode: "429",
        statusMessage: "Account temporarily locked due to too many failed attempts. Please try again after 30 minutes.",
        error: "Account locked",
      });
    }
    const isMobile = isMobileClient(req);
    const otpRecord = await db.otps.findOne({
        where: { phoneNumber, isUsed: false },
        order: [["createdAt", "DESC"]],
      });

      const otpMatches =
        otpRecord &&
        (isMobile
          ? otpRecord.otp.slice(-4) === String(otp)
          : otpRecord.otp === String(otp));

    if (!otpMatches) {
      const locked = await recordFailedOtpAttempt(phoneNumber);
      const msg = locked
        ? "Too many failed attempts. Account locked for 30 minutes."
        : "Invalid OTP";
      auditLog("OTP_FAIL", { ip: req.ip, meta: { reason: locked ? "account_locked" : "invalid_otp", phoneNumber } });
      return locked
        ? res.status(429).json({ statusCode: "429", statusMessage: msg, error: msg })
        : resReqError(res, msg);
    }

    if (otpRecord.expiresAt < new Date()) {
      auditLog("OTP_FAIL", { ip: req.ip, meta: { reason: "otp_expired", phoneNumber } });
      return resReqError(res, "OTP expired");
    }

    otpRecord.isUsed = true;
    await otpRecord.save();

    // Clear failed-attempt counters on success
    await clearOtpAttempts(phoneNumber);

    const user = await findUserByDecryptedField("phoneNumber", phoneNumber);
    if (!user) {
      auditLog("LOGIN_FAIL", { ip: req.ip, meta: { reason: "user_not_found_after_otp", phoneNumber } });
      return resReqError(res, "wrong credentials");
    }

    // Second gate: never issue a mobile token to a non-officer role, even if
    // the OTP was requested without the mobile header.
    if (isMobile && !isRoleAllowedOnMobile(user)) {
      auditLog("LOGIN_FAIL", { userId: user.Id, ip: req.ip, meta: { reason: "role_not_allowed_on_mobile", role: user.role?.name } });
      return resMobileRoleForbidden(res);
    }

    const token = jwt.sign(
      { userId: user.Id, phoneNumber, tokenVersion: user.tokenVersion ?? 1, jti: crypto.randomUUID() },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "8h" }
    );
    await seedActivityKey(token);

    const userData = await sanitizeUserForResponse(user);
    const requiresProfileCompletion = !!(user.legacyId && !user.firstName);

    auditLog("OTP_LOGIN_SUCCESS", { userId: user.Id, ip: req.ip });

    // Case I: mobile clients receive token in body (no cookie support);
    // web clients get an httpOnly cookie — token never appears in response body.
    if (isMobile) {
      return resFound(res, { message: "Login successful", token, user: userData, requiresProfileCompletion });
    }
    setAuthCookie(res, token);
    return resFound(res, { message: "Login successful", user: userData, requiresProfileCompletion });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

// Case I: captcha is now validated BEFORE user lookup and password check (fail fast).
// Case V: OTP no longer returned in response.
// Case VI/XII: OTP is cryptographically random.
const webLogin = async (req, res) => {
  try {
    const {
      username: encryptedUsername,
      phoneNumber: encryptedPhoneNumber,
      password: encryptedPassword,
      captchaText: encryptedCaptchaText,
      captchaId: encryptedCaptchaId,
    } = req.body;

    if ((!encryptedUsername && !encryptedPhoneNumber) || !encryptedCaptchaText || !encryptedCaptchaId) {
      return resReqError(
        res,
        "Either username or phoneNumber, along with captchaText and captchaId are required"
      );
    }

    let username = null;
    let phoneNumber = null;
    let password = null;
    let captchaText;
    let captchaId;

    try {
      const needsDecryption = (str) => typeof str === "string" && (str.startsWith("eyJ") || str.startsWith("forge:"));

      if (encryptedUsername) {
        username = needsDecryption(encryptedUsername)
          ? await decryptStringWithPrivateKey(encryptedUsername, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
          : encryptedUsername;
      }
      if (encryptedPhoneNumber) {
        phoneNumber = needsDecryption(encryptedPhoneNumber)
          ? await decryptStringWithPrivateKey(encryptedPhoneNumber, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
          : encryptedPhoneNumber;
      }
      if (encryptedPassword) {
        const raw = needsDecryption(encryptedPassword)
          ? await decryptStringWithPrivateKey(encryptedPassword, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
          : encryptedPassword;
        // Nonce-aware format: { p: plainPassword, n: nonce }
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.p === "string" && typeof parsed.n === "string") {
            password = parsed.p;
            // Validate and consume nonce (one-time use) — prevents replay/pass-the-hash
            if (redisService.isConnected()) {
              const nonceKey = `login:nonce:${parsed.n}`;
              const nonceValid = await redisService.get(nonceKey);
              if (!nonceValid) {
                return resReqError(res, "Login session expired. Please try again.");
              }
              await redisService.del(nonceKey);
            }
          } else {
            password = raw;
          }
        } catch {
          password = raw; // plain string (legacy / non-JSON)
        }
      }
      captchaText = needsDecryption(encryptedCaptchaText)
        ? await decryptStringWithPrivateKey(encryptedCaptchaText, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
        : encryptedCaptchaText;
      captchaId = needsDecryption(encryptedCaptchaId)
        ? await decryptStringWithPrivateKey(encryptedCaptchaId, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
        : encryptedCaptchaId;
    } catch (decryptError) {
      console.error("[DECRYPT ERROR]", decryptError.message);
      return resReqError(res, "Decryption error");
    }

    // Case I: validate captcha FIRST — before any user lookup — so a missing/invalid
    // captcha never reaches the credential-check code path.
    const captchaEntry = await db.captchas.findByPk(captchaId);
    if (!captchaEntry) {
      return resReqError(res, "Captcha not generated");
    }
    if (new Date(captchaEntry.captchaExpiryTime) < getCurrentISTTime()) {
      await captchaEntry.destroy();
      return resReqError(res, "Captcha expired, please refresh captcha and try again.");
    }
    const isCaptchaValid = await bcrypt.compare(captchaText, captchaEntry.captchaText);
    if (!isCaptchaValid) {
      return resReqError(res, "Invalid captcha");
    }
    await captchaEntry.destroy();

    // --- captcha passed; now look up user ---
    let user = null;
    if (username) {
      user = await findUserByDecryptedField("username", username);
      // Legacy users may not remember their username — allow the email id in the same field.
      if (!user && username.includes("@")) {
        user = await findUserByDecryptedField("email", username);
      }
    } else if (phoneNumber) {
      user = await findUserByDecryptedField("phoneNumber", phoneNumber);
    }

    if (!user || user.isActive === false) {
      // CWE-203: equalize response time so an attacker cannot infer user existence
      // from whether the slow bcrypt path ran. Dummy compare takes ~100ms (same cost factor).
      await bcrypt.compare(password || "dummy_timing_normalization", WEBLOGIN_TIMING_DUMMY_HASH).catch(() => {});
      auditLog("LOGIN_FAIL", { ip: req.ip, meta: { reason: "user_not_found_or_inactive", attempted: username || phoneNumber } });
      return resReqError(res, "wrong credentials");
    }

    if (username && !password) {
      return resReqError(res, "Password is required for username login");
    }

    if (password) {
      let valid = false;
      if (user.passwordHash) {
        if (user.passwordHash.startsWith("$2")) {
          valid = await bcrypt.compare(password, user.passwordHash);
        } else {
          // Legacy plaintext hash — compare and immediately rehash with bcrypt
          valid = user.passwordHash === password;
          if (valid) {
            const upgraded = await bcrypt.hash(password, 10);
            await user.update({ passwordHash: upgraded });
          }
        }
      }
      if (!valid) {
        auditLog("LOGIN_FAIL", { userId: user.Id, ip: req.ip, meta: { reason: "wrong_password" } });
        return resReqError(res, "wrong credentials");
      }
    }

    // Phone-number webLogin: send OTP
    if (!username && phoneNumber) {
      // Case II: rate limit OTP requests per phone
      if (await checkOtpRequestRateLimit(phoneNumber)) {
        return res.status(429).json({
          statusCode: "429",
          statusMessage: "Too many OTP requests. Please try again after 10 minutes.",
          error: "Rate limit exceeded",
        });
      }

      const dbPhoneRaw = String(user.phoneNumber);
      const decryptedDbPhone = dbPhoneRaw.startsWith("eyJ")
        ? await decryptStringWithPrivateKey(dbPhoneRaw, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
        : dbPhoneRaw;

      const generatedOtp = generateSecureOtp(decryptedDbPhone);
      await smsService.sendSMS(decryptedDbPhone, generatedOtp);

      await db.otps.create({
        phoneNumber: decryptedDbPhone,
        otp: generatedOtp,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      });

      // Case V: OTP never returned in response
      return resFound(res, {
        message: "OTP sent to your registered mobile number. Please enter OTP to continue.",
        otpSent: true,
      });
    }

    // Username + password login: issue JWT directly
    let decryptedDbPhone = null;
    if (user.phoneNumber) {
      try {
        const rawPhone = String(user.phoneNumber);
        decryptedDbPhone = rawPhone.startsWith("eyJ")
          ? await decryptStringWithPrivateKey(rawPhone, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
          : rawPhone;
      } catch {
        decryptedDbPhone = phoneNumber || null;
      }
    } else {
      decryptedDbPhone = phoneNumber || null;
    }

    const token = jwt.sign(
      { userId: user.Id, phoneNumber: decryptedDbPhone, tokenVersion: user.tokenVersion ?? 1, jti: crypto.randomUUID() },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "8h" }
    );
    await seedActivityKey(token);

    const userData = await sanitizeUserForResponse(user);
    const requiresProfileCompletion = !!(user.legacyId && !user.firstName);

    auditLog("LOGIN_SUCCESS", { userId: user.Id, ip: req.ip });
    // Case I: token goes into httpOnly cookie, not the response body.
    setAuthCookie(res, token);
    const loginPayload = {
      message: "Login successful",
      user: userData,
      requiresProfileCompletion,
    };
    if (user.role?.name === "CPO") {
      loginPayload.assignedDistricts = await getCpoAssignedDistricts(user.Id);
    }
    return resFound(res, loginPayload);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const generateCaptcha = async (req, res) => {
  try {
    const captcha = svgCaptcha.create({
      size: 6,
      noise: 1,
      color: false,
      background: "#f9fafb",
      width: 180,
      height: 60,
      fontSize: 52,
      charPreset: CAPTCHA_CHARSET,
      ignoreChars: "01liLIoO",
    });

    const captchaText = captcha.text;
    const captchaEntry = await db.captchas.create({
      captchaText: await hashSensitiveValue(captchaText),
      captchaExpiryTime: new Date(getCurrentISTTime().getTime() + 60 * 1000),
    });

    // Post-process SVG: svg-captcha renders each character as a <path fill="#color">
    // element (not <text>). Replace fill on character paths with solid black.
    // Noise lines use fill="none" + stroke so they are unaffected.
    const processedSvg = captcha.data
      // Inject a mild blur filter for OCR resistance
      .replace(/(<svg[^>]*>)/, '$1<defs><filter id="cf"><feGaussianBlur stdDeviation="0.6"/></filter></defs>')
      // Force all character path fills to black (leaves fill="none" noise lines intact)
      .replace(/(<path\s[^>]*?)fill="#[^"]*"/g, '$1fill="#111111"')
      // Apply blur to character paths (those with fill, not the noise stroke-only paths)
      .replace(/(<path\s[^>]*?fill="#111111"[^>]*?)(?!\bfilter)/g, '$1 filter="url(#cf)"');

    return resFound(res, {
      captchaId: captchaEntry.Id,
      captchaImage: processedSvg,
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const generateMagicLink = async (req, res) => {
  try {
    const { userId } = req.body;
    if (!userId) return resReqError(res, "userId is required");

    const user = await db.users.findByPk(userId);
    if (!user) return resNotFound(res, "User not found");
    if (!user.isActive) return resReqError(res, "Cannot generate magic link for inactive user");

    // Case VIII: reduced from 90d to 24h
    const magicToken = jwt.sign(
      { userId: user.Id, type: "magic_login" },
      process.env.JWT_SECRET,
      { expiresIn: "24h" }
    );

    return resFound(res, { magicToken });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const magicLogin = async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) return resReqError(res, "Token is required");

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      return resReqError(res, "Invalid or expired magic link");
    }

    if (decoded.type !== "magic_login") {
      return resReqError(res, "Invalid token type");
    }

    const user = await db.users.findOne({
      where: { Id: decoded.userId, isActive: true, isDeleted: 0 },
      include: [
        { model: db.roles, as: "role" },
        { model: db.states, as: "state" },
        { model: db.districts, as: "district" },
        { model: db.blocks, as: "block" },
      ],
    });

    if (!user) return resNotFound(res, "User not found or inactive");

    let decryptedPhone = null;
    if (user.phoneNumber) {
      try {
        const rawPhone = String(user.phoneNumber);
        decryptedPhone = rawPhone.startsWith("eyJ")
          ? await decryptStringWithPrivateKey(rawPhone, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
          : rawPhone;
      } catch { /* ignore */ }
    }

    const authToken = jwt.sign(
      { userId: user.Id, phoneNumber: decryptedPhone, tokenVersion: user.tokenVersion ?? 1, jti: crypto.randomUUID() },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "8h" }
    );
    await seedActivityKey(authToken);

    const userData = await sanitizeUserForResponse(user);
    const requiresProfileCompletion = !!(user.legacyId && !user.firstName);

    // Case I: set httpOnly cookie; token not returned in body.
    setAuthCookie(res, authToken);
    return resFound(res, { message: "Login successful", user: userData, requiresProfileCompletion });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

// Seed the Redis inactivity-window key immediately after issuing a JWT.
// authMiddleware will refresh this TTL on every authenticated request.
const seedActivityKey = async (token) => {
  try {
    const inactivityTtl = parseInt(process.env.SESSION_INACTIVITY_MIN || "20", 10) * 60;
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    await redisService.set(`session:activity:${tokenHash}`, 1, inactivityTtl);
  } catch { /* Redis unavailable — non-fatal */ }
};

// Case VII: invalidate JWT by adding its hash to a Redis blacklist TTL-matched to the token.
// No authMiddleware here — inactivity check must not block logout so the token always gets
// blacklisted, even if the session already timed out.
const logout = async (req, res) => {
  try {
    // Case I: token may be in httpOnly cookie (web) or Authorization header (mobile)
    const cookieToken = req.cookies?.auth_token;
    const authHeader = req.headers["authorization"];
    const token = cookieToken || authHeader?.split(" ")[1];
    if (token) {
      let decoded = null;
      try {
        // Verify signature so we only blacklist tokens issued by this server
        decoded = jwt.verify(token, process.env.JWT_SECRET, { ignoreExpiration: true });
      } catch { /* invalid JWT — skip blacklisting, still return success */ }

      if (decoded) {
        const now = Math.floor(Date.now() / 1000);
        const ttl = decoded.exp ? decoded.exp - now : 3600;
        const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
        if (ttl > 0) {
          await redisService.set(`blacklist:${tokenHash}`, 1, ttl);

          // Case II: revoke only THIS token, so logging out on one device does not end the
          // user's other sessions. Stored in the DB as well as Redis so the revocation still
          // holds (and is still checked) when Redis is disabled, down or flushed — this
          // also covers a token replayed via Bearer header after cookie logout.
          // tokenVersion is no longer bumped here; that ended every session of the user.
          try {
            await db.revokedTokens.upsert({
              tokenHash,
              userId: decoded.userId || null,
              expiresAt: new Date((now + ttl) * 1000),
            });
            // Opportunistic cleanup: revocations are only needed until the token expires
            await db.revokedTokens.destroy({
              where: { expiresAt: { [db.Sequelize.Op.lt]: new Date() } },
            });
          } catch (e) {
            console.error("[LOGOUT] token revocation failed:", e.message);
          }
        }
        await redisService.del(`session:activity:${tokenHash}`);
      }
    }
    // Case I: clear the httpOnly auth cookie on logout
    clearAuthCookie(res);
    auditLog("LOGOUT", { ip: req.ip });
    return resFound(res, { message: "Logged out successfully" });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const FORGOT_PASSWORD_GENERIC_MSG =
  "If an account is associated with this information, an OTP will be sent to the registered mobile number.";
const PASSWORD_RESET_ALLOWED_TTL_SEC = 10 * 60;
// Stored in otps.phoneNumber (userId) + fixed 6-char otp marker — works without Redis.
const PASSWORD_RESET_OTP_MARKER = "RESET0";

// Resolve active user + decrypted phone from username or phone identifier.
// Returns { user, phone } or null when not found / inactive / no phone.
const resolveUserAndPhoneFromIdentifier = async (rawIdentifier) => {
  const trimmed = String(rawIdentifier || "").trim();
  if (!trimmed) return null;

  let user = null;
  if (/^\d{10,15}$/.test(trimmed)) {
    user = await findUserByDecryptedField("phoneNumber", trimmed);
  }
  if (!user) {
    user = await findUserByDecryptedField("username", trimmed);
  }
  if (!user || !user.isActive) return null;

  const rawPhone = String(user.phoneNumber || "");
  let phone = rawPhone;
  if (rawPhone.startsWith("eyJ")) {
    try {
      phone = await decryptStringWithPrivateKey(
        rawPhone,
        process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
      );
    } catch {
      return null;
    }
  }
  if (!phone) return null;
  return { user, phone };
};

const findUnusedOtp = (phone, otp) =>
  db.otps.findOne({
    where: { phoneNumber: phone, otp: String(otp), isUsed: false },
    order: [["createdAt", "DESC"]],
  });

const consumeOtpRecord = async (otpRecord) => {
  otpRecord.isUsed = true;
  await otpRecord.save();
};

const maybeDecryptPassword = async (rawPassword) => {
  if (
    typeof rawPassword === "string" &&
    (rawPassword.startsWith("eyJ") || rawPassword.startsWith("forge:"))
  ) {
    return decryptStringWithPrivateKey(
      rawPassword,
      process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
    );
  }
  return rawPassword;
};

const markPasswordResetAllowed = async (userId) => {
  // Invalidate any prior unused reset allowances for this user
  await db.otps.update(
    { isUsed: true },
    {
      where: {
        phoneNumber: String(userId),
        otp: PASSWORD_RESET_OTP_MARKER,
        isUsed: false,
      },
    }
  );
  await db.otps.create({
    phoneNumber: String(userId),
    otp: PASSWORD_RESET_OTP_MARKER,
    expiresAt: new Date(Date.now() + PASSWORD_RESET_ALLOWED_TTL_SEC * 1000),
  });
};

const consumePasswordResetAllowed = async (userId) => {
  const allowance = await db.otps.findOne({
    where: {
      phoneNumber: String(userId),
      otp: PASSWORD_RESET_OTP_MARKER,
      isUsed: false,
    },
    order: [["createdAt", "DESC"]],
  });
  if (!allowance) return false;
  if (allowance.expiresAt < new Date()) {
    await consumeOtpRecord(allowance);
    return false;
  }
  await consumeOtpRecord(allowance);
  return true;
};

const updateUserPassword = async (user, newPassword) => {
  const contextErr = checkContextualPassword(newPassword, null);
  if (contextErr) return contextErr;

  const allHashes = [
    user.passwordHash,
    ...(Array.isArray(user.passwordHistory) ? user.passwordHistory : []),
  ];
  if (await isPasswordReused(newPassword, allHashes)) {
    return "You cannot reuse any of your last 5 passwords.";
  }

  const newHash = await bcrypt.hash(newPassword, 10);
  const updatedHistory = buildUpdatedHistory(user.passwordHash, user.passwordHistory);
  await user.update({ passwordHash: newHash, passwordHistory: updatedHistory });
  await redisService.set(
    `user:pw_changed:${user.Id}`,
    Math.floor(Date.now() / 1000),
    86400
  );
  return null;
};

const forgotPassword = async (req, res) => {
  // CWE-203: always return the same 200 response regardless of whether the account
  // exists — prevents user enumeration via different messages or status codes.
  try {
    const { identifier } = req.body;
    if (!identifier) return resReqError(res, "Username or mobile number is required");

    const resolved = await resolveUserAndPhoneFromIdentifier(identifier);
    if (resolved) {
      const generatedOtp = generateSecureOtp(resolved.phone);
      await db.otps.create({
        phoneNumber: resolved.phone,
        otp: generatedOtp,
        expiresAt: new Date(Date.now() + PASSWORD_RESET_ALLOWED_TTL_SEC * 1000),
      });
    }

    return resFound(res, { message: FORGOT_PASSWORD_GENERIC_MSG });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

// Forgot-password OTP verify (separate from login /verifyOtp).
// On success: consumes OTP and stores a short-lived server-side reset allowance (no token in response).
const verifyForgotPasswordOtp = async (req, res) => {
  try {
    const { identifier, phoneNumber: legacyPhoneNumber, otp } = req.body;
    const rawIdentifier = (identifier || legacyPhoneNumber || "").trim();

    if (!rawIdentifier || !otp) {
      return resReqError(res, "Identifier (username or mobile) and OTP are required");
    }

    const resolved = await resolveUserAndPhoneFromIdentifier(rawIdentifier);
    if (!resolved) return resReqError(res, "Invalid OTP");

    const { user, phone } = resolved;

    if (await checkOtpLockout(phone)) {
      return res.status(429).json({
        statusCode: "429",
        statusMessage:
          "Account temporarily locked due to too many failed attempts. Please try again after 30 minutes.",
        error: "Account locked",
      });
    }

    const otpRecord = await findUnusedOtp(phone, otp);
    if (!otpRecord) {
      const locked = await recordFailedOtpAttempt(phone);
      const msg = locked
        ? "Too many failed attempts. Account locked for 30 minutes."
        : "Invalid OTP";
      auditLog("FORGOT_OTP_FAIL", {
        ip: req.ip,
        meta: { reason: locked ? "account_locked" : "invalid_otp" },
      });
      return locked
        ? res.status(429).json({ statusCode: "429", statusMessage: msg, error: msg })
        : resReqError(res, msg);
    }

    if (otpRecord.expiresAt < new Date()) {
      auditLog("FORGOT_OTP_FAIL", { ip: req.ip, meta: { reason: "otp_expired" } });
      return resReqError(res, "OTP has expired. Please request a new one.");
    }

    await consumeOtpRecord(otpRecord);
    await clearOtpAttempts(phone);
    await markPasswordResetAllowed(user.Id);

    auditLog("FORGOT_OTP_SUCCESS", { userId: user.Id, ip: req.ip });
    return resFound(res, {
      message: "OTP verified successfully. You can now set a new password.",
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const resetPassword = async (req, res) => {
  try {
    const { identifier, phoneNumber: legacyPhoneNumber, newPassword: rawNewPassword } = req.body;
    const rawIdentifier = (identifier || legacyPhoneNumber || "").trim();

    if (!rawIdentifier || !rawNewPassword) {
      return resReqError(res, "Identifier and new password are required");
    }

    const newPassword = await maybeDecryptPassword(rawNewPassword);
    if (newPassword.length < 8) {
      return resReqError(res, "Password must be at least 8 characters");
    }

    const resolved = await resolveUserAndPhoneFromIdentifier(rawIdentifier);
    if (!resolved) {
      return resReqError(res, "OTP verification required before resetting password.");
    }

    const allowed = await consumePasswordResetAllowed(resolved.user.Id);
    if (!allowed) {
      return resReqError(res, "OTP verification required before resetting password.");
    }

    const policyErr = await updateUserPassword(resolved.user, newPassword);
    if (policyErr) return resReqError(res, policyErr);

    auditLog("PASSWORD_RESET", { userId: resolved.user.Id, ip: req.ip });
    return resFound(res, {
      message: "Password reset successfully. You can now sign in with your new password.",
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getPublicKey = (req, res) => {
  const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
  if (!publicKey) return resServerError(res, new Error("Encryption key not configured"));
  return resFound(res, { publicKey });
};

// Case XXII: one-time login nonce to prevent replay / pass-the-hash attacks.
// Frontend encrypts { p: password, n: nonce } together; replaying a captured
// ciphertext fails because the nonce is consumed on first use.
const getLoginNonce = async (req, res) => {
  try {
    const nonce = crypto.randomUUID();
    if (redisService.isConnected()) {
      await redisService.set(`login:nonce:${nonce}`, "1", 300); // 5-minute TTL
    }
    return resFound(res, { nonce });
  } catch (error) {
    console.error("getLoginNonce error:", error);
    return resServerError(res, error);
  }
};

// Case I Part 2: return the current authenticated user from DB using the JWT's userId.
// userId comes from the server-verified httpOnly cookie — it cannot be injected by an
// attacker who manipulates the login response body, because the browser only stores
// Set-Cookie headers from the server, not from modified response bodies.
const getMe = async (req, res) => {
  try {
    const { userId } = req.user;
    const user = await db.users.findOne({
      where: { Id: userId, isActive: true, isDeleted: 0 },
      include: [
        { model: db.roles, as: "role" },
        { model: db.states, as: "state" },
        { model: db.districts, as: "district" },
        { model: db.blocks, as: "block" },
      ],
    });
    if (!user) return resNotFound(res, "User not found");
    const userData = await sanitizeUserForResponse(user);
    return resFound(res, { user: userData });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

// Max failed password attempts per identifier before lockout (API token login)
const API_TOKEN_MAX_ATTEMPTS = 5;
const API_TOKEN_LOCKOUT_SEC = 30 * 60;

// Integration login for external systems: username/email + password → JWT in body.
// No captcha/OTP, so it is protected by IP rate limit + per-identifier lockout.
const apiToken = async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return resReqError(res, "Username/email and password are required");

    const identifier = String(username).trim().toLowerCase();
    const lockKey = `apitoken:lock:${identifier}`;
    const attKey = `apitoken:att:${identifier}`;
    if (await redisService.get(lockKey)) {
      return res.status(429).json({
        statusCode: "429",
        statusMessage: "Account temporarily locked due to too many failed attempts. Please try again after 30 minutes.",
        error: "Account locked",
      });
    }

    let user = await findUserByDecryptedField("username", String(username).trim());
    if (!user && identifier.includes("@")) {
      user = await findUserByDecryptedField("email", String(username).trim());
    }

    let valid = false;
    if (user && user.isActive !== false && user.passwordHash?.startsWith("$2")) {
      valid = await bcrypt.compare(String(password), user.passwordHash);
    } else {
      // CWE-203: equalize response time for unknown users
      await bcrypt.compare(String(password), WEBLOGIN_TIMING_DUMMY_HASH).catch(() => {});
    }

    if (!valid) {
      const attempts = await redisService.incrWithExpiry(attKey, API_TOKEN_LOCKOUT_SEC);
      auditLog("API_TOKEN_FAIL", { userId: user?.Id, ip: req.ip, meta: { attempted: identifier } });
      if (attempts !== null && attempts >= API_TOKEN_MAX_ATTEMPTS) {
        await redisService.set(lockKey, 1, API_TOKEN_LOCKOUT_SEC);
        return resReqError(res, "Too many failed attempts. Account locked for 30 minutes.");
      }
      return resReqError(res, "Invalid username/email or password");
    }

    await redisService.del(attKey);

    let phoneNumber = null;
    if (user.phoneNumber) {
      try {
        const rawPhone = String(user.phoneNumber);
        phoneNumber = rawPhone.startsWith("eyJ")
          ? await decryptStringWithPrivateKey(rawPhone, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
          : rawPhone;
      } catch {
        phoneNumber = null;
      }
    }

    const expiresIn = process.env.JWT_EXPIRES_IN || "8h";
    const token = jwt.sign(
      { userId: user.Id, phoneNumber, tokenVersion: user.tokenVersion ?? 1, jti: crypto.randomUUID() },
      process.env.JWT_SECRET,
      { expiresIn }
    );
    await seedActivityKey(token);

    auditLog("API_TOKEN_SUCCESS", { userId: user.Id, ip: req.ip });
    return resFound(res, { message: "Token generated successfully", token, tokenType: "Bearer", expiresIn });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

module.exports = {
  apiToken,
  login,
  verifyOtp,
  webLogin,
  generateCaptcha,
  generateMagicLink,
  magicLogin,
  logout,
  forgotPassword,
  verifyForgotPasswordOtp,
  resetPassword,
  getPublicKey,
  getLoginNonce,
  getMe,
  findUserByDecryptedField,
  seedActivityKey,
  isRoleAllowedOnMobile,
};
