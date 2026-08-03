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


const smsService = require("../utils/smsService");
const STATIC_OTP = "1234";
const CAPTCHA_CHARSET = "abcdefghijklmnopqrstuvwxyz0123456789";


const findUserByDecryptedField = async (fieldName, targetValue) => {
  const allUsers = await db.users.findAll({
    where: { isActive: true },
    include: [
      { model: db.roles, as: "role" },
      { model: db.states, as: "state" },
      { model: db.districts, as: "district" },
      { model: db.blocks, as: "block" }
    ]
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
      } catch (error) {
        continue;
      }
    } else {
      decryptedVal = encryptedVal;
    }

    if (decryptedVal === targetValue) {
      return u;
    }
  }
  return null;
};

const login = async (req, res) => {
  try {
    const { phoneNumber } = req.body;

    if (!phoneNumber) return resReqError(res, "Phone number is required");

    const user = await findUserByDecryptedField("phoneNumber", phoneNumber);

    if (!user) return resReqError(res, "User not exist");
    if (user.isActive === false) return resReqError(res, "User is inactive");

    // const generatedOtp = STATIC_OTP; // Static OTP "1234" for testing
    // OTP = last 4 digits of the phone number
    const generatedOtp = phoneNumber.toString().slice(-4);
    // await smsService.sendSMS(phoneNumber, generatedOtp); // Disabled to prevent SMS/calls

    await db.otps.create({
      phoneNumber,
      otp: generatedOtp,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    });

    return resFound(res, {
      message: "OTP generated. Please enter OTP to continue.",
      otp: generatedOtp,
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

    const user = await findUserByDecryptedField("phoneNumber", phoneNumber);

    if (!user) return resReqError(res, "User not exist");

    const token = jwt.sign(
      { userId: user.Id, phoneNumber },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
    );

    const userData = user.toJSON ? user.toJSON() : { ...user };
    delete userData.passwordHash;

    const decryptedFields = ["username", "email", "phoneNumber"];
    for (const field of decryptedFields) {
      if (userData[field] && typeof userData[field] === "string" && userData[field].startsWith("eyJ")) {
        try {
          userData[field] = await decryptStringWithPrivateKey(
            userData[field],
            process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
          );
        } catch (decryptError) {
          console.log(`[DECRYPT] Failed to decrypt field ${field}:`, decryptError.message);
        }
      }
    }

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
      return resReqError(res, "Either username or phoneNumber, along with captchaText and captchaId are required");
    }

    let username = null;
    let phoneNumber = null;
    let password = null;
    let captchaText;
    let captchaId;

    try {
      // Helper to check if string needs decryption (JWE starts with eyJ)
      const needsDecryption = (str) => typeof str === "string" && str.startsWith("eyJ");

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
        password = needsDecryption(encryptedPassword)
          ? await decryptStringWithPrivateKey(encryptedPassword, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY)
          : encryptedPassword;
      }
        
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
    if (username) {
      user = await findUserByDecryptedField("username", username);
    } else if (phoneNumber) {
      user = await findUserByDecryptedField("phoneNumber", phoneNumber);
    }

    if (!user) {
      return resReqError(res, "wrong credentials");
    }

    if (user.isActive === false) {
      return resReqError(res, "User is inactive");
    }

    if (username && !password) {
      return resReqError(res, "Password is required for username login");
    }

    if (password) {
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

    // Phone-number login (webLogin without username): keep OTP flow intact
    // so POST /login + verifyOtp phone flow is unchanged in behavior.
    if (!username && phoneNumber) {
      const dbPhoneNumber = user.phoneNumber;
      if (!dbPhoneNumber) {
        return resReqError(res, "No phone number registered for this account");
      }

      const decryptedDbPhone = await decryptStringWithPrivateKey(
        String(dbPhoneNumber),
        process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
      );

      // const generatedOtp = STATIC_OTP; // Static OTP "1234" for testing
      // OTP = last 4 digits of the phone number
      // OTP = last 4 digits of the requested phoneNumber
      const generatedOtp = phoneNumber.toString().slice(-4);
      // await smsService.sendSMS(decryptedDbPhone, generatedOtp); // Disabled to prevent SMS/calls

      await db.otps.create({
        phoneNumber: decryptedDbPhone,
        otp: generatedOtp,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      });

      return resFound(res, {
        message: "OTP generated and sent to registered mobile number. Please enter OTP to continue.",
        phoneNumber: decryptedDbPhone,
        otp: generatedOtp,
        otpSent: true,
      });
    }

    // --- OTP step disabled for username webLogin (username/password/captcha is enough) ---
    // const dbPhoneNumber = user.phoneNumber;
    // if (!dbPhoneNumber) {
    //   return resReqError(res, "No phone number registered for this account");
    // }
    //
    // const decryptedDbPhone = await decryptStringWithPrivateKey(
    //   String(dbPhoneNumber),
    //   process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
    // );
    // const generatedOtp = STATIC_OTP; // Static OTP "1234" for testing
    // // await smsService.sendSMS(decryptedDbPhone, generatedOtp); // Disabled to prevent SMS/calls
    //
    // await db.otps.create({
    //   phoneNumber: decryptedDbPhone,
    //   otp: generatedOtp,
    //   expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    // });
    //
    // return resFound(res, {
    //   message: "OTP generated and sent to registered mobile number. Please enter OTP to continue.",
    //   phoneNumber: decryptedDbPhone,
    //   otp: generatedOtp,
    //   otpSent: true,
    // });

    // Username login: issue JWT directly after credentials + captcha
    let decryptedDbPhone = null;
    if (user.phoneNumber) {
      try {
        const rawPhone = String(user.phoneNumber);
        decryptedDbPhone =
          rawPhone.startsWith("eyJ")
            ? await decryptStringWithPrivateKey(
                rawPhone,
                process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
              )
            : rawPhone;
      } catch (decryptError) {
        console.log("[DECRYPT] Failed to decrypt phoneNumber for webLogin token:", decryptError.message);
        decryptedDbPhone = phoneNumber || null;
      }
    } else {
      decryptedDbPhone = phoneNumber || null;
    }

    const token = jwt.sign(
      { userId: user.Id, phoneNumber: decryptedDbPhone },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
    );

    const userData = user.toJSON ? user.toJSON() : { ...user };
    delete userData.passwordHash;

    const decryptedFields = ["username", "email", "phoneNumber"];
    for (const field of decryptedFields) {
      if (userData[field] && typeof userData[field] === "string" && userData[field].startsWith("eyJ")) {
        try {
          userData[field] = await decryptStringWithPrivateKey(
            userData[field],
            process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
          );
        } catch (decryptError) {
          console.log(`[DECRYPT] Failed to decrypt field ${field}:`, decryptError.message);
        }
      }
    }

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
      size: 5,
      noise: 0,
      color: false,
      width: 160,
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

const generateMagicLink = async (req, res) => {
  try {
    const { userId } = req.body;
    if (!userId) return resReqError(res, "userId is required");

    const user = await db.users.findByPk(userId);
    if (!user) return resNotFound(res, "User not found");
    if (!user.isActive) return resReqError(res, "Cannot generate magic link for inactive user");

    const magicToken = jwt.sign(
      { userId: user.Id, type: "magic_login" },
      process.env.JWT_SECRET,
      { expiresIn: "90d" }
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
      where: { Id: decoded.userId, isActive: true },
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
      { userId: user.Id, phoneNumber: decryptedPhone },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
    );

    const userData = user.toJSON ? user.toJSON() : { ...user };
    delete userData.passwordHash;

    const decryptedFields = ["username", "email", "phoneNumber"];
    for (const field of decryptedFields) {
      if (userData[field] && typeof userData[field] === "string" && userData[field].startsWith("eyJ")) {
        try {
          userData[field] = await decryptStringWithPrivateKey(
            userData[field],
            process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
          );
        } catch { /* ignore */ }
      }
    }

    return resFound(res, {
      message: "Login successful",
      token: authToken,
      user: userData,
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

module.exports = {login,verifyOtp,webLogin,generateCaptcha,generateMagicLink,magicLogin};