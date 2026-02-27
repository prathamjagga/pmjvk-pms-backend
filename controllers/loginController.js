const db = require("../models");
const utils = require("../utils/generateUniqueId");
const jwt = require("jsonwebtoken");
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

const login = async (req, res) => {
  try {
    const { phoneNumber } = req.body;

    if (!phoneNumber) return resReqError(res, "Phone number is required");

    let user = await db.users.findOne({ where: { phoneNumber } });
    if (!user) return resReqError(res, "User not exist");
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

    const user = await db.users.findOne({ where: { phoneNumber } });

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
    const { username, password } = req.body;

    if (!username || !password) return resReqError(res, "username and password are required");

    const user = await db.users.findOne({
      where:{
        username
      },
      include:{
         model: db.roles,
         as: "role",
      }
    })
    let phoneNumber =user.phoneNumber;
    console.log("user.password----",user.passwordHash)
    console.log("password----",password)
    if(user.passwordHash != password)return resReqError(res, "wrong credentials");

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

module.exports = {login,verifyOtp,webLogin};