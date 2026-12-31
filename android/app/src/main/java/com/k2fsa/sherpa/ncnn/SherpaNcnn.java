package com.k2fsa.sherpa.ncnn;

import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/**
 * Java binding for sherpa-ncnn 2.1.15. Class names, field names and descriptors
 * below are part of the JNI ABI in sherpa-ncnn/jni/jni.cc. Keep them intact.
 * One decoder is reused, with a fresh stream for every completed utterance.
 */
public final class SherpaNcnn implements AutoCloseable {
    private long ptr;
    private boolean closed;
    private native long newFromFile(RecognizerConfig config);
    private native void acceptWaveform(long ptr, float[] samples, float sampleRate);
    private native void inputFinished(long ptr);
    private native boolean isReady(long ptr);
    private native void decode(long ptr);
    private native String getText(long ptr);
    private native void reset(long ptr, boolean recreate);
    private native void delete(long ptr);

    // Only accept the 44-byte PCM header produced by StudyServices.wavVoice.
    static float[] samples(byte[] wav) throws IOException {
        ByteBuffer b = ByteBuffer.wrap(wav).order(ByteOrder.LITTLE_ENDIAN);
        if (wav.length <= 44 || wav.length > 44 + 16000 * 2 * 61 || wav.length % 2 != 0 ||
            b.getInt(0) != 0x46464952 || b.getInt(8) != 0x45564157 || b.getInt(12) != 0x20746d66 ||
            b.getInt(16) != 16 || b.getShort(20) != 1 || b.getShort(22) != 1 || b.getInt(24) != 16000 ||
            b.getShort(34) != 16 || b.getInt(36) != 0x61746164 || b.getInt(40) != wav.length - 44)
            throw new IOException("本机识别需要 16 kHz 单声道 PCM 录音");
        float[] out = new float[(wav.length - 44) / 2];
        int voiced = 0;
        b.position(44);
        for (int i = 0; i < out.length; i++) {
            int v = b.getShort();
            out[i] = v / 32768f;
            if (Math.abs(v) >= 96) voiced++;
        }
        if (voiced < 80) throw new IOException("没听清，请靠近麦克风再说一次。");
        return out;
    }

    public synchronized String transcribe(File directory, byte[] wav) throws IOException {
        if (closed) throw new IOException("本机识别已结束");
        float[] audio = samples(wav);
        if (ptr == 0) {
            System.loadLibrary("sherpa-ncnn-jni");
            RecognizerConfig cfg = new RecognizerConfig(directory);
            ModelConfig m = cfg.modelConfig;
            for (String path : new String[]{m.encoderBin,m.decoderBin,m.joinerBin,
                     m.encoderParam,m.decoderParam,m.joinerParam,m.tokens}) {
                if (new File(path).length() <= 0) throw new IOException("请重新准备中文语音包");
            }
            ptr = newFromFile(cfg);
            if (ptr == 0) throw new IOException("本机识别模型加载失败");
        }
        try {
            acceptWaveform(ptr, audio, 16000f);
            // JNI also appends 320 ms of silence so the last syllable is flushed.
            inputFinished(ptr);
            while (isReady(ptr)) {
                if (Thread.currentThread().isInterrupted()) throw new IOException("本机识别已停止");
                decode(ptr);
            }
            String text = getText(ptr).trim();
            if (text.isEmpty()) throw new IOException("没听清，请再说一次。");
            return text;
        } finally {
            reset(ptr, true);
        }
    }

    @Override public synchronized void close() {
        closed = true;
        if (ptr != 0) { delete(ptr); ptr = 0; }
    }
}

final class RecognizerConfig {
    final FeatureExtractorConfig featConfig = new FeatureExtractorConfig();
    final ModelConfig modelConfig;
    RecognizerConfig(File directory){modelConfig=new ModelConfig(directory);}
    final DecoderConfig decoderConfig = new DecoderConfig();
    boolean enableEndpoint = false;
    float rule1MinTrailingSilence = 2.4f, rule2MinTrailingSilence = 1f, rule3MinUtteranceLength = 30f;
    String hotwordsFile = "";
    float hotwordsScore = 1.5f;
}
final class ModelConfig {
    String encoderParam,encoderBin,decoderParam,decoderBin,joinerParam,joinerBin,tokens;
    ModelConfig(File directory) {
        String folder=directory.getAbsolutePath()+File.separator;
        encoderParam=folder+"encoder_jit_trace-pnnx.ncnn.param";
        encoderBin=folder+"encoder_jit_trace-pnnx.ncnn.bin";
        decoderParam=folder+"decoder_jit_trace-pnnx.ncnn.param";
        decoderBin=folder+"decoder_jit_trace-pnnx.ncnn.bin";
        joinerParam=folder+"joiner_jit_trace-pnnx.ncnn.param";
        joinerBin=folder+"joiner_jit_trace-pnnx.ncnn.bin";
        tokens=folder+"tokens.txt";
    }
    int numThreads = 2;
    boolean useGPU = false;
}
final class DecoderConfig {
    String method = "greedy_search";
    int numActivePaths = 4;
}
final class FeatureExtractorConfig {
    float sampleRate = 16000f;
    int featureDim = 80;
}
