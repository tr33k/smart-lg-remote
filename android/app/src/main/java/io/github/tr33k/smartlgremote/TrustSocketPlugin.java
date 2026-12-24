package io.github.tr33k.smartlgremote;

import android.speech.tts.TextToSpeech;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.URI;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * Native helpers the WebView cannot do itself:
 *  - WebSocket/HTTPS to the TV, whose certificate is self-signed (accepted ONLY for private LAN addresses),
 *  - Wake-on-LAN (UDP), local IP lookup, a small LAN scan for webOS TVs.
 * JavaScript sees this as the Capacitor plugin "TrustSocket" (see app/native.js).
 */
@CapacitorPlugin(name = "TrustSocket")
public class TrustSocketPlugin extends Plugin {
    private final Map<String, WebSocket> sockets = new ConcurrentHashMap<>();
    private final ExecutorService io = Executors.newCachedThreadPool();
    private OkHttpClient client;

    @Override
    public void load() {
        try {
            final X509TrustManager trustAll = new X509TrustManager() {
                public void checkClientTrusted(X509Certificate[] c, String a) {}
                public void checkServerTrusted(X509Certificate[] c, String a) {}
                public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
            };
            SSLContext ctx = SSLContext.getInstance("TLS");
            ctx.init(null, new TrustManager[]{trustAll}, new SecureRandom());
            client = new OkHttpClient.Builder()
                .sslSocketFactory(ctx.getSocketFactory(), trustAll)
                .hostnameVerifier((h, s) -> true)
                .connectTimeout(6, TimeUnit.SECONDS)
                .readTimeout(0, TimeUnit.MILLISECONDS)
                .build();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    /** Certificate checks are skipped only for addresses on a private network. */
    private static boolean isLan(String host) {
        try {
            InetAddress a = InetAddress.getByName(host);
            return a.isSiteLocalAddress() || a.isLinkLocalAddress() || a.isLoopbackAddress();
        } catch (Exception e) {
            return false;
        }
    }

    private void emit(String id, String type, String data, String message) {
        JSObject o = new JSObject();
        o.put("id", id);
        o.put("type", type);
        if (data != null) o.put("data", data);
        if (message != null) o.put("message", message);
        notifyListeners("socket", o);
    }

    @PluginMethod
    public void open(final PluginCall call) {
        final String url = call.getString("url", "");
        io.execute(() -> {
            try {
                URI u = URI.create(url);
                if (!("ws".equals(u.getScheme()) || "wss".equals(u.getScheme())) || u.getHost() == null || !isLan(u.getHost())) {
                    call.reject("Only ws:// or wss:// addresses on your local network are allowed");
                    return;
                }
                final String id = UUID.randomUUID().toString();
                Request req = new Request.Builder().url(url.replaceFirst("^ws", "http")).build();
                WebSocket ws = client.newWebSocket(req, new WebSocketListener() {
                    @Override public void onOpen(WebSocket w, Response r) { emit(id, "open", null, null); }
                    @Override public void onMessage(WebSocket w, String text) { emit(id, "message", text, null); }
                    @Override public void onClosed(WebSocket w, int code, String reason) { sockets.remove(id); emit(id, "close", null, null); }
                    @Override public void onFailure(WebSocket w, Throwable t, Response r) {
                        sockets.remove(id);
                        emit(id, "error", null, t.getMessage());
                    }
                });
                sockets.put(id, ws);
                JSObject res = new JSObject();
                res.put("id", id);
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void send(PluginCall call) {
        WebSocket ws = sockets.get(call.getString("id", ""));
        if (ws == null) { call.reject("socket is closed"); return; }
        if (ws.send(call.getString("data", ""))) call.resolve(); else call.reject("send failed");
    }

    @PluginMethod
    public void close(PluginCall call) {
        WebSocket ws = sockets.remove(call.getString("id", ""));
        if (ws != null) ws.close(1000, null);
        call.resolve();
    }

    /** Wake-on-LAN: a magic packet to the broadcast addresses and to the TV itself. */
    @PluginMethod
    public void wake(final PluginCall call) {
        final String mac = call.getString("mac", "");
        final String host = call.getString("host", "");
        io.execute(() -> {
            try {
                String[] parts = mac.replaceAll("[^0-9a-fA-F]", "").length() == 12 ? mac.split("[:-]") : new String[0];
                if (parts.length != 6) { call.reject("Invalid MAC address"); return; }
                byte[] m = new byte[6];
                for (int i = 0; i < 6; i++) m[i] = (byte) Integer.parseInt(parts[i], 16);
                byte[] pkt = new byte[102];
                for (int i = 0; i < 6; i++) pkt[i] = (byte) 0xff;
                for (int i = 0; i < 16; i++) System.arraycopy(m, 0, pkt, 6 + i * 6, 6);
                List<String> targets = new ArrayList<>();
                targets.add("255.255.255.255");
                if (!host.isEmpty()) {
                    targets.add(host);
                    int dot = host.lastIndexOf('.');
                    if (dot > 0) targets.add(host.substring(0, dot) + ".255");
                }
                try (DatagramSocket s = new DatagramSocket()) {
                    s.setBroadcast(true);
                    for (String t : targets) {
                        for (int port : new int[]{9, 7}) {
                            try { s.send(new DatagramPacket(pkt, pkt.length, InetAddress.getByName(t), port)); } catch (Exception ignored) { }
                        }
                    }
                }
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    // Spoken replies. The WebView has no speechSynthesis on some phones, so use the system text-to-speech engine directly.
    private TextToSpeech tts;
    private boolean ttsReady;
    private String ttsPending;

    /** While enabled, MainActivity sends the phone's volume buttons to the TV instead of changing the phone's volume. */
    @PluginMethod
    public void setVolumeKeys(PluginCall call) {
        MainActivity.volumeKeys = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        call.resolve();
    }

    @PluginMethod
    public void speak(PluginCall call) {
        final String text = call.getString("text", "");
        final String lang = call.getString("lang", "");
        if (text.isEmpty()) { call.resolve(); return; }
        if (tts == null) {
            ttsPending = text;
            tts = new TextToSpeech(getContext().getApplicationContext(), status -> {
                ttsReady = status == TextToSpeech.SUCCESS;
                if (ttsReady && ttsPending != null) { speakNow(ttsPending, lang); ttsPending = null; }
            });
        } else if (ttsReady) {
            speakNow(text, lang);
        }
        call.resolve();
    }

    private void speakNow(String text, String lang) {
        try {
            if (!lang.isEmpty()) tts.setLanguage(java.util.Locale.forLanguageTag(lang));
            tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "slr");
        } catch (Exception ignored) { }
    }

    @PluginMethod
    public void stopSpeak(PluginCall call) {
        ttsPending = null;
        if (tts != null && ttsReady) tts.stop();
        call.resolve();
    }

    @PluginMethod
    public void localIp(PluginCall call) {
        JSObject res = new JSObject();
        res.put("ip", firstLanIp());
        call.resolve(res);
    }

    private static String firstLanIp() {
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                Enumeration<InetAddress> addrs = ni.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress a = addrs.nextElement();
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress();
                }
            }
        } catch (Exception ignored) { }
        return null;
    }

    /** Probes prefix.1 ... prefix.254 on the given TCP ports; returns hosts with at least one open port. */
    @PluginMethod
    public void scan(final PluginCall call) {
        final String prefix = call.getString("prefix", "");
        final int timeout = call.getInt("timeout", 700);
        final JSArray portArr = call.getArray("ports");
        if (!prefix.matches("\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}")) { call.reject("bad network prefix"); return; }
        io.execute(() -> {
            try {
                final List<Integer> ports = new ArrayList<>();
                if (portArr != null) for (int i = 0; i < portArr.length(); i++) ports.add(portArr.getInt(i));
                if (ports.isEmpty()) ports.add(3001);
                ExecutorService pool = Executors.newFixedThreadPool(64);
                final Map<String, List<Integer>> found = new ConcurrentHashMap<>();
                for (int n = 1; n <= 254; n++) {
                    final String host = prefix + "." + n;
                    pool.execute(() -> {
                        for (int p : ports) {
                            try (Socket s = new Socket()) {
                                s.connect(new InetSocketAddress(host, p), timeout);
                                found.computeIfAbsent(host, k -> Collections.synchronizedList(new ArrayList<>())).add(p);
                            } catch (Exception ignored) { }
                        }
                    });
                }
                pool.shutdown();
                pool.awaitTermination(30, TimeUnit.SECONDS);
                JSArray hosts = new JSArray();
                for (Map.Entry<String, List<Integer>> e : found.entrySet()) {
                    JSObject h = new JSObject();
                    h.put("host", e.getKey());
                    JSArray ps = new JSArray();
                    for (int p : e.getValue()) ps.put(p);
                    h.put("ports", ps);
                    hosts.put(h);
                }
                JSObject res = new JSObject();
                res.put("hosts", hosts);
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    /** App icons are served by the TV over self-signed HTTPS; returns them as a data URL (max 500 KB). */
    @PluginMethod
    public void fetchImage(final PluginCall call) {
        final String url = call.getString("url", "");
        io.execute(() -> {
            try {
                URI u = URI.create(url);
                if (u.getHost() == null || !isLan(u.getHost()) || !(u.getPath() != null && u.getPath().startsWith("/resources/"))) {
                    call.reject("not a TV image");
                    return;
                }
                try (Response r = client.newCall(new Request.Builder().url(url).build()).execute()) {
                    if (!r.isSuccessful() || r.body() == null) { call.reject("image unavailable"); return; }
                    InputStream in = r.body().byteStream();
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int n, total = 0;
                    while ((n = in.read(buf)) > 0) {
                        total += n;
                        if (total > 500_000) { call.reject("image too large"); return; }
                        out.write(buf, 0, n);
                    }
                    String type = r.header("content-type", "image/png");
                    JSObject res = new JSObject();
                    res.put("dataUrl", "data:" + type + ";base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                    call.resolve(res);
                }
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }
}
