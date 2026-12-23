package com.bluecench.app;
import android.Manifest;
import android.app.*;
import android.bluetooth.BluetoothAdapter;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.media.*;
import android.net.*;
import android.net.http.*;
import android.net.wifi.WifiManager;
import android.os.*;
import android.provider.*;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;

/** Blue Cench for Android. One page is stored in the app and works offline (nearby chat); a second one shows your Blue Cench server. */
public class MainActivity extends Activity implements Sink {
  static final String HOME = "https://app.bluecench.invalid"; // answered from inside the app, never from the network
  private WebView home, web; private FrameLayout root; private Links links; private Lan lan; private Bt bt; private String server = ""; private boolean front;
  private WifiManager.MulticastLock lock; private final ExecutorService work = Executors.newCachedThreadPool(), order = Executors.newSingleThreadExecutor(); private final Handler ui = new Handler(Looper.getMainLooper());
  private ValueCallback<Uri[]> files; private Uri shot; private final Map<Integer, Runnable> after = new HashMap<Integer, Runnable>(); private int code = 100, note = 10;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); root = new FrameLayout(this); root.setBackgroundColor(Color.rgb(4, 7, 13)); setContentView(root);
    if (Build.VERSION.SDK_INT >= 26) { NotificationManager m = getSystemService(NotificationManager.class); m.createNotificationChannel(new NotificationChannel("nearby", "Nearby is on", NotificationManager.IMPORTANCE_LOW)); NotificationChannel c = new NotificationChannel("messages", "Messages", NotificationManager.IMPORTANCE_HIGH); m.createNotificationChannel(c); NotificationChannel k = new NotificationChannel("calls", "Calls", NotificationManager.IMPORTANCE_HIGH); k.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build()); k.enableVibration(true); m.createNotificationChannel(k); }
    links = new Links(this); lan = new Lan(this, links, Lan.PORT, null); bt = new Bt(this, this, links);
    WifiManager w = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE); if (w != null) { lock = w.createMulticastLock("bluecench"); lock.setReferenceCounted(false); }
    home = view(true); root.addView(home); home.loadUrl(HOME + "/index.html");
  }
  private WebView view(final boolean own) {
    final WebView v = new WebView(this); WebSettings s = v.getSettings(); v.setBackgroundColor(Color.rgb(4, 7, 13)); v.setLayoutParams(new FrameLayout.LayoutParams(-1, -1));
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setSupportZoom(false); s.setTextZoom(100); s.setGeolocationEnabled(true); s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    s.setUserAgentString(s.getUserAgentString() + " BlueCenchApp/4.3"); CookieManager.getInstance().setAcceptCookie(true);
    if (own) v.addJavascriptInterface(new Bridge(), "BCN"); // only the page inside the app gets this
    v.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView x, WebResourceRequest r) {
        if (!own) return null; Uri u = r.getUrl(); if (!u.toString().startsWith(HOME + "/")) return "blob".equals(u.getScheme()) || "data".equals(u.getScheme()) ? null : none();
        String p = u.getPath().substring(1); if (p.isEmpty()) p = "index.html"; if (p.contains("..")) return none();
        try { return new WebResourceResponse(type(p), "UTF-8", 200, "OK", Collections.singletonMap("Cache-Control", "no-store"), getAssets().open(p)); } catch (IOException e) { return none(); }
      }
      @Override public boolean shouldOverrideUrlLoading(WebView x, WebResourceRequest r) { return leave(r.getUrl()); }
      @Override public void onReceivedSslError(WebView x, SslErrorHandler h, SslError e) { certificate(h, e); }
      @Override public void onReceivedError(WebView x, WebResourceRequest r, WebResourceError e) { if (!own && r.isForMainFrame()) { say("Cannot reach this Blue Cench. Check that it is running and that you are on the same Wi-Fi."); closeServer(); } }
      @Override public boolean onRenderProcessGone(WebView x, RenderProcessGoneDetail d) { recreate(); return true; }
    });
    v.setWebChromeClient(new WebChromeClient() {
      @Override public void onPermissionRequest(final PermissionRequest q) { ui.post(new Runnable() { public void run() {
        String o = q.getOrigin().toString(); if (!(own && o.startsWith(HOME)) && !(!own && o.startsWith(server))) { q.deny(); return; }
        final List<String> want = new ArrayList<String>(), sys = new ArrayList<String>();
        for (String r : q.getResources()) { if (r.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) { want.add(r); sys.add(Manifest.permission.RECORD_AUDIO); } if (r.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) { want.add(r); sys.add(Manifest.permission.CAMERA); } }
        if (want.isEmpty()) { q.deny(); return; }
        need(sys, new Runnable() { public void run() { if (has(sys)) q.grant(want.toArray(new String[0])); else q.deny(); } });
      } }); }
      @Override public void onGeolocationPermissionsShowPrompt(final String o, final GeolocationPermissions.Callback cb) { final List<String> l = Arrays.asList(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION); need(l, new Runnable() { public void run() { cb.invoke(o, has(l.subList(1, 2)), false); } }); }
      @Override public boolean onShowFileChooser(WebView x, ValueCallback<Uri[]> cb, FileChooserParams p) { choose(cb, p); return true; }
    });
    v.setDownloadListener(new DownloadListener() { @Override public void onDownloadStart(final String url, String ua, final String cd, final String mime, long n) { need(old(), new Runnable() { public void run() { try { DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url)); String c = CookieManager.getInstance().getCookie(url); if (c != null) r.addRequestHeader("Cookie", c); String f = URLUtil.guessFileName(url, cd, mime); r.setTitle(f).setMimeType(mime).setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED).setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, f); ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r); say("Downloading " + f); } catch (RuntimeException e) { say("This file cannot be downloaded."); } } }); } });
    return v;
  }
  private static WebResourceResponse none() { return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0])); }
  private static String type(String p) { return p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".html") ? "text/html" : p.endsWith(".json") ? "application/json" : p.endsWith(".svg") ? "image/svg+xml" : p.endsWith(".woff2") ? "font/woff2" : "application/octet-stream"; }
  private boolean leave(Uri u) {
    String s = u.toString(); if ("bluecench".equals(u.getScheme())) { closeServer(); return true; }
    if (s.startsWith(HOME + "/") || (!server.isEmpty() && (s.equals(server) || s.startsWith(server + "/")))) return false;
    if (Arrays.asList("http", "https", "mailto", "tel", "geo").contains(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { say("No app can open this link."); }
    return true;
  }
  private void say(String t) { Toast.makeText(this, t, Toast.LENGTH_LONG).show(); }

  // ---------- your Blue Cench server ----------
  private void openServer(String url) { server = url; if (web != null) { root.removeView(web); web.destroy(); } web = view(false); root.addView(web); home.setVisibility(View.INVISIBLE); web.loadUrl(url + "/"); }
  private void closeServer() { if (web == null) return; root.removeView(web); web.destroy(); web = null; home.setVisibility(View.VISIBLE); }
  /** A computer at home has a home-made certificate. Ask once, remember it, and warn if it ever changes. */
  private void certificate(final SslErrorHandler h, SslError e) {
    final String host = Uri.parse(e.getUrl()).getHost() + ":" + Uri.parse(e.getUrl()).getPort(); String ip = Uri.parse(e.getUrl()).getHost(), f = null;
    try { byte[] d = Build.VERSION.SDK_INT >= 29 ? e.getCertificate().getX509Certificate().getEncoded() : SslCertificate.saveState(e.getCertificate()).getByteArray("x509-certificate"); StringBuilder s = new StringBuilder(); for (byte x : MessageDigest.getInstance("SHA-256").digest(d)) s.append(String.format("%02X", x)); f = s.toString(); } catch (Exception ignored) { }
    if (f == null || ip == null || !ip.matches("(10\\.|192\\.168\\.|172\\.(1[6-9]|2\\d|3[01])\\.|169\\.254\\.|100\\.).*")) { h.cancel(); return; }
    final SharedPreferences p = getSharedPreferences("trust", 0); final String was = p.getString(host, null), now = f; if (now.equals(was)) { h.proceed(); return; }
    new AlertDialog.Builder(this).setTitle(was == null ? "Connect to the Blue Cench at " + ip + "?" : "The identity of " + ip + " has changed").setMessage((was == null ? "Continue only if you know whose computer this is." : "This happens after it was installed again, but it can also be someone else.") + "\n\nCertificate: " + now.substring(0, 24)).setCancelable(false)
      .setPositiveButton("Connect", new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int i) { p.edit().putString(host, now).apply(); h.proceed(); } }).setNegativeButton("Cancel", new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int i) { h.cancel(); closeServer(); } }).show();
  }

  // ---------- permissions ----------
  private boolean has(List<String> l) { for (String s : l) if (checkSelfPermission(s) != PackageManager.PERMISSION_GRANTED) return false; return true; }
  private void need(List<String> l, Runnable r) { if (l.isEmpty() || has(l)) { r.run(); return; } after.put(++code, r); requestPermissions(l.toArray(new String[0]), code); }
  @Override public void onRequestPermissionsResult(int c, String[] p, int[] g) { Runnable r = after.remove(c); if (r != null) r.run(); }
  private static List<String> old() { return Build.VERSION.SDK_INT < 29 ? Collections.singletonList(Manifest.permission.WRITE_EXTERNAL_STORAGE) : Collections.<String>emptyList(); }
  private static List<String> blue() { return Build.VERSION.SDK_INT >= 31 ? Arrays.asList(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_ADVERTISE) : Collections.singletonList(Manifest.permission.ACCESS_FINE_LOCATION); }

  // ---------- choosing files, with the camera as an option ----------
  private void choose(final ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams p) {
    if (files != null) files.onReceiveValue(null); files = cb; shot = null; final String t = TextUtilsJoin(p.getAcceptTypes()); final boolean many = p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE;
    final boolean img = t.contains("image/"); final Runnable go = new Runnable() { public void run() {
      Intent i = new Intent(Intent.ACTION_GET_CONTENT); i.addCategory(Intent.CATEGORY_OPENABLE); i.setType(img && t.contains("video/") ? "*/*" : img ? "image/*" : "*/*"); if (img && t.contains("video/")) i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/*", "video/*"}); i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many); Intent all = Intent.createChooser(i, "Choose");
      if (img && has(Collections.singletonList(Manifest.permission.CAMERA)) && Build.VERSION.SDK_INT >= 29) { ContentValues v = new ContentValues(); v.put(MediaStore.Images.Media.DISPLAY_NAME, "BlueCench_" + System.currentTimeMillis() + ".jpg"); v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg"); shot = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v); Intent k = new Intent(MediaStore.ACTION_IMAGE_CAPTURE); k.putExtra(MediaStore.EXTRA_OUTPUT, shot); k.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION); all.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{k}); }
      try { startActivityForResult(all, 7); } catch (ActivityNotFoundException e) { files.onReceiveValue(null); files = null; } } };
    if (img) need(Collections.singletonList(Manifest.permission.CAMERA), go); else go.run();
  }
  private static String TextUtilsJoin(String[] a) { StringBuilder b = new StringBuilder(); if (a != null) for (String s : a) b.append(s).append(','); return b.toString(); }
  @Override protected void onActivityResult(int q, int r, Intent d) {
    if (q == 8) { if (r == RESULT_OK) work.execute(new Runnable() { public void run() { bt.start(); } }); return; } if (q != 7 || files == null) return;
    List<Uri> l = new ArrayList<Uri>(); if (r == RESULT_OK) { if (d != null && d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) l.add(d.getClipData().getItemAt(i).getUri()); else if (d != null && d.getData() != null) l.add(d.getData()); else if (shot != null) { l.add(shot); shot = null; } }
    if (shot != null) try { getContentResolver().delete(shot, null, null); } catch (RuntimeException ignored) { } shot = null; files.onReceiveValue(l.isEmpty() ? null : l.toArray(new Uri[0])); files = null;
  }

  // ---------- what the page inside the app may ask for ----------
  @Override public void event(final String json) { ui.post(new Runnable() { public void run() { if (home != null) home.evaluateJavascript("window.bcnEvent&&bcnEvent(" + json + ")", null); } }); }
  private void reply(final int id, final boolean ok, final String v) { ui.post(new Runnable() { public void run() { if (home != null) home.evaluateJavascript("bcnReply(" + id + "," + ok + "," + v + ")", null); } }); }
  private abstract class Job implements Runnable { final int id; Job(int id) { this.id = id; } abstract String go() throws Exception; public void run() { try { String v = go(); if (v != WAIT) reply(id, true, v == null ? "true" : v); } catch (Exception e) { reply(id, false, Json.str(e instanceof IOException && e.getMessage() != null ? e.getMessage() : "That did not work.")); } } }
  private static final String WAIT = new String("wait");
  final class Bridge {
    @JavascriptInterface public void call(final int id, final String m, final String args) {
      ("send".equals(m) ? order : work).execute(new Job(id) { String go() throws Exception {
        final JSONObject a = new JSONObject(args);
        if (m.equals("send")) { links.send(a.getString("conn"), Json.unb64(a.getString("data"))); return null; }
        if (m.equals("start")) { if (lock != null) lock.acquire(); boolean w = lan.start(a.optString("name"), a.optString("id")); boolean b = has(blue()) && bt.start(); if (!b && !has(blue())) event("{\"t\":\"state\",\"bt\":false,\"note\":\"Bluetooth is not allowed yet\"}"); if (b) keep(true); return "{\"wifi\":" + w + ",\"bt\":" + b + "}"; }
        if (m.equals("stop")) { lan.stop(); bt.stop(); links.closeAll(); if (lock != null && lock.isHeld()) lock.release(); keep(false); return null; }
        if (m.equals("scan")) { if (has(blue())) { if (bt.ready()) bt.scan(); else ui.post(new Runnable() { public void run() { try { startActivityForResult(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), 8); } catch (RuntimeException e) { say("Turn on Bluetooth in the settings of your phone."); } } }); } return null; }
        if (m.equals("connect")) { String x = a.getString("addr"); if (x.matches("[0-9A-F:]{17}")) bt.connect(x); else if (x.matches("[\\d.]+:\\d+")) lan.connect(x); else throw new IOException("That address is not valid."); return null; }
        if (m.equals("close")) { links.close(a.getString("conn")); return null; }
        if (m.equals("perms")) return "{\"bluetooth\":\"" + (has(blue()) ? "granted" : "prompt") + "\"}";
        if (m.equals("ask")) { final List<String> l = a.optString("what").equals("bluetooth") ? blue() : Build.VERSION.SDK_INT >= 33 ? Collections.singletonList("android.permission.POST_NOTIFICATIONS") : Collections.<String>emptyList(); final boolean b = a.optString("what").equals("bluetooth"); ui.post(new Runnable() { public void run() { need(l, new Runnable() { public void run() { final boolean ok = has(l); if (ok && b) work.execute(new Runnable() { public void run() { if (bt.start()) keep(true); } }); reply(id, true, String.valueOf(ok)); } }); } }); return WAIT; }
        if (m.equals("notify")) { tell(a.optString("title"), a.optString("text"), a.optBoolean("call")); return null; }
        if (m.equals("save")) { save(a.optString("name", "file"), a.optString("mime", "application/octet-stream"), Base64.decode(a.getString("data"), Base64.DEFAULT)); return null; }
        if (m.equals("fopen")) return Json.str(fopen(a.optString("name", "file"), a.optString("mime")));
        if (m.equals("fwrite")) { Part p = parts.get(a.getString("id")); if (p == null) throw new IOException("That file is closed."); try { p.out.write(Base64.decode(a.getString("data"), Base64.DEFAULT)); } catch (IOException e) { throw new IOException("There is not enough space on this device."); } return null; }
        if (m.equals("fclose")) { Part p = parts.remove(a.getString("id")); if (p != null) p.end(a.optBoolean("ok")); return "\"Downloads\""; }
        if (m.equals("openServer")) { final Uri u = Uri.parse(a.getString("url")); if (!("http".equals(u.getScheme()) || "https".equals(u.getScheme())) || u.getHost() == null) throw new IOException("That address is not valid."); ui.post(new Runnable() { public void run() { openServer(u.getScheme() + "://" + u.getEncodedAuthority()); } }); return null; }
        throw new IOException("Unknown request.");
      } });
    }
  }
  private void keep(boolean on) { Intent i = new Intent(this, KeepService.class); try { if (!on) stopService(i); else if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i); } catch (RuntimeException ignored) { } }
  private void tell(String title, String text, boolean call) {
    if (front) return; Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, call ? "calls" : "messages") : new Notification.Builder(this).setDefaults(Notification.DEFAULT_ALL).setPriority(Notification.PRIORITY_HIGH);
    b.setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle(title).setContentText(text).setAutoCancel(true).setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE)); ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(note = note > 60 ? 10 : note + 1, b.build());
  }
  // Large files are written into Downloads while they arrive.
  private final java.util.concurrent.ConcurrentHashMap<String, Part> parts = new java.util.concurrent.ConcurrentHashMap<String, Part>(); private int partNo = 0;
  private final class Part { OutputStream out; Uri uri; File file; void end(boolean ok) throws IOException { out.close(); if (uri != null) { if (ok) { ContentValues v = new ContentValues(); v.put("is_pending", 0); getContentResolver().update(uri, v, null, null); } else getContentResolver().delete(uri, null, null); } else if (!ok) file.delete(); } }
  private synchronized String fopen(String name, String mime) throws IOException {
    name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_"); Part p = new Part();
    if (Build.VERSION.SDK_INT >= 29) { ContentValues v = new ContentValues(); v.put(MediaStore.MediaColumns.DISPLAY_NAME, name); if (mime.length() > 0) v.put(MediaStore.MediaColumns.MIME_TYPE, mime); v.put("is_pending", 1); p.uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); if (p.uri == null) throw new IOException("There is no place to save this file."); p.out = new java.io.BufferedOutputStream(getContentResolver().openOutputStream(p.uri), 1 << 20); }
    else { p.file = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), name); p.out = new java.io.BufferedOutputStream(new FileOutputStream(p.file), 1 << 20); }
    String id = "f" + (++partNo); parts.put(id, p); return id;
  }
  private void save(String name, String mime, byte[] d) throws IOException {
    name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_"); OutputStream o;
    if (Build.VERSION.SDK_INT >= 29) { ContentValues v = new ContentValues(); v.put(MediaStore.MediaColumns.DISPLAY_NAME, name); v.put(MediaStore.MediaColumns.MIME_TYPE, mime); Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); if (u == null) throw new IOException("There is no place to save this file."); o = getContentResolver().openOutputStream(u); }
    else { File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS); o = new FileOutputStream(new File(dir, name)); }
    if (o == null) throw new IOException("There is no place to save this file."); try { o.write(d); } finally { o.close(); }
  }
  @Override protected void onResume() { super.onResume(); front = true; ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancelAll(); }
  @Override protected void onPause() { front = false; super.onPause(); }
  @Override public void onBackPressed() {
    if (web != null) { if (web.canGoBack()) web.goBack(); else closeServer(); return; }
    home.evaluateJavascript("window.bcnBack?bcnBack():false", new ValueCallback<String>() { @Override public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); } });
  }
  @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); }
  @Override protected void onDestroy() { lan.stop(); bt.stop(); links.closeAll(); keep(false); if (lock != null && lock.isHeld()) lock.release(); work.shutdownNow(); order.shutdownNow(); if (web != null) web.destroy(); if (home != null) { home.destroy(); home = null; } super.onDestroy(); }
}
