const express = require('express');
const path = require('path');
const fs = require('fs');
const router = express.Router();

const { prisma } = require('../utils/prisma');
const { fail } = require('../utils/response');

const PLAY_STORE_BASE_URL = 'https://play.google.com/store/apps/details?id=decksalone.com';

const GOOGLE_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLScLkjm3VSqeitp4-aC9QeH-1ao0q-xPj5LxulNz5tVX9-PFeg/viewform?usp=publish-editor';

// Latest release info. Override via env vars when shipping a new release —
// keep APP_LATEST_VERSION_CODE in sync with versionCode in android/app/build.gradle.
const DEFAULTS = {
  latestVersion: '1.2.0',
  latestVersionCode: 13,
  releaseNotes: 'Liquid Glass UI system, specular highlight docks, enhanced mobile navigation, and visual performance improvements.',
  playStoreUrl: PLAY_STORE_BASE_URL,
  apkUrl: GOOGLE_FORM_URL,
  downloadUrl: GOOGLE_FORM_URL,
};

function latestVersion() {
  return process.env.APP_LATEST_VERSION || DEFAULTS.latestVersion;
}

// The APK lives in the persistent uploads volume: <UPLOADS_DIR>/apk/<filename>
function apkFilePath() {
  const uploadsDir = process.env.UPLOADS_DIR || path.join(__dirname, '..', '..', 'uploads');
  const filename = process.env.APP_APK_FILENAME || 'DeckSalone-1.2.0.apk';
  const target = path.join(uploadsDir, 'apk', filename);
  if (fs.existsSync(target)) return target;
  // Fallback to any available APK in the directory
  try {
    const apkDir = path.join(uploadsDir, 'apk');
    if (fs.existsSync(apkDir)) {
      const files = fs.readdirSync(apkDir).filter((f: string) => f.endsWith('.apk'));
      if (files.length > 0) return path.join(apkDir, files[0]);
    }
  } catch {}
  return target;
}

router.get('/version', (req, res) => {
  const latestVersionCode = parseInt(process.env.APP_LATEST_VERSION_CODE || '', 10);
  res.json({
    success: true,
    data: {
      latestVersion: latestVersion(),
      latestVersionCode: Number.isFinite(latestVersionCode)
        ? latestVersionCode
        : DEFAULTS.latestVersionCode,
      releaseNotes: process.env.APP_RELEASE_NOTES || DEFAULTS.releaseNotes,
      playStoreUrl: process.env.APP_PLAY_STORE_URL || DEFAULTS.playStoreUrl,
      apkUrl: process.env.APP_APK_URL || DEFAULTS.apkUrl,
    },
  });
});

// GET /api/app/download — redirects users to the official app access / download form.
router.get('/download', async (req, res) => {
  const version = latestVersion();

  // Record access/download intent
  prisma.appDownload
    .create({ data: { platform: 'android', appVersion: version } })
    .catch(() => {});

  const redirectUrl = process.env.APP_DOWNLOAD_FORM_URL || GOOGLE_FORM_URL;
  return res.redirect(302, redirectUrl);
});

module.exports = router;
