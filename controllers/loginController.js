const db = require("../models");
const utils = require("../utils/generateUniqueId");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const svgCaptcha = require("svg-captcha");
const { getCurrentISTTime } = require("../utils/date");
const { decryptStringWithPrivateKey } = require("../utils/crypto");
const { hashSensitiveValue } = require("../utils/userSensitiveFields");
const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resNotFound,
  resErrorOccured,
  resReqError,
} = require("../utils/response");


const STATIC_OTP = "1234";
const CAPTCHA_CHARSET = "abcdefghijklmnopqrstuvwxyz0123456789";

const login = async (req, res) => {
  try {
    const { phoneNumber } = req.body;

    if (!phoneNumber) return resReqError(res, "Phone number is required");

    let user = null;
    const allUsers = await db.users.findAll({ where: { isActive: true } });
    for (const u of allUsers) {
      if (!u.phoneNumber) continue;
      try {
        const decryptedPhone = await decryptStringWithPrivateKey(
          String(u.phoneNumber),
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
        if (decryptedPhone === phoneNumber) {
          user = u;
          break;
        }
      } catch (error) {
        continue;
      }
    }

    if (!user) return resReqError(res, "User not exist");
    if (user.isActive === false) return resReqError(res, "User is inactive");
    await db.otps.create({
      phoneNumber,
      otp: STATIC_OTP,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    });

    return resFound(res, {
      message: "OTP generated. Please enter OTP to continue.",
      otp: STATIC_OTP,
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const verifyOtp = async (req, res) => {
  try {
    const { phoneNumber, otp } = req.body;

    if (!phoneNumber || !otp) return resReqError(res, "Phone number and OTP are required");

    const otpRecord = await db.otps.findOne({
      where: {
        phoneNumber,
        otp,
        isUsed: false,
      },
      order: [["createdAt", "DESC"]],
    });

    if (!otpRecord) return resReqError(res, "Invalid OTP");

    if (otpRecord.expiresAt < new Date()) return resReqError(res, "OTP expired");

    otpRecord.isUsed = true;
    await otpRecord.save();

    let user = null;
    const allUsers = await db.users.findAll({ where: { isActive: true } });
    for (const u of allUsers) {
      if (!u.phoneNumber) continue;
      try {
        const decryptedPhone = await decryptStringWithPrivateKey(
          String(u.phoneNumber),
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
        if (decryptedPhone === phoneNumber) {
          user = u;
          break;
        }
      } catch (error) {
        continue;
      }
    }

    if (!user) return resReqError(res, "User not exist");

    const token = jwt.sign(
      { userId: user.Id, phoneNumber },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
    );

    return resFound(res, {
      message: "Login successful",
      token,
      user,
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const webLogin = async (req, res) => {
  try {
    const {
      username: encryptedUsername,
      password: encryptedPassword,
      captchaText: encryptedCaptchaText,
      captchaId: encryptedCaptchaId,
    } = req.body;

    if (!encryptedUsername || !encryptedPassword || !encryptedCaptchaText || !encryptedCaptchaId) {
      return resReqError(res, "username, password, captchaText and captchaId are required");
    }

    let username;
    let password;
    let captchaText;
    let captchaId;
    try {
      // Helper to check if string needs decryption (JWE starts with eyJ)
      const needsDecryption = (str) => typeof str === "string" && str.startsWith("eyJ");

      username = needsDecryption(encryptedUsername)
        ? await decryptStringWithPrivateKey(encryptedUsername, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
        : encryptedUsername;
        
      password = needsDecryption(encryptedPassword)
        ? await decryptStringWithPrivateKey(encryptedPassword, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
        : encryptedPassword;
        
      captchaText = needsDecryption(encryptedCaptchaText)
        ? await decryptStringWithPrivateKey(encryptedCaptchaText, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
        : encryptedCaptchaText;
        
      captchaId = needsDecryption(encryptedCaptchaId)
        ? await decryptStringWithPrivateKey(encryptedCaptchaId, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
        : encryptedCaptchaId;
    } catch (decryptError) {
      console.log("DECRYPTION ERROR: ", decryptError);
      return resReqError(res, "Decryption error");
    }

    let user = null;
    const allUsers = await db.users.findAll({
      where: { isActive: true },
      include: {
        model: db.roles,
        as: "role",
      },
    });

    for (const u of allUsers) {
      if (!u.username) continue;
      try {
        const decryptedUsername = await decryptStringWithPrivateKey(
          String(u.username),
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
        if (decryptedUsername === username) {
          user = u;
          break;
        }
      } catch (error) {
        // Skip users where username is not decryptable with current key.
        continue;
      }
    }

    if (!user) {
      return resReqError(res, "wrong credentials");
    }
    if (user.isActive === false) {
      return resReqError(res, "User is inactive");
    }

    const phoneNumber = user.phoneNumber;

    let valid = false;
    if (user.passwordHash) {
      // If it's a bcrypt hash, use bcrypt.compare. Otherwise, fall back to direct compare (for legacy data).
      if (user.passwordHash.startsWith("$2")) {
        valid = await bcrypt.compare(password, user.passwordHash);
      } else {
        valid = user.passwordHash === password;
      }
    }

    if (!valid) {
      return resReqError(res, "wrong credentials");
    }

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

    const token = jwt.sign(
      { userId: user.Id, phoneNumber },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
    );

    const userData = user.toJSON ? user.toJSON() : user;
    delete userData.passwordHash;

    return resFound(res, {
      message: "Login successful",
      token,
      user: userData,
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const generateCaptcha = async (req, res) => {
  try {
    const captcha = svgCaptcha.create({
      size: 4,
      noise: 2,
      color: false,
      width: 160,
      height: 60,
      fontSize: 52,
      charPreset: CAPTCHA_CHARSET,
      ignoreChars: "",
    });

    const captchaText = captcha.text;
    console.log(`[CAPTCHA_DEBUG] captchaText=${captchaText}`);
    const captchaEntry = await db.captchas.create({
      captchaText: await hashSensitiveValue(captchaText),
      captchaExpiryTime: new Date(getCurrentISTTime().getTime() + 60 * 1000),
    });

    const blurredSvg = captcha.data
      .replace(
        "<svg",
        '<svg'
      )
      .replace(
        ">",
        '><defs><filter id="captchaBlur"><feGaussianBlur stdDeviation="1.1" /></filter></defs>'
      )
      .replace(/<text /g, '<text filter="url(#captchaBlur)" ');

    return resFound(res, {
      captchaId: captchaEntry.Id,
      captchaImage: blurredSvg,
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

module.exports = {login,verifyOtp,webLogin,generateCaptcha};