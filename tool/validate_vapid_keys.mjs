import { validateVapidKeyPair } from "../worker/webpush.ts";
const publicKey = process.env.TESTAGRAM_VAPID_PUBLIC_KEY || "";
const privateKey = process.env.TESTAGRAM_VAPID_PRIVATE_KEY || "";
const subject = process.env.TESTAGRAM_VAPID_SUBJECT || "mailto:admin@testagram.site";
if (!publicKey || !privateKey || !subject) throw new Error("All three VAPID values are required for key-pair validation.");
await validateVapidKeyPair(publicKey, privateKey, subject);
console.log("VAPID public/private key pair verified. Key material was not printed.");
