package com.pineapple.nuvio;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Native ASS/SSA v4/v4+ script parser converting script metadata, styles, BGR colors,
 * override tags, and Dialogue lines into structured cues for ExoPlayer / Canvas overlays.
 */
public final class AssSubtitleParser {

    private static final Pattern SECTION_PATTERN = Pattern.compile("^\\[([^\\]]+)\\]$");
    private static final Pattern TIME_PATTERN = Pattern.compile("^(\\d+):(\\d{1,2}):(\\d{1,2})[.,](\\d{1,3})$");
    private static final Pattern ALIGN_PATTERN = Pattern.compile("\\\\an([1-9])");
    private static final Pattern BOLD_PATTERN = Pattern.compile("\\\\b([01])");
    private static final Pattern ITALIC_PATTERN = Pattern.compile("\\\\i([01])");
    private static final Pattern OVERRIDE_PATTERN = Pattern.compile("\\{[^}]*\\}");

    private AssSubtitleParser() {}

    public static double parseTimestampSeconds(String raw) {
        if (raw == null) return 0.0;
        Matcher m = TIME_PATTERN.matcher(raw.trim());
        if (!m.matches()) return 0.0;
        int h = Integer.parseInt(m.group(1));
        int min = Integer.parseInt(m.group(2));
        int sec = Integer.parseInt(m.group(3));
        String fracStr = m.group(4);
        int ms;
        if (fracStr.length() == 1) {
            ms = Integer.parseInt(fracStr) * 100;
        } else if (fracStr.length() == 2) {
            ms = Integer.parseInt(fracStr) * 10;
        } else {
            ms = Integer.parseInt(fracStr);
        }
        return h * 3600.0 + min * 60.0 + sec + (ms / 1000.0);
    }

    public static String assColorToHex(String raw) {
        if (raw == null) return "#ffffff";
        String cleaned = raw.trim().replaceFirst("^&[Hh]", "").replaceFirst("&$", "");
        if (!cleaned.matches("^[0-9a-fA-F]{6,8}$")) {
            return "#ffffff";
        }
        String padded = cleaned.length() == 6 ? "00" + cleaned : cleaned;
        String bb = padded.substring(2, 4);
        String gg = padded.substring(4, 6);
        String rr = padded.substring(6, 8);
        return ("#" + rr + gg + bb).toLowerCase(Locale.US);
    }

    private static int indexOfField(List<String> fields, String name, int fallback) {
        int idx = fields.indexOf(name);
        return idx >= 0 ? idx : fallback;
    }

    private static String valueAt(List<String> parts, int idx, String fallback) {
        if (idx >= 0 && idx < parts.size()) {
            return parts.get(idx);
        }
        return fallback;
    }

    public static JSObject parseToJs(String rawScript, int maxCues) {
        String safe = rawScript != null ? rawScript : "";
        String[] lines = safe.split("\\r?\\n");
        String section = "";
        String title = "";
        int playResX = 0;
        int playResY = 0;
        List<String> styleFields = new ArrayList<>();
        List<String> eventFields = new ArrayList<>();
        JSArray stylesArr = new JSArray();
        JSArray cuesArr = new JSArray();
        int eventsCount = 0;

        for (String rawLine : lines) {
            String line = rawLine.trim();
            if (line.isEmpty() || line.startsWith(";")) continue;

            Matcher secMatcher = SECTION_PATTERN.matcher(line);
            if (secMatcher.matches()) {
                section = secMatcher.group(1).trim().toLowerCase(Locale.US);
                continue;
            }

            if ("script info".equals(section)) {
                int colon = line.indexOf(':');
                if (colon > 0) {
                    String key = line.substring(0, colon).trim().toLowerCase(Locale.US);
                    String val = line.substring(colon + 1).trim();
                    if ("title".equals(key)) {
                        title = val;
                    } else if ("playresx".equals(key)) {
                        try { playResX = Integer.parseInt(val); } catch (NumberFormatException ignored) {}
                    } else if ("playresy".equals(key)) {
                        try { playResY = Integer.parseInt(val); } catch (NumberFormatException ignored) {}
                    }
                }
            } else if ("v4+ styles".equals(section) || "v4 styles".equals(section)) {
                String lower = line.toLowerCase(Locale.US);
                if (lower.startsWith("format:")) {
                    styleFields.clear();
                    for (String col : line.substring(7).split(",")) {
                        styleFields.add(col.trim().toLowerCase(Locale.US));
                    }
                } else if (lower.startsWith("style:")) {
                    List<String> cols = new ArrayList<>();
                    for (String col : line.substring(6).split(",")) {
                        cols.add(col.trim());
                    }
                    JSObject style = new JSObject();
                    style.put("name", valueAt(cols, indexOfField(styleFields, "name", 0), "Default"));
                    style.put("fontName", valueAt(cols, indexOfField(styleFields, "fontname", 1), "sans-serif"));
                    try {
                        style.put("fontSize", Double.parseDouble(valueAt(cols, indexOfField(styleFields, "fontsize", 2), "20")));
                    } catch (NumberFormatException e) {
                        style.put("fontSize", 20);
                    }
                    style.put("primaryColorHex", assColorToHex(valueAt(cols, indexOfField(styleFields, "primarycolour", 3), "&H00FFFFFF")));
                    style.put("outlineColorHex", assColorToHex(valueAt(cols, indexOfField(styleFields, "outlinecolour", 5), "&H00000000")));
                    try {
                        style.put("bold", Integer.parseInt(valueAt(cols, indexOfField(styleFields, "bold", 7), "0")) != 0);
                    } catch (NumberFormatException e) {
                        style.put("bold", false);
                    }
                    try {
                        style.put("italic", Integer.parseInt(valueAt(cols, indexOfField(styleFields, "italic", 8), "0")) != 0);
                    } catch (NumberFormatException e) {
                        style.put("italic", false);
                    }
                    try {
                        style.put("outlineWidth", Double.parseDouble(valueAt(cols, indexOfField(styleFields, "outline", 16), "2")));
                    } catch (NumberFormatException e) {
                        style.put("outlineWidth", 2);
                    }
                    try {
                        style.put("alignment", Integer.parseInt(valueAt(cols, indexOfField(styleFields, "alignment", 18), "2")));
                    } catch (NumberFormatException e) {
                        style.put("alignment", 2);
                    }
                    stylesArr.put(style);
                }
            } else if ("events".equals(section)) {
                String lower = line.toLowerCase(Locale.US);
                if (lower.startsWith("format:")) {
                    eventFields.clear();
                    for (String col : line.substring(7).split(",")) {
                        eventFields.add(col.trim().toLowerCase(Locale.US));
                    }
                } else if (lower.startsWith("dialogue:")) {
                    eventsCount++;
                    if (cuesArr.length() >= maxCues) continue;
                    String body = line.substring(9).trim();
                    int totalCols = eventFields.isEmpty() ? 10 : eventFields.size();
                    List<String> parts = new ArrayList<>();
                    int cursor = 0;
                    for (int i = 0; i < totalCols - 1; i++) {
                        int comma = body.indexOf(',', cursor);
                        if (comma < 0) break;
                        parts.add(body.substring(cursor, comma).trim());
                        cursor = comma + 1;
                    }
                    parts.add(body.substring(cursor));

                    String rawText = valueAt(parts, indexOfField(eventFields, "text", 9), "");
                    Matcher alignM = ALIGN_PATTERN.matcher(rawText);
                    Matcher boldM = BOLD_PATTERN.matcher(rawText);
                    Matcher italicM = ITALIC_PATTERN.matcher(rawText);

                    String cleanText = OVERRIDE_PATTERN.matcher(rawText).replaceAll("")
                        .replace("\\N", "\n")
                        .replace("\\n", "\n")
                        .replace("\\h", " ")
                        .trim();
                    if (cleanText.isEmpty()) continue;

                    JSObject cue = new JSObject();
                    cue.put("startSec", parseTimestampSeconds(valueAt(parts, indexOfField(eventFields, "start", 1), "0:00:00.00")));
                    cue.put("endSec", parseTimestampSeconds(valueAt(parts, indexOfField(eventFields, "end", 2), "0:00:00.00")));
                    cue.put("style", valueAt(parts, indexOfField(eventFields, "style", 3), "Default"));
                    cue.put("text", cleanText);
                    if (alignM.find()) cue.put("alignment", Integer.parseInt(alignM.group(1)));
                    if (boldM.find()) cue.put("bold", "1".equals(boldM.group(1)));
                    if (italicM.find()) cue.put("italic", "1".equals(italicM.group(1)));
                    cuesArr.put(cue);
                }
            }
        }

        JSObject out = new JSObject();
        out.put("title", title);
        out.put("playResX", playResX);
        out.put("playResY", playResY);
        out.put("styles", stylesArr);
        out.put("eventsCount", eventsCount);
        out.put("cues", cuesArr);
        return out;
    }
}
