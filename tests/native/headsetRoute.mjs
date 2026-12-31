import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
const code=readFileSync('android/app/src/main/java/com/henanzsb/sprint120/StudyServices.java','utf8')
const start=code.indexOf('private void enterCallAudio()'),end=code.indexOf('private void releaseUnneededAudioMode()',start)
if(start<0||end<=start)throw Error('route functions not found')
const dir=mkdtempSync(join(tmpdir(),'zhidu-route-'))
const body=code.slice(start,end).replaceAll('android.media.','')
const java=`
import java.util.*;
class RouteTest {
 static class Build {static class VERSION {static int SDK_INT=34;}}
 static class AudioDeviceInfo {
   static final int TYPE_BUILTIN_SPEAKER=2,TYPE_WIRED_HEADSET=3,TYPE_WIRED_HEADPHONES=4,TYPE_USB_DEVICE=11,TYPE_USB_HEADSET=22,TYPE_BLUETOOTH_SCO=7,TYPE_BLUETOOTH_A2DP=8,TYPE_HEARING_AID=23,TYPE_BLE_HEADSET=26;
   final int type;
   AudioDeviceInfo(int t){type=t;}
   int getType(){return type;}
   int getId(){return type+40;}
 }
 static class AudioDeviceCallback {
   public void onAudioDevicesAdded(AudioDeviceInfo[] list){}
   public void onAudioDevicesRemoved(AudioDeviceInfo[] list){}
 }
 static class AudioManager {
   static final int MODE_NORMAL=0,MODE_IN_COMMUNICATION=3,GET_DEVICES_OUTPUTS=2;
   AudioDeviceCallback watch;
   boolean speaker, sco, reject;
   int mode,selected;
   List<AudioDeviceInfo> devices=new ArrayList<>();
   AudioDeviceInfo[] outputs;
   void setMode(int m){mode=m;} int getMode(){return mode;}
   boolean isSpeakerphoneOn(){return speaker;}
   void setSpeakerphoneOn(boolean v){speaker=v;}
   boolean isBluetoothScoOn(){return sco;}
   void startBluetoothSco(){sco=true;}void stopBluetoothSco(){sco=false;}
   List<AudioDeviceInfo> getAvailableCommunicationDevices(){return devices;}
   AudioDeviceInfo[] getDevices(int ignored){return outputs;}
   AudioDeviceInfo getCommunicationDevice(){return selected==0?null:new AudioDeviceInfo(selected);}
   boolean setCommunicationDevice(AudioDeviceInfo d){if(reject&&d.type!=2)return false;selected=d.type;return true;}
   void clearCommunicationDevice(){selected=0;}
   void registerAudioDeviceCallback(AudioDeviceCallback cb,Object handler){watch=cb;}
   void unregisterAudioDeviceCallback(AudioDeviceCallback cb){if(cb==watch)watch=null;}
   void available(int... types){
    devices.clear();
    outputs=Arrays.stream(types).mapToObj(AudioDeviceInfo::new).toArray(AudioDeviceInfo[]::new);
    for(AudioDeviceInfo d:outputs)if(d.type!=8)devices.add(d);
    if(watch!=null)watch.onAudioDevicesAdded(outputs);
   }
 }
 Object ui=new Object();
 AudioManager am=new AudioManager();
 AudioManager audioManager(){return am;}
 boolean callAudioEntered;int savedAudioMode;
 ${body}
 static void check(boolean b,String what){if(!b)throw new AssertionError(what);}
 public static void main(String[] args){
  for(int type:new int[]{3,4,22,7,26,23}){
   RouteTest p=new RouteTest();
   p.am.available(2,type);
   p.enterCallAudio();
   check(p.am.selected==type,"preferred output "+type+", actual "+p.am.selected);
   p.releaseCallAudio();
   check(p.am.selected==0&&p.am.mode==0&&p.am.watch==null,"release");
  }
  RouteTest p=new RouteTest();p.am.available(2);p.enterCallAudio();
  check(p.am.selected==2,"no headset");
  p.am.available(2,7);check(p.am.selected==7,"Bluetooth hotplug");
  p.am.available(2,3,7);check(p.am.selected==7,"active Bluetooth preserved");
  p.am.available(2,3);check(p.am.selected==3,"fallback to wired");
  p.am.available(2,8);check(p.am.selected!=2,"A2DP only should not force speaker");
  p.am.reject=true;p.am.available(2,22);check(p.am.selected!=2,"rejected headset must not force speaker");
  p.releaseCallAudio();
  Build.VERSION.SDK_INT=30;
  p=new RouteTest();p.am.available(2,3);p.enterCallAudio();
  check(!p.am.speaker,"legacy wired");
  p.am.available(2,7);check(!p.am.speaker&&p.am.sco,"legacy Bluetooth");
  p.releaseCallAudio();check(!p.am.sco&&!p.am.speaker&&p.am.watch==null,"SCO released");
  System.out.println("PASS Android 30/34 simulated wired, USB, BT SCO, BLE, hearing aid, A2DP, hotplug, rejection and cleanup");
 }
}
`

try{
 writeFileSync(join(dir,'RouteTest.java'),java)
 execFileSync('javac',['-encoding','UTF-8','RouteTest.java'],{cwd:dir})
 console.log(execFileSync('java',['RouteTest'],{cwd:dir,encoding:'utf8'}))
}finally{rmSync(dir,{recursive:true,force:true})}
