package com.pineapple.nuvio;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import javax.net.ssl.SSLSocketFactory;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Pure Java RFC 3977 / RFC 4643 / RFC 8143 NNTP/NNTPS client with yEnc binary decoding
 * and XXE-hardened NZB XML parsing for Android APK builds.
 */
public final class NntpClient {

    private NntpClient() {}

    public static final class Config {
        public final String host;
        public final int port;
        public final boolean ssl;
        public final String username;
        public final String password;
        public final int timeoutMs;

        public Config(String host, int port, boolean ssl, String username, String password, int timeoutMs) {
            this.host = host != null ? host.trim() : "";
            this.port = port;
            this.ssl = ssl;
            this.username = username != null ? username : "";
            this.password = password != null ? password : "";
            this.timeoutMs = timeoutMs > 0 ? timeoutMs : 12000;
        }
    }

    private static Socket openSocket(Config cfg) throws IOException {
        Socket base = new Socket();
        base.connect(new InetSocketAddress(cfg.host, cfg.port), cfg.timeoutMs);
        base.setSoTimeout(cfg.timeoutMs);
        if (cfg.ssl) {
            SSLSocketFactory factory = (SSLSocketFactory) SSLSocketFactory.getDefault();
            return factory.createSocket(base, cfg.host, cfg.port, true);
        }
        return base;
    }

    private static String readLineAscii(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int prev = -1;
        int cur;
        while ((cur = in.read()) != -1) {
            if (cur == '\n') {
                byte[] bytes = buf.toByteArray();
                int len = bytes.length;
                if (len > 0 && prev == '\r') len--;
                return new String(bytes, 0, len, StandardCharsets.ISO_8859_1);
            }
            buf.write(cur);
            prev = cur;
        }
        if (buf.size() == 0) return null;
        return new String(buf.toByteArray(), StandardCharsets.ISO_8859_1);
    }

    private static void sendCommand(OutputStream out, String command) throws IOException {
        out.write((command + "\r\n").getBytes(StandardCharsets.ISO_8859_1));
        out.flush();
    }

    private static void authenticate(Config cfg, InputStream in, OutputStream out) throws IOException {
        if (cfg.username.isEmpty()) return;
        sendCommand(out, "AUTHINFO USER " + cfg.username);
        String userResp = readLineAscii(in);
        if (userResp == null) throw new IOException("Connection closed during NNTP username auth.");
        if (userResp.startsWith("281")) return;
        if (!userResp.startsWith("381")) {
            throw new IOException("NNTP AUTHINFO USER rejected: " + userResp);
        }
        sendCommand(out, "AUTHINFO PASS " + cfg.password);
        String passResp = readLineAscii(in);
        if (passResp == null || !passResp.startsWith("281")) {
            throw new IOException("NNTP AUTHINFO PASS rejected: " + (passResp != null ? passResp : "empty"));
        }
    }

    public static JSObject testConnection(Config cfg) {
        JSObject res = new JSObject();
        res.put("ok", false);
        if (cfg.host.isEmpty() || cfg.port < 1 || cfg.port > 65535) {
            res.put("error", "Valid NNTP host and port are required.");
            return res;
        }
        try (Socket socket = openSocket(cfg);
             InputStream in = new BufferedInputStream(socket.getInputStream());
             OutputStream out = new BufferedOutputStream(socket.getOutputStream())) {
            String banner = readLineAscii(in);
            if (banner == null || (!banner.startsWith("200") && !banner.startsWith("201"))) {
                res.put("error", "Unexpected NNTP greeting: " + banner);
                return res;
            }
            authenticate(cfg, in, out);
            sendCommand(out, "QUIT");
            res.put("ok", true);
            res.put("banner", banner);
            res.put("tls", cfg.ssl);
            return res;
        } catch (Exception e) {
            res.put("error", e.getMessage() != null ? e.getMessage() : "NNTP connection failed.");
            return res;
        }
    }

    public static byte[] decodeYenc(byte[] rawBody) {
        String text = new String(rawBody, StandardCharsets.ISO_8859_1);
        int beginIdx = text.indexOf("=ybegin ");
        if (beginIdx < 0) return rawBody;
        int dataStart = text.indexOf('\n', beginIdx);
        if (dataStart < 0) return rawBody;
        dataStart++;

        int partIdx = text.indexOf("=ypart ", dataStart);
        if (partIdx >= 0 && partIdx < dataStart + 256) {
            int afterPart = text.indexOf('\n', partIdx);
            if (afterPart > 0) dataStart = afterPart + 1;
        }

        int endIdx = text.indexOf("\n=yend", dataStart);
        if (endIdx < 0) endIdx = text.length();

        ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(64, endIdx - dataStart));
        boolean escaped = false;
        for (int i = dataStart; i < endIdx; i++) {
            int b = text.charAt(i) & 0xFF;
            if (b == '\r' || b == '\n') continue;
            if (escaped) {
                out.write((b - 64 - 42) & 0xFF);
                escaped = false;
            } else if (b == '=') {
                escaped = true;
            } else {
                out.write((b - 42) & 0xFF);
            }
        }
        return out.toByteArray();
    }

    public static byte[] fetchArticleBody(Config cfg, String messageId) throws IOException {
        String cleanId = messageId.trim();
        if (!cleanId.startsWith("<")) cleanId = "<" + cleanId;
        if (!cleanId.endsWith(">")) cleanId = cleanId + ">";

        try (Socket socket = openSocket(cfg);
             InputStream in = new BufferedInputStream(socket.getInputStream());
             OutputStream out = new BufferedOutputStream(socket.getOutputStream())) {
            String banner = readLineAscii(in);
            if (banner == null || (!banner.startsWith("200") && !banner.startsWith("201"))) {
                throw new IOException("Bad NNTP banner: " + banner);
            }
            authenticate(cfg, in, out);
            sendCommand(out, "BODY " + cleanId);
            String resp = readLineAscii(in);
            if (resp == null || !resp.startsWith("222")) {
                throw new IOException("Article unavailable (" + cleanId + "): " + resp);
            }

            ByteArrayOutputStream body = new ByteArrayOutputStream();
            String line;
            while ((line = readLineAscii(in)) != null) {
                if (".".equals(line)) break;
                if (line.startsWith("..")) {
                    line = line.substring(1);
                }
                body.write(line.getBytes(StandardCharsets.ISO_8859_1));
                body.write('\n');
            }
            sendCommand(out, "QUIT");
            return body.toByteArray();
        }
    }

    public static JSObject parseNzbXml(String xmlText) throws Exception {
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        try { factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true); } catch (Exception ignored) {}
        try { factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true); } catch (Exception ignored) {}
        try { factory.setFeature("http://xml.org/sax/features/external-general-entities", false); } catch (Exception ignored) {}
        try { factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false); } catch (Exception ignored) {}
        factory.setExpandEntityReferences(false);

        DocumentBuilder builder = factory.newDocumentBuilder();
        Document doc = builder.parse(new ByteArrayInputStream(xmlText.getBytes(StandardCharsets.UTF_8)));

        NodeList fileNodes = doc.getElementsByTagName("file");
        JSArray filesArr = new JSArray();
        long grandTotalBytes = 0L;

        for (int i = 0; i < fileNodes.getLength(); i++) {
            Element fileEl = (Element) fileNodes.item(i);
            String subject = fileEl.getAttribute("subject");
            String poster = fileEl.getAttribute("poster");

            JSArray groupsArr = new JSArray();
            NodeList groupNodes = fileEl.getElementsByTagName("group");
            for (int g = 0; g < groupNodes.getLength(); g++) {
                String gText = groupNodes.item(g).getTextContent();
                if (gText != null && !gText.trim().isEmpty()) {
                    groupsArr.put(gText.trim());
                }
            }

            List<JSObject> segs = new ArrayList<>();
            long fileBytes = 0L;
            NodeList segNodes = fileEl.getElementsByTagName("segment");
            for (int s = 0; s < segNodes.getLength(); s++) {
                Element segEl = (Element) segNodes.item(s);
                int number = s + 1;
                long bytes = 0L;
                try { number = Integer.parseInt(segEl.getAttribute("number")); } catch (NumberFormatException ignored) {}
                try { bytes = Long.parseLong(segEl.getAttribute("bytes")); } catch (NumberFormatException ignored) {}
                String msgId = segEl.getTextContent() != null ? segEl.getTextContent().trim() : "";
                if (msgId.isEmpty()) continue;
                if (!msgId.startsWith("<")) msgId = "<" + msgId;
                if (!msgId.endsWith(">")) msgId = msgId + ">";

                JSObject segObj = new JSObject();
                segObj.put("number", number);
                segObj.put("bytes", bytes);
                segObj.put("messageId", msgId);
                segs.add(segObj);
                fileBytes += bytes;
            }

            Collections.sort(segs, new Comparator<JSObject>() {
                @Override
                public int compare(JSObject a, JSObject b) {
                    return Integer.compare(a.optInt("number", 0), b.optInt("number", 0));
                }
            });

            JSArray segsArr = new JSArray();
            for (JSObject segObj : segs) {
                segsArr.put(segObj);
            }

            JSObject fileObj = new JSObject();
            fileObj.put("subject", subject);
            fileObj.put("poster", poster);
            fileObj.put("groups", groupsArr);
            fileObj.put("totalBytes", fileBytes);
            fileObj.put("segments", segsArr);
            filesArr.put(fileObj);
            grandTotalBytes += fileBytes;
        }

        JSObject out = new JSObject();
        out.put("fileCount", filesArr.length());
        out.put("totalBytes", grandTotalBytes);
        out.put("files", filesArr);
        return out;
    }
}
