import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
const src=readFileSync('android/app/src/main/java/com/henanzsb/sprint120/StudyServices.java','utf8')
const stage=mkdtempSync(join(tmpdir(),'zhidu-native-export-'))
const grab=(marker)=>{
 const i=src.indexOf(marker),end=src.indexOf('\n    }',i)
 if(i<0||end<0)throw Error('missing method '+marker)
 return src.slice(i,end+6).replaceAll('android.net.Uri','Uri')
}
const fixture=String.raw`
import java.io.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
class DocumentExport {
 static final class Uri {String scheme;Uri(String s){scheme=s;}String getScheme(){return scheme;}}
 static final class Intent {
  static final String ACTION_CREATE_DOCUMENT="create",CATEGORY_OPENABLE="openable",EXTRA_TITLE="title";
  String action,type,title,category;
  Uri data;
  Intent(String a){action=a;}
  Intent addCategory(String s){category=s;return this;}
  Intent setType(String t){type=t;return this;}
  Intent putExtra(String name,String v){title=v;return this;}
  Uri getData(){return data;}
 }
 static class Activity { static final int RESULT_OK=-1;void runOnUiThread(Runnable r){r.run();} }
 static class ActivityResult {
  int result;Intent data;
  ActivityResult(int a, Intent b){result=a;data=b;}
  int getResultCode(){return result;}
  Intent getData(){return data;}
 }
 static class JSObject extends HashMap<String,Object>{}
 static class PluginCall {
  String filename,body,mime,err;JSObject res;int count;
  PluginCall(String filename,String body,String mime){this.filename=filename;this.body=body;this.mime=mime;}
  String getString(String k){return "filename".equals(k)?filename:"data".equals(k)?body:mime;}
  String getString(String k,String d){String x=getString(k);return x==null?d:x;}
  void reject(String e){err=e;count++;}
  void resolve(JSObject obj){res=obj;count++;}
 }
 Path file; Intent choice; boolean fail;
 java.util.concurrent.Executor pool=Runnable::run;
 Activity getActivity(){return new Activity();}
 DocumentExport getContext(){return this;}
 DocumentExport getContentResolver(){return this;}
 OutputStream openOutputStream(Uri uri,String mode)throws IOException{
  if(fail)throw new IOException();
  if(!"wt".equals(mode))throw new AssertionError();
  return Files.newOutputStream(file);
 }
 void startActivityForResult(PluginCall c,Intent i,String name){
  if(!name.equals("finishBackup"))throw new AssertionError();
  choice=i;
 }
 ${grab('public void exportBackup(PluginCall call)')}
 ${grab('private void finishBackup(PluginCall call, ActivityResult result)')}
 public static void main(String[] args)throws Exception{
  DocumentExport service=new DocumentExport();
  String[] ext={"json","md","txt","html"},mime={"application/json","text/markdown","text/plain","text/html"};
  for(int i=0;i<ext.length;i++){
   String name="知渡-备份."+ext[i],body="{\"标题\":\"练习册 · 英语 & 高数\\\\lim\"}";
   PluginCall c=new PluginCall(name,body,mime[i]);service.exportBackup(c);
   if(service.choice==null||!name.equals(service.choice.title)||!mime[i].equals(service.choice.type)||
      !"create".equals(service.choice.action)||!"openable".equals(service.choice.category))throw new AssertionError("picker");
   service.file=Paths.get(name);service.choice.data=new Uri("content");
   service.finishBackup(c,new ActivityResult(-1,service.choice));
   if(c.count!=1||!Boolean.TRUE.equals(c.res.get("saved"))||!body.equals(Files.readString(service.file)))throw new AssertionError("bytes");
  }
  PluginCall cancel=new PluginCall("a.json","{}","application/json");
  service.finishBackup(cancel,new ActivityResult(0,null));
  if(cancel.count!=1||!Boolean.FALSE.equals(cancel.res.get("saved")))throw new AssertionError("cancel");
  for(String bad:new String[]{"../a.json","folder\\a.html","file.apk"}){
   PluginCall c=new PluginCall(bad,"{}","text/plain");service.choice=null;service.exportBackup(c);
   if(c.count!=1||c.err==null||service.choice!=null)throw new AssertionError("name");
  }
  PluginCall c=new PluginCall("测试.json","{}","application/json");
  service.exportBackup(c);service.choice.data=new Uri("content");service.fail=true;
  service.finishBackup(c,new ActivityResult(-1,service.choice));
  if(c.count!=1||c.err==null||c.res!=null)throw new AssertionError("failure should not be success");
  System.out.println("PASS production export methods: 4 UTF-8 round trips to disk, cancel, invalid names and failed writes");
 }
}
`

try{
 writeFileSync(join(stage,'DocumentExport.java'),fixture)
 execFileSync('javac',['-encoding','UTF-8','DocumentExport.java'],{cwd:stage})
 console.log(execFileSync('java',['-Dfile.encoding=UTF-8','DocumentExport'],{cwd:stage,encoding:'utf8'}))
}finally{rmSync(stage,{recursive:true,force:true})}
