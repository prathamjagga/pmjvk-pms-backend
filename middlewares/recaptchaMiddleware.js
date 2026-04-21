const { resReqError, resServerError } = require("../utils/response");

const RECAPTCHA_VERIFY_URL =
  "https://www.google.com/recaptcha/api/siteverify";

const verifyRecaptcha = async (req, res, next) => {
  try {
    const recaptchaToken = req?.body?.recaptchaToken;
    if (!recaptchaToken || typeof recaptchaToken !== "string") {
      return resReqError(res, "recaptchaToken is required in request body");
    }

    const secret = process.env.RECAPTCHA_SECRET_KEY;
    if (!secret) {
      return resServerError(
        res,
        new Error("RECAPTCHA_SECRET_KEY is not configured")
      );
    }

    const params = new URLSearchParams({
      secret,
      response: recaptchaToken,
    });

    const remoteIp =
      req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.ip;
    if (remoteIp) {
      params.append("remoteip", remoteIp);
    }

    const verifyResponse = await fetch(RECAPTCHA_VERIFY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params,
    });

    if (!verifyResponse.ok) {
      return resReqError(res, "Failed to verify recaptcha token");
    }

    const verifyResult = await verifyResponse.json();
    if (!verifyResult?.success) {
      return resReqError(res, "Invalid recaptcha token", verifyResult);
    }

    req.recaptcha = verifyResult;
    return next();
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = verifyRecaptcha;
