package com.royo.studio;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Royo Studio: the whole studio runs from the page inside the app; this class gives it files, tiles and the screen. */
public class MainActivity extends Activity {
    private static final String TAG = "RoyoStudio";
    private static final String HOST = "appassets.androidplatform.net";
    private static final String FOLDER = "RoyoStudio";
    private static final int PICK = 41, STORE = 42;
    private static final Pattern TILE = Pattern.compile("^/tiles/(\\d{1,2})/(\\d{1,7})/(\\d{1,7})\\.png$");

    private WebView web;
    private ValueCallback<Uri[]> picker;
    private volatile boolean working;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false);
        // only the page packed inside the app is ever loaded here, so only it can reach this bridge
        web.addJavascriptInterface(new Bridge(), "RoyoNative");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chooser());
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
        // copies lent to Data Centre are only needed for a short while
        File[] old = shareDir().listFiles();
        long limit = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
        if (old != null) for (File f : old) if (f.lastModified() < limit && !f.delete()) Log.w(TAG, "left an old copy");
    }

    private final class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String path = u.getPath() == null ? "/" : u.getPath();
            try {
                if (path.equals("/") || path.equals("/index.html")) return new WebResourceResponse("text/html", "utf-8", getAssets().open("index.html"));
                Matcher m = TILE.matcher(path);
                if (m.matches()) return tile(m.group(1), m.group(2), m.group(3));
            } catch (IOException e) {
                Log.w(TAG, "request failed " + path, e);
            }
            return reply(404, "Not found", "text/plain", new byte[0]);
        }

        // Android 7 and later call this form; it is newer than the build library, so it carries no override mark
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (HOST.equals(u.getHost())) return false;
            String scheme = u.getScheme();
            if ("https".equals(scheme) || "http".equals(scheme) || "mailto".equals(scheme) || "tel".equals(scheme)) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (ActivityNotFoundException e) {
                    Log.w(TAG, "nothing can open the link", e);
                }
            }
            return true;
        }
    }

    private static WebResourceResponse reply(int code, String reason, String type, byte[] body) {
        HashMap<String, String> head = new HashMap<String, String>();
        head.put("Access-Control-Allow-Origin", "*");
        return new WebResourceResponse(type, null, code, reason, head, new ByteArrayInputStream(body));
    }

    /** Ground level tiles (public Terrarium set) fetched for the site screen. */
    private static WebResourceResponse tile(String z, String x, String y) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/" + z + "/" + x + "/" + y + ".png").openConnection();
            c.setConnectTimeout(8000);
            c.setReadTimeout(12000);
            if (c.getResponseCode() != 200) return reply(502, "No tile", "text/plain", new byte[0]);
            InputStream in = c.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0 && out.size() < 4000000) out.write(buf, 0, n);
            in.close();
            return reply(200, "OK", "image/png", out.toByteArray());
        } catch (IOException e) {
            return reply(502, "No tile", "text/plain", new byte[0]);
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private final class Chooser extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (picker != null) picker.onReceiveValue(null);
            picker = callback;
            String[] types = params.getAcceptTypes();
            boolean pictures = types != null && types.length > 0;
            if (pictures) for (String t : types) if (t == null || !t.startsWith("image/")) pictures = false;
            Intent i = new Intent(Intent.ACTION_GET_CONTENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType(pictures ? "image/*" : "*/*");
            try {
                startActivityForResult(i, PICK);
            } catch (ActivityNotFoundException e) {
                picker.onReceiveValue(null);
                picker = null;
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK || picker == null) return;
        Uri[] chosen = null;
        if (result == RESULT_OK && data != null && data.getData() != null) chosen = new Uri[]{data.getData()};
        picker.onReceiveValue(chosen);
        picker = null;
    }

    /** One file being written. */
    private static final class Target {
        OutputStream out;
        Uri uri;
        File file;
        String name;
        boolean share; // a copy lent to Data Centre, kept inside the app
    }

    private File shareDir() {
        File dir = new File(getCacheDir(), "share");
        if (!dir.isDirectory() && !dir.mkdirs()) Log.w(TAG, "no share folder");
        return dir;
    }

    public final class Bridge {
        private final HashMap<String, Target> open = new HashMap<String, Target>();
        private int next = 1;

        @JavascriptInterface
        public synchronized String begin(String filename, String mime) {
            String name = clean(filename);
            Target t = new Target();
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    int dot = name.lastIndexOf('.');
                    String type = dot < 0 ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(dot + 1).toLowerCase(Locale.US));
                    ContentValues v = new ContentValues();
                    v.put("_display_name", name);
                    v.put("mime_type", type == null ? "application/octet-stream" : type);
                    v.put("relative_path", "Download/" + FOLDER);
                    v.put("is_pending", 1);
                    t.uri = getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
                    if (t.uri == null) return "";
                    t.out = getContentResolver().openOutputStream(t.uri);
                    t.name = name;
                } else {
                    if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                        runOnUiThread(new Runnable() {
                            @Override
                            public void run() {
                                requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, STORE);
                            }
                        });
                        return "";
                    }
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), FOLDER);
                    if (!dir.isDirectory() && !dir.mkdirs()) return "";
                    File f = new File(dir, name);
                    int dot = name.lastIndexOf('.');
                    for (int i = 2; f.exists() && i < 1000; i++) f = new File(dir, dot < 0 ? name + " (" + i + ")" : name.substring(0, dot) + " (" + i + ")" + name.substring(dot));
                    t.file = f;
                    t.name = f.getName();
                    t.out = new FileOutputStream(f);
                }
                if (t.out == null) {
                    discard(t);
                    return "";
                }
            } catch (Exception e) {
                Log.w(TAG, "could not create " + name, e);
                discard(t);
                return "";
            }
            String token = "f" + next++;
            open.put(token, t);
            return token;
        }

        /** Starts a file that will be lent to Royo Data Centre. Written with chunk() and end(). */
        @JavascriptInterface
        public synchronized String beginShare(String filename) {
            String name = clean(filename);
            Target t = new Target();
            t.share = true;
            try {
                t.file = new File(shareDir(), name);
                t.name = name;
                t.out = new FileOutputStream(t.file);
            } catch (Exception e) {
                Log.w(TAG, "could not create " + name, e);
                return "";
            }
            String token = "f" + next++;
            open.put(token, t);
            return token;
        }

        /** Opens Data Centre with files made by beginShare(). Returns "" or what went wrong. */
        @JavascriptInterface
        public String send(String names, String client, String location, String folder, String note) {
            try {
                JSONArray list = new JSONArray(names);
                ArrayList<Uri> uris = new ArrayList<Uri>();
                for (int i = 0; i < list.length(); i++) {
                    String n = clean(list.getString(i));
                    if (!new File(shareDir(), n).isFile()) return "Could not find the prepared file.";
                    uris.add(new Uri.Builder().scheme("content").authority(FileProvider.AUTHORITY).appendPath(n).build());
                }
                if (uris.isEmpty()) return "Nothing to send.";
                Intent intent = new Intent(uris.size() == 1 ? Intent.ACTION_SEND : Intent.ACTION_SEND_MULTIPLE);
                intent.setPackage("com.royo.datacentre");
                intent.setType(uris.size() == 1 ? FileProvider.typeOf(uris.get(0).getLastPathSegment()) : "*/*");
                if (uris.size() == 1) intent.putExtra(Intent.EXTRA_STREAM, uris.get(0));
                else intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
                ClipData clip = ClipData.newRawUri("files", uris.get(0));
                for (int i = 1; i < uris.size(); i++) clip.addItem(new ClipData.Item(uris.get(i)));
                intent.setClipData(clip);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                intent.putExtra("com.royo.APP", "Royo Studio");
                intent.putExtra("com.royo.CLIENT", client);
                intent.putExtra("com.royo.LOCATION", location);
                intent.putExtra("com.royo.FOLDER", folder);
                intent.putExtra("com.royo.NOTE", note);
                startActivity(intent);
                return "";
            } catch (ActivityNotFoundException e) {
                return "Install Royo Data Centre first, then try again.";
            } catch (Exception e) {
                Log.w(TAG, "could not send", e);
                return "Could not send to Data Centre.";
            }
        }

        @JavascriptInterface
        public synchronized boolean chunk(String token, String base64) {
            Target t = open.get(token);
            if (t == null) return false;
            try {
                t.out.write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                Log.w(TAG, "could not write", e);
                return false;
            }
        }

        @JavascriptInterface
        public synchronized String end(String token, boolean ok) {
            Target t = open.remove(token);
            if (t == null) return "";
            try {
                t.out.close();
                if (!ok) {
                    discard(t);
                    return "";
                }
                if (t.share) return t.name;
                if (t.uri != null) {
                    ContentValues v = new ContentValues();
                    v.put("is_pending", 0);
                    getContentResolver().update(t.uri, v, null, null);
                    String saved = nameOf(t.uri);
                    if (saved != null) t.name = saved;
                } else {
                    sendBroadcast(new Intent(Intent.ACTION_MEDIA_SCANNER_SCAN_FILE, Uri.fromFile(t.file)));
                }
                return "Downloads/" + FOLDER + "/" + t.name;
            } catch (Exception e) {
                Log.w(TAG, "could not finish", e);
                discard(t);
                return "";
            }
        }

        @JavascriptInterface
        public void setBars(final boolean dark) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Window w = getWindow();
                    int colour = dark ? Color.BLACK : Color.rgb(235, 235, 232);
                    w.setStatusBarColor(colour);
                    w.setNavigationBarColor(colour);
                    web.setBackgroundColor(colour);
                    View d = w.getDecorView();
                    int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | 0x00000010; // 0x10: light navigation bar (Android 8)
                    int flags = d.getSystemUiVisibility();
                    d.setSystemUiVisibility(dark ? flags & ~light : flags | light);
                }
            });
        }

        @JavascriptInterface
        public void setOrientation(final String mode) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    int want = "portrait".equals(mode) ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
                            : "landscape".equals(mode) ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                            : android.content.pm.ActivityInfo.SCREEN_ORIENTATION_FULL_USER;
                    if (getRequestedOrientation() != want) setRequestedOrientation(want);
                }
            });
        }

        @JavascriptInterface
        public void keepAwake(final boolean on) {
            working = on;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
    }

    /** A file name with nothing in it that could point outside the folder. */
    private static String clean(String name) {
        String n = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]+", "_").trim();
        while (n.startsWith(".")) n = n.substring(1);
        if (n.length() > 120) n = n.substring(n.length() - 120);
        return n.length() == 0 ? "royo_file" : n;
    }

    private String nameOf(Uri uri) {
        Cursor c = getContentResolver().query(uri, new String[]{"_display_name"}, null, null, null);
        if (c == null) return null;
        try {
            return c.moveToFirst() ? c.getString(0) : null;
        } finally {
            c.close();
        }
    }

    private void discard(Target t) {
        try {
            if (t.out != null) t.out.close();
        } catch (IOException ignored) {
            // the file is being thrown away
        }
        try {
            if (t.uri != null) getContentResolver().delete(t.uri, null, null);
            if (t.file != null && t.file.exists() && !t.file.delete()) Log.w(TAG, "left a part file behind");
        } catch (Exception e) {
            Log.w(TAG, "could not remove a part file", e);
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(function(){try{return !!(window.royoBack&&window.royoBack())}catch(e){return false}})()", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) finish();
            }
        });
    }

    @Override
    protected void onPause() {
        // a pack or video being made carries on if the screen is covered for a moment
        if (!working) web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
