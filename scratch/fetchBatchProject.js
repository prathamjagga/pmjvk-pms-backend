require("dotenv").config();

const token = process.env.PMS_SERVICE_KEY || "change-me-shared-secret";
const urls = [
  "http://49.249.23.234/api/internal/projects/batch",
  "http://localhost:3000/api/internal/projects/batch",
  "http://localhost:3002/api/internal/projects/batch",
];

(async () => {
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-service-key": token,
        },
        body: JSON.stringify({ projectIds: ["WBDW20132881"] }),
      });
      const text = await res.text();
      console.log("URL", url, "status", res.status, "bytes", text.length);
      if (res.status === 200) {
        process.stdout.write(text);
        process.stdout.write("\n");
        process.exit(0);
      }
      console.log(text.slice(0, 300));
    } catch (e) {
      console.log("URL", url, "error", e.message);
    }
  }
  process.exit(2);
})();
