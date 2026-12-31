// Run with node tests/native/voiceLifecycle.mjs and a JDK 17+. No microphone or network used.
// Compile the live bridge methods against a controllable main-loop and recording doubles.
import { readFileSync, mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const src = readFileSync(new URL('../../android/app/src/main/java/com/henanzsb/sprint120/StudyServices.java', import.meta.url), 'utf8')
function method(name) {
  const start = src.search(new RegExp('^    (?:@\\w+ )?(?:public|private) (?:static )?\\S+ ' + name + '\\(', 'm'))
  const end = src.indexOf('\n    }', start)
  if (start < 0 || end < 0) throw Error('Missing method ' + name)
  return src.slice(start, end + 6).replace(/@(PluginMethod|PermissionCallback) /, '')
}
const methods = [
  'matchesId', 'cancelListenPermission', 'listen', 'micPermission', 'deferMicStart',
  'closeMicInternal', 'stopListening', 'cancelPendingCapture', 'recordStart',
  'recordCancel', 'recordStop', 'voicePermission', 'callStop', 'finishSystemSpeech',
  'writeAscii', 'writeLE16', 'writeLE32', 'wavVoice', 'ttsAbort',
].map(method).join('\n')
const fixture = `
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
class VoiceLifecycle {
    static class PluginCall {
        String id,mode;
        boolean finalize,keepPlayback;
        int completed;
        String error;
        JSObject data;
        PluginCall(String id,String mode){this.id=id;this.mode=mode;}
        String getString(String key,String fallback){return key.equals("id")?id:mode;}
        boolean getBoolean(String key,boolean fallback){return key.equals("keepPlayback") ? keepPlayback : finalize;}
        void resolve(){if(++completed!=1)throw new AssertionError("duplicate completion");}
        void resolve(JSObject data){this.data=data;resolve();}
        void reject(String msg){error=msg;resolve();}
    }
    static class JSObject {
        HashMap<String,Object> fields=new HashMap<>();
        JSObject put(String key,Object value){fields.put(key,value);return this;}
    }
    static class Base64 {
        static final int NO_WRAP=0;
        static String encodeToString(byte[] data,int flags){return java.util.Base64.getEncoder().encodeToString(data);}
    }
    static class Looper {
        static Object myLooper(){return null;}
        static Object getMainLooper(){return null;}
    }
    static class Ui {
        List<Runnable> later=new ArrayList<>();
        void post(Runnable fn){fn.run();}
        void postDelayed(Runnable fn,long wait){later.add(fn);}
        void removeCallbacks(Runnable fn){later.remove(fn);}
        void flush(){for(Runnable item:List.copyOf(later))item.run();later.clear();}
        void execute(Runnable fn){fn.run();}
    }
    static class SpeechRecognizer {
        boolean cancelled,stopped,destroyed;
        void cancel(){cancelled=true;}
        void stopListening(){stopped=true;}
    }
    Ui ui=new Ui(),captureQueue=new Ui();
    PluginCall listening,delayedMicCall;
    SpeechRecognizer recognizer;
    Runnable pendingMicStart;
    boolean micFinalizing,granted;
    String lastPartial="",messageId="",callSessionId="",ttsSessionId="",lastUtteranceId,event;
    final Object msgLock=new Object(),sessionLock=new Object();
    final ByteArrayOutputStream msgPcm=new ByteArrayOutputStream();
    final AtomicReference<PluginCall> pendingCapture=new AtomicReference<>(),pendingListenPermission=new AtomicReference<>();
    int speechStarts,recordStarts,callStops,messageStops,ttsStops;
    boolean micGranted(){return granted;}
    void requestPermissionForAlias(String alias,PluginCall call,String callback){check(alias.equals("microphone"));}
    void startVoiceRecord(PluginCall call,String mode){recordStarts++;}
    void startMicSession(PluginCall call,int i,int switches){listening=call;recognizer=new SpeechRecognizer();speechStarts++;}
    void scheduleMicStart(PluginCall call){deferMicStart(call,0,0,150L);}
    void safeDestroyRecognizer(SpeechRecognizer live){live.destroyed=true;}
    void stopCallCapture(){callStops++;}
    void stopMessageRecorder(){messageStops++;}
    void stopTtsSessionInternal(boolean emitDone){ttsStops++;}
    void notifyListeners(String name,JSObject payload){event=name;}
    static void check(boolean valid){if(!valid)throw new AssertionError();}
    ${methods}
    void verify()throws Exception{
        PluginCall early=new PluginCall("early","message");
        listen(early);
        stopListening(new PluginCall("early","message"));
        granted=true;micPermission(early);ui.flush();
        check(speechStarts==0&&early.error!=null);
        PluginCall quick=new PluginCall("quick","message"), release=new PluginCall("quick","message");
        listen(quick);release.finalize=true;stopListening(release);ui.flush();
        check(quick.error!=null&&speechStarts==0);
        PluginCall retry=new PluginCall("retry","message");
        deferMicStart(retry,1,1,850L);
        stopListening(new PluginCall("retry","message"));
        ui.flush();check(speechStarts==0&&retry.error!=null);
        PluginCall live=new PluginCall("live","message");
        listen(live);ui.flush();SpeechRecognizer actual=recognizer;
        stopListening(new PluginCall("stale","message"));
        check(!actual.destroyed&&live.completed==0);
        stopListening(new PluginCall("live","message"));
        check(actual.cancelled&&actual.destroyed&&live.error!=null);
        PluginCall held=new PluginCall("held","message"),finish=new PluginCall("held","message");
        listen(held);ui.flush();lastPartial="导数";finish.finalize=true;stopListening(finish);
        check(recognizer.stopped&&held.completed==0);ui.flush();
        check("导数".equals(held.data.fields.get("text")));
        granted=false;
        PluginCall call=new PluginCall("new","call");recordStart(call);
        callSessionId="new";callStop(new PluginCall("old","call"));check(callStops==0&&pendingCapture.get()==call);
        callStop(new PluginCall("new","call"));granted=true;voicePermission(call);
        check(callStops==1&&recordStarts==0&&call.error!=null);
        int beforeMute=ttsStops;
        PluginCall muted=new PluginCall("new","call");muted.keepPlayback=true;
        callStop(muted);check(callStops==2 && ttsStops==beforeMute);
        granted=false;PluginCall hold=new PluginCall("hold","message");recordStart(hold);
        recordCancel(new PluginCall("hold","message"));granted=true;voicePermission(hold);
        check(recordStarts==0&&hold.error!=null);
        messageId="b";msgPcm.write(new byte[16000]);
        recordCancel(new PluginCall("a","message"));
        PluginCall old=new PluginCall("a","message");recordStop(old);
        check(messageStops==0&&msgPcm.size()==16000&&old.error!=null);
        PluginCall send=new PluginCall("b","message");recordStop(send);
        check(messageStops==1&&send.data.fields.get("ms").equals(500)&&msgPcm.size()==0);
        byte[] wav=java.util.Base64.getDecoder().decode((String)send.data.fields.get("wav"));
        check(wav.length==16044&&new String(wav,0,4).equals("RIFF"));
        lastUtteranceId="new";finishSystemSpeech("old",true);check(event==null);
        finishSystemSpeech("new",false);finishSystemSpeech("new",true);check("ttsDone".equals(event));
        ttsSessionId="new";ttsAbort(new PluginCall("old",""));check(ttsStops==1);
        ttsAbort(new PluginCall("new",""));check(ttsStops==2);
        System.out.println("Native voice lifecycle checks passed.");
    }
    public static void main(String[]args)throws Exception{new VoiceLifecycle().verify();}
}
`
const dir = mkdtempSync(join(tmpdir(), 'zhidu-voice-test-'))
const file = join(dir, 'VoiceLifecycle.java')
writeFileSync(file, fixture)
try {
  execFileSync('java', ['-Dfile.encoding=UTF-8', '--source', '17', file], { stdio: 'inherit' })
} finally {
  unlinkSync(file)
  rmdirSync(dir)
}
