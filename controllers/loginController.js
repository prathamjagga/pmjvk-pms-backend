const db = require("../models");
const utils = require("../utils/generateUniqueId");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const svgCaptcha = require("svg-captcha");
const { getCurrentISTTime } = require("../utils/date");
const { compareSensitiveValue, hashSensitiveValue } = require("../utils/userSensitiveFields");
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

const findUserBySensitiveField = async (fieldName, plainValue) => {
  const users = await db.users.findAll({
    include: {
      model: db.roles,
      as: "role",
    },
  });

  for (const user of users) {
    if (await compareSensitiveValue(plainValue, user[fieldName])) {
      return user;
    }
  }

  return null;
};

const login = async (req, res) => {
  try {
    const { phoneNumber } = req.body;

    if (!phoneNumber) return resReqError(res, "Phone number is required");

    const user = await findUserBySensitiveField("phoneNumber", phoneNumber);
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

    const user = await findUserBySensitiveField("phoneNumber", phoneNumber);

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
    const { username, password, captchaText } = req.body;

    if (!username || !password || !captchaText) {
      return resReqError(res, "username, password and captchaText are required");
    }

    const user = await findUserBySensitiveField("username", username);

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

    if (!user.lastCaptchaText || !user.captchaExpiryTime) {
      return resReqError(res, "Captcha not generated");
    }

    if (new Date(user.captchaExpiryTime) < getCurrentISTTime()) {
      return resReqError(res, "Captcha expired, please refresh captcha and try again.");
    }

    const isCaptchaValid = await compareSensitiveValue(
      captchaText,
      user.lastCaptchaText
    );
    if (!isCaptchaValid) {
      return resReqError(res, "Invalid captcha");
    }

    user.lastCaptchaText = null;
    user.captchaExpiryTime = null;
    await user.save();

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

const generateCaptcha = async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return resReqError(res, "username and password are required");
    }

    const user = await findUserBySensitiveField("username", username);
    if (!user) {
      return res.status(401).send({
        statusCode: "401",
        statusMessage: "wrong credentials",
      });
    }

    let valid = false;
    if (user.passwordHash) {
      if (user.passwordHash.startsWith("$2")) {
        valid = await bcrypt.compare(password, user.passwordHash);
      } else {
        valid = user.passwordHash === password;
      }
    }

    if (!valid) {
      return res.status(401).send({
        statusCode: "401",
        statusMessage: "wrong credentials",
      });
    }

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
    // Debug log requested by user.
    console.log(`[CAPTCHA_DEBUG] username=${username} captchaText=${captchaText}`);
    user.lastCaptchaText = await hashSensitiveValue(captchaText);
    user.captchaExpiryTime = new Date(getCurrentISTTime().getTime() + 60 * 1000);
    await user.save();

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

    res.setHeader("Content-Type", "image/svg+xml");
    return res.status(200).send(blurredSvg);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

module.exports = {login,verifyOtp,webLogin,generateCaptcha};