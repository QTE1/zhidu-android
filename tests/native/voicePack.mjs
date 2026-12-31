import {existsSync,readFileSync,writeFileSync,mkdtempSync,rmSync,statSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const src=resolve('android/app/src/main/java/com/k2fsa/sherpa/ncnn/MandarinPack.java')
const zip=resolve(process.env.ZHIDU_MODEL_ZIP||'知渡-交付/修复-3190/Zhidu-Mandarin-1.zip')
const apk=resolve(process.env.ZHIDU_FULL_APK||'知渡-交付/复查-3181/Zhidu-3.19.0.apk')
assert.ok(existsSync(src),'App must have a verifiable first-use speech pack installer')
const path=mkdtempSync(join(tmpdir(),'zhidu-voice-package-'))
const body=`
package com.k2fsa.sherpa.ncnn;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;
public class PackTest {
 static void check(boolean b,String what){if(!b)throw new AssertionError(what);}
 static void mustFail(MandarinPack pack,File bad,boolean fromUser)throws Exception{
   try(InputStream in=new FileInputStream(bad)){
     pack.install(in,fromUser,(a,b)->{});
     throw new AssertionError("corrupt pack was accepted");
   }catch(IOException expected){}
 }
 public static void main(String[] args)throws Exception{
  File root=new File(args[0]),archive=new File(args[1]),apk=new File(args[2]);
  File dir=new File(root,"cache");
  MandarinPack pack=new MandarinPack(dir);
  check(pack.ready()==null,"first run");
  File partial=new File(root,"broken.zip");
  Files.write(partial.toPath(),new byte[]{1,2,3});
  mustFail(pack,partial,false);check(pack.ready()==null,"incomplete");
  long[] progress={0,0};
  try(FileInputStream in=new FileInputStream(archive)){
   pack.install(in,false,(n,total)->{progress[0]=n;progress[1]=total;});
  }
  check(progress[0]==archive.length()&&progress[1]==archive.length(),"progress");
  File actual=pack.ready();
  check(actual!=null,"installed");
  check(new MandarinPack(dir).ready()!=null,"reopen");
  File tampered=new File(root,"tamper.zip");
  byte[] copy=Files.readAllBytes(archive.toPath());copy[500]^=1;Files.write(tampered.toPath(),copy);
  mustFail(pack,tampered,false);
  check(new MandarinPack(dir).ready()!=null,"old install survives bad archive");
  File invalid=new File(root,"wrong.zip");
  try(ZipOutputStream out=new ZipOutputStream(new FileOutputStream(invalid))){
   out.putNextEntry(new ZipEntry("../unsafe"));out.write(new byte[64]);out.closeEntry();
   out.putNextEntry(new ZipEntry("tokens.txt"));out.write(new byte[48697]);out.closeEntry();
  }
  mustFail(pack,invalid,true);check(!new File(root,"unsafe").exists(),"zip traversal");
  File tokens=new File(actual,"tokens.txt");
  try(RandomAccessFile f=new RandomAccessFile(tokens,"rw")){f.seek(55);f.write(173);}
  MandarinPack next=new MandarinPack(dir);check(next.ready()==null,"same-length tamper");
  try(FileInputStream in=new FileInputStream(apk)){next.install(in,true,(a,b)->{});}
  check(new MandarinPack(dir).ready()!=null,"verified previous APK import");
  MandarinPack offline=new MandarinPack(new File(root,"offline"));
  try(FileInputStream in=new FileInputStream(archive)){offline.install(in,true,(a,b)->{});}
  check(offline.ready()!=null,"offline ZIP import");
  System.out.println("PASS ZIP + old APK, SHA256, progress, restart, corrupt & partial files, retry, no replacement on failure");
 }
}
`

try{
 const testFile=join(path,'PackTest.java')
 writeFileSync(testFile,body)
 assert.ok(statSync(zip).size>20000000)
 execFileSync('javac',['-encoding','UTF-8','-d',path,src,testFile],{cwd:path})
 console.log(execFileSync('java',['-cp',path,'com.k2fsa.sherpa.ncnn.PackTest',path,zip,apk],{cwd:path,encoding:'utf8'}))
 const bridge=readFileSync('android/app/src/main/java/com/henanzsb/sprint120/StudyServices.java','utf8')
 const first=bridge.indexOf('    private MandarinPack voicePack;')
 const end=bridge.indexOf('    @PluginMethod public void transcribeLocal(')
 assert.ok(first>=0&&end>first,'Missing native model bridge')
 assert.equal(bridge.split('mandarin.transcribe(modelPack().require(),').length-1,2,'Both local recognition and diagnostics need the verified pack')
 assert.ok(!bridge.includes('mandarin.transcribe(getContext().getAssets()'))
 const methods=bridge.slice(first,end)
 assert.ok(methods.includes('getNoBackupFilesDir()')&&methods.includes('new URL(MandarinPack.URL)'))
 // Compile live bridge methods. Replace only the connection factory, provide
 // Android / Capacitor doubles, and run real file installs without networking.
 const fixture=`
package com.k2fsa.sherpa.ncnn;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import java.net.URL;
import static com.k2fsa.sherpa.ncnn.PackTest.check;
public class BridgeTest {
 @interface PluginMethod {}
 @interface ActivityCallback {}
 static class JSObject {
   Map<String,Object> data=new HashMap<>();
   JSObject put(String k,Object v){data.put(k,v);return this;}
   Object get(String k){return data.get(k);}
 }
 static class PluginCall {
   String error; JSObject response;
   CountDownLatch done=new CountDownLatch(1);
   void resolve(JSObject val){response=val;done.countDown();}
   void reject(String reason){error=reason;done.countDown();}
   PluginCall await()throws Exception {check(done.await(10,TimeUnit.SECONDS),"bridge hung");return this;}
   boolean is(String field){return response!=null&&Boolean.TRUE.equals(response.get(field));}
 }
 static class Uri {String scheme;Uri(String value){scheme=value;} String getScheme(){return scheme;}}
 static class Intent {
   static String ACTION_OPEN_DOCUMENT="open",CATEGORY_OPENABLE="openable",EXTRA_LOCAL_ONLY="local",EXTRA_MIME_TYPES="mime";
   static int FLAG_GRANT_READ_URI_PERMISSION=1;
   String action;Uri uri;boolean local,readable;
   Intent(String a){action=a;}
   Intent addCategory(String v){return this;}
   Intent setType(String v){return this;}
   Intent putExtra(String k,Object v){if(k.equals(EXTRA_LOCAL_ONLY))local=(Boolean)v;return this;}
   Intent addFlags(int f){readable=f==1;return this;}
   Uri getData(){return uri;}
 }
 static class Activity {static int RESULT_OK=-1;void runOnUiThread(Runnable r){r.run();}}
 static class ActivityResult {
   Intent doc=new Intent("");
   ActivityResult(String scheme){if(scheme!=null)doc.uri=new Uri(scheme);}
   Intent getData(){return doc;}
   int getResultCode(){return doc.uri==null?0:Activity.RESULT_OK;}
 }
 static class CancellationSignal {void cancel(){}}
 static class AssetFileDescriptor implements AutoCloseable {
   File model;AssetFileDescriptor(File f){model=f;}
   InputStream createInputStream()throws Exception{return new FileInputStream(model);}
   long getLength(){return model.length();}
   public void close(){}
 }
 final Executor voicePool=Runnable::run,disconnectPool=Runnable::run;
 final File root,model;
 final List<Integer> events=new ArrayList<>();
 int opened;
 Intent picker;
 BridgeTest(File root,File model){this.root=root;this.model=model;}
 Activity getActivity(){return new Activity();}
 BridgeTest getContext(){return this;}
 BridgeTest getContentResolver(){return this;}
 File getNoBackupFilesDir(){return root;}
 void startActivityForResult(PluginCall call,Intent i,String name){
   check(name.equals("finishVoiceModelImport"),"callback missing");picker=i;
 }
 AssetFileDescriptor openAssetFileDescriptor(Uri uri,String mode,CancellationSignal signal){
   check("content".equals(uri.scheme)&&"r".equals(mode),"not read-only");opened++;return new AssetFileDescriptor(model);
 }
 void notifyListeners(String name,JSObject value){
   check(name.equals("voiceModelProgress")&&value.get("received")!=null&&value.get("total")!=null,"bad progress event");
   events.add((Integer)value.get("percent"));
 }
 String scenario="ok";int requests;
 CountDownLatch started=new CountDownLatch(1);
 void disconnectSpeech(HttpsURLConnection conn){if(conn!=null)conn.disconnect();}
 class HttpsURLConnection {
   boolean follow=true;int connect,read;
   void setInstanceFollowRedirects(boolean v){follow=v;}
   void setUseCaches(boolean b){}
   void setConnectTimeout(int t){connect=t;}
   void setReadTimeout(int t){read=t;}
   void setRequestProperty(String name,String value){}
   void disconnect(){}
   int getResponseCode()throws IOException{
     check(!follow&&connect>0&&read>0,"automatic redirect or timeout");
     if(scenario.equals("wait")){
       started.countDown();
       try{Thread.sleep(30000);}catch(InterruptedException e){throw new InterruptedIOException();}
     }
     if(scenario.equals("loop"))return 307;
     return requests==1?302:200;
   }
   String getHeaderField(String field){return scenario.equals("untrusted")?"https://github.com.invalid/foo":"https://release-assets.githubusercontent.com/model.zip";}
   int getContentLength(){return (int)model.length();}
   InputStream getInputStream()throws IOException{return new FileInputStream(model);}
 }
 HttpsURLConnection fakeOpen(URL url){
   if(requests++==0)check(url.toString().equals(MandarinPack.URL),"unexpected URL");
   return new HttpsURLConnection();
 }
 ${methods.replace('url.openConnection()','fakeOpen(url)')}
 public static void main(String[] args)throws Exception{
   File root=new File(args[0]),model=new File(args[1]);
   for(String bad:new String[]{"http://github.com/x","https://github.com.invalid/x","https://example.com@github.com/x","https://github.com:8443/x","file:///tmp/x"})
     check(!trustedVoiceModelUrl(new URL(bad)),"unsafe redirect "+bad);
   for(String scenario:new String[]{"untrusted","loop","wait","ok"}){
     BridgeTest b=new BridgeTest(new File(root,scenario),model);b.scenario=scenario;
     PluginCall status=new PluginCall();b.voiceModelStatus(status);
     check(status.await().response.get("ready").equals(false),"initial status");
     PluginCall job=new PluginCall();b.downloadVoiceModel(job);
     if(scenario.equals("wait")){
       check(b.started.await(3,TimeUnit.SECONDS),"download not started");
       PluginCall busy=new PluginCall();b.importVoiceModel(busy);
       check(busy.await().error!=null&&b.picker==null,"concurrent import");
       PluginCall cancel=new PluginCall();b.cancelVoiceModel(cancel);
       check(cancel.await().is("cancelled")&&job.await().is("cancelled")&&!job.is("ready"),"cancel failed");
     }else if(scenario.equals("ok")){
       check(job.await().is("ready")&&b.requests==2,"download failed");
       check(b.events.get(0)==0&&b.events.get(b.events.size()-1)==100&&b.events.size()<=101,"download progress");
     }else check(job.await().error!=null&&b.requests==(scenario.equals("loop")?6:1),"redirect policy");
     check(b.activeVoiceModel.get()==null,"stale active operation");
     check((b.modelPack().ready()!=null)==scenario.equals("ok"),"status after operation");
   }
   BridgeTest b=new BridgeTest(new File(root,"picker"),model);
   PluginCall pending=new PluginCall();b.importVoiceModel(pending);
   check(b.picker.action.equals("open")&&b.picker.local&&b.picker.readable,"unsafe picker");
   b.cancelVoiceModel(new PluginCall());
   check(pending.await().is("cancelled"),"cancel pending picker");
   b.finishVoiceModelImport(pending,new ActivityResult("content"));
   check(b.opened==0,"late picker result");
   for(String scheme:new String[]{null,"file","content"}){
     PluginCall call=new PluginCall();b.importVoiceModel(call);
     b.finishVoiceModelImport(call,new ActivityResult(scheme));call.await();
     if(scheme==null)check(call.is("cancelled"),"picker back");
     else if(scheme.equals("file"))check(call.error!=null&&b.opened==0,"file URI allowed");
     else check(call.is("ready")&&b.opened==1,"import failed");
   }
   PluginCall status=new PluginCall();b.voiceModelStatus(status);check(status.await().is("ready"),"installed status");
   System.out.println("PASS simulated bridge: redirects, timeouts configured, concurrency, cancellation, progress, read-only picker, retry");
 }
}
`
 const bridgeFile=join(path,'BridgeTest.java')
 writeFileSync(bridgeFile,fixture)
 execFileSync('javac',['-encoding','UTF-8','-cp',path,'-d',path,bridgeFile],{cwd:path})
 console.log(execFileSync('java',['-cp',path,'com.k2fsa.sherpa.ncnn.BridgeTest',path,zip],{cwd:path,encoding:'utf8',timeout:30000}))
}finally{rmSync(path,{recursive:true,force:true})}
