package com.henanzsb.sprint120;

import android.Manifest;
import android.net.Uri;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.annotation.ActivityCallback;
import android.app.*;
import android.content.*;
import android.content.ContentValues;
import android.content.res.AssetFileDescriptor;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioTrack;
import android.media.MediaRecorder;
import android.media.MediaPlayer;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.AudioEffect;
import android.media.audiofx.NoiseSuppressor;
import android.provider.MediaStore;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Looper;
import android.os.SystemClock;
import android.speech.*;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.core.app.NotificationCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.k2fsa.sherpa.ncnn.MandarinPack;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.net.URL;
import java.net.HttpURLConnection;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;

@CapacitorPlugin(name="StudyServices",permissions={
    @Permission(alias="microphone",strings={"android.permission.RECORD_AUDIO"}),
    @Permission(alias="notify",strings={"android.permission.POST_NOTIFICATIONS"})
})
public class StudyServices extends Plugin {
    private final com.k2fsa.sherpa.ncnn.SherpaNcnn mandarin = new com.k2fsa.sherpa.ncnn.SherpaNcnn();
    private static final String ALIAS="zhidu.personal.api.v2";
    private static final String VAULT="vault.k.";
    private static final String VAULT_IV="vault.iv.";
    private final ExecutorService pool=Executors.newFixedThreadPool(3);
    private final ExecutorService disconnectPool=Executors.newCachedThreadPool(r->{
        Thread t=new Thread(r,"zhidu-disconnect");
        t.setDaemon(true);
        return t;
    });
    private final Map<String,HttpsURLConnection> pending=new ConcurrentHashMap<>();
    private final AtomicInteger utteranceSeq=new AtomicInteger(0);
    private TextToSpeech voice;
    private volatile boolean voiceReady=false;
    private boolean voiceInitializing=false;
    private String pendingSpeakText=null;
    private PluginCall pendingSpeakCall=null;
    private volatile String lastUtteranceId=null;
    private final ExecutorService asrQueue=Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,"zhidu-asr");t.setDaemon(true);return t;});
    private final ExecutorService voicePool=Executors.newCachedThreadPool(r->{
        Thread t=new Thread(r,"zhidu-voice");
        t.setDaemon(true);
        return t;
    });
    // Ownership changes run in bridge order. Network requests must never delay microphone teardown.
    private final ExecutorService captureQueue=Executors.newSingleThreadExecutor(r->new Thread(r,"zhidu-capture"));
    private final AtomicReference<PluginCall> pendingCapture=new AtomicReference<>();
    private final AtomicReference<PluginCall> pendingListenPermission=new AtomicReference<>();
    private String messageId="";
    private final Object msgLock=new Object();
    private volatile boolean msgRecActive=false;
    private volatile AudioRecord msgRecorder=null;
    private volatile Thread msgRecThread=null;
    private final ByteArrayOutputStream msgPcm=new ByteArrayOutputStream();
    private volatile boolean callActive=false;
    private volatile boolean callPassThrough=false;
    private volatile String callSessionId="";
    private volatile AudioRecord callRecorder=null;
    private volatile Thread callThread=null;
    private volatile AcousticEchoCanceler callAec=null;
    private volatile boolean callAecActive=false;
    private volatile NoiseSuppressor callNs=null;
    private final Map<String,AudioTrack> ttsTracks=new ConcurrentHashMap<>();
    private final Map<String,HttpsURLConnection> ttsConns=new ConcurrentHashMap<>();
    private final Set<String> ttsStopped=ConcurrentHashMap.newKeySet();
    // Continuous per-reply TTS session (one AudioTrack, streamed across sentences).
    private final Object sessionLock=new Object();
    private BlockingQueue<Object> ttsQueue=new LinkedBlockingQueue<>();
    private static final Object TTS_POISON=new Object();
    private volatile boolean ttsSessionRunning=false;
    private volatile long ttsSessionGen=0;
    private volatile String ttsSessionId="";
    private volatile AudioTrack sessionTrack=null;
    private volatile HttpsURLConnection sessionConn=null;
    private Thread ttsSessionThread=null;
    private AudioManager audioManager=null;
    private int savedAudioMode=AudioManager.MODE_NORMAL;
    private volatile boolean callAudioEntered=false;

    private SharedPreferences prefs(){return getContext().getSharedPreferences("coach",Context.MODE_PRIVATE);}

    // One encrypted key per endpoint, so several providers can stay signed in at once.
    private void migrateLegacy(){
        SharedPreferences p=prefs();
        String legacy=p.getString("endpoint",null);
        if(legacy==null)return;
        String enc=p.getString("api",""),iv=p.getString("iv","");
        SharedPreferences.Editor edit=p.edit();
        if(!enc.isEmpty()&&!iv.isEmpty()&&!p.contains(VAULT+legacy)){
            edit.putString(VAULT+legacy,enc).putString(VAULT_IV+legacy,iv);
        }
        edit.remove("api").remove("iv").remove("endpoint").apply();
    }

    private boolean externalSlot(String key){
        return key.matches("(?:voice|handoff)(?:@[a-zA-Z0-9_-]{1,80})?:https://.+");
    }
    private List<String> storedEndpoints(){
        migrateLegacy();
        List<String> out=new ArrayList<>();
        for(String k:prefs().getAll().keySet())if(k.startsWith(VAULT)&&!k.startsWith(VAULT+"account:")&&!externalSlot(k.substring(VAULT.length())))out.add(k.substring(VAULT.length()));
        return out;
    }

    private void clearStoredKey(String endpoint){
        if(endpoint!=null&&!endpoint.isEmpty())
            prefs().edit().remove(VAULT+endpoint).remove(VAULT_IV+endpoint).apply();
    }

    private void clearAllKeys(){
        SharedPreferences.Editor edit=prefs().edit();
        for(String k:new ArrayList<>(prefs().getAll().keySet()))if(k.startsWith(VAULT)&&!k.startsWith(VAULT+"account:")&&!externalSlot(k.substring(VAULT.length())))edit.remove(k);
        edit.apply();
    }

    // Share a stored key only with this exact endpoint, its model catalog, or another
    // Gemini model under the same catalog. Decryption keeps the original AES-GCM AAD.
    private static boolean matches(String saved,String target){
        if(saved.equals(target))return true;
        String prefix=saved.replaceFirst("/(?:chat/completions|messages|responses|models/[A-Za-z0-9_.-]+:generateContent)$","");
        if(prefix.equals(saved))return false;
        if(target.split("\\?",2)[0].equals(prefix+"/models"))return true;
        String gemini="/models/[A-Za-z0-9_.-]+:generateContent$";
        return saved.endsWith(":generateContent")&&target.endsWith(":generateContent")&&target.replaceFirst(gemini,"").equals(prefix);
    }

    private String boundEndpoint(String target){
        if(target==null)return "";
        if(externalSlot(target))return target;
        for(String saved:storedEndpoints())if(matches(saved,target))return saved;
        return "";
    }

    private synchronized boolean hasValidStoredKey(String endpoint){
        if(endpoint==null||endpoint.isEmpty()||Build.VERSION.SDK_INT<23)return false;
        String saved=boundEndpoint(endpoint);
        if(saved.isEmpty())return false;
        SharedPreferences p=prefs();
        if(p.getString(VAULT+saved,"").isEmpty()||p.getString(VAULT_IV+saved,"").isEmpty())return false;
        try{
            KeyStore store=KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            if(!store.containsAlias(ALIAS)){
                clearStoredKey(saved);
                return false;
            }
            return true;
        }catch(Exception e){
            return false;
        }
    }

    private synchronized String secret(String endpoint,String value) throws Exception {
        if(Build.VERSION.SDK_INT<23)throw new IOException();
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if(value!=null){
            if(!store.containsAlias(ALIAS)){
                KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
                gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
                gen.generateKey();
            }
            SecretKey key=(SecretKey)store.getKey(ALIAS,null);
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE,key);
            cipher.updateAAD(endpoint.getBytes(StandardCharsets.UTF_8));
            byte[] encrypted=cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            prefs().edit().putString(VAULT+endpoint,Base64.encodeToString(encrypted,Base64.NO_WRAP))
                .putString(VAULT_IV+endpoint,Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)).apply();
            return "";
        }
        SharedPreferences p=prefs();
        String enc=p.getString(VAULT+endpoint,null),iv=p.getString(VAULT_IV+endpoint,null);
        if(enc==null||iv==null||!store.containsAlias(ALIAS))throw new IOException();
        SecretKey key=(SecretKey)store.getKey(ALIAS,null);
        if(key==null)throw new IOException();
        try{
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,Base64.decode(iv,Base64.DEFAULT)));
            cipher.updateAAD(endpoint.getBytes(StandardCharsets.UTF_8));
            return new String(cipher.doFinal(Base64.decode(enc,Base64.DEFAULT)),StandardCharsets.UTF_8);
        }catch(Exception e){
            clearStoredKey(endpoint);
            throw e;
        }
    }

    // The system picker supplies a single writable URI, without storage permissions.
    // Supports Chinese filenames and .json / .md / .html / .txt for note exports and printable exam papers.
    @PluginMethod public void exportBackup(PluginCall call) {
        String filename = call.getString("filename");
        String data = call.getString("data");
        if (filename != null && filename.length() > 120) filename = filename.substring(0, 120);
        boolean validName = filename != null && !filename.isEmpty()
            && !filename.matches(".*[/\\\\\\p{Cntrl}].*")
            && filename.matches("(?i).+\\.(json|md|html|txt)");
        if (data == null || data.isEmpty() || !validName) {
            call.reject("文件内容为空或格式不支持（支持 .json / .md / .html / .txt 文件）");
            return;
        }
        String mime = call.getString("mime", "");
        if (!"application/json".equals(mime) && !"text/html".equals(mime) && !"text/markdown".equals(mime) && !"text/plain".equals(mime)) {
            mime = filename.toLowerCase(Locale.ROOT).endsWith(".json") ? "application/json" : "text/plain";
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(mime)
            .putExtra(Intent.EXTRA_TITLE, filename);
        getActivity().runOnUiThread(() -> {
            try { startActivityForResult(call, intent, "finishBackup"); }
            catch (Exception e) { call.reject("无法打开系统保存位置选择器，请换个位置或重试"); }
        });
    }

    // System PrintManager dialog on Android: supports real printers and "Save as PDF", no WebView window.open needed.
    @PluginMethod public void printHtml(PluginCall call) {
        final String html = call.getString("html", "");
        String rawTitle = call.getString("title", "知渡打印");
        if (html == null || html.isEmpty()) {
            call.reject("打印内容为空");
            return;
        }
        final String jobName = (rawTitle == null || rawTitle.trim().isEmpty() ? "知渡打印" : rawTitle.trim()).replaceAll("[\\\\/:*?\"<>|]", "_");
        getActivity().runOnUiThread(() -> {
            try {
                final android.view.ViewGroup parent = (android.view.ViewGroup) getActivity().getWindow().getDecorView();
                final android.webkit.WebView wv = new android.webkit.WebView(getActivity());
                final android.os.Handler handler = new android.os.Handler(Looper.getMainLooper());
                final java.util.concurrent.atomic.AtomicBoolean printed = new java.util.concurrent.atomic.AtomicBoolean(false);
                final java.util.concurrent.atomic.AtomicBoolean cleaned = new java.util.concurrent.atomic.AtomicBoolean(false);
                final Runnable cleanup = () -> {
                    if (!cleaned.compareAndSet(false, true)) return;
                    try { parent.removeView(wv); } catch (Exception ignored) {}
                    try { wv.destroy(); } catch (Exception ignored) {}
                };
                wv.getSettings().setJavaScriptEnabled(false);
                wv.getSettings().setLoadWithOverviewMode(true);
                wv.getSettings().setUseWideViewPort(true);
                wv.setBackgroundColor(0xffffffff);
                android.widget.FrameLayout.LayoutParams lp = new android.widget.FrameLayout.LayoutParams(2, 2);
                parent.addView(wv, lp);
                final Runnable runPrint = () -> {
                    if (!printed.compareAndSet(false, true)) return;
                    try {
                        android.print.PrintManager pm = (android.print.PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                        if (pm == null) throw new IllegalStateException("no print service");
                        pm.print(jobName, wv.createPrintDocumentAdapter(jobName), null);
                        handler.postDelayed(cleanup, 90000);
                        JSObject reply = new JSObject();
                        reply.put("started", true);
                        call.resolve(reply);
                    } catch (Exception e) {
                        cleanup.run();
                        call.reject("无法拉起系统打印服务，可改用导出文件保存");
                    }
                };
                wv.setWebViewClient(new android.webkit.WebViewClient() {
                    @Override public void onPageFinished(android.webkit.WebView view, String url) {
                        handler.postDelayed(runPrint, 350);
                    }
                });
                wv.loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null);
                handler.postDelayed(runPrint, 5000);
            } catch (Exception e) {
                call.reject("无法初始化打印页面，可改用导出文件保存");
            }
        });
    }

    @ActivityCallback
    private void finishBackup(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent selected = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || selected == null || selected.getData() == null) {
            JSObject response = new JSObject();
            response.put("saved",false);
            call.resolve(response);
            return;
        }
        final android.net.Uri uri = selected.getData();
        if (!"content".equals(uri.getScheme())) {
            call.reject("请在系统文件选择器中选取保存位置");
            return;
        }
        pool.execute(() -> {
            try (OutputStream out = getContext().getContentResolver().openOutputStream(uri,"wt")) {
                if (out == null) throw new IOException();
                out.write(call.getString("data").getBytes(StandardCharsets.UTF_8));
            } catch (Exception e) {
                call.reject("未能写入存档，请换一个保存位置或使用复制存档功能");
                return;
            }
            JSObject response = new JSObject();
            response.put("saved",true);
            call.resolve(response);
        });
    }

    @PluginMethod public void accountSession(PluginCall call){
        pool.execute(()->{
            String slot=call.getString("slot","");
            if(!slot.matches("[a-zA-Z0-9_.-]{1,160}")){call.reject("账号标识无效");return;}
            String endpoint="account:"+slot;
            String value=call.getString("value",null);
            JSObject reply=new JSObject();
            try{
                if(value==null){
                    if(prefs().contains(VAULT+endpoint))reply.put("value",secret(endpoint,null));
                }else if(value.isEmpty())clearStoredKey(endpoint);
                else secret(endpoint,value);
                call.resolve(reply);
            }catch(Exception e){call.reject("账号登录状态不可用，请重新登录");}
        });
    }

    @PluginMethod public void saveKey(PluginCall call){
        pool.execute(()->{
            try{
                String url=call.getString("url","");
                String value=call.getString("key","");
                if(value.isEmpty()){
                    if(url.isEmpty())clearAllKeys();
                    else clearStoredKey(boundEndpoint(url));
                }else secret(url,value);
                call.resolve();
            }catch(Exception e){call.reject("此设备不支持安全保存，请仅本次使用");}
        });
    }

    @PluginMethod public void keys(PluginCall call){
        pool.execute(()->{
            JSObject reply=new JSObject();
            JSArray urls=new JSArray();
            for(String url:storedEndpoints())if(hasValidStoredKey(url))urls.put(url);
            reply.put("urls",urls);
            call.resolve(reply);
        });
    }

    @PluginMethod public void hasKey(PluginCall call){
        JSObject reply=new JSObject();
        reply.put("saved",hasValidStoredKey(call.getString("url","")));
        call.resolve(reply);
    }

    // 导出/导入本机加密密钥库，用于登录账号后把各接口的密钥同步到云端并在换机时恢复。
    @PluginMethod public void exportKeys(PluginCall call){
        pool.execute(()->{
            try{
                JSObject reply=new JSObject(),keys=new JSObject();
                for(String url:storedEndpoints()){
                    try{
                        String value=secret(url,null);
                        if(value!=null&&!value.isEmpty())keys.put(url,value);
                    }catch(Exception ignored){}
                }
                reply.put("keys",keys);
                call.resolve(reply);
            }catch(Exception e){
                call.reject("无法读取已保存的密钥");
            }
        });
    }

    @PluginMethod public void importKeys(PluginCall call){
        pool.execute(()->{
            try{
                JSObject keys=call.getObject("keys",new JSObject());
                Iterator<String> it=keys.keys();
                while(it.hasNext()){
                    String url=it.next();
                    String value=keys.optString(url,"");
                    if(url==null||!url.startsWith("https://")||value==null||value.trim().isEmpty())continue;
                    try{secret(url,value.trim());}catch(Exception ignored){}
                }
                call.resolve();
            }catch(Exception e){
                call.reject("无法恢复密钥");
            }
        });
    }

    @PluginMethod public void stop(PluginCall call){
        HttpsURLConnection conn=pending.remove(call.getString("id",""));
        if(conn!=null&&!disconnectPool.isShutdown())disconnectPool.execute(conn::disconnect);
        call.resolve();
    }

    private static class Rejected extends IOException{
        Rejected(String message){super(message);}
    }

    // Validates the target, attaches the stored key when asked, and sends the body.
    private HttpsURLConnection open(PluginCall call,String id) throws IOException{
        String raw=call.getString("url","");
        URL url=new URL(raw);
        String method=call.getString("method","POST");
        if(!"https".equals(url.getProtocol())||url.getUserInfo()!=null||
          !Arrays.asList("GET","PUT","POST").contains(method))throw new IOException();
        HttpsURLConnection conn=(HttpsURLConnection)url.openConnection();
        pending.put(id,conn);
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(18000);conn.setReadTimeout(95000);
        conn.setRequestMethod(method);conn.setUseCaches(false);
        String auth=call.getString("auth","");
        String base=call.getString("rtcBase","");
        boolean rtc=!base.isEmpty();
        if(rtc&&(!method.equals("POST")||!base.matches(".*/(chat/completions|responses)$")||
            !raw.equals(base.replaceFirst("/(chat/completions|responses)$","/realtime/calls")))){
            throw new Rejected("语音服务地址不匹配");
        }
        boolean listing="GET".equals(method)&&call.getString("protocol",null)!=null;
        if(listing&&(!url.getPath().endsWith("/models")||url.getRef()!=null))throw new IOException();
        if("POST".equals(method)||listing){
            String scheme=call.getString("protocol","chat");
            if(Boolean.TRUE.equals(call.getBoolean("stored",false))){
                try{
                    String slot=call.getString("slot","");
                    String target=rtc?base:raw;
                    String found="";
                    if(!slot.isEmpty()){
                        if(!slot.matches("(?:voice|handoff)(?:@[a-zA-Z0-9_-]{1,80})?"))throw new IOException("invalid slot");
                        found=boundEndpoint(slot+":"+target);
                        if(found.isEmpty())throw new IOException("missing independent key");
                    }
                    if(found.isEmpty())found=boundEndpoint(target);
                    if(found.isEmpty()){
                        // Same-host fallback so legacy slot labels never break chat vs call consistency.
                        String wantHost=url.getHost().toLowerCase(Locale.ROOT);
                        for(String candidate:storedEndpoints()){
                            try{if(new URL(candidate).getHost().toLowerCase(Locale.ROOT).equals(wantHost)){found=candidate;break;}}catch(Exception ignored){}
                        }
                    }
                    if(found.isEmpty())throw new IOException("no-key");
                    auth=secret(found,null);
                }
                catch(Exception e){throw new Rejected("未找到可用密钥或密钥无法解密，请在「模型与语音」中重新保存一次密钥。");}
            }
            auth=auth.replaceFirst("(?i)^Bearer +","").trim();
            if(auth.isEmpty()||!auth.matches("[!-~]+"))throw new Rejected("密钥为空或格式无效，请重新填写。");
            conn.setRequestProperty("Accept",rtc?"application/sdp":"application/json, text/event-stream");
            if("anthropic".equals(scheme)){
                conn.setRequestProperty("x-api-key",auth);
                conn.setRequestProperty("anthropic-version","2023-06-01");
            }else if("gemini".equals(scheme)){
                conn.setRequestProperty("x-goog-api-key",auth);
            }else conn.setRequestProperty("Authorization","Bearer "+auth);
        }else if(!auth.isEmpty())conn.setRequestProperty("Authorization",auth);
        if("PUT".equals(method)){
            String tag=call.getString("etag","");
            if(tag.equals("*"))conn.setRequestProperty("If-None-Match","*");
            else if(!tag.isEmpty())conn.setRequestProperty("If-Match",tag);
        }
        if(!method.equals("GET")){
            conn.setDoOutput(true);
            String boundary=call.getString("boundary","");
            if(rtc&&!boundary.matches("[a-zA-Z0-9-]{12,80}"))throw new IOException();
            conn.setRequestProperty("Content-Type",rtc?"multipart/form-data; boundary="+boundary:"application/json; charset=utf-8");
            byte[] data=call.getString("data","").getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(data.length);
            try(OutputStream stream=conn.getOutputStream()){stream.write(data);}
        }
        return conn;
    }

    private String reject(Exception e){
        if(e instanceof Rejected)return e.getMessage();
        if(e instanceof java.net.UnknownHostException)return "无法解析服务域名，请检查地址与手机网络。";
        if(e instanceof java.net.SocketTimeoutException)return "连接或生成超时，请稍后重试。";
        if(e instanceof javax.net.ssl.SSLException)return "HTTPS 证书或握手错误，请检查服务域名与手机时间。";
        if(e instanceof java.net.ConnectException)return "无法连接到该服务，请检查网络、地址和端口。";
        return "请求中断，请检查手机网络或更换服务地址。";
    }

    @PluginMethod public void request(PluginCall call){
        pool.execute(()->{
            String id=call.getString("id","");
            HttpsURLConnection conn=null;
            try{
                conn=open(call,id);
                int status=conn.getResponseCode();
                JSObject reply=new JSObject();
                reply.put("status",status);
                reply.put("etag",conn.getHeaderField("ETag"));
                reply.put("retryAfter",conn.getHeaderField("Retry-After"));
                if(status!=204 && (status>=400 || (status>=200 && status<300))){
                    try(InputStream stream=status>=400?conn.getErrorStream():conn.getInputStream(); ByteArrayOutputStream out=new ByteArrayOutputStream()){
                        if(stream==null){call.resolve(reply);return;}
                        byte[] buf=new byte[8192];int n;
                        while((n=stream.read(buf))!=-1){
                            if(status>=400&&out.size()+n>16384)break;
                            if(out.size()+n>8000000){call.reject("返回内容太长，请缩短问题。");return;}
                            if(!pending.containsKey(id))throw new IOException();
                            out.write(buf,0,n);
                        }
                        reply.put("body",out.toString("UTF-8"));
                    }
                }
                call.resolve(reply);
            }catch(java.net.HttpRetryException e){JSObject result=new JSObject();result.put("status",e.responseCode());call.resolve(result);}
            catch(Exception e){call.reject(reject(e));}
            finally{pending.remove(id);if(conn!=null)conn.disconnect();}
        });
    }

    // Streams the response body to the page as it arrives, so a reply can be spoken
    // sentence by sentence instead of after the whole answer has been generated.
    @PluginMethod public void stream(PluginCall call){
        pool.execute(()->{
            String id=call.getString("id","");
            HttpsURLConnection conn=null;
            try{
                conn=open(call,id);
                int status=conn.getResponseCode();
                if(status>=400){
                    StringBuilder body=new StringBuilder();
                    try(InputStream stream=conn.getErrorStream()){
                        if(stream!=null){
                            byte[] buf=new byte[4096];int n;
                            while((n=stream.read(buf))!=-1&&body.length()<16384)body.append(new String(buf,0,n,StandardCharsets.UTF_8));
                        }
                    }
                    JSObject end=new JSObject();
                    end.put("id",id);end.put("status",status);end.put("body",body.toString());
                    notifyListeners("streamEnd",end);
                    call.resolve(new JSObject().put("status",status));
                    return;
                }
                try(java.io.Reader reader=new InputStreamReader(conn.getInputStream(),StandardCharsets.UTF_8)){
                    char[] buf=new char[2048];int n;
                    while((n=reader.read(buf))!=-1){
                        if(!pending.containsKey(id))break;
                        JSObject chunk=new JSObject();
                        chunk.put("id",id);chunk.put("data",new String(buf,0,n));
                        notifyListeners("streamChunk",chunk);
                    }
                }
                JSObject end=new JSObject();
                end.put("id",id);end.put("status",status);
                notifyListeners("streamEnd",end);
                call.resolve(new JSObject().put("status",status));
            }catch(Exception e){call.reject(reject(e));}
            finally{pending.remove(id);if(conn!=null)conn.disconnect();}
        });
    }

    private final android.os.Handler ui = new android.os.Handler(android.os.Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private PluginCall listening = null;
    private boolean micFinalizing = false;
    private String lastPartial = "";
    private Runnable pendingMicStart = null;
    private PluginCall delayedMicCall = null;
    private long lastMicDestroyAt = 0L;
    private ComponentName preferredRecognizerComponent = null;
    private boolean loadedSavedComponent = false;
    private final Set<String> sessionBadComponents = new HashSet<>();

    private static boolean matchesId(PluginCall target, String id) {
        return target != null && (id.isEmpty() || id.equals(target.getString("id", "")));
    }

    private void cancelListenPermission(String id) {
        PluginCall request = pendingListenPermission.get();
        if (matchesId(request, id)) pendingListenPermission.compareAndSet(request, null);
    }

    @PluginMethod public void listen(PluginCall call) {
        pendingListenPermission.set(null);
        if (!micGranted()) {
            pendingListenPermission.set(call);
            requestPermissionForAlias("microphone", call, "micPermission");
            return;
        }
        ui.post(() -> scheduleMicStart(call));
    }

    @PermissionCallback private void micPermission(PluginCall call) {
        if (!pendingListenPermission.compareAndSet(call, null)) { call.reject("语音已停止"); return; }
        if (!micGranted()) {
            call.reject("没有麦克风权限（权限检查·系统未授予），请在系统设置中允许知渡使用麦克风。");
            return;
        }
        scheduleMicStart(call);
    }

    @PluginMethod public void stopListening(PluginCall call) {
        String id = call.getString("id", "");
        cancelListenPermission(id);
        ui.post(() -> {
            boolean finalize = Boolean.TRUE.equals(call.getBoolean("finalize", false));
            if (matchesId(delayedMicCall, id)) {
                closeMicInternal(null, finalize ? "说话时间太短，请按住多说一会儿。" : "语音已停止", true);
            }
            if (matchesId(listening, id)) {
                if (finalize && recognizer != null) {
                    micFinalizing = true;
                    try { recognizer.stopListening(); } catch (Exception ignored) {}
                    final PluginCall target = listening;
                    ui.postDelayed(() -> {
                        if (listening == target) {
                            String partial = lastPartial == null ? "" : lastPartial.trim();
                            closeMicInternal(partial.isEmpty() ? null : partial, partial.isEmpty() ? "没有听清，请再试一次。" : null, true);
                        }
                    }, 2200);
                } else {
                    micFinalizing = false;
                    closeMicInternal(null, "语音已停止", true);
                }
            }
            call.resolve();
        });
    }

    @PluginMethod public void closeMic(PluginCall call) {
        cancelListenPermission("");
        ui.post(() -> { closeMicInternal(null, "语音已关闭", true); call.resolve(); });
    }
    private void closeMic(PluginCall call, String reason) {
        ui.post(() -> { closeMicInternal(null, reason, true); if (call != null) call.resolve(); });
    }

    private void scheduleMicStart(PluginCall call) {
        if (callActive || msgRecActive || pendingCapture.get() != null) {
            call.reject("麦克风正在录音，请稍后再试。");
            return;
        }
        if (pendingMicStart != null) { ui.removeCallbacks(pendingMicStart); pendingMicStart = null; }
        if (delayedMicCall != null) {
            PluginCall prev = delayedMicCall;
            delayedMicCall = null;
            prev.reject("已切换到新的语音识别。");
        }
        if (listening != null) closeMicInternal(null, "已切换到新的语音识别。", false);
        // System recognizer conflicts with lingering call audio mode on HyperOS / MIUI.
        if (!callActive) {
            releaseCallAudio();
            AudioManager am = audioManager();
            if (am != null) { try { if (am.getMode() != AudioManager.MODE_NORMAL) am.setMode(AudioManager.MODE_NORMAL); } catch (Exception ignored) {} }
        }
        loadSavedComponentIfNeeded();
        // A transient busy response must not permanently disable all components until process restart.
        sessionBadComponents.clear();
        long sinceDestroy = SystemClock.elapsedRealtime() - lastMicDestroyAt;
        long waitMs = lastMicDestroyAt == 0L ? 150L : Math.max(150L, 680L - sinceDestroy);
        deferMicStart(call, 0, 0, waitMs);
    }

    private void deferMicStart(PluginCall call, int startIndex, int switches, long waitMs) {
        delayedMicCall = call;
        pendingMicStart = () -> {
            if (delayedMicCall != call) return;
            pendingMicStart = null;
            delayedMicCall = null;
            startMicSession(call, startIndex, switches);
        };
        ui.postDelayed(pendingMicStart, waitMs);
    }

    private void loadSavedComponentIfNeeded() {
        if (loadedSavedComponent) return;
        loadedSavedComponent = true;
        try {
            String saved = getContext().getSharedPreferences("zhidu_speech", Context.MODE_PRIVATE).getString("good_component", "");
            if (saved != null && !saved.isEmpty() && !"default".equals(saved)) preferredRecognizerComponent = ComponentName.unflattenFromString(saved);
        } catch (Exception ignored) {}
    }

    private List<ComponentName> orderedComponents() {
        List<ComponentName> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        if (preferredRecognizerComponent != null) { out.add(preferredRecognizerComponent); seen.add(componentKey(preferredRecognizerComponent)); }
        try {
            Intent probe = new Intent("android.speech.RecognitionService");
            List<android.content.pm.ResolveInfo> list = getContext().getPackageManager().queryIntentServices(probe, 0);
            List<ComponentName> preferredVendors = new ArrayList<>();
            List<ComponentName> others = new ArrayList<>();
            if (list != null) {
                for (android.content.pm.ResolveInfo ri : list) {
                    if (ri.serviceInfo == null) continue;
                    ComponentName cn = new ComponentName(ri.serviceInfo.packageName, ri.serviceInfo.name);
                    String key = componentKey(cn);
                    if (seen.contains(key)) continue;
                    seen.add(key);
                    String low = key.toLowerCase(Locale.ROOT);
                    if (low.contains("miui") || low.contains("xiaomi") || low.contains("iflytek") || low.contains("sogou") || low.contains("baidu")) preferredVendors.add(cn);
                    else others.add(cn);
                }
            }
            out.addAll(preferredVendors);
            out.addAll(others);
        } catch (Exception ignored) {}
        // System default component (null) goes last: on Chinese ROMs the default secure setting often points to a missing Google service.
        out.add(null);
        return out;
    }

    private static String componentKey(ComponentName c) {
        return c == null ? "default" : c.flattenToShortString();
    }

    private void startMicSession(PluginCall call, int startIndex, int switches) {
        // SpeechRecognizer creation/startListening must run on the main thread; hop if called elsewhere.
        if (Looper.myLooper() != Looper.getMainLooper()) { ui.post(() -> startMicSession(call, startIndex, switches)); return; }
        String id = call.getString("id", "");
        if (callActive || msgRecActive || pendingCapture.get() != null) {
            call.reject("麦克风正在录音，请稍后再试。");
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
            delayedMicCall = null;
            call.reject("当前手机没有可用的语音识别服务，请改用打字。");
            return;
        }
        List<ComponentName> comps = orderedComponents();
        int chosenIndex = -1;
        for (int i = startIndex; i < comps.size(); i++) {
            if (!sessionBadComponents.contains(componentKey(comps.get(i)))) { chosenIndex = i; break; }
        }
        if (chosenIndex < 0) {
            delayedMicCall = null;
            call.reject("系统语音识别暂时连接不上，请轻触重试或直接打字。");
            return;
        }
        final ComponentName chosen = comps.get(chosenIndex);
        final int nextIndex = chosenIndex + 1;
        final SpeechRecognizer local;
        try {
            local = chosen != null ? SpeechRecognizer.createSpeechRecognizer(getContext(), chosen) : SpeechRecognizer.createSpeechRecognizer(getContext());
        } catch (Exception ex) {
            sessionBadComponents.add(componentKey(chosen));
            startMicSession(call, nextIndex, switches + 1);
            return;
        }
        recognizer = local;
        listening = call;
        lastPartial = "";
        micFinalizing = false;
        final int switchCount = switches;
        local.setRecognitionListener(new RecognitionListener() {
            private boolean stale() { return recognizer != local || listening != call; }
            @Override public void onReadyForSpeech(Bundle params) { if (!stale()) notifySpeechSignal(id, "ready", ""); }
            @Override public void onBeginningOfSpeech() {
                if (stale()) return;
                notifySpeechSignal(id, "start", "");
            }
            @Override public void onRmsChanged(float rmsdB) {}
            @Override public void onBufferReceived(byte[] buffer) {}
            @Override public void onEndOfSpeech() { if (!stale()) notifySpeechSignal(id, "end", ""); }
            @Override public void onError(int error) {
                if (stale()) return;
                ui.post(() -> handleMicError(local, call, chosen, nextIndex, switchCount, error));
            }
            @Override public void onResults(Bundle results) {
                if (stale()) return;
                ArrayList<String> list = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                String spokenFirst = list != null && !list.isEmpty() ? list.get(0) : "";
                final String spokenFinal = (spokenFirst == null || spokenFirst.trim().isEmpty()) ? lastPartial : spokenFirst;
                ui.post(() -> completeMicSession(local, call, chosen, spokenFinal, null));
            }
            @Override public void onPartialResults(Bundle partialResults) {
                if (stale()) return;
                ArrayList<String> list = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (list != null && !list.isEmpty() && list.get(0) != null) {
                    lastPartial = list.get(0);
                    notifySpeechSignal(id, "partial", lastPartial);
                }
            }
            @Override public void onEvent(int eventType, Bundle params) {}
        });
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.SIMPLIFIED_CHINESE.toLanguageTag());
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1100L);
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 850L);
        try {
            local.startListening(intent);
        } catch (Exception ex) {
            handleMicError(local, call, chosen, nextIndex, switchCount, 5);
        }
    }

    private void handleMicError(SpeechRecognizer local, PluginCall call, ComponentName chosen, int nextIndex, int switchCount, int error) {
        if (listening != call || recognizer != local) return;
        // Never call destroy() synchronously inside a recognizer callback; hand off via ui.postDelayed.
        String partial = lastPartial == null ? "" : lastPartial.trim();
        if (micFinalizing) {
            completeMicSession(local, call, chosen, partial.isEmpty() ? null : partial, partial.isEmpty() ? "没有听清，请靠近麦克风再试一次。" : null);
            return;
        }
        if (error == 5 || error == 8 || error == 11) {
            // CLIENT(5) / RECOGNIZER_BUSY(8) / SERVER_DISCONNECTED(11): mark bad and switch to another installed recognition service.
            sessionBadComponents.add(componentKey(chosen));
            if (switchCount < 3) {
                detachSession(local, call);
                deferMicStart(call, nextIndex, switchCount + 1, 850L);
                return;
            }
            completeMicSession(local, call, chosen, null, "系统语音识别未能启动（错误 " + error + "），请重试。");
            return;
        }
        if (error == 6 || error == 7) {
            completeMicSession(local, call, chosen, partial.isEmpty() ? null : partial, "没有听清，请靠近麦克风再试一次。");
            return;
        }
        if (error == 9) {
            // OS RECORD_AUDIO may already be granted while a specific recognizer service still denies the mic.
            // Do not dead-end with a misleading "go enable permission" message; try another installed component.
            if (micGranted()) {
                sessionBadComponents.add(componentKey(chosen));
                if (switchCount < 3) {
                    detachSession(local, call);
                    deferMicStart(call, nextIndex, switchCount + 1, 850L);
                    return;
                }
                completeMicSession(local, call, chosen, null, "系统识别服务拒绝访问麦克风（系统识别·错误码9，系统权限已授予）：已尝试多个识别组件仍失败，请重试、改用打字或在设置切换接口。");
                return;
            }
            completeMicSession(local, call, chosen, null, "没有麦克风权限（系统识别·错误码9），请在系统设置中允许知渡使用麦克风。");
            return;
        }
        String msg;
        if (error == 1 || error == 2) msg = "语音识别网络异常（系统识别·错误码" + error + "），请检查网络后重试。";
        else if (error == 3) msg = "麦克风音频读取失败（系统识别·错误码3），可能被其他应用占用。";
        else if (error == 12 || error == 13) msg = "系统语音服务缺少中文识别包（系统识别·错误码" + error + "），可改用打字。";
        else msg = "系统语音识别暂时不可用（系统识别·错误码" + error + "）。";
        completeMicSession(local, call, chosen, partial.isEmpty() ? null : partial, partial.isEmpty() ? msg : null);
    }

    private void detachSession(SpeechRecognizer local, PluginCall call) {
        if (listening == call) { listening = null; delayedMicCall = null; }
        if (recognizer == local) recognizer = null;
        micFinalizing = false;
        lastPartial = "";
        // Recognition callbacks already post their completion to the next main-loop turn.
        safeDestroyRecognizer(local);
    }

    private void completeMicSession(SpeechRecognizer local, PluginCall call, ComponentName chosen, String text, String errorMsg) {
        if (listening != call || recognizer != local) return;
        detachSession(local, call);
        String clean = text == null ? "" : text.trim();
        if (!clean.isEmpty() && (errorMsg == null || !errorMsg.contains("权限"))) {
            if (preferredRecognizerComponent == null || !preferredRecognizerComponent.equals(chosen)) {
                preferredRecognizerComponent = chosen;
                try {
                    getContext().getSharedPreferences("zhidu_speech", Context.MODE_PRIVATE).edit()
                        .putString("good_component", chosen == null ? "default" : chosen.flattenToString()).apply();
                } catch (Exception ignored) {}
            }
            sessionBadComponents.remove(componentKey(chosen));
            call.resolve(new JSObject().put("text", clean));
        } else {
            call.reject(errorMsg != null ? errorMsg : "没有听清，请靠近麦克风再试一次。");
        }
    }

    private void notifySpeechSignal(String id, String type, String text) {
        JSObject e = new JSObject();
        e.put("id", id); e.put("type", type); e.put("text", text == null ? "" : text);
        try { notifyListeners("speechSignal", e); } catch (Exception ignored) {}
    }

    private void closeMicInternal(String text, String error, boolean userCancel) {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            ui.post(() -> closeMicInternal(text, error, userCancel));
            return;
        }
        PluginCall target = listening;
        SpeechRecognizer live = recognizer;
        if (pendingMicStart != null) { ui.removeCallbacks(pendingMicStart); pendingMicStart = null; }
        if (delayedMicCall != null) {
            PluginCall dc = delayedMicCall;
            delayedMicCall = null;
            if (target == null || dc == target) {
                if (target == null) dc.reject(error != null ? error : "语音已停止");
            }
        }
        listening = null; recognizer = null; micFinalizing = false; lastPartial = "";
        if (live != null) {
            if (userCancel) { try { live.cancel(); } catch (Exception ignored) {} }
            safeDestroyRecognizer(live);
        }
        if (target != null) {
            if (text != null && !text.trim().isEmpty()) target.resolve(new JSObject().put("text", text.trim()));
            else target.reject(error != null ? error : "语音已停止");
        }
    }

    private void safeDestroyRecognizer(SpeechRecognizer r) {
        if (r == null) return;
        // destroy() must also run on the main thread; hop if called from a background worker.
        if (Looper.myLooper() != Looper.getMainLooper()) { ui.post(() -> safeDestroyRecognizer(r)); return; }
        try { r.destroy(); } catch (Exception ignored) {}
        lastMicDestroyAt = SystemClock.elapsedRealtime();
    }

    private void stopRecognizerBlocking(PluginCall owner, String reason) throws IOException, InterruptedException {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            closeMicInternal(null, reason, true);
            return;
        }
        final CountDownLatch latch = new CountDownLatch(1);
        ui.post(() -> {
            try { if (pendingCapture.get() == owner) closeMicInternal(null, reason, true); } finally { latch.countDown(); }
        });
        if (!latch.await(900, TimeUnit.MILLISECONDS)) throw new IOException("麦克风正在切换，请稍后重试。");
    }

    // --- Audio routing: prefer connected headsets during a call, regular media otherwise ---
    private AudioManager audioManager() {
        if (audioManager == null) audioManager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        return audioManager;
    }

    private void enterCallAudio() {
        AudioManager am=audioManager();
        if(am==null)return;
        synchronized(am){
            try{
                if(!callAudioEntered){
                    savedAudioMode=am.getMode();
                    if(Build.VERSION.SDK_INT<31)savedSpeaker=am.isSpeakerphoneOn();
                    callAudioEntered=true;
                    routeObserver=new android.media.AudioDeviceCallback(){
                        @Override public void onAudioDevicesAdded(android.media.AudioDeviceInfo[] devices){ refreshCallRoute(am,this); }
                        @Override public void onAudioDevicesRemoved(android.media.AudioDeviceInfo[] devices){ refreshCallRoute(am,this); }
                    };
                    try{am.registerAudioDeviceCallback(routeObserver,ui);}catch(Exception ignored){}
                }
                am.setMode(AudioManager.MODE_IN_COMMUNICATION);
                refreshCallRoute(am,routeObserver);
            }catch(Exception ignored){}
        }
    }

    private android.media.AudioDeviceCallback routeObserver;
    private boolean savedSpeaker,startedSco,selectedRoute;
    private volatile boolean mediaOnlyHeadset;

    private static boolean isPersonalAudio(int type){
        switch(type){
            case android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET:
            case android.media.AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
            case android.media.AudioDeviceInfo.TYPE_USB_HEADSET:
            case android.media.AudioDeviceInfo.TYPE_USB_DEVICE:
            case android.media.AudioDeviceInfo.TYPE_BLUETOOTH_SCO:
            case android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP:
            case android.media.AudioDeviceInfo.TYPE_BLE_HEADSET:
            case android.media.AudioDeviceInfo.TYPE_HEARING_AID:
                return true;
            default: return false;
        }
    }

    @SuppressWarnings("deprecation")
    private void refreshCallRoute(AudioManager am,android.media.AudioDeviceCallback owner){
        synchronized(am){
            if(!callAudioEntered||routeObserver!=owner)return;
            try{
                boolean headset=false,hasSco=false,wired=false;
                for(android.media.AudioDeviceInfo device:am.getDevices(AudioManager.GET_DEVICES_OUTPUTS)){
                    int type=device.getType();
                    if(!isPersonalAudio(type))continue;
                    headset=true;
                    if(type==android.media.AudioDeviceInfo.TYPE_BLUETOOTH_SCO)hasSco=true;
                    if(type==android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET||type==android.media.AudioDeviceInfo.TYPE_WIRED_HEADPHONES
                        ||type==android.media.AudioDeviceInfo.TYPE_USB_HEADSET||type==android.media.AudioDeviceInfo.TYPE_USB_DEVICE)wired=true;
                }
                mediaOnlyHeadset=false;
                if(Build.VERSION.SDK_INT>=31){
                    android.media.AudioDeviceInfo current=am.getCommunicationDevice(),speaker=null;
                    List<android.media.AudioDeviceInfo> available=am.getAvailableCommunicationDevices();
                    for(android.media.AudioDeviceInfo device:available){
                        if(device.getType()==android.media.AudioDeviceInfo.TYPE_BUILTIN_SPEAKER)speaker=device;
                        if(isPersonalAudio(device.getType())){
                            headset=true;
                            if(current!=null&&current.getId()==device.getId())return;
                        }
                    }
                    for(android.media.AudioDeviceInfo device:available){
                        if(isPersonalAudio(device.getType())&&am.setCommunicationDevice(device)){
                            selectedRoute=true;
                            return;
                        }
                    }
                    // Media-only A2DP or a rejected route: leave it to Android.
                    // Do not explicitly send the reply to the loudspeaker.
                    if(headset){
                        mediaOnlyHeadset=true;
                        if(selectedRoute){am.clearCommunicationDevice();selectedRoute=false;}
                    }else if(speaker!=null&&(current==null||current.getId()!=speaker.getId())){
                        selectedRoute=am.setCommunicationDevice(speaker);
                    }
                }else{
                    am.setSpeakerphoneOn(!headset);
                    if(startedSco&&(!hasSco||wired)){am.stopBluetoothSco();startedSco=false;}
                    if(hasSco&&!wired&&!am.isBluetoothScoOn()&&!startedSco){
                        am.startBluetoothSco();
                        startedSco=true;
                    }
                    mediaOnlyHeadset=headset&&!hasSco&&!wired;
                }
            }catch(Exception unavailable){
                mediaOnlyHeadset=true;
                if(Build.VERSION.SDK_INT>=31&&selectedRoute){
                    try{am.clearCommunicationDevice();}catch(Exception ignored){}
                    selectedRoute=false;
                }
            }
        }
    }

    @SuppressWarnings("deprecation")
    private void releaseCallAudio() {
        AudioManager am=audioManager();
        if(am==null)return;
        synchronized(am){
            if(!callAudioEntered)return;
            callAudioEntered=false;
            android.media.AudioDeviceCallback observer=routeObserver;
            routeObserver=null;
            if(observer!=null)try{am.unregisterAudioDeviceCallback(observer);}catch(Exception ignored){}
            if(Build.VERSION.SDK_INT>=31){
                if(selectedRoute)try{am.clearCommunicationDevice();}catch(Exception ignored){}
            }else{
                if(startedSco)try{am.stopBluetoothSco();}catch(Exception ignored){}
                try{am.setSpeakerphoneOn(savedSpeaker);}catch(Exception ignored){}
            }
            startedSco=false;selectedRoute=false;mediaOnlyHeadset=false;
            try{am.setMode(savedAudioMode);}catch(Exception ignored){}
        }
    }

    private void releaseUnneededAudioMode() {
        if (!callActive && !ttsSessionRunning) releaseCallAudio();
    }

    private boolean isTtsActive() {
        if (sessionTrack != null || !ttsTracks.isEmpty() || !httpPlayers.isEmpty()) return true;
        TextToSpeech t = voice;
        try { return voiceReady && t != null && t.isSpeaking(); } catch (Exception ignored) { return false; }
    }
    private final Set<String> ttsIds=ConcurrentHashMap.newKeySet();

    private boolean micGranted(){
        return Build.VERSION.SDK_INT<23 || getContext().checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED;
    }

    private static String humanAudioError(Exception e){
        String m=e.getMessage();
        if(m==null||m.trim().isEmpty())return "语音服务暂时不可用，请重试。";
        if(m.startsWith("语音")||m.startsWith("麦克风")||m.startsWith("没有听清")||m.startsWith("说话时间")||m.startsWith("这段语音")||m.startsWith("未找到当前接口")||m.startsWith("当前接口密钥")||m.startsWith("语音通话"))return m;
        return "语音服务暂时不可用："+m;
    }

    private static void writeAscii(OutputStream out,String value) throws IOException{
        out.write(value.getBytes(StandardCharsets.US_ASCII));
    }
    private static void writeLE16(OutputStream out,int v) throws IOException{
        out.write(v&0xff); out.write((v>>8)&0xff);
    }
    private static void writeLE32(OutputStream out,int v) throws IOException{
        out.write(v&0xff); out.write((v>>8)&0xff); out.write((v>>16)&0xff); out.write((v>>24)&0xff);
    }
    private static void shortToBytes(short[] src,int n,ByteArrayOutputStream out){
        byte[] b=new byte[n*2];
        for(int i=0;i<n;i++){
            int v=src[i];
            b[i*2]=(byte)(v&0xff);
            b[i*2+1]=(byte)((v>>8)&0xff);
        }
        out.write(b,0,b.length);
    }
    private static byte[] wavVoice(byte[] pcm,int sampleRate){
        try{
            ByteArrayOutputStream out=new ByteArrayOutputStream(pcm.length+44);
            writeAscii(out,"RIFF");writeLE32(out,36+pcm.length);writeAscii(out,"WAVE");
            writeAscii(out,"fmt ");writeLE32(out,16);writeLE16(out,1);writeLE16(out,1);
            writeLE32(out,sampleRate);writeLE32(out,sampleRate*2);writeLE16(out,2);writeLE16(out,16);
            writeAscii(out,"data");writeLE32(out,pcm.length);out.write(pcm);
            return out.toByteArray();
        }catch(IOException e){return pcm;}
    }
    private static String readBody(InputStream in,int limit) throws IOException{
        if(in==null)return "";
        try(InputStream stream=in;ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[8192];int n;
            while((n=stream.read(buf))!=-1){
                if(out.size()+n>limit)break;
                out.write(buf,0,n);
            }
            return out.toString("UTF-8");
        }
    }

    private AudioRecord createVoiceRecorder(int source) throws Exception{
        int rate=16000,mask=AudioFormat.CHANNEL_IN_MONO,enc=AudioFormat.ENCODING_PCM_16BIT;
        int min=AudioRecord.getMinBufferSize(rate,mask,enc);
        if(min<=0)throw new IOException("麦克风不支持录音，请检查系统麦克风。");
        AudioFormat format=new AudioFormat.Builder().setEncoding(enc).setSampleRate(rate).setChannelMask(mask).build();
        AudioRecord rec=new AudioRecord.Builder().setAudioSource(source).setAudioFormat(format)
            .setBufferSizeInBytes(Math.max(min,6400)).build();
        if(rec.getState()!=AudioRecord.STATE_INITIALIZED){
            try{rec.release();}catch(Exception ignored){}
            throw new IOException("麦克风不可用，请检查是否被其他应用占用。");
        }
        return rec;
    }

    private static String hostOf(String raw) {
        try { return new URL(raw).getHost().toLowerCase(Locale.ROOT); } catch (Exception e) { return ""; }
    }

    private String speechKey(String keyUrl,String slot) throws Exception{
        List<String> candidates=new ArrayList<>();
        boolean independent=slot!=null&&!slot.isEmpty();
        if(independent){
            if(!slot.matches("(?:voice|handoff)(?:@[a-zA-Z0-9_-]{1,80})?"))throw new IOException("invalid slot");
            candidates.add(slot+":"+keyUrl);
        }else if(keyUrl!=null&&!keyUrl.isEmpty())candidates.add(keyUrl);
        for(String target:candidates){
            if(target.isEmpty())continue;
            String saved=boundEndpoint(target);
            if(saved.isEmpty()){
                // Exact vault hit for slot-prefixed keys.
                if(prefs().contains(VAULT+target))saved=target;
            }
            if(!saved.isEmpty()&&prefs().contains(VAULT+saved)){
                String key=secret(saved,null);
                key=key.replaceFirst("(?i)^Bearer +","").trim();
                if(!key.isEmpty())return key;
            }
        }
        if(independent)throw new IOException("请先保存当前账号的独立语音密钥。");
        // Provider matching never borrows an independent credential.
        String wantHost=hostOf(keyUrl);
        if(!wantHost.isEmpty()){
            for(String saved:new ArrayList<>(prefs().getAll().keySet())){
                if(!saved.startsWith(VAULT)||saved.startsWith(VAULT+"account:"))continue;
                String endpoint=saved.substring(VAULT.length());
                if(externalSlot(endpoint))continue;
                if(hostOf(endpoint).equals(wantHost)){
                    String key=secret(endpoint,null);
                    key=key.replaceFirst("(?i)^Bearer +","").trim();
                    if(!key.isEmpty())return key;
                }
            }
        }
        throw new IOException("未找到当前接口密钥，请先在模型与语音中保存连接。");
    }

    @PluginMethod public void recordStart(PluginCall call){
        if ("call".equals(call.getString("mode","message")) && call.getString("id","").isEmpty()) {
            call.reject("语音通话参数不完整。");
            return;
        }
        cancelListenPermission("");
        pendingCapture.set(call);
        if(!micGranted()){
            requestPermissionForAlias("microphone",call,"voicePermission");
            return;
        }
        startVoiceRecord(call,call.getString("mode","message"));
    }
    @PermissionCallback private void voicePermission(PluginCall call){
        if(pendingCapture.get()!=call){call.reject("语音已停止");return;}
        if(!micGranted()){pendingCapture.compareAndSet(call,null);call.reject("没有麦克风权限（权限检查·系统未授予），请在系统设置中允许知渡使用麦克风。");return;}
        startVoiceRecord(call,call.getString("mode","message"));
    }
    private void cancelPendingCapture(String mode,String id){
        PluginCall target=pendingCapture.get();
        if(matchesId(target,id)&&mode.equals(target.getString("mode","message")))pendingCapture.compareAndSet(target,null);
    }

    private AudioRecord openRecorderWithRetry(PluginCall owner,int source) throws Exception{
        Exception last=null;
        for(int attempt=0;attempt<3;attempt++){
            if(pendingCapture.get()!=owner)throw new IOException("语音已停止");
            AudioRecord rec=null;
            try{
                rec=createVoiceRecorder(source);
                rec.startRecording();
                if(rec.getRecordingState()==AudioRecord.RECORDSTATE_RECORDING && pendingCapture.get()==owner)return rec;
                last=new IOException("麦克风启动失败，请检查是否被其他应用占用。");
            }catch(Exception e){last=e;}
            if(rec!=null){try{rec.release();}catch(Exception ignored){}}
            if(pendingCapture.get()!=owner)throw new IOException("语音已停止");
            if(attempt<2)Thread.sleep(220*(attempt+1));
        }
        throw last!=null?last:new IOException("麦克风不可用。");
    }

    private void startVoiceRecord(PluginCall call,String mode){
        captureQueue.execute(()->{
            if(pendingCapture.get()!=call){call.reject("语音已停止");return;}
            final String id=call.getString("id","");
            final boolean live="call".equals(mode);
            try{
                stopRecognizerBlocking(call,live?"已切换到语音通话。":"已切换到按住说话。");
                if(pendingCapture.get()!=call){call.reject("语音已停止");return;}
                stopMessageRecorder();
                synchronized(msgLock){messageId="";msgPcm.reset();}
                stopCallCapture();
                if(!live){
                    startMessageRecorder(call);
                    return;
                }
                final String asrUrl=call.getString("asrUrl","");
                final String keyUrl=call.getString("keyUrl","");
                final String slot=call.getString("slot","");
                final boolean passThrough=asrUrl.isEmpty();
                if(!Boolean.TRUE.equals(call.getBoolean("keepPlayback",false)))stopTtsSessionInternal(false);
                String auth=passThrough?"":speechKey(keyUrl,slot);
                enterCallAudio();
                AudioRecord rec=openRecorderWithRetry(call,MediaRecorder.AudioSource.VOICE_COMMUNICATION);
                callSessionId=id;callRecorder=rec;callActive=true;callPassThrough=passThrough;
                startCallEffects(rec);
                Thread t=new Thread(()->callCaptureLoop(id,rec,asrUrl,auth,passThrough),"zhidu-call");
                callThread=t;t.start();
                call.resolve(new JSObject().put("started",true));
            }catch(Exception e){
                releaseUnneededAudioMode();
                call.reject(humanAudioError(e));
            }finally{pendingCapture.compareAndSet(call,null);}
        });
    }
    private void startMessageRecorder(PluginCall call) throws Exception{
        final AudioRecord rec=openRecorderWithRetry(call,MediaRecorder.AudioSource.VOICE_RECOGNITION);
        synchronized(msgLock){
                messageId=call.getString("id","");
                msgRecorder=rec;msgRecActive=true;
                Thread t=new Thread(()->{
                    short[] buf=new short[640];
                    try{
                        while(msgRecActive&&msgRecorder==rec){
                            int n=rec.read(buf,0,buf.length,AudioRecord.READ_BLOCKING);
                            if(n<=0)break;
                            synchronized(msgLock){
                                if(!msgRecActive||msgRecorder!=rec)break;
                                shortToBytes(buf,n,msgPcm);
                                if(msgPcm.size()>=16000*2*60){msgRecActive=false;break;}
                            }
                        }
                    }catch(Exception ignored){}
                    finally{
                        synchronized(msgLock){
                            if(msgRecorder==rec){msgRecActive=false;msgRecorder=null;}
                        }
                        try{rec.stop();}catch(Exception ignored){}
                        try{rec.release();}catch(Exception ignored){}
                    }
                },"zhidu-msg");
                msgRecThread=t;t.start();
                call.resolve(new JSObject().put("started",true));
        }
    }
    private void stopMessageRecorder(){
        AudioRecord rec;Thread t;
        synchronized(msgLock){msgRecActive=false;rec=msgRecorder;msgRecorder=null;t=msgRecThread;msgRecThread=null;}
        if(rec!=null){try{rec.stop();}catch(Exception ignored){}}
        if(t!=null&&t!=Thread.currentThread()){try{t.join(800);}catch(InterruptedException ignored){}}
        if(rec!=null&&t!=null&&t.isAlive()){try{rec.release();}catch(Exception ignored){}}
    }
    @PluginMethod public void recordStop(PluginCall call){
        String id=call.getString("id","");
        cancelPendingCapture("message",id);
        captureQueue.execute(()->{
            if(!id.isEmpty()&&!id.equals(messageId)){call.reject("语音已停止");return;}
            stopMessageRecorder();
            byte[] pcm;
            synchronized(msgLock){messageId="";pcm=msgPcm.toByteArray();msgPcm.reset();}
            int ms=Math.round(pcm.length*1000f/(16000*2));
            if(pcm.length<8000||ms<300){call.reject("说话时间太短，请按住多说一会儿。");return;}
            JSObject r=new JSObject();
            r.put("wav",Base64.encodeToString(wavVoice(pcm,16000),Base64.NO_WRAP));
            r.put("ms",ms);r.put("bytes",pcm.length);
            call.resolve(r);
        });
    }
    @PluginMethod public void recordCancel(PluginCall call){
        String id=call.getString("id","");
        cancelPendingCapture("message",id);
        captureQueue.execute(()->{
            if(!id.isEmpty()&&!id.equals(messageId)){call.resolve();return;}
            stopMessageRecorder();
            synchronized(msgLock){messageId="";msgPcm.reset();}
            call.resolve();
        });
    }

    private void startCallEffects(AudioRecord rec){
        callAecActive=false;
        try{
            if(AcousticEchoCanceler.isAvailable()){
                AcousticEchoCanceler aec=AcousticEchoCanceler.create(rec.getAudioSessionId());
                if(aec!=null){
                    int r=aec.setEnabled(true);
                    callAec=aec;
                    callAecActive=(r==AudioEffect.SUCCESS && aec.getEnabled());
                }
            }
        }catch(Exception ignored){}
        try{
            if(NoiseSuppressor.isAvailable()){
                NoiseSuppressor ns=NoiseSuppressor.create(rec.getAudioSessionId());
                if(ns!=null){ns.setEnabled(true);callNs=ns;}
            }
        }catch(Exception ignored){}
    }
    private void releaseCallEffects(){
        AcousticEchoCanceler aec=callAec;callAec=null;callAecActive=false;
        if(aec!=null){try{aec.setEnabled(false);}catch(Exception ignored){}try{aec.release();}catch(Exception ignored){}}
        NoiseSuppressor ns=callNs;callNs=null;
        if(ns!=null){try{ns.setEnabled(false);}catch(Exception ignored){}try{ns.release();}catch(Exception ignored){}}
    }
    private void stopCallCapture(){
        callActive=false;callSessionId="";
        AudioRecord rec=callRecorder;callRecorder=null;
        Thread t=callThread;callThread=null;
        if(rec!=null){try{rec.stop();}catch(Exception ignored){}}
        if(t!=null&&t!=Thread.currentThread()){try{t.join(900);}catch(InterruptedException ignored){}}
        if(rec!=null){try{rec.release();}catch(Exception ignored){}}
        releaseCallEffects();
        releaseUnneededAudioMode();
    }
    private void emitCallSignal(String id,String type){
        JSObject e=new JSObject();e.put("id",id);e.put("type",type);
        try{notifyListeners("voiceSignal",e);}catch(Exception ignored){}
    }
    private void emitHeard(String id,String text){
        JSObject e=new JSObject();e.put("id",id);e.put("text",text);
        try{notifyListeners("voiceHeard",e);}catch(Exception ignored){}
    }
    private void emitHeardError(String id,String message){
        JSObject e=new JSObject();e.put("id",id);e.put("message",message);
        try{notifyListeners("voiceHeardError",e);}catch(Exception ignored){}
    }
    private void callCaptureLoop(String id,AudioRecord rec,String asrUrl,String auth,boolean passThrough){
        final int frameSamples=320; // 20 ms at 16 kHz
        short[] pcm=new short[frameSamples];
        ByteArrayOutputStream utterance=new ByteArrayOutputStream();
        ArrayDeque<byte[]> preRoll=new ArrayDeque<>();
        double noise=260;
        final int minVoicedSamples=16000*280/1000;
        int speechRun=0,silenceFrames=0,speechFrames=0,cooldown=0,voicedSamples=0;
        boolean speaking=false,wasPlaying=false;
        long playbackBeganAt=0;
        try{
            while(callActive&&callRecorder==rec&&id.equals(callSessionId)){
                int n=rec.read(pcm,0,frameSamples,AudioRecord.READ_BLOCKING);
                if(n<=0||!callActive||callRecorder!=rec)break;
                double sum=0;
                for(int i=0;i<n;i++){double v=pcm[i];sum+=v*v;}
                double rms=Math.sqrt(sum/Math.max(1,n));
                byte[] frame=new byte[n*2];
                for(int i=0;i<n;i++){int v=pcm[i];frame[i*2]=(byte)(v&0xff);frame[i*2+1]=(byte)((v>>8)&0xff);}
                if(cooldown>0){cooldown--;continue;}
                long now=SystemClock.elapsedRealtime();
                boolean playing=isTtsActive();
                if(playing&&!wasPlaying){playbackBeganAt=now;wasPlaying=true;}
                else if(!playing)wasPlaying=false;
                // SpeechGate-inspired hysteresis (DSHGO): protect the first 450ms after playback onset,
                // require longer/louder speech while the teacher is speaking, freeze noise floor during playback.
                double threshold=playing
                    ?(callAecActive?Math.max(2300,noise*5.0):Math.max(4600,noise*10.0))
                    :Math.max(720,noise*2.8);
                int needFrames=playing?10:6; // 200 ms vs 120 ms
                if(!speaking){
                    preRoll.addLast(frame);
                    if(preRoll.size()>18)preRoll.removeFirst();
                    boolean settled=!playing||(now-playbackBeganAt>=450);
                    if(settled&&rms>threshold){
                        speechRun++;
                        voicedSamples+=n; // include only voiced onset samples, not the entire pre-roll
                        if(speechRun>=needFrames){
                            speaking=true;speechFrames=0;silenceFrames=0;
                            utterance.reset();
                            for(byte[] f:preRoll)utterance.write(f);
                            preRoll.clear();
                            emitCallSignal(id,"speech-start");
                        }
                    }else if(!settled||rms<=threshold*0.85){
                        speechRun=0;voicedSamples=0;
                    }
                    if(!playing&&!speaking){
                        noise=noise*0.985+rms*0.015;
                        if(noise<110)noise=110;
                        if(noise>950)noise=950;
                    }
                }else{
                    utterance.write(frame,0,frame.length);
                    speechFrames++;
                    if(rms>threshold*0.5){silenceFrames=0;voicedSamples+=n;}else silenceFrames++;
                    int silenceNeeded=playing?42:30; // ~840 ms vs ~600 ms trailing silence
                    if(speechFrames>=1400||silenceFrames>=silenceNeeded){
                        boolean enoughVoice=voicedSamples>=minVoicedSamples;
                        speaking=false;speechRun=0;voicedSamples=0;silenceFrames=0;cooldown=enoughVoice?18:10;
                        byte[] raw=enoughVoice?utterance.toByteArray():null;
                        utterance.reset();preRoll.clear();
                        emitCallSignal(id,"speech-end");
                        if(enoughVoice){
                            final byte[] wav=wavVoice(raw,16000);
                            if(passThrough){
                                emitCallSignal(id,"transcribing");
                                JSObject ev=new JSObject();ev.put("id",id);ev.put("text","");ev.put("wav",Base64.encodeToString(wav,Base64.NO_WRAP));
                                try{notifyListeners("voiceHeard",ev);}catch(Exception ignored){}
                            }else{
                                asrQueue.execute(()->{
                                    if(!callActive||!id.equals(callSessionId))return;
                                    emitCallSignal(id,"transcribing");
                                    try{
                                        String text=asrRequest(asrUrl,auth,"",wav);
                                        if(!callActive||!id.equals(callSessionId))return;
                                        if(text.trim().isEmpty())emitHeardError(id,"没有听清，请再说一次。");
                                        else emitHeard(id,text.trim());
                                    }catch(Exception e){
                                        if(callActive&&id.equals(callSessionId))emitHeardError(id,humanAudioError(e));
                                    }
                                });
                            }
                        }
                    }
                }
            }
        }catch(Exception ignored){}
        finally{
            // Only the capture queue releases shared resources. Obsolete threads cannot reset another call.
            if(callRecorder==rec && !captureQueue.isShutdown()){
                captureQueue.execute(()->{
                    if(callRecorder!=rec)return;
                    stopCallCapture();
                    emitHeardError(id,"麦克风录音中断，请重新连接。");
                });
            }
        }
    }
    @PluginMethod public void callStop(PluginCall call){
        String id=call.getString("id","");
        final boolean keepPlayback=Boolean.TRUE.equals(call.getBoolean("keepPlayback",false));
        cancelPendingCapture("call",id);
        captureQueue.execute(()->{
            if(!id.isEmpty()&&!id.equals(callSessionId)){call.resolve();return;}
            stopCallCapture();
            if(!keepPlayback)stopTtsSessionInternal(false);
            call.resolve();
        });
    }

    /** Validates tool URL and forbids sending the chat key to a different host. Never blanks out a valid URL. */
    private String speechToolUrl(String target,String keyUrl) throws IOException {
        if(target==null||target.trim().isEmpty())throw new IOException("语音接口地址为空。");
        URL u;
        try{u=new URL(target);}catch(Exception e){throw new IOException("语音接口地址无效。");}
        if(!"https".equalsIgnoreCase(u.getProtocol()))throw new IOException("语音接口地址必须使用 HTTPS。");
        String toolHost=u.getHost().toLowerCase(Locale.ROOT);
        String chatHost=hostOf(keyUrl);
        if(!chatHost.isEmpty()&&!toolHost.equals(chatHost)){
            throw new IOException("为保护密钥，语音接口需与当前对话接口同域名（当前为 "+chatHost+"）。");
        }
        return u.toString();
    }

    private static String extractApiMessage(String body) {
        if(body==null||body.trim().isEmpty())return "";
        try{
            org.json.JSONObject obj=new org.json.JSONObject(body);
            org.json.JSONObject err=obj.optJSONObject("error");
            if(err!=null){String m=err.optString("message","");if(!m.isEmpty())return m;}
            return obj.optString("message","");
        }catch(Exception e){return "";}
    }

    private void writeMultipartField(OutputStream out,String boundary,String name,String value) throws IOException {
        writeAscii(out,"--"+boundary+"\r\nContent-Disposition: form-data; name=\""+name+"\"\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n");
        out.write(value.getBytes(StandardCharsets.UTF_8));
        writeAscii(out,"\r\n");
    }

    // Raw multipart transcription request: returns {httpCode, body, contentType} verbatim, no translation.
    // Shared by the production path (asrRequest) and the self-diagnostic, which must show the original报文.
    private String[] asrHttp(String url,String auth,String model,byte[] wav) throws Exception{
        String boundary="----zhidu"+System.currentTimeMillis();
        HttpsURLConnection conn=null;
        try{
            URL u=new URL(url);
            if(!"https".equalsIgnoreCase(u.getProtocol()))throw new IOException("语音地址必须使用 HTTPS。");
            conn=(HttpsURLConnection)u.openConnection();
            conn.setRequestMethod("POST");conn.setDoOutput(true);
            conn.setConnectTimeout(12000);conn.setReadTimeout(45000);
            if(auth!=null&&!auth.isEmpty())conn.setRequestProperty("Authorization","Bearer "+auth);
            conn.setRequestProperty("Accept","application/json");
            conn.setRequestProperty("Content-Type","multipart/form-data; boundary="+boundary);
            try(OutputStream out=conn.getOutputStream()){
                if(model!=null&&!model.trim().isEmpty()){
                    writeMultipartField(out,boundary,"model",model.trim());
                    if("glm-asr-2512".equals(model.trim()))writeMultipartField(out,boundary,"stream","false");
                    else writeMultipartField(out,boundary,"response_format","json");
                }
                writeAscii(out,"--"+boundary+"\r\nContent-Disposition: form-data; name=\"file\"; filename=\"speech.wav\"\r\nContent-Type: audio/wav\r\n\r\n");
                out.write(wav);
                writeAscii(out,"\r\n--"+boundary+"--\r\n");
            }
            int code=conn.getResponseCode();
            String body=readBody(code>=400?conn.getErrorStream():conn.getInputStream(),2_000_000);
            String ct=conn.getContentType();
            return new String[]{String.valueOf(code),body==null?"":body,ct==null?"":ct};
        }finally{
            if(conn!=null)conn.disconnect();
        }
    }

    private String asrRequest(String url,String auth,String model,byte[] wav) throws Exception{
        String[] r=asrHttp(url,auth,model,wav);
        int code=Integer.parseInt(r[0]);String body=r[1];
        if(code<200||code>=300){
            String detail=extractApiMessage(body);
            if(detail.isEmpty()&&body!=null&&!body.trim().startsWith("<")&&body.length()<300)detail=body.trim();
            if(code==403 && (body.contains("model_not_allowed") || detail.equalsIgnoreCase("Model not allowed")))
                throw new IOException("语音转写模型未获授权（HTTP 403，model_not_allowed）");
            if(code==401||code==403)throw new IOException("语音识别鉴权失败（HTTP "+code+"），当前密钥未开放该语音服务。");
            if(code==402)throw new IOException("语音识别额度不足（HTTP 402），请在当前接口平台检查余额。");
            if(code==404||code==405)throw new IOException("语音识别端点不存在（HTTP "+code+"）"+(detail.isEmpty()?"":"："+detail));
            if(code==429)throw new IOException("语音识别请求太频繁（HTTP 429），请稍后再试。");
            if(code==503||code==504)throw new IOException("语音识别服务繁忙或超时（HTTP "+code+"），请再试一次。");
            throw new IOException("语音识别失败（HTTP "+code+(detail.isEmpty()?"":"，"+detail)+"）");
        }
        return parseAsrResponse(body,r[2]);
    }

    private static String parseAsrResponse(String body,String contentType) throws IOException{
        String raw=body.trim();
        if(raw.startsWith("\uFEFF"))raw=raw.substring(1).trim();
        if(raw.isEmpty())return "";
        // Some proxies return a 200 website or an error envelope for unsupported routes.
        // Never forward those pages to the teacher as the student's words.
        if(raw.startsWith("{")){
            try{
                org.json.JSONObject obj=new org.json.JSONObject(raw);
                if(obj.has("error")&&!obj.isNull("error")){
                    String detail=extractApiMessage(raw);
                    throw new IOException("语音识别失败"+(detail.isEmpty()?"":"："+detail));
                }
                if(obj.opt("text") instanceof String)return obj.optString("text","");
            }catch(org.json.JSONException invalid){throw new IOException("语音识别返回格式不完整，请重试。");}
        }else if(contentType!=null&&contentType.toLowerCase(Locale.ROOT).startsWith("text/plain")
            &&!raw.startsWith("<")&&!raw.startsWith("[")){
            return raw;
        }
        throw new IOException("语音识别端点不存在或未返回转写结果，请改用系统识别。");
    }

    // The recognizer uses only verified files in private storage. No model, key,
    // account or microphone data is sent to the release server.
    private MandarinPack voicePack;
    private synchronized MandarinPack modelPack(){
        if(voicePack==null)voicePack=new MandarinPack(new File(getContext().getNoBackupFilesDir(),"voice-model"));
        return voicePack;
    }
    private static final class VoiceModelJob {
        final PluginCall call;
        final CancellationSignal signal=new CancellationSignal();
        volatile Thread worker;
        volatile HttpsURLConnection connection;
        volatile InputStream input;
        volatile boolean cancelled;
        long received,total;
        int percent=-1;
        VoiceModelJob(PluginCall call){this.call=call;}
        void check() throws InterruptedIOException {
            if(cancelled||Thread.currentThread().isInterrupted())throw new InterruptedIOException();
        }
    }
    private final AtomicReference<VoiceModelJob> activeVoiceModel=new AtomicReference<>();
    private VoiceModelJob beginVoiceModel(PluginCall call){
        VoiceModelJob job=new VoiceModelJob(call);
        if(activeVoiceModel.compareAndSet(null,job))return job;
        call.reject("语音包正在准备中，请稍候。");
        return null;
    }
    private void finishVoiceModel(VoiceModelJob job,boolean ready,String error){
        if(!activeVoiceModel.compareAndSet(job,null))return;
        if(ready)job.call.resolve(new JSObject().put("ready",true));
        else if(job.cancelled||error==null)job.call.resolve(new JSObject().put("ready",false).put("cancelled",true));
        else job.call.reject(error);
    }
    @PluginMethod public void voiceModelStatus(PluginCall call){
        voicePool.execute(()->{
            try{call.resolve(new JSObject().put("ready",modelPack().ready()!=null));}
            catch(Exception e){call.reject("无法检查本机语音包，请重试。");}
        });
    }
    private void reportVoiceModel(VoiceModelJob job,long received,long total,boolean installed){
        job.received=received;
        job.total=total;
        int percent=installed?100:total<=0?0:(int)Math.min(99,received*100/total);
        if(job.percent==percent)return;
        job.percent=percent;
        try{notifyListeners("voiceModelProgress",new JSObject().put("received",received)
                .put("total",total).put("percent",percent));}catch(Exception ignored){}
    }
    private static boolean trustedVoiceModelUrl(URL url){
        if(!"https".equalsIgnoreCase(url.getProtocol())||url.getUserInfo()!=null
            ||(url.getPort()!=-1&&url.getPort()!=443))return false;
        String host=url.getHost();
        return "github.com".equalsIgnoreCase(host)
            ||"release-assets.githubusercontent.com".equalsIgnoreCase(host)
            ||"objects.githubusercontent.com".equalsIgnoreCase(host)
            ||"github-releases.githubusercontent.com".equalsIgnoreCase(host);
    }
    private void receiveVoiceModel(VoiceModelJob job,InputStream input,boolean imported,long total)throws IOException{
        job.input=input;
        try(InputStream in=input){
            job.check();
            reportVoiceModel(job,0,total,false);
            modelPack().install(in,imported,(received,limit)->{
                job.check();
                reportVoiceModel(job,received,total,false);
            });
        }finally{job.input=null;}
    }
    private void fetchVoiceModel(VoiceModelJob job)throws IOException{
        URL url=new URL(MandarinPack.URL);
        for(int redirects=0;redirects<=5;redirects++){
            job.check();
            if(!trustedVoiceModelUrl(url))throw new IOException("untrusted voice model location");
            HttpsURLConnection conn=(HttpsURLConnection)url.openConnection();
            job.connection=conn;
            try{
                job.check();
                conn.setInstanceFollowRedirects(false);
                conn.setUseCaches(false);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setRequestProperty("Accept-Encoding","identity");
                int status=conn.getResponseCode();
                if(status==301||status==302||status==303||status==307||status==308){
                    String next=conn.getHeaderField("Location");
                    if(next==null||next.isEmpty())throw new IOException("missing redirect");
                    url=new URL(url,next);
                    continue;
                }
                if(status!=200)throw new IOException("HTTP "+status);
                int length=conn.getContentLength();
                if(length>=0&&length!=MandarinPack.LENGTH)throw new IOException("unexpected size");
                receiveVoiceModel(job,conn.getInputStream(),false,MandarinPack.LENGTH);
                return;
            }finally{
                job.connection=null;
                conn.disconnect();
            }
        }
        throw new IOException("too many redirects");
    }
    private void prepareVoiceModel(VoiceModelJob job,Uri selected){
        job.worker=new Thread(()->{
            String error=null;
            try{
                job.check();
                if(modelPack().ready()==null){
                    job.check();
                    if(selected==null)fetchVoiceModel(job);
                    else try(AssetFileDescriptor file=getContext().getContentResolver()
                            .openAssetFileDescriptor(selected,"r",job.signal)){
                        if(file==null)throw new IOException("missing document");
                        receiveVoiceModel(job,file.createInputStream(),true,Math.max(0,file.getLength()));
                    }
                }
                reportVoiceModel(job,job.received,job.total,true);
            }catch(java.net.SocketTimeoutException timeout){
                error="语音包下载超时，请检查网络，或导入本机 ZIP 或旧版安装包。";
            }catch(Exception ex){
                error=selected==null?"语音包下载或校验失败。请检查网络、存储空间，或改用本机导入。"
                    :"导入失败。请选择完整的知渡中文语音包 ZIP 或含语音模型的旧版 APK，并检查可用空间。";
            }finally{finishVoiceModel(job,error==null,error);}
        },"zhidu-voice-model");
        job.worker.start();
    }
    @PluginMethod public void downloadVoiceModel(PluginCall call){
        VoiceModelJob job=beginVoiceModel(call);
        if(job!=null)prepareVoiceModel(job,null);
    }
    @PluginMethod public void importVoiceModel(PluginCall call){
        VoiceModelJob job=beginVoiceModel(call);
        if(job==null)return;
        Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*").putExtra(Intent.EXTRA_LOCAL_ONLY,true)
            .putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/zip","application/x-zip-compressed",
                "application/vnd.android.package-archive","application/octet-stream"})
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getActivity().runOnUiThread(()->{
            if(job.cancelled){finishVoiceModel(job,false,null);return;}
            try{startActivityForResult(call,intent,"finishVoiceModelImport");}
            catch(Exception ex){finishVoiceModel(job,false,"无法打开系统文件选择器，请改用下载。");}
        });
    }
    @ActivityCallback private void finishVoiceModelImport(PluginCall call,ActivityResult result){
        VoiceModelJob job=activeVoiceModel.get();
        if(job==null||job.call!=call||job.worker!=null)return;
        Intent doc=result.getData();
        Uri uri=doc==null?null:doc.getData();
        if(job.cancelled||result.getResultCode()!=Activity.RESULT_OK||uri==null){
            finishVoiceModel(job,false,null);
        }else if(!"content".equals(uri.getScheme())){
            finishVoiceModel(job,false,"请从系统文件选择器中选取本机语音包。");
        }else prepareVoiceModel(job,uri);
    }
    private boolean stopVoiceModel(){
        VoiceModelJob job=activeVoiceModel.get();
        if(job==null)return false;
        job.cancelled=true;
        Thread worker=job.worker;
        if(worker==null){
            // No stream exists while the document picker is pending. Its late
            // result cannot start an installation after this request resolves.
            finishVoiceModel(job,false,null);
            return true;
        }
        worker.interrupt();
        disconnectSpeech(job.connection);
        // Provider cancellation and stream close can block. Never wait on the bridge thread.
        try{disconnectPool.execute(()->{
            job.signal.cancel();
            InputStream input=job.input;
            if(input!=null)try{input.close();}catch(IOException ignored){}
        });}catch(RejectedExecutionException ignored){}
        return true;
    }
    @PluginMethod public void cancelVoiceModel(PluginCall call){
        call.resolve(new JSObject().put("cancelled",stopVoiceModel()));
    }

    @PluginMethod public void transcribeLocal(PluginCall call){
        final String wav64=call.getString("wav","");
        asrQueue.execute(()->{
            try {
                if(wav64.isEmpty()||wav64.length()>2800000)throw new IOException("录音长度无效。");
                byte[] wav=Base64.decode(wav64,Base64.DEFAULT);
                String text=mandarin.transcribe(modelPack().require(),wav);
                call.resolve(new JSObject().put("text",text));
            } catch (Exception|LinkageError ex) {
                call.reject(ex.getClass().getSimpleName()+" "+ex.getMessage());
            }
        });
    }

    @PluginMethod public void transcribe(PluginCall call){
        final String url=call.getString("url","");
        final String keyUrl=call.getString("keyUrl","");
        final String slot=call.getString("slot","");
        final String wav64=call.getString("wav","");
        final String asrModel=call.getString("asrModel","");
        voicePool.execute(()->{
            try{
                if(url.isEmpty()||keyUrl.isEmpty()||wav64.isEmpty())throw new IOException("语音参数不完整。");
                byte[] wav=Base64.decode(wav64,Base64.DEFAULT);
                if(wav.length>8*1024*1024)throw new IOException("这段语音太长了，请控制在 1 分钟以内。");
                String safeUrl=speechToolUrl(url,keyUrl);
                String auth=speechKey(keyUrl,slot);
                String text=asrRequest(safeUrl,auth,asrModel,wav);
                if(text.trim().isEmpty())throw new IOException("没听清，请再说一次。");
                JSObject r=new JSObject();r.put("text",text.trim());
                call.resolve(r);
            }catch(Exception e){call.reject(humanAudioError(e));}
        });
    }

    private final Map<String,MediaPlayer> httpPlayers=new ConcurrentHashMap<>();
    private final Map<String,File> httpTtsFiles=new ConcurrentHashMap<>();
    // Registered before the download starts so "stop all" also covers requests being prepared.
    private final Set<String> httpRequests=ConcurrentHashMap.newKeySet();

    private void finishHttpPlayer(String id,MediaPlayer mp,File f,String err){
        ui.post(()->{
            if(mp==null || !httpPlayers.remove(id,mp))return;
            httpRequests.remove(id);
            if(httpTtsFiles.get(id)==f)httpTtsFiles.remove(id);
            try{mp.stop();}catch(Exception ignored){}
            try{mp.release();}catch(Exception ignored){}
            try{if(f!=null)f.delete();}catch(Exception ignored){}
            if(err!=null){JSObject e=new JSObject().put("id",id).put("message",err);notifyListeners("httpTtsError",e);}
            else{notifyListeners("httpTtsDone",new JSObject().put("id",id));}
        });
    }

    @PluginMethod public void speakHttp(PluginCall call){
        final String id=call.getString("id","");
        final String url=call.getString("url","");
        final String keyUrl=call.getString("keyUrl","");
        final String slot=call.getString("slot","");
        final String text=call.getString("text","");
        final String model=call.getString("model","tts-1");
        final String voiceName=call.getString("voice","alloy");
        if(id.isEmpty()||text.trim().isEmpty()){call.reject("朗读参数不完整。");return;}
        if(!httpRequests.add(id)){call.reject("语音请求重复");return;}
        voicePool.execute(()->{
            MediaPlayer mp=null;File f=null;
            try{
                String safeUrl=speechToolUrl(url,keyUrl);
                String auth=speechKey(keyUrl,slot);
                if(auth.isEmpty())throw new IOException("未找到当前对话接口的密钥。");
                URL u=new URL(safeUrl);
                HttpsURLConnection conn=(HttpsURLConnection)u.openConnection();
                try{
                    conn.setRequestMethod("POST");conn.setDoOutput(true);
                    conn.setConnectTimeout(10000);conn.setReadTimeout(45000);
                    conn.setRequestProperty("Authorization","Bearer "+auth);
                    conn.setRequestProperty("Content-Type","application/json");
                    conn.setRequestProperty("Accept","audio/*,*/*");
                    String m=model==null||model.trim().isEmpty()?"tts-1":model.trim();
                    String v=voiceName==null||voiceName.trim().isEmpty()?"alloy":voiceName.trim();
                    byte[] payload=new org.json.JSONObject().put("model",m).put("input",text.trim()).put("voice",v).put("response_format","mp3").toString().getBytes(StandardCharsets.UTF_8);
                    conn.setFixedLengthStreamingMode(payload.length);
                    try(OutputStream out=conn.getOutputStream()){out.write(payload);}
                    int code=conn.getResponseCode();
                    if(code<200||code>=300){
                        String body=readBody(conn.getErrorStream(),16384);
                        String detail=extractApiMessage(body);
                        throw new TtsHttpException(code,"HTTP "+code+(detail.isEmpty()?"":"："+detail));
                    }
                    java.io.ByteArrayOutputStream bos=new java.io.ByteArrayOutputStream();
                    try(InputStream in=conn.getInputStream()){
                        byte[] buf=new byte[8192];int n;
                        while((n=in.read(buf))!=-1){bos.write(buf,0,n);if(bos.size()>16*1024*1024)throw new IOException("语音文件过大。");}
                    }
                    byte[] bytes=bos.toByteArray();
                    if(bytes.length<64)throw new IOException("语音合成返回内容为空。");
                    f=new File(getContext().getCacheDir(),"zhidu_http_tts_"+System.nanoTime()+".mp3");
                    try(java.io.FileOutputStream fos=new java.io.FileOutputStream(f)){fos.write(bytes);}
                }finally{conn.disconnect();}
                if(!httpRequests.contains(id)){f.delete();call.reject("已暂停");return;}
                mp=new MediaPlayer();
                mp.setAudioAttributes(new AudioAttributes.Builder().setUsage(callAudioEntered&&!mediaOnlyHeadset?AudioAttributes.USAGE_VOICE_COMMUNICATION:AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
                mp.setDataSource(f.getAbsolutePath());
                final MediaPlayer player=mp;final File audioFile=f;
                mp.setOnCompletionListener(p->finishHttpPlayer(id,player,audioFile,null));
                mp.setOnErrorListener((p,what,extra)->{finishHttpPlayer(id,player,audioFile,"语音播放中断");return true;});
                mp.prepare();
                ui.post(()->{
                    try{
                        if(!httpRequests.contains(id)){
                            try{player.release();}catch(Exception ignored){}
                            audioFile.delete();call.reject("已暂停");return;
                        }
                        httpPlayers.put(id,player);httpTtsFiles.put(id,audioFile);
                        player.start();
                        call.resolve(new JSObject().put("started",true));
                    }catch(Exception e){finishHttpPlayer(id,player,audioFile,"语音启动失败");call.reject("语音启动失败");}
                });
            }catch(Exception e){
                if(mp!=null){try{mp.release();}catch(Exception ignored){}}
                if(f!=null){try{f.delete();}catch(Exception ignored){}}
                if(!httpRequests.remove(id)){call.reject("已暂停");return;}
                String msg=e.getMessage()==null?"语音合成失败":e.getMessage();
                notifyListeners("httpTtsError",new JSObject().put("id",id).put("message",msg));
                call.reject(msg);
            }
        });
    }

    @PluginMethod public void speakEdgeMp3(PluginCall call){
        final String id=call.getString("id","");
        final String b64=call.getString("base64","");
        if(id.isEmpty()||b64.isEmpty()){call.reject("Edge 朗读参数不完整。");return;}
        if(!httpRequests.add(id)){call.reject("语音请求重复");return;}
        voicePool.execute(()->{
            MediaPlayer mp=null;File f=null;
            try{
                byte[] bytes=Base64.decode(b64,Base64.DEFAULT);
                if(bytes.length<64)throw new IOException("Edge 语音内容为空。");
                f=new File(getContext().getCacheDir(),"zhidu_edge_tts_"+System.nanoTime()+".mp3");
                try(java.io.FileOutputStream fos=new java.io.FileOutputStream(f)){fos.write(bytes);}
                if(!httpRequests.contains(id)){f.delete();call.reject("已暂停");return;}
                mp=new MediaPlayer();
                mp.setAudioAttributes(new AudioAttributes.Builder().setUsage(callAudioEntered&&!mediaOnlyHeadset?AudioAttributes.USAGE_VOICE_COMMUNICATION:AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
                mp.setDataSource(f.getAbsolutePath());
                final MediaPlayer player=mp;final File audioFile=f;
                mp.setOnCompletionListener(p->finishHttpPlayer(id,player,audioFile,null));
                mp.setOnErrorListener((p,what,extra)->{finishHttpPlayer(id,player,audioFile,"语音播放中断");return true;});
                mp.prepare();
                ui.post(()->{
                    try{
                        if(!httpRequests.contains(id)){
                            try{player.release();}catch(Exception ignored){}
                            audioFile.delete();call.reject("已暂停");return;
                        }
                        httpPlayers.put(id,player);httpTtsFiles.put(id,audioFile);
                        player.start();
                        call.resolve(new JSObject().put("started",true));
                    }catch(Exception e){finishHttpPlayer(id,player,audioFile,"语音启动失败");call.reject("语音启动失败");}
                });
            }catch(Exception e){
                if(mp!=null){try{mp.release();}catch(Exception ignored){}}
                if(f!=null){try{f.delete();}catch(Exception ignored){}}
                if(!httpRequests.remove(id)){call.reject("已暂停");return;}
                String msg=e.getMessage()==null?"Edge 朗读失败":e.getMessage();
                notifyListeners("httpTtsError",new JSObject().put("id",id).put("message",msg));
                call.reject(msg);
            }
        });
    }

    @PluginMethod public void stopHttp(PluginCall call){
        stopHttpPlayers(call.getString("id",""));
        call.resolve();
    }

    private void stopHttpPlayers(String targetId){
        for(String id:new ArrayList<>(httpRequests)){
            if(!targetId.isEmpty()&&!targetId.equals(id))continue;
            if(!httpRequests.remove(id))continue;
            ui.post(()->finishHttpPlayer(id,httpPlayers.get(id),httpTtsFiles.get(id),null));
        }
    }

    private HttpsURLConnection openTtsConnection(String url,String auth,String text,String voice) throws Exception{
        HttpsURLConnection conn=(HttpsURLConnection)new URL(url).openConnection();
        try{
            conn.setRequestMethod("POST");conn.setDoOutput(true);
            conn.setConnectTimeout(10000);conn.setReadTimeout(45000);
            conn.setRequestProperty("Authorization","Bearer "+auth);
            conn.setRequestProperty("Content-Type","application/json");
            conn.setRequestProperty("Accept","*/*");
            byte[] payload=new org.json.JSONObject().put("text",text).put("voice_id",voice==null||voice.isEmpty()?"stella":voice)
                .put("format","pcm").put("filter_markdown",true).toString().getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(payload.length);
            try(OutputStream out=conn.getOutputStream()){out.write(payload);}
            int code=conn.getResponseCode();
            if(code<200||code>=300){
                String body=readBody(conn.getErrorStream(),16384);
                String detail=extractApiMessage(body);
                if(code==400)throw new TtsHttpException(code,"该句没有可朗读文本或未通过语音审核");
                if(code==401||code==403)throw new TtsHttpException(code,"语音朗读密钥无效，请核对当前接口密钥");
                if(code==402)throw new TtsHttpException(code,"语音合成额度不足或未开通计费，请在 DeepSeek 开放平台检查余额");
                if(code==429)throw new TtsHttpException(code,"语音朗读请求太频繁，请稍后再试");
                throw new TtsHttpException(code,"语音朗读服务异常（HTTP "+code+(detail.isEmpty()?"":"："+detail)+"）");
            }
            return conn;
        }catch(Exception e){
            conn.disconnect();
            throw e;
        }
    }

    private static final class TtsHttpException extends IOException{
        final int code;
        TtsHttpException(int code,String msg){super(msg);this.code=code;}
    }

    private AudioTrack createPcmTrack() throws IOException{
        int sampleRate=24000;
        int min=AudioTrack.getMinBufferSize(sampleRate,AudioFormat.CHANNEL_OUT_MONO,AudioFormat.ENCODING_PCM_16BIT);
        boolean callMode=callAudioEntered&&!mediaOnlyHeadset;
        AudioAttributes attr=new AudioAttributes.Builder()
            .setUsage(callMode?AudioAttributes.USAGE_VOICE_COMMUNICATION:AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
        AudioTrack track=new AudioTrack.Builder()
            .setAudioAttributes(attr)
            .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setSampleRate(sampleRate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(Math.max(min>0?min:4096,19200)).setTransferMode(AudioTrack.MODE_STREAM).build();
        if(track.getState()!=AudioTrack.STATE_INITIALIZED){
            try{track.release();}catch(Exception ignored){}
            throw new IOException("手机音频播放器初始化失败。");
        }
        track.play();
        return track;
    }

    private static void writePcmFully(AudioTrack track,byte[] buf,int n) throws IOException{
        int off=0;
        while(off<n){
            int w=track.write(buf,off,n-off,AudioTrack.WRITE_BLOCKING);
            if(w<=0)throw new IOException("音频播放写入中断。");
            off+=w;
        }
    }

    private static void drainTrack(AudioTrack track,long totalFrames) {
        if(track==null||totalFrames<=0)return;
        long expectedMs=totalFrames*1000L/24000L;
        long deadline=SystemClock.elapsedRealtime()+expectedMs+1500;
        while(SystemClock.elapsedRealtime()<deadline){
            try{
                long head=Integer.toUnsignedLong(track.getPlaybackHeadPosition());
                if(head+24>=totalFrames)return;
            }catch(Exception e){return;}
            try{Thread.sleep(35);}catch(InterruptedException ignored){return;}
        }
    }

    // ---------------- Continuous TTS session (one AudioTrack per reply) ----------------
    private static final class TtsJob{
        final String text,voice;
        TtsJob(String t,String v){text=t;voice=v;}
    }

    private void emitSessionDone(String id,boolean aborted,long frames,int skipped,String error,int playedLines){
        JSObject e=new JSObject();
        e.put("playedLines",playedLines);
        e.put("id",id);e.put("aborted",aborted);e.put("playedFrames",frames);e.put("skipped",skipped);
        if(error!=null)e.put("error",error);
        try{notifyListeners("ttsSessionDone",e);}catch(Exception ignored){}
    }

    @PluginMethod public void ttsBegin(PluginCall call){
        final String id=call.getString("id","");
        final String url=call.getString("url","");
        final String keyUrl=call.getString("keyUrl","");
        final String slot=call.getString("slot","");
        if(id.isEmpty()||url.isEmpty()||keyUrl.isEmpty()){call.reject("语音会话参数不完整。");return;}
        final long gen;
        synchronized(sessionLock){
            stopTtsSessionInternal(false);
            ttsSessionId=id;
            gen=++ttsSessionGen;
        }
        voicePool.execute(()->{
            try{
                final String safeUrl=speechToolUrl(url,keyUrl);
                final String auth=speechKey(keyUrl,slot);
                synchronized(sessionLock){
                    if(gen!=ttsSessionGen){call.reject("已暂停");return;}
                    final BlockingQueue<Object> queue=new LinkedBlockingQueue<>();
                    ttsQueue=queue;
                    ttsSessionRunning=true;
                    Thread t=new Thread(()->runTtsSession(id,gen,safeUrl,auth,queue),"zhidu-tts-session");
                    t.setDaemon(true);
                    ttsSessionThread=t;
                    t.start();
                }
                call.resolve(new JSObject().put("started",true));
            }catch(Exception e){
                synchronized(sessionLock){
                    if(gen==ttsSessionGen){ttsSessionRunning=false;ttsSessionId="";}
                }
                call.reject(humanAudioError(e));
            }
        });
    }

    @PluginMethod public void ttsFeed(PluginCall call){
        String id=call.getString("id","");
        String text=call.getString("text","");
        String v=call.getString("voice","stella");
        if(text==null||text.trim().isEmpty()){call.resolve(new JSObject().put("queued",false));return;}
        synchronized(sessionLock){
            if(!ttsSessionRunning||!id.equals(ttsSessionId)){call.reject("语音会话已结束，请重新开始朗读。");return;}
            ttsQueue.offer(new TtsJob(text.trim(),v));
        }
        call.resolve(new JSObject().put("queued",true));
    }

    @PluginMethod public void ttsEnd(PluginCall call){
        String id=call.getString("id","");
        synchronized(sessionLock){
            if(ttsSessionRunning&&id.equals(ttsSessionId))ttsQueue.offer(TTS_POISON);
        }
        call.resolve();
    }

    @PluginMethod public void ttsAbort(PluginCall call){
        String id=call.getString("id","");
        synchronized(sessionLock){
            if(id.isEmpty()||id.equals(ttsSessionId))stopTtsSessionInternal(true);
        }
        call.resolve();
    }

    private void runTtsSession(String id,long gen,String url,String auth,BlockingQueue<Object> queue){
        long totalFrames=0;
        int skipped=0,playedLines=0;
        String fatalError=null;
        AudioTrack track=null;
        boolean aborted=false;
        try{
            while(ttsSessionRunning&&gen==ttsSessionGen){
                Object item=queue.poll(300,TimeUnit.MILLISECONDS);
                if(!ttsSessionRunning||gen!=ttsSessionGen){aborted=true;break;}
                if(item==null)continue;
                if(item==TTS_POISON)break;
                TtsJob job=(TtsJob)item;
                long before=totalFrames;
                HttpsURLConnection conn=null;
                boolean jobDone=false;
                for(int attempt=0;attempt<2&&!jobDone;attempt++){
                    if(!ttsSessionRunning||gen!=ttsSessionGen){aborted=true;break;}
                    try{
                        conn=openTtsConnection(url,auth,job.text,job.voice);
                        synchronized(sessionLock){
                            if(gen!=ttsSessionGen){aborted=true;break;}
                            sessionConn=conn;
                            if(track==null){
                                track=createPcmTrack();
                                sessionTrack=track;
                            }
                        }
                        try(InputStream in=conn.getInputStream()){
                            byte[] chunk=new byte[8192];int n;
                            while(ttsSessionRunning&&gen==ttsSessionGen&&(n=in.read(chunk))!=-1){
                                if(gen!=ttsSessionGen)break;
                                if(n<=0)continue;
                                writePcmFully(track,chunk,n);
                                totalFrames+=n/2;
                            }
                        }
                        if(!ttsSessionRunning||gen!=ttsSessionGen){aborted=true;}
                        jobDone=true;
                    }catch(TtsHttpException e){
                        if(!ttsSessionRunning||gen!=ttsSessionGen){aborted=true;break;}
                        if(e.code==401||e.code==402||e.code==403||e.code==404||e.code==405){fatalError=e.getMessage();jobDone=true;break;}
                        if(e.code==400){skipped++;jobDone=true;break;}
                        if(attempt==1){skipped++;jobDone=true;break;}
                        try{Thread.sleep(700);}catch(InterruptedException ignored){}
                    }catch(Exception e){
                        if(!ttsSessionRunning||gen!=ttsSessionGen){aborted=true;break;}
                        // A retry from byte zero would replay the already audible prefix.
                        if(totalFrames>before){skipped++;jobDone=true;break;}
                        if(attempt==1){skipped++;jobDone=true;break;}
                        try{Thread.sleep(600);}catch(InterruptedException ignored){}
                    }finally{
                        if(conn!=null){
                            synchronized(sessionLock){if(sessionConn==conn)sessionConn=null;}
                            try{conn.disconnect();}catch(Exception ignored){}
                            conn=null;
                        }
                    }
                }
                if(totalFrames>before)playedLines++;
                else if(!aborted&&skipped==0)skipped++;
                // Leave an unplayed suffix for system speech in the original order.
                if(skipped>0||fatalError!=null||aborted)break;
            }
            if(!ttsSessionRunning||gen!=ttsSessionGen)aborted=true;
            if(!aborted&&track!=null)drainTrack(track,totalFrames);
        }catch(Exception ignored){}finally{
            if(track!=null){try{track.stop();}catch(Exception ignored){}try{track.release();}catch(Exception ignored){}}
            synchronized(sessionLock){
                if(gen==ttsSessionGen){
                    sessionTrack=null;sessionConn=null;
                    ttsSessionRunning=false;ttsSessionThread=null;ttsSessionId="";
                    releaseUnneededAudioMode();
                    emitSessionDone(id,aborted,totalFrames,skipped,fatalError,playedLines);
                }
            }
        }
    }

    private void disconnectSpeech(HttpsURLConnection conn){
        if(conn==null)return;
        try{disconnectPool.execute(()->{try{conn.disconnect();}catch(Exception ignored){}});}
        catch(RejectedExecutionException ignored){}
    }

    private void stopTtsSessionInternal(boolean emitDone){
        String oldId;
        boolean wasActive;
        synchronized(sessionLock){
            oldId=ttsSessionId;
            wasActive=ttsSessionRunning||sessionTrack!=null;
            ttsSessionRunning=false;
            ttsSessionGen++;
            ttsSessionId="";
            ttsQueue.clear();
            Thread worker=ttsSessionThread;ttsSessionThread=null;
            if(worker!=null)worker.interrupt();
            HttpsURLConnection conn=sessionConn;sessionConn=null;
            disconnectSpeech(conn);
            AudioTrack track=sessionTrack;sessionTrack=null;
            if(track!=null){
                try{track.pause();}catch(Exception ignored){}
                try{track.flush();}catch(Exception ignored){}
                try{track.stop();}catch(Exception ignored){}
                // The owning worker releases the track after exiting its blocking write.
            }
        }
        for(String active:new ArrayList<>(ttsIds))ttsStopped.add(active);
        for(AudioTrack track:new ArrayList<>(ttsTracks.values())){
            try{track.pause();track.flush();track.stop();}catch(Exception ignored){}
        }
        for(HttpsURLConnection conn:new ArrayList<>(ttsConns.values()))disconnectSpeech(conn);
        releaseUnneededAudioMode();
        if((wasActive||emitDone)&&oldId!=null&&!oldId.isEmpty())emitSessionDone(oldId,true,0,0,null,0);
    }

    // Legacy single-shot cloud TTS kept compatible, with speaker-safe attributes and proper tail drain.
    private void emitTtsDone(String id){
        JSObject e=new JSObject();e.put("id",id);
        try{notifyListeners("cloudTtsDone",e);}catch(Exception ignored){}
    }
    private void emitTtsError(String id,String message){
        JSObject e=new JSObject();e.put("id",id);e.put("message",message);
        try{notifyListeners("cloudTtsError",e);}catch(Exception ignored){}
    }
    @PluginMethod public void speakCloud(PluginCall call){
        final String id=call.getString("id","");
        final String url=call.getString("url","");
        final String keyUrl=call.getString("keyUrl","");
        final String slot=call.getString("slot","");
        final String text=call.getString("text","");
        final String voice=call.getString("voice","stella");
        if(id.isEmpty()||url.isEmpty()||keyUrl.isEmpty()||text.trim().isEmpty()){call.reject("朗读参数不完整。");return;}
        ttsStopped.remove(id);ttsIds.add(id);
        voicePool.execute(()->{
            String auth,safeUrl;
            try{auth=speechKey(keyUrl,slot);safeUrl=speechToolUrl(url,keyUrl);}
            catch(Exception e){ttsIds.remove(id);ttsStopped.remove(id);call.reject(humanAudioError(e));return;}
            if(ttsStopped.contains(id)){ttsIds.remove(id);ttsStopped.remove(id);call.resolve(new JSObject().put("started",false));emitTtsDone(id);return;}
            call.resolve(new JSObject().put("started",true));
            Thread t=new Thread(()->ttsPlay(id,safeUrl,auth,text,voice),"zhidu-tts");
            t.setDaemon(true);t.start();
        });
    }
    private void ttsPlay(String id,String url,String auth,String text,String voice){
        HttpsURLConnection conn=null;AudioTrack track=null;boolean started=false;boolean failed=false;long totalFrames=0;
        try{
            if(ttsStopped.contains(id))return;
            conn=openTtsConnection(url,auth,text,voice);
            ttsConns.put(id,conn);
            if(ttsStopped.contains(id))return;
            try(InputStream in=conn.getInputStream()){
                byte[] chunk=new byte[8192];int n;
                track=createPcmTrack();started=true;
                ttsTracks.put(id,track);
                while(!ttsStopped.contains(id)&&(n=in.read(chunk))!=-1){
                    if(ttsStopped.contains(id))break;
                    if(n<=0)continue;
                    writePcmFully(track,chunk,n);
                    totalFrames+=n/2;
                }
            }
            if(started&&!ttsStopped.contains(id))drainTrack(track,totalFrames);
        }catch(Exception e){
            if(!ttsStopped.contains(id)){failed=true;emitTtsError(id,humanAudioError(e));}
        }finally{
            if(track!=null){try{track.stop();}catch(Exception ignored){}try{track.release();}catch(Exception ignored){}}
            ttsTracks.remove(id);ttsConns.remove(id);
            if(conn!=null){try{conn.disconnect();}catch(Exception ignored){}}
            ttsIds.remove(id);ttsStopped.remove(id);
            releaseUnneededAudioMode();
            if(!failed)emitTtsDone(id);
        }
    }
    @PluginMethod public void stopSpeakCloud(PluginCall call){
        String id=call.getString("id","");
        if(id==null||id.isEmpty()){
            stopTtsSessionInternal(true);
        }else{
            if(ttsIds.contains(id))ttsStopped.add(id);
            AudioTrack track=ttsTracks.get(id);
            if(track!=null){try{track.pause();track.flush();track.stop();}catch(Exception ignored){}}
            HttpsURLConnection conn=ttsConns.get(id);
            disconnectSpeech(conn);
            synchronized(sessionLock){
                if(id.equals(ttsSessionId))stopTtsSessionInternal(true);
            }
        }
        call.resolve();
    }
    private void stopVoiceAudio(){
        // Flag stop immediately (safe from main thread), join/release off the UI thread to avoid ANR.
        pendingCapture.set(null);
        cancelListenPermission("");
        callActive=false;
        synchronized(msgLock){msgRecActive=false;}
        stopTtsSessionInternal(false);
        stopHttpPlayers("");
        captureQueue.execute(()->{
            stopMessageRecorder();
            synchronized(msgLock){messageId="";msgPcm.reset();}
            stopCallCapture();
            releaseCallAudio();
        });
    }

    // ---------------- Share & gallery save (WeChat via system chooser) ----------------
    @PluginMethod public void share(PluginCall call){
        final String base64=call.getString("data","");
        final String text=call.getString("text","");
        final String filename=call.getString("filename","zhidu-study.png");
        voicePool.execute(()->{
            try{
                Intent intent=new Intent(Intent.ACTION_SEND);
                if(!base64.isEmpty()){
                    String clean=base64.replaceFirst("^data:[^,]+,","");
                    byte[] bytes=Base64.decode(clean,Base64.DEFAULT);
                    File dir=new File(getContext().getCacheDir(),"share");
                    if(!dir.exists())dir.mkdirs();
                    String safe=filename.replaceAll("[^A-Za-z0-9._-]","");
                    File out=new File(dir,safe.isEmpty()?"zhidu-share.png":safe);
                    try(FileOutputStream fos=new FileOutputStream(out)){fos.write(bytes);}
                    Uri uri=FileProvider.getUriForFile(getContext(),getContext().getPackageName()+".fileprovider",out);
                    intent.setType("image/png");
                    intent.putExtra(Intent.EXTRA_STREAM,uri);
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    if(text!=null&&!text.isEmpty())intent.putExtra(Intent.EXTRA_TEXT,text);
                }else{
                    if(text==null||text.trim().isEmpty()){call.reject("分享内容为空。");return;}
                    intent.setType("text/plain");
                    intent.putExtra(Intent.EXTRA_SUBJECT,"知渡今日学习总结");
                    intent.putExtra(Intent.EXTRA_TEXT,text);
                }
                Intent chooser=Intent.createChooser(intent,"分享到微信或好友");
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getActivity().runOnUiThread(()->{
                    try{getActivity().startActivity(chooser);call.resolve(new JSObject().put("shared",true));}
                    catch(Exception e){call.reject("无法打开系统分享面板，请检查微信是否已安装。");}
                });
            }catch(Exception e){call.reject("分享准备失败："+e.getMessage());}
        });
    }

    @PluginMethod public void saveImage(PluginCall call){
        final String base64=call.getString("data","");
        final String filename=call.getString("filename","zhidu-"+System.currentTimeMillis()+".png");
        if(base64.isEmpty()){call.reject("图片为空。");return;}
        voicePool.execute(()->{
            try{
                if(Build.VERSION.SDK_INT<29){call.reject("当前系统版本请使用「分享」保存图片。");return;}
                String clean=base64.replaceFirst("^data:[^,]+,","");
                byte[] bytes=Base64.decode(clean,Base64.DEFAULT);
                ContentValues values=new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME,filename);
                values.put(MediaStore.Images.Media.MIME_TYPE,"image/png");
                values.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/Zhidu");
                Uri collection=MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                Uri item=getContext().getContentResolver().insert(collection,values);
                if(item==null){call.reject("无法写入相册。");return;}
                try(OutputStream os=getContext().getContentResolver().openOutputStream(item)){
                    if(os==null){call.reject("无法写入相册。");return;}
                    os.write(bytes);
                }
                call.resolve(new JSObject().put("saved",true));
            }catch(Exception e){call.reject("保存图片失败："+e.getMessage());}
        });
    }

    @Override protected void handleOnStop() {
        ui.post(() -> closeMicInternal(null,"应用已转入后台，通话已暂停。",true));
        stopVoiceAudio();
        cancelSystemSpeech();
        super.handleOnStop();
    }

    private void cancelSystemSpeech(){
        lastUtteranceId=null;
        pendingSpeakText=null;
        if(pendingSpeakCall!=null){pendingSpeakCall.reject("已取消朗读。");pendingSpeakCall=null;}
        if(voice!=null && voiceReady){try{voice.stop();}catch(Exception ignored){}}
    }

    private void finishSystemSpeech(String utteranceId,boolean failed){
        // Android can deliver callbacks from different binder threads. Match and clear on the UI thread.
        ui.post(()->{
            if(utteranceId==null||!utteranceId.equals(lastUtteranceId))return;
            lastUtteranceId=null;
            if(failed)notifyListeners("ttsError",new JSObject().put("message","系统朗读引擎出错，请检查中文语音设置。"));
            else notifyListeners("ttsDone",new JSObject());
        });
    }

    private void speakNow(String text,PluginCall call){
        lastUtteranceId=null;
        if(voice==null||!voiceReady||voice.setLanguage(Locale.SIMPLIFIED_CHINESE)<0){
            notifyListeners("ttsError",new JSObject().put("message","请在系统中安装中文语音包"));
            call.reject("请在系统中安装中文语音包");
            return;
        }
        try{
            voice.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(callAudioEntered&&!mediaOnlyHeadset?AudioAttributes.USAGE_VOICE_COMMUNICATION:AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
        }catch(Exception ignored){}
        voice.stop();
        // Keep regular reading at the default pace. In a live call allow
        // a little more space between sentences, without changing OS settings.
        try{
            voice.setSpeechRate(callAudioEntered ? 0.96f : 1f);
            voice.setPitch(callAudioEntered ? 1.02f : 1f);
        }catch(RuntimeException ignored){}
        int batch=utteranceSeq.incrementAndGet();
        String finalId="t"+batch+"_"+(Math.max(0,(text.length()-1)/1500)*1500);
        lastUtteranceId=finalId;
        for(int i=0;i<text.length();i+=1500){
            String uid="t"+batch+"_"+i;
            if(voice.speak(text.substring(i,Math.min(text.length(),i+1500)),TextToSpeech.QUEUE_ADD,null,uid)==TextToSpeech.ERROR){
                lastUtteranceId=null;
                notifyListeners("ttsError",new JSObject().put("message","系统朗读失败，请检查中文语音包。"));
                call.reject("系统朗读失败，请检查中文语音包。");
                return;
            }
        }
        call.resolve();
    }

    private void resetVoice(){
        if(voice!=null){
            try{voice.stop();voice.shutdown();}catch(Exception ignored){}
            voice=null;
        }
        voiceReady=false;
        voiceInitializing=false;
        lastUtteranceId=null;
    }

    @PluginMethod public void speak(PluginCall call){
        Activity activity=getActivity();
        if(activity==null){call.reject("界面未就绪");return;}
        activity.runOnUiThread(()->{
            String text=call.getString("text","");
            if(text.isEmpty()){
                cancelSystemSpeech();
                call.resolve();
                return;
            }
            if(voice!=null&&!voiceInitializing&&!voiceReady){
                resetVoice();
            }
            if(voice==null){
                voiceInitializing=true;
                pendingSpeakText=text;
                pendingSpeakCall=call;
                voice=new TextToSpeech(getContext(),status->{
                    Activity act=getActivity();
                    if(act==null){if(call!=null)call.reject("界面已关闭");return;}
                    act.runOnUiThread(()->{
                        voiceInitializing=false;
                        PluginCall queuedCall=pendingSpeakCall;
                        String queuedText=pendingSpeakText;
                        pendingSpeakCall=null;
                        pendingSpeakText=null;
                        if(status!=TextToSpeech.SUCCESS){
                            resetVoice();
                            notifyListeners("ttsError",new JSObject().put("message","请在系统中安装中文语音包"));
                            if(queuedCall!=null)queuedCall.reject("请在系统中安装中文语音包");
                            return;
                        }
                        voiceReady=true;
                        if(voice!=null){
                            voice.setOnUtteranceProgressListener(new UtteranceProgressListener(){
                                @Override public void onStart(String utteranceId){}
                                @Override public void onDone(String utteranceId){
                                    finishSystemSpeech(utteranceId,false);
                                }
                                @Override public void onError(String utteranceId){
                                    finishSystemSpeech(utteranceId,true);
                                }
                                @Override public void onStop(String utteranceId,boolean interrupted){
                                    finishSystemSpeech(utteranceId,interrupted);
                                }
                            });
                        }
                        if(queuedCall!=null){
                            if(queuedText==null||queuedText.isEmpty())queuedCall.resolve();
                            else speakNow(queuedText,queuedCall);
                        }
                    });
                });
                return;
            }
            if(voiceInitializing){
                if(pendingSpeakCall!=null)pendingSpeakCall.reject("已切换到新的朗读。");
                pendingSpeakText=text;
                pendingSpeakCall=call;
                return;
            }
            speakNow(text,call);
        });
    }

    @PluginMethod public void reminder(PluginCall call){
        if(Build.VERSION.SDK_INT>=33&&!call.getString("time","").isEmpty()&&getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
            requestPermissionForAlias("notify",call,"permissionResult");
        else permissionResult(call);
    }

    @PermissionCallback private void permissionResult(PluginCall call){
        String time=call.getString("time","");
        if(!time.isEmpty()&&Build.VERSION.SDK_INT>=33&&getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){call.reject("未允许通知");return;}
        if(!time.isEmpty()&&!time.matches("([01][0-9]|2[0-3]):[0-5][0-9]")){call.reject("提醒时间无效");return;}
        prefs().edit().putString("reminder",time).apply();
        Alarm.schedule(getContext());call.resolve();
    }

    // Downloads a release APK inside the app, reports progress, then opens the system installer.
    private final ExecutorService downloadPool=Executors.newSingleThreadExecutor(r->{
        Thread t=new Thread(r,"zhidu-update");
        t.setDaemon(true);
        return t;
    });
    private volatile File pendingInstall=null;
    private volatile boolean downloadingApk=false;

    private void emitApk(long received,long total){
        JSObject p=new JSObject();
        p.put("received",received);
        p.put("total",total);
        p.put("percent",total>0?Math.min(100,Math.round(received*100.0/total)):-1);
        notifyListeners("apkProgress",p);
    }

    private boolean canInstallApk(){
        return Build.VERSION.SDK_INT<26||getContext().getPackageManager().canRequestPackageInstalls();
    }

    private void startInstaller(File file){
        Context ctx=getContext();
        Uri uri=FileProvider.getUriForFile(ctx,ctx.getPackageName()+".fileprovider",file);
        Intent intent=new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri,"application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_ACTIVITY_NEW_TASK);
        if(getActivity()!=null)getActivity().runOnUiThread(()->{try{getActivity().startActivity(intent);}catch(Exception ignored){}});
        else ctx.startActivity(intent);
    }

    private void askInstallPermission(){
        Context ctx=getContext();
        Intent intent=new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+ctx.getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if(getActivity()!=null)getActivity().runOnUiThread(()->{try{getActivity().startActivity(intent);}catch(Exception ignored){}});
    }

    // One-tap jump to the app's system permission page so a denied microphone can be re-enabled.
    @PluginMethod public void openPermissionSettings(PluginCall call){
        Context ctx=getContext();
        String pkg=ctx.getPackageName();
        Intent intent=new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+pkg));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        boolean opened=false;
        try{
            if(getActivity()!=null){getActivity().runOnUiThread(()->{try{getActivity().startActivity(intent);}catch(Exception ignored){}});opened=true;}
            else{ctx.startActivity(intent);opened=true;}
        }catch(Exception e){
            try{Intent fallback=new Intent(Settings.ACTION_SETTINGS);fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);ctx.startActivity(fallback);opened=true;}catch(Exception ignored){}
        }
        call.resolve(new JSObject().put("opened",opened));
    }

    private static JSObject diagStep(String step,boolean ok,String detail,int code,long ms,String raw){
        return new JSObject().put("step",step).put("ok",ok).put("detail",detail==null?"":detail).put("code",code).put("ms",ms).put("raw",raw==null?"":raw);
    }

    // Minimal 16k mono 16-bit PCM WAV of silence, used only to probe the cloud transcription endpoint.
    private static byte[] silentWav(int millis){
        int samples=16000*millis/1000;int data=samples*2;
        byte[] out=new byte[44+data];
        java.nio.ByteBuffer b=java.nio.ByteBuffer.wrap(out).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        b.put(new byte[]{'R','I','F','F'});b.putInt(36+data);b.put(new byte[]{'W','A','V','E'});
        b.put(new byte[]{'f','m','t',' '});b.putInt(16);b.putShort((short)1);b.putShort((short)1);
        b.putInt(16000);b.putInt(32000);b.putShort((short)2);b.putShort((short)16);
        b.put(new byte[]{'d','a','t','a'});b.putInt(data);
        return out;
    }

    // On-screen voice self-diagnostic: measures each real step and returns its true result/error code,
    // so a single screenshot pinpoints where voice fails instead of a vague "识别不了".
    @PluginMethod public void voiceSelfTest(PluginCall call){
        final String url=call.getString("url","");
        final String keyUrl=call.getString("keyUrl","");
        final String slot=call.getString("slot","");
        final String model=call.getString("asrModel","whisper-1");
        final boolean skipCloud=Boolean.TRUE.equals(call.getBoolean("skipCloud",false));
        voicePool.execute(()->{
            JSArray steps=new JSArray();
            long t;
            // 1) OS microphone permission (live, never a cached denial).
            t=SystemClock.elapsedRealtime();
            boolean granted=micGranted();
            String alias;try{alias=String.valueOf(getPermissionState("microphone"));}catch(Exception e){alias="查询失败:"+e;}
            steps.put(diagStep("permission",granted,"系统 RECORD_AUDIO="+(granted?"已授予":"未授予")+"；Capacitor alias="+alias,granted?0:1,SystemClock.elapsedRealtime()-t,
                "checkSelfPermission(RECORD_AUDIO)="+(granted?"PERMISSION_GRANTED(0)":"PERMISSION_DENIED(-1)")+"; alias="+alias));
            // 2) Record ~2 seconds from the real microphone.
            t=SystemClock.elapsedRealtime();
            ByteArrayOutputStream testAudio=new ByteArrayOutputStream(67200);
            AudioRecord rec=null;
            try{
                rec=createVoiceRecorder(android.media.MediaRecorder.AudioSource.VOICE_RECOGNITION);
                rec.startRecording();
                byte[] buf=new byte[3200];long total=0;long end=SystemClock.elapsedRealtime()+2000;
                while(SystemClock.elapsedRealtime()<end){int n=rec.read(buf,0,buf.length,AudioRecord.READ_BLOCKING);if(n>0){total+=n;testAudio.write(buf,0,n);}else if(n<0)break;}
                steps.put(diagStep("record",total>0,"录音2秒，采集 "+total+" 字节",total>0?0:2,SystemClock.elapsedRealtime()-t,
                    total>0?"bytes="+total:"AudioRecord.read 返回 0/负值，未采集到音频"));
            }catch(Exception e){steps.put(diagStep("record",false,"录音失败："+e,2,SystemClock.elapsedRealtime()-t,e.toString()));}
            finally{if(rec!=null){try{rec.stop();}catch(Exception ignored){}try{rec.release();}catch(Exception ignored){}}}
            // 3) Cloud transcription: original HTTP status + verbatim response body from the active chat endpoint.
            //    When on-device Mandarin recognition is active, skipCloud=true: no request is sent and the step
            //    is reported as skipped (ok+skipped), never as FAIL or PASS.
            t=SystemClock.elapsedRealtime();
            if(skipCloud){
                JSObject skipped=diagStep("cloud",true,"当前使用本机中文识别，不走云端转写（未发起请求）",0,SystemClock.elapsedRealtime()-t,"skipCloud=true; 未请求 /audio/transcriptions");
                skipped.put("skipped",true);
                steps.put(skipped);
            }else if(url.isEmpty()||keyUrl.isEmpty()){
                steps.put(diagStep("cloud",false,"未配置接口地址或密钥，跳过云端转写探测",3,SystemClock.elapsedRealtime()-t,"未配置接口地址或密钥"));
            }else{
                try{
                    String safeUrl=speechToolUrl(url,keyUrl);String auth=speechKey(keyUrl,slot);
                    String[] r=asrHttp(safeUrl,auth,model,silentWav(600));
                    int http=Integer.parseInt(r[0]);String body=r[1];
                    String snippet=body.length()>800?body.substring(0,800)+"…(已截断)":body;
                    boolean ok=http>=200&&http<300;String parsed="";
                    if(ok){try{parsed=parseAsrResponse(body,r[2]);}catch(Exception pe){ok=false;parsed=pe.toString();}}
                    boolean denied=http==403 && (body.contains("model_not_allowed")||"Model not allowed".equalsIgnoreCase(extractApiMessage(body)));
                    String failNote=denied?"，当前接口不支持云端转写模型 "+model+"（model_not_allowed）：可下载并启用本机中文语音包改用本机中文识别，或在设置更换支持转写的接口":"，云端转写失败 "+parsed;
                    steps.put(diagStep("cloud",ok,"HTTP "+http+(ok?"，转写返回："+(parsed.trim().isEmpty()?"（静音为空，端点可用）":parsed.trim()):failNote),
                        ok?0:3,SystemClock.elapsedRealtime()-t,"HTTP "+http+"\n"+snippet));
                }catch(Exception e){steps.put(diagStep("cloud",false,"云端转写："+e,3,SystemClock.elapsedRealtime()-t,e.toString()));}
            }
            // 4) System recognizer MUST be created/used on the main thread. Android enforces this:
            //    creating on a background thread throws "SpeechRecognizer should be used only from the
            //    application's main thread" (the real-device 3.16.6 failure). Run the probe on the main
            //    handler via sequential post, then hand TTS back to the voice pool so its blocking init
            //    wait never runs on the main thread (no background-blocks-main deadlock).
            final long t4=SystemClock.elapsedRealtime();
            ui.post(()->{
                try{
                    boolean avail=SpeechRecognizer.isRecognitionAvailable(getContext());
                    List<ComponentName> comps=orderedComponents();StringBuilder sb=new StringBuilder();boolean anyOk=false;int created=0;
                    for(ComponentName cn:comps){
                        String name=componentKey(cn);SpeechRecognizer sr=null;boolean ok=false;String err="";
                        try{sr=cn!=null?SpeechRecognizer.createSpeechRecognizer(getContext(),cn):SpeechRecognizer.createSpeechRecognizer(getContext());ok=sr!=null;}catch(Exception e){err=e.toString();}
                        finally{if(sr!=null){try{sr.destroy();}catch(Exception ignored){}}}
                        if(ok){anyOk=true;created++;}
                        sb.append(name).append(ok?"[创建OK]":"[创建失败:"+err+"]").append("；");
                    }
                    steps.put(diagStep("recognizer",avail&&anyOk,"识别服务可用="+avail+"；组件("+created+"/"+comps.size()+"创建成功)："+sb,(avail&&anyOk)?0:4,SystemClock.elapsedRealtime()-t4,
                        "isRecognitionAvailable="+avail+"; components="+comps.size()+"; "+sb));
                }catch(Exception e){steps.put(diagStep("recognizer",false,"系统识别探测失败："+e,4,SystemClock.elapsedRealtime()-t4,e.toString()));}
                // 5) System TTS: blocking init wait runs on the voice pool, never on the main thread.
                voicePool.execute(()->{
                    long t5=SystemClock.elapsedRealtime();
                    try{
                        final CountDownLatch latch=new CountDownLatch(1);final int[] init={TextToSpeech.ERROR};
                        TextToSpeech tts=new TextToSpeech(getContext(),status->{init[0]=status;latch.countDown();});
                        boolean waited=latch.await(4,TimeUnit.SECONDS);
                        int engines=0;try{engines=tts.getEngines().size();}catch(Exception ignored){}
                        boolean ok=waited&&init[0]==TextToSpeech.SUCCESS;
                        if(ok){try{tts.setLanguage(Locale.SIMPLIFIED_CHINESE);tts.speak("语音自检",TextToSpeech.QUEUE_FLUSH,null,"selftest");}catch(Exception ignored){}}
                        steps.put(diagStep("tts",ok,"TTS初始化="+(init[0]==TextToSpeech.SUCCESS?"SUCCESS":"失败("+init[0]+")")+"；引擎 "+engines+" 个"+(ok?"；已试播「语音自检」":""),ok?0:5,SystemClock.elapsedRealtime()-t5,
                            "initStatus="+init[0]+"; awaited="+waited+"; engines="+engines));
                        try{tts.shutdown();}catch(Exception ignored){}
                    }catch(Exception e){steps.put(diagStep("tts",false,"系统朗读探测失败："+e,5,SystemClock.elapsedRealtime()-t5,e.toString()));}
                    // Decode step 2 locally. Never upload its audio or include the transcript in a copied report.
                    long t6=SystemClock.elapsedRealtime();
                    try {
                        String localText=mandarin.transcribe(modelPack().require(),wavVoice(testAudio.toByteArray(),16000));
                        steps.put(diagStep("offline",true,"本机已识别 "+localText.length()+" 个字符",0,SystemClock.elapsedRealtime()-t6,
                            "sherpa-ncnn; chars="+localText.length()));
                    } catch(Exception|LinkageError ex) {
                        steps.put(diagStep("offline",false,"本机未获得文字",6,SystemClock.elapsedRealtime()-t6,ex.toString()));
                    }
                    JSObject meta=new JSObject();
                    try{meta.put("appVersion",getContext().getPackageManager().getPackageInfo(getContext().getPackageName(),0).versionName);}catch(Exception e){meta.put("appVersion","unknown");}
                    meta.put("device",Build.MANUFACTURER+" "+Build.MODEL);
                    meta.put("os","Android "+Build.VERSION.RELEASE+" (API "+Build.VERSION.SDK_INT+")");
                    meta.put("endpoint",url);
                    call.resolve(new JSObject().put("steps",steps).put("meta",meta));
                });
            });
        });
    }

    @Override protected void handleOnResume(){
        super.handleOnResume();
        File file=pendingInstall;
        if(file==null||!file.exists())return;
        if(canInstallApk()){
            pendingInstall=null;
            startInstaller(file);
        }
    }

    private boolean autoUpdateNetwork(){
        try{
            android.net.ConnectivityManager cm=(android.net.ConnectivityManager)getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if(cm==null||cm.isActiveNetworkMetered())return false;
            if(Build.VERSION.SDK_INT<23)return false;
            android.net.NetworkCapabilities caps=cm.getNetworkCapabilities(cm.getActiveNetwork());
            return caps!=null&&caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI);
        }catch(Exception ignored){return false;}
    }

    @SuppressWarnings("deprecation")
    private boolean isCompatibleUpdate(File file,String expected){
        try{
            Context context=getContext();
            PackageManager pm=context.getPackageManager();
            android.content.pm.PackageInfo installed=pm.getPackageInfo(context.getPackageName(),PackageManager.GET_SIGNATURES);
            android.content.pm.PackageInfo update=pm.getPackageArchiveInfo(file.getAbsolutePath(),PackageManager.GET_SIGNATURES);
            return update!=null&&context.getPackageName().equals(update.packageName)
                &&update.versionCode>installed.versionCode
                &&(expected.isEmpty()||expected.equals(update.versionName))
                &&installed.signatures!=null&&installed.signatures.length>0
                &&Arrays.equals(installed.signatures,update.signatures);
        }catch(Exception ignored){return false;}
    }

    @PluginMethod public void downloadApk(PluginCall call){
        boolean automatic=Boolean.TRUE.equals(call.getBoolean("automatic",false));
        String expected=call.getString("version","");
        if(automatic&&!autoUpdateNetwork()){
            JSObject deferred=new JSObject();deferred.put("deferred",true);call.resolve(deferred);return;
        }
        String raw=call.getString("url","");
        if(downloadingApk){call.reject("正在下载更新，请稍候。");return;}
        downloadingApk=true;
        downloadPool.execute(()->{
            HttpURLConnection conn=null;
            try{
                URL url=new URL(raw);
                String host=url.getHost(),path=url.getPath();
                boolean official="github.com".equalsIgnoreCase(host)&&path.contains("/releases/download/")&&path.endsWith(".apk");
                boolean mirror="rzrkqyxjftbeuhwhrrmw.supabase.co".equalsIgnoreCase(host)&&path.startsWith("/storage/v1/object/public/zhidu-releases/Zhidu-")&&path.endsWith(".apk");
                if(!"https".equalsIgnoreCase(url.getProtocol())||url.getUserInfo()!=null||url.getQuery()!=null||url.getRef()!=null||!(official||mirror))throw new IOException("url");
                String name=url.getPath().substring(url.getPath().lastIndexOf('/')+1);
                if(!name.matches("[A-Za-z0-9._-]{5,90}"))throw new IOException("name");
                Context ctx=getContext();
                File dir=new File(ctx.getCacheDir(),"updates");
                if(!dir.exists()&&!dir.mkdirs())throw new IOException("dir");
                File target=new File(dir,name);
                if(target.exists()&&!isCompatibleUpdate(target,expected)&&!target.delete())throw new IOException("cache");
                if(!(target.exists()&&target.length()>1048576)){
                    File part=new File(dir,name+".part");
                    if(part.exists())part.delete();
                    int hops=0;
                    while(true){
                        conn=(HttpURLConnection)url.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(20000);conn.setReadTimeout(60000);
                        conn.setRequestProperty("User-Agent","ZhiduAndroid");
                        conn.setRequestProperty("Accept","application/vnd.android.package-archive,*/*");
                        int code=conn.getResponseCode();
                        if(code==301||code==302||code==303||code==307||code==308){
                            String next=conn.getHeaderField("Location");
                            conn.disconnect();conn=null;
                            if(next==null||++hops>6)throw new IOException("redirect");
                            url=new URL(url,next);
                            if(!"https".equalsIgnoreCase(url.getProtocol()))throw new IOException("redirect");
                            continue;
                        }
                        if(code!=200)throw new IOException("http "+code);
                        long total=Build.VERSION.SDK_INT>=24?conn.getContentLengthLong():conn.getContentLength();
                        long got=0,last=0;
                        try(InputStream in=conn.getInputStream();FileOutputStream out=new FileOutputStream(part)){
                            byte[] buf=new byte[65536];int n;
                            while((n=in.read(buf))>0){
                                if(got+n>96L*1024*1024)throw new IOException("large");
                                out.write(buf,0,n);got+=n;
                                long now=System.currentTimeMillis();
                                if(now-last>=150){if(automatic&&!autoUpdateNetwork())throw new IOException("metered");last=now;emitApk(got,total);}
                            }
                        }
                        if(total>0&&got!=total)throw new IOException("size");
                        if(got<1048576)throw new IOException("small");
                        if(target.exists())target.delete();
                        if(!part.renameTo(target))throw new IOException("rename");
                        break;
                    }
                    emitApk(target.length(),target.length());
                }
                JSObject reply=new JSObject();
                if(!isCompatibleUpdate(target,expected)){
                    target.delete();
                    call.reject("安装包签名、包名或版本不匹配，已停止更新。");return;
                }
                reply.put("downloaded",true);
                if(automatic&&(!canInstallApk()||getActivity()==null||!getActivity().hasWindowFocus())){
                    reply.put("ready",true);call.resolve(reply);return;
                }
                boolean direct=canInstallApk();
                reply.put("install",direct);
                if(direct)startInstaller(target);
                else{pendingInstall=target;askInstallPermission();}
                call.resolve(reply);
            }catch(Exception e){
                call.reject("更新下载失败，请检查网络后重试。");
            }finally{
                if(conn!=null)conn.disconnect();
                downloadingApk=false;
            }
        });
    }

    public static class Alarm extends BroadcastReceiver {
        private static final String channel="daily_plan";
        public static void schedule(Context c){
            String time=c.getSharedPreferences("coach",Context.MODE_PRIVATE).getString("reminder","");
            AlarmManager manager=(AlarmManager)c.getSystemService(Context.ALARM_SERVICE);
            if(manager==null)return;
            PendingIntent action=PendingIntent.getBroadcast(c,18,new Intent(c,Alarm.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
            manager.cancel(action);if(time.isEmpty()||!time.matches("([01][0-9]|2[0-3]):[0-5][0-9]"))return;
            Calendar t=Calendar.getInstance();t.set(Calendar.HOUR_OF_DAY,Integer.parseInt(time.substring(0,2)));
            t.set(Calendar.MINUTE,Integer.parseInt(time.substring(3)));t.set(Calendar.SECOND,0);
            if(t.getTimeInMillis()<=System.currentTimeMillis())t.add(Calendar.DAY_OF_YEAR,1);
            manager.setInexactRepeating(AlarmManager.RTC_WAKEUP,t.getTimeInMillis(),AlarmManager.INTERVAL_DAY,action);
        }
        @Override public void onReceive(Context c,Intent intent){
            String act=intent!=null?intent.getAction():null;
            if(Intent.ACTION_BOOT_COMPLETED.equals(act)
                ||Intent.ACTION_TIMEZONE_CHANGED.equals(act)
                ||Intent.ACTION_TIME_CHANGED.equals(act)
                ||Intent.ACTION_MY_PACKAGE_REPLACED.equals(act)){
                schedule(c);return;
            }
            if(c.getSharedPreferences("coach",Context.MODE_PRIVATE).getString("reminder","").isEmpty())return;
            NotificationManager m=(NotificationManager)c.getSystemService(Context.NOTIFICATION_SERVICE);
            if(m==null)return;
            if(Build.VERSION.SDK_INT>=26)m.createNotificationChannel(new NotificationChannel(channel,"每日学习",NotificationManager.IMPORTANCE_DEFAULT));
            if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return;
            PendingIntent open=PendingIntent.getActivity(c,15,new Intent(c,MainActivity.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
            m.notify(18,new NotificationCompat.Builder(c,channel).setContentTitle("知渡 · 今日练习")
                .setContentText("先花十分钟，攻克一个重点考点。").setSmallIcon(R.drawable.ic_stat_notify).setAutoCancel(true).setContentIntent(open).build());
        }
    }

    @Override protected void handleOnDestroy(){
        stopVoiceModel();
        closeMic(null,"语音已停止");
        stopVoiceAudio();
        for(HttpsURLConnection c:pending.values()){
            if(!disconnectPool.isShutdown())disconnectPool.execute(c::disconnect);
        }
        pending.clear();
        pool.shutdownNow();
        disconnectPool.shutdown();
        downloadPool.shutdownNow();
        voicePool.shutdownNow();
        asrQueue.shutdownNow();
        new Thread(mandarin::close,"zhidu-asr-close").start();
        captureQueue.shutdown();
        cancelSystemSpeech();
        resetVoice();
    }
}
