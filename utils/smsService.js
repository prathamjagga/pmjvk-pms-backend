const dotenv = require("dotenv");
dotenv.config();

/**
 * Generates a random 4-digit numeric OTP.
 * @returns {string} The 4-digit OTP.
 */
const generateOTP = () => {
  return String(Math.floor(1000 + Math.random() * 9000));
};

/**
 * Sends an OTP or text message using the configured third-party SMS gateway.
 * Natively supports 2Factor.in if the configured gateway URL contains 2factor.in.
 * 
 * @param {string} phoneNumber - The recipient's plain text phone number.
 * @param {string} otp - The generated OTP string.
 * @param {string} [customMessage] - An optional custom message template.
 * @returns {Promise<{success: boolean, mode: string, response?: any, error?: string, otp: string}>}
 */
const sendSMS = async (phoneNumber, otp, customMessage) => {
  const isEnabled = process.env.SMS_ENABLED === "true";
  const defaultMessage = `Your OTP for PMJVK Portal is ${otp}. Please do not share this with anyone.`;
  const messageText = customMessage || defaultMessage;

  if (!isEnabled) {
    console.log(`\n--- [SMS SERVICE DEBUG] ---\nTo: ${phoneNumber}\nMessage: ${messageText}\nOTP: ${otp}\n---------------------------\n`);
    return { success: true, mode: "debug_disabled", otp };
  }

  let gatewayUrl = process.env.SMS_GATEWAY_URL || "https://2factor.in/API/V1";
  const apiKey = process.env.SMS_API_KEY;
  const templateId = process.env.SMS_TEMPLATE_ID || "AUTOGEN"; // Default DLT template for custom OTP in 2Factor is AUTOGEN

  if (!apiKey) {
    console.log(`\n--- [SMS SERVICE DEBUG (NO API KEY)] ---\nTo: ${phoneNumber}\nMessage: ${messageText}\nOTP: ${otp}\n---------------------------\n`);
    return { success: true, mode: "debug_no_key", otp };
  }

  try {
    let finalUrl = "";

    // If using 2Factor.in gateway
    if (gatewayUrl.includes("2factor.in")) {
      // Normalize URL (strip trailing slashes if any)
      const cleanGatewayUrl = gatewayUrl.replace(/\/+$/, "");
      // 2Factor.in custom OTP format: https://2factor.in/API/V1/{api_key}/SMS/{phone_number}/{otp_val}/{template_name}
      finalUrl = `${cleanGatewayUrl}/${apiKey}/SMS/${phoneNumber}/${otp}/${templateId}`;
      console.log(`[SMS SERVICE] Dispatching custom OTP via 2Factor.in to ${phoneNumber}...`);
    } else {
      // General HTTP Gateway implementation
      const url = new URL(gatewayUrl);
      if (apiKey) url.searchParams.append("apikey", apiKey);
      url.searchParams.append("mobile", phoneNumber);
      url.searchParams.append("message", messageText);
      if (templateId) url.searchParams.append("templateid", templateId);
      finalUrl = url.toString();
      console.log(`[SMS SERVICE] Dispatching OTP via general gateway to ${phoneNumber}...`);
    }

    const response = await fetch(finalUrl, {
      method: "GET",
      headers: {
        "Accept": "application/json",
      },
    });

    const responseText = await response.text();
    console.log(`[SMS SERVICE] Gateway response status: ${response.status}. Body: ${responseText}`);

    if (!response.ok) {
      throw new Error(`Gateway returned HTTP status ${response.status}`);
    }

    return {
      success: true,
      mode: "gateway",
      response: responseText,
      otp,
    };
  } catch (error) {
    console.error(`[SMS SERVICE ERROR] Failed to send SMS via gateway: ${error.message}`);
    console.log(`\n--- [SMS SERVICE FALLBACK DEBUG] ---\nTo: ${phoneNumber}\nMessage: ${messageText}\nOTP: ${otp}\n---------------------------\n`);
    return {
      success: false,
      mode: "fallback",
      error: error.message,
      otp,
    };
  }
};

module.exports = {
  generateOTP,
  sendSMS,
};
