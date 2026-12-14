import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// The localization messages are located in 'messages' directory
const messagesDir = path.resolve(__dirname, "../messages");
const zhPath = path.join(messagesDir, "zh.json");
const targetFiles = ["en.json", "zh-TW.json", "ja.json"] as const;

try {
  const zhContent = JSON.parse(fs.readFileSync(zhPath, "utf8"));
  // Get keys from source language file, excluding the schema property
  const zhKeys = Object.keys(zhContent).filter((k) => k !== "$schema");

  let hasMissing = false;
  for (const fileName of targetFiles) {
    const targetPath = path.join(messagesDir, fileName);
    const targetContent = JSON.parse(fs.readFileSync(targetPath, "utf8"));
    const missingKeys = zhKeys.filter((key) => !(key in targetContent));
    if (missingKeys.length > 0) {
      hasMissing = true;
      console.error(
        `❌ Found ${missingKeys.length} missing translation keys in ${fileName}:`,
      );
      missingKeys.forEach((key) => {
        console.error(`  - ${key}`);
      });
    }
  }

  if (hasMissing) {
    process.exit(1);
  } else {
    console.log(
      `✅ Translation verification passed: All keys from zh.json are present in ${targetFiles.join(", ")}.`,
    );
    process.exit(0);
  }
} catch (error) {
  console.error("❌ Error verifying translations:", error);
  process.exit(1);
}
