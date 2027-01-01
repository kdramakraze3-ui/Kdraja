package com.pineapple.nuvio;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * Pure Java Blu-ray BDMV / BDAV disc folder & MPLS binary playlist parser.
 * Reads index.bdmv magic headers, parses MPLS PlayItem clips (45 kHz ticks),
 * and identifies the main feature playlist (longest runtime) and .m2ts stream paths.
 */
public final class BluRayDiscParser {

    private BluRayDiscParser() {}

    private static int readUInt16BE(byte[] b, int off) {
        return ((b[off] & 0xFF) << 8) | (b[off + 1] & 0xFF);
    }

    private static long readUInt32BE(byte[] b, int off) {
        return ((long) (b[off] & 0xFF) << 24)
            | ((long) (b[off + 1] & 0xFF) << 16)
            | ((long) (b[off + 2] & 0xFF) << 8)
            | (b[off + 3] & 0xFF);
    }

    public static boolean isValidBdmvIndex(File indexFile) {
        if (indexFile == null || !indexFile.isFile() || indexFile.length() < 8) return false;
        byte[] header = new byte[8];
        try (FileInputStream fis = new FileInputStream(indexFile)) {
            int read = fis.read(header);
            if (read < 8) return false;
            String magic = new String(header, 0, 8, StandardCharsets.US_ASCII);
            return "INDX0100".equals(magic) || "INDX0200".equals(magic) || "INDX0300".equals(magic);
        } catch (IOException ignored) {
            return false;
        }
    }

    public static JSObject parseMplsFile(File mplsFile, File streamDir) {
        JSObject result = new JSObject();
        result.put("playlist", mplsFile.getName());
        result.put("valid", false);
        result.put("durationSec", 0.0);
        JSArray clipsArr = new JSArray();
        result.put("clips", clipsArr);

        long fileLen = mplsFile.length();
        if (!mplsFile.isFile() || fileLen < 58 || fileLen > 8 * 1024 * 1024) {
            return result;
        }

        byte[] data = new byte[(int) fileLen];
        try (FileInputStream fis = new FileInputStream(mplsFile)) {
            int offset = 0;
            while (offset < data.length) {
                int r = fis.read(data, offset, data.length - offset);
                if (r < 0) break;
                offset += r;
            }
        } catch (IOException e) {
            result.put("error", e.getMessage());
            return result;
        }

        String magic = new String(data, 0, 8, StandardCharsets.US_ASCII);
        if (!"MPLS0100".equals(magic) && !"MPLS0200".equals(magic) && !"MPLS0300".equals(magic)) {
            return result;
        }

        long playlistStart = readUInt32BE(data, 8);
        if (playlistStart + 10 > data.length) return result;
        int pos = (int) playlistStart;
        int numberOfPlayItems = readUInt16BE(data, pos + 6);
        int cursor = pos + 10;
        double totalDurationSec = 0.0;

        for (int i = 0; i < numberOfPlayItems; i++) {
            if (cursor + 2 > data.length) break;
            int itemLen = readUInt16BE(data, cursor);
            int itemStart = cursor + 2;
            int itemEnd = itemStart + itemLen;
            if (itemLen < 22 || itemEnd > data.length) break;

            String clipName = new String(data, itemStart, 5, StandardCharsets.US_ASCII).trim();
            String codecId = new String(data, itemStart + 5, 4, StandardCharsets.US_ASCII).trim();
            long inTimeTicks = readUInt32BE(data, itemStart + 14);
            long outTimeTicks = readUInt32BE(data, itemStart + 18);
            double clipDurationSec = outTimeTicks > inTimeTicks ? (outTimeTicks - inTimeTicks) / 45000.0 : 0.0;
            totalDurationSec += clipDurationSec;

            JSObject clip = new JSObject();
            clip.put("clipId", clipName);
            clip.put("codecId", codecId);
            clip.put("durationSec", Math.round(clipDurationSec * 100.0) / 100.0);
            if (streamDir != null) {
                File m2ts = new File(streamDir, clipName + ".m2ts");
                if (!m2ts.exists()) {
                    m2ts = new File(streamDir, clipName + ".M2TS");
                }
                clip.put("exists", m2ts.exists());
                clip.put("streamPath", m2ts.exists() ? m2ts.getAbsolutePath() : "");
            }
            clipsArr.put(clip);
            cursor = itemEnd;
        }

        result.put("valid", true);
        result.put("magic", magic);
        result.put("durationSec", Math.round(totalDurationSec * 100.0) / 100.0);
        return result;
    }

    public static JSObject scanDiscFolder(String rootPath) {
        JSObject res = new JSObject();
        res.put("ok", false);
        res.put("discType", "unknown");
        JSArray playlistsArr = new JSArray();
        JSArray streamsArr = new JSArray();
        res.put("playlists", playlistsArr);
        res.put("streams", streamsArr);

        if (rootPath == null || rootPath.trim().isEmpty()) {
            res.put("error", "Folder path is required.");
            return res;
        }

        File root = new File(rootPath.trim());
        if (!root.exists() || !root.isDirectory()) {
            res.put("error", "Disc directory does not exist or is not readable.");
            return res;
        }

        File bdmvDir = new File(root, "BDMV");
        if (!bdmvDir.isDirectory() && "BDMV".equalsIgnoreCase(root.getName())) {
            bdmvDir = root;
        }
        File streamDir = bdmvDir.isDirectory() ? new File(bdmvDir, "STREAM") : root;
        File playlistDir = bdmvDir.isDirectory() ? new File(bdmvDir, "PLAYLIST") : null;
        File indexFile = bdmvDir.isDirectory() ? new File(bdmvDir, "index.bdmv") : null;

        boolean isBdmv = bdmvDir.isDirectory() && isValidBdmvIndex(indexFile);
        List<JSObject> parsedPlaylists = new ArrayList<>();

        if (playlistDir != null && playlistDir.isDirectory()) {
            File[] mplsFiles = playlistDir.listFiles();
            if (mplsFiles != null) {
                for (File f : mplsFiles) {
                    if (f.isFile() && f.getName().toLowerCase(Locale.US).endsWith(".mpls")) {
                        JSObject pl = parseMplsFile(f, streamDir);
                        if (pl.optBoolean("valid", false)) {
                            parsedPlaylists.add(pl);
                        }
                    }
                }
            }
        }

        Collections.sort(parsedPlaylists, new Comparator<JSObject>() {
            @Override
            public int compare(JSObject a, JSObject b) {
                double da = a.optDouble("durationSec", 0.0);
                double db = b.optDouble("durationSec", 0.0);
                return Double.compare(db, da);
            }
        });

        for (JSObject pl : parsedPlaylists) {
            playlistsArr.put(pl);
        }

        if (streamDir.isDirectory()) {
            File[] files = streamDir.listFiles();
            if (files != null) {
                for (File f : files) {
                    String name = f.getName().toLowerCase(Locale.US);
                    if (f.isFile() && (name.endsWith(".m2ts") || name.endsWith(".mts"))) {
                        JSObject s = new JSObject();
                        s.put("name", f.getName());
                        s.put("path", f.getAbsolutePath());
                        s.put("sizeBytes", f.length());
                        streamsArr.put(s);
                    }
                }
            }
        }

        String discType = isBdmv ? "BDMV" : (streamsArr.length() > 0 ? "BDAV" : "unknown");
        res.put("ok", isBdmv || streamsArr.length() > 0);
        res.put("discType", discType);
        res.put("rootPath", root.getAbsolutePath());
        if (!parsedPlaylists.isEmpty()) {
            res.put("mainFeature", parsedPlaylists.get(0));
        }
        return res;
    }
}
