export function formatTime(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
}

export function parseTimeRange(rangeText: string) {
  const match = rangeText.trim().match(/^(\d+):(\d{2})-(\d+):(\d{2})$/);
  if (!match) {
    return null;
  }

  const [, startMin, startSec, endMin, endSec] = match;
  const start = Number(startMin) * 60 + Number(startSec);
  const end = Number(endMin) * 60 + Number(endSec);

  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return null;
  }

  return { start, end };
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function extractYouTubeVideoId(input: string) {
  const trimmed = input.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?v=)([\w-]{11})/,
    /(?:youtu\.be\/)([\w-]{11})/,
    /(?:youtube\.com\/embed\/)([\w-]{11})/,
  ];

  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (match) {
      return match[1];
    }
  }

  return "";
}
