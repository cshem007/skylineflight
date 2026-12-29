package io.github.cshem007.skyline;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.usb.UsbAccessory;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;

/**
 * A DJI remote on a cable. This class only moves bytes; what they mean is in src/dji.ts, on the page.
 * Top socket: the remote is the USB host and we are its "accessory" (id "top"). Bottom socket: we are the host (id "dev|name|interface").
 */
final class Remote {
    private static final String TAG = "SkylineUsb", GRANT = "io.github.cshem007.skyline.USB";
    private static final int DJI = 0x2CA3;
    private final Context ctx;
    private final WebView web;
    private final UsbManager usb;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private String wanted = "";      // the way we are waiting for permission for
    private volatile Line line;             // touched on the UI thread only, except write()

    private final BroadcastReceiver events = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) {
            String a = i.getAction();
            if (GRANT.equals(a)) {
                String id = wanted; wanted = "";
                if (id.isEmpty()) return;
                if (i.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)) start(id); else tell("closed", "you did not allow it");
            } else if (UsbManager.ACTION_USB_DEVICE_ATTACHED.equals(a)) plugged();
            else if (line != null && (line.top ? UsbManager.ACTION_USB_ACCESSORY_DETACHED : UsbManager.ACTION_USB_DEVICE_DETACHED).equals(a)) line.lost("it was unplugged");
        }
    };

    @android.annotation.SuppressLint("UnspecifiedRegisterReceiverFlag")      // before Android 13 there is no such flag; a faked answer gains nothing, opening the port still needs the real permission
    Remote(Context c, WebView w) {
        ctx = c; web = w; usb = (UsbManager) c.getSystemService(Context.USB_SERVICE);
        IntentFilter f = new IntentFilter(GRANT);
        f.addAction(UsbManager.ACTION_USB_DEVICE_ATTACHED); f.addAction(UsbManager.ACTION_USB_DEVICE_DETACHED); f.addAction(UsbManager.ACTION_USB_ACCESSORY_DETACHED);
        if (Build.VERSION.SDK_INT >= 33) c.registerReceiver(events, f, Context.RECEIVER_NOT_EXPORTED); else c.registerReceiver(events, f);
    }
    void destroy() { ctx.unregisterReceiver(events); stop(); }
    void plugged() { tell("plug", ""); }

    /** Calls the page. Data is base64, other text is ours, so quoting is enough. */
    private void tell(String kind, String data) { ui.post(() -> web.evaluateJavascript("window.__skylineUsb&&__skylineUsb('" + kind + "'," + JSONObject.quote(data) + ")", null)); }

    // ---- called by the page, on a WebView thread ----

    @JavascriptInterface public String ways() {
        JSONArray out = new JSONArray();
        try {
            UsbAccessory a = accessory();
            if (a != null) out.put(new JSONObject().put("id", "top").put("top", true).put("name", a.getDescription() + " " + a.getModel() + " " + a.getVersion()));
            // the remote has several interfaces and only one of them answers: offer them all, serial data first
            for (int serial = 1; serial >= 0; serial--) for (UsbDevice d : usb.getDeviceList().values()) if (d.getVendorId() == DJI) for (int i = 0; i < d.getInterfaceCount(); i++) {
                UsbInterface f = d.getInterface(i);
                if ((f.getInterfaceClass() == UsbConstants.USB_CLASS_CDC_DATA) != (serial == 1) || bulk(f, UsbConstants.USB_DIR_IN) == null || bulk(f, UsbConstants.USB_DIR_OUT) == null) continue;
                out.put(new JSONObject().put("id", "dev|" + d.getDeviceName() + "|" + i).put("top", false).put("name", String.valueOf(d.getProductName())));
            }
        } catch (JSONException | RuntimeException e) { Log.w(TAG, e); }
        Log.i(TAG, "ways " + out);
        return out.toString();
    }

    @JavascriptInterface public void open(String id) {
        ui.post(() -> {
            stop();
            try {
                boolean top = "top".equals(id);
                UsbAccessory a = top ? accessory() : null;
                UsbDevice d = top ? null : device(id);
                if (a == null && d == null) { tell("closed", "it is not plugged in any more"); return; }
                if (top ? usb.hasPermission(a) : usb.hasPermission(d)) { start(id); return; }
                wanted = id;
                PendingIntent p = PendingIntent.getBroadcast(ctx, 0, new Intent(GRANT).setPackage(ctx.getPackageName()), Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                if (top) usb.requestPermission(a, p); else usb.requestPermission(d, p);
            } catch (RuntimeException e) { tell("closed", String.valueOf(e.getMessage())); }
        });
    }
    @JavascriptInterface public void write(String b64) { Line l = line; if (l != null) l.out.offer(Base64.decode(b64, Base64.DEFAULT)); }      // full queue: this request is dropped, the next one comes in 40 ms
    @JavascriptInterface public void close() { ui.post(this::stop); }

    // ---- the rest runs on the UI thread, reading and writing on their own ----

    void stop() { if (line != null) { line.end(); line = null; } }

    private void start(String id) {
        stop();
        try { line = "top".equals(id) ? new Top(accessory()) : new Bottom(device(id), Integer.parseInt(id.substring(id.lastIndexOf('|') + 1))); }
        catch (IOException | RuntimeException e) { Log.w(TAG, e); tell("closed", String.valueOf(e.getMessage())); return; }
        tell("open", "");
        line.run();
    }

    private UsbAccessory accessory() { UsbAccessory[] l = usb.getAccessoryList(); if (l != null) for (UsbAccessory a : l) if (String.valueOf(a.getManufacturer()).toUpperCase(java.util.Locale.ROOT).contains("DJI")) return a; return null; }
    private UsbDevice device(String id) { return usb.getDeviceList().get(id.substring(4, id.lastIndexOf('|'))); }
    private static UsbEndpoint bulk(UsbInterface f, int dir) {
        for (int i = 0; i < f.getEndpointCount(); i++) { UsbEndpoint e = f.getEndpoint(i); if (e.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK && e.getDirection() == dir) return e; }
        return null;
    }

    private abstract class Line {
        final boolean top;
        final BlockingQueue<byte[]> out = new ArrayBlockingQueue<>(8);
        volatile boolean over;
        private final ByteArrayOutputStream heard = new ByteArrayOutputStream();
        private boolean asked;
        Line(boolean top) { this.top = top; }
        abstract int read(byte[] b) throws IOException;      // 0: nothing yet, -1: gone
        abstract void send(byte[] b) throws IOException;
        abstract void shut();

        void run() {
            Thread r = new Thread(() -> {
                byte[] b = new byte[16384];      // the accessory driver hands over up to 16 KB at once and drops what does not fit
                try { while (!over) { int n = read(b); if (n < 0) throw new IOException("the cable went quiet"); if (n > 0) give(b, n); } }
                catch (IOException e) { lost(String.valueOf(e.getMessage())); }
                if (!top) shut();      // closing the device under a running read can crash; this read gives up within 0.2 s
            }, "remote-read");
            Thread w = new Thread(() -> {
                try { while (!over) { byte[] b = out.take(); if (b.length > 0 && !over) send(b); } }
                catch (IOException e) { lost(String.valueOf(e.getMessage())); }
                catch (InterruptedException e) { /* closed */ }
            }, "remote-write");
            r.setDaemon(true); w.setDaemon(true); r.start(); w.start();
        }
        /** Hands bytes to the page, at most once per turn of the UI thread, so a busy page is not flooded. */
        private void give(byte[] b, int n) {
            synchronized (heard) {
                if (heard.size() > 65536) heard.reset();      // the page is asleep: old stick positions are worth nothing
                heard.write(b, 0, n);
                if (asked) return;
                asked = true;
            }
            ui.post(() -> {
                String s;
                synchronized (heard) { asked = false; s = Base64.encodeToString(heard.toByteArray(), Base64.NO_WRAP); heard.reset(); }
                if (!over) web.evaluateJavascript("window.__skylineUsb&&__skylineUsb('data','" + s + "')", null);
            });
        }
        void lost(String why) { ui.post(() -> { if (over) return; Log.i(TAG, "lost: " + why); if (line == this) line = null; end(); tell("closed", why); }); }
        void end() { if (over) return; over = true; out.clear(); out.offer(new byte[0]); if (top) shut(); }
    }

    private final class Top extends Line {
        private final ParcelFileDescriptor fd;
        private final FileInputStream in;
        private final FileOutputStream to;
        Top(UsbAccessory a) throws IOException {
            super(true);
            fd = a == null ? null : usb.openAccessory(a);
            if (fd == null) throw new IOException("another app is using it");
            in = new FileInputStream(fd.getFileDescriptor()); to = new FileOutputStream(fd.getFileDescriptor());
        }
        @Override int read(byte[] b) throws IOException { return in.read(b); }
        @Override void send(byte[] b) throws IOException { to.write(b); }
        @Override void shut() { try { fd.close(); } catch (IOException e) { /* already gone */ } }
    }

    private final class Bottom extends Line {
        private final UsbDeviceConnection c;
        private final UsbInterface face;
        private final UsbEndpoint in, to;
        Bottom(UsbDevice d, int n) throws IOException {
            super(false);
            c = d == null ? null : usb.openDevice(d);
            if (c == null) throw new IOException("another app is using it");
            face = d.getInterface(n); in = bulk(face, UsbConstants.USB_DIR_IN); to = bulk(face, UsbConstants.USB_DIR_OUT);
            if (!c.claimInterface(face, true)) { c.close(); throw new IOException("another app is using it"); }
            if (face.getInterfaceClass() != UsbConstants.USB_CLASS_CDC_DATA) return;
            // what a serial cable would say: 115200 baud, 8N1, and "somebody is listening"
            UsbInterface ctl = null;
            for (int i = 0; i < n; i++) if (d.getInterface(i).getInterfaceClass() == UsbConstants.USB_CLASS_COMM) ctl = d.getInterface(i);
            if (ctl != null) c.claimInterface(ctl, true);
            int id = (ctl != null ? ctl : face).getId();
            byte[] rate = { 0, (byte) 0xC2, 1, 0, 0, 0, 8 };
            c.controlTransfer(0x21, 0x20, 0, id, rate, rate.length, 500);
            c.controlTransfer(0x21, 0x22, 3, id, null, 0, 500);
        }
        @Override int read(byte[] b) { return Math.max(0, c.bulkTransfer(in, b, b.length, 200)); }      // silence and "gone" look the same here; the detach message tells
        @Override void send(byte[] b) throws IOException { if (c.bulkTransfer(to, b, b.length, 500) < 0) throw new IOException("it does not take requests"); }
        @Override void shut() { c.releaseInterface(face); c.close(); }
    }
}
