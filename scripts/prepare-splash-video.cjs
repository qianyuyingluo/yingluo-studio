const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const buildDir = path.join(projectRoot, "build");
const preferredSourcePath = path.join(buildDir, "video.mp4");
const outputPath = path.join(buildDir, "video-splash.mp4");
const tempOutputPath = path.join(buildDir, "video-splash.tmp.mp4");

function log(message) {
  console.log(`[prepare-splash-video] ${message}`);
}

function run(command, args) {
  return spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
}

function probeMedia(targetPath) {
  const result = run("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "stream=codec_name,pix_fmt,codec_type",
    "-of",
    "json",
    targetPath
  ]);

  if (result.error || result.status !== 0) {
    return null;
  }

  try {
    const parsed = JSON.parse(result.stdout || "{}");
    return Array.isArray(parsed.streams) ? parsed.streams : [];
  } catch {
    return [];
  }
}

function isCompatible(streams) {
  if (!Array.isArray(streams) || streams.length === 0) {
    return false;
  }

  const videoStream = streams.find((stream) => stream.codec_type === "video");
  const hasAudioStream = streams.some((stream) => stream.codec_type === "audio");

  if (!videoStream || hasAudioStream) {
    return false;
  }

  const codec = String(videoStream.codec_name || "").toLowerCase();
  const pixelFormat = String(videoStream.pix_fmt || "").toLowerCase();
  return codec === "h264" && ["yuv420p", "yuvj420p"].includes(pixelFormat);
}

function isOutputFresh() {
  if (!fs.existsSync(outputPath) || !fs.existsSync(preferredSourcePath)) {
    return false;
  }

  const sourceTime = fs.statSync(preferredSourcePath).mtimeMs;
  const outputTime = fs.statSync(outputPath).mtimeMs;
  return outputTime >= sourceTime;
}

function getInputPath() {
  if (fs.existsSync(preferredSourcePath)) {
    return preferredSourcePath;
  }

  if (fs.existsSync(outputPath)) {
    return outputPath;
  }

  return null;
}

function copyInputToOutput(inputPath) {
  if (inputPath === outputPath) {
    return;
  }

  fs.copyFileSync(inputPath, outputPath);
}

function transcodeToCompatibleMp4(inputPath) {
  const targetPath = inputPath === outputPath ? tempOutputPath : outputPath;
  const result = run("ffmpeg", [
    "-y",
    "-i",
    inputPath,
    "-map",
    "0:v:0",
    "-an",
    "-vf",
    "scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p",
    "-c:v",
    "libx264",
    "-movflags",
    "+faststart",
    "-preset",
    "medium",
    "-crf",
    "23",
    targetPath
  ]);

  if (result.error || result.status !== 0) {
    return false;
  }

  if (targetPath === tempOutputPath) {
    fs.rmSync(outputPath, { force: true });
    fs.renameSync(tempOutputPath, outputPath);
  }

  return true;
}

const inputPath = getInputPath();

if (!inputPath) {
  log("No splash video source found. Skipping splash asset preparation.");
  process.exit(0);
}

if (isOutputFresh()) {
  const existingOutputStreams = probeMedia(outputPath);
  if (isCompatible(existingOutputStreams)) {
    log("Compatible no-audio splash video is already up to date.");
    process.exit(0);
  }
}

const sourceStreams = probeMedia(inputPath);
const sourceVideoStream = sourceStreams.find((stream) => stream.codec_type === "video");

if (isCompatible(sourceStreams)) {
  copyInputToOutput(inputPath);
  log("Source splash video is already H.264 and silent. Copied to build/video-splash.mp4.");
  process.exit(0);
}

log(
  `Detected unsupported splash media (${sourceVideoStream?.codec_name || "unknown"} / ${
    sourceVideoStream?.pix_fmt || "unknown"
  }, audio tracks: ${sourceStreams.filter((stream) => stream.codec_type === "audio").length}). Transcoding to silent H.264 for Electron compatibility.`
);

if (transcodeToCompatibleMp4(inputPath)) {
  log("Created build/video-splash.mp4 successfully.");
  process.exit(0);
}

copyInputToOutput(inputPath);
log("ffmpeg transcoding failed. Copied the existing splash video as fallback.");
