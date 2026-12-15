package kr.woodpecker.admin;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * 우드페커 관리자 앱을 그대로 띄워 주는 앱.
 * 화면 내용은 전부 사이트에서 오므로, 사이트를 고치면 앱도 자동으로 최신이 된다.
 */
public class MainActivity extends Activity {

    static final String START_URL = "https://furniture-quote-app.onrender.com/admin";
    static final String APP_HOST = "furniture-quote-app.onrender.com";
    static final int REQ_FILE = 1001;

    WebView web;
    ProgressBar bar;
    View loading;
    ValueCallback<Uri[]> fileCallback;
    Uri cameraUri;
    boolean firstLoadDone = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));

        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        root.addView(bar, new FrameLayout.LayoutParams(-1, dp(4), Gravity.TOP));

        loading = buildLoadingView();
        root.addView(loading, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(web, true);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false); // 새 창(_blank)도 앱 안에서 열기
        s.setUserAgentString(s.getUserAgentString() + " WoodpeckerApp/1");

        web.addJavascriptInterface(new Bridge(), "WoodpeckerApp");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, ua, disposition, mime, length) -> onDownload(url, disposition, mime));

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(START_URL);
    }

    View buildLoadingView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.WHITE);
        TextView title = new TextView(this);
        title.setText("우드페커 견적");
        title.setTextSize(26);
        title.setTextColor(Color.parseColor("#7c5a37"));
        title.setGravity(Gravity.CENTER);
        TextView msg = new TextView(this);
        msg.setText("불러오는 중이에요…\n처음 열 때는 1분쯤 걸릴 수 있어요.");
        msg.setTextSize(17);
        msg.setTextColor(Color.parseColor("#666666"));
        msg.setGravity(Gravity.CENTER);
        msg.setPadding(0, dp(16), 0, dp(16));
        ProgressBar spin = new ProgressBar(this);
        box.addView(title);
        box.addView(msg);
        box.addView(spin);
        return box;
    }

    int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush(); // 로그인 상태 기억
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    // ---------- 페이지 이동 ----------

    class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri uri = req.getUrl();
            String scheme = uri.getScheme() == null ? "" : uri.getScheme();
            if ((scheme.equals("https") || scheme.equals("http"))
                    && APP_HOST.equalsIgnoreCase(uri.getHost())) {
                return false; // 우리 사이트는 앱 안에서
            }
            if (scheme.equals("blob") || scheme.equals("data")) return false;
            openOutside(uri); // 전화, 문자, 카카오톡, 다른 사이트는 바깥 앱으로
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            bar.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            bar.setVisibility(View.GONE);
            if (!url.startsWith("data:")) {
                firstLoadDone = true;
                loading.setVisibility(View.GONE);
            }
            view.evaluateJavascript(INJECT_JS, null);
            CookieManager.getInstance().flush();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
            if (!req.isForMainFrame()) return;
            loading.setVisibility(View.GONE);
            String html = "<html><head><meta name='viewport' content='width=device-width,initial-scale=1'></head>"
                    + "<body style='font-family:sans-serif;text-align:center;padding-top:30vh;color:#333'>"
                    + "<h2>인터넷 연결을 확인해 주세요</h2>"
                    + "<p style='color:#666'>와이파이나 데이터가 켜져 있는지 봐 주세요.</p>"
                    + "<button onclick='WoodpeckerApp.retry()' style='font-size:20px;padding:14px 40px;"
                    + "border:0;border-radius:10px;background:#9A7148;color:#fff'>다시 시도</button>"
                    + "</body></html>";
            view.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
        }
    }

    void openOutside(Uri uri) {
        try {
            Intent i;
            if ("intent".equals(uri.getScheme())) {
                i = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
            } else {
                i = new Intent(Intent.ACTION_VIEW, uri);
            }
            startActivity(i);
        } catch (Exception e) {
            Toast.makeText(this, "열 수 있는 앱이 없어요.", Toast.LENGTH_SHORT).show();
        }
    }

    // ---------- 사진 고르기 (사진 도면) ----------

    class Chrome extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int p) {
            bar.setProgress(p);
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = cb;

            Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
            pick.addCategory(Intent.CATEGORY_OPENABLE);
            String[] types = params.getAcceptTypes();
            String type = (types != null && types.length > 0 && types[0].length() > 0) ? types[0] : "*/*";
            pick.setType(type);
            if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }

            List<Intent> extra = new ArrayList<>();
            cameraUri = null;
            // 안드로이드 10 이상에서는 권한 없이 사진 찍기도 함께 보여 줌
            if (type.startsWith("image") && Build.VERSION.SDK_INT >= 29) {
                try {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Images.Media.DISPLAY_NAME, "woodpecker_" + System.currentTimeMillis() + ".jpg");
                    v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                    v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Woodpecker");
                    cameraUri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                    if (cameraUri != null) {
                        Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                        cam.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
                        cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                        if (cam.resolveActivity(getPackageManager()) != null) extra.add(cam);
                    }
                } catch (Exception ignored) {
                    cameraUri = null;
                }
            }

            Intent chooser = Intent.createChooser(pick, "사진 선택");
            if (!extra.isEmpty()) chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, extra.toArray(new Intent[0]));
            try {
                startActivityForResult(chooser, REQ_FILE);
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                return false;
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != REQ_FILE) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        if (fileCallback == null) return;
        Uri[] result = null;
        if (resultCode == RESULT_OK) {
            if (data != null && data.getClipData() != null) {
                ClipData c = data.getClipData();
                result = new Uri[c.getItemCount()];
                for (int i = 0; i < c.getItemCount(); i++) result[i] = c.getItemAt(i).getUri();
            } else if (data != null && data.getData() != null) {
                result = new Uri[]{data.getData()};
            } else if (cameraUri != null) {
                result = new Uri[]{cameraUri}; // 카메라로 찍은 사진
            }
        }
        if (result == null && cameraUri != null) {
            try { getContentResolver().delete(cameraUri, null, null); } catch (Exception ignored) {}
        }
        fileCallback.onReceiveValue(result);
        fileCallback = null;
        cameraUri = null;
    }

    // ---------- 저장 (PNG, PDF, 3D 사진) ----------

    void onDownload(String url, String disposition, String mime) {
        if (url.startsWith("blob:")) {
            web.evaluateJavascript("window.__wpSave && window.__wpSave(" + jsString(url) + ", '')", null);
            return;
        }
        if (url.startsWith("data:")) {
            saveDataUrl(url, "");
            return;
        }
        try {
            String name = URLUtil.guessFileName(url, disposition, mime);
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
            r.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url));
            r.setMimeType(mime);
            r.setTitle(name);
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            ((DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE)).enqueue(r);
            Toast.makeText(this, "다운로드 폴더에 저장하고 있어요.", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            openOutside(Uri.parse(url));
        }
    }

    static String jsString(String s) {
        return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'";
    }

    void saveDataUrl(String dataUrl, String name) {
        try {
            int comma = dataUrl.indexOf(',');
            String head = dataUrl.substring(5, comma); // image/png;base64
            String mime = head.split(";")[0];
            if (mime.isEmpty()) mime = "application/octet-stream";
            byte[] bytes = head.contains("base64")
                    ? Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT)
                    : Uri.decode(dataUrl.substring(comma + 1)).getBytes("UTF-8");
            if (name == null || name.isEmpty()) {
                String ext = mime.contains("pdf") ? ".pdf" : mime.contains("png") ? ".png"
                        : mime.contains("jpeg") ? ".jpg" : "";
                name = "woodpecker_" + System.currentTimeMillis() + ext;
            }
            Uri saved = writeToDownloads(bytes, name, mime);
            showSaved(saved, mime, name);
        } catch (Exception e) {
            Toast.makeText(this, "저장하지 못했어요: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    Uri writeToDownloads(byte[] bytes, String name, String mime) throws Exception {
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new Exception("저장 공간");
            try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                os.write(bytes);
            }
            return uri;
        }
        // 안드로이드 9 이하: 권한이 필요 없는 앱 전용 다운로드 폴더
        File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir != null && !dir.exists()) dir.mkdirs();
        File f = new File(dir, name);
        try (FileOutputStream os = new FileOutputStream(f)) {
            os.write(bytes);
        }
        return null;
    }

    void showSaved(Uri uri, String mime, String name) {
        if (uri == null) {
            Toast.makeText(this, "저장했어요: " + name, Toast.LENGTH_LONG).show();
            return;
        }
        new AlertDialog.Builder(this)
                .setTitle("저장했어요")
                .setMessage("휴대폰 '다운로드' 폴더에 저장했어요.\n카카오톡 등으로 바로 보낼까요?")
                .setPositiveButton("보내기", (d, w) -> {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType(mime);
                    send.putExtra(Intent.EXTRA_STREAM, uri);
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(send, "보내기"));
                })
                .setNeutralButton("열어 보기", (d, w) -> {
                    Intent view = new Intent(Intent.ACTION_VIEW);
                    view.setDataAndType(uri, mime);
                    view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    try { startActivity(view); } catch (Exception e) {
                        Toast.makeText(this, "열 수 있는 앱이 없어요.", Toast.LENGTH_SHORT).show();
                    }
                })
                .setNegativeButton("닫기", null)
                .show();
    }

    // ---------- 사이트에서 부르는 기능 ----------

    class Bridge {
        @JavascriptInterface
        public void saveData(String dataUrl, String name) {
            runOnUiThread(() -> saveDataUrl(dataUrl, name));
        }

        @JavascriptInterface
        public void print() {
            runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                String job = "우드페커 견적";
                pm.print(job, web.createPrintDocumentAdapter(job), new PrintAttributes.Builder().build());
            });
        }

        @JavascriptInterface
        public void copy(String text) {
            runOnUiThread(() -> {
                ClipboardManager cb = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                cb.setPrimaryClip(ClipData.newPlainText("woodpecker", text));
            });
        }

        @JavascriptInterface
        public void retry() {
            runOnUiThread(() -> {
                loading.setVisibility(firstLoadDone ? View.GONE : View.VISIBLE);
                web.loadUrl(START_URL);
            });
        }
    }

    /** 페이지마다 넣는 작은 스크립트: 저장·인쇄·복사를 앱 기능으로 연결 */
    static final String INJECT_JS = "(function(){"
            + "if(window.__wpApp)return;window.__wpApp=1;"
            + "var A=window.WoodpeckerApp;"
            + "window.__wpSave=function(href,name){"
            + "  if(href.indexOf('data:')===0){A.saveData(href,name||'');return;}"
            + "  fetch(href).then(function(r){return r.blob();}).then(function(b){"
            + "    var fr=new FileReader();fr.onload=function(){A.saveData(fr.result,name||'');};fr.readAsDataURL(b);"
            + "  });};"
            + "function want(a){var h=a&&a.getAttribute&&a.getAttribute('href')||'';"
            + "  return a&&a.hasAttribute&&a.hasAttribute('download')&&(h.indexOf('blob:')===0||h.indexOf('data:')===0);}"
            + "var oc=HTMLAnchorElement.prototype.click;"
            + "HTMLAnchorElement.prototype.click=function(){"
            + "  if(want(this)){window.__wpSave(this.href,this.getAttribute('download'));return;}"
            + "  return oc.apply(this,arguments);};"
            + "document.addEventListener('click',function(e){"
            + "  var a=e.target&&e.target.closest&&e.target.closest('a');"
            + "  if(want(a)){e.preventDefault();window.__wpSave(a.href,a.getAttribute('download'));}"
            + "},true);"
            + "window.print=function(){A.print();};"
            + "try{if(navigator.clipboard){navigator.clipboard.writeText=function(t){A.copy(String(t));return Promise.resolve();};}"
            + "else{navigator.clipboard={writeText:function(t){A.copy(String(t));return Promise.resolve();}};}}catch(e){}"
            + "})();";
}
