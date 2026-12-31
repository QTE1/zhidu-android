import android.content.Context;
import android.content.res.AssetManager;
import android.os.Looper;
import dalvik.system.DexClassLoader;
import java.io.File;
import java.nio.file.Files;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;

/**
 * Test-only entry point for an isolated Android QA emulator using app_process.
 * Load the bridge and models directly from the installed release APK.
 * No microphone, network, user profile or saved keys used.
 */
public final class LocalVoiceProbe {
    public static void main(String[] args) throws Exception {
        Looper.prepareMainLooper();
        Class<?> at = Class.forName("android.app.ActivityThread");
        Object thread = at.getMethod("systemMain").invoke(null);
        Context system = (Context)at.getMethod("getSystemContext").invoke(thread);
        Context context = system.createPackageContext("com.henanzsb.sprint120",0);
        String apk=context.getApplicationInfo().sourceDir;
        String lib=context.getApplicationInfo().nativeLibraryDir;
        ClassLoader loader = new DexClassLoader(apk, null, lib, ClassLoader.getSystemClassLoader());
        Class<?> binding = loader.loadClass("com.k2fsa.sherpa.ncnn.SherpaNcnn");
        Object recognizer = binding.getConstructor().newInstance();
        Method transcribe = binding.getMethod("transcribe",File.class,byte[].class);
        File modelDir = new File(args[1]);
        String first = null;
        String[] checks = {"介绍","问题","分析","介绍"};
        for (int i=0; i<checks.length; i++) {
            byte[] wav = Files.readAllBytes(new File(args[0], (i%3)+".wav").toPath());
            long t = System.nanoTime();
            String text = (String)transcribe.invoke(recognizer,modelDir,wav);
            System.out.println("clip "+i+" "+(System.nanoTime()-t)/1000000+"ms "+text);
            if (!text.contains(checks[i])) throw new AssertionError("keyword "+i);
            if (i==0) first=text;
            if (i==3 && !first.equals(text)) throw new AssertionError("stream reset");
        }
        for (String name : new String[]{"silence.wav","invalid.wav"}) {
            try {
                transcribe.invoke(recognizer,modelDir,Files.readAllBytes(new File(args[0],name).toPath()));
                throw new AssertionError(name);
            } catch (InvocationTargetException e) {
                if (!(e.getCause() instanceof java.io.IOException)) throw e;
                System.out.println("rejected "+name+" "+e.getCause().getMessage());
            }
        }
        binding.getMethod("close").invoke(recognizer);
        System.out.println("PASS release JNI / model / fresh streams / silence / malformed WAV");
        System.exit(0);
    }
}
