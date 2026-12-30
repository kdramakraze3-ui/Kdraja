/**
 * Pineapple Plus - Browser & Hardware Media Capabilities Prober
 *
 * Uses the W3C Media Capabilities API (`navigator.mediaCapabilities.decodingInfo`)
 * and `MediaSource.isTypeSupported` to determine real hardware and software decoding
 * support for video (H.264, HEVC, VP9, AV1) and audio codecs (AAC, Opus, MP3, AC-3, E-AC-3, DTS, TrueHD).
 *
 * Distinguishes:
 * 1. Hardware accelerated decoding (smooth & powerEfficient)
 * 2. Software fallback decoding
 * 3. Unsupported codecs in browser (requires Kodi, VLC, or native Android player)
 */

export interface CodecCapability {
  name: string;
  category: 'video' | 'audio';
  mimeType: string;
  supported: boolean;
  smooth?: boolean;
  powerEfficient?: boolean; // hardware acceleration
  note: string;
}

export interface SystemDecodingReport {
  timestamp: string;
  userAgent: string;
  isAndroid: boolean;
  codecs: CodecCapability[];
  supportedVideoCount: number;
  supportedAudioCount: number;
  hasHevcHardware: boolean;
  hasAv1Support: boolean;
  hasSurroundSoundAudio: boolean;
}

const CODEC_PROBES: Array<{
  name: string;
  category: 'video' | 'audio';
  config: MediaDecodingConfiguration;
  mimeType: string;
  fallbackCheck?: string;
  description: string;
}> = [
  // --- Video Codecs ---
  {
    name: 'AVC / H.264',
    category: 'video',
    mimeType: 'video/mp4; codecs="avc1.640028"',
    config: {
      type: 'media-source',
      video: {
        contentType: 'video/mp4; codecs="avc1.640028"',
        width: 1920,
        height: 1080,
        bitrate: 4500000,
        framerate: 30
      }
    },
    description: 'Universal compatibility across all browsers and devices'
  },
  {
    name: 'HEVC / H.265 (4K UHD)',
    category: 'video',
    mimeType: 'video/mp4; codecs="hvc1.1.6.L93.B0"',
    config: {
      type: 'media-source',
      video: {
        contentType: 'video/mp4; codecs="hvc1.1.6.L93.B0"',
        width: 3840,
        height: 2160,
        bitrate: 15000000,
        framerate: 60
      }
    },
    description: 'Requires hardware decoder (GPU / SoC) support on Windows, macOS, or Android'
  },
  {
    name: 'VP9',
    category: 'video',
    mimeType: 'video/webm; codecs="vp9"',
    config: {
      type: 'media-source',
      video: {
        contentType: 'video/webm; codecs="vp9"',
        width: 1920,
        height: 1080,
        bitrate: 4000000,
        framerate: 60
      }
    },
    description: 'Standard open format for YouTube and modern web players'
  },
  {
    name: 'AV1 (Next-Gen)',
    category: 'video',
    mimeType: 'video/mp4; codecs="av01.0.08M.08"',
    config: {
      type: 'media-source',
      video: {
        contentType: 'video/mp4; codecs="av01.0.08M.08"',
        width: 1920,
        height: 1080,
        bitrate: 3500000,
        framerate: 60
      }
    },
    description: 'High compression efficiency open standard; supported in recent browsers'
  },

  {
    name: 'Dolby Vision (HEVC Profile 5/8)',
    category: 'video',
    mimeType: 'video/mp4; codecs="dvh1.05.06"',
    config: {
      type: 'media-source',
      video: {
        contentType: 'video/mp4; codecs="dvh1.05.06"',
        width: 3840,
        height: 2160,
        bitrate: 20000000,
        framerate: 24
      }
    },
    description: 'Dolby Vision dynamic HDR; transmuxed to 8-bit BT.709 H.264 when WebView lacks DoVi display pipeline'
  },

  // --- Audio Codecs ---
  {
    name: 'AAC (Stereo & Multi)',
    category: 'audio',
    mimeType: 'audio/mp4; codecs="mp4a.40.2"',
    config: {
      type: 'media-source',
      audio: {
        contentType: 'audio/mp4; codecs="mp4a.40.2"',
        channels: '2',
        bitrate: 192000,
        samplerate: 48000
      }
    },
    description: 'Primary web and streaming audio format'
  },
  {
    name: 'Opus',
    category: 'audio',
    mimeType: 'audio/webm; codecs="opus"',
    config: {
      type: 'media-source',
      audio: {
        contentType: 'audio/webm; codecs="opus"',
        channels: '2',
        bitrate: 160000,
        samplerate: 48000
      }
    },
    description: 'Ultra-low latency and high fidelity open audio codec'
  },
  {
    name: 'MP3',
    category: 'audio',
    mimeType: 'audio/mpeg',
    config: {
      type: 'media-source',
      audio: {
        contentType: 'audio/mpeg',
        channels: '2',
        bitrate: 320000,
        samplerate: 44100
      }
    },
    description: 'Legacy standard audio stream'
  },
  {
    name: 'FLAC',
    category: 'audio',
    mimeType: 'audio/flac',
    config: {
      type: 'media-source',
      audio: {
        contentType: 'audio/flac',
        channels: '2',
        bitrate: 1411000,
        samplerate: 48000
      }
    },
    description: 'Lossless audio compression'
  },
  {
    name: 'Dolby Digital (AC-3, 5.1)',
    category: 'audio',
    mimeType: 'audio/mp4; codecs="ac-3"',
    config: {
      type: 'media-source',
      audio: {
        contentType: 'audio/mp4; codecs="ac-3"',
        channels: '5.1',
        bitrate: 640000,
        samplerate: 48000
      }
    },
    description: 'Surround sound audio; supported natively on Safari/Edge and Android devices with Dolby license'
  },
  {
    name: 'Dolby Digital Plus (E-AC-3 / Atmos)',
    category: 'audio',
    mimeType: 'audio/mp4; codecs="ec-3"',
    config: {
      type: 'media-source',
      audio: {
        contentType: 'audio/mp4; codecs="ec-3"',
        channels: '5.1',
        bitrate: 768000,
        samplerate: 48000
      }
    },
    description: 'Enhanced multichannel audio for streaming platforms; requires platform audio stack support'
  },
  {
    name: 'DTS / DTS-HD MA',
    category: 'audio',
    mimeType: 'audio/mp4; codecs="dts"',
    config: {
      type: 'media-source',
      audio: {
        contentType: 'audio/mp4; codecs="dts"',
        channels: '5.1',
        bitrate: 1500000,
        samplerate: 48000
      }
    },
    description: 'Blu-ray theatrical surround codec; unsupported in standard web browsers (use Kodi, VLC, or external player)'
  },
  {
    name: 'TrueHD (Dolby TrueHD)',
    category: 'audio',
    mimeType: 'audio/mp4; codecs="mlpa"',
    config: {
      type: 'media-source',
      audio: {
        contentType: 'audio/mp4; codecs="mlpa"',
        channels: '7.1',
        bitrate: 4500000,
        samplerate: 96000
      }
    },
    description: 'Lossless Blu-ray audio; requires passthrough or native media engine like Kodi or ExoPlayer with FFmpeg'
  }
];

export interface BrowserDolbySupport {
  ac3: boolean;
  eac3: boolean;
  truehd: boolean;
  dts: boolean;
  dolbyVision: boolean;
  hevc: boolean;
}

let cachedSyncDolbySupport: BrowserDolbySupport | null = null;

function checkCodecMimeSupported(mimeTypes: string[]): boolean {
  if (typeof MediaSource !== 'undefined' && typeof MediaSource.isTypeSupported === 'function') {
    for (const mime of mimeTypes) {
      try {
        if (MediaSource.isTypeSupported(mime)) return true;
      } catch {}
    }
    return false;
  }
  if (typeof document !== 'undefined') {
    try {
      const video = document.createElement('video');
      for (const mime of mimeTypes) {
        if (video.canPlayType(mime) === 'probably') return true;
      }
    } catch {}
  }
  return false;
}

/**
 * Synchronously checks whether the current browser / Android WebView can natively decode
 * Dolby Audio (AC-3, E-AC-3, TrueHD), DTS, HEVC, and Dolby Vision via MSE/HTMLVideoElement.
 */
export function probeBrowserDolbySupport(): BrowserDolbySupport {
  if (cachedSyncDolbySupport) return cachedSyncDolbySupport;

  if (typeof window === 'undefined') {
    return {
      ac3: false,
      eac3: false,
      truehd: false,
      dts: false,
      dolbyVision: false,
      hevc: false
    };
  }

  const support: BrowserDolbySupport = {
    ac3: checkCodecMimeSupported(['audio/mp4; codecs="ac-3"', 'video/mp4; codecs="avc1.640028, ac-3"']),
    eac3: checkCodecMimeSupported(['audio/mp4; codecs="ec-3"', 'video/mp4; codecs="avc1.640028, ec-3"']),
    truehd: checkCodecMimeSupported(['audio/mp4; codecs="mlpa"', 'audio/mp4; codecs="mlp "']),
    dts: checkCodecMimeSupported(['audio/mp4; codecs="dts"', 'audio/mp4; codecs="dtsc"', 'audio/mp4; codecs="dtse"']),
    dolbyVision: checkCodecMimeSupported([
      'video/mp4; codecs="dvh1.05.06"',
      'video/mp4; codecs="dvhe.05.06"',
      'video/mp4; codecs="dvh1.08.07"'
    ]),
    hevc: checkCodecMimeSupported(['video/mp4; codecs="hvc1.1.6.L93.B0"', 'video/mp4; codecs="hev1.1.6.L93.B0"'])
  };

  cachedSyncDolbySupport = support;
  return support;
}

let cachedReport: SystemDecodingReport | null = null;

/**
 * Performs asynchronous probing of all media codecs and decoders.
 */
export async function probeSystemDecodingCapabilities(): Promise<SystemDecodingReport> {
  if (cachedReport) {
    return cachedReport;
  }

  const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '');
  const capabilities: CodecCapability[] = [];

  for (const item of CODEC_PROBES) {
    let isSupported = false;
    let isSmooth = false;
    let isPowerEfficient = false;
    let note = item.description;

    try {
      if (typeof navigator !== 'undefined' && navigator.mediaCapabilities?.decodingInfo) {
        const info = await navigator.mediaCapabilities.decodingInfo(item.config);
        isSupported = Boolean(info.supported);
        isSmooth = Boolean(info.smooth);
        isPowerEfficient = Boolean(info.powerEfficient);
      }
    } catch {
      // Fallback to MediaSource or HTML5 video canPlayType
      if (typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported) {
        isSupported = MediaSource.isTypeSupported(item.mimeType);
      } else if (typeof document !== 'undefined') {
        const tempVideo = document.createElement('video');
        const canPlay = tempVideo.canPlayType(item.mimeType);
        isSupported = canPlay === 'probably' || canPlay === 'maybe';
      }
    }

    if (isSupported) {
      if (isPowerEfficient) {
        note = `Hardware Accelerated (${isSmooth ? 'Smooth 60fps' : 'Supported'})`;
      } else {
        note = 'Supported via Software Decoder';
      }
    } else {
      if (item.name.includes('DTS') || item.name.includes('TrueHD')) {
        note = 'Unsupported in HTML5 browser; auto-transmuxed via server FFmpeg or play in Kodi/VLC';
      } else if (item.name.includes('Dolby Vision')) {
        note = 'Dolby Vision not exposed to WebView; auto-transcoded to 8-bit SDR H.264';
      } else if (item.name.includes('HEVC')) {
        note = 'Hardware HEVC decoder not exposed to this browser; fallback to H.264 or external player';
      } else {
        note = 'Not supported by current browser engine';
      }
    }

    capabilities.push({
      name: item.name,
      category: item.category,
      mimeType: item.mimeType,
      supported: isSupported,
      smooth: isSmooth,
      powerEfficient: isPowerEfficient,
      note
    });
  }

  const supportedVideoCount = capabilities.filter(c => c.category === 'video' && c.supported).length;
  const supportedAudioCount = capabilities.filter(c => c.category === 'audio' && c.supported).length;
  const hasHevcHardware = Boolean(capabilities.find(c => c.name.includes('HEVC') && c.supported && c.powerEfficient));
  const hasAv1Support = Boolean(capabilities.find(c => c.name.includes('AV1') && c.supported));
  const hasSurroundSoundAudio = Boolean(capabilities.find(c => (c.name.includes('AC-3') || c.name.includes('E-AC-3')) && c.supported));

  cachedReport = {
    timestamp: new Date().toISOString(),
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Server',
    isAndroid,
    codecs: capabilities,
    supportedVideoCount,
    supportedAudioCount,
    hasHevcHardware,
    hasAv1Support,
    hasSurroundSoundAudio
  };

  return cachedReport;
}
