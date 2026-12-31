import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
// Compile the production capture loop with a deterministic 16 kHz PCM source.
const code=readFileSync('android/app/src/main/java/com/henanzsb/sprint120/StudyServices.java','utf8')
const start=code.indexOf('private void callCaptureLoop('),end=code.indexOf('\n    }',start)
if(start<0||end<=start)throw Error('capture loop not found')
const tmp=mkdtempSync(join(tmpdir(),'zhidu-gate-'))
const java=`
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
class GateProbe {
 static class AudioRecord {
   static final int READ_BLOCKING=0;
   Queue<Integer> runs=new ArrayDeque<>();
   AudioRecord(int... samples){for(int count:samples)runs.add(count);}
   int read(short[] b,int start,int n,int mode){
     if(runs.isEmpty())return -1;
     int first=runs.remove(),len=Math.min(Math.abs(first),n);
     Arrays.fill(b,0,len,first>0?(short)8000:(short)0);
     if(len<Math.abs(first))((ArrayDeque<Integer>)runs).addFirst(first>0?first-len:first+len);
     return len;
   }
 }
 static class SystemClock { static long ms;static long elapsedRealtime(){return ms+=20;} }
 static class Base64 {static int NO_WRAP=1;static String encodeToString(byte[] b,int mode){return "sample";}}
 static class JSObject extends HashMap<String,Object>{}
 int events=0;
 boolean callActive=true,callAecActive=false,tts=false;
 String callSessionId="x";
 AudioRecord callRecorder;
 ExecutorService captureQueue=Executors.newSingleThreadExecutor();
 Executor asrQueue=Runnable::run;
 boolean isTtsActive(){return tts;}
 void emitCallSignal(String i,String s){}
 void notifyListeners(String name,JSObject event){if(name.equals("voiceHeard"))events++;}
 void stopCallCapture(){}
 void emitHeardError(String i,String msg){}
 void emitHeard(String i,String msg){events++;}
 byte[] wavVoice(byte[] raw,int rate){return raw;}
 String asrRequest(String u,String a,String m,byte[] raw){return "clip";}
 String humanAudioError(Exception e){return "failed";}
 ${code.slice(start,end+6)}
 static void verify(boolean playback,boolean passThrough,int expected,int... intervals){
   GateProbe p=new GateProbe();p.captureQueue.shutdown();p.tts=playback;
   p.callRecorder=new AudioRecord(intervals);
   p.callCaptureLoop("x",p.callRecorder,"","",passThrough);
   if(p.events!=expected)throw new AssertionError(Arrays.toString(intervals)+" sent="+p.events+" expected="+expected);
 }
 public static void main(String[] args){
   for(boolean pass:new boolean[]{true,false}){
    verify(false,pass,0,-32000);
    verify(false,pass,0,-20000,1920,-18000);
    verify(false,pass,0,-12000,4479,-18000);
    verify(false,pass,1,-12000,4480,-18000);
    verify(false,pass,0,2240,-3200,1920,-16000);
    verify(false,pass,1,2240,-3200,2240,-16000);
    verify(false,pass,1,-6400,2000,-20000,6400,-16000);
    verify(true,pass,0,-16000,4160,-26000);
    verify(true,pass,1,-16000,6400,-26000);
   }
   System.out.println("PASS 18 PCM traces: 0/120/279.94/280 ms, gaps, pre-roll, tail, reset, speech over playback");
 }
}
`

try{
 writeFileSync(join(tmp,'GateProbe.java'),java)
 execFileSync('javac',['-encoding','UTF-8','GateProbe.java'],{cwd:tmp})
 console.log(execFileSync('java',['GateProbe'],{cwd:tmp,encoding:'utf8'}))
}finally{rmSync(tmp,{recursive:true,force:true})}
